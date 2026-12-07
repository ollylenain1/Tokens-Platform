import { useMemo, useState, type FormEvent } from "react";
import { Check, ChevronDown, GitBranch, GitCompare, Menu as MenuIcon } from "lucide-react";
import { computeChanges } from "../lib/changes";
import { cn } from "../lib/tokens";
import { useStore } from "../state/store";
import { ALL_TOKENS, SEMANTIC_SET, useUI, type NavState, type View } from "../state/ui";
import { Avatar, Button, CountBadge, IconButton, MenuItem, Popover, TextInput } from "./ui";
import { AppearanceControl } from "./AppearanceControl";

const SECTION_LABELS: Record<View, string> = {
  repository: "Repository tokens",
  tokens: "Tokens",
  themes: "Themes",
  exports: "Exports",
  branches: "Branches",
  activity: "Activity",
  integrations: "Integrations",
};

const SECTION_ROOT: Record<View, Partial<NavState>> = {
  repository: { view: "repository" },
  tokens: { view: "tokens", setId: ALL_TOKENS, tokenId: null },
  themes: { view: "themes", brandId: null, themeGroup: "brand" },
  exports: { view: "exports", exportTarget: null, exportEditorName: null },
  branches: { view: "branches" },
  activity: { view: "activity" },
  integrations: { view: "integrations" },
};

export function validateBranchName(name: string, existing: Record<string, unknown>): string | null {
  if (!name) return "Enter a branch name.";
  if (!/^[A-Za-z0-9._/-]+$/.test(name))
    return "Use letters, numbers, dots, dashes, underscores, or slashes.";
  if (name.startsWith("/") || name.endsWith("/") || name.includes("..") || name.includes("//")) {
    return "That isn’t a valid Git branch name.";
  }
  if (existing[name]) return "A branch with that name already exists.";
  return null;
}

function BranchSwitcher() {
  const { branch, remoteBranches, connected, busy, switchBranch } = useStore();
  const { toast, navigate } = useUI();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!connected)
    return (
      <>
        <Button
          aria-label={`Branch: ${branch.name}`}
          aria-expanded={!!anchor}
          onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
        >
          <GitBranch size={16} />
          <span className="max-w-24 truncate">{branch.name}</span>
          <ChevronDown size={14} />
        </Button>
        <Popover
          anchor={anchor}
          open={!!anchor}
          onClose={() => setAnchor(null)}
          align="end"
          width={240}
        >
          <div className="space-y-3 p-3">
            <p className="text-sm font-medium">{branch.name} · Offline draft</p>
            <p className="text-xs leading-relaxed text-fg-subtle">
              Connect GitLab to load and switch repository branches.
            </p>
            <Button
              onClick={() => {
                setAnchor(null);
                navigate({ view: "integrations" });
              }}
            >
              Connect GitLab
            </Button>
          </div>
        </Popover>
      </>
    );
  return (
    <label className="flex items-center gap-2 text-sm">
      <GitBranch size={15} />
      <span className="sr-only">Repository branch</span>
      <select
        value={branch.name}
        disabled={!!busy}
        className="max-w-52 rounded-lg border border-line-strong bg-canvas px-2 py-1 text-fg"
        onChange={async (e) => {
          try {
            await switchBranch(e.target.value);
            toast("Branch loaded");
          } catch (e) {
            toast(e instanceof Error ? e.message : "Could not switch branch", "error");
          }
        }}
      >
        {Array.from(new Set([branch.name, ...remoteBranches])).map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}

export function TopBar({ onOpenMenu }: { onOpenMenu?: () => void }) {
  const { nav, navigate } = useUI();
  const { data, branch, state, identity } = useStore();

  const item = useMemo(() => {
    switch (nav.view) {
      case "tokens":
        return null;
      case "themes":
        return nav.themeGroup;
      case "exports":
        return nav.exportEditorName;
      case "branches":
        return branch.name;
      default:
        return null;
    }
  }, [nav.view, nav.themeGroup, nav.exportEditorName, branch.name]);

  return (
    <header className="flex h-[52px] shrink-0 items-center gap-2 border-b border-line bg-canvas px-3 md:px-4">
      {onOpenMenu && (
        <IconButton label="Open navigation" onClick={onOpenMenu}>
          <MenuIcon size={17} />
        </IconButton>
      )}
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 items-center gap-2 text-sm text-fg-muted"
      >
        <span className="hidden truncate sm:inline">
          {nav.view === "repository"
            ? "Tokens Platform"
            : state.settings.sync?.name || state.settings.repository}
        </span>
        <span aria-hidden className="hidden text-fg-dim sm:inline">
          /
        </span>
        {nav.view === "integrations" && (
          <>
            <span>Settings</span>
            <span aria-hidden className="text-fg-dim">
              /
            </span>
          </>
        )}
        <button
          type="button"
          onClick={() => navigate(SECTION_ROOT[nav.view])}
          className={cn("shrink-0 transition-colors hover:text-fg", !item && "text-fg")}
        >
          {SECTION_LABELS[nav.view]}
        </button>
        {item && (
          <>
            <span aria-hidden className="text-fg-dim">
              /
            </span>
            <span className="truncate text-fg">{item}</span>
          </>
        )}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <AppearanceControl />
        {nav.view !== "repository" && (
          <>
            <Avatar
              initials={identity?.name.slice(0, 2).toUpperCase() ?? "YO"}
              size={24}
              className="max-sm:hidden"
            />
            <BranchSwitcher />
          </>
        )}
      </div>
    </header>
  );
}
