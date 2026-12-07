import {
  Box,
  Clock,
  Download,
  GitBranch,
  GitMerge,
  FolderGit2,
  Layers,
  Link2,
  PanelLeft,
  Rocket,
  Search,
  SwatchBook,
  type LucideIcon,
} from "lucide-react";
import { cn, pluralize } from "../lib/tokens";
import { useStore } from "../state/store";
import { useUI, type View } from "../state/ui";
import { Avatar, CountBadge, IconButton, Kbd } from "./ui";

export const NAV_ITEMS: { view: View; label: string; icon: LucideIcon }[] = [
  { view: "repository", label: "Repository tokens", icon: FolderGit2 },
  { view: "tokens", label: "Tokens", icon: Box },
  { view: "themes", label: "Themes", icon: SwatchBook },
  { view: "exports", label: "Exports", icon: Download },
  { view: "branches", label: "Branches", icon: GitBranch },
  { view: "activity", label: "Activity", icon: Clock },
];

export const SETTINGS_ITEMS: { view: View; label: string; icon: LucideIcon }[] = [
  { view: "integrations", label: "Integrations", icon: Link2 },
];

export const MOD_KEY =
  typeof navigator !== "undefined" && /mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘" : "Ctrl";

export function Sidebar({
  collapsed,
  showToggle,
  onToggle,
  onOpenPalette,
  onOpenChangelog,
  onNavigate,
}: {
  collapsed: boolean;
  showToggle: boolean;
  onToggle?: () => void;
  onOpenPalette: () => void;
  onOpenChangelog: () => void;
  onNavigate?: () => void;
}) {
  const { nav, navigate } = useUI();
  const { state, branch, issues, changes, identity, connected } = useStore();
  const themeIssues = issues.filter((i) => i.scope === "mapping" || i.scope === "brand").length;
  const tokenIssues = issues.filter(
    (i) => i.scope === "primitive" || i.scope === "semantic",
  ).length;
  const incoming = branch.incoming.length;

  const go = (view: View) => {
    navigate({ view });
    onNavigate?.();
  };

  const badge = (view: View) => {
    if (view === "themes" && themeIssues) return { content: themeIssues, tone: "danger" as const };
    if (view === "tokens" && tokenIssues) return { content: tokenIssues, tone: "danger" as const };
    if (view === "branches" && changes.length)
      return { content: changes.length, tone: "accent" as const };
    return null;
  };

  const syncStatus = !state.settings.gitlabConnected
    ? "Not connected"
    : incoming
      ? `${incoming} incoming`
      : changes.length
        ? pluralize(changes.length, "change")
        : "Up to date";

  const renderItem = (item: { view: View; label: string; icon: LucideIcon }) => {
    const active = nav.view === item.view;
    const info = badge(item.view);
    const Icon = item.icon;
    return (
      <button
        key={item.view}
        type="button"
        onClick={() => go(item.view)}
        aria-current={active ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          "relative flex h-9 w-full items-center gap-2.5 rounded-md text-sm transition-colors",
          collapsed ? "justify-center" : "px-2.5",
          active ? "bg-active text-fg" : "text-fg-nav hover:bg-hover hover:text-fg",
        )}
      >
        <Icon size={16} strokeWidth={1.75} className={active ? "text-fg" : "text-fg-muted"} />
        {!collapsed && <span className="flex-1 truncate text-left">{item.label}</span>}
        {!collapsed && info && <CountBadge tone={info.tone}>{info.content}</CountBadge>}
        {!collapsed && item.view === "branches" && incoming > 0 && (
          <span className="size-1.5 rounded-full bg-accent-fg" title={`${incoming} incoming`} />
        )}
        {collapsed && (info || (item.view === "branches" && incoming > 0)) && (
          <span
            className={cn(
              "absolute right-2 top-1.5 size-1.5 rounded-full",
              info?.tone === "danger" ? "bg-danger" : "bg-accent-fg",
            )}
          />
        )}
      </button>
    );
  };

  return (
    <aside
      aria-label="Primary"
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-line bg-sidebar transition-[width] duration-200",
        collapsed ? "w-14" : "w-60",
      )}
    >
      <div
        className={cn(
          "flex h-[52px] shrink-0 items-center gap-2.5",
          collapsed ? "justify-center px-2" : "pl-3 pr-2",
        )}
      >
        {(!collapsed || !showToggle) && (
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-accent-subtle text-accent-fg">
            <Layers size={14} strokeWidth={2} />
          </span>
        )}
        {!collapsed && (
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-medium text-fg">
              {nav.view === "repository"
                ? "GitLab tokens"
                : state.settings.sync?.name || state.settings.repository || "Tokens Platform"}
            </div>
            <div className="truncate text-[13px] text-fg-muted">Design system team</div>
          </div>
        )}
        {showToggle && (
          <IconButton label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={onToggle}>
            <PanelLeft size={16} />
          </IconButton>
        )}
      </div>

      <div className="px-2">
        <button
          type="button"
          onClick={onOpenPalette}
          title={`Quick actions (${MOD_KEY}K)`}
          className={cn(
            "flex h-8 w-full items-center gap-2 rounded-lg border border-control-line bg-control text-sm text-fg-muted transition-colors hover:border-line-strong hover:text-fg",
            collapsed ? "justify-center" : "px-2",
          )}
        >
          <Search size={15} className="shrink-0" />
          {!collapsed && (
            <>
              <span>Quick actions</span>
              <span className="ml-auto flex gap-1">
                <Kbd>{MOD_KEY}</Kbd>
                <Kbd>K</Kbd>
              </span>
            </>
          )}
        </button>
      </div>

      <nav className="mt-4 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2">
        {renderItem(NAV_ITEMS[0])}
        {!collapsed && (
          <div className="px-2.5 pb-1 pt-5 text-[11px] uppercase tracking-[0.06em] text-fg-muted">
            Workspace editor
          </div>
        )}
        {NAV_ITEMS.slice(1).map(renderItem)}
        {!collapsed ? (
          <div className="px-2.5 pb-1 pt-5 text-[11px] uppercase tracking-[0.06em] text-fg-muted">
            Settings
          </div>
        ) : (
          <div className="mx-2 my-3 h-px bg-line" />
        )}
        {SETTINGS_ITEMS.map(renderItem)}
      </nav>

      {!collapsed && nav.view !== "repository" && (
        <div className="px-2 pb-2">
          <button
            type="button"
            onClick={() => go("branches")}
            className="w-full rounded-lg border border-control-line px-3 py-2.5 text-left transition-colors hover:bg-hover"
          >
            <div className="flex items-center gap-2 text-[13px] text-fg">
              <GitMerge size={14} className="shrink-0 text-fg-muted" />
              <span className="truncate">
                {state.settings.sync?.name || state.settings.repository}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-fg-subtle">
              <span className="flex min-w-0 items-center gap-1.5">
                <GitBranch size={12} className="shrink-0" />
                <span className="truncate">{branch.name}</span>
              </span>
              <span
                className={cn(
                  "shrink-0",
                  (incoming > 0 || changes.length > 0) &&
                    state.settings.gitlabConnected &&
                    "text-accent-fg",
                )}
              >
                {syncStatus}
              </span>
            </div>
          </button>
        </div>
      )}

      <div className="shrink-0 px-2 pb-3 pt-1">
        <button
          type="button"
          onClick={onOpenChangelog}
          aria-label="Changelog"
          aria-haspopup="dialog"
          title={collapsed ? "Changelog" : undefined}
          className={cn(
            "flex h-9 w-full items-center gap-2.5 rounded-md text-sm text-fg-nav transition-colors hover:bg-hover hover:text-fg",
            collapsed ? "justify-center" : "px-2.5",
          )}
        >
          <Rocket size={16} strokeWidth={1.75} className="shrink-0 text-fg-muted" />
          {!collapsed && <span>Changelog</span>}
        </button>
      </div>

      {nav.view !== "repository" && (
        <div
          className={cn(
            "flex items-center gap-2.5 border-t border-line py-3",
            collapsed ? "justify-center" : "px-3",
          )}
        >
          <Avatar initials={identity?.name.slice(0, 2).toUpperCase() ?? "YO"} size={28} />
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm text-fg">{identity?.name ?? "Your workspace"}</div>
              <div className="truncate text-xs text-fg-subtle">
                {connected
                  ? identity?.canWrite
                    ? "Repository editor"
                    : "Repository viewer"
                  : "Offline draft"}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
