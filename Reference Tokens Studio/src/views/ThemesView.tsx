import { SetLayers } from "../components/SetLayers";
import { composedSet, brandSetIds } from "../lib/sets";
import { ModeControls, ThemePreview } from "../components/ThemeTools";
import { modeProject, setModeMapping, clearModeMapping } from "../lib/themes";
import { validateProject } from "../lib/resolve";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  EllipsisVertical,
  Ellipsis,
  EyeOff,
  FileJson,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  SwatchBook,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { Brand, PrimitiveSet, ProjectData, SemanticToken } from "../lib/types";
import {
  ISSUE_LABELS,
  brandContext,
  brandIssues,
  resolveSemantic,
  resolveValue,
  type Issue,
  type Resolution,
} from "../lib/resolve";
import { addBrand, removeBrand, setMapping, updateBrand } from "../lib/mutations";
import {
  TYPE_LABELS,
  cn,
  formatValue,
  isReference,
  pluralize,
  refPath,
  slugify,
  toRef,
  uid,
} from "../lib/tokens";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import {
  Button,
  EmptyState,
  Field,
  IconButton,
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Modal,
  PanelHeader,
  Popover,
  RefPill,
  ResolutionChain,
  SearchInput,
  Select,
  SidePanel,
  TextInput,
  TreeGroup,
  TreeItem,
  ValuePreview,
  thClass,
} from "../components/ui";

const GROUP_COLOR = "var(--app-accent-fg)";
export const BRAND_COLORS = ["#4f8ff7", "#a37bf7", "#22c4d8", "#f2a93b", "#34c38f", "#f2637e"];

function uniqueSlug(base: string, taken: string[]): string {
  let candidate = base;
  let n = 2;
  while (taken.includes(candidate)) candidate = `${base}-${n++}`;
  return candidate;
}

