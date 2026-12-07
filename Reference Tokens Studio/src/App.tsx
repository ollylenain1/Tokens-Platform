import { useCallback, useEffect, useState, type ComponentType } from "react";
import { Changelog } from "./components/Changelog";
import { CommandPalette } from "./components/CommandPalette";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { Toaster } from "./components/ui";
import { StoreProvider, useStore } from "./state/store";
import { UIProvider, useMediaQuery, useUI, type View } from "./state/ui";
import { ActivityView } from "./views/ActivityView";
import { BranchesView } from "./views/BranchesView";
import { ExportsView } from "./views/ExportsView";
import { IntegrationsView } from "./views/IntegrationsView";
import { ThemesView } from "./views/ThemesView";
import { TokensView } from "./views/TokensView";
import NativeRepositoryView from "./views/NativeRepositoryView";
import { AppearanceProvider } from "./state/appearance";

const VIEWS: Record<Exclude<View, "repository">, ComponentType> = {
  tokens: TokensView,
  themes: ThemesView,
  exports: ExportsView,
  branches: BranchesView,
  activity: ActivityView,
  integrations: IntegrationsView,
};

function Shell() {
  const { nav, navigate } = useUI();
  const { busy, error, storageError, pending, connected } = useStore();
  const desktop = useMediaQuery("(min-width: 1024px)");
  const tablet = useMediaQuery("(min-width: 768px)");
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const openChangelog = useCallback(() => {
    setDrawerOpen(false);
    setPaletteOpen(false);
    setChangelogOpen(true);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (changelogOpen) return;
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [changelogOpen]);

  useEffect(() => {
    if (tablet) setDrawerOpen(false);
  }, [tablet]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [nav.view]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const ActiveView = nav.view === "repository" ? null : VIEWS[nav.view];

  return (
    <div className="flex h-dvh overflow-hidden bg-canvas text-fg">
      {tablet && (
        <Sidebar
          collapsed={desktop ? collapsed : true}
          showToggle={desktop}
          onToggle={() => setCollapsed((value) => !value)}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenChangelog={openChangelog}
        />
      )}
      {!tablet && drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            aria-hidden
            className="absolute inset-0 bg-overlay animate-fade"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative h-full shadow-drawer animate-drawer">
            <Sidebar
              collapsed={false}
              showToggle={false}
              onOpenPalette={() => {
                setDrawerOpen(false);
                setPaletteOpen(true);
              }}
              onNavigate={() => setDrawerOpen(false)}
              onOpenChangelog={openChangelog}
            />
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenMenu={tablet ? undefined : () => setDrawerOpen(true)} />
        {ActiveView && storageError && (
          <div role="alert" className="bg-danger-subtle p-3 text-sm text-danger">
            {storageError}
          </div>
        )}
        {ActiveView && error && (
          <div role="alert" className="bg-danger-subtle p-3 text-sm text-danger">
            {error}
          </div>
        )}
        {ActiveView && pending && nav.view !== "branches" && (
          <div className="bg-warning-subtle p-3 text-sm">
            Repository conflicts need your review.{" "}
            <button className="underline" onClick={() => navigate({ view: "branches" })}>
              Resolve conflicts
            </button>
          </div>
        )}
        {ActiveView && !connected && nav.view !== "integrations" && (
          <div className="border-b border-line px-4 py-2 text-sm text-fg-muted">
            Offline draft · Changes stay in this browser until you connect and push.{" "}
            <button
              className="ml-2 text-accent-fg underline"
              onClick={() => navigate({ view: "integrations" })}
            >
              Connect GitLab
            </button>
          </div>
        )}
        <main className="relative flex min-h-0 flex-1" aria-busy={!!ActiveView && !!busy}>
          <div className={ActiveView ? "hidden" : "flex min-h-0 min-w-0 flex-1"}>
            <NativeRepositoryView />
          </div>
          {ActiveView && (
            <div
              className="flex min-h-0 min-w-0 flex-1"
              inert={!!busy || (!!pending && nav.view !== "branches")}
            >
              <ActiveView />
            </div>
          )}
          {ActiveView && busy && (
            <div
              role="status"
              className="absolute inset-0 z-50 grid place-items-center bg-canvas/70 backdrop-blur-sm"
            >
              <div className="rounded-xl border border-line-strong bg-raised px-6 py-4 text-sm">
                {busy}…
              </div>
            </div>
          )}
        </main>
      </div>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenChangelog={openChangelog}
      />
      <Changelog open={changelogOpen} onClose={() => setChangelogOpen(false)} />
      <Toaster />
    </div>
  );
}

export default function App() {
  return (
    <AppearanceProvider>
      <StoreProvider>
        <UIProvider>
          <Shell />
        </UIProvider>
      </StoreProvider>
    </AppearanceProvider>
  );
}
