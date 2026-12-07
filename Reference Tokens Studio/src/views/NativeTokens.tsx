import {
  TokenTypeSelect,
  TokenValueEditor,
  TokenTabs,
  JsonValueInput,
} from "../components/TokenValueEditor";
import {
  authoringType,
  fromTokenDocument,
  toTokenDocument,
  typeExtensions,
  storageType,
  isTokenType,
  defaultTokenValue,
  tokenValueProblem,
  valueObject,
  compatibleTypes,
  type TokenValue,
  TYPE_LABELS,
} from "../lib/tokenCatalog";
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowUp,
  ArrowDown,
  FileJson,
  MoreVertical,
  PanelLeft,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  Button,
  CountBadge,
  IconButton,
  PanelHeader,
  RefPill,
  SidePanel,
  TreeGroup,
  TreeItem,
  Checkbox,
  Field,
  Modal,
  SearchInput,
  Select,
  Swatch,
  TextArea,
  TextInput,
} from "../components/ui";
import { colorFromDocument } from "../lib/colors";
import { changeNativeFile, type NativeFileAction } from "../lib/nativeFiles";
import { bulkNativeTokens, type NativeBulkAction } from "../lib/nativeLifecycle";
import {
  addNativeToken,
  deleteNativeToken,
  editNativeToken,
  listNativeTokens,
  renameNativeToken,
  type NativeFiles,
  type NativeToken,
} from "../lib/nativeDtcg";

export function valueText(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? "";
}
export function NativeValue({ value, type }: { value: unknown; type: string }) {
  let colour: string | undefined;
  if (type === "color") {
    if (typeof value === "string" && !value.startsWith("{")) colour = value;
    else if (typeof value === "object" && value !== null) {
      try {
        colour = colorFromDocument(value);
      } catch {
        /* Display authored value for unresolved components. */
      }
    }
  }
  let display = value;
  if (isTokenType(type)) {
    try {
      display = fromTokenDocument(type, value);
    } catch {
      /* Keep malformed source values inspectable. */
    }
  }
  const text = valueText(display);
  return (
    <span className="inline-flex max-w-full items-center gap-2" title={text}>
      {colour && <Swatch color={colour} />}
      {typeof value === "string" && /^\{[^{}]+\}$/.test(value) ? (
        <RefPill>{text}</RefPill>
      ) : (
        <code className="truncate text-[13px]">{text}</code>
      )}
    </span>
  );
}
const displayType = (token: NativeToken) =>
  authoringType(token.type, token.extensions) ?? token.type;
