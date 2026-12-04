import { useEffect, useState } from "react";
import { Button } from "../components/ui";
import type { RemoteCommit } from "../lib/sync/types";
import type { useNativeSession } from "./useNativeSession";

export function NativeHistory({ repo }: { repo: ReturnType<typeof useNativeSession> }) {
  const [commits, setCommits] = useState<RemoteCommit[]>([]);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const connection = repo.session?.connection;
  const revision = repo.session?.remote.head;
  useEffect(() => {
    setCommits([]);
    setPage(0);
    setMore(false);
  }, [connection, revision]);
  async function load(nextPage: number) {
    if (!connection || !revision) return;
    await repo.run("Loading token history", async () => {
      const entries = await connection.provider.history(revision, nextPage);
      setCommits((current) => (nextPage === 1 ? entries : [...current, ...entries]));
      setPage(nextPage);
      setMore(entries.length === 30);
    });
  }
  if (!connection) return <p className="text-sm text-fg-subtle">Connect to read token history.</p>;
  return (
    <section className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-medium">Token history</h2>
        <Button disabled={!!repo.busy} onClick={() => load(1)}>
          {page ? "Refresh history" : "Load history"}
        </Button>
      </div>
      <p className="text-sm text-fg-subtle">
        Commits affecting {repo.session?.config.tokenPath} through revision {revision?.slice(0, 8)}.
      </p>
      {!!page && !commits.length && (
        <p className="text-sm text-fg-muted">
          No token changes were found in this revision’s history.
        </p>
      )}
      <ol className="space-y-3">
        {commits.map((commit) => (
          <li key={commit.id} className="rounded-lg border border-line-strong p-4">
            <a
              href={commit.url}
              target="_blank"
              rel="noreferrer"
              className="break-words text-sm text-accent-fg underline"
            >
              {commit.message.split("\n")[0]}
            </a>
            {commit.message.includes("\n") && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-fg-muted">
                {commit.message.slice(commit.message.indexOf("\n") + 1).trim()}
              </p>
            )}
            <p className="mt-3 text-xs text-fg-subtle">
              {commit.author} · {new Date(commit.date).toLocaleString()} ·{" "}
              <code>{commit.id.slice(0, 8)}</code>
            </p>
          </li>
        ))}
      </ol>
      {more && (
        <Button disabled={!!repo.busy} onClick={() => load(page + 1)}>
          Load earlier commits
        </Button>
      )}
    </section>
  );
}
