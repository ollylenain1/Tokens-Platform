import { toDtcgValue } from "../lib/exporters";
import {
  TokenValueEditor,
  TokenTypeSelect,
  TokenTabs,
  JsonValueInput,
} from "../components/TokenValueEditor";
import {
  referencedPaths,
  compatibleTypes,
  valueObject,
  typeExtensions,
  storageType,
} from "../lib/tokenCatalog";
import { AllTokensView } from "./AllTokensView";
import { WorkspaceSetPanel } from "../components/WorkspaceSetPanel";
import { ALL_TOKENS } from "../state/ui";
import { TokenSetDialog } from "../components/TokenSetDialog";
import { composedSet, brandSetIds } from "../lib/sets";
import { DeprecationField } from "../components/DeprecationField";
import { BulkTokensDialog } from "../components/BulkTokensDialog";
import { validColor } from "../lib/colors";
import { ImportDialog } from "../components/ImportDialog";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Link2,
  PanelLeft,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  MoreVertical,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type {
  PrimitiveSet,
  PrimitiveToken,
  ProjectData,
  SemanticToken,
  ShadowValue,
  TokenType,
  TokenValue,
} from "../lib/types";
import {
  ISSUE_LABELS,
  brandContext,
  resolveSemantic,
  resolveValue,
  setContext,
  type Issue,
  type Resolution,
} from "../lib/resolve";
import {
  countPrimitiveReferences,
  countSemanticReferences,
  removePrimitive,
  removeSemantic,
  renamePrimitiveReferences,
  renameSemanticReferences,
  updateSet,
  upsertPrimitive,
  upsertSemantic,
} from "../lib/mutations";
import { normalizeDir } from "../lib/exporters";
import {
  TOKEN_TYPES,
  TYPE_LABELS,
  cn,
  defaultValueFor,
  formatValue,
  isHexColor,
  isReference,
  normalizeHex,
  pluralize,
  refPath,
  shadowToCss,
  uid,
  validateLiteral,
  validatePath,
} from "../lib/tokens";
import { useStore } from "../state/store";
import { NEW_TOKEN, SEMANTIC_SET, useUI } from "../state/ui";
import {
  Button,
  Checkbox,
  CountBadge,
  EmptyState,
  IconButton,
  Modal,
  Menu,
  MenuItem,
  PanelHeader,
  RefPill,
  ResolutionChain,
  SearchInput,
  Segmented,
  Select,
  ShadowSwatch,
  SidePanel,
  Swatch,
  TextArea,
  TextInput,
  TreeGroup,
  TreeItem,
  ValuePreview,
  thClass,
} from "../components/ui";

type AnyToken = PrimitiveToken | SemanticToken;

interface Usage {
  kind: "semantic" | "primitive";
  path: string;
  tokenId: string;
  brandId?: string;
}

/** Who references each primitive path: aliases inside the set and mappings of brands that use it. */
function primitiveUsages(data: ProjectData, set: PrimitiveSet): Map<string, Usage[]> {
  const index = new Map<string, Usage[]>();
  const add = (path: string, usage: Usage) => index.set(path, [...(index.get(path) ?? []), usage]);
  for (const token of set.tokens) {
    for (const target of new Set(referencedPaths(token.value)))
      add(target, { kind: "primitive", path: token.path, tokenId: token.id });
  }
  for (const brand of data.brands) {
    if (!brandSetIds(brand).includes(set.id)) continue;
    const mapping = data.mappings[brand.id] ?? {};
    for (const token of data.semantic) {
      const reference = mapping[token.id];
      if (reference && isReference(reference)) {
        add(refPath(reference), {
          kind: "semantic",
          path: token.path,
          tokenId: token.id,
          brandId: brand.id,
        });
      }
    }
  }
  return index;
}

function semanticUsages(data: ProjectData, path: string): Usage[] {
  const usages: Usage[] = [];
  for (const brand of data.brands) {
    const mapping = data.mappings[brand.id] ?? {};
    for (const token of data.semantic) {
      const reference = mapping[token.id];
      if (reference && isReference(reference) && refPath(reference) === path) {
        usages.push({ kind: "semantic", path: token.path, tokenId: token.id, brandId: brand.id });
      }
    }
  }
  return usages;
}

function groupByRoot<T extends { path: string }>(tokens: T[]): { group: string; tokens: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const token of tokens) {
    const key = token.path.split(".")[0] || token.path;
    const list = groups.get(key);
    if (list) list.push(token);
    else groups.set(key, [token]);
  }
  return [...groups].map(([group, list]) => ({ group, tokens: list }));
}

function pathProblem(
  path: string,
  taken: string[],
  scope: string,
  foreign: { paths: string[]; scope: string }[] = [],
): string | null {
  const invalid = validatePath(path);
  if (invalid) return invalid;
  if (taken.includes(path)) return `${path} already exists in ${scope}.`;
  const clash = (paths: string[]) =>
    paths.find(
      (other) => other === path || other.startsWith(`${path}.`) || path.startsWith(`${other}.`),
    );
  const local = clash(taken);
  if (local) return `Clashes with ${local}: a name can’t be both a token and a group.`;
  for (const layer of foreign) {
    const hit = clash(layer.paths);
    if (hit) return `Collides with ${hit} in ${layer.scope}.`;
  }
  return null;
}

function literalProblem(type: TokenType, value: TokenValue): string | null {
  if (typeof value === "string" && isReference(value.trim())) return null;
  return validateLiteral(type, value);
}

function cleanValue(type: TokenType, value: TokenValue): TokenValue {
  const color = (raw: string) => (isHexColor(raw.trim()) ? raw.trim().toLowerCase() : raw.trim());
  if (typeof value !== "string") return value;
  return type === "text" ? value : type === "color" ? color(value) : value.trim();
}

function alphaSuffix(hex: string): string {
  const value = hex.trim();
  return isHexColor(value) && value.length === 9 ? value.slice(7) : "";
}

function PathLabel({ path }: { path: string }) {
  const index = path.lastIndexOf(".");
  return (
    <span className="block min-w-0 truncate font-mono text-[13px]" title={path}>
      {index > 0 && <span className="text-fg-muted">{path.slice(0, index + 1)}</span>}
      <span className="text-fg">{path.slice(index + 1)}</span>
    </span>
  );
}

export function TokensView() {
  const { nav } = useUI();
  return nav.setId === ALL_TOKENS ? <AllTokensView /> : <TokenSetView />;
}

