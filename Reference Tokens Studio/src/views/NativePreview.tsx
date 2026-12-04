import { useMemo, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, Download } from "lucide-react";
import { Button, Field, IconButton, Select } from "../components/ui";
import { downloadBlob, downloadText } from "../lib/browser";
import { createZip } from "../lib/zip";
import {
  nativeCodeExport,
  nativeCssProperties,
  nativeFigmaExport,
  nativeThemeFiles,
  nativeThemeOptions,
} from "../lib/nativeDelivery";
import { resolveNativeTheme, type NativeFiles } from "../lib/nativeDtcg";
import { NativeTokenTable } from "./NativeTokens";
export function useNativePreview(files: NativeFiles) {
  const [chosenPalette, setPalette] = useState("");
  const [chosenMode, setMode] = useState("");
  const [custom, setCustom] = useState<string[] | null>(null);
  const options = useMemo(() => nativeThemeOptions(files), [files]);
  const palette = options.palettes.includes(chosenPalette)
    ? chosenPalette
    : (options.palettes.find((p) => p.endsWith("/neutral.json")) ?? options.palettes[0] ?? "");
  const mode = options.modes.includes(chosenMode)
    ? chosenMode
    : (options.modes.find((p) => p.endsWith("/light.json")) ?? options.modes[0] ?? "");
  const orderedFiles = useMemo(
    () =>
      custom
        ? custom.filter((p) => Object.prototype.hasOwnProperty.call(files, p))
        : nativeThemeFiles(files, palette, mode),
    [custom, files, palette, mode],
  );
  const preview = useMemo(() => {
    try {
      return resolveNativeTheme(files, orderedFiles);
    } catch (e) {
      return {
        tokens: [],
        issues: [
          {
            path: "",
            file: "",
            message: e instanceof Error ? e.message : "Could not resolve this theme.",
          },
        ],
      };
    }
  }, [files, orderedFiles]);
  const resolved = useMemo(() => new Map(preview.tokens.map((t) => [t.path, t])), [preview.tokens]);
  return {
    options,
    palette,
    mode,
    setPalette,
    setMode,
    custom,
    setCustom,
    orderedFiles,
    preview,
    resolved,
  };
}
export type NativePreviewState = ReturnType<typeof useNativePreview>;

