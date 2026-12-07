import { PrimitiveInspector, SemanticInspector } from "./TokensView";
import type { PrimitiveToken, SemanticToken } from "../lib/types";
import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  MoreVertical,
  PanelLeft,
  Plus,
  Search,
  SlidersHorizontal,
  SwatchBook,
  Upload,
  X,
} from "lucide-react";
import { useStore } from "../state/store";
import { NEW_TOKEN, SEMANTIC_SET, useUI } from "../state/ui";
import { browserTokens, selectionKey, type BrowserToken } from "../lib/tokenBrowser";
import { formatValue, isReference, TYPE_LABELS } from "../lib/tokens";
import { ISSUE_LABELS } from "../lib/resolve";
import { WorkspaceSetPanel } from "../components/WorkspaceSetPanel";
import { BulkTokensDialog } from "../components/BulkTokensDialog";
import { ImportDialog } from "../components/ImportDialog";
import {
  Button,
  Field,
  IconButton,
  Menu,
  MenuItem,
  Modal,
  RefPill,
  SearchInput,
  Select,
  ValuePreview,
  thClass,
} from "../components/ui";

export function AllTokensView() {
  const { data, branch, issues, state } = useStore();
  const { navigate } = useUI();
  const [panel, setPanel] = useState(false);
  const [search, setSearch] = useState(false);
  const [filters, setFilters] = useState(false);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [brand, setBrand] = useState(data.brands[0]?.id ?? "");
  const [descending, setDescending] = useState(false);
  const [selection, setSelection] = useState(new Set<string>());
  const [bulk, setBulk] = useState(false);
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [editing, setEditing] = useState<BrowserToken | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; row: BrowserToken } | null>(null);
  const rows = useMemo(() => browserTokens(data, brand), [data, brand]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter(
        ({ token, setName, raw }) =>
          (!type || token.type === type) &&
          (!status || (status === "deprecated" ? !!token.deprecated : !token.deprecated)) &&
          (!q ||
            [token.path, token.description, setName, formatValue(raw)].some((text) =>
              text.toLowerCase().includes(q),
            )),
      )
      .sort(
        (a, b) =>
          (a.token.path.localeCompare(b.token.path) || a.setName.localeCompare(b.setName)) *
          (descending ? -1 : 1),
      );
  }, [rows, query, type, status, descending]);
  const selected = rows.filter((row) => selection.has(selectionKey(row)));
  const open = (row: BrowserToken) => setEditing(row);
  const toggle = (row: BrowserToken, checked: boolean) =>
    setSelection((current) => {
      const next = new Set(current);
      if (checked) next.add(selectionKey(row));
      else next.delete(selectionKey(row));
      return next;
    });

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <WorkspaceSetPanel open={panel} onClose={() => setPanel(false)} />
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-[54px] shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <IconButton label="Show token sets" className="lg:hidden" onClick={() => setPanel(true)}>
            <PanelLeft size={17} />
          </IconButton>
          <h1 className="mr-auto text-base font-medium">All tokens</h1>
          {!!data.brands.length && (
            <label
              className="flex items-center gap-1.5 text-fg-muted"
              title="Resolve semantic tokens using this brand’s Base appearance"
            >
              <SwatchBook size={17} className="max-sm:hidden" />
              <Select
                aria-label="Preview theme"
                value={data.brands.some((item) => item.id === brand) ? brand : data.brands[0]?.id}
                onChange={(event) => setBrand(event.target.value)}
                className="w-32"
              >
                {data.brands.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <IconButton
            label="Search tokens"
            aria-expanded={search}
            className="size-8 border border-control-line bg-control"
            onClick={() => setSearch(!search)}
          >
            <Search size={17} />
          </IconButton>
          <IconButton
            label="Filter tokens"
            aria-expanded={filters}
            className={`size-8 border border-control-line bg-control ${type || status ? "text-accent-fg" : ""}`}
            onClick={() => setFilters(!filters)}
          >
            <SlidersHorizontal size={17} />
          </IconButton>
          <IconButton
            label="Import tokens"
            className="size-8 border border-control-line bg-control"
            onClick={() => setImporting(true)}
          >
            <Upload size={17} />
          </IconButton>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus size={16} />
            New token
          </Button>
        </div>
        {(search || filters || query || type || status) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
            {(search || query) && (
              <SearchInput
                autoFocus
                value={query}
                onChange={setQuery}
                placeholder="Search names, values or sets"
                className="min-w-48 flex-1"
              />
            )}
            {(filters || type || status) && (
              <>
                <Select
                  aria-label="Filter by type"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                >
                  <option value="">All types</option>
                  {[...new Set(rows.map((row) => row.token.type))].sort().map((item) => (
                    <option key={item} value={item}>
                      {TYPE_LABELS[item]}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by status"
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="deprecated">Deprecated</option>
                </Select>
              </>
            )}
            <IconButton
              label="Clear and close filters"
              onClick={() => {
                setQuery("");
                setType("");
                setStatus("");
                setSearch(false);
                setFilters(false);
              }}
            >
              <X size={16} />
            </IconButton>
          </div>
        )}
        {(issues.length > 0 || selected.length > 0) && (
          <div className="flex min-h-9 shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
            {selected.length ? (
              <>
                <span className="mr-auto text-xs text-fg-muted">{selected.length} selected</span>
                <Button size="sm" onClick={() => setBulk(true)}>
                  Bulk edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelection(new Set())}>
                  Clear selection
                </Button>
              </>
            ) : (
              <button
                className="rounded-full bg-accent-subtle px-2.5 py-1 text-xs font-medium text-accent-fg"
                onClick={() => setShowIssues(true)}
              >
                {issues.length} validation {issues.length === 1 ? "issue" : "issues"}
              </button>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[960px] table-fixed border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr>
                <th className={`${thClass} w-10`}>
                  <input
                    type="checkbox"
                    aria-label="Select all matching tokens"
                    className="size-3.5 accent-focus"
                    disabled={!visible.length}
                    checked={
                      !!visible.length && visible.every((row) => selection.has(selectionKey(row)))
                    }
                    onChange={(event) => {
                      const next = new Set(selection);
                      visible.forEach((row) =>
                        event.target.checked
                          ? next.add(selectionKey(row))
                          : next.delete(selectionKey(row)),
                      );
                      setSelection(next);
                    }}
                  />
                </th>
                <th
                  className={`${thClass} w-[20%] border-l`}
                  aria-sort={descending ? "descending" : "ascending"}
                >
                  <button
                    className="flex items-center gap-1 uppercase"
                    onClick={() => setDescending(!descending)}
                  >
                    Name {descending ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                  </button>
                </th>
                <th className={`${thClass} w-24 border-l`}>Type</th>
                <th className={`${thClass} w-[16%] border-l`}>Value</th>
                <th className={`${thClass} w-[16%] border-l`}>Resolved</th>
                <th className={`${thClass} border-l`}>Description</th>
                <th className={`${thClass} w-[17%] border-l`}>Set</th>
                <th className={`${thClass} w-10`}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr
                  key={selectionKey(row)}
                  className={selection.has(selectionKey(row)) ? "bg-selected" : "hover:bg-hover"}
                >
                  <td className="h-10 border-b border-line px-3">
                    <input
                      type="checkbox"
                      className="size-3.5 accent-focus"
                      aria-label={`Select ${row.token.path} in ${row.setName}`}
                      checked={selection.has(selectionKey(row))}
                      onChange={(event) => toggle(row, event.target.checked)}
                    />
                  </td>
                  <td className="h-10 border-b border-l border-line px-2">
                    <button
                      className="block w-full truncate text-left font-mono text-fg hover:text-accent-fg"
                      title={row.token.path}
                      onClick={() => open(row)}
                    >
                      {row.token.path}
                    </button>
                  </td>
                  <td
                    className="truncate border-b border-l border-line px-2 text-fg-muted"
                    title={TYPE_LABELS[row.token.type]}
                  >
                    {TYPE_LABELS[row.token.type]}
                  </td>
                  <td className="border-b border-l border-line px-2">
                    {typeof row.raw === "string" && isReference(row.raw) ? (
                      <RefPill>{row.raw}</RefPill>
                    ) : (
                      <span className="block truncate font-mono" title={formatValue(row.raw)}>
                        {formatValue(row.raw) || "—"}
                      </span>
                    )}
                  </td>
                  <td className="border-b border-l border-line px-2">
                    {row.resolution?.error ? (
                      <span className="text-danger" title={row.resolution.error.message}>
                        Unresolved
                      </span>
                    ) : (
                      <span className="flex items-center gap-2 overflow-hidden">
                        <ValuePreview type={row.token.type} value={row.resolution?.value ?? null} />
                        <span
                          className="truncate font-mono"
                          title={
                            row.resolution?.value == null ? "" : formatValue(row.resolution.value)
                          }
                        >
                          {row.resolution?.value == null ? "—" : formatValue(row.resolution.value)}
                        </span>
                      </span>
                    )}
                  </td>
                  <td
                    className="truncate border-b border-l border-line px-2 text-fg-subtle"
                    title={row.token.description}
                  >
                    {row.token.deprecated ? (
                      <span className="text-warning">Deprecated · </span>
                    ) : null}
                    {row.token.description || "—"}
                  </td>
                  <td
                    className="truncate border-b border-l border-line px-2 font-mono text-fg-muted"
                    title={row.setName}
                  >
                    {row.setName}
                  </td>
                  <td className="border-b border-line px-1">
                    <IconButton
                      label={`Actions for ${row.token.path} in ${row.setName}`}
                      onClick={(event) => setMenu({ anchor: event.currentTarget, row })}
                    >
                      <MoreVertical size={16} />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <p className="p-8 text-center text-sm text-fg-subtle">No tokens match this view.</p>
          )}
        </div>
        <footer className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-t border-line bg-sidebar px-4 text-xs text-fg-muted">
          <span>{selected.length ? `${selected.length} selected` : ""}</span>
          <span>
            {visible.length} tokens · {data.primitiveSets.length + 1} sets · {branch.name}
          </span>
        </footer>
      </section>
      <Menu anchor={menu?.anchor ?? null} onClose={() => setMenu(null)} align="end">
        <MenuItem
          onSelect={() => {
            if (menu) open(menu.row);
            setMenu(null);
          }}
        >
          Edit token
        </MenuItem>
        <MenuItem
          onSelect={() => {
            if (menu) {
              setSelection(new Set([selectionKey(menu.row)]));
              setBulk(true);
            }
            setMenu(null);
          }}
        >
          Manage lifecycle
        </MenuItem>
      </Menu>
      {bulk && (
        <BulkTokensDialog
          tokens={selected.map((row) => row.token)}
          setId={null}
          entries={selected}
          onClose={() => {
            setBulk(false);
            setSelection(new Set());
          }}
        />
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
      <Modal
        open={showIssues}
        onClose={() => setShowIssues(false)}
        title="Validation issues"
        description="Resolve these issues before publishing your workspace."
        footer={<Button onClick={() => setShowIssues(false)}>Close</Button>}
      >
        <ul className="divide-y divide-line">
          {issues.map((issue, index) => (
            <li key={`${issue.key}:${index}`} className="space-y-2 py-3 first:pt-0">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-danger">{ISSUE_LABELS[issue.kind]}</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setShowIssues(false);
                    if (issue.scope === "primitive" || issue.scope === "semantic") {
                      navigate({
                        view: "tokens",
                        setId: issue.setId ?? SEMANTIC_SET,
                        tokenId: issue.tokenId ?? null,
                      });
                    } else {
                      navigate({
                        view: "themes",
                        brandId: issue.brandId ?? null,
                        focusTokenId: issue.scope === "mapping" ? (issue.tokenId ?? null) : null,
                      });
                    }
                  }}
                >
                  Review
                </Button>
              </div>
              <p className="break-all font-mono text-xs">{issue.path}</p>
              <p className="text-sm text-fg-muted">{issue.message}</p>
            </li>
          ))}
        </ul>
      </Modal>
      {creating &&
        (data.primitiveSets[0] ? (
          <PrimitiveInspector
            set={data.primitiveSets[0]}
            token={null}
            tokenPath={state.settings.tokenPath}
            onClose={() => setCreating(false)}
          />
        ) : (
          <SemanticInspector token={null} onClose={() => setCreating(false)} />
        ))}
      {editing &&
        (editing.setId ? (
          <PrimitiveInspector
            set={data.primitiveSets.find((set) => set.id === editing.setId)!}
            token={editing.token as PrimitiveToken}
            tokenPath={state.settings.tokenPath}
            onClose={() => setEditing(null)}
          />
        ) : (
          <SemanticInspector
            token={editing.token as SemanticToken}
            onClose={() => setEditing(null)}
          />
        ))}
    </div>
  );
}
