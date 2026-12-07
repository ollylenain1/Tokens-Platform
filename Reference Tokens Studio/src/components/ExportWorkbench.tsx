import { useMemo, useState, type ReactNode } from "react";
import {
  Archive,
  ArrowLeft,
  Box,
  Check,
  Copy,
  Download,
  FileCode,
  Folder,
  PanelLeft,
  TriangleAlert,
} from "lucide-react";
import { Button, CountBadge, IconButton } from "./ui";
import { cn, pluralize } from "../lib/tokens";
import { copyText, downloadBlob, downloadText } from "../lib/browser";
import { createZip } from "../lib/zip";
import type { ExportOutput, PreviewFile } from "../lib/exportModel";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";

type FileNode = { name: string; children: Map<string, FileNode>; files: PreviewFile[] };
function fileTree(files: PreviewFile[]) {
  const root: FileNode = { name: "", children: new Map(), files: [] };
  for (const file of files) {
    const parts = file.path.split("/").slice(0, -1);
    if (file.group) parts.unshift(file.group);
    else if (!parts.length) parts.push("Root");
    let node = root;
    for (const name of parts) {
      if (!node.children.has(name))
        node.children.set(name, { name, children: new Map(), files: [] });
      node = node.children.get(name)!;
    }
    node.files.push(file);
  }
  return root;
}
function countFiles(node: FileNode): number {
  return (
    node.files.length +
    [...node.children.values()].reduce((sum, child) => sum + countFiles(child), 0)
  );
}
function FolderNode({
  node,
  selected,
  select,
}: {
  node: FileNode;
  selected?: string;
  select: (path: string) => void;
}) {
  return (
    <details open className="mb-2 group/folder">
      <summary className="flex h-9 cursor-pointer list-none items-center gap-2 rounded-md px-2 text-sm text-fg-subtle hover:bg-hover [&::-webkit-details-marker]:hidden">
        <Folder size={16} fill="currentColor" strokeWidth={1} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        <CountBadge>{countFiles(node)}</CountBadge>
      </summary>
      <div className="ml-3 border-l border-line pl-1">
        {node.files.map((file) => (
          <button
            key={file.path}
            type="button"
            title={file.path}
            aria-label={file.path}
            aria-current={selected === file.path ? "true" : undefined}
            onClick={() => select(file.path)}
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px]",
              selected === file.path
                ? "bg-raised font-medium text-fg"
                : "text-fg-muted hover:bg-hover",
            )}
          >
            <span className="min-w-0 flex-1 truncate">{file.path.split("/").at(-1)}</span>
            {file.tokenCount !== undefined && <CountBadge>{file.tokenCount}</CountBadge>}
          </button>
        ))}
        {[...node.children.values()].map((child) => (
          <FolderNode key={child.name} node={child} selected={selected} select={select} />
        ))}
      </div>
    </details>
  );
}

