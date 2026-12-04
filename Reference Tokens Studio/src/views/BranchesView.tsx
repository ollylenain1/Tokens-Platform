import type { RemoteSnapshot } from "../lib/sync/types";
import { computeChanges } from "../lib/changes";
import { useEffect, useState } from "react";
import { GitBranch, Download, Upload, ExternalLink } from "lucide-react";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { Button, Field, TextInput, TextArea, Modal } from "../components/ui";
import { syncFiles, configuredSyncFiles } from "../lib/sync/document";
import { diffFiles } from "../lib/diff";
import type { ConflictChoices } from "../lib/sync/merge";

export function BranchesView() {
  const s = useStore();
  const { toast, nav, navigate } = useUI();
  const [message, setMessage] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [choices, setChoices] = useState<ConflictChoices>({});
  const [reviewTitle, setReviewTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [tag, setTag] = useState("v1.0.0");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [restore, setRestore] = useState<RemoteSnapshot | null>(null);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [tab, setTab] = useState<"changes" | "history" | "reviews" | "releases">("changes");
  async function run(task: () => Promise<unknown>, success?: string) {
    try {
      await task();
      if (success) toast(success);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Operation failed", "error");
    }
  }
  useEffect(() => {
    if (nav.intent === "pull") {
      navigate({ intent: null });
      void run(() => s.pull(), "Repository changes loaded");
    } else if (nav.intent === "commit") {
      navigate({ intent: null });
      setTab("changes");
    }
  }, [nav.intent]);
  useEffect(() => setChoices({}), [s.pending]);
  const files = (data: typeof s.data) =>
    Object.entries(
      s.state.settings.sync
        ? configuredSyncFiles(data, s.state.settings.sync)
        : syncFiles(data, s.state.settings.tokenPath),
    ).map(([path, content]) => ({
      path,
      content,
    }));
  const diffs = diffFiles(s.needsInitialise ? [] : files(s.branch.base), files(s.data));
  const dirty = diffs.length > 0;
  const canWrite = s.connected && !!s.identity?.canWrite && !s.busy;
  return (
    <div className="min-w-0 flex-1 overflow-auto p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold">
              <GitBranch size={20} />
              {s.branch.name}
            </h1>
            <p className="mt-1 text-sm text-fg-muted">
              {s.state.settings.repository} ·{" "}
              {s.connected ? `Loaded ${s.remoteHead.slice(0, 8)}` : "Offline draft"}
            </p>
          </div>
          <Button
            disabled={!s.connected || !!s.busy}
            onClick={() => void run(() => s.pull(), "Repository changes loaded")}
          >
            <Download size={15} />
            Pull latest
          </Button>
        </header>
        {!s.connected && (
          <div className="rounded-lg border border-line-strong p-4 text-sm">
            Connect GitLab to load branches, push changes and request review.{" "}
            <Button className="ml-2" onClick={() => navigate({ view: "integrations" })}>
              Connect repository
            </Button>
          </div>
        )}
        {s.needsInitialise && (
          <p className="rounded-lg border border-warning-line bg-warning-subtle p-4 text-sm">
            This storage location has no token workspace. The first push will create the files shown
            below. Import your tokens or customise the sample before initialising.
          </p>
        )}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Repository views">
          {(["changes", "history", "reviews", "releases"] as const).map((t) => (
            <Button
              role="tab"
              aria-selected={tab === t}
              key={t}
              variant={tab === t ? "primary" : "secondary"}
              onClick={() => {
                setTab(t);
                if ((t === "reviews" || t === "releases") && s.connected)
                  void run(s.refreshReviews);
              }}
            >
              {t[0].toUpperCase() + t.slice(1)}
            </Button>
          ))}
        </div>
        {s.pending && (
          <section className="space-y-4 rounded-xl border border-warning-line p-5">
            <h2 className="text-lg font-medium">
              Resolve {s.pending.conflicts.length} conflicting changes
            </h2>
            <p className="text-sm text-fg-muted">
              Independent changes have been merged. Choose which value to keep for each conflict
              before editing or pushing.
            </p>
            {s.pending.conflicts.map((c) => (
              <fieldset key={c.path} className="rounded-lg border border-line p-4">
                <legend className="break-all px-1 font-mono text-sm">
                  {decodeURIComponent(c.path)}
                </legend>
                <p className="mb-3 break-all text-xs text-fg-subtle">
                  Base: {JSON.stringify(c.base) ?? "Deleted"}
                </p>
                <div className="grid gap-3 md:grid-cols-2">
                  {(["local", "remote"] as const).map((side) => (
                    <label
                      key={side}
                      className="flex cursor-pointer gap-2 rounded-md bg-hover p-3"
                    >
                      <input
                        type="radio"
                        name={c.path}
                        checked={choices[c.path] === side}
                        onChange={() => setChoices((v) => ({ ...v, [c.path]: side }))}
                      />
                      <span className="min-w-0 text-sm">
                        <strong>{side === "local" ? "Your draft" : "Repository"}</strong>
                        <pre className="mt-2 whitespace-pre-wrap break-all text-xs">
                          {JSON.stringify(c[side], null, 2) ?? "Deleted"}
                        </pre>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <Button
              variant="primary"
              disabled={s.pending.conflicts.some((c) => !choices[c.path])}
              onClick={() => {
                try {
                  s.resolveConflicts(choices);
                  toast("Conflicts resolved");
                } catch (e) {
                  toast(String(e), "error");
                }
              }}
            >
              Apply resolutions
            </Button>
          </section>
        )}
        {tab === "changes" && (
          <>
            <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
              <section className="min-w-0 space-y-3">
                <h2 className="font-medium">
                  {s.changes.length} token changes · {diffs.length} files
                </h2>
                {!dirty && (
                  <p className="rounded-xl border border-line p-8 text-fg-muted">
                    No local changes. Pull to check for updates from your team.
                  </p>
                )}
                {s.changes.map((c) => (
                  <div key={c.key} className="rounded-lg border border-line p-3 text-sm">
                    <span className="mr-2 text-accent-fg">{c.kind}</span>
                    <strong>{c.title}</strong>
                    <p className="mt-1 text-fg-subtle">
                      {c.subject} · {c.impact}
                    </p>
                    <p className="mt-2 break-all font-mono text-xs">
                      <span className="text-danger">{c.before}</span>
                      {c.before && c.after ? " → " : ""}
                      <span className="text-success">{c.after}</span>
                    </p>
                  </div>
                ))}
                {diffs.map((file) => (
                  <details
                    key={file.path}
                    className="overflow-hidden rounded-lg border border-line"
                  >
                    <summary className="cursor-pointer break-all p-3 font-mono text-sm">
                      {file.path} <span className="text-success">+{file.additions}</span>{" "}
                      <span className="text-danger">−{file.deletions}</span>
                    </summary>
                    <pre className="max-h-96 overflow-auto border-t border-line p-3 text-xs">
                      {file.hunks.map((h, i) => (
                        <div key={i}>
                          {h.lines.map((l, j) => (
                            <div
                              key={j}
                              className={
                                l.type === "add"
                                  ? "text-success"
                                  : l.type === "del"
                                    ? "text-danger"
                                    : "text-fg-subtle"
                              }
                            >
                              {l.type === "add" ? "+" : l.type === "del" ? "-" : " "}
                              {l.text}
                            </div>
                          ))}
                        </div>
                      ))}
                    </pre>
                  </details>
                ))}
              </section>
              <aside className="space-y-5">
                <section className="space-y-3 rounded-xl border border-line p-4">
                  <h2 className="font-medium">Commit to repository</h2>
                  <Field label="Commit message">
                    <TextArea
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Describe why these tokens changed"
                    />
                  </Field>
                  {s.issues.length > 0 && (
                    <p className="text-sm text-warning">
                      {s.issues.length} validation issues. You can save work in progress; fix these
                      before releasing.
                    </p>
                  )}
                  <Button
                    variant="primary"
                    disabled={!canWrite || !dirty || !message.trim() || !!s.pending}
                    onClick={() =>
                      void run(async () => {
                        await s.commit(message);
                        setMessage("");
                      }, "Changes pushed")
                    }
                  >
                    <Upload size={15} />
                    {s.needsInitialise ? "Initialise token workspace" : "Commit and push"}
                  </Button>
                  <p className="text-xs text-fg-subtle">
                    Branch protection and provider permissions apply.
                  </p>
                </section>
                <section className="space-y-3 rounded-xl border border-line p-4">
                  <h2 className="font-medium">Work on a branch</h2>
                  <Field label="New branch name">
                    <TextInput
                      value={newBranch}
                      onChange={(e) => setNewBranch(e.target.value)}
                      placeholder="feature/new-colours"
                    />
                  </Field>
                  <Button
                    disabled={!canWrite || !newBranch.trim() || !!s.pending}
                    onClick={() =>
                      void run(async () => {
                        await s.createBranch(newBranch.trim());
                        setNewBranch("");
                      }, "Repository branch created")
                    }
                  >
                    Create branch
                  </Button>
                  <p className="text-xs text-fg-subtle">
                    Uncommitted edits move to the new branch.
                  </p>
                </section>
                {!s.pending && dirty && !s.needsInitialise && (
                  <section className="space-y-2 rounded-xl border border-line p-4">
                    {confirmDiscard ? (
                      <>
                        <p className="text-sm">
                          Discard this branch’s local edits and return to its last pulled version?
                        </p>
                        <Button
                          variant="danger"
                          onClick={() => {
                            s.discard();
                            setConfirmDiscard(false);
                          }}
                        >
                          Discard edits
                        </Button>
                        <Button onClick={() => setConfirmDiscard(false)}>Cancel</Button>
                      </>
                    ) : (
                      <Button onClick={() => setConfirmDiscard(true)}>Discard local edits…</Button>
                    )}
                  </section>
                )}
              </aside>
            </div>
          </>
        )}
        {tab === "history" && (
          <section className="space-y-3">
            <h2 className="font-medium">Repository commit history</h2>
            {!s.branch.commits.length && (
              <p className="text-fg-muted">No workspace commits loaded.</p>
            )}
            {s.branch.commits.map((c) => (
              <article key={c.id} className="rounded-xl border border-line p-4">
                <h3>{c.message}</h3>
                <p className="mt-2 text-sm text-fg-muted">
                  {c.author} · {new Date(c.date).toLocaleString()} · <code>{c.id.slice(0, 8)}</code>
                </p>
              </article>
            ))}
          </section>
        )}
        {tab === "reviews" && (
          <section className="max-w-2xl space-y-4">
            <h2 className="text-lg font-medium">Review with your team</h2>
            <p className="text-sm text-fg-muted">
              Open a merge request into {s.identity?.defaultBranch ?? "the default branch"}.
              Approvals, discussions and merging happen on your provider.
            </p>
            {s.reviews.map((r) => (
              <a
                key={r.url}
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-xl border border-line p-4"
              >
                {r.title}
                <ExternalLink size={15} />
              </a>
            ))}
            <Field label="Review title">
              <TextInput value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} />
            </Field>
            <Field label="Description">
              <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Button
              disabled={
                !canWrite ||
                !reviewTitle.trim() ||
                dirty ||
                s.branch.name === s.identity?.defaultBranch ||
                !!s.pending
              }
              onClick={() => void run(() => s.requestReview(reviewTitle, notes), "Review opened")}
            >
              Open review request
            </Button>
          </section>
        )}
        {tab === "releases" && (
          <section className="max-w-2xl space-y-4">
            <h2 className="text-lg font-medium">Versioned releases</h2>
            <p className="text-sm text-fg-muted">
              Create a version from the clean default branch after review. The release pins the
              token files to a commit in your repository.
            </p>
            {s.releases.map((r) => (
              <article key={r.tag} className="rounded-xl border border-line p-4">
                <a href={r.url} target="_blank" rel="noreferrer" className="font-medium underline">
                  {r.name || r.tag}
                </a>
                <p className="my-2 whitespace-pre-wrap text-sm text-fg-muted">{r.description}</p>
                <Button
                  disabled={!!s.busy || !!s.pending}
                  onClick={() =>
                    void run(async () => {
                      setRestore(await s.loadRevision(r.tag));
                      setRestoreConfirmed(false);
                    })
                  }
                >
                  Preview restore
                </Button>
              </article>
            ))}
            <Field label="Version">
              <TextInput value={tag} onChange={(e) => setTag(e.target.value)} />
            </Field>
            <Field label="Release notes">
              <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Button
              disabled={
                !canWrite ||
                dirty ||
                !!s.issues.length ||
                s.branch.name !== s.identity?.defaultBranch ||
                !!s.pending
              }
              onClick={() => void run(() => s.createRelease(tag, notes), "Release created")}
            >
              Create release
            </Button>
          </section>
        )}
      </div>
      {restore?.data && (
        <Modal
          open
          title="Restore an earlier version"
          width={600}
          onClose={() => setRestore(null)}
          footer={
            <>
              <Button onClick={() => setRestore(null)}>Cancel</Button>
              <Button
                variant="primary"
                disabled={dirty && !restoreConfirmed}
                onClick={() => {
                  s.edit(() => restore.data!, {
                    kind: "edit",
                    message: "Restored earlier token version",
                    detail: restore.head,
                  });
                  setRestore(null);
                  setTab("changes");
                  toast("Version staged in your draft. Review and push to save it.");
                }}
              >
                Stage restored version
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm">
              This stages {computeChanges(s.data, restore.data).length} token changes from commit{" "}
              <code>{restore.head.slice(0, 8)}</code>. Your branch history stays intact. Review and
              push the restoration as a new commit.
            </p>
            {dirty && (
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={restoreConfirmed}
                  onChange={(e) => setRestoreConfirmed(e.target.checked)}
                />
                Replace the uncommitted changes in this branch’s draft.
              </label>
            )}
            <ul className="max-h-64 overflow-auto text-sm">
              {computeChanges(s.data, restore.data).map((c) => (
                <li key={c.key} className="border-b border-line py-2">
                  {c.kind}: {c.title}
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </div>
  );
}
