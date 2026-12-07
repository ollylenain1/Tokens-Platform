import { authoringType, tokenValueProblem, compatibleTypes, isTokenType } from "./tokenCatalog";
/** Native repository documents retain their original paths and text until an edit is made. */
export type NativeFiles = Record<string, string>;
export interface NativeToken {
  extensions?: Record<string, unknown>;
  file: string;
  path: string;
  type: string;
  value: unknown;
  description: string;
  originalPath?: string;
  deprecated?: boolean | string;
}
export interface NativeIssue {
  file: string;
  path: string;
  message: string;
}
interface TokenFields {
  extensions?: Record<string, unknown>;
  value?: unknown;
  type?: string;
  description?: string;
  deprecated?: boolean | string;
}

type Dictionary = Record<string, unknown>;
const own = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const object = (value: unknown): value is Dictionary =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function segments(path: string) {
  const parts = path.split(".");
  if (
    parts.some(
      (name, i) =>
        !name.trim() ||
        /[{}]/.test(name) ||
        (name.startsWith("$") && !(name === "$root" && i === parts.length - 1)),
    )
  ) {
    throw new Error(`Invalid token path: ${path}`);
  }
  return parts;
}

function sourceOf(files: NativeFiles, file: string) {
  if (!own(files, file)) throw new Error(`Missing source file: ${file}`);
  return files[file];
}

// The span index lets an edit replace just the authored member, preserving unrelated
// whitespace, numeric spellings, ordering and unknown extension fields byte for byte.
interface Span {
  start: number;
  end: number;
  fields?: Map<string, { key: number; value: Span }>;
}

function indexText(text: string): Span {
  const lex = /"(?:\\[\s\S]|[^"\\])*"|[{}\[\]:,]|[^\s{}\[\]:,]+/g;
  function next() {
    const match = lex.exec(text);
    if (!match) throw new Error("Unexpected end of JSON.");
    return { raw: match[0], start: match.index };
  }
  function span(token: ReturnType<typeof next>): Span {
    const start = token.start;
    if (token.raw === "{") {
      const fields: NonNullable<Span["fields"]> = new Map();
      let key = next();
      while (key.raw !== "}") {
        const name = JSON.parse(key.raw) as string;
        if (fields.has(name)) throw new Error(`Duplicate JSON member: ${name}`);
        next(); // colon; syntax was already verified by JSON.parse
        fields.set(name, { key: key.start, value: span(next()) });
        key = next();
        if (key.raw === ",") key = next();
      }
      return { start, end: lex.lastIndex, fields };
    }
    if (token.raw === "[") {
      let item = next();
      while (item.raw !== "]") {
        span(item);
        item = next();
        if (item.raw === ",") item = next();
      }
    }
    return { start, end: lex.lastIndex };
  }
  return span(next());
}

