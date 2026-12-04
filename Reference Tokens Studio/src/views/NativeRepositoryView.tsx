import { useEffect, useMemo, useState } from "react";
import { Download, GitBranch, RefreshCw, Settings2 } from "lucide-react";
import { Button, Field, Modal, Select, TextArea, TextInput } from "../components/ui";
import { downloadBlob } from "../lib/browser";
import { diffFiles } from "../lib/diff";
import { nativeThemeIssues } from "../lib/nativeDelivery";
import { repositoryKey, type Release, type Review, type SyncConfig } from "../lib/sync/types";
import { createZip } from "../lib/zip";
import { cn } from "../lib/tokens";
import { NativeTokens } from "./NativeTokens";
import { NativePreview, useNativePreview } from "./NativePreview";
import { NativeHistory } from "./NativeHistory";
import { useNativeSession } from "./useNativeSession";

function ConnectionForm({
  config,
  busy,
  error,
  onConnect,
  onClose,
}: {
  config: SyncConfig;
  busy: boolean;
  error: string;
  onConnect: (config: SyncConfig, token: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState(config);
  const [token, setToken] = useState("");
  const update = (patch: Partial<SyncConfig>) => setSettings({ ...settings, ...patch });
  async function connect() {
    if (await onConnect(settings, token)) {
      setToken("");
      onClose();
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Connect GitLab project"
      width={540}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy} onClick={connect}>
            Connect
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <p className="text-sm text-fg-muted">
          Connect to GitLab.com or your self-hosted GitLab instance.
        </p>
        <Field label="GitLab API URL">
          <TextInput value={settings.apiUrl} onChange={(e) => update({ apiUrl: e.target.value })} />
        </Field>
        <Field label="GitLab project">
          <TextInput
            placeholder="group/subgroup/design-tokens"
            value={settings.repository}
            onChange={(e) => update({ repository: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Branch">
            <TextInput
              value={settings.branch}
              onChange={(e) => update({ branch: e.target.value })}
            />
          </Field>
          <Field label="Token folder">
            <TextInput
              value={settings.tokenPath}
              onChange={(e) => update({ tokenPath: e.target.value })}
            />
          </Field>
        </div>
        <Field
          label="Access token"
          hint="Public repositories can be read without a token. Editing a remote branch requires repository write access. Your access token stays in memory for this connection."
        >
          <TextInput
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

type Session = ReturnType<typeof useNativeSession>;
function Changes({ repo }: { repo: Session }) {
  const { session, files, changed, conflicts, otherTab, busy } = repo;
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [reviews, setReviews] = useState<Review[]>([]);
  const [discard, setDiscard] = useState(false);
  const issues = useMemo(() => nativeThemeIssues(files), [files]);
  const diffs = useMemo(
    () =>
      session
        ? diffFiles(
            Object.entries(session.remote.files).map(([path, content]) => ({ path, content })),
            Object.entries(files).map(([path, content]) => ({ path, content })),
          )
        : [],
    [session?.remote.files, files],
  );
  const connection = session?.connection;
  useEffect(() => {
    setReviews([]);
  }, [session?.config.branch, connection]);
  if (!session) return null;
  const writable = !!connection?.identity.canWrite;
  const locked = !!busy || otherTab || !!conflicts.length;
  async function requestReview() {
    if (!connection || !session) return;
    await repo.run("Opening review", async () => {
      const existing = await connection.provider.reviews(session.config.branch);
      if (existing.length) {
        setReviews(existing);
        return;
      }
      const review = await connection.provider.createReview(
        session.config.branch,
        connection.identity.defaultBranch,
        title.trim(),
        body.trim(),
      );
      setReviews([review]);
      repo.setNotice("Review opened on the repository provider.");
    });
  }
  return (
    <section className="space-y-5">
      {otherTab && (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/30 p-3 text-sm text-amber-300"
        >
          Another tab changed this draft. Download a backup, then pull latest to load the saved
          draft.
        </div>
      )}
      {conflicts.map((path) => (
        <div key={path} className="rounded-lg border border-amber-500/30 p-4">
          <p className="break-all text-sm">{path} has both local and remote changes.</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {[
              ["Your draft", files[path]],
              ["Repository", session.remote.files[path]],
            ].map(([label, content]) => (
              <div key={label}>
                <h3 className="mb-1 text-xs text-fg-subtle">{label}</h3>
                <pre className="max-h-60 overflow-auto rounded bg-sunken p-2 text-xs">
                  {content ?? "(deleted)"}
                </pre>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <Button disabled={!!busy || otherTab} onClick={() => repo.resolve(path, "local")}>
              Keep draft file
            </Button>
            <Button disabled={!!busy || otherTab} onClick={() => repo.resolve(path, "remote")}>
              Use repository file
            </Button>
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-medium">
          {changed.length} changed {changed.length === 1 ? "file" : "files"}
        </h2>
        {!!changed.length && (
          <Button variant="danger" disabled={locked} onClick={() => setDiscard(true)}>
            Discard draft
          </Button>
        )}
      </div>
      {diffs.map((diff) => (
        <details
          open
          key={diff.path}
          className="overflow-hidden rounded-lg border border-line-strong"
        >
          <summary className="cursor-pointer break-all bg-sidebar px-3 py-2 text-sm">
            {diff.path} <span className="ml-2 text-green-300">+{diff.additions}</span>{" "}
            <span className="text-red-300">−{diff.deletions}</span>
          </summary>
          <div className="max-h-96 overflow-auto font-mono text-xs">
            {diff.hunks.map((hunk, index) => (
              <div key={index}>
                <div className="px-3 py-1 text-fg-subtle">{hunk.header}</div>
                {hunk.lines.map((line, n) => (
                  <pre
                    key={n}
                    className={cn(
                      "min-w-max px-3 py-0.5",
                      line.type === "add" && "bg-green-500/10 text-green-200",
                      line.type === "del" && "bg-red-500/10 text-red-200",
                    )}
                  >
                    {line.type === "add" ? "+" : line.type === "del" ? "−" : " "} {line.text}
                  </pre>
                ))}
              </div>
            ))}
          </div>
        </details>
      ))}
      {!!issues.length && (
        <details open className="rounded-lg border border-amber-500/30 p-3">
          <summary className="text-sm text-amber-300">
            {issues.length} issues across palette and mode combinations
          </summary>
          <ul className="mt-2 max-h-60 space-y-2 overflow-auto text-xs">
            {issues.map((issue, i) => (
              <li className="break-words" key={i}>
                {issue}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="max-w-2xl space-y-3">
        <Field label="Commit message">
          <TextInput
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe the token changes"
          />
        </Field>
        <Button
          variant="primary"
          disabled={locked || !writable || !changed.length || !message.trim() || !!issues.length}
          onClick={async () => {
            if (await repo.commit(message)) setMessage("");
          }}
        >
          Commit to {session.config.branch}
        </Button>
        {!writable && (
          <p className="text-xs text-fg-subtle">
            Connect with repository write access to create branches, commit changes and open a
            review.
          </p>
        )}
      </div>
      {connection && session.config.branch !== connection.identity.defaultBranch && (
        <div className="max-w-2xl space-y-3 border-t border-line pt-5">
          <h2 className="text-base font-medium">Review changes</h2>
          <p className="text-sm text-fg-subtle">
            Merge into {connection.identity.defaultBranch} through the repository’s review process.
          </p>
          <Field label="Review title">
            <TextInput value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="Review description">
            <TextArea rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={locked || !writable || !!changed.length || !!issues.length || !title.trim()}
              onClick={requestReview}
            >
              Open merge request
            </Button>
            <Button
              disabled={!!busy}
              onClick={() =>
                repo.run("Checking reviews", async () => {
                  setReviews(await connection.provider.reviews(session.config.branch));
                })
              }
            >
              Check existing reviews
            </Button>
          </div>
          {reviews.map((r) => (
            <a
              key={r.url}
              className="block break-words text-sm text-pill-fg underline"
              href={r.url}
              target="_blank"
              rel="noreferrer"
            >
              {r.title} · {r.state}
            </a>
          ))}
        </div>
      )}
      <Modal
        open={discard}
        onClose={() => setDiscard(false)}
        title="Discard this draft?"
        footer={
          <>
            <Button onClick={() => setDiscard(false)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                try {
                  repo.save(session.remote.files);
                  setDiscard(false);
                } catch (e) {
                  repo.setError(e instanceof Error ? e.message : "Could not discard draft.");
                }
              }}
            >
              Discard changes
            </Button>
          </>
        }
      >
        <p className="text-sm">
          This removes the current branch’s uncommitted changes from this browser.
        </p>
      </Modal>
    </section>
  );
}

function Releases({ repo }: { repo: Session }) {
  const [releases, setReleases] = useState<Release[]>([]);
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [restore, setRestore] = useState<{ tag: string; files: Record<string, string> } | null>(
    null,
  );
  const { session, busy, changed, conflicts, otherTab } = repo;
  const connection = session?.connection;
  const issues = useMemo(() => nativeThemeIssues(repo.files), [repo.files]);
  useEffect(() => {
    setReleases([]);
    setRestore(null);
  }, [connection]);
  if (!connection || !session)
    return <p className="text-sm text-fg-subtle">Connect to view repository releases.</p>;
  const clean = !changed.length && !conflicts.length && !otherTab;
  const canRelease =
    clean &&
    !issues.length &&
    connection.identity.canWrite &&
    session.config.branch === connection.identity.defaultBranch;
  async function publish() {
    if (!connection || !session) return;
    await repo.run("Creating repository release", async () => {
      const latest = await connection.provider.read(session.config.branch);
      if (latest.head !== session.remote.head)
        throw new Error("The branch changed. Pull latest and review it before releasing.");
      const release = await connection.provider.release(version.trim(), latest.head, notes.trim());
      setReleases((current) => [release, ...current.filter((r) => r.tag !== release.tag)]);
      setVersion("");
      setNotes("");
      repo.setNotice("Created release " + release.tag + ".");
    });
  }
  return (
    <section className="max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <h2 className="mr-auto text-base font-medium">Repository releases</h2>
        <Button
          disabled={!!busy}
          onClick={() =>
            repo.run("Loading releases", async () =>
              setReleases(await connection.provider.releases()),
            )
          }
        >
          Refresh releases
        </Button>
      </div>
      {releases.map((release) => (
        <article key={release.tag} className="rounded-lg border border-line-strong p-4">
          <a
            className="text-sm text-pill-fg underline"
            href={release.url}
            target="_blank"
            rel="noreferrer"
          >
            {release.name || release.tag}
          </a>
          <p className="my-3 whitespace-pre-wrap text-sm text-fg-muted">{release.description}</p>
          <Button
            disabled={!!busy || !clean}
            onClick={() =>
              repo.run("Loading release tokens", async () => {
                const snapshot = await connection.provider.readRevision(release.tag);
                setRestore({ tag: release.tag, files: snapshot.files });
              })
            }
          >
            Preview restore
          </Button>
        </article>
      ))}
      <div className="space-y-3 border-t border-line pt-5">
        <h2 className="text-base font-medium">Create release</h2>
        <p className="text-sm text-fg-subtle">
          Releases use the latest committed {connection.identity.defaultBranch} revision. Finish the
          review and merge before releasing.
        </p>
        <Field label="Version">
          <TextInput
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            placeholder="v1.0.0"
          />
        </Field>
        <Field label="Release notes">
          <TextArea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <Button
          variant="primary"
          disabled={!!busy || !canRelease || !version.trim()}
          onClick={publish}
        >
          Create release
        </Button>
      </div>
      <Modal
        open={!!restore}
        onClose={() => setRestore(null)}
        title={"Restore " + (restore?.tag ?? "") + "?"}
        description="Stage the selected release’s source files as a draft, then review and commit the change on a feature branch."
        footer={
          <>
            <Button onClick={() => setRestore(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                try {
                  if (restore) repo.save(restore.files);
                  setRestore(null);
                } catch (e) {
                  repo.setError(e instanceof Error ? e.message : "Could not stage restore.");
                }
              }}
            >
              Stage restore draft
            </Button>
          </>
        }
      >
        <ul className="max-h-64 space-y-1 overflow-auto text-xs">
          {restore &&
            diffFiles(
              Object.entries(repo.files).map(([path, content]) => ({ path, content })),
              Object.entries(restore.files).map(([path, content]) => ({ path, content })),
            ).map((file) => (
              <li className="break-all" key={file.path}>
                {file.status} · {file.path} · +{file.additions} −{file.deletions}
              </li>
            ))}
        </ul>
      </Modal>
    </section>
  );
}

export default function NativeRepositoryView() {
  const repo = useNativeSession();
  const theme = useNativePreview(repo.files);
  const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState("tokens");
  const [branch, setBranch] = useState("");
  const [branches, setBranches] = useState<string[]>([]);
  const [newBranch, setNewBranch] = useState(false);
  const connection = repo.session?.connection;
  const config = repo.session?.config ?? repo.config;
  useEffect(() => {
    setBranches([]);
  }, [connection]);
  function backup() {
    downloadBlob(
      createZip(Object.entries(repo.files).map(([path, content]) => ({ path, content }))),
      "token-repository-draft.zip",
    );
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="shrink-0 space-y-3 border-b border-line px-4 py-4 md:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto min-w-0">
            <h1 className="break-all text-lg font-semibold">
              {config.repository || "Connect your GitLab project"}
            </h1>
            <p className="mt-1 text-xs text-fg-subtle">
              {config.tokenPath} · {config.branch}
              {repo.session && " · " + repo.session.remote.head.slice(0, 8)}
            </p>
          </div>
          <Button onClick={() => setSettings(true)} disabled={!!repo.busy}>
            <Settings2 size={14} />
            {!config.repository
              ? "Connect GitLab"
              : connection?.identity.canWrite
                ? "Connection"
                : "Connect for editing"}
          </Button>
          {connection && (
            <Button disabled={!!repo.busy} onClick={repo.disconnect}>
              Disconnect
            </Button>
          )}
          <Button disabled={!repo.session} onClick={backup}>
            <Download size={14} />
            Backup draft
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!connection || !!repo.busy} onClick={() => repo.pull()}>
            <RefreshCw size={14} />
            Pull latest
          </Button>
          <Button
            disabled={!connection || !!repo.busy}
            onClick={() =>
              repo.run("Loading branches", async () => {
                if (connection) setBranches(await connection.provider.branches());
              })
            }
          >
            <GitBranch size={14} />
            Browse branches
          </Button>
          {!!branches.length && (
            <Select
              aria-label="Switch repository branch"
              disabled={!!repo.busy}
              value={config.branch}
              onChange={(e) => repo.pull(e.target.value)}
            >
              {[...new Set([config.branch, ...branches])].map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
          )}
          <Button
            disabled={
              !connection?.identity.canWrite ||
              !!repo.busy ||
              repo.otherTab ||
              !!repo.conflicts.length
            }
            onClick={() => setNewBranch(true)}
          >
            New branch
          </Button>
          <span className="ml-auto text-xs text-fg-subtle">
            {connection
              ? connection.identity.name
              : repo.session
                ? "Cached snapshot"
                : "Disconnected"}
            {repo.session && " · " + Object.keys(repo.files).length + " files"}
            {repo.changed.length ? " · " + repo.changed.length + " changed" : ""}
          </span>
        </div>
        {repo.error && (
          <p role="alert" className="break-words text-sm text-red-300">
            {repo.error}
          </p>
        )}
        {repo.notice && (
          <p role="status" className="text-sm text-fg-muted">
            {repo.notice}
          </p>
        )}
        {repo.busy && (
          <p role="status" className="text-sm text-pill-fg">
            {repo.busy}…
          </p>
        )}
        {(!!repo.conflicts.length || repo.otherTab) && tab !== "review" && (
          <Button onClick={() => setTab("review")}>Review draft conflicts</Button>
        )}
      </div>
      <nav
        aria-label="Repository sections"
        className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-4 pt-2 md:px-6"
      >
        {[
          ["tokens", "Tokens"],
          ["preview", "Theme preview"],
          ["review", "Changes & review"],
          ["history", "History"],
          ["releases", "Releases"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
            className={cn(
              "shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm",
              tab === id
                ? "border-pill-fg text-fg"
                : "border-transparent text-fg-subtle hover:text-fg",
            )}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6" aria-busy={!!repo.busy}>
        {!repo.session ? (
          <p className="text-sm text-fg-subtle">
            {repo.busy
              ? "Reading token files from the repository."
              : "Connect a GitLab project to open its token files. You can use GitLab.com or a self-hosted instance."}
          </p>
        ) : (
          <div inert={!!repo.busy}>
            {tab === "tokens" && (
              <NativeTokens
                files={repo.files}
                folder={config.tokenPath}
                onSave={repo.save}
                readOnly={repo.otherTab || !!repo.conflicts.length}
                resolved={theme.resolved}
              />
            )}
            {tab === "preview" && (
              <NativePreview
                files={repo.files}
                theme={theme}
                folder={config.tokenPath}
                repoId={repositoryKey(config)}
                revision={repo.session.remote.head + (repo.changed.length ? " (draft)" : "")}
              />
            )}
            {tab === "review" && <Changes repo={repo} />}
            {tab === "history" && <NativeHistory repo={repo} />}
            {tab === "releases" && <Releases repo={repo} />}
          </div>
        )}
      </div>
      {settings && (
        <ConnectionForm
          config={config}
          busy={!!repo.busy}
          error={repo.error}
          onConnect={repo.connect}
          onClose={() => setSettings(false)}
        />
      )}
      <Modal
        open={newBranch}
        onClose={() => setNewBranch(false)}
        title="New branch"
        description="The new branch starts at the loaded revision and carries your draft changes."
        footer={
          <>
            <Button onClick={() => setNewBranch(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!!repo.busy || !branch.trim()}
              onClick={async () => {
                if (await repo.createBranch(branch)) {
                  setBranch("");
                  setNewBranch(false);
                }
              }}
            >
              Create branch
            </Button>
          </>
        }
      >
        <Field label="Branch name">
          <TextInput
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="tokens/update-colours"
          />
        </Field>
        {repo.error && (
          <p role="alert" className="mt-3 text-sm text-red-300">
            {repo.error}
          </p>
        )}
      </Modal>
    </div>
  );
}