function TokenSetView() {
  const { state, data, issues, edit } = useStore();
  const { nav, navigate, toast } = useUI();
  const [panelOpen, setPanelOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [actionsAnchor, setActionsAnchor] = useState<HTMLElement | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [setDialog, setSetDialog] = useState<"new" | "edit" | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TokenType | "all">("all");
  const [collapsed, setCollapsed] = useState<string[]>([]);

  const semanticView = nav.setId === SEMANTIC_SET;
  const set = semanticView
    ? null
    : (data.primitiveSets.find((s) => s.id === nav.setId) ?? data.primitiveSets[0] ?? null);
  const scopeKey = semanticView ? SEMANTIC_SET : (set?.id ?? "");
  const tokens: AnyToken[] = semanticView ? data.semantic : (set?.tokens ?? []);
  const creating = nav.tokenId === NEW_TOKEN;
  const selected =
    !creating && nav.tokenId ? (tokens.find((t) => t.id === nav.tokenId) ?? null) : null;
  const selectedId = selected?.id ?? null;

  useEffect(() => {
    if (!semanticView && set && set.id !== nav.setId) navigate({ setId: set.id });
  }, [semanticView, set, nav.setId, navigate]);

  useEffect(() => {
    if (nav.tokenId && nav.tokenId !== NEW_TOKEN && !tokens.some((t) => t.id === nav.tokenId)) {
      navigate({ tokenId: null });
    }
  }, [nav.tokenId, tokens, navigate]);

  useEffect(() => {
    if (!selectedId) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById(`token-row-${selectedId}`)?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [selectedId]);

  const tokenIssues = useMemo(() => {
    const map = new Map<string, Issue>();
    for (const issue of issues) {
      if (!issue.tokenId || map.has(issue.tokenId)) continue;
      const relevant = semanticView
        ? issue.scope === "semantic"
        : issue.scope === "primitive" && issue.setId === set?.id;
      if (relevant) map.set(issue.tokenId, issue);
    }
    return map;
  }, [issues, semanticView, set?.id]);

  const primitiveResolutions = useMemo(() => {
    const map = new Map<string, Resolution>();
    if (!set) return map;
    const context = setContext(set);
    for (const token of set.tokens)
      map.set(token.id, resolveValue(context, token.value, token.type, [token.path]));
    return map;
  }, [set]);

  const semanticResolutions = useMemo(() => {
    const map = new Map<string, Resolution>();
    if (!semanticView) return map;
    for (const brand of data.brands) {
      const context = brandContext(data, brand);
      for (const token of data.semantic)
        map.set(`${brand.id}:${token.id}`, resolveSemantic(data, context, brand, token));
    }
    return map;
  }, [data, semanticView]);

  const usages = useMemo(
    () => (set ? primitiveUsages(data, set) : new Map<string, Usage[]>()),
    [data, set],
  );

  const q = query.trim().toLowerCase();
  const visible = tokens.filter(
    (token) =>
      (typeFilter === "all" || token.type === typeFilter) &&
      (statusFilter === "all" ||
        (statusFilter === "deprecated"
          ? token.deprecated !== undefined && token.deprecated !== false
          : token.deprecated === undefined || token.deprecated === false)) &&
      (!q ||
        token.path.toLowerCase().includes(q) ||
        token.description.toLowerCase().includes(q) ||
        ("value" in token && formatValue(token.value).toLowerCase().includes(q))),
  );
  const groups = groupByRoot(visible);
  const typesPresent = TOKEN_TYPES.filter((type) => tokens.some((t) => t.type === type));
  const setBrands = set ? data.brands.filter((b) => brandSetIds(b).includes(set.id)) : [];

  const selectSet = (setId: string) => {
    navigate({ setId, tokenId: null });
    setQuery("");
    setTypeFilter("all");
    setStatusFilter("all");
    setPanelOpen(false);
  };

  const toggleGroup = (group: string) => {
    const key = `${scopeKey}:${group}`;
    setCollapsed((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    );
  };

  const saveInline = (token: PrimitiveToken, draft: string): string | null => {
    if (!set) return null;
    const value = cleanValue(token.type, draft);
    if (value === token.value) return null;
    const problem = literalProblem(token.type, value);
    if (problem) return problem;
    const setId = set.id;
    edit(
      (d) =>
        updateSet(d, setId, (s) => ({
          ...s,
          tokens: s.tokens.map((t) => (t.id === token.id ? { ...t, value } : t)),
        })),
      {
        kind: "edit",
        message: `Updated ${token.path}`,
        detail: `${set.name} · ${formatValue(token.value)} → ${formatValue(value)}`,
      },
    );
    toast(`Updated ${token.path}`);
    return null;
  };

  const subtitle = semanticView
    ? `${pluralize(data.semantic.length, "token")} · shared contract, resolved per brand`
    : set
      ? `${pluralize(set.tokens.length, "token")} · ${setBrands.length ? `used by ${setBrands.map((b) => b.name).join(", ")}` : "not used by any brand"}`
      : "";

  const setIssueCount = (setId: string) =>
    issues.filter((i) =>
      setId === SEMANTIC_SET
        ? i.scope === "semantic"
        : i.scope === "primitive" && i.setId === setId,
    ).length;

  const columnCount = semanticView ? 3 + data.brands.length : 5;
  const tokenPath = normalizeDir(state.settings.tokenPath);

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <WorkspaceSetPanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        onSelect={selectSet}
      />

      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-[54px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2 md:px-4">
          <IconButton
            label="Show token sets"
            className="lg:hidden"
            onClick={() => setPanelOpen(true)}
          >
            <PanelLeft size={16} />
          </IconButton>
          <div className="min-w-0">
            <h1 className="truncate text-base font-medium text-fg">
              {semanticView ? "semantic" : (set?.name ?? "No sets")}
            </h1>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <IconButton
              label="Search tokens"
              className="size-8 border border-control-line bg-control"
              onClick={() => setSearchOpen(!searchOpen)}
            >
              <Search size={17} />
            </IconButton>
            <IconButton
              label="Filter tokens"
              className="size-8 border border-control-line bg-control"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontal size={17} />
            </IconButton>
            <IconButton
              label="Import tokens"
              className="size-8 border border-control-line bg-control"
              onClick={() => setImportOpen(true)}
            >
              <Upload size={17} />
            </IconButton>
            <IconButton
              label="Token set actions"
              className="size-8 border border-control-line bg-control"
              onClick={(event) => setActionsAnchor(event.currentTarget)}
            >
              <MoreVertical size={17} />
            </IconButton>
            <Button
              variant="primary"
              onClick={() => navigate({ tokenId: NEW_TOKEN })}
              disabled={!semanticView && !set}
            >
              <Plus size={15} />
              New token
            </Button>
          </div>
        </div>

        {(searchOpen || filtersOpen || query || typeFilter !== "all" || statusFilter !== "all") && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Filter tokens"
              className="min-w-40 flex-1"
            />
            <Select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as TokenType | "all")}
            >
              <option value="all">All types</option>
              {typesPresent.map((type) => (
                <option key={type} value={type}>
                  {TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="deprecated">Deprecated</option>
            </Select>
            <IconButton
              label="Clear and close filters"
              onClick={() => {
                setSearchOpen(false);
                setFiltersOpen(false);
                setQuery("");
                setTypeFilter("all");
                setStatusFilter("all");
              }}
            >
              <X size={16} />
            </IconButton>
          </div>
        )}
        <Menu anchor={actionsAnchor} onClose={() => setActionsAnchor(null)} align="end">
          <MenuItem
            disabled={!visible.length}
            onSelect={() => {
              setBulkOpen(true);
              setActionsAnchor(null);
            }}
          >
            Bulk edit tokens
          </MenuItem>
          <MenuItem
            disabled={!set}
            onSelect={() => {
              setSetDialog("edit");
              setActionsAnchor(null);
            }}
          >
            Manage token set
          </MenuItem>
          <MenuItem
            onSelect={() => {
              setSetDialog("new");
              setActionsAnchor(null);
            }}
          >
            New token set
          </MenuItem>
        </Menu>
        {setDialog && (
          <TokenSetDialog
            set={setDialog === "edit" ? (set ?? undefined) : undefined}
            onClose={() => setSetDialog(null)}
          />
        )}
        {bulkOpen && (
          <BulkTokensDialog
            tokens={visible}
            setId={set?.id ?? null}
            onClose={() => setBulkOpen(false)}
          />
        )}
        {importOpen && <ImportDialog onClose={() => setImportOpen(false)} />}
        <div className="flex min-h-0 flex-1">
          <div className="min-h-0 min-w-0 flex-1 overflow-auto">
            {tokens.length > 0 && (
              <table className="w-full border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th
                      className={cn(thClass, "left-0 z-30")}
                      style={{ width: 288, minWidth: 220 }}
                    >
                      Token
                    </th>
                    {semanticView ? (
                      <>
                        <th
                          className={cn(thClass, "border-l border-line")}
                          style={{ width: 112, minWidth: 104 }}
                        >
                          Type
                        </th>
                        {data.brands.map((brand) => (
                          <th
                            key={brand.id}
                            className={cn(thClass, "border-l border-line")}
                            style={{ width: 220, minWidth: 180 }}
                          >
                            <span className="flex items-center gap-2">
                              <span
                                className="size-2 shrink-0 rounded-full"
                                style={{ backgroundColor: brand.color }}
                              />
                              <span className="truncate">{brand.name}</span>
                            </span>
                          </th>
                        ))}
                        <th
                          className={cn(thClass, "border-l border-line")}
                          style={{ minWidth: 220 }}
                        >
                          Description
                        </th>
                      </>
                    ) : (
                      <>
                        <th
                          className={cn(thClass, "border-l border-line")}
                          style={{ width: 280, minWidth: 210 }}
                        >
                          Value
                        </th>
                        <th
                          className={cn(thClass, "border-l border-line")}
                          style={{ width: 112, minWidth: 104 }}
                        >
                          Type
                        </th>
                        <th
                          className={cn(thClass, "border-l border-line")}
                          style={{ minWidth: 200 }}
                        >
                          Description
                        </th>
                        <th
                          className={cn(thClass, "border-l border-line text-right")}
                          style={{ width: 92, minWidth: 88 }}
                        >
                          Used by
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                {groups.map(({ group, tokens: groupTokens }) => {
                  const isCollapsed = collapsed.includes(`${scopeKey}:${group}`) && !q;
                  return (
                    <tbody key={group}>
                      <tr>
                        <td
                          colSpan={columnCount}
                          className="h-8 border-b border-line bg-canvas p-0"
                        >
                          <button
                            type="button"
                            onClick={() => toggleGroup(group)}
                            aria-expanded={!isCollapsed}
                            className="sticky left-0 flex h-8 items-center gap-1.5 px-2 font-mono text-xs text-fg-subtle hover:text-fg"
                          >
                            <ChevronRight
                              size={13}
                              className={cn("transition-transform", !isCollapsed && "rotate-90")}
                            />
                            {group}
                            <span className="text-fg-dim">{groupTokens.length}</span>
                          </button>
                        </td>
                      </tr>
                      {!isCollapsed &&
                        groupTokens.map((token) => {
                          const isSelected = token.id === selectedId;
                          const issue = tokenIssues.get(token.id);
                          const cellBg = isSelected
                            ? "bg-selected"
                            : "bg-canvas group-hover:bg-hover";
                          const cell = cn("h-10 border-b border-l border-line px-3", cellBg);
                          return (
                            <tr
                              key={token.id}
                              id={`token-row-${token.id}`}
                              aria-selected={isSelected}
                              onClick={() => navigate({ tokenId: token.id })}
                              className="group cursor-pointer"
                            >
                              <td
                                className={cn(
                                  "sticky left-0 z-10 h-10 border-b border-line px-3",
                                  isSelected ? "bg-selected" : "bg-canvas group-hover:bg-hover",
                                )}
                              >
                                {isSelected && (
                                  <span
                                    aria-hidden
                                    className="absolute inset-y-0 left-0 w-0.5 bg-accent-fg"
                                  />
                                )}
                                <div className="flex min-w-0 items-center gap-2">
                                  <button
                                    type="button"
                                    aria-label={`Edit ${token.path}`}
                                    className="min-w-0 text-left"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      navigate({ tokenId: token.id });
                                    }}
                                  >
                                    <PathLabel path={token.path} />
                                  </button>
                                  {token.deprecated !== undefined && token.deprecated !== false && (
                                    <span
                                      className="text-xs text-warning"
                                      title={
                                        typeof token.deprecated === "string" ? token.deprecated : ""
                                      }
                                    >
                                      Deprecated
                                    </span>
                                  )}
                                  {issue && (
                                    <span title={issue.message} className="shrink-0 text-danger">
                                      <TriangleAlert
                                        size={14}
                                        aria-label={ISSUE_LABELS[issue.kind]}
                                      />
                                    </span>
                                  )}
                                </div>
                              </td>
                              {"value" in token ? (
                                <>
                                  <td className={cn(cell, "relative px-2")}>
                                    <PrimitiveValueCell
                                      token={token}
                                      resolution={primitiveResolutions.get(token.id)!}
                                      onSave={(draft) => saveInline(token, draft)}
                                      onOpen={() => navigate({ tokenId: token.id })}
                                    />
                                  </td>
                                  <td className={cn(cell, "text-[13px] text-fg-subtle")}>
                                    {TYPE_LABELS[token.type]}
                                  </td>
                                  <td
                                    className={cn(
                                      cell,
                                      "max-w-0 truncate text-[13px] text-fg-subtle",
                                    )}
                                    title={token.description}
                                  >
                                    {token.description || <span className="text-fg-dim">—</span>}
                                  </td>
                                  <td className={cn(cell, "text-right text-[13px] tabular-nums")}>
                                    {(usages.get(token.path)?.length ?? 0) > 0 ? (
                                      <span className="text-fg-muted">
                                        {usages.get(token.path)!.length}
                                      </span>
                                    ) : (
                                      <span className="text-fg-dim">—</span>
                                    )}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className={cn(cell, "text-[13px] text-fg-subtle")}>
                                    {TYPE_LABELS[token.type]}
                                  </td>
                                  {data.brands.map((brand) => (
                                    <td key={brand.id} className={cell}>
                                      <ResolvedValue
                                        raw={data.mappings[brand.id]?.[token.id] ?? ""}
                                        resolution={semanticResolutions.get(
                                          `${brand.id}:${token.id}`,
                                        )!}
                                      />
                                    </td>
                                  ))}
                                  <td
                                    className={cn(
                                      cell,
                                      "max-w-0 truncate text-[13px] text-fg-subtle",
                                    )}
                                    title={token.description}
                                  >
                                    {token.description || <span className="text-fg-dim">—</span>}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                    </tbody>
                  );
                })}
              </table>
            )}
            {tokens.length === 0 ? (
              <EmptyState
                icon={<Plus size={18} />}
                title={`${semanticView ? "The semantic contract" : (set?.name ?? "This set")} is empty`}
                action={
                  <Button
                    variant="primary"
                    onClick={() => navigate({ tokenId: NEW_TOKEN })}
                    disabled={!semanticView && !set}
                  >
                    <Plus size={15} />
                    New token
                  </Button>
                }
              >
                {semanticView
                  ? "Add semantic tokens, then map them to primitives for each brand in Themes."
                  : "Add primitives here, then map semantic tokens to them in Themes."}
              </EmptyState>
            ) : (
              visible.length === 0 && (
                <EmptyState
                  icon={<Search size={18} />}
                  title="No tokens match"
                  action={
                    <Button
                      onClick={() => {
                        setQuery("");
                        setTypeFilter("all");
                        setStatusFilter("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                >
                  Try a different name, value, or type.
                </EmptyState>
              )
            )}
          </div>

          {(creating || selected) &&
            (semanticView ? (
              <SemanticInspector
                key={selected ? `${selected.id}:${JSON.stringify(selected)}` : "new-semantic"}
                token={selected as SemanticToken | null}
                onClose={() => navigate({ tokenId: null })}
              />
            ) : (
              set && (
                <PrimitiveInspector
                  key={selected ? `${selected.id}:${JSON.stringify(selected)}` : `new-${set.id}`}
                  set={set}
                  token={selected as PrimitiveToken | null}
                  tokenPath={tokenPath}
                  onClose={() => navigate({ tokenId: null })}
                />
              )
            ))}
        </div>
        <footer
          className="flex min-h-9 shrink-0 items-center justify-end border-t border-line bg-sidebar px-4 text-xs text-fg-muted"
          title={subtitle}
        >
          {visible.length} tokens · {semanticView ? "semantic" : set?.name} · {state.currentBranch}
        </footer>
      </section>
    </div>
  );
}

function ResolvedValue({ raw, resolution }: { raw: string; resolution: Resolution }) {
  if (!raw) return <span className="text-[13px] text-danger">Not mapped</span>;
  if (resolution.error) {
    return (
      <span
        className="flex min-w-0 items-center gap-1.5 text-[13px] text-danger"
        title={resolution.error.message}
      >
        <TriangleAlert size={14} className="shrink-0" />
        <span className="truncate">{ISSUE_LABELS[resolution.error.kind]}</span>
      </span>
    );
  }
  return (
    <span
      className="flex min-w-0 items-center gap-2"
      title={`${raw} → ${formatValue(resolution.value)}`}
    >
      <ValuePreview type={resolution.type} value={resolution.value} />
      <span className="truncate font-mono text-[13px] text-fg">
        {formatValue(resolution.value)}
      </span>
    </span>
  );
}

function PrimitiveValueCell({
  token,
  resolution,
  onSave,
  onOpen,
}: {
  token: PrimitiveToken;
  resolution: Resolution;
  onSave: (draft: string) => string | null;
  onOpen: () => void;
}) {
  const { toast } = useUI();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const raw = typeof token.value === "string" ? token.value : null;
  const reference = raw !== null && isReference(raw);

  const close = () => {
    setDraft(null);
    setError(null);
  };

  if (draft !== null) {
    return (
      <>
        <input
          autoFocus
          value={draft}
          spellCheck={false}
          aria-label={`Value for ${token.path}`}
          aria-invalid={!!error}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              const problem = onSave(draft);
              if (problem) setError(problem);
              else close();
            } else if (event.key === "Escape") {
              event.preventDefault();
              close();
            }
          }}
          onBlur={() => {
            const problem = onSave(draft);
            if (problem) toast(`Not saved: ${problem}`, "error");
            close();
          }}
          className={cn(
            "h-7 w-full rounded-md border bg-sunken px-2 font-mono text-[13px] text-fg outline-none focus-visible:outline-none",
            error ? "border-danger-line" : "border-focus",
          )}
        />
        {error && (
          <span className="absolute left-2 top-full z-30 mt-0.5 rounded-md border border-danger-line bg-danger-subtle px-2 py-1 text-xs text-danger shadow-popover">
            {error}
          </span>
        )}
      </>
    );
  }

  return (
    <button
      type="button"
      title={raw === null ? "Edit composite value" : "Edit value"}
      onClick={(event) => {
        event.stopPropagation();
        if (raw === null) onOpen();
        else setDraft(raw);
      }}
      className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-hover"
    >
      {resolution.error ? (
        <TriangleAlert size={15} className="shrink-0 text-danger" />
      ) : (
        <ValuePreview type={resolution.type} value={resolution.value} />
      )}
      {reference ? (
        <>
          <RefPill tone={resolution.error ? "error" : "default"}>{raw}</RefPill>
          {!resolution.error && token.type !== "shadow" && (
            <span className="min-w-0 truncate font-mono text-xs text-fg-subtle">
              {formatValue(resolution.value)}
            </span>
          )}
        </>
      ) : (
        <span className="min-w-0 truncate font-mono text-[13px] text-fg">
          {formatValue(token.value)}
        </span>
      )}
    </button>
  );
}

function InspectorShell({
  eyebrow,
  title,
  onClose,
  footer,
  children,
  tabs,
}: {
  eyebrow: string;
  tabs?: ReactNode;
  title: string;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      description={eyebrow}
      footer={footer}
      tabs={tabs}
      presentation="drawer"
      width={640}
    >
      {children}
    </Modal>
  );
}

function FormRow({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-fg-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs leading-relaxed text-danger">{error}</p>
      ) : hint ? (
        <div className="mt-1.5 text-xs leading-relaxed text-fg-subtle">{hint}</div>
      ) : null}
    </div>
  );
}

function ColorWell({ color, onPick }: { color: string | null; onPick: (hex: string) => void }) {
  const valid = !!color && validColor(color);
  return (
    <label
      title="Pick a color"
      className="relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-line-strong bg-sunken transition-colors hover:border-line-hover"
    >
      <Swatch color={valid ? color : "transparent"} size={16} />
      <input
        type="color"
        aria-label="Pick a color"
        value={valid ? normalizeHex(color).slice(0, 7) : "#000000"}
        onChange={(event) => onPick(event.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  );
}

function ReferenceSuggestions({
  value,
  candidates,
  onPick,
}: {
  value: string;
  candidates: { path: string }[];
  onPick: (reference: string) => void;
}) {
  const typed = value.trim();
  if (!typed.startsWith("{") || isReference(typed)) return null;
  const q = typed.replace(/^\{/, "").replace(/\}$/, "").toLowerCase();
  const matches = candidates.filter((c) => c.path.toLowerCase().includes(q)).slice(0, 6);
  if (!matches.length) return null;
  return (
    <div
      className="mt-1.5 rounded-lg border border-line-strong bg-sunken p-1"
      role="listbox"
      aria-label="Matching tokens"
    >
      {matches.map((candidate) => (
        <button
          key={candidate.path}
          type="button"
          role="option"
          aria-selected={false}
          onClick={() => onPick(`{${candidate.path}}`)}
          className="flex h-7 w-full items-center rounded-md px-2 text-left font-mono text-xs text-fg-muted hover:bg-hover hover:text-fg"
        >
          {candidate.path}
        </button>
      ))}
    </div>
  );
}

function UsageList({ usages, emptyText }: { usages: Usage[]; emptyText: string }) {
  const { data } = useStore();
  const { navigate } = useUI();
  return (
    <section className="mt-6">
      <h3 className="mb-2 flex items-center gap-2 text-xs font-medium text-fg-muted">
        Referenced by <CountBadge>{usages.length}</CountBadge>
      </h3>
      {usages.length === 0 ? (
        <p className="text-xs leading-relaxed text-fg-subtle">{emptyText}</p>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-line">
          {usages.map((usage) => {
            const brand = data.brands.find((b) => b.id === usage.brandId);
            return (
              <li
                key={`${usage.kind}:${usage.brandId ?? ""}:${usage.tokenId}`}
                className="border-b border-line last:border-b-0"
              >
                <button
                  type="button"
                  onClick={() =>
                    usage.kind === "semantic"
                      ? navigate({
                          view: "themes",
                          focusTokenId: usage.tokenId,
                          brandId: usage.brandId ?? null,
                        })
                      : navigate({ tokenId: usage.tokenId })
                  }
                  className="flex h-9 w-full items-center gap-2 px-2.5 text-left transition-colors hover:bg-hover"
                >
                  {brand ? (
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: brand.color }}
                    />
                  ) : (
                    <Link2 size={12} className="shrink-0 text-fg-dim" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">
                    {usage.path}
                  </span>
                  <span className="shrink-0 text-[11px] text-fg-subtle">
                    {brand ? brand.name : "alias"}
                  </span>
                  <ArrowUpRight size={13} className="shrink-0 text-fg-dim" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="shrink-0 text-fg-subtle">{label}</span>
      <span className="min-w-0 truncate font-mono text-[11px] text-fg-dim" title={value}>
        {value}
      </span>
    </div>
  );
}

function DeleteDialog({
  open,
  path,
  usages,
  description,
  onClose,
  onConfirm,
}: {
  open: boolean;
  path: string;
  usages: Usage[];
  description: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { data } = useStore();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Delete ${path}?`}
      description={description}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm}>
            <Trash2 size={14} />
            {usages.length ? "Delete anyway" : "Delete token"}
          </Button>
        </>
      }
    >
      {usages.length ? (
        <div className="space-y-3">
          <div className="flex gap-2.5 rounded-lg border border-danger-line bg-danger-subtle p-3 text-[13px] leading-relaxed text-danger">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" />
            <span>
              {pluralize(usages.length, "reference")} will break. They’re flagged as missing and
              block publishing for the affected brands until you remap them.
            </span>
          </div>
          <ul className="space-y-1">
            {usages.slice(0, 6).map((usage) => {
              const brand = data.brands.find((b) => b.id === usage.brandId);
              return (
                <li
                  key={`${usage.brandId ?? ""}:${usage.tokenId}`}
                  className="flex items-center gap-2 text-xs"
                >
                  {brand ? (
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: brand.color }}
                    />
                  ) : (
                    <Link2 size={12} className="shrink-0 text-fg-dim" />
                  )}
                  <span className="truncate font-mono text-fg-muted">{usage.path}</span>
                  <span className="ml-auto shrink-0 text-fg-subtle">{brand?.name ?? "alias"}</span>
                </li>
              );
            })}
            {usages.length > 6 && (
              <li className="text-xs text-fg-subtle">and {usages.length - 6} more</li>
            )}
          </ul>
        </div>
      ) : (
        <p className="text-[13px] leading-relaxed text-fg-muted">
          Nothing references this token, so no mappings break.
        </p>
      )}
    </Modal>
  );
}

export function PrimitiveInspector({
  set: initialSet,
  token,
  tokenPath,
  onClose,
}: {
  set: PrimitiveSet;
  token: PrimitiveToken | null;
  tokenPath: string;
  onClose: () => void;
}) {
  const { data, edit } = useStore();
  const { navigate, toast } = useUI();
  const [setId, setSetId] = useState(initialSet.id);
  const set = data.primitiveSets.find((item) => item.id === setId) ?? initialSet;
  const creatingSemantic = !token && setId === SEMANTIC_SET;
  const [tab, setTab] = useState("Token");
  const [extensions, setExtensions] = useState<Record<string, unknown>>(token?.extensions ?? {});
  const [editorError, setEditorError] = useState("");
  const [extensionsError, setExtensionsError] = useState("");
  const [resetVersion, setResetVersion] = useState(0);
  const category = valueObject(extensions.tokensPlatform)
    ? String(extensions.tokensPlatform.category ?? "")
    : "";
  const [path, setPath] = useState(token?.path ?? "");
  const [type, setType] = useState<TokenType>(token?.type ?? "color");
  const [value, setValue] = useState<TokenValue>(token?.value ?? defaultValueFor("color"));
  const [description, setDescription] = useState(token?.description ?? "");
  const [deprecated, setDeprecated] = useState<boolean | string>(token?.deprecated ?? false);
  const [rewrite, setRewrite] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const trimmed = path.trim();
  const others = set.tokens.filter((t) => t.id !== token?.id);
  const usedByBrand = data.brands.some((b) => brandSetIds(b).includes(set.id));
  const pathError = pathProblem(
    trimmed,
    creatingSemantic ? data.semantic.map((t) => t.path) : others.map((t) => t.path),
    creatingSemantic ? "semantic" : set.name,
    creatingSemantic
      ? data.primitiveSets.map((item) => ({
          paths: item.tokens.map((t) => t.path),
          scope: item.name,
        }))
      : usedByBrand
        ? [{ paths: data.semantic.map((t) => t.path), scope: "the semantic contract" }]
        : [],
  );
  const valueError = creatingSemantic ? null : literalProblem(type, value);
  const cleaned = cleanValue(type, value);
  const draftPath = trimmed || "new-token";
  const preview = resolveValue(
    setContext({
      ...set,
      tokens: [
        ...others,
        { id: token?.id ?? "draft", path: draftPath, type, value: cleaned, description },
      ],
    }),
    cleaned,
    type,
    [draftPath],
  );
  const usages = token ? (primitiveUsages(data, set).get(token.path) ?? []) : [];
  const renaming = !!token && trimmed !== token.path;
  const referenceCount = token ? countPrimitiveReferences(data, set.id, token.path) : 0;
  const dirty =
    !token ||
    renaming ||
    type !== token.type ||
    JSON.stringify(cleaned) !== JSON.stringify(token.value) ||
    description.trim() !== token.description ||
    JSON.stringify(extensions) !== JSON.stringify(token.extensions ?? {}) ||
    deprecated !== (token?.deprecated ?? false);
  const candidates = others.filter((t) => compatibleTypes(t.type, type));
  const colorCandidates = others.filter((t) => t.type === "color");

  const changeType = (next: TokenType) => {
    setType(next);
    setEditorError("");
    if (typeof value === "string" && isReference(value.trim())) return;
    setValue(defaultValueFor(next));
  };

  const revert = () => {
    if (!token) return;
    setPath(token.path);
    setType(token.type);
    setValue(token.value);
    setDescription(token.description);
    setExtensions(token.extensions ?? {});
    setEditorError("");
    setExtensionsError("");
    setResetVersion((v) => v + 1);
    setDeprecated(token.deprecated ?? false);
    setSubmitted(false);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (pathError || valueError || editorError || extensionsError) return;
    const next: PrimitiveToken = {
      ...token,
      id: token?.id ?? uid("tok"),
      path: trimmed,
      type,
      value: cleaned,
      extensions,
      description: description.trim(),
      deprecated,
    };
    const rewriting = renaming && rewrite && referenceCount > 0;
    const oldPath = token?.path ?? "";
    edit(
      (d) => {
        if (creatingSemantic) {
          const { value: _value, ...semantic } = next;
          return upsertSemantic(d, semantic);
        }
        const updated = upsertPrimitive(d, set.id, next);
        return rewriting ? renamePrimitiveReferences(updated, set.id, oldPath, next.path) : updated;
      },
      {
        kind: "edit",
        message: !token
          ? `Created ${next.path}`
          : renaming
            ? `Renamed ${oldPath} to ${next.path}`
            : `Updated ${next.path}`,
        detail: [set.name, rewriting ? `${pluralize(referenceCount, "reference")} updated` : null]
          .filter(Boolean)
          .join(" · "),
      },
    );
    onClose();
    toast(
      !token
        ? `Created ${next.path}`
        : rewriting
          ? `Renamed and updated ${pluralize(referenceCount, "reference")}`
          : `Saved ${next.path}`,
    );
  };

  const remove = () => {
    if (!token) return;
    edit((d) => removePrimitive(d, set.id, token.id), {
      kind: "edit",
      message: `Deleted ${token.path}`,
      detail: usages.length
        ? `${set.name} · ${pluralize(usages.length, "reference")} left unresolved`
        : set.name,
    });
    setConfirmDelete(false);
    onClose();
    toast(`Deleted ${token.path}`);
  };

  return (
    <InspectorShell
      eyebrow={token ? `Primitive · ${set.name}` : `New token · ${set.name}`}
      title={token ? "Edit Token" : "Create Token"}
      onClose={onClose}
      tabs={<TokenTabs value={tab} onChange={setTab} />}
      footer={
        <>
          {token && (
            <IconButton
              label="Delete token"
              onClick={() => setConfirmDelete(true)}
              className="hover:text-danger"
            >
              <Trash2 size={15} />
            </IconButton>
          )}
          <div className="ml-auto flex gap-2">
            {token ? (
              <Button onClick={revert} disabled={!dirty && !editorError && !extensionsError}>
                Revert
              </Button>
            ) : (
              <Button onClick={onClose}>Cancel</Button>
            )}
            <Button
              type="submit"
              form="primitive-form"
              variant="primary"
              disabled={!dirty || !!editorError || !!extensionsError || !!valueError}
            >
              {token ? "Save" : "Create token"}
            </Button>
          </div>
        </>
      }
    >
      <div className={tab === "Extensions" ? "mt-5 space-y-3" : "hidden"}>
        <p className="text-sm text-fg-muted">
          Optional namespaced metadata, preserved with this token.
        </p>
        <JsonValueInput
          key={resetVersion}
          label="Token extensions"
          objectOnly
          value={extensions}
          onError={setExtensionsError}
          onChange={(value) => {
            if (valueObject(value)) setExtensions(value);
          }}
        />
      </div>
      {tab !== "Extensions" && extensionsError && (
        <p role="alert" className="text-xs text-danger">
          {extensionsError}
        </p>
      )}
      {tab === "Raw" && (
        <pre className="mt-5 overflow-x-auto rounded-lg border border-line bg-sunken p-4 text-xs">
          {JSON.stringify(
            {
              $type: storageType(type),
              $value: toDtcgValue(type, cleaned),
              $description: description,
              $extensions: typeExtensions(type, extensions),
              $deprecated: deprecated,
            },
            null,
            2,
          )}
        </pre>
      )}
      <div className={tab === "Token" ? "" : "hidden"}>
        <form id="primitive-form" onSubmit={save} className="space-y-4" noValidate>
          <FormRow
            label="Token Name *"
            htmlFor="primitive-path"
            error={submitted || trimmed ? pathError : null}
            hint="Dot-separated path, such as color.blue.500."
          >
            <TextInput
              id="primitive-path"
              autoFocus={!token}
              spellCheck={false}
              value={path}
              onChange={(event) => setPath(event.target.value)}
              placeholder="color.blue.500"
              className="font-mono"
            />
          </FormRow>

          {token && renaming && !pathError && referenceCount > 0 && (
            <div className="rounded-lg border border-line-strong bg-sunken p-3">
              <Checkbox
                checked={rewrite}
                onChange={setRewrite}
                label={`Update ${pluralize(referenceCount, "reference")}`}
                description={
                  rewrite
                    ? `Rewrites {${token.path}} to {${trimmed}} in ${set.name} and in brand mappings.`
                    : `${pluralize(referenceCount, "reference")} will point to a token that no longer exists.`
                }
              />
            </div>
          )}

          <FormRow label="Token Type *" htmlFor="primitive-type">
            <TokenTypeSelect id="primitive-type" value={type} onChange={changeType} />
          </FormRow>
          {!creatingSemantic && (
            <TokenValueEditor
              key={`${type}:${resetVersion}`}
              type={type}
              value={value}
              onChange={setValue}
              onError={setEditorError}
              references={candidates.map((t) => t.path)}
            />
          )}
          {!creatingSemantic && (valueError || preview.error || editorError) && (
            <p role="alert" className="text-xs text-danger">
              {editorError || valueError || preview.error?.message}
            </p>
          )}
          <FormRow label="Description" htmlFor="primitive-description">
            <TextArea
              id="primitive-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional. Exported as $description."
            />
          </FormRow>
          <FormRow label="Token Set *" htmlFor="primitive-set">
            <Select
              id="primitive-set"
              className="h-10"
              value={setId}
              disabled={!!token}
              onChange={(e) => setSetId(e.target.value)}
            >
              {data.primitiveSets.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              <option value={SEMANTIC_SET}>semantic</option>
            </Select>
          </FormRow>
          {creatingSemantic && (
            <p className="text-sm text-fg-muted">
              Semantic values are mapped for each brand in Themes after creation.
            </p>
          )}
          <FormRow label="Category" htmlFor="primitive-category">
            <TextInput
              id="primitive-category"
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
          </FormRow>
          <DeprecationField value={deprecated} onChange={setDeprecated} />
        </form>

        {token && (
          <>
            <UsageList
              usages={usages}
              emptyText="No semantic mapping or alias points to this token yet. Map it from Themes."
            />
            <section className="mt-6 space-y-1.5 border-t border-line pt-4">
              <MetaRow label="Stable ID" value={token.id} />
              <MetaRow label="Source" value={`${tokenPath}primitives/${set.id}.tokens.json`} />
            </section>
            <DeleteDialog
              open={confirmDelete}
              path={token.path}
              usages={usages}
              description={`Removes the token from ${set.name} on this branch.`}
              onClose={() => setConfirmDelete(false)}
              onConfirm={remove}
            />
          </>
        )}
      </div>
    </InspectorShell>
  );
}

export function SemanticInspector({
  token,
  onClose,
}: {
  token: SemanticToken | null;
  onClose: () => void;
}) {
  const { state, data, edit } = useStore();
  const { navigate, toast } = useUI();
  const [tab, setTab] = useState("Token");
  const [extensions, setExtensions] = useState<Record<string, unknown>>(token?.extensions ?? {});
  const [editorError, setEditorError] = useState("");
  const [resetVersion, setResetVersion] = useState(0);
  const category = valueObject(extensions.tokensPlatform)
    ? String(extensions.tokensPlatform.category ?? "")
    : "";
  const [path, setPath] = useState(token?.path ?? "");
  const [type, setType] = useState<TokenType>(token?.type ?? "color");
  const [description, setDescription] = useState(token?.description ?? "");
  const [deprecated, setDeprecated] = useState<boolean | string>(token?.deprecated ?? false);
  const [rewrite, setRewrite] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const trimmed = path.trim();
  const others = data.semantic.filter((t) => t.id !== token?.id);
  const foreign = data.brands.flatMap((brand) => {
    const set = composedSet(data, brand);
    return set ? [{ paths: set.tokens.map((t) => t.path), scope: set.name }] : [];
  });
  const pathError = pathProblem(
    trimmed,
    others.map((t) => t.path),
    "the semantic contract",
    foreign,
  );
  const renaming = !!token && trimmed !== token.path;
  const referenceCount = token ? countSemanticReferences(data, token.path) : 0;
  const usages = token ? semanticUsages(data, token.path) : [];
  const dirty =
    !token ||
    renaming ||
    type !== token.type ||
    description.trim() !== token.description ||
    JSON.stringify(extensions) !== JSON.stringify(token.extensions ?? {}) ||
    deprecated !== (token?.deprecated ?? false);
  const rows = token
    ? data.brands.map((brand) => {
        const draft = { ...token, type };
        return {
          brand,
          raw: data.mappings[brand.id]?.[token.id] ?? "",
          resolution: resolveSemantic(data, brandContext(data, brand), brand, draft),
        };
      })
    : [];

  const revert = () => {
    if (!token) return;
    setPath(token.path);
    setType(token.type);
    setDescription(token.description);
    setExtensions(token.extensions ?? {});
    setEditorError("");
    setResetVersion((v) => v + 1);
    setDeprecated(token.deprecated ?? false);
    setSubmitted(false);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (pathError || editorError) return;
    const next: SemanticToken = {
      ...token,
      id: token?.id ?? uid("sem"),
      path: trimmed,
      type,
      extensions,
      description: description.trim(),
      deprecated,
    };
    const rewriting = renaming && rewrite && referenceCount > 0;
    const oldPath = token?.path ?? "";
    edit(
      (d) => {
        const updated = upsertSemantic(d, next);
        return rewriting ? renameSemanticReferences(updated, oldPath, next.path) : updated;
      },
      {
        kind: "edit",
        message: !token
          ? `Created ${next.path}`
          : renaming
            ? `Renamed ${oldPath} to ${next.path}`
            : `Updated ${next.path}`,
        detail: [
          "Semantic contract",
          !token ? `unmapped in ${pluralize(data.brands.length, "brand")}` : null,
          rewriting ? `${pluralize(referenceCount, "reference")} updated` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      },
    );
    onClose();
    toast(!token ? `Created ${next.path}. Map it for each brand in Themes.` : `Saved ${next.path}`);
  };

  const remove = () => {
    if (!token) return;
    edit((d) => removeSemantic(d, token.id), {
      kind: "edit",
      message: `Deleted ${token.path}`,
      detail: `Semantic contract · mappings removed for ${pluralize(data.brands.length, "brand")}`,
    });
    setConfirmDelete(false);
    onClose();
    toast(`Deleted ${token.path}`);
  };

  return (
    <InspectorShell
      eyebrow={token ? "Semantic · shared contract" : "New semantic token"}
      title={token ? "Edit Token" : "Create Token"}
      onClose={onClose}
      tabs={<TokenTabs value={tab} onChange={setTab} />}
      footer={
        <>
          {token && (
            <IconButton
              label="Delete token"
              onClick={() => setConfirmDelete(true)}
              className="hover:text-danger"
            >
              <Trash2 size={15} />
            </IconButton>
          )}
          <div className="ml-auto flex gap-2">
            {token ? (
              <Button onClick={revert} disabled={!dirty && !editorError}>
                Revert
              </Button>
            ) : (
              <Button onClick={onClose}>Cancel</Button>
            )}
            <Button
              type="submit"
              form="semantic-form"
              variant="primary"
              disabled={!dirty || !!editorError}
            >
              {token ? "Save" : "Create token"}
            </Button>
          </div>
        </>
      }
    >
      <div className={tab === "Extensions" ? "space-y-3" : "hidden"}>
        <p className="text-sm text-fg-muted">
          Optional namespaced metadata, preserved with this token.
        </p>
        <JsonValueInput
          key={resetVersion}
          objectOnly
          label="Token extensions"
          value={extensions}
          onError={setEditorError}
          onChange={(next) => {
            if (valueObject(next)) setExtensions(next);
          }}
        />
      </div>
      {tab !== "Extensions" && editorError && (
        <p role="alert" className="text-xs text-danger">
          {editorError}
        </p>
      )}
      {tab === "Raw" && (
        <pre className="overflow-auto rounded-lg border border-line bg-sunken p-4 text-xs">
          {JSON.stringify(
            {
              type,
              description,
              extensions,
              deprecated,
              mappings: Object.fromEntries(rows.map((row) => [row.brand.name, row.raw])),
            },
            null,
            2,
          )}
        </pre>
      )}
      <div className={tab === "Token" ? "" : "hidden"}>
        <form id="semantic-form" onSubmit={save} className="space-y-4" noValidate>
          <FormRow
            label="Token Name *"
            htmlFor="semantic-path"
            error={submitted || trimmed ? pathError : null}
            hint="Describe intent, not appearance: color.text.muted rather than color.gray."
          >
            <TextInput
              id="semantic-path"
              autoFocus={!token}
              spellCheck={false}
              value={path}
              onChange={(event) => setPath(event.target.value)}
              placeholder="color.text.muted"
              className="font-mono"
            />
          </FormRow>

          {token && renaming && !pathError && referenceCount > 0 && (
            <div className="rounded-lg border border-line-strong bg-sunken p-3">
              <Checkbox
                checked={rewrite}
                onChange={setRewrite}
                label={`Update ${pluralize(referenceCount, "mapping")} that alias it`}
                description={
                  rewrite
                    ? `Rewrites {${token.path}} to {${trimmed}} in every brand.`
                    : `${pluralize(referenceCount, "mapping")} will point to a token that no longer exists.`
                }
              />
            </div>
          )}

          <FormRow
            label="Token Type *"
            htmlFor="semantic-type"
            hint={
              token && type !== token.type
                ? `Mappings that point to non-${TYPE_LABELS[type].toLowerCase()} tokens will be flagged.`
                : undefined
            }
          >
            <TokenTypeSelect id="semantic-type" value={type} onChange={setType} />
          </FormRow>

          <FormRow label="Description" htmlFor="semantic-description">
            <TextArea
              id="semantic-description"
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="When should designers and engineers use this token?"
            />
          </FormRow>
          <FormRow label="Token Set">
            <TextInput value="semantic" disabled />
          </FormRow>
          <FormRow label="Category" htmlFor="semantic-category">
            <TextInput
              id="semantic-category"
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
          </FormRow>
          <DeprecationField value={deprecated} onChange={setDeprecated} />
        </form>

        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-fg-muted">Brand mappings</h3>
            {token && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => navigate({ view: "themes", focusTokenId: token.id, brandId: null })}
              >
                Edit in Themes
                <ArrowUpRight size={13} />
              </Button>
            )}
          </div>
          {token ? (
            <ul className="space-y-2">
              {rows.map(({ brand, raw, resolution }) => (
                <li key={brand.id} className="rounded-lg border border-line bg-sunken p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 text-[13px] text-fg">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: brand.color }}
                      />
                      <span className="truncate">{brand.name}</span>
                    </span>
                    {raw ? (
                      <RefPill tone={resolution.error ? "error" : "default"}>{raw}</RefPill>
                    ) : (
                      <RefPill tone="error" className="border-dashed">
                        Not mapped
                      </RefPill>
                    )}
                  </div>
                  {raw && <ResolutionChain resolution={resolution} className="mt-1.5" />}
                  {resolution.error && raw && (
                    <p className="mt-1 text-xs leading-relaxed text-danger">
                      {resolution.error.message}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs leading-relaxed text-fg-subtle">
              New semantic tokens start unmapped in all {pluralize(data.brands.length, "brand")} and
              are flagged until you map them in Themes.
            </p>
          )}
        </section>

        {token && (
          <>
            <UsageList usages={usages} emptyText="No other semantic mapping aliases this token." />
            <section className="mt-6 space-y-1.5 border-t border-line pt-4">
              <MetaRow label="Stable ID" value={token.id} />
              <MetaRow
                label="Source"
                value={`${normalizeDir(state.settings.tokenPath)}semantic/contract.json`}
              />
            </section>
            <DeleteDialog
              open={confirmDelete}
              path={token.path}
              usages={usages}
              description={`Removes the token from the shared contract and its mappings in ${pluralize(data.brands.length, "brand")}.`}
              onClose={() => setConfirmDelete(false)}
              onConfirm={remove}
            />
          </>
        )}
      </div>
    </InspectorShell>
  );
}
