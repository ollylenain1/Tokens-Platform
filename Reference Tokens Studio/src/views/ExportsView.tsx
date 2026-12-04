import { useMemo, useState } from "react";
import { Download, Copy, FileCode, TriangleAlert } from "lucide-react";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { Button } from "../components/ui";
import { dtcgExport, figmaExport, type ExportFile } from "../lib/exporters";
import { codeExport } from "../lib/codeExport";
import { expandedThemes } from "../lib/themes";
import { validateProject } from "../lib/resolve";
import { repositoryKey } from "../lib/sync/types";
import { createZip } from "../lib/zip";
import { copyText, downloadBlob, downloadText } from "../lib/browser";

export function ExportsView() {
  const { data, state, remoteHead, changes, log } = useStore();
  const { toast } = useUI();
  const [target, setTarget] = useState<"figma" | "dtcg" | "code">("figma"),
    [selected, setSelected] = useState("");
  const issues = useMemo(() => validateProject(data), [data]);
  const expanded = useMemo(() => {
    try {
      return expandedThemes(data);
    } catch {
      return data;
    }
  }, [data]);
  const expandedIssues = useMemo(
    () => [...issues, ...validateProject(expanded)],
    [issues, expanded],
  );
  const figma = useMemo(
    () => figmaExport(expanded, expandedIssues, "modes"),
    [expanded, expandedIssues],
  );
  const source = state.settings.sync ? repositoryKey(state.settings.sync) : "local-workspace";
  const payload = useMemo(
    () =>
      JSON.stringify(
        {
          format: "tokens-platform-figma",
          schemaVersion: 1,
          source,
          revision: changes.length ? "uncommitted" : remoteHead || "local",
          collections: figma.collections,
          modeLabels: Object.fromEntries(expanded.brands.map((b) => [b.id, b.name])),
          excluded: figma.excluded,
        },
        null,
        2,
      ),
    [figma, source, changes.length, remoteHead, expanded.brands],
  );
  const output = useMemo(() => {
    try {
      if (issues.length)
        return {
          files: [] as ExportFile[],
          error: `Fix ${issues.length} validation issues before exporting a complete library.`,
        };
      return {
        files:
          target === "code"
            ? codeExport(data)
            : target === "dtcg"
              ? dtcgExport(expanded, issues).files
              : [{ path: "figma-import.json", content: payload }],
        error: "",
      };
    } catch (e) {
      return {
        files: [] as ExportFile[],
        error: e instanceof Error ? e.message : "Export failed.",
      };
    }
  }, [target, data, expanded, issues, payload]);
  const file = output.files.find((f) => f.path === selected) ?? output.files[0];
  function downloadAll() {
    downloadBlob(createZip(output.files), "design-tokens.zip");
    log({ kind: "export", message: `Downloaded ${target} exports`, detail: state.currentBranch });
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line p-4">
        <h1 className="text-lg font-medium">Exports</h1>
        <div className="flex flex-wrap gap-2">
          {(["figma", "dtcg", "code"] as const).map((t) => (
            <Button
              key={t}
              aria-pressed={target === t}
              variant={target === t ? "primary" : "secondary"}
              onClick={() => {
                setTarget(t);
                setSelected("");
              }}
            >
              {t === "figma" ? "Figma variables" : t === "dtcg" ? "DTCG JSON" : "CSS & TypeScript"}
            </Button>
          ))}
        </div>
        <Button className="ml-auto" disabled={!output.files.length} onClick={downloadAll}>
          <Download size={16} />
          Download all
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row">
        <aside className="w-full shrink-0 space-y-5 border-b border-line p-5 lg:w-80 lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <div>
            <h2 className="font-medium">{expanded.brands.length} theme combinations</h2>
            <p className="mt-2 text-sm text-fg-muted">
              Every export resolves the same brand and appearance mappings.{" "}
              {changes.length
                ? "This preview includes uncommitted edits."
                : "Generated from the current draft."}
            </p>
          </div>
          {target === "figma" && (
            <section className="space-y-3 text-sm">
              <h2 className="font-medium">Apply in Figma</h2>
              <ol className="list-inside list-decimal space-y-2 text-fg-muted">
                <li>Download figma-import.json.</li>
                <li>Open the internal Tokens Platform plugin in your target Figma file.</li>
                <li>Load the JSON and review the update summary.</li>
                <li>Apply variables, then publish the library in Figma.</li>
              </ol>
              <p className="text-fg-subtle">
                Renames preserve identities. Missing variables are retained. Figma plan limits on
                modes still apply. Colours are converted to sRGB for Figma.
              </p>
              <p className="text-fg-subtle">
                Plugin source and installation instructions are included in the project’s
                figma-plugin folder.
              </p>
            </section>
          )}
          {figma.excluded.length > 0 && target === "figma" && (
            <section className="rounded-lg border border-amber-500/30 p-3">
              <h3 className="flex items-center gap-2 text-sm">
                <TriangleAlert size={15} />
                {figma.excluded.length} unsupported variables
              </h3>
              <ul className="mt-2 max-h-52 space-y-2 overflow-auto text-xs text-fg-muted">
                {figma.excluded.map((e, i) => (
                  <li key={i}>
                    {e.path}: {e.reason}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs">These tokens remain in DTCG and code exports.</p>
            </section>
          )}
          {output.error && (
            <p role="alert" className="text-sm text-red-300">
              {output.error}
            </p>
          )}
          {issues.slice(0, 12).map((i) => (
            <p key={i.key} className="text-xs text-amber-300">
              {i.path}: {i.message}
            </p>
          ))}
          <nav aria-label="Export files" className="space-y-1">
            {output.files.map((f) => (
              <button
                key={f.path}
                onClick={() => setSelected(f.path)}
                className={`flex w-full items-center gap-2 rounded-lg p-2 text-left font-mono text-xs ${file?.path === f.path ? "bg-active text-fg" : "text-fg-muted hover:bg-active"}`}
              >
                <FileCode size={14} />
                <span className="break-all">{f.path}</span>
              </button>
            ))}
          </nav>
        </aside>
        <section className="flex min-h-96 min-w-0 flex-1 flex-col">
          {file ? (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
                <span className="mr-auto break-all font-mono text-sm">{file.path}</span>
                <Button
                  onClick={async () =>
                    toast((await copyText(file.content)) ? "Copied" : "Copy failed")
                  }
                >
                  <Copy size={14} />
                  Copy
                </Button>
                <Button
                  onClick={() =>
                    downloadText(file.content, file.path.split("/").pop()!, "text/plain")
                  }
                >
                  <Download size={14} />
                  Download file
                </Button>
              </div>
              <pre className="min-h-0 flex-1 overflow-auto p-5 font-mono text-xs leading-relaxed text-fg-muted">
                {file.content}
              </pre>
            </>
          ) : (
            <div className="p-8 text-fg-muted">
              Resolve the issues shown here to generate exports.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
