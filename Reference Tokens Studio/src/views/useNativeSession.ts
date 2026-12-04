import { useEffect, useMemo, useRef, useState } from "react";
import { createNativeProvider, type NativeSnapshot } from "../lib/sync/nativeProvider";
import { validateConfig, type RemoteIdentity, type SyncConfig } from "../lib/sync/types";
import { savedGitLabConfig, TEAM_REPOSITORY } from "../lib/sync/teamRepository";
import { readSnapshot, snapshotKey } from "./nativeSnapshot";
import {
  applyEdits,
  configStorage,
  draftKey,
  fileEdits,
  readEdits,
  saveEdits,
  type FileEdits,
} from "./nativeDraft";

type Connection = { provider: ReturnType<typeof createNativeProvider>; identity: RemoteIdentity };
type Session = {
  config: SyncConfig;
  remote: NativeSnapshot;
  edits: FileEdits;
  raw: string | null;
  connection: Connection | null;
};
function initialConfig(): SyncConfig {
  try {
    const raw = localStorage.getItem(configStorage);
    return raw ? savedGitLabConfig(JSON.parse(raw)) : TEAM_REPOSITORY;
  } catch {
    return TEAM_REPOSITORY;
  }
}
export function useNativeSession() {
  const [config, setConfig] = useState(initialConfig);
  const [session, setSession] = useState<Session | null>(() => {
    const remote = readSnapshot(config);
    if (!remote) return null;
    try {
      const raw = localStorage.getItem(draftKey(config));
      return { config, remote, raw, edits: readEdits(raw, config), connection: null };
    } catch {
      return null;
    }
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [otherTab, setOtherTab] = useState(false);
  const lock = useRef(false);
  const started = useRef(false);
  const draft = useMemo(
    () =>
      session ? applyEdits(session.remote.files, session.edits) : { files: {}, conflicts: [] },
    [session],
  );
  const changed = useMemo(
    () => (session ? Object.keys(fileEdits(session.remote.files, draft.files)) : []),
    [session, draft.files],
  );

  async function run(label: string, action: () => Promise<void>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Repository operation failed.");
      return false;
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  function remember(next: SyncConfig) {
    setConfig(next);
    try {
      localStorage.setItem(configStorage, JSON.stringify(next));
    } catch {
      setNotice("Browser storage could not remember these connection settings.");
    }
  }
  function load(next: SyncConfig, remote: NativeSnapshot, connection: Connection) {
    const raw = localStorage.getItem(draftKey(next));
    const edits = readEdits(raw, next);
    setSession({ config: next, remote, connection, raw, edits });
    setOtherTab(false);
    remember(next);
    try {
      localStorage.setItem(snapshotKey(next), JSON.stringify(remote));
    } catch {
      setNotice("The repository loaded, but browser storage could not cache its snapshot.");
    }
  }
  async function connect(settings: SyncConfig, credential: string) {
    return run("Connecting to repository", async () => {
      const next = validateConfig(settings);
      const provider = createNativeProvider(next, credential);
      const cached =
        session && draftKey(session.config) === draftKey(next)
          ? session.remote
          : readSnapshot(next);
      const [identity, remote] = await Promise.all([
        provider.identify(),
        provider.read(next.branch, cached),
      ]);
      load(next, remote, { provider, identity });
    });
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (config.repository) void connect(config, "");
  }, []);
  useEffect(() => {
    if (!session) return;
    const key = draftKey(session.config);
    function onStorage(e: StorageEvent) {
      if (e.key === key || e.key === null) setOtherTab(true);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [session?.config]);
  function updateEdits(edits: FileEdits) {
    if (!session) throw new Error("Open a repository first.");
    const raw = saveEdits(draftKey(session.config), session.raw, edits);
    setSession({ ...session, edits, raw });
    setOtherTab(false);
    setError("");
  }
  function save(files: Record<string, string>) {
    if (!session || lock.current || draft.conflicts.length || otherTab)
      throw new Error("Pull latest and resolve draft conflicts before editing.");
    updateEdits(fileEdits(session.remote.files, files));
  }
  function resolve(path: string, side: "local" | "remote") {
    if (!session) return;
    const edits = { ...session.edits };
    if (side === "remote") delete edits[path];
    else edits[path] = { from: session.remote.files[path] ?? null, to: edits[path].to };
    try {
      updateEdits(edits);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save conflict decision.");
    }
  }
  async function pull(branch?: string) {
    const connection = session?.connection;
    if (!session || !connection) return;
    return run("Loading branch", async () => {
      const next = { ...session.config, branch: branch ?? session.config.branch };
      const cached = next.branch === session.config.branch ? session.remote : readSnapshot(next);
      load(next, await connection.provider.read(next.branch, cached), connection);
      setNotice("Loaded the latest revision and recovered this branch’s draft.");
    });
  }
  async function createBranch(name: string) {
    const connection = session?.connection;
    if (!session || !connection) return false;
    return run("Creating branch", async () => {
      if (draft.conflicts.length || otherTab)
        throw new Error("Resolve the current draft before creating a branch from it.");
      const next = { ...session.config, branch: name.trim() };
      validateConfig(next);
      const key = draftKey(next);
      if (localStorage.getItem(key))
        throw new Error("A saved draft already uses this branch name. Choose another name.");
      await connection.provider.createBranch(next.branch, session.remote.head);
      const nextEdits = fileEdits(session.remote.files, draft.files);
      // A new branch points to this exact immutable revision. Retain the source draft until its owner discards it.
      const raw = saveEdits(key, null, nextEdits);
      setSession({ ...session, config: next, edits: nextEdits, raw });
      setOtherTab(false);
      remember(next);
      setNotice(
        Object.keys(nextEdits).length
          ? "Created the branch and copied your draft to it."
          : "Created the branch.",
      );
    });
  }
  async function commit(message: string) {
    const connection = session?.connection;
    if (!session || !connection || !changed.length || otherTab || draft.conflicts.length)
      return false;
    return run("Committing token changes", async () => {
      if (localStorage.getItem(draftKey(session.config)) !== session.raw)
        throw new Error("The draft changed in another tab. Pull latest before committing.");
      const sha = await connection.provider.commit(
        session.config.branch,
        session.remote,
        draft.files,
        message.trim(),
      );
      try {
        const fresh = await connection.provider.read(session.config.branch);
        // Preserve a concurrent browser edit after a successful commit. If the commit is already an ancestor
        // of a newer head, our submitted draft is complete and that remote revision takes precedence.
        const key = draftKey(session.config);
        if (localStorage.getItem(key) === session.raw) saveEdits(key, session.raw, {});
        load(session.config, fresh, connection);
        setNotice("Committed " + sha.slice(0, 8) + " to " + session.config.branch + ".");
      } catch (e) {
        throw new Error(
          "Committed " +
            sha.slice(0, 8) +
            ". Pull latest to refresh this browser. " +
            (e instanceof Error ? e.message : ""),
        );
      }
    });
  }
  function disconnect() {
    if (session) setSession({ ...session, connection: null });
    setNotice("Disconnected. Reconnect to read or publish repository changes.");
    setError("");
  }
  return {
    config,
    session,
    busy,
    error,
    notice,
    setNotice,
    setError,
    otherTab,
    files: draft.files,
    conflicts: draft.conflicts,
    changed,
    run,
    connect,
    pull,
    createBranch,
    commit,
    disconnect,
    save,
    resolve,
  };
}