function document(text: string, file: string) {
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (!object(value)) throw new Error("Expected a DTCG root object.");
    return { value, span: indexText(text) };
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : "Invalid JSON."}`);
  }
}

function tokensOf(files: NativeFiles, file: string): NativeToken[] {
  const { value } = document(sourceOf(files, file), file);
  const result: NativeToken[] = [];
  function walk(node: Dictionary, path: string, inherited: string) {
    if (own(node, "$extends") || own(node, "$ref")) {
      throw new Error(
        `${file} · ${path || "(root)"}: $extends and JSON Pointer references are unsupported.`,
      );
    }
    if (own(node, "$type") && (typeof node.$type !== "string" || !node.$type.trim())) {
      throw new Error(`${file} · ${path || "(root)"}: invalid $type.`);
    }
    const type = typeof node.$type === "string" ? node.$type : inherited;
    if (own(node, "$value")) {
      if (!path || Object.keys(node).some((key) => !key.startsWith("$"))) {
        throw new Error(
          `${file} · ${path || "(root)"}: expected a named token with no child groups.`,
        );
      }
      const identity =
        object(node.$extensions) && object(node.$extensions.tokensPlatform)
          ? node.$extensions.tokensPlatform.originalPath
          : undefined;
      result.push({
        file,
        path,
        type,
        value: node.$value,
        ...(object(node.$extensions) ? { extensions: node.$extensions } : {}),
        description: typeof node.$description === "string" ? node.$description : "",
        ...(typeof node.$deprecated === "boolean" || typeof node.$deprecated === "string"
          ? { deprecated: node.$deprecated }
          : {}),
        ...(typeof identity === "string" ? { originalPath: identity } : {}),
      });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (key.startsWith("$") && key !== "$root") continue;
      const name = path ? `${path}.${key}` : key;
      if (
        !object(child) ||
        !key.trim() ||
        /[.{}]/.test(key) ||
        (key === "$root" && !own(child, "$value"))
      ) {
        throw new Error(`${file} · ${name}: invalid group or token.`);
      }
      walk(child, name, type);
    }
  }
  walk(value, "", "");
  return result;
}

export function listNativeTokens(files: NativeFiles, file?: string): NativeToken[] {
  return file !== undefined
    ? tokensOf(files, file)
    : Object.keys(files).flatMap((name) => tokensOf(files, name));
}

function replace(text: string, start: number, end: number, value: string) {
  return text.slice(0, start) + value + text.slice(end);
}

function lookup(root: Span, parts: string[]) {
  let current = root;
  for (const part of parts) {
    const child = current.fields?.get(part);
    if (!child) throw new Error(`Missing path: ${parts.join(".")}`);
    current = child.value;
  }
  return current;
}

function serialize(value: unknown) {
  const text = JSON.stringify(value, (_key, item: unknown) => {
    if (
      item === undefined ||
      typeof item === "function" ||
      typeof item === "symbol" ||
      (typeof item === "number" && !Number.isFinite(item))
    ) {
      throw new Error("A token value must be representable as JSON.");
    }
    return item;
  });
  if (text === undefined) throw new Error("A token value is required.");
  return text;
}

function insertMember(text: string, parent: Span, name: string, raw: string) {
  if (!parent.fields) throw new Error("Expected a JSON object.");
  if (parent.fields.has(name)) throw new Error(`Path already exists: ${name}`);
  const members = [...parent.fields.values()];
  const last = members[members.length - 1];
  const inner = text.slice(parent.start + 1, parent.end - 1);
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = (offset: number) =>
    text.slice(text.lastIndexOf("\n", offset - 1) + 1, offset).match(/^[ \t]*/)?.[0] ?? "";
  const multiline = inner.includes("\n");
  const spacing = multiline
    ? newline + (last ? indent(last.key) : indent(parent.start) + "  ")
    : last && inner.startsWith(" ")
      ? " "
      : "";
  const colon = multiline || /"\s*:\s+/.test(inner) ? ": " : ":";
  const insertion = `${last ? "," : ""}${spacing}${JSON.stringify(name)}${colon}${raw}`;
  const at = last?.value.end ?? parent.start + 1;
  return replace(text, at, at, insertion);
}

function removeMember(text: string, parent: Span, name: string) {
  const members = [...(parent.fields?.entries() ?? [])];
  const i = members.findIndex(([key]) => key === name);
  if (i < 0) throw new Error(`Missing member: ${name}`);
  const item = members[i][1];
  if (members.length === 1) return replace(text, item.key, item.value.end, "");
  if (i === members.length - 1)
    return replace(text, members[i - 1][1].value.end, item.value.end, "");
  return replace(text, item.key, members[i + 1][1].key, "");
}

function tokenNode(root: Span, parts: string[]) {
  const node = lookup(root, parts);
  if (!node.fields?.has("$value")) throw new Error(`${parts.join(".")} is a group, not a token.`);
  return node;
}

function validType(type: string) {
  if (typeof type !== "string" || !type.trim()) throw new Error("Token type is required.");
  return type;
}

export function editNativeToken(
  files: NativeFiles,
  file: string,
  path: string,
  changes: TokenFields,
): NativeFiles {
  const source = sourceOf(files, file);
  let text = source;
  const parts = segments(path);
  let node = tokenNode(document(text, file).span, parts);
  for (const key of ["value", "type", "description", "deprecated", "extensions"] as const) {
    if (!own(changes, key)) continue;
    const field = "$" + key;
    const changed = changes[key];
    if (key === "type") validType(changed as string);
    if (key === "description" && typeof changed !== "string")
      throw new Error("A description must be text.");
    if (key === "deprecated" && typeof changed !== "boolean" && typeof changed !== "string")
      throw new Error("Deprecation must be a boolean or a reason.");
    if (key === "extensions" && !object(changed)) throw new Error("Extensions must be an object.");
    const raw = serialize(changed);
    const old = node.fields?.get(field);
    if (old && JSON.stringify(JSON.parse(text.slice(old.value.start, old.value.end))) === raw)
      continue;
    if (!old && key === "description" && changed === "") continue;
    if (!old && key === "deprecated" && changed === false) continue;
    text = old
      ? replace(text, old.value.start, old.value.end, raw)
      : insertMember(text, node, field, raw);
    node = tokenNode(indexText(text), parts);
  }
  return text === source ? files : { ...files, [file]: text };
}

function insertToken(text: string, parts: string[], raw: string, file: string) {
  let parent = document(text, file).span;
  for (let index = 0; index < parts.length; index++) {
    if (!parent.fields || parent.fields.has("$value"))
      throw new Error(`A token blocks the path: ${parts.slice(0, index).join(".")}`);
    const next = parent.fields.get(parts[index]);
    if (!next) {
      for (let i = parts.length - 1; i > index; i--) raw = `{${JSON.stringify(parts[i])}:${raw}}`;
      return insertMember(text, parent, parts[index], raw);
    }
    parent = next.value;
  }
  throw new Error(`Path already exists: ${parts.join(".")}`);
}

export function addNativeToken(
  files: NativeFiles,
  file: string,
  path: string,
  fields: {
    value: unknown;
    type: string;
    description?: string;
    deprecated?: boolean | string;
    extensions?: Record<string, unknown>;
  },
): NativeFiles {
  const token: Dictionary = { $type: validType(fields.type), $value: fields.value };
  if (fields.extensions !== undefined) token.$extensions = fields.extensions;
  if (fields.description !== undefined) token.$description = fields.description;
  if (fields.deprecated !== undefined) token.$deprecated = fields.deprecated;
  const text = own(files, file) ? files[file] : "{}\n";
  return { ...files, [file]: insertToken(text, segments(path), serialize(token), file) };
}

export function deleteNativeToken(files: NativeFiles, file: string, path: string): NativeFiles {
  const text = sourceOf(files, file);
  const { span } = document(text, file);
  const parts = segments(path);
  tokenNode(span, parts);
  return {
    ...files,
    [file]: removeMember(text, lookup(span, parts.slice(0, -1)), parts[parts.length - 1]),
  };
}

function rememberPath(text: string, file: string, path: string, originalPath: string) {
  const node = tokenNode(document(text, file).span, segments(path));
  let parent = node;
  for (const [key, missingValue] of [
    ["$extensions", { tokensPlatform: { originalPath } }],
    ["tokensPlatform", { originalPath }],
    ["originalPath", originalPath],
  ] as const) {
    const existing = parent.fields?.get(key);
    if (!existing) return insertMember(text, parent, key, serialize(missingValue));
    if (key === "originalPath") return text;
    if (!existing.value.fields) throw new Error(`Cannot store token identity inside ${key}.`);
    parent = existing.value;
  }
  return text;
}

/** Ambiguous references may be used with another source layer. Preview theme issues after renaming. */
function renameNode(files: NativeFiles, file: string, path: string, newPath: string): NativeFiles {
  const text = sourceOf(files, file);
  const { span, value } = document(text, file);
  const from = segments(path),
    to = segments(newPath);
  const node = tokenNode(span, from);
  if (path === newPath) return files;
  if (newPath.startsWith(path + ".")) throw new Error("A token cannot become its own parent.");
  const storeIdentity = (source: string) => rememberPath(source, file, newPath, path);
  const parent = lookup(span, from.slice(0, -1));
  const oldName = from[from.length - 1],
    newName = to[to.length - 1];
  const sameGroup = from.slice(0, -1).join(".") === to.slice(0, -1).join(".");
  if (sameGroup) {
    if (parent.fields?.has(newName)) throw new Error(`Path already exists: ${newPath}`);
    const at = parent.fields!.get(oldName)!.key;
    const length = /^"(?:\\[\s\S]|[^"\\])*"/.exec(text.slice(at))![0].length;
    return {
      ...files,
      [file]: storeIdentity(replace(text, at, at + length, JSON.stringify(newName))),
    };
  }
  let raw = text.slice(node.start, node.end);
  // A node can inherit its type from a group it is leaving.
  function inherited(parts: string[]) {
    let group = value;
    let type = typeof group.$type === "string" ? group.$type : "";
    for (const part of parts.slice(0, -1)) {
      if (!own(group, part) || !object(group[part])) break;
      group = group[part] as Dictionary;
      if (typeof group.$type === "string") type = group.$type;
    }
    return type;
  }
  if (!node.fields!.has("$type") && inherited(from) !== inherited(to)) {
    const originalType = inherited(from);
    if (!originalType) throw new Error("Set an explicit type before moving into a typed group.");
    raw = insertMember(raw, indexText(raw), "$type", serialize(originalType));
  }
  const without = removeMember(text, parent, oldName);
  return { ...files, [file]: storeIdentity(insertToken(without, to, raw, file)) };
}

export function renameNativeToken(
  files: NativeFiles,
  file: string,
  path: string,
  newPath: string,
): NativeFiles {
  let next = renameNode(files, file, path, newPath);
  if (
    path === newPath ||
    listNativeTokens(files).filter((token) => token.path === path).length !== 1
  )
    return next;
  function references(value: unknown): unknown {
    if (value === `{${path}}`) return `{${newPath}}`;
    if (Array.isArray(value)) return value.map(references);
    if (object(value))
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, references(child)]),
      );
    return value;
  }
  for (const token of listNativeTokens(next)) {
    const value = references(token.value);
    if (JSON.stringify(value) !== JSON.stringify(token.value)) {
      next = editNativeToken(next, token.file, token.path, { value });
    }
  }
  return next;
}

const alias = (value: unknown) =>
  typeof value === "string" ? /^\{([^{}]+)\}$/.exec(value)?.[1] : undefined;
const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value);
const quantity = (value: unknown): boolean =>
  object(value) && finite(value.value) && typeof value.unit === "string" && !!value.unit.trim();
const color = (value: unknown): boolean =>
  object(value) &&
  typeof value.colorSpace === "string" &&
  Array.isArray(value.components) &&
  value.components.length === 3 &&
  value.components.every((v) => v === "none" || finite(v)) &&
  (value.alpha === undefined ||
    (typeof value.alpha === "number" && value.alpha >= 0 && value.alpha <= 1));
const family = (value: unknown): boolean =>
  (typeof value === "string" && !!value.trim()) ||
  (Array.isArray(value) &&
    value.length > 0 &&
    value.every((v) => typeof v === "string" && !!v.trim()));
const weight = (value: unknown): boolean =>
  (typeof value === "number" && value >= 1 && value <= 1000) ||
  (typeof value === "string" && !!value.trim());

function valueProblem(type: string, value: unknown): string | undefined {
  let valid: boolean;
  switch (type) {
    case "number":
    case "lineHeight":
      valid = finite(value);
      break;
    case "letterSpacing":
    case "dimension":
      valid = quantity(value);
      break;
    case "duration":
      valid = quantity(value) && object(value) && (value.unit === "ms" || value.unit === "s");
      break;
    case "color":
      valid = color(value);
      break;
    case "fontFamily":
      valid = family(value);
      break;
    case "fontWeight":
      valid = weight(value);
      break;
    case "cubicBezier":
      valid =
        Array.isArray(value) &&
        value.length === 4 &&
        value.every(finite) &&
        value[0] >= 0 &&
        value[0] <= 1 &&
        value[2] >= 0 &&
        value[2] <= 1;
      break;
    case "shadow": {
      const layers = Array.isArray(value) ? value : [value];
      valid =
        layers.length > 0 &&
        layers.every(
          (v) =>
            object(v) &&
            color(v.color) &&
            quantity(v.offsetX) &&
            quantity(v.offsetY) &&
            quantity(v.blur) &&
            (v.spread === undefined || quantity(v.spread)) &&
            (v.inset === undefined || typeof v.inset === "boolean"),
        );
      break;
    }
    case "typography":
      valid =
        object(value) &&
        family(value.fontFamily) &&
        quantity(value.fontSize) &&
        weight(value.fontWeight) &&
        quantity(value.letterSpacing) &&
        finite(value.lineHeight);
      break;
    default:
      return isTokenType(type) ? (tokenValueProblem(type, value) ?? undefined) : undefined;
  }
  return valid ? undefined : `Invalid ${type} value.`;
}

/** Resolve references against the effective theme, including references inside composite JSON values. */
export function resolveNativeTheme(
  files: NativeFiles,
  orderedFiles: readonly string[],
): { tokens: NativeToken[]; issues: NativeIssue[] } {
  const effective = new Map<string, NativeToken>();
  const issues: NativeIssue[] = [];
  for (const file of orderedFiles) {
    try {
      for (const token of tokensOf(files, file)) effective.set(token.path, token);
    } catch (error) {
      issues.push({
        file,
        path: "",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const resolved = new Map<string, NativeToken>();
  const active = new Set<string>();
  function resolve(path: string): NativeToken {
    const existing = resolved.get(path);
    if (existing) return existing;
    if (active.has(path)) throw new Error(`Reference cycle: ${[...active, path].join(" → ")}.`);
    const token = effective.get(path);
    if (!token) throw new Error(`Missing reference: {${path}}.`);
    active.add(path);
    try {
      const targetPath = alias(token.value);
      const target = targetPath !== undefined ? resolve(targetPath) : undefined;
      if (target && token.type && !compatibleTypes(token.type, target.type)) {
        throw new Error(
          `Reference to ${target.path} has type ${target.type}, expected ${token.type}.`,
        );
      }
      const type = token.type || target?.type || "";
      if (!type) throw new Error("Missing token type.");
      const value = target ? target.value : resolveValue(token.value);
      const problem = valueProblem(type, value);
      if (problem) throw new Error(`${token.path}: ${problem}`);
      const authorType = authoringType(type, token.extensions);
      if (authorType && authorType !== type) {
        const authorProblem = tokenValueProblem(authorType, value);
        if (authorProblem) throw new Error(`${token.path}: ${authorProblem}`);
      }
      const result = { ...token, type, value };
      resolved.set(path, result);
      return result;
    } finally {
      active.delete(path);
    }
  }
  function resolveValue(value: unknown): unknown {
    const target = alias(value);
    if (target !== undefined) return resolve(target).value;
    if (Array.isArray(value)) return value.map(resolveValue);
    if (object(value)) {
      if (own(value, "$ref")) throw new Error("JSON Pointer references are unsupported.");
      return Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, resolveValue(child)]),
      );
    }
    return value;
  }
  const tokens = [...effective.values()].map((token) => {
    try {
      return resolve(token.path);
    } catch (error) {
      issues.push({
        file: token.file,
        path: token.path,
        message: error instanceof Error ? error.message : String(error),
      });
      return token;
    }
  });
  return { tokens, issues };
}

export function validateNativeTheme(
  files: NativeFiles,
  orderedFiles: readonly string[],
): NativeIssue[] {
  return resolveNativeTheme(files, orderedFiles).issues;
}