function ComponentPreview({ files, layers }: { files: NativeFiles; layers: string[] }) {
  const example = useMemo(() => {
    try {
      return { style: nativeCssProperties(files, layers), error: "" };
    } catch (error) {
      return { style: {}, error: error instanceof Error ? error.message : "Preview unavailable." };
    }
  }, [files, layers]);
  if (example.error) return <p className="text-sm text-warning">{example.error}</p>;
  return (
    <div
      style={example.style as CSSProperties}
      className="rounded-xl border border-line-strong p-5"
    >
      <h2 className="mb-3 text-sm font-medium">Component preview</h2>
      <div
        data-testid="native-component-preview"
        className="rounded-xl border p-6"
        style={{
          background: "var(--color-background, white)",
          color: "var(--color-foreground, black)",
          borderColor: "var(--color-border, #ddd)",
          fontFamily: "var(--font-sans, sans-serif)",
        }}
      >
        <div
          className="max-w-sm rounded-lg border p-5"
          style={{
            background: "var(--color-surface, white)",
            color: "var(--color-surface-foreground, black)",
            borderColor: "var(--color-border, #ddd)",
            boxShadow: "var(--shadow-sm, none)",
          }}
        >
          <h3
            style={{
              fontSize: "var(--text-lg, 1.125rem)",
              fontWeight: "var(--font-weight-semibold, 600)",
            }}
          >
            Team workspace
          </h3>
          <p
            className="my-3"
            style={{
              color: "var(--color-muted-foreground, #555)",
              fontSize: "var(--text-sm, 0.875rem)",
            }}
          >
            Preview the selected palette and appearance on a card, field and buttons.
          </p>
          <label className="block text-sm">
            Workspace name
            <input
              className="my-2 block w-full rounded border px-3 py-2"
              readOnly
              value="Design system"
              style={{
                background: "var(--color-background, white)",
                color: "var(--color-foreground, black)",
                borderColor: "var(--color-input, #aaa)",
              }}
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded px-4 py-2 text-sm"
              style={{
                background: "var(--color-primary, black)",
                color: "var(--color-primary-foreground, white)",
              }}
            >
              Continue
            </button>
            <button
              type="button"
              className="rounded px-4 py-2 text-sm"
              style={{
                background: "var(--color-secondary, #eee)",
                color: "var(--color-secondary-foreground, black)",
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
export function NativePreview({
  files,
  theme,
  folder,
  repoId,
  revision,
}: {
  files: NativeFiles;
  theme: NativePreviewState;
  folder: string;
  repoId: string;
  revision: string;
}) {
  const { options, palette, setPalette, mode, setMode, custom, setCustom, orderedFiles, preview } =
    theme;
  const [showLayers, setShowLayers] = useState(false);
  const [problem, setProblem] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const name = (p: string) =>
    folder && p.startsWith(folder + "/") ? p.slice(folder.length + 1) : p;
  function download(kind: "code" | "figma") {
    try {
      setProblem("");
      setSkipped([]);
      if (kind === "code")
        downloadBlob(createZip(nativeCodeExport(files, orderedFiles)), "theme-code.zip");
      else {
        const result = nativeFigmaExport(files, orderedFiles, repoId, revision);
        downloadText(JSON.stringify(result.document, null, 2), "figma-import.json");
        setSkipped(result.skipped);
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Export failed.");
    }
  }
  function move(i: number, step: number) {
    const next = [...orderedFiles];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    setCustom(next);
  }
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        {!!options.palettes.length && (
          <Field label="Palette">
            <Select
              disabled={custom !== null}
              value={palette}
              onChange={(e) => setPalette(e.target.value)}
            >
              {options.palettes.map((p) => (
                <option key={p} value={p}>
                  {name(p)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!!options.modes.length && (
          <Field label="Mode">
            <Select
              disabled={custom !== null}
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              {options.modes.map((p) => (
                <option key={p} value={p}>
                  {name(p)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Button onClick={() => setShowLayers(!showLayers)} aria-expanded={showLayers}>
          {showLayers ? "Hide layers" : "Edit layer order"}
        </Button>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            disabled={!!preview.issues.length || !preview.tokens.length}
            onClick={() => download("code")}
          >
            <Download size={14} />
            CSS &amp; TypeScript
          </Button>
          <Button
            disabled={!!preview.issues.length || !preview.tokens.length}
            onClick={() => download("figma")}
          >
            <Download size={14} />
            Figma variables
          </Button>
        </div>
      </div>
      {showLayers && (
        <div className="space-y-2 rounded-lg border border-line-strong p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">Layer order</h2>
            {custom !== null && (
              <Button size="sm" onClick={() => setCustom(null)}>
                Use suggested layers
              </Button>
            )}
          </div>
          <p className="text-xs text-fg-subtle">
            Later files override matching token paths in earlier files.
          </p>
          {orderedFiles.map((p, i) => (
            <div className="flex flex-wrap items-center gap-2" key={p}>
              <code className="mr-auto break-all text-xs">{name(p)}</code>
              <IconButton
                label={"Move " + name(p) + " earlier"}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                <ArrowUp size={14} />
              </IconButton>
              <IconButton
                label={"Move " + name(p) + " later"}
                disabled={i === orderedFiles.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={14} />
              </IconButton>
              <Button size="sm" onClick={() => setCustom(orderedFiles.filter((f) => f !== p))}>
                Remove
              </Button>
            </div>
          ))}
          <Select
            aria-label="Add a token layer"
            value=""
            onChange={(e) => {
              if (e.target.value) setCustom([...orderedFiles, e.target.value]);
            }}
          >
            <option value="">Add a token file…</option>
            {Object.keys(files)
              .sort()
              .filter((p) => !orderedFiles.includes(p))
              .map((p) => (
                <option key={p} value={p}>
                  {name(p)}
                </option>
              ))}
          </Select>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      <p className="text-xs text-fg-subtle">
        Figma exports use the selected theme as a mode, convert colours to sRGB and use 16px per
        rem. Composite and relative-unit tokens are listed when they cannot be represented as
        variables.
      </p>
      {!!skipped.length && (
        <details className="rounded-lg border border-line-strong p-3">
          <summary className="cursor-pointer text-sm">
            {skipped.length} tokens could not be exported as Figma variables
          </summary>
          <ul className="mt-2 max-h-56 overflow-auto text-xs text-fg-muted">
            {skipped.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
      {!!preview.issues.length && (
        <details open className="rounded-lg border border-warning-line p-3">
          <summary className="cursor-pointer text-sm text-warning">
            {preview.issues.length} theme issues
          </summary>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">
            {preview.issues.map((issue, i) => (
              <li key={i}>
                <code>{issue.path || issue.file}</code> {issue.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div>
        <h2 className="text-sm font-medium">Resolved tokens</h2>
        <p className="mt-1 break-all text-xs text-fg-subtle">
          {orderedFiles.map(name).join(" → ") || "Choose the token files for this theme."}
        </p>
      </div>
      {!preview.issues.length && !!preview.tokens.length && (
        <ComponentPreview files={files} layers={orderedFiles} />
      )}
      <NativeTokenTable tokens={preview.tokens} />
    </section>
  );
}
