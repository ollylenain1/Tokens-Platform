import { useMemo, useState } from "react";
import { FileJson, Plus } from "lucide-react";
import {
  Button,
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
  const text = valueText(value);
  return (
    <span className="inline-flex max-w-full items-center gap-2" title={text}>
      {colour && <Swatch color={colour} />}
      <code className="truncate text-xs">{text}</code>
    </span>
  );
}
export function NativeTokenTable({
  tokens,
  onSelect,
  resolved,
  onBulk,
}: {
  tokens: NativeToken[];
  onSelect?: (token: NativeToken) => void;
  resolved?: Map<string, NativeToken>;
  onBulk?: (tokens: NativeToken[], action: NativeBulkAction, reason: string) => void;
}) {
  const [query, setQuery] = useState("");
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
  const types = useMemo(() => [...new Set(tokens.map((token) => token.type))].sort(), [tokens]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return tokens.filter(
      (t) =>
        (!type || t.type === type) &&
        (!lifecycle || (lifecycle === "deprecated" ? !!t.deprecated : !t.deprecated)) &&
        (!term ||
          [t.path, t.description, valueText(t.value)].some((v) => v.toLowerCase().includes(term))),
    );
  }, [query, tokens, type, lifecycle]);
  const pageSize = 60;
  const activePage = Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1));
  const first = activePage * pageSize;
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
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
            <option key={t}>{t}</option>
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
      {onBulk && !!selected.length && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line-strong p-3">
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
      <div className="overflow-x-auto rounded-lg border border-line-strong">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-sidebar text-xs text-fg-subtle">
            <tr>
              {onBulk && (
                <th scope="col" className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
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
              <th scope="col" className="w-[41%] px-3 py-2 font-normal">
                Token
              </th>
              <th scope="col" className="hidden w-[16%] px-3 py-2 font-normal md:table-cell">
                Type
              </th>
              <th scope="col" className="px-3 py-2 font-normal">
                {resolved ? "Authored value" : "Value"}
              </th>
              {resolved && (
                <th scope="col" className="px-3 py-2 font-normal">
                  Resolved value
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(first, first + pageSize).map((token) => {
              const match = resolved?.get(token.path);
              return (
                <tr key={tokenKey(token)} className="border-t border-line hover:bg-hover">
                  {onBulk && (
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={"Select " + token.path}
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
                  <td className="px-3 py-2">
                    {onSelect ? (
                      <button
                        className="block w-full truncate text-left font-mono text-[13px] text-accent-fg hover:underline"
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
                  <td className="hidden truncate px-3 py-2 text-xs text-fg-subtle md:table-cell">
                    {token.type}
                  </td>
                  <td className="overflow-hidden px-3 py-2 text-fg-muted">
                    <NativeValue type={token.type} value={token.value} />
                  </td>
                  {resolved && (
                    <td className="overflow-hidden px-3 py-2 text-fg-muted">
                      {match && match.file === token.file ? (
                        <NativeValue type={match.type} value={match.value} />
                      ) : (
                        <span className="text-xs text-fg-dim">—</span>
                      )}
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
      <div className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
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

function TokenEditor({
  files,
  file,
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
  const [path, setPath] = useState(token?.path ?? "");
  const [type, setType] = useState(token?.type ?? "color");
  const [value, setValue] = useState(
    JSON.stringify(
      token ? token.value : { colorSpace: "srgb", components: [1, 1, 1], alpha: 1 },
      null,
      2,
    ),
  );
  const [description, setDescription] = useState(token?.description ?? "");
  const [deprecated, setDeprecated] = useState(!!token?.deprecated);
  const [deprecationReason, setDeprecationReason] = useState(
    typeof token?.deprecated === "string" ? token.deprecated : "",
  );
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  function save() {
    try {
      const newPath = path.trim(),
        newType = type.trim();
      if (!newPath || !newType) throw new Error("Enter a token path and type.");
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        throw new Error("Enter valid JSON. Put text and aliases in double quotes.");
      }
      let next = files;
      if (!token)
        next = addNativeToken(files, file, newPath, {
          type: newType,
          value: parsed,
          ...(description ? { description } : {}),
          ...(deprecated ? { deprecated: deprecationReason.trim() || true } : {}),
        });
      else {
        if (newPath !== token.path) next = renameNativeToken(next, file, token.path, newPath);
        const patch: {
          value?: unknown;
          description?: string;
          type?: string;
          deprecated?: boolean | string;
        } = {};
        if (JSON.stringify(parsed) !== JSON.stringify(token.value)) patch.value = parsed;
        if (description !== token.description) patch.description = description;
        if (newType !== token.type) patch.type = newType;
        const nextStatus = deprecated ? deprecationReason.trim() || true : false;
        if (
          deprecated !== !!token.deprecated ||
          deprecationReason !== (typeof token.deprecated === "string" ? token.deprecated : "")
        )
          patch.deprecated = nextStatus;
        if (Object.keys(patch).length) next = editNativeToken(next, file, newPath, patch);
      }
      onSave(next);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this token.");
    }
  }
  function remove() {
    try {
      if (token) onSave(deleteNativeToken(files, file, token.path));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete this token.");
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={token ? "Edit token" : "Create token"}
      description={file}
      width={560}
      footer={
        <>
          {token && (
            <Button
              className="mr-auto"
              variant="danger"
              onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))}
            >
              {confirmDelete ? "Confirm deletion" : "Delete token"}
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Save to draft
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Token path">
          <TextInput
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="color.action.primary"
          />
        </Field>
        <Field label="Token type">
          <TextInput value={type} onChange={(e) => setType(e.target.value)} placeholder="color" />
        </Field>
        <Field
          label="Value (JSON)"
          hint={
            'Use a quoted string for an alias, such as "{color.blue.500}". Objects and arrays keep their JSON structure.'
          }
        >
          <TextArea
            className="font-mono"
            rows={7}
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <Field label="Description">
          <TextArea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Checkbox checked={deprecated} onChange={setDeprecated} label="Deprecated" />
        {deprecated && (
          <Field label="Deprecation reason">
            <TextArea
              rows={2}
              value={deprecationReason}
              onChange={(e) => setDeprecationReason(e.target.value)}
              placeholder="Optional replacement or migration guidance"
            />
          </Field>
        )}
        {confirmDelete && (
          <p className="text-sm text-warning">
            This will remove {token?.path} from your draft. Check its references in the theme
            preview before committing.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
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
  const [editor, setEditor] = useState<NativeToken | "new" | null>(null);
  const [fileAction, setFileAction] = useState<NativeFileAction | null>(null);
  const [newPath, setNewPath] = useState("");
  const [error, setError] = useState("");
  const paths = Object.keys(files).sort();
  const file = paths.includes(selected)
    ? selected
    : (paths.find((p) => p.endsWith("/mode/light.json")) ?? paths[0] ?? "");
  const listing = useMemo(() => {
    try {
      return { tokens: file ? listNativeTokens(files, file) : [], error: "" };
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
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Token file" className="min-w-44 max-w-lg flex-1">
          <Select value={file} onChange={(e) => setSelected(e.target.value)}>
            {!file && <option value="">No files</option>}
            {paths.map((p) => (
              <option value={p} key={p}>
                {folder && p.startsWith(folder + "/") ? p.slice(folder.length + 1) : p}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          disabled={readOnly || (!!singleFile && !!file)}
          onClick={() => {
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
          }}
        >
          <FileJson size={14} />
          {singleFile ? "Create token file" : "New file"}
        </Button>
        {!singleFile && (
          <Select
            aria-label="Token file actions"
            disabled={readOnly || !file}
            value=""
            onChange={(e) => {
              const action = e.target.value as NativeFileAction;
              if (!action) return;
              setError("");
              setFileAction(action);
              const relative = file.slice(folder.length + 1);
              setNewPath(action === "copy" ? relative.replace(/\.json$/i, "-copy.json") : relative);
            }}
          >
            <option value="">File actions…</option>
            <option value="copy">Copy file</option>
            <option value="rename">Rename file</option>
            <option value="delete">Delete file</option>
          </Select>
        )}
        <Button
          variant="primary"
          disabled={!file || !!listing.error || readOnly}
          onClick={() => setEditor("new")}
        >
          <Plus size={14} />
          New token
        </Button>
      </div>
      {singleFile && error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {listing.error ? (
        <p role="alert" className="text-sm text-danger">
          {listing.error}
        </p>
      ) : (
        <NativeTokenTable
          key={file}
          tokens={listing.tokens}
          onSelect={readOnly ? undefined : setEditor}
          resolved={resolved}
          onBulk={
            readOnly
              ? undefined
              : (tokens, action, reason) => onSave(bulkNativeTokens(files, tokens, action, reason))
          }
        />
      )}
      {editor && (
        <TokenEditor
          files={files}
          file={file}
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
