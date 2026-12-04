import { useState, type FormEvent } from "react";
import { GitMerge, KeyRound, Download, ShieldCheck } from "lucide-react";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { Button, Field, TextInput } from "../components/ui";
import type { SyncConfig } from "../lib/sync/types";
import { savedGitLabConfig, TEAM_REPOSITORY } from "../lib/sync/teamRepository";
import { encodeWorkspace } from "../lib/sync/document";
import { downloadText } from "../lib/browser";

export function IntegrationsView() {
  const {
    state,
    data,
    connect,
    disconnect,
    connected,
    identity,
    busy,
    needsInitialise,
    remoteHead,
  } = useStore();
  const { toast, navigate } = useUI();
  const [config, setConfig] = useState<SyncConfig>(
    savedGitLabConfig(state.settings.sync, { ...TEAM_REPOSITORY, tokenPath: "tokens" }),
  );
  const [token, setToken] = useState("");
  const [problem, setProblem] = useState("");
  const update = (patch: Partial<SyncConfig>) => setConfig((c) => ({ ...c, ...patch }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setProblem("");
    try {
      await connect(config, token);
      setToken("");
      toast("Repository loaded");
      navigate({ view: "tokens", tokenId: null });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Connection failed.");
    }
  }
  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6 md:p-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <p className="mb-2 text-sm text-pill-fg">Repository workspace</p>
          <h1 className="text-2xl font-semibold">Connect your source of truth</h1>
          <p className="mt-2 text-base text-fg-muted">
            Your tokens live in GitLab. Edit here, review changes with your team and publish from an
            approved version.
          </p>
        </header>
        {connected && identity ? (
          <section className="space-y-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck size={20} />
              <h2 className="font-medium">Connected to {state.settings.repository}</h2>
            </div>
            <p className="text-sm text-fg-muted">
              {identity.name} · {identity.canWrite ? "Repository write access" : "Read-only access"}{" "}
              · {state.currentBranch}
            </p>
            <p className="text-sm">
              {needsInitialise
                ? "No workspace document exists here yet. Review the sample tokens, then initialise this folder from Branches."
                : `Loaded revision ${remoteHead.slice(0, 8)}. Your access token is held in memory until you disconnect or close this page.`}
            </p>
            <div className="flex gap-2">
              <Button onClick={() => navigate({ view: "branches" })}>
                Review repository changes
              </Button>
              <Button onClick={disconnect} disabled={!!busy}>
                Disconnect
              </Button>
            </div>
          </section>
        ) : (
          <form onSubmit={submit} className="space-y-5 rounded-xl border border-line-strong p-5">
            <div className="flex items-center gap-2 font-medium">
              <GitMerge size={17} /> GitLab
            </div>
            <Field label="GitLab project">
              <TextInput
                required
                placeholder="group/subgroup/design-tokens"
                value={config.repository}
                onChange={(e) => update({ repository: e.target.value })}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Branch">
                <TextInput
                  required
                  value={config.branch}
                  onChange={(e) => update({ branch: e.target.value })}
                />
              </Field>
              <Field label="Token folder">
                <TextInput
                  required
                  value={config.tokenPath}
                  onChange={(e) => update({ tokenPath: e.target.value })}
                />
              </Field>
            </div>
            <Field label="GitLab API URL">
              <TextInput
                required
                type="url"
                value={config.apiUrl}
                onChange={(e) => update({ apiUrl: e.target.value })}
              />
            </Field>
            <p className="text-sm text-fg-muted">
              For self-hosted GitLab use https://your-host/api/v4. The host must allow browser
              requests from this app.
            </p>
            <Field label="Personal access token">
              <TextInput
                required
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Used only for this session"
              />
            </Field>
            <p className="text-sm text-fg-muted">
              <KeyRound className="mr-1 inline" size={15} />
              Use a token with API access to the selected project. Repository roles and protected
              branches still apply. Credentials are sent only to the API URL above and are never
              saved in browser storage or token files.
            </p>
            {problem && (
              <p role="alert" className="text-sm text-red-300">
                {problem}
              </p>
            )}
            <Button type="submit" variant="primary" disabled={!!busy}>
              {busy || "Connect and load repository"}
            </Button>
            <p className="text-sm text-fg-subtle">
              Connecting reads the repository. It does not write files. Existing drafts are retained
              separately for each repository and token folder.
            </p>
          </form>
        )}
        <section className="rounded-xl border border-line p-5">
          <h2 className="font-medium">Draft recovery</h2>
          <p className="mb-4 mt-2 text-sm text-fg-muted">
            Unpushed edits are cached in this browser. Download a workspace backup before moving
            browsers or clearing site data.
          </p>
          <Button onClick={() => downloadText(encodeWorkspace(data), "tokens-workspace.json")}>
            <Download size={16} />
            Download workspace backup
          </Button>
        </section>
        <section className="rounded-xl border border-line p-5">
          <h2 className="font-medium">Figma delivery</h2>
          <p className="mt-2 text-sm text-fg-muted">
            Figma exports are available under Exports. Applying variables requires the internal
            Figma plugin; downloading a file does not publish a library.
          </p>
          <Button
            className="mt-4"
            onClick={() => navigate({ view: "exports", exportTarget: "figma" })}
          >
            Open Figma exports
          </Button>
        </section>
      </div>
    </div>
  );
}
