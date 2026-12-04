import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  ActivityKind,
  AppState,
  BranchState,
  ProjectData,
  PublishedSnapshot,
  Settings,
} from "../lib/types";
import { seedProject } from "../data/seed";
import { computeChanges } from "../lib/changes";
import { validateProject } from "../lib/resolve";
import { uid } from "../lib/tokens";
import { codeExport } from "../lib/codeExport";
import { createProvider } from "../lib/sync/provider";
import { assertProject, parseJson } from "../lib/sync/document";
import { mergeProjects, type ConflictChoices, type MergeConflict } from "../lib/sync/merge";
import {
  repositoryKey,
  type SyncConfig,
  type SyncProvider,
  type RemoteSnapshot,
  type RemoteIdentity,
  type Review,
  type Release,
} from "../lib/sync/types";

export interface ActivityInput {
  kind: ActivityKind;
  message: string;
  detail?: string;
}
interface Pending {
  branch: string;
  snapshot: RemoteSnapshot;
  conflicts: MergeConflict[];
}
interface StoreValue {
  state: AppState;
  branch: BranchState;
  data: ProjectData;
  issues: ReturnType<typeof validateProject>;
  changes: ReturnType<typeof computeChanges>;
  busy: string;
  error: string;
  storageError: string;
  identity: RemoteIdentity | null;
  connected: boolean;
  remoteBranches: string[];
  remoteHead: string;
  pending: Pending | null;
  needsInitialise: boolean;
  reviews: Review[];
  releases: Release[];
  connect: (c: SyncConfig, t: string) => Promise<void>;
  disconnect: () => void;
  pull: (legacy?: string[]) => Promise<void>;
  commit: (m: string, n?: number) => Promise<void>;
  switchBranch: (n: string) => Promise<void>;
  createBranch: (n: string) => Promise<void>;
  resolveConflicts: (c: ConflictChoices) => void;
  refreshReviews: () => Promise<void>;
  requestReview: (t: string, d: string) => Promise<Review>;
  createRelease: (t: string, n: string) => Promise<Release>;
  loadRevision: (revision: string) => Promise<RemoteSnapshot>;
  edit: (recipe: (d: ProjectData) => ProjectData, a?: ActivityInput) => void;
  discard: () => void;
  publish: (s: PublishedSnapshot, a: ActivityInput) => void;
  log: (a: ActivityInput) => void;
  updateSettings: (p: Partial<Settings>, a?: ActivityInput) => void;
  reset: () => void;
}
const StoreContext = createContext<StoreValue | null>(null);
const PREFIX = "tokens-platform:v2:";
const LAST = `${PREFIX}last`;
function emptyBranch(name: string, data: ProjectData): BranchState {
  return { name, base: data, working: data, commits: [], incoming: [] };
}
function initial(): AppState {
  const data = seedProject();
  return {
    branches: { main: emptyBranch("main", data) },
    branchOrder: ["main"],
    currentBranch: "main",
    published: null,
    activity: [],
    settings: {
      repository: "Sample workspace",
      tokenPath: "tokens",
      gitlabHost: "gitlab.com",
      selfManagedUrl: "",
      gitlabConnected: false,
      figmaConnected: false,
      figmaFile: "",
      strategy: "modes",
    },
  };
}
function storageKey(config?: SyncConfig) {
  return PREFIX + (config ? repositoryKey(config) : "sample");
}
function restore(key: string): AppState | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const value = parseJson(raw) as AppState;
  if (
    !value?.settings ||
    !Array.isArray(value.branchOrder) ||
    !value.branches?.[value.currentBranch] ||
    !Array.isArray(value.activity)
  )
    throw new Error("Invalid saved draft.");
  for (const b of Object.values(value.branches)) {
    assertProject(b.base);
    assertProject(b.working);
  }
  value.settings.gitlabConnected = false;
  value.settings.figmaConnected = false;
  return value;
}
function withRemote(b: BranchState, s: RemoteSnapshot, working: ProjectData): BranchState {
  return {
    ...b,
    base: s.data ?? b.base,
    working,
    incoming: [],
    commits: s.commits.map((c) => ({ ...c, changes: 0 })),
  };
}
export function StoreProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(() => {
    try {
      return { state: restore(localStorage.getItem(LAST) || storageKey()) ?? initial(), error: "" };
    } catch {
      return {
        state: initial(),
        error:
          "A saved browser draft could not be read. The original data has been left untouched. Download your current draft and reconnect to recover from the repository.",
      };
    }
  });
  const [storageError, setStorageError] = useState(boot.error);
  const [state, setState] = useState<AppState>(boot.state);
  const persistenceBlocked = useRef(!!boot.error);
  const lastSaved = useRef(new Map<string, string | null>());
  const current = useRef(state);
  current.current = state;
  const [identity, setIdentity] = useState<RemoteIdentity | null>(null);
  const who = useRef(identity);
  who.current = identity;
  const provider = useRef<SyncProvider | null>(null);
  const snapshots = useRef<Record<string, RemoteSnapshot>>({});
  const [busy, setBusy] = useState("");
  const locked = useRef(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const conflict = useRef(pending);
  conflict.current = pending;
  const [remoteBranches, setRemoteBranches] = useState<string[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [releases, setReleases] = useState<Release[]>([]);
  const [remoteHead, setRemoteHead] = useState("");
  const [needsInitialise, setNeedsInitialise] = useState(false);
  const [connected, setConnected] = useState(false);
  function persist(value: AppState) {
    if (persistenceBlocked.current) return;
    try {
      const key = storageKey(value.settings.sync),
        existing = localStorage.getItem(key);
      if (lastSaved.current.has(key) && lastSaved.current.get(key) !== existing) {
        persistenceBlocked.current = true;
        setStorageError(
          "Another tab changed the saved draft. Your edits remain open here. Download a backup before reloading or reconnecting.",
        );
        return;
      }
      const encoded = JSON.stringify(value);
      localStorage.setItem(key, encoded);
      lastSaved.current.set(key, encoded);
      localStorage.setItem(LAST, key);
      setStorageError("");
    } catch {
      setStorageError(
        "Browser storage is unavailable or full. Download a backup before closing this tab.",
      );
    }
  }
  useEffect(() => {
    persist(state);
  }, [state]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      const s = current.current,
        b = s.branches[s.currentBranch];
      if (JSON.stringify(b.base) !== JSON.stringify(b.working)) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  function change(fn: (s: AppState) => AppState) {
    const next = fn(current.current);
    current.current = next;
    setState(next);
  }
  function activity(s: AppState, input?: ActivityInput): AppState {
    return input
      ? {
          ...s,
          activity: [
            {
              ...input,
              id: uid("act"),
              actor: who.current?.name ?? "You",
              branch: s.currentBranch,
              date: Date.now(),
            },
            ...s.activity,
          ].slice(0, 500),
        }
      : s;
  }
  async function operation<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (locked.current) throw new Error("Wait for the current repository operation to finish.");
    locked.current = true;
    setBusy(label);
    setError("");
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Repository operation failed.");
      throw e;
    } finally {
      locked.current = false;
      setBusy("");
    }
  }
  function requireProvider() {
    if (!provider.current) throw new Error("Connect your repository in Integrations first.");
    return provider.current;
  }
  function writable() {
    const p = requireProvider();
    if (!who.current?.canWrite) throw new Error("This account has read-only repository access.");
    return p;
  }
  function applySnapshot(name: string, snapshot: RemoteSnapshot, previous?: BranchState) {
    const s = current.current,
      b = previous ?? s.branches[name] ?? emptyBranch(name, snapshot.data ?? seedProject());
    const merged = snapshot.data
      ? mergeProjects(b.base, b.working, snapshot.data)
      : { data: b.working, conflicts: [] };
    snapshots.current[name] = snapshot;
    setRemoteHead(snapshot.head);
    setNeedsInitialise(!snapshot.data);
    setPending(
      merged.conflicts.length ? { branch: name, snapshot, conflicts: merged.conflicts } : null,
    );
    change((c) => ({
      ...c,
      currentBranch: name,
      branchOrder: Array.from(new Set([...c.branchOrder, name])),
      branches: {
        ...c.branches,
        [name]: merged.conflicts.length ? b : withRemote(b, snapshot, merged.data),
      },
    }));
  }
  async function connect(config: SyncConfig, token: string) {
    return operation("Connecting to repository", async () => {
      const client = createProvider(config, token),
        identity = await client.identify(),
        names = await client.branches(),
        snapshot = await client.read(config.branch);
      const active = current.current;
      const sameRepository = storageKey(active.settings.sync) === storageKey(client.config);
      if (persistenceBlocked.current && !sameRepository)
        throw new Error(
          "Download a backup of this draft before changing repositories; browser draft storage is currently blocked.",
        );
      persist(active);
      let cached: AppState | null;
      try {
        cached = sameRepository ? structuredClone(active) : restore(storageKey(client.config));
      } catch {
        throw new Error(
          "The saved repository draft is damaged. Export your draft before resetting it.",
        );
      }
      const previous = cached?.branches[config.branch],
        next = cached ?? initial();
      if (!cached) {
        next.branches = {
          [config.branch]: emptyBranch(
            config.branch,
            snapshot.data ??
              (!active.settings.sync
                ? active.branches[active.currentBranch].working
                : seedProject()),
          ),
        };
        next.branchOrder = [config.branch];
        next.currentBranch = config.branch;
      }
      next.settings = {
        ...next.settings,
        sync: client.config,
        repository: client.config.repository,
        tokenPath: client.config.tokenPath,
        gitlabConnected: true,
      };
      provider.current = client;
      snapshots.current = {};
      setIdentity(identity);
      who.current = identity;
      setConnected(true);
      setRemoteBranches(names);
      setReviews([]);
      setReleases([]);
      if (!persistenceBlocked.current) {
        lastSaved.current.set(
          storageKey(client.config),
          localStorage.getItem(storageKey(client.config)),
        );
        setStorageError("");
      }
      change(() => next);
      applySnapshot(config.branch, snapshot, previous);
    });
  }
  function edit(recipe: (d: ProjectData) => ProjectData, input?: ActivityInput) {
    if (locked.current || conflict.current) return;
    change((s) => {
      const b = s.branches[s.currentBranch];
      return activity(
        { ...s, branches: { ...s.branches, [b.name]: { ...b, working: recipe(b.working) } } },
        input,
      );
    });
  }
  async function pull() {
    return operation("Pulling repository changes", async () => {
      const s = current.current;
      applySnapshot(s.currentBranch, await requireProvider().read(s.currentBranch));
    });
  }
  function resolveConflicts(choices: ConflictChoices) {
    const p = conflict.current;
    if (!p?.snapshot.data) return;
    const b = current.current.branches[p.branch],
      merged = mergeProjects(b.base, b.working, p.snapshot.data, choices);
    if (merged.conflicts.length) throw new Error("Choose a value for every conflict.");
    change((s) =>
      activity(
        { ...s, branches: { ...s.branches, [p.branch]: withRemote(b, p.snapshot, merged.data) } },
        { kind: "pull", message: "Pulled changes and resolved conflicts" },
      ),
    );
    setPending(null);
  }
  async function commit(message: string) {
    return operation("Pushing token changes", async () => {
      const p = writable(),
        s = current.current,
        b = s.branches[s.currentBranch];
      if (conflict.current) throw new Error("Resolve pull conflicts before pushing.");
      const snapshot = snapshots.current[b.name];
      if (!snapshot) throw new Error("Pull this branch before pushing.");
      const data = b.working,
        sha = await p.commit(b.name, snapshot, data, message);
      change((c) =>
        activity(
          { ...c, branches: { ...c.branches, [b.name]: { ...b, base: data, working: data } } },
          { kind: "commit", message: `Pushed ${message}`, detail: sha },
        ),
      );
      setRemoteHead(sha);
      setNeedsInitialise(false);
      try {
        applySnapshot(b.name, await p.read(b.name));
      } catch {
        snapshots.current = {};
        throw new Error("The push succeeded, but refreshing failed. Pull before your next push.");
      }
    });
  }
  async function switchBranch(name: string) {
    return operation("Loading branch", async () => {
      if (conflict.current) throw new Error("Resolve conflicts before switching branches.");
      applySnapshot(name, await requireProvider().read(name));
      setReviews([]);
    });
  }
  async function createBranch(name: string) {
    return operation("Creating repository branch", async () => {
      if (conflict.current) throw new Error("Resolve conflicts first.");
      const p = writable(),
        s = current.current,
        b = s.branches[s.currentBranch],
        snapshot = snapshots.current[b.name];
      if (!snapshot) throw new Error("Pull before creating a branch.");
      await p.createBranch(name, snapshot.head);
      const remote = await p.read(name);
      change((c) => ({
        ...c,
        branches: { ...c.branches, [b.name]: { ...b, working: b.base }, [name]: { ...b, name } },
        branchOrder: Array.from(new Set([...c.branchOrder, name])),
      }));
      setRemoteBranches((names) => [...names, name]);
      applySnapshot(name, remote);
      setReviews([]);
    });
  }
  async function refreshReviews() {
    return operation("Loading reviews and releases", async () => {
      const p = requireProvider();
      setReviews(await p.reviews(current.current.currentBranch));
      setReleases(await p.releases());
    });
  }
  async function loadRevision(revision: string) {
    return operation("Loading earlier token version", async () => {
      const snapshot = await requireProvider().readRevision(revision);
      if (!snapshot.data) throw new Error("This revision has no token workspace.");
      return snapshot;
    });
  }
  async function requestReview(title: string, description: string) {
    return operation("Opening review", async () => {
      const p = writable(),
        s = current.current,
        b = s.branches[s.currentBranch];
      if (
        JSON.stringify(b.base) !== JSON.stringify(b.working) ||
        needsInitialise ||
        conflict.current
      )
        throw new Error("Push all changes before requesting review.");
      const review = await p.createReview(b.name, who.current!.defaultBranch, title, description);
      setReviews((rows) => [review, ...rows]);
      return review;
    });
  }
  async function createRelease(tag: string, notes: string) {
    return operation("Creating release", async () => {
      const p = writable(),
        s = current.current,
        b = s.branches[s.currentBranch];
      if (b.name !== who.current!.defaultBranch)
        throw new Error("Releases must be created from the default branch after review.");
      if (
        JSON.stringify(b.base) !== JSON.stringify(b.working) ||
        validateProject(b.working).length ||
        needsInitialise ||
        conflict.current
      )
        throw new Error("Pull, fix validation issues and push changes before releasing.");
      codeExport(b.working);
      const snapshot = await p.read(b.name);
      if (snapshot.head !== snapshots.current[b.name]?.head)
        throw new Error("The branch has changed. Pull and review it before releasing.");
      const release = await p.release(tag, snapshot.head, notes);
      setReleases((rows) => [release, ...rows]);
      return release;
    });
  }
  const branch = state.branches[state.currentBranch];
  const issues = useMemo(() => validateProject(branch.working), [branch.working]);
  const changes = useMemo(
    () => computeChanges(branch.base, branch.working),
    [branch.base, branch.working],
  );
  const value: StoreValue = {
    state,
    branch,
    data: branch.working,
    issues,
    changes,
    busy,
    error,
    storageError,
    identity,
    connected,
    remoteBranches,
    remoteHead,
    pending,
    needsInitialise,
    reviews,
    releases,
    connect,
    pull,
    commit,
    switchBranch,
    createBranch,
    resolveConflicts,
    refreshReviews,
    requestReview,
    createRelease,
    loadRevision,
    disconnect: () => {
      provider.current = null;
      setConnected(false);
      setIdentity(null);
      who.current = null;
      setPending(null);
      change((s) => ({ ...s, settings: { ...s.settings, gitlabConnected: false } }));
    },
    edit,
    discard: () => {
      if (locked.current || conflict.current) return;
      change((s) => {
        const b = s.branches[s.currentBranch];
        return { ...s, branches: { ...s.branches, [b.name]: { ...b, working: b.base } } };
      });
    },
    publish: (_s: PublishedSnapshot, _a: ActivityInput) => {
      throw new Error("Use the Figma plugin to apply this export.");
    },
    log: (a: ActivityInput) => change((s) => activity(s, a)),
    updateSettings: (patch: Partial<Settings>, a?: ActivityInput) =>
      change((s) => activity({ ...s, settings: { ...s.settings, ...patch } }, a)),
    reset: () => {
      if (connected) throw new Error("Disconnect before loading sample data.");
      change(() => initial());
    },
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("StoreProvider is missing.");
  return value;
}
