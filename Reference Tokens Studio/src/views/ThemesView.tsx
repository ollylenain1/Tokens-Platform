import { compatibleTypes } from "../lib/tokenCatalog";
import { SetLayers } from "../components/SetLayers";
import { composedSet, brandSetIds } from "../lib/sets";
import { modeProject, setModeMapping, clearModeMapping } from "../lib/themes";
import { validateProject } from "../lib/resolve";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  Clock,
  EllipsisVertical,
  Ellipsis,
  EyeOff,
  Layers,
  PanelLeft,
  Pencil,
  Plus,
  SwatchBook,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { Brand, PrimitiveSet, ProjectData, SemanticToken } from "../lib/types";
import {
  ISSUE_LABELS,
  brandContext,
  resolveSemantic,
  resolveValue,
  type Issue,
  type Resolution,
} from "../lib/resolve";
import { addBrand, removeBrand, updateBrand } from "../lib/mutations";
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

const GROUP_COLORS = { brand: "#22b8cf", mode: "#a855f7" };
export const BRAND_COLORS = ["#4f8ff7", "#a37bf7", "#22c4d8", "#f2a93b", "#34c38f", "#f2637e"];
function uniqueSlug(base: string, taken: string[]): string {
  let candidate = base;
  let n = 2;
  while (taken.includes(candidate)) candidate = `${base}-${n++}`;
  return candidate;
}

type OptionDialog = { action: "add" | "edit" | "delete"; group: "brand" | "mode"; id?: string };