const typeLabel = (type: string) => (isTokenType(type) ? TYPE_LABELS[type] : type);
export function NativeTokenTable({
  tokens,
  onSelect,
  resolved,
  onBulk,
  studio = false,
  title = "All tokens",
  actions,
  folder = "",
}: {
  tokens: NativeToken[];
  studio?: boolean;
  title?: string;
  actions?: ReactNode;
  folder?: string;
  onSelect?: (token: NativeToken) => void;
  resolved?: Map<string, NativeToken>;
  onBulk?: (tokens: NativeToken[], action: NativeBulkAction, reason: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [descending, setDescending] = useState(false);
  const [type, setType] = useState("");
  const [page, setPage] = useState(0);
  const [lifecycle, setLifecycle] = useState("");
  const [selection, setSelection] = useState(new Set<string>());
  const [bulk, setBulk] = useState<NativeBulkAction | null>(null);
  const [reason, setReason] = useState("");
  const [bulkError, setBulkError] = useState("");
  const tokenKey = (token: NativeToken) => JSON.stringify([token.file, token.path]);
  const selected = tokens.filter((token) => selection.has(tokenKey(token)));
  function beginBulk(action: NativeBulkAction) {
    setBulk(action);
    setReason("");
    setBulkError("");
  }
  function applyBulk() {
    if (!bulk || !onBulk) return;
    try {
      onBulk(selected, bulk, reason);
      setSelection(new Set());
      setBulk(null);
    } catch (error) {
      setBulkError(error instanceof Error ? error.message : "Could not update these tokens.");
    }
  }
  const types = useMemo(
    () =>
      [...new Set(tokens.map(displayType))].sort((a, b) =>
        typeLabel(a).localeCompare(typeLabel(b)),
      ),
    [tokens],
  );
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return tokens
      .filter(
        (t) =>
          (!type || displayType(t) === type) &&
          (!lifecycle || (lifecycle === "deprecated" ? !!t.deprecated : !t.deprecated)) &&
          (!term ||
            [t.path, t.description, valueText(t.value)].some((v) =>
              v.toLowerCase().includes(term),
            )),
      )
      .sort(
        (a, b) =>
          (a.path.localeCompare(b.path) || a.file.localeCompare(b.file)) * (descending ? -1 : 1),
      );
  }, [query, tokens, type, lifecycle, descending]);
  const pageSize = 60;
  const activePage = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  const first = activePage * pageSize;
  return (
    <div className={studio ? "flex min-h-0 min-w-0 flex-1 flex-col" : "min-w-0 space-y-3"}>
      {studio && (
        <div className="flex min-h-[54px] shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <h1 className="mr-auto truncate text-base font-medium">{title}</h1>
          <IconButton
            label="Search repository tokens"
            aria-expanded={searchOpen}
            className="size-8 border border-control-line bg-control"
            onClick={() => setSearchOpen(!searchOpen)}
          >
            <Search size={17} />
          </IconButton>
          <IconButton
            label="Filter repository tokens"
            aria-expanded={filtersOpen}
            className="size-8 border border-control-line bg-control"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <SlidersHorizontal size={17} />
          </IconButton>
          {actions}
        </div>
      )}
      {(!studio || searchOpen || filtersOpen || query || type || lifecycle) && (
        <div
          className={
            studio
              ? "flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2"
              : "flex flex-wrap items-center gap-2"
          }
        >
          <SearchInput
            className="min-w-40 flex-1"
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(0);
            }}
            placeholder="Search token names, values or descriptions"
          />
          <Select
            aria-label="Filter by token type"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {typeLabel(t)}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by lifecycle status"
            value={lifecycle}
            onChange={(e) => {
              setLifecycle(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="deprecated">Deprecated</option>
          </Select>
        </div>
      )}
      {onBulk && !!selected.length && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
          <span className="mr-auto text-sm">{selected.length} selected</span>
          <Button size="sm" onClick={() => beginBulk("deprecate")}>
            Deprecate
          </Button>
          <Button size="sm" onClick={() => beginBulk("reactivate")}>
            Reactivate
          </Button>
          <Button size="sm" variant="danger" onClick={() => beginBulk("delete")}>
            Delete selected
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelection(new Set())}>
            Clear selection
          </Button>
        </div>
      )}
      <div
        className={
          studio ? "min-h-0 flex-1 overflow-auto" : "overflow-x-auto rounded-lg border border-line"
        }
      >
        <table className="w-full min-w-[920px] table-fixed border-separate border-spacing-0 text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-table-header text-xs uppercase text-fg-muted">
            <tr>
              {onBulk && (
                <th scope="col" className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-focus"
                    aria-label="Select all matching tokens"
                    disabled={!filtered.length}
                    checked={
                      !!filtered.length && filtered.every((token) => selection.has(tokenKey(token)))
                    }
                    onChange={(e) => {
                      const next = new Set(selection);
                      for (const token of filtered) {
                        if (e.target.checked) next.add(tokenKey(token));
                        else next.delete(tokenKey(token));
                      }
                      setSelection(next);
                    }}
                  />
                </th>
              )}
              <th
                scope="col"
                className="w-[20%] border-l border-line px-3 py-2 font-normal"
                aria-sort={descending ? "descending" : "ascending"}
              >
                <button
                  className="flex items-center gap-1 uppercase"
                  onClick={() => setDescending(!descending)}
                >
                  Name {descending ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                </button>
              </th>
              <th scope="col" className="w-24 border-l border-line px-3 py-2 font-normal">
                Type
              </th>
              <th scope="col" className="w-[16%] border-l border-line px-3 py-2 font-normal">
                Value
              </th>
              {resolved && (
                <th scope="col" className="w-[16%] border-l border-line px-3 py-2 font-normal">
                  Resolved
                </th>
              )}
              <th scope="col" className="border-l border-line px-3 py-2 font-normal">
                Description
              </th>
              <th scope="col" className="w-[18%] border-l border-line px-3 py-2 font-normal">
                Set
              </th>
              {onSelect && (
                <th className="w-10">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(first, first + pageSize).map((token) => {
              const match = resolved?.get(token.path);
              return (
                <tr
                  key={tokenKey(token)}
                  className={selection.has(tokenKey(token)) ? "bg-selected" : "hover:bg-hover"}
                >
                  {onBulk && (
                    <td className="h-10 border-b border-line px-3 py-2">
                      <input
                        type="checkbox"
                        className="size-3.5 accent-focus"
                        aria-label={"Select " + token.path + " in " + token.file}
                        checked={selection.has(tokenKey(token))}
                        onChange={(e) => {
                          const next = new Set(selection);
                          if (e.target.checked) next.add(tokenKey(token));
                          else next.delete(tokenKey(token));
                          setSelection(next);
                        }}
                      />
                    </td>
                  )}
                  <td className="h-10 border-b border-line px-3 py-2">
                    {onSelect ? (
                      <button
                        className="block w-full truncate text-left font-mono text-[13px] text-fg hover:text-accent-fg"
                        title={token.path}
                        onClick={() => onSelect(token)}
                      >
                        {token.path}
                      </button>
                    ) : (
                      <span className="block truncate font-mono text-xs" title={token.path}>
                        {token.path}
                      </span>
                    )}
                    {!!token.deprecated && (
                      <span
                        className="mt-1 block text-[11px] text-warning"
                        title={typeof token.deprecated === "string" ? token.deprecated : undefined}
                      >
                        Deprecated
                      </span>
                    )}
                  </td>
                  <td className="truncate border-b border-l border-line px-3 py-2 text-fg-muted">
                    {typeLabel(displayType(token))}
                  </td>
                  <td className="overflow-hidden border-b border-l border-line px-3 py-2 text-fg-muted">
                    <NativeValue type={token.type} value={token.value} />
                  </td>
                  {resolved && (
                    <td className="overflow-hidden border-b border-l border-line px-3 py-2 text-fg-muted">
                      {match && match.file === token.file ? (
                        <NativeValue type={match.type} value={match.value} />
                      ) : (
                        <span className="text-xs text-fg-dim">—</span>
                      )}
                    </td>
                  )}
                  <td
                    className="truncate border-b border-l border-line px-3 text-fg-subtle"
                    title={token.description}
                  >
                    {token.description || "—"}
                  </td>
                  <td
                    className="truncate border-b border-l border-line px-3 font-mono text-fg-muted"
                    title={token.file}
                  >
                    {(folder && token.file.startsWith(folder + "/")
                      ? token.file.slice(folder.length + 1)
                      : token.file
                    ).replace(/\.json$/i, "")}
                  </td>
                  {onSelect && (
                    <td className="border-b border-line px-1">
                      <IconButton
                        label={`Edit ${token.path} in ${token.file}`}
                        onClick={() => onSelect(token)}
                      >
                        <MoreVertical size={16} />
                      </IconButton>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filtered.length && (
          <p className="p-5 text-sm text-fg-subtle">No tokens match this view.</p>
        )}
      </div>
      <div
        className={
          studio
            ? "flex min-h-9 shrink-0 items-center justify-between gap-2 border-t border-line bg-sidebar px-4 text-xs text-fg-muted"
            : "flex items-center justify-between gap-2 text-xs text-fg-subtle"
        }
      >
        <span>
          {filtered.length
            ? `${first + 1}–${Math.min(first + pageSize, filtered.length)} of ${filtered.length} tokens`
            : "0 tokens"}
        </span>
        {filtered.length > pageSize && (
          <div className="flex gap-2">
            <Button size="sm" disabled={!activePage} onClick={() => setPage(activePage - 1)}>
              Previous
            </Button>
            <Button
              size="sm"
              disabled={first + pageSize >= filtered.length}
              onClick={() => setPage(activePage + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </div>
      <Modal
        open={bulk !== null}
        onClose={() => setBulk(null)}
        title={
          bulk === "delete"
            ? "Delete selected tokens?"
            : bulk === "deprecate"
              ? "Deprecate selected tokens"
              : "Reactivate selected tokens"
        }
        footer={
          <>
            <Button onClick={() => setBulk(null)}>Cancel</Button>
            <Button variant={bulk === "delete" ? "danger" : "primary"} onClick={applyBulk}>
              Apply to draft
            </Button>
          </>
        }
      >
        <p className="text-sm">
          {selected.length} tokens will be{" "}
          {bulk === "delete"
            ? "removed from"
            : bulk === "deprecate"
              ? "marked deprecated in"
              : "reactivated in"}{" "}
          this draft.
        </p>
        {bulk === "deprecate" && (
          <Field label="Deprecation reason" className="mt-4">
            <TextArea
              value={reason}
              rows={2}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional replacement or migration guidance"
            />
          </Field>
        )}
        {bulkError && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {bulkError}
          </p>
        )}
      </Modal>
    </div>
  );
}

export function TokenEditor({
  files,
  file: initialFile,
  token,
  onSave,
  onClose,
}: {
  files: NativeFiles;
  file: string;
  token?: NativeToken;
  onSave: (files: NativeFiles) => void;
  onClose: () => void;
}) {
  const initialType = token ? (authoringType(token.type, token.extensions) ?? token.type) : "color";
  const [file, setFile] = useState(initialFile);
  const [path, setPath] = useState(token?.path ?? "");
  const [type, setType] = useState(initialType);
  const [value, setValue] = useState<TokenValue>(() => {
    if (!token) return defaultTokenValue("color");
    try {
      return isTokenType(initialType)
        ? fromTokenDocument(initialType, token.value)
        : (token.value as TokenValue);
    } catch {
      return token.value as TokenValue;
    }
  });
  const [valueEdited, setValueEdited] = useState(false);
  const [description, setDescription] = useState(token?.description ?? "");
  const [extensions, setExtensions] = useState<Record<string, unknown>>(token?.extensions ?? {});
  const [deprecated, setDeprecated] = useState(!!token?.deprecated);
  const [reason, setReason] = useState(
    typeof token?.deprecated === "string" ? token.deprecated : "",
  );
  const [error, setError] = useState("");
  const [editorError, setEditorError] = useState("");
  const [extensionsError, setExtensionsError] = useState("");
  const [tab, setTab] = useState("Token");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const known = isTokenType(type);
  const category = valueObject(extensions.tokensPlatform)
    ? String(extensions.tokensPlatform.category ?? "")
    : "";
  const sourceValue =
    token && !valueEdited ? token.value : known ? toTokenDocument(type, value) : value;
  const sourceType = token && type === initialType ? token.type : known ? storageType(type) : type;
  const sourceExtensions =
    token &&
    type === initialType &&
    JSON.stringify(extensions) === JSON.stringify(token.extensions ?? {})
      ? extensions
      : known
        ? (typeExtensions(type, extensions) ?? {})
        : extensions;
  const valueError = known && (valueEdited || !token) ? tokenValueProblem(type, value) : null;
  const updateValue = (next: TokenValue) => {
    setValue(next);
    setValueEdited(true);
  };
  function save() {
    try {
      if (editorError || extensionsError || valueError)
        throw new Error(editorError || extensionsError || valueError!);
      if (!path.trim()) throw new Error("Enter a token name.");
      if (!Object.prototype.hasOwnProperty.call(files, file))
        throw new Error("Choose a token set.");
      let next = files;
      const fields = {
        type: sourceType,
        value: sourceValue,
        description,
        deprecated: deprecated ? reason.trim() || true : false,
        extensions: sourceExtensions,
      };
      if (!token) next = addNativeToken(files, file, path.trim(), fields);
      else {
        if (path.trim() !== token.path)
          next = renameNativeToken(next, file, token.path, path.trim());
        const changes: Parameters<typeof editNativeToken>[3] = {};
        if (valueEdited && JSON.stringify(sourceValue) !== JSON.stringify(token.value))
          changes.value = sourceValue;
        if (sourceType !== token.type) changes.type = sourceType;
        if (description !== token.description) changes.description = description;
        if (JSON.stringify(sourceExtensions) !== JSON.stringify(token.extensions ?? {})) {
          const renamed =
            path.trim() !== token.path
              ? listNativeTokens(next, file).find((t) => t.path === path.trim())
              : undefined;
          const identity = renamed?.originalPath ?? token.originalPath;
          changes.extensions = identity
            ? {
                ...sourceExtensions,
                tokensPlatform: {
                  ...(valueObject(sourceExtensions.tokensPlatform)
                    ? sourceExtensions.tokensPlatform
                    : {}),
                  originalPath: identity,
                },
              }
            : sourceExtensions;
        }
        if (fields.deprecated !== (token.deprecated ?? false))
          changes.deprecated = fields.deprecated;
        if (Object.keys(changes).length) next = editNativeToken(next, file, path.trim(), changes);
      }
      onSave(next);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this token.");
    }
  }
  const candidates = useMemo(() => {
    try {
      return listNativeTokens(files, file)
        .filter((t) => t.path !== token?.path && compatibleTypes(t.type, sourceType))
        .map((t) => t.path);
    } catch {
      return [];
    }
  }, [files, file, sourceType, token?.path]);
  return (
    <Modal
      open
      presentation="drawer"
      width={640}
      onClose={onClose}
      title={token ? "Edit Token" : "Create Token"}
      tabs={<TokenTabs value={tab} onChange={setTab} />}
      footer={
        <>
          {token && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                if (!confirmDelete) setConfirmDelete(true);
                else {
                  try {
                    onSave(deleteNativeToken(files, file, token.path));
                    onClose();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Could not delete token.");
                  }
                }
              }}
            >
              {confirmDelete ? "Confirm deletion" : "Delete token"}
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!!editorError || !!extensionsError || !!valueError}
            onClick={save}
          >
            {token ? "Save to draft" : "Create Token"}
          </Button>
        </>
      }
    >
      <div className={tab === "Token" ? "space-y-5" : "hidden"}>
        <Field label="Token Name *">
          <TextInput
            autoFocus
            className="h-10"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="color.action.primary"
          />
        </Field>
        <Field label="Token Type *">
          <TokenTypeSelect
            value={type}
            onChange={(next) => {
              setType(next);
              updateValue(defaultTokenValue(next));
              setEditorError("");
            }}
          />
        </Field>
        {known ? (
          <TokenValueEditor
            key={type}
            type={type}
            value={value}
            onChange={updateValue}
            onError={setEditorError}
            references={candidates}
          />
        ) : (
          <JsonValueInput value={value} onChange={updateValue} onError={setEditorError} />
        )}
        {valueError && (
          <p role="alert" className="text-sm text-danger">
            {valueError}
          </p>
        )}
        <Field label="Description">
          <TextArea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe this token…"
          />
        </Field>
        <Field label="Token Set *">
          <Select
            className="h-10"
            value={file}
            disabled={!!token}
            onChange={(e) => setFile(e.target.value)}
          >
            {Object.keys(files)
              .sort()
              .map((path) => (
                <option key={path}>{path}</option>
              ))}
          </Select>
        </Field>
        <Field label="Category">
          <TextInput
            className="h-10"
            value={category}
            placeholder="e.g. colors"
            onChange={(e) =>
              setExtensions({
                ...extensions,
                tokensPlatform: {
                  ...(valueObject(extensions.tokensPlatform) ? extensions.tokensPlatform : {}),
                  category: e.target.value,
                },
              })
            }
          />
        </Field>
        <Checkbox label="Mark as deprecated" checked={deprecated} onChange={setDeprecated} />
        {deprecated && (
          <Field label="Deprecation reason">
            <TextInput
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Replacement or migration guidance"
            />
          </Field>
        )}
      </div>
      <div className={tab === "Extensions" ? "space-y-3" : "hidden"}>
        <p className="text-sm text-fg-muted">
          Optional namespaced metadata, preserved with this token.
        </p>
        <JsonValueInput
          label="Token extensions"
          objectOnly
          value={extensions}
          onError={setExtensionsError}
          onChange={(next) => {
            if (valueObject(next)) setExtensions(next);
          }}
        />
      </div>
      {tab === "Raw" && (
        <pre className="overflow-auto rounded-lg border border-line bg-sunken p-4 text-xs">
          {JSON.stringify(
            {
              $type: sourceType,
              $value: sourceValue,
              $description: description,
              $extensions: sourceExtensions,
              $deprecated: deprecated ? reason || true : false,
            },
            null,
            2,
          )}
        </pre>
      )}
      {confirmDelete && (
        <p className="mt-4 text-sm text-warning">
          This removes {token?.path} from your draft. Review its references before committing.
        </p>
      )}
      {(error || (tab !== "Token" && editorError) || (tab !== "Extensions" && extensionsError)) && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error || (tab !== "Extensions" && extensionsError) || editorError}
        </p>
      )}
    </Modal>
  );
}

export function NativeTokens({
  files,
  folder,
  onSave,
  readOnly,
  resolved,
  singleFile,
}: {
  files: NativeFiles;
  folder: string;
  onSave: (files: NativeFiles) => void;
  readOnly: boolean;
  resolved: Map<string, NativeToken>;
  singleFile?: string;
}) {
  const [selected, setSelected] = useState("");
  const [panel, setPanel] = useState(false);
  const [newTokenFile, setNewTokenFile] = useState("");
  const [editor, setEditor] = useState<NativeToken | "new" | null>(null);
  const [fileAction, setFileAction] = useState<NativeFileAction | null>(null);
  const [newPath, setNewPath] = useState("");
  const [error, setError] = useState("");
  const paths = Object.keys(files).sort();
  const file =
    singleFile && paths.includes(singleFile)
      ? singleFile
      : paths.includes(selected)
        ? selected
        : "";
  const relative = (path: string) =>
    folder && path.startsWith(folder + "/") ? path.slice(folder.length + 1) : path;
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const path of Object.keys(files)) {
      try {
        result[path] = listNativeTokens(files, path).length;
      } catch {
        result[path] = 0;
      }
    }
    return result;
  }, [files]);
  const groups = paths.reduce<Record<string, string[]>>((result, path) => {
    const name = relative(path),
      index = name.lastIndexOf("/");
    const group = index < 0 ? "" : name.slice(0, index);
    (result[group] ??= []).push(path);
    return result;
  }, {});
  const listing = useMemo(() => {
    try {
      return { tokens: listNativeTokens(files, file || undefined), error: "" };
    } catch (e) {
      return { tokens: [], error: e instanceof Error ? e.message : "Could not read tokens." };
    }
  }, [files, file]);
  function applyFileAction() {
    if (!fileAction) return;
    try {
      onSave(changeNativeFile(files, folder, file, fileAction, newPath));
      setSelected(fileAction === "delete" ? "" : folder + "/" + newPath.trim());
      setFileAction(null);
      setNewPath("");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the file.");
    }
  }
  function createFile() {
    if (singleFile) {
      try {
        onSave({ [singleFile]: "{}\n" });
        setSelected(singleFile);
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not create the token file.");
      }
      return;
    }
    setError("");
    setNewPath("");
    setFileAction("create");
  }
  const treeItem = (path: string) => (
    <TreeItem
      key={path}
      active={file === path}
      title={relative(path)}
      onClick={() => {
        setSelected(path);
        setPanel(false);
      }}
      trailing={<CountBadge>{counts[path]}</CountBadge>}
    >
      {relative(path)
        .split("/")
        .pop()
        ?.replace(/\.json$/i, "")}
    </TreeItem>
  );
  return (
    <section className="flex min-h-0 min-w-0 flex-1">
      <SidePanel open={panel} onClose={() => setPanel(false)} label="Repository token sets">
        <PanelHeader
          title="Token sets"
          action={
            <IconButton
              label="Create token file"
              disabled={readOnly || (!!singleFile && paths.includes(singleFile))}
              onClick={createFile}
            >
              <Plus size={17} />
            </IconButton>
          }
        />
        <div className="min-h-0 flex-1 overflow-auto px-2 pb-3">
          {!singleFile && (
            <button
              type="button"
              className={`mb-1 flex h-8 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-hover ${!file ? "bg-active text-fg" : ""}`}
              onClick={() => {
                setSelected("");
                setPanel(false);
              }}
              aria-current={!file ? "page" : undefined}
            >
              All tokens <CountBadge>{Object.values(counts).reduce((a, b) => a + b, 0)}</CountBadge>
            </button>
          )}
          {Object.entries(groups).map(([name, items]) =>
            name ? (
              <TreeGroup
                key={name}
                label={name}
                count={items.reduce((sum, path) => sum + counts[path], 0)}
              >
                {items.map(treeItem)}
              </TreeGroup>
            ) : (
              items.map(treeItem)
            ),
          )}
        </div>
        {!singleFile && (
          <div className="border-t border-line p-3">
            <Select
              aria-label="Token file actions"
              disabled={readOnly || !file}
              value=""
              onChange={(event) => {
                const action = event.target.value as NativeFileAction;
                if (!action) return;
                setError("");
                setFileAction(action);
                setNewPath(
                  action === "copy"
                    ? relative(file).replace(/\.json$/i, "-copy.json")
                    : relative(file),
                );
              }}
            >
              <option value="">File actions…</option>
              <option value="copy">Copy file</option>
              <option value="rename">Rename file</option>
              <option value="delete">Delete file</option>
            </Select>
          </div>
        )}
      </SidePanel>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {singleFile && error && (
          <p role="alert" className="p-4 text-sm text-danger">
            {error}
          </p>
        )}
        {listing.error ? (
          <div className="space-y-3 p-4">
            <Button className="lg:hidden" onClick={() => setPanel(true)}>
              <PanelLeft size={17} /> Show repository token sets
            </Button>
            <p role="alert" className="text-sm text-danger">
              {listing.error}
            </p>
          </div>
        ) : (
          <NativeTokenTable
            key={file}
            studio
            title={file ? relative(file).replace(/\.json$/i, "") : "All tokens"}
            folder={folder}
            tokens={listing.tokens}
            onSelect={readOnly ? undefined : setEditor}
            resolved={resolved}
            actions={
              <>
                <IconButton
                  label="Show repository token sets"
                  className="lg:hidden"
                  onClick={() => setPanel(true)}
                >
                  <PanelLeft size={17} />
                </IconButton>
                <Button
                  variant="primary"
                  disabled={!paths.length || readOnly}
                  onClick={() => {
                    setNewTokenFile(file || paths[0]);
                    setEditor("new");
                  }}
                >
                  <Plus size={16} />
                  New token
                </Button>
              </>
            }
            onBulk={
              readOnly
                ? undefined
                : (tokens, action, reason) =>
                    onSave(bulkNativeTokens(files, tokens, action, reason))
            }
          />
        )}
      </div>
      {editor && (
        <TokenEditor
          files={files}
          file={editor === "new" ? newTokenFile : editor.file}
          token={editor === "new" ? undefined : editor}
          onSave={onSave}
          onClose={() => setEditor(null)}
        />
      )}
      <Modal
        open={fileAction !== null}
        onClose={() => setFileAction(null)}
        title={
          fileAction === "create"
            ? "New token file"
            : fileAction === "copy"
              ? "Copy token file"
              : fileAction === "rename"
                ? "Rename token file"
                : "Delete token file?"
        }
        description={folder + "/"}
        footer={
          <>
            <Button onClick={() => setFileAction(null)}>Cancel</Button>
            <Button
              variant={fileAction === "delete" ? "danger" : "primary"}
              onClick={applyFileAction}
            >
              Apply to draft
            </Button>
          </>
        }
      >
        {fileAction === "delete" ? (
          <p className="text-sm">{file} will be removed from this draft.</p>
        ) : (
          <Field label="File path">
            <TextInput
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              placeholder="brand/acme.json"
            />
          </Field>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
      </Modal>
    </section>
  );
}