/** Syntax colors are presentation only; source text is always rendered as text. */
function SourcePreview({ content }: { content: string }) {
  const parts = useMemo(
    () =>
      content.split(
        /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\$[a-zA-Z_-][\w-]*|@[\w-]+|\b(?:export|const|readonly|declare|from|true|false|null|return)\b|\b\d+(?:\.\d+)?\b)/g,
      ),
    [content],
  );
  return (
    <pre className="min-w-max p-5 font-mono text-[13px] leading-7 text-fg-muted">
      <code>
        {parts.map((part, index) => {
          const tone =
            part.startsWith("//") || part.startsWith("/*")
              ? "text-fg-dim italic"
              : /^['"]\{[^}]+\}['"]$/.test(part)
                ? "rounded bg-accent-subtle text-accent-fg"
                : /^["']/.test(part)
                  ? /^\s*:/.test(parts[index + 1] ?? "")
                    ? "text-fg-muted"
                    : "text-success"
                  : part.startsWith("$")
                    ? "text-warning"
                    : part.startsWith("@") ||
                        /^(export|const|readonly|declare|from|return)$/.test(part)
                      ? "text-accent-fg"
                      : /^(\d|true|false|null)/.test(part)
                        ? "text-info"
                        : undefined;
          return (
            <span key={index} className={tone}>
              {part}
            </span>
          );
        })}
      </code>
    </pre>
  );
}

export function ExportWorkbench({
  title,
  name,
  header,
  actions,
  settings,
  settingsLabel = "Settings",
  output,
  onBack,
  blockIndividual = false,
  downloadLabels = false,
}: {
  title: string;
  name: string;
  header?: ReactNode;
  actions?: ReactNode;
  settings?: ReactNode;
  settingsLabel?: string;
  output: ExportOutput;
  onBack: () => void;
  blockIndividual?: boolean;
  downloadLabels?: boolean;
}) {
  const { log } = useStore();
  const { toast } = useUI();
  const [selected, setSelected] = useState("");
  const [panel, setPanel] = useState<"settings" | "files" | "preview">("preview");
  const [diagnostics, setDiagnostics] = useState(false);
  const tree = useMemo(() => fileTree(output.files), [output.files]);
  const file = output.files.find((item) => item.path === selected) ?? output.files[0];
  const blocked = blockIndividual && !!output.problems.length;
  const problemCount = output.problems.length + output.warnings.length;
  const archiveName = (name.trim() || title).replace(/[^a-zA-Z0-9_-]+/g, "-");
  async function copy() {
    if (!file) return;
    try {
      await copyText(file.content);
      toast("File copied");
    } catch {
      toast("Could not copy this file. Try downloading it instead.", "error");
    }
  }
  function download(all: boolean) {
    if (!file || (all ? output.problems.length > 0 : blocked)) return;
    if (all) downloadBlob(createZip(output.files), `${archiveName}.zip`);
    else
      downloadText(
        file.content,
        file.path.split("/").at(-1)!,
        file.path.endsWith(".json") ? "application/json" : "text/plain",
      );
    log({
      kind: "export",
      message: `Downloaded ${title}`,
      detail: all ? `${output.files.length} files` : file.path,
    });
    toast(all ? "Export ZIP downloaded" : "File downloaded");
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <IconButton label="Back to exports" onClick={onBack}>
          <ArrowLeft size={17} />
        </IconButton>
        {header ?? <h1 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h1>}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <span
            className="hidden shrink-0 items-center gap-3 text-xs text-fg-muted xl:flex"
            aria-label={`${output.files.length} files, ${output.tokenCount} tokens`}
          >
            <span className="flex items-center gap-1">
              <FileCode size={15} />
              {output.files.length}
            </span>
            <span className="flex items-center gap-1">
              <Box size={15} />
              {output.tokenCount}
            </span>
          </span>
          {actions}
        </div>
      </div>
      <div
        className="flex shrink-0 gap-1 border-b border-line p-2 lg:hidden"
        aria-label="Export panels"
      >
        {(
          [
            ...(settings ? [["settings", settingsLabel]] : []),
            ["files", "Files"],
            ["preview", "Preview"],
          ] as [typeof panel, string][]
        ).map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant={panel === id ? "secondary" : "ghost"}
            aria-pressed={panel === id}
            onClick={() => setPanel(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1">
        {settings && (
          <aside
            aria-label={settingsLabel}
            className={cn(
              "w-full shrink-0 overflow-y-auto border-r border-line px-4 py-4 lg:block lg:w-[260px] xl:w-[300px]",
              panel !== "settings" && "hidden",
            )}
          >
            {settings}
          </aside>
        )}
        <nav
          aria-label="Export files"
          className={cn(
            "w-full shrink-0 overflow-y-auto border-r border-line p-2 lg:block lg:w-[200px] xl:w-[220px]",
            panel !== "files" && "hidden",
          )}
        >
          {[...tree.children.values()].map((node) => (
            <FolderNode
              key={node.name}
              node={node}
              selected={file?.path}
              select={(path) => {
                setSelected(path);
                setPanel("preview");
              }}
            />
          ))}
          {!output.files.length && (
            <p className="px-2 py-4 text-xs text-fg-subtle">No files to preview.</p>
          )}
        </nav>
        <section
          aria-label="File preview"
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col lg:flex",
            panel === "preview" ? "flex" : "hidden",
          )}
        >
          <div className="flex min-h-11 shrink-0 items-center gap-2 border-b border-line bg-sidebar px-3 py-1.5">
            <PanelLeft size={16} className="shrink-0 text-fg-subtle" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs" title={file?.path}>
              {file?.path ?? "Preview"}
            </span>
            <IconButton label="Copy file" disabled={!file || blocked} onClick={copy}>
              <Copy size={16} />
            </IconButton>
            <IconButton
              label="Download file"
              className={downloadLabels ? "sm:hidden" : undefined}
              disabled={!file || blocked}
              onClick={() => download(false)}
            >
              <Download size={16} />
            </IconButton>
            <IconButton
              label="Download all files"
              className={downloadLabels ? "sm:hidden" : undefined}
              disabled={!file || !!output.problems.length}
              onClick={() => download(true)}
            >
              <Archive size={16} />
            </IconButton>
            {downloadLabels && (
              <>
                <Button
                  className="hidden sm:inline-flex"
                  aria-label="Download file"
                  disabled={!file || blocked}
                  onClick={() => download(false)}
                >
                  Download
                </Button>
                <Button
                  className="hidden sm:inline-flex"
                  aria-label="Download all files"
                  disabled={!file || !!output.problems.length}
                  onClick={() => download(true)}
                >
                  Download all
                </Button>
              </>
            )}
          </div>
          <div className="min-h-0 min-w-0 flex-1 overflow-auto">
            {file ? (
              <SourcePreview content={file.content} />
            ) : (
              <div className="px-6 py-12 text-sm text-fg-muted">
                {output.problems[0] ?? "No output for this selection."}
              </div>
            )}
          </div>
        </section>
      </div>
      {diagnostics && problemCount > 0 && (
        <div className="max-h-44 shrink-0 overflow-y-auto border-t border-line bg-sidebar px-4 py-3 text-xs leading-5">
          {output.problems.length > 0 && (
            <p className="mb-2 font-medium text-danger">
              Resolve these issues to download all files.
            </p>
          )}
          <ul className="space-y-1">
            {output.problems.map((problem, i) => (
              <li key={`p${i}`} className="text-danger">
                {problem}
              </li>
            ))}
            {output.warnings.map((warning, i) => (
              <li key={`w${i}`} className="text-warning">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      )}
      <footer className="flex min-h-8 shrink-0 items-center justify-between gap-3 border-t border-line bg-sidebar px-3 text-[11px] text-fg-subtle">
        <button
          type="button"
          disabled={!problemCount}
          aria-expanded={diagnostics}
          onClick={() => setDiagnostics(!diagnostics)}
          className={cn(
            "flex min-w-0 items-center gap-1.5 py-1.5 text-left",
            output.problems.length
              ? "text-danger"
              : output.warnings.length
                ? "text-warning"
                : "text-fg-muted",
          )}
        >
          {problemCount ? <TriangleAlert size={14} className="shrink-0" /> : <Check size={14} />}
          <span className="truncate">
            {output.problems.length
              ? `${pluralize(output.problems.length, "problem")}${output.warnings.length ? ` · ${pluralize(output.warnings.length, "warning")}` : ""}`
              : output.warnings.length
                ? pluralize(output.warnings.length, "warning")
                : "No problems"}
          </span>
        </button>
        <span className="shrink-0">
          {output.files.length} files · {output.tokenCount} tokens
        </span>
      </footer>
    </div>
  );
}