export function ThemesView() {
  const { data, edit } = useStore();
  const { nav, navigate, toast } = useUI();
  const group = nav.themeGroup;
  const [panelOpen, setPanelOpen] = useState(false);
  const comparisonRef = useRef<HTMLDivElement>(null);
  const [selectedMode, setSelectedMode] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [picker, setPicker] = useState<{
    column: string;
    tokenId: string;
    anchor: HTMLElement;
  } | null>(null);
  const [dialog, setDialog] = useState<OptionDialog | null>(null);
  const [layersBrand, setLayersBrand] = useState<string | null>(null);
  const [groupAnchor, setGroupAnchor] = useState<HTMLElement | null>(null);
  const [columnsAnchor, setColumnsAnchor] = useState<HTMLElement | null>(null);
  const [columnMenu, setColumnMenu] = useState<{ key: string; anchor: HTMLElement } | null>(null);
  const contextBrand = data.brands.find((b) => b.id === nav.brandId) ?? data.brands[0];
  const modes = [{ id: "", name: "Base" }, ...(data.modes ?? [])];

  useEffect(() => {
    if (nav.intent !== "add-brand") return;
    setDialog({ action: "add", group: "brand" });
    navigate({ intent: null, themeGroup: "brand" });
  }, [nav.intent, navigate]);

  useEffect(() => {
    if (!nav.focusTokenId) return;
    const id = nav.focusTokenId;
    const frame = requestAnimationFrame(() =>
      document.getElementById(`theme-row-${id}`)?.scrollIntoView({ block: "center" }),
    );
    const timer = window.setTimeout(() => navigate({ focusTokenId: null }), 2600);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [nav.focusTokenId, navigate]);

  const columns = useMemo(() => {
    const options =
      group === "brand"
        ? data.brands.map((brand) => ({
            key: `brand:${brand.id}`,
            brand,
            name: brand.name,
            modeId: "",
          }))
        : contextBrand
          ? [{ id: "", name: "Base" }, ...(data.modes ?? [])].map((mode) => ({
              key: `mode:${mode.id}`,
              brand: contextBrand,
              name: mode.name,
              modeId: mode.id,
            }))
          : [];
    return options.map((option) => {
      const project = modeProject(data, option.modeId);
      const context = brandContext(project, option.brand);
      const issues = validateProject({ ...project, modes: [] });
      return {
        ...option,
        project,
        resolutions: new Map(
          data.semantic.map((token) => [
            token.id,
            resolveSemantic(project, context, option.brand, token),
          ]),
        ),
        issues: new Map(
          issues
            .filter((issue) => issue.scope === "mapping" && issue.brandId === option.brand.id)
            .map((issue) => [issue.tokenId, issue]),
        ),
      };
    });
  }, [data, group, contextBrand]);
  const visibleColumns = columns.filter((column) => !hidden.includes(column.key));
  useEffect(() => {
    if (columns.length && columns.every((column) => hidden.includes(column.key))) {
      setHidden((current) => current.filter((key) => key !== columns[0].key));
    }
  }, [columns, hidden]);
  const rows = [...data.semantic].sort((a, b) => a.path.localeCompare(b.path));
  const pickerColumn = columns.find((column) => column.key === picker?.column);
  const pickerToken = data.semantic.find((token) => token.id === picker?.tokenId);
  const menuColumn = columns.find((column) => column.key === columnMenu?.key);
  const dialogBrand = data.brands.find((brand) => brand.id === dialog?.id);
  const layerBrand = data.brands.find((brand) => brand.id === layersBrand);

  function chooseGroup(next: "brand" | "mode") {
    navigate({ themeGroup: next });
    setPicker(null);
    setSelectedMode(null);
    setPanelOpen(false);
    comparisonRef.current?.scrollTo({ left: 0 });
  }
  function revealColumn(key: string) {
    setHidden((current) => current.filter((id) => id !== key));
    requestAnimationFrame(() => {
      const container = comparisonRef.current;
      const column = Array.from(
        container?.querySelectorAll<HTMLElement>("[data-theme-column]") ?? [],
      ).find((item) => item.dataset.themeColumn === key);
      const tokenColumn = container?.querySelector("th");
      if (container && column && tokenColumn) {
        container.scrollTo({
          left:
            container.scrollLeft +
            column.getBoundingClientRect().left -
            container.getBoundingClientRect().left -
            tokenColumn.getBoundingClientRect().width,
        });
      }
    });
  }
  function toggleColumn(key: string) {
    setHidden((current) =>
      current.includes(key)
        ? current.filter((id) => id !== key)
        : visibleColumns.length > 1
          ? [...current, key]
          : current,
    );
  }
  function addOption() {
    setDialog({ action: "add", group });
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <SidePanel open={panelOpen} onClose={() => setPanelOpen(false)} label="Theme groups">
        <PanelHeader
          title="Theme groups"
          action={
            <IconButton label="Add theme option" onClick={addOption}>
              <Plus size={16} />
            </IconButton>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          <TreeGroup
            label="brand"
            color={GROUP_COLORS.brand}
            active={group === "brand"}
            onClick={() => chooseGroup("brand")}
          >
            {data.brands.map((brand) => (
              <TreeItem
                key={brand.id}
                active={group === "brand" && nav.brandId === brand.id}
                onClick={() => {
                  navigate({ themeGroup: "brand", brandId: brand.id });
                  revealColumn(`brand:${brand.id}`);
                  setPanelOpen(false);
                }}
              >
                {brand.name}
              </TreeItem>
            ))}
          </TreeGroup>
          <TreeGroup
            label="mode"
            color={GROUP_COLORS.mode}
            active={group === "mode"}
            onClick={() => chooseGroup("mode")}
          >
            {modes.map((mode) => (
              <TreeItem
                key={mode.id}
                active={group === "mode" && selectedMode === mode.id}
                onClick={() => {
                  navigate({ themeGroup: "mode" });
                  setSelectedMode(mode.id);
                  revealColumn(`mode:${mode.id}`);
                  setPanelOpen(false);
                }}
              >
                {mode.name}
              </TreeItem>
            ))}
          </TreeGroup>
        </div>
      </SidePanel>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-3 md:px-4">
          <IconButton
            label="Show theme groups"
            className="lg:hidden"
            onClick={() => setPanelOpen(true)}
          >
            <PanelLeft size={16} />
          </IconButton>
          <span className="size-3 rounded-[3px]" style={{ backgroundColor: GROUP_COLORS[group] }} />
          <h1 className="text-base font-medium text-fg">{group}</h1>
          <IconButton
            label="Theme group actions"
            aria-haspopup="menu"
            onClick={(event) => setGroupAnchor(groupAnchor ? null : event.currentTarget)}
          >
            <EllipsisVertical size={16} />
          </IconButton>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {group === "mode" && data.brands.length > 1 && (
              <Select
                aria-label="Brand for mode comparison"
                value={contextBrand.id}
                onChange={(event) => {
                  navigate({ brandId: event.target.value });
                  setPicker(null);
                }}
                className="max-w-36"
              >
                {data.brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </Select>
            )}
            <Button
              aria-haspopup="menu"
              onClick={(event) => setColumnsAnchor(columnsAnchor ? null : event.currentTarget)}
            >
              <SwatchBook size={15} />
              {pluralize(visibleColumns.length, "theme")}
              <ChevronDown size={14} />
            </Button>
            <Button variant="primary" onClick={addOption}>
              <Plus size={15} />
              Add option
            </Button>
          </div>
        </div>
        <div
          ref={comparisonRef}
          className="min-h-0 flex-1 overflow-auto"
          role="region"
          aria-label="Theme token comparison"
          tabIndex={0}
        >
          {columns.length > 0 && (
            <table
              className="w-full table-fixed border-separate border-spacing-0 [--theme-token-width:180px] sm:[--theme-token-width:260px]"
              style={{
                minWidth: `calc(var(--theme-token-width) + ${visibleColumns.length * 280}px)`,
              }}
            >
              <caption className="sr-only">Token mappings across {group} options</caption>
              <thead>
                <tr>
                  <th className={cn(thClass, "left-0 z-30 w-[var(--theme-token-width)]")}>Token</th>
                  {visibleColumns.map((column) => (
                    <th
                      key={column.key}
                      data-theme-column={column.key}
                      className={cn(thClass, "border-l border-line pr-2")}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{column.name}</span>
                        <IconButton
                          size="sm"
                          label={`${column.name} options`}
                          aria-haspopup="menu"
                          onClick={(event) =>
                            setColumnMenu({ key: column.key, anchor: event.currentTarget })
                          }
                        >
                          <Ellipsis size={16} />
                        </IconButton>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((token) => (
                  <tr key={token.id} id={`theme-row-${token.id}`} className="group">
                    <td
                      className={cn(
                        "sticky left-0 z-10 h-11 border-b border-line px-3",
                        nav.focusTokenId === token.id ? "bg-selected" : "bg-canvas",
                      )}
                    >
                      <button
                        type="button"
                        title={`${token.path}${token.description ? ` — ${token.description}` : ""}`}
                        onClick={() =>
                          navigate({ view: "tokens", setId: "semantic", tokenId: token.id })
                        }
                        className="block max-w-full truncate text-left font-mono text-xs text-fg hover:text-accent-fg"
                      >
                        {token.path}
                      </button>
                    </td>
                    {visibleColumns.map((column) => (
                      <MappingCell
                        key={column.key}
                        brand={{ ...column.brand, name: column.name }}
                        token={token}
                        raw={column.project.mappings[column.brand.id]?.[token.id] ?? ""}
                        resolution={column.resolutions.get(token.id)!}
                        issue={column.issues.get(token.id)}
                        highlighted={
                          nav.focusTokenId === token.id ||
                          (group === "brand"
                            ? nav.brandId === column.brand.id
                            : selectedMode === column.modeId)
                        }
                        active={picker?.column === column.key && picker.tokenId === token.id}
                        onOpen={(anchor) =>
                          setPicker({ column: column.key, tokenId: token.id, anchor })
                        }
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {(!columns.length || !rows.length) && (
            <EmptyState
              icon={<SwatchBook size={20} />}
              title={!columns.length ? "Add your first theme option" : "No semantic tokens yet"}
              action={
                <Button
                  onClick={() =>
                    !columns.length ? addOption() : navigate({ view: "tokens", setId: "semantic" })
                  }
                >
                  {!columns.length ? "Add option" : "Go to Tokens"}
                </Button>
              }
            >
              Theme options show how your semantic tokens resolve.
            </EmptyState>
          )}
        </div>
      </section>
      {picker && pickerColumn && pickerToken && (
        <Popover anchor={picker.anchor} open onClose={() => setPicker(null)} width={380}>
          <ReferencePicker
            data={pickerColumn.project}
            brand={pickerColumn.brand}
            token={pickerToken}
            current={pickerColumn.project.mappings[pickerColumn.brand.id]?.[pickerToken.id] ?? ""}
            resolution={pickerColumn.resolutions.get(pickerToken.id)!}
            onSelect={(reference) => {
              edit(
                (d) =>
                  setModeMapping(
                    d,
                    pickerColumn.modeId,
                    pickerColumn.brand.id,
                    pickerToken.id,
                    reference,
                  ),
                {
                  kind: "edit",
                  message: `Updated ${pickerToken.path}`,
                  detail: `${pickerColumn.brand.name} / ${pickerColumn.modeId ? pickerColumn.name : "Base"}`,
                },
              );
              setPicker(null);
              toast("Mapping updated");
            }}
            onInherit={
              pickerColumn.modeId
                ? () => {
                    edit(
                      (d) =>
                        clearModeMapping(
                          d,
                          pickerColumn.modeId,
                          pickerColumn.brand.id,
                          pickerToken.id,
                        ),
                      {
                        kind: "edit",
                        message: `Restored base mapping for ${pickerToken.path}`,
                        detail: pickerColumn.name,
                      },
                    );
                    setPicker(null);
                  }
                : undefined
            }
          />
        </Popover>
      )}
      <Menu anchor={groupAnchor} onClose={() => setGroupAnchor(null)} width={200}>
        <MenuItem
          icon={<Plus size={14} />}
          onSelect={() => {
            setGroupAnchor(null);
            addOption();
          }}
        >
          Add option
        </MenuItem>
        <MenuItem
          icon={<Clock size={14} />}
          onSelect={() => {
            setGroupAnchor(null);
            navigate({ view: "activity" });
          }}
        >
          History
        </MenuItem>
        <MenuItem
          icon={<SwatchBook size={14} />}
          onSelect={() => {
            setGroupAnchor(null);
            setHidden((current) => current.filter((id) => !id.startsWith(`${group}:`)));
          }}
        >
          Show all options
        </MenuItem>
      </Menu>
      <Menu anchor={columnsAnchor} onClose={() => setColumnsAnchor(null)} width={220} align="end">
        <MenuLabel>Visible themes</MenuLabel>
        {columns.map((column) => (
          <MenuItem
            key={column.key}
            icon={
              !hidden.includes(column.key) ? <Check size={14} /> : <span className="size-3.5" />
            }
            disabled={!hidden.includes(column.key) && visibleColumns.length <= 1}
            onSelect={() => toggleColumn(column.key)}
          >
            {column.name}
          </MenuItem>
        ))}
      </Menu>
      <Menu
        anchor={columnMenu?.anchor ?? null}
        onClose={() => setColumnMenu(null)}
        width={200}
        align="end"
      >
        {menuColumn && (
          <>
            {(group === "brand" || menuColumn.modeId) && (
              <MenuItem
                icon={<Pencil size={14} />}
                onSelect={() => {
                  setColumnMenu(null);
                  setDialog({
                    action: "edit",
                    group,
                    id: group === "brand" ? menuColumn.brand.id : menuColumn.modeId,
                  });
                }}
              >
                Edit option
              </MenuItem>
            )}
            {group === "brand" && (
              <MenuItem
                icon={<Layers size={14} />}
                onSelect={() => {
                  setColumnMenu(null);
                  setLayersBrand(menuColumn.brand.id);
                }}
              >
                Token sets
              </MenuItem>
            )}
            <MenuItem
              icon={<EyeOff size={14} />}
              disabled={visibleColumns.length <= 1}
              onSelect={() => {
                setColumnMenu(null);
                toggleColumn(menuColumn.key);
              }}
            >
              Hide column
            </MenuItem>
            {(group === "brand" || menuColumn.modeId) && (
              <>
                <MenuSeparator />
                <MenuItem
                  danger
                  icon={<Trash2 size={14} />}
                  disabled={group === "brand" && data.brands.length <= 1}
                  onSelect={() => {
                    setColumnMenu(null);
                    setDialog({
                      action: "delete",
                      group,
                      id: group === "brand" ? menuColumn.brand.id : menuColumn.modeId,
                    });
                  }}
                >
                  Delete option
                </MenuItem>
              </>
            )}
          </>
        )}
      </Menu>
      {layerBrand && <SetLayers brand={layerBrand} onClose={() => setLayersBrand(null)} />}
      {dialog?.group === "brand" && dialog.action === "add" && (
        <BrandDialog onClose={() => setDialog(null)} />
      )}
      {dialog?.group === "brand" && dialog.action === "edit" && dialogBrand && (
        <BrandDialog
          brand={dialogBrand}
          onClose={() => setDialog(null)}
          onDelete={() => setDialog({ ...dialog, action: "delete" })}
        />
      )}
      {dialog?.group === "brand" && dialog.action === "delete" && dialogBrand && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Delete ${dialogBrand.name}?`}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>Cancel</Button>
              <Button
                variant="danger"
                onClick={() => {
                  edit((d) => removeBrand(d, dialogBrand.id), {
                    kind: "edit",
                    message: `Deleted brand ${dialogBrand.name}`,
                  });
                  if (nav.brandId === dialogBrand.id) navigate({ brandId: null });
                  setHidden([]);
                  setDialog(null);
                  toast("Option deleted");
                }}
              >
                Delete option
              </Button>
            </>
          }
        >
          <p className="text-sm leading-6 text-fg-muted">
            This removes the option and its mappings from the current draft. Its token sets are
            kept.
          </p>
        </Modal>
      )}
      {dialog?.group === "mode" && (
        <ModeOptionDialog
          key={`${dialog.action}:${dialog.id ?? "new"}`}
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function ModeOptionDialog({ dialog, onClose }: { dialog: OptionDialog; onClose: () => void }) {
  const { data, edit } = useStore();
  const { toast } = useUI();
  const existing = data.modes?.find((mode) => mode.id === dialog.id);
  const [name, setName] = useState(existing?.name ?? "");
  const trimmed = name.trim();
  const duplicate =
    trimmed.toLowerCase() === "base" ||
    data.modes?.some(
      (mode) => mode.id !== existing?.id && mode.name.toLowerCase() === trimmed.toLowerCase(),
    );
  const deleting = dialog.action === "delete";
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!deleting && (!trimmed || duplicate)) return;
    edit(
      (d) => ({
        ...d,
        modes: deleting
          ? d.modes?.filter((mode) => mode.id !== existing?.id)
          : existing
            ? d.modes?.map((mode) => (mode.id === existing.id ? { ...mode, name: trimmed } : mode))
            : [...(d.modes ?? []), { id: uid("mode"), name: trimmed, mappings: {} }],
      }),
      {
        kind: "edit",
        message: deleting
          ? `Deleted mode ${existing?.name}`
          : `${existing ? "Updated" : "Added"} mode ${trimmed}`,
      },
    );
    toast(deleting ? "Option deleted" : "Option saved");
    onClose();
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={
        deleting
          ? `Delete ${existing?.name}?`
          : existing
            ? `Edit ${existing.name}`
            : "Add mode option"
      }
    >
      <form onSubmit={submit} className="space-y-5">
        {deleting ? (
          <p className="text-sm leading-6 text-fg-muted">
            This removes the mode and its overrides from the current draft. Base mappings are kept.
          </p>
        ) : (
          <Field
            label="Name"
            hint="Values inherit from Base until you change a mapping."
            error={duplicate ? "An option with this name already exists." : null}
          >
            <TextInput
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Dark"
            />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant={deleting ? "danger" : "primary"}
            disabled={!deleting && (!trimmed || duplicate)}
          >
            {deleting ? "Delete option" : existing ? "Save option" : "Add option"}
          </Button>
        </div>
      </form>
    </Modal>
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
        "h-11 border-b border-l border-line px-3 transition-colors",
        active ? "bg-selected" : highlighted ? "bg-hover" : "bg-canvas group-hover:bg-hover",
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
      .filter((t) => compatibleTypes(t.type, token.type))
      .map((t) => ({
        path: t.path,
        group: set?.name ?? "",
        resolution: resolveValue(context, t.value, t.type, [t.path]),
      }));
    const semantics = data.semantic
      .filter((t) => compatibleTypes(t.type, token.type) && t.id !== token.id)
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
              <p className="mt-1 text-xs leading-relaxed text-danger">{resolution.error.message}</p>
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
      title={editing ? `Edit ${brand?.name}` : "Add brand option"}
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
              {editing ? "Save option" : "Add option"}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
