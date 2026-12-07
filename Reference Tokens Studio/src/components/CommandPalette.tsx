import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownToLine,
  CornerDownLeft,
  GitCommitHorizontal,
  Plus,
  Rocket,
  SwatchBook,
  Upload,
} from "lucide-react";
import { cn, pluralize } from "../lib/tokens";
import { useStore } from "../state/store";
import { NEW_TOKEN, SEMANTIC_SET, useUI } from "../state/ui";
import { NAV_ITEMS, SETTINGS_ITEMS } from "./Sidebar";
import { Kbd, SearchInput } from "./ui";

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
  mono?: boolean;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onOpenChangelog,
}: {
  open: boolean;
  onClose: () => void;
  onOpenChangelog: () => void;
}) {
  const { data, branch, changes } = useStore();
  const { nav, navigate } = useUI();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const views: PaletteItem[] = [...NAV_ITEMS, ...SETTINGS_ITEMS].map((item) => {
      const Icon = item.icon;
      return {
        id: `view-${item.view}`,
        group: "Go to",
        label: item.label,
        icon: <Icon size={15} />,
        run: () => navigate({ view: item.view }),
      };
    });
    views.push({
      id: "changelog",
      group: "Go to",
      label: "Changelog",
      hint: "What’s new",
      icon: <Rocket size={15} />,
      run: onOpenChangelog,
    });
    if (nav.view === "repository") return views;
    const actions: PaletteItem[] = [
      {
        id: "new-token",
        group: "Actions",
        label: "Create token",
        hint: "Tokens",
        icon: <Plus size={15} />,
        run: () => navigate({ view: "tokens", tokenId: NEW_TOKEN }),
      },
      {
        id: "add-brand",
        group: "Actions",
        label: "Add brand",
        hint: "Themes",
        icon: <SwatchBook size={15} />,
        run: () => navigate({ view: "themes", intent: "add-brand" }),
      },
      {
        id: "pull",
        group: "Actions",
        label: branch.incoming.length
          ? `Pull ${pluralize(branch.incoming.length, "incoming commit")}`
          : "Pull from repository",
        hint: "Branches",
        icon: <ArrowDownToLine size={15} />,
        run: () => navigate({ view: "branches", intent: "pull" }),
      },
      {
        id: "commit",
        group: "Actions",
        label: changes.length
          ? `Commit & push ${pluralize(changes.length, "change")}`
          : "Commit & push",
        hint: "Branches",
        icon: <GitCommitHorizontal size={15} />,
        run: () => navigate({ view: "branches", intent: "commit" }),
      },
      {
        id: "publish",
        group: "Actions",
        label: "Publish to Figma",
        hint: "Exports",
        icon: <Upload size={15} />,
        run: () => navigate({ view: "exports", exportTarget: "figma", intent: "publish" }),
      },
    ];
    const tokens: PaletteItem[] = [
      ...data.semantic.map((token) => ({
        id: `sem-${token.id}`,
        group: "Tokens",
        label: token.path,
        hint: "semantic",
        mono: true,
        run: () => navigate({ view: "tokens", setId: SEMANTIC_SET, tokenId: token.id }),
      })),
      ...data.primitiveSets.flatMap((set) =>
        set.tokens.map((token) => ({
          id: `prim-${token.id}`,
          group: "Tokens",
          label: token.path,
          hint: set.name,
          mono: true,
          run: () => navigate({ view: "tokens", setId: set.id, tokenId: token.id }),
        })),
      ),
    ];
    return [...views, ...actions, ...tokens];
  }, [data, branch.incoming.length, changes.length, navigate, nav.view, onOpenChangelog]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q)
      return items
        .filter((item) => item.group !== "Tokens")
        .concat(items.filter((i) => i.group === "Tokens").slice(0, 6));
    return items
      .filter((item) => `${item.label} ${item.hint ?? ""}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [items, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    onClose();
  };

  let lastGroup = "";
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-overlay p-4 pt-[12vh] animate-fade"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick actions"
        className="w-full max-w-[560px] overflow-hidden rounded-xl border border-line-strong bg-sidebar shadow-dialog animate-pop"
      >
        <div className="border-b border-line p-2">
          <SearchInput
            value={query}
            onChange={setQuery}
            autoFocus
            placeholder="Search views, actions, and tokens"
            className="h-10 border-transparent bg-transparent"
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActive((index) => Math.min(results.length - 1, index + 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActive((index) => Math.max(0, index - 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                run(results[active]);
              } else if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              }
            }}
          />
        </div>
        <div
          ref={listRef}
          role="listbox"
          aria-label="Results"
          className="max-h-[380px] overflow-y-auto p-1.5"
        >
          {results.length === 0 && (
            <div className="px-3 py-8 text-center text-[13px] text-fg-subtle">
              No matches for “{query}”.
            </div>
          )}
          {results.map((item, index) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {header && (
                  <div className="px-2 pb-1 pt-2 text-[11px] uppercase tracking-[0.04em] text-fg-dim">
                    {header}
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  onMouseMove={() => setActive(index)}
                  onClick={() => run(item)}
                  className={cn(
                    "flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px]",
                    index === active ? "bg-active text-fg" : "text-fg-nav",
                  )}
                >
                  {item.icon && (
                    <span className="grid size-4 place-items-center text-fg-subtle">
                      {item.icon}
                    </span>
                  )}
                  <span className={cn("min-w-0 flex-1 truncate", item.mono && "font-mono text-xs")}>
                    {item.label}
                  </span>
                  {item.hint && (
                    <span className="shrink-0 truncate text-xs text-fg-dim">{item.hint}</span>
                  )}
                  {index === active && (
                    <CornerDownLeft size={13} className="shrink-0 text-fg-subtle" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-3 py-2 text-[11px] text-fg-dim">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to navigate
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd> to open
          </span>
          <span className="ml-auto flex items-center gap-1">
            <Kbd>esc</Kbd> to close
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