export function ThemesView() {
  const { data: originalData, edit } = useStore();
  const [modeId, setModeId] = useState("");
  const data = useMemo(() => modeProject(originalData, modeId), [originalData, modeId]);
  const issues = useMemo(() => validateProject({ ...data, modes: [] }), [data]);
  const { nav, navigate, toast } = useUI();
  const [panelOpen, setPanelOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [picker, setPicker] = useState<{
    brandId: string;
    tokenId: string;
    anchor: HTMLElement;
  } | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [dialog, setDialog] = useState<
    { mode: "add" } | { mode: "edit"; brandId: string } | { mode: "delete"; brandId: string } | null
  >(null);
  const [groupAnchor, setGroupAnchor] = useState<HTMLElement | null>(null);
  const [columnsAnchor, setColumnsAnchor] = useState<HTMLElement | null>(null);
  const [columnMenu, setColumnMenu] = useState<{ brandId: string; anchor: HTMLElement } | null>(
    null,
  );

  useEffect(() => {
    if (nav.intent !== "add-brand") return;
    setDialog({ mode: "add" });
    navigate({ intent: null });
  }, [nav.intent, navigate]);

  useEffect(() => {
    if (!nav.focusTokenId) return;
    const id = nav.focusTokenId;
    setQuery("");
    setIssuesOnly(false);
    const frame = requestAnimationFrame(() =>
      document
        .getElementById(`theme-row-${id}`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
    const timer = window.setTimeout(() => navigate({ focusTokenId: null }), 2600);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [nav.focusTokenId, navigate]);

  const resolutions = useMemo(() => {
    const map = new Map<string, Resolution>();
    for (const brand of data.brands) {
      const context = brandContext(data, brand);
      for (const token of data.semantic)
        map.set(`${brand.id}:${token.id}`, resolveSemantic(data, context, brand, token));
    }
    return map;
  }, [data]);

  const cellIssues = useMemo(() => {
    const map = new Map<string, Issue>();
    for (const issue of issues) {
      if (issue.scope === "mapping" && issue.brandId && issue.tokenId)
        map.set(`${issue.brandId}:${issue.tokenId}`, issue);
    }
    return map;
  }, [issues]);
  const mappingIssueCount = cellIssues.size + issues.filter((i) => i.scope === "brand").length;

  useEffect(() => {
    if (issuesOnly && cellIssues.size === 0) setIssuesOnly(false);
  }, [issuesOnly, cellIssues.size]);

  const visibleBrands = data.brands.filter((b) => !hidden.includes(b.id));
  const selectedBrand = data.brands.find((b) => b.id === nav.brandId) ?? null;
  const q = query.trim().toLowerCase();
  const rows = [...data.semantic]
    .sort((a, b) => a.path.localeCompare(b.path))
    .filter(
      (t) => !q || t.path.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
    )
    .filter((t) => !issuesOnly || data.brands.some((b) => cellIssues.has(`${b.id}:${t.id}`)));

  const pickerBrand = picker ? data.brands.find((b) => b.id === picker.brandId) : undefined;
  const pickerToken = picker ? data.semantic.find((t) => t.id === picker.tokenId) : undefined;

  const applyMapping = (brand: Brand, token: SemanticToken, reference: string) => {
    const previous = data.mappings[brand.id]?.[token.id] ?? "";
    setPicker(null);
    if (previous === reference) return;
    edit((d) => setModeMapping(d, modeId, brand.id, token.id, reference), {
      kind: "edit",
      message: reference ? `Mapped ${token.path} to ${reference}` : `Cleared ${token.path}`,
      detail: `${brand.name} · previously ${previous || "unmapped"}`,
    });
    toast(
      reference
        ? `${brand.name} · ${token.path} → ${reference}`
        : `${brand.name} · cleared ${token.path}`,
    );
  };

  const toggleColumn = (brandId: string) => {
    setHidden((current) => {
      if (current.includes(brandId)) return current.filter((id) => id !== brandId);
      if (visibleBrands.length <= 1) return current;
      return [...current, brandId];
    });
  };

  const columnBrand = columnMenu ? data.brands.find((b) => b.id === columnMenu.brandId) : undefined;
  const dialogBrand =
    dialog && dialog.mode !== "add" ? data.brands.find((b) => b.id === dialog.brandId) : undefined;

  const selectedSummary = useMemo(() => {
    if (!selectedBrand) return null;
    const set = composedSet(data, selectedBrand);
    const mapped = data.semantic.filter((t) => data.mappings[selectedBrand.id]?.[t.id]).length;
    return { set, mapped, issues: brandIssues(issues, selectedBrand) };
  }, [selectedBrand, data, issues]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} label="Theme groups">
        <PanelHeader
          title="Theme groups"
          action={
            <IconButton label="Add brand" onClick={() => setDialog({ mode: "add" })}>
              <Plus size={16} />
            </IconButton>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          <TreeGroup
            label="brand"
            color={GROUP_COLOR}
            active={!selectedBrand}
            onClick={() => {
              navigate({ brandId: null });
              setPanelOpen(false);
            }}
          >
            {data.brands.map((brand) => {
              const count = brandIssues(issues, brand).length;
              return (
                <TreeItem
                  key={brand.id}
                  active={selectedBrand?.id === brand.id}
                  onClick={() => {
                    navigate({ brandId: brand.id });
                    setPanelOpen(false);
                  }}
                  trailing={
                    count ? (
                      <span
                        className="size-1.5 shrink-0 rounded-full bg-danger"
                        title={pluralize(count, "issue")}
                      />
                    ) : null
                  }
                >
                  {brand.name}
                </TreeItem>
              );
            })}
          </TreeGroup>
        </div>
      </SidePanel>

      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ModeControls value={modeId} onChange={setModeId} />
        <ThemePreview data={data} />
        <div className="flex min-h-[54px] shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2 md:px-4">
          <IconButton
            label="Show theme groups"
            className="lg:hidden"
            onClick={() => setPanelOpen(true)}
          >
            <PanelLeft size={16} />
          </IconButton>
          <span className="size-3 rounded-[3px]" style={{ backgroundColor: GROUP_COLOR }} />
          <h1 className="text-[15px] text-fg">brand</h1>
          <IconButton
            label="Theme group actions"
            aria-haspopup="menu"
            onClick={(event) => setGroupAnchor(groupAnchor ? null : event.currentTarget)}
          >
            <EllipsisVertical size={16} />
          </IconButton>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="Filter tokens"
              className="w-full sm:w-52"
            />
            {mappingIssueCount > 0 && (
              <Button
                variant={issuesOnly ? "danger" : "secondary"}
                aria-pressed={issuesOnly}
                onClick={() => setIssuesOnly((value) => !value)}
              >
                <TriangleAlert size={14} className="text-danger" />
                {pluralize(mappingIssueCount, "issue")}
              </Button>
            )}
            <Button
              aria-haspopup="menu"
              onClick={(event) => setColumnsAnchor(columnsAnchor ? null : event.currentTarget)}
            >
              <SwatchBook size={15} className="text-fg-muted" />
              {visibleBrands.length === data.brands.length
                ? pluralize(data.brands.length, "brand")
                : `${visibleBrands.length} of ${data.brands.length} brands`}
              <ChevronDown size={14} className="text-fg-subtle" />
            </Button>
            <Button variant="primary" onClick={() => setDialog({ mode: "add" })}>
              <Plus size={15} />
              Add brand
            </Button>
          </div>
        </div>

        {layersOpen && selectedBrand && (
          <SetLayers
            key={selectedBrand.id}
            brand={selectedBrand}
            onClose={() => setLayersOpen(false)}
          />
        )}
        {selectedBrand && selectedSummary && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-line bg-sidebar px-4 py-2 text-[13px] text-fg-subtle">
            <span className="flex items-center gap-2 text-fg">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: selectedBrand.color }}
              />
              {selectedBrand.name}
            </span>
            <span>
              Token sets{" "}
              <span className="font-mono text-xs text-fg-muted">
                {selectedSummary.set?.name ?? "none"}
              </span>
            </span>
            <span>
              {selectedSummary.mapped}/{data.semantic.length} mapped
            </span>
            <span className={selectedSummary.issues.length ? "text-danger" : "text-success"}>
              {selectedSummary.issues.length
                ? `${pluralize(selectedSummary.issues.length, "issue")} block publishing`
                : "All references resolve"}
            </span>
            <span className="ml-auto flex items-center gap-1">
              <Button size="sm" onClick={() => setLayersOpen(true)}>
                Token set order
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDialog({ mode: "edit", brandId: selectedBrand.id })}
              >
                <Pencil size={13} />
                Edit brand
              </Button>
            </span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto">
          {/* Fixed layout keeps value columns at their set width so long values truncate. */}
          <table className="w-full table-fixed border-separate border-spacing-0">
            <thead>
              <tr>
                <th className={cn(thClass, "left-0 z-30 w-[184px] sm:w-[288px]")}>Token</th>
                {visibleBrands.map((brand) => (
                  <th
                    key={brand.id}
                    className={cn(
                      thClass,
                      "w-[260px] border-l border-line pr-1 sm:w-[320px]",
                      selectedBrand?.id === brand.id && "text-fg",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          navigate({ brandId: selectedBrand?.id === brand.id ? null : brand.id })
                        }
                        className="flex min-w-0 items-center gap-2 uppercase hover:text-fg"
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: brand.color }}
                        />
                        <span className="truncate">{brand.name}</span>
                      </button>
                      <IconButton
                        size="sm"
                        label={`${brand.name} options`}
                        onClick={(event) =>
                          setColumnMenu(
                            columnMenu?.brandId === brand.id
                              ? null
                              : { brandId: brand.id, anchor: event.currentTarget },
                          )
                        }
                      >
                        <Ellipsis size={16} />
                      </IconButton>
                    </div>
                  </th>
                ))}
                <th className={cn(thClass, "border-l border-line")} aria-hidden />
              </tr>
            </thead>
            <tbody>
              {rows.map((token) => {
                const focused = nav.focusTokenId === token.id;
                return (
                  <tr key={token.id} id={`theme-row-${token.id}`} className="group">
                    <td
                      className={cn(
                        "sticky left-0 z-10 h-10 border-b border-line px-3 transition-colors",
                        focused ? "bg-selected" : "bg-sunken",
                      )}
                    >
                      <button
                        type="button"
                        title={token.description || "Open in Tokens"}
                        onClick={() =>
                          navigate({ view: "tokens", setId: "semantic", tokenId: token.id })
                        }
                        className="block max-w-full text-left font-mono text-[13px] text-fg hover:text-accent-fg sm:truncate"
                      >
                        {/* Narrow screens wrap long paths after a dot instead of truncating. */}
                        {token.path.split(".").map((segment, index, segments) => (
                          <Fragment key={index}>
                            {segment}
                            {index < segments.length - 1 && (
                              <>
                                .<wbr />
                              </>
                            )}
                          </Fragment>
                        ))}
                      </button>
                    </td>
                    {visibleBrands.map((brand) => {
                      const key = `${brand.id}:${token.id}`;
                      return (
                        <MappingCell
                          key={brand.id}
                          brand={brand}
                          token={token}
                          raw={data.mappings[brand.id]?.[token.id] ?? ""}
                          resolution={resolutions.get(key)!}
                          issue={cellIssues.get(key)}
                          highlighted={selectedBrand?.id === brand.id || focused}
                          active={picker?.brandId === brand.id && picker.tokenId === token.id}
                          onOpen={(anchor) =>
                            setPicker({ brandId: brand.id, tokenId: token.id, anchor })
                          }
                        />
                      );
                    })}
                    <td
                      className={cn(
                        "border-b border-l border-line",
                        focused ? "bg-selected" : "bg-canvas",
                      )}
                    />
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && (
            <EmptyState
              icon={<Search size={18} />}
              title="No semantic tokens match"
              action={
                <Button
                  onClick={() => {
                    setQuery("");
                    setIssuesOnly(false);
                  }}
                >
                  Clear filters
                </Button>
              }
            >
              Try a different token name or description.
            </EmptyState>
          )}
        </div>
      </section>

      {picker && pickerBrand && pickerToken && (
        <Popover anchor={picker.anchor} open onClose={() => setPicker(null)} width={380}>
          <ReferencePicker
            data={data}
            brand={pickerBrand}
            token={pickerToken}
            current={data.mappings[pickerBrand.id]?.[pickerToken.id] ?? ""}
            resolution={resolutions.get(`${pickerBrand.id}:${pickerToken.id}`)!}
            onSelect={(reference) => applyMapping(pickerBrand, pickerToken, reference)}
            onInherit={
              modeId
                ? () => {
                    edit((d) => clearModeMapping(d, modeId, pickerBrand.id, pickerToken.id), {
                      kind: "edit",
                      message: `Restored base mapping for ${pickerToken.path}`,
                    });
                    setPicker(null);
                  }
                : undefined
            }
          />
        </Popover>
      )}

      <Menu anchor={groupAnchor} onClose={() => setGroupAnchor(null)} width={230}>
        <MenuItem
          icon={<Plus size={14} />}
          onSelect={() => {
            setGroupAnchor(null);
            setDialog({ mode: "add" });
          }}
        >
          Add brand
        </MenuItem>
        <MenuItem
          icon={<TriangleAlert size={14} />}
          disabled={cellIssues.size === 0}
          onSelect={() => {
            setGroupAnchor(null);
            setIssuesOnly(true);
          }}
        >
          Show tokens with issues
        </MenuItem>
        <MenuItem
          icon={<SwatchBook size={14} />}
          disabled={hidden.length === 0}
          onSelect={() => {
            setGroupAnchor(null);
            setHidden([]);
          }}
        >
          Show all brands
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={<FileJson size={14} />}
          onSelect={() => {
            setGroupAnchor(null);
            navigate({ view: "exports", exportTarget: "dtcg" });
          }}
        >
          View DTCG output
        </MenuItem>
      </Menu>

      <Menu anchor={columnsAnchor} onClose={() => setColumnsAnchor(null)} width={220} align="end">
        <MenuLabel>Visible brands</MenuLabel>
        {data.brands.map((brand) => {
          const visible = !hidden.includes(brand.id);
          return (
            <MenuItem
              key={brand.id}
              icon={visible ? <Check size={14} /> : <span className="size-3.5" />}
              disabled={visible && visibleBrands.length <= 1}
              onSelect={() => toggleColumn(brand.id)}
            >
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full" style={{ backgroundColor: brand.color }} />
                {brand.name}
              </span>
            </MenuItem>
          );
        })}
      </Menu>

      <Menu
        anchor={columnMenu?.anchor ?? null}
        onClose={() => setColumnMenu(null)}
        width={210}
        align="end"
      >
        {columnBrand && (
          <>
            <MenuItem
              icon={<Pencil size={14} />}
              onSelect={() => {
                setColumnMenu(null);
                setDialog({ mode: "edit", brandId: columnBrand.id });
              }}
            >
              Edit brand
            </MenuItem>
            <MenuItem
              icon={<EyeOff size={14} />}
              disabled={visibleBrands.length <= 1}
              onSelect={() => {
                setColumnMenu(null);
                toggleColumn(columnBrand.id);
              }}
            >
              Hide column
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              danger
              icon={<Trash2 size={14} />}
              disabled={data.brands.length <= 1}
              onSelect={() => {
                setColumnMenu(null);
                setDialog({ mode: "delete", brandId: columnBrand.id });
              }}
            >
              Delete brand
            </MenuItem>
          </>
        )}
      </Menu>

      {dialog?.mode === "add" && <BrandDialog onClose={() => setDialog(null)} />}
      {dialog?.mode === "edit" && dialogBrand && (
        <BrandDialog
          brand={dialogBrand}
          onClose={() => setDialog(null)}
          onDelete={() => setDialog({ mode: "delete", brandId: dialogBrand.id })}
        />
      )}
      {dialog?.mode === "delete" && dialogBrand && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Delete ${dialogBrand.name}?`}
          description="The brand and its mappings are removed from this branch. Its primitive set is kept."
          footer={
            <>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  const name = dialogBrand.name;
                  edit((d) => removeBrand(d, dialogBrand.id), {
                    kind: "edit",
                    message: `Deleted brand ${name}`,
                    detail: `${pluralize(Object.values(data.mappings[dialogBrand.id] ?? {}).filter(Boolean).length, "mapping")} removed`,
                  });
                  if (nav.brandId === dialogBrand.id) navigate({ brandId: null });
                  setDialog(null);
                  toast(`Deleted ${name}`);
                }}
              >
                <Trash2 size={14} />
                Delete brand
              </Button>
            </>
          }
        >
          <p className="text-[13px] leading-relaxed text-fg-muted">
            {pluralize(
              Object.values(data.mappings[dialogBrand.id] ?? {}).filter(Boolean).length,
              "mapping",
            )}{" "}
            will be removed. You can review the change before pushing it to your repository.
          </p>
        </Modal>
      )}
    </div>
  );
}

function MappingCell({
  brand,
  token,
  raw,
  resolution,
  issue,
  highlighted,
  active,
  onOpen,
}: {
  brand: Brand;
  token: SemanticToken;
  raw: string;
  resolution: Resolution;
  issue?: Issue;
  highlighted: boolean;
  active: boolean;
  onOpen: (anchor: HTMLElement) => void;
}) {
  const error = issue && raw ? issue : null;
  return (
    <td
      className={cn(
        "h-10 border-b border-l border-line px-2 transition-colors",
        active
          ? "bg-selected"
          : highlighted
            ? "bg-hover"
            : "bg-canvas group-hover:bg-hover",
      )}
    >
      <button
        type="button"
        onClick={(event) => onOpen(event.currentTarget)}
        title={issue?.message}
        aria-label={`Edit ${brand.name} mapping for ${token.path}`}
        className="flex w-full min-w-0 items-center gap-1.5 rounded-md py-1 text-left"
      >
        {raw ? (
          <>
            {error ? (
              <TriangleAlert size={15} className="shrink-0 text-danger" />
            ) : (
              <ValuePreview type={resolution.type} value={resolution.value} />
            )}
            <RefPill tone={error ? "error" : "default"}>{raw}</RefPill>
            {!error && token.type !== "color" && (
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-subtle">
                {formatValue(resolution.value)}
              </span>
            )}
            {error && (
              <span className="min-w-0 flex-1 truncate text-xs text-danger">
                {ISSUE_LABELS[error.kind]}
              </span>
            )}
          </>
        ) : (
          <>
            <Plus size={14} className="shrink-0 text-danger" />
            <RefPill tone="error" className="border-dashed">
              Not mapped
            </RefPill>
          </>
        )}
      </button>
    </td>
  );
}

function ReferencePicker({
  data,
  brand,
  token,
  current,
  resolution,
  onSelect,
  onInherit,
}: {
  data: ProjectData;
  brand: Brand;
  token: SemanticToken;
  current: string;
  resolution: Resolution;
  onSelect: (reference: string) => void;
  onInherit?: () => void;
}) {
  const [query, setQuery] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const set = composedSet(data, brand);
  const currentPath = isReference(current) ? refPath(current) : "";

  const options = useMemo(() => {
    const context = brandContext(data, brand);
    const primitives = (set?.tokens ?? [])
      .filter((t) => t.type === token.type)
      .map((t) => ({
        path: t.path,
        group: set?.name ?? "",
        resolution: resolveValue(context, t.value, t.type, [t.path]),
      }));
    const semantics = data.semantic
      .filter((t) => t.type === token.type && t.id !== token.id)
      .map((t) => ({
        path: t.path,
        group: "semantic",
        resolution: resolveSemantic(data, context, brand, t),
      }));
    const q = query.trim().toLowerCase().replace(/[{}]/g, "");
    return [...primitives, ...semantics].filter(
      (option) => !q || option.path.toLowerCase().includes(q),
    );
  }, [data, brand, set, token, query]);

  const [active, setActive] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.path === currentPath),
    ),
  );

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  let lastGroup = "";
  return (
    <>
      <div className="shrink-0 border-b border-line p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
          <span className="truncate font-mono text-xs text-fg">{token.path}</span>
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-fg-subtle">
            <span className="size-2 rounded-full" style={{ backgroundColor: brand.color }} />
            {brand.name}
          </span>
        </div>
        <SearchInput
          autoFocus
          value={query}
          onChange={(value) => {
            setQuery(value);
            setActive(0);
          }}
          placeholder={`Search ${TYPE_LABELS[token.type].toLowerCase()} tokens`}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(options.length - 1, index + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(0, index - 1));
            } else if (event.key === "Enter" && options[active]) {
              event.preventDefault();
              onSelect(toRef(options[active].path));
            }
          }}
        />
      </div>
      <div
        ref={listRef}
        role="listbox"
        aria-label="Compatible tokens"
        className="min-h-0 flex-1 overflow-y-auto p-1"
      >
        {options.length === 0 && (
          <p className="px-3 py-6 text-center text-[13px] text-fg-subtle">
            No {TYPE_LABELS[token.type].toLowerCase()} tokens match in {set?.name ?? "this brand"}.
          </p>
        )}
        {options.map((option, index) => {
          const header = option.group !== lastGroup ? option.group : null;
          lastGroup = option.group;
          return (
            <div key={`${option.group}:${option.path}`}>
              {header && (
                <div className="px-2 pb-1 pt-2 font-mono text-[11px] text-fg-dim">{header}</div>
              )}
              <button
                type="button"
                role="option"
                aria-selected={option.path === currentPath}
                data-index={index}
                onMouseMove={() => setActive(index)}
                onClick={() => onSelect(toRef(option.path))}
                className={cn(
                  "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left",
                  index === active && "bg-active",
                )}
              >
                <span className="grid w-[18px] shrink-0 place-items-center">
                  {option.resolution.error ? (
                    <TriangleAlert size={13} className="text-danger" />
                  ) : (
                    <ValuePreview
                      type={option.resolution.type}
                      value={option.resolution.value}
                      size={14}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">
                  {option.path}
                </span>
                <span className="max-w-[120px] shrink-0 truncate font-mono text-[11px] text-fg-subtle">
                  {option.resolution.error
                    ? ISSUE_LABELS[option.resolution.error.kind]
                    : formatValue(option.resolution.value)}
                </span>
                <span className="grid w-3.5 shrink-0 place-items-center">
                  {option.path === currentPath && <Check size={13} className="text-accent-fg" />}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <div className="shrink-0 border-t border-line p-2.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-[0.04em] text-fg-dim">Current</span>
          {onInherit && (
            <button type="button" onClick={onInherit} className="text-xs text-accent-fg">
              Use Base mapping
            </button>
          )}
          {current && (
            <button
              type="button"
              onClick={() => onSelect("")}
              className="text-xs text-fg-subtle hover:text-danger"
            >
              Clear mapping
            </button>
          )}
        </div>
        {current ? (
          <>
            <ResolutionChain resolution={resolution} />
            {resolution.error && (
              <p className="mt-1 text-xs leading-relaxed text-danger">
                {resolution.error.message}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-fg-subtle">
            Not mapped. Choose a {TYPE_LABELS[token.type].toLowerCase()} token from{" "}
            {set?.name ?? "this brand’s set"}.
          </p>
        )}
      </div>
    </>
  );
}

type SetSource = { kind: "new" } | { kind: "copy"; setId: string } | { kind: "use"; setId: string };

function encodeSource(source: SetSource): string {
  return source.kind === "new" ? "new" : `${source.kind}:${source.setId}`;
}

function decodeSource(value: string): SetSource {
  if (value === "new") return { kind: "new" };
  const [kind, ...rest] = value.split(":");
  return { kind: kind as "copy" | "use", setId: rest.join(":") };
}

function BrandDialog({
  brand,
  onClose,
  onDelete,
}: {
  brand?: Brand;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const { data, edit } = useStore();
  const { navigate, toast } = useUI();
  const editing = !!brand;
  const [name, setName] = useState(brand?.name ?? "");
  const [color, setColor] = useState(
    brand?.color ?? BRAND_COLORS[data.brands.length % BRAND_COLORS.length],
  );
  const [source, setSource] = useState(
    encodeSource(brand ? { kind: "use", setId: brand.primitiveSetId } : { kind: "new" }),
  );
  const [submitted, setSubmitted] = useState(false);

  const rawSlug = slugify(name);
  const slug = ["constructor", "prototype"].includes(rawSlug) ? `brand-${rawSlug}` : rawSlug;
  const decoded = decodeSource(source);
  const sourceSet: PrimitiveSet | undefined =
    decoded.kind === "new" ? undefined : data.primitiveSets.find((s) => s.id === decoded.setId);
  const donor = sourceSet
    ? data.brands.find((b) => b.primitiveSetId === sourceSet.id && b.id !== brand?.id)
    : undefined;
  const newSetId = uniqueSlug(
    slug || "brand",
    data.primitiveSets.map((s) => s.id),
  );

  const nameError = !name.trim()
    ? "Enter a brand name."
    : !slug
      ? "Use at least one letter or number."
      : data.brands.some(
            (b) =>
              b.id !== brand?.id &&
              (b.id === slug || b.name.toLowerCase() === name.trim().toLowerCase()),
          )
        ? "A brand with this name already exists."
        : null;

  const outcome = editing
    ? sourceSet && brand && sourceSet.id !== brand.primitiveSetId
      ? `Mappings are kept. References that don’t exist in ${sourceSet.name} will be flagged.`
      : null
    : decoded.kind === "new"
      ? `Creates primitives/${newSetId}. Every semantic token starts unmapped and is flagged until you map it.`
      : decoded.kind === "copy"
        ? `Copies ${pluralize(sourceSet?.tokens.length ?? 0, "token")} into primitives/${newSetId}${donor ? ` and starts from ${donor.name}’s mappings` : ""}.`
        : `Shares ${sourceSet?.name ?? "the set"}${donor ? ` with ${donor.name} and starts from its mappings` : ""}.`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (nameError) return;
    const trimmed = name.trim();
    if (editing && brand) {
      const primitiveSetId = decoded.kind === "new" ? brand.primitiveSetId : decoded.setId;
      edit(
        (d) =>
          updateBrand(d, {
            ...brand,
            name: trimmed,
            color,
            primitiveSetId,
            primitiveSetIds: [
              primitiveSetId,
              ...brandSetIds(brand).filter(
                (id) => id !== brand.primitiveSetId && id !== primitiveSetId,
              ),
            ],
          }),
        {
          kind: "edit",
          message: `Updated brand ${trimmed}`,
          detail:
            primitiveSetId !== brand.primitiveSetId
              ? `Now uses ${data.primitiveSets.find((s) => s.id === primitiveSetId)?.name}`
              : undefined,
        },
      );
      toast(`Updated ${trimmed}`);
      onClose();
      return;
    }
    const id = slug;
    const mapping = donor ? { ...(data.mappings[donor.id] ?? {}) } : {};
    let newSet: PrimitiveSet | null = null;
    let primitiveSetId: string;
    if (decoded.kind === "use") {
      primitiveSetId = decoded.setId;
    } else {
      primitiveSetId = newSetId;
      newSet = {
        id: newSetId,
        name: `primitives/${newSetId}`,
        tokens:
          decoded.kind === "copy"
            ? (sourceSet?.tokens ?? []).map((t) => ({ ...t, id: uid("tok") }))
            : [],
      };
    }
    edit((d) => addBrand(d, { id, name: trimmed, color, primitiveSetId }, newSet, mapping), {
      kind: "edit",
      message: `Added brand ${trimmed}`,
      detail: newSet ? `Created ${newSet.name}` : `Uses ${sourceSet?.name}`,
    });
    navigate({ brandId: id });
    toast(`Added ${trimmed}`);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? `Edit ${brand?.name}` : "Add brand"}
      description={
        editing
          ? "Brands select a primitive set; the shared semantic layer resolves against it."
          : "A brand is an option in the brand theme group with its own primitive set and mappings."
      }
      width={520}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" error={submitted ? nameError : null}>
          <TextInput
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Lumen"
          />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-medium text-fg-muted">Indicator color</span>
          <div className="flex gap-2" role="radiogroup" aria-label="Indicator color">
            {BRAND_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={color === option}
                aria-label={option}
                onClick={() => setColor(option)}
                className={cn(
                  "grid size-7 place-items-center rounded-full transition-shadow",
                  color === option
                    ? "ring-2 ring-focus ring-offset-2 ring-offset-sidebar"
                    : "hover:ring-2 hover:ring-line-hover ring-offset-2 ring-offset-sidebar",
                )}
                style={{ backgroundColor: option }}
              >
                {color === option && <Check size={13} className="text-on-swatch" />}
              </button>
            ))}
          </div>
        </div>
        <Field label="Primitive set" hint={outcome}>
          <Select value={source} onChange={(event) => setSource(event.target.value)}>
            {!editing && <option value="new">Create an empty set</option>}
            {!editing && (
              <optgroup label="Duplicate an existing set">
                {data.primitiveSets.map((set) => (
                  <option key={`copy-${set.id}`} value={`copy:${set.id}`}>
                    Copy of {set.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={editing ? "Primitive sets" : "Share an existing set"}>
              {data.primitiveSets.map((set) => (
                <option key={`use-${set.id}`} value={`use:${set.id}`}>
                  {set.name}
                </option>
              ))}
            </optgroup>
          </Select>
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          {editing && onDelete ? (
            <Button
              variant="ghost"
              className="text-danger hover:text-danger"
              disabled={data.brands.length <= 1}
              onClick={onDelete}
            >
              <Trash2 size={14} />
              Delete brand
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary">
              {editing ? "Save brand" : "Add brand"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
