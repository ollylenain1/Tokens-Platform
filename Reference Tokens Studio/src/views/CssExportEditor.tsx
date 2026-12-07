import { Toggle, SettingsGroup, OptionalSetting } from "../components/ExportControls";
import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Box,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileCode,
  Folder,
  MoreVertical,
  PanelLeft,
  Settings2,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import {
  Button,
  Field,
  IconButton,
  MenuItem,
  Modal,
  Popover,
  Select,
  TextInput,
} from "../components/ui";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { cssExport, type CssExportFile } from "../lib/cssExport";
import { DEFAULT_CSS_OPTIONS, readCssOptions, type CssExportOptions } from "../lib/cssOptions";
import type { ExportConfiguration } from "../lib/exportConfigurations";
import { expandedThemes } from "../lib/themes";
import { cn, pluralize, uid } from "../lib/tokens";
import { copyText, downloadBlob, downloadText } from "../lib/browser";
import { createZip } from "../lib/zip";

/** Highlight text without injecting HTML or modifying the downloadable source. */
function CodePreview({ content }: { content: string }) {
  const parts = content.split(
    /(\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|--[a-zA-Z0-9_-]+(?=\s*:)|var\(--[a-zA-Z0-9_-]+\)|#[a-fA-F0-9]{3,8}\b)/g,
  );
  return (
    <pre className="min-w-max p-5 font-mono text-[13px] leading-7 text-fg-muted">
      <code>
        {parts.map((part, i) => (
          <span
            key={i}
            className={
              part.startsWith("/*")
                ? "text-fg-dim"
                : part.startsWith("--")
                  ? "text-warning"
                  : part.startsWith("var(")
                    ? "rounded bg-accent-subtle text-accent-fg"
                    : part.startsWith("#")
                      ? "text-info"
                      : undefined
            }
          >
            {part}
          </span>
        ))}
      </code>
    </pre>
  );
}

export function CssExportEditor({
  configuration,
  onClose,
  onSave,
  onDelete,
}: {
  configuration?: ExportConfiguration;
  onClose: () => void;
  onSave: (configuration: ExportConfiguration) => boolean;
  onDelete?: () => boolean;
}) {
  const { data, log } = useStore();
  const { toast, navigate } = useUI();
  const [id] = useState(() => configuration?.id ?? uid("export"));
  const [name, setName] = useState(configuration?.name ?? "css");
  const [themeId, setThemeId] = useState(configuration?.themeId ?? "");
  const [options, setOptions] = useState(() => readCssOptions(configuration?.css));
  const snapshot = JSON.stringify({ name, themeId, options });
  const [baseline, setBaseline] = useState(configuration ? snapshot : "");
  const [savedOnce, setSavedOnce] = useState(!!configuration);
  const dirty = snapshot !== baseline;
  const [selected, setSelected] = useState("");
  const [panel, setPanel] = useState<"settings" | "files" | "preview">("preview");
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const output = useMemo(() => cssExport(data, themeId, options), [data, themeId, options]);
  const file = output.files.find((item) => item.path === selected) ?? output.files[0];
  const themes = useMemo(() => {
    try {
      return expandedThemes(data).brands;
    } catch {
      return [];
    }
  }, [data]);
  const folders = useMemo(
    () =>
      output.files.reduce<Record<string, CssExportFile[]>>((groups, file) => {
        const folder = file.path.split("/")[0];
        (groups[folder] ??= []).push(file);
        return groups;
      }, Object.create(null)),
    [output.files],
  );
  const tokenCount = output.files.reduce((total, item) => total + item.tokenCount, 0);
  const set = <K extends keyof CssExportOptions>(key: K, value: CssExportOptions[K]) =>
    setOptions((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    navigate({ exportEditorName: name || "Untitled export" });
  }, [name, navigate]);
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [dirty]);

  function save() {
    if (!name.trim()) return;
    if (onSave({ id, name: name.trim(), format: "css", themeId, css: options })) {
      setName(name.trim());
      setBaseline(JSON.stringify({ name: name.trim(), themeId, options }));
      setSavedOnce(true);
    }
  }
  async function copy() {
    if (!file) return;
    try {
      await copyText(file.content);
      toast("CSS copied");
    } catch {
      toast("Could not copy CSS to the clipboard.", "error");
    }
  }
  function download(all: boolean) {
    if (!file || (all && output.problems.length)) return;
    try {
      if (all)
        downloadBlob(
          createZip(output.files),
          `${name.trim().replace(/[^a-zA-Z0-9_-]/g, "-") || "tokens"}.zip`,
        );
      else downloadText(file.content, file.path.split("/").join("-"), "text/css");
      log({
        kind: "export",
        message: "Downloaded CSS export",
        detail: all ? `${output.files.length} files · ${name}` : file.path,
      });
      toast(all ? "CSS archive downloaded" : "CSS file downloaded");
    } catch {
      toast("Could not download this export.", "error");
    }
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
      <div className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <IconButton
          label="Back to exports"
          onClick={() => (dirty ? setConfirm("leave") : onClose())}
        >
          <ArrowLeft size={17} />
        </IconButton>
        <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
          <TextInput
            aria-label="Export name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <span className="hidden rounded-full border border-line-strong bg-active px-2 py-0.5 text-xs font-medium sm:inline">
          CSS Variables
        </span>
        <div className="ml-auto flex items-center gap-2">
          <span className="mr-1 hidden items-center gap-3 text-sm text-fg-muted xl:flex">
            <span className="flex items-center gap-1" title="Generated files">
              <FileCode size={16} />
              {output.files.length}
            </span>
            <span className="flex items-center gap-1" title="Token definitions across files">
              <Box size={16} />
              {tokenCount}
            </span>
          </span>
          <span className="hidden text-xs text-fg-subtle 2xl:block">
            {dirty ? "Unsaved changes" : "Saved"}
          </span>
          <Button variant="primary" disabled={!dirty || !name.trim()} onClick={save}>
            Save
          </Button>
          <IconButton
            label="Export actions"
            aria-expanded={!!menu}
            onClick={(e) => setMenu(e.currentTarget)}
          >
            <MoreVertical size={17} />
          </IconButton>
        </div>
      </div>
      <Popover anchor={menu} open={!!menu} onClose={() => setMenu(null)} align="end" width={210}>
        <MenuItem
          onSelect={() => {
            setOptions({ ...DEFAULT_CSS_OPTIONS });
            setMenu(null);
          }}
        >
          Reset settings
        </MenuItem>
        {savedOnce && onDelete && (
          <MenuItem
            danger
            icon={<Trash2 size={14} />}
            onSelect={() => {
              setMenu(null);
              setConfirm("delete");
            }}
          >
            Delete configuration
          </MenuItem>
        )}
      </Popover>
      <div
        className="flex shrink-0 items-center gap-1 border-b border-line p-2 xl:hidden"
        aria-label="Editor panels"
      >
        {(
          [
            ["settings", "Settings", Settings2],
            ["files", "Files", Folder],
            ["preview", "Preview", FileCode],
          ] as const
        ).map(([value, label, Icon]) => (
          <Button
            key={value}
            size="sm"
            variant={panel === value ? "secondary" : "ghost"}
            aria-pressed={panel === value}
            onClick={() => setPanel(value)}
          >
            <Icon size={14} />
            {label}
          </Button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="CSS export settings"
          className={cn(
            "shrink-0 overflow-y-auto border-r border-line p-4 xl:block xl:w-[280px] 2xl:w-[320px]",
            panel === "settings" ? "w-full md:w-[300px]" : "hidden",
          )}
        >
          <div className="space-y-5">
            <Field label="Color space">
              <Select
                value={options.colorSpace}
                onChange={(e) =>
                  set("colorSpace", e.target.value as CssExportOptions["colorSpace"])
                }
              >
                {["as-authored", "hex", "rgb", "hsl", "oklch", "display-p3"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </Select>
            </Field>
            <Field label="Default strategy">
              <Select
                value={options.strategy}
                onChange={(e) => set("strategy", e.target.value as CssExportOptions["strategy"])}
              >
                {["class", "data-attribute", "root"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </Select>
            </Field>
            <Field label="Class separator">
              <TextInput
                value={options.classSeparator}
                disabled={options.strategy !== "class"}
                onChange={(e) => set("classSeparator", e.target.value)}
              />
            </Field>
            <SettingsGroup label="Naming">
              <OptionalSetting
                label="Prefix"
                value={options.prefix}
                placeholder="e.g. ds-"
                onChange={(value) => set("prefix", value)}
              />
              <Field label="Casing">
                <Select
                  value={options.casing}
                  onChange={(e) => set("casing", e.target.value as CssExportOptions["casing"])}
                >
                  {["kebab", "snake", "camel", "pascal"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </Select>
              </Field>
              <OptionalSetting
                label="Separator"
                value={options.separator}
                placeholder="Use the casing default"
                onChange={(value) => set("separator", value)}
              />
            </SettingsGroup>
            <SettingsGroup label="Layers">
              <Toggle
                label="Enabled"
                value={options.layers}
                onChange={(value) => set("layers", value)}
              />
            </SettingsGroup>
            <Field label="Root selector">
              <TextInput
                value={options.rootSelector}
                disabled={options.strategy !== "root"}
                onChange={(e) => set("rootSelector", e.target.value)}
              />
            </Field>
            <Toggle
              label="Source comments"
              value={options.sourceComments}
              onChange={(value) => set("sourceComments", value)}
            />
            <Field label="Gamut">
              <Select
                value={options.gamut}
                disabled={options.colorSpace === "as-authored"}
                onChange={(e) => set("gamut", e.target.value as CssExportOptions["gamut"])}
              >
                {["auto", "srgb", "display-p3"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </Select>
            </Field>
            <Field label="Asset base URL">
              <TextInput
                value={options.assetBaseUrl}
                onChange={(e) => set("assetBaseUrl", e.target.value)}
              />
            </Field>
            <Toggle
              label="Description comments"
              value={options.descriptionComments}
              onChange={(value) => set("descriptionComments", value)}
            />
            <Toggle
              label="Deprecation comments"
              value={options.deprecationComments}
              onChange={(value) => set("deprecationComments", value)}
            />
            <SettingsGroup label="Optimizations">
              <Toggle
                label="Minify"
                value={options.minify}
                onChange={(value) => set("minify", value)}
              />
            </SettingsGroup>
            <div className="border-t border-line pt-4">
              <Field label="Themes">
                <Select value={themeId} onChange={(e) => setThemeId(e.target.value)}>
                  <option value="">All themes</option>
                  {themeId && !themes.some((theme) => theme.id === themeId) && (
                    <option value={themeId}>Unavailable theme</option>
                  )}
                  {themes.map((theme) => (
                    <option key={theme.id} value={theme.id}>
                      {theme.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <p className="mt-2 text-xs leading-5 text-fg-subtle">
                One complete file per brand and appearance, including referenced primitives.
              </p>
            </div>
          </div>
        </aside>
        <aside
          aria-label="Generated CSS files"
          className={cn(
            "shrink-0 overflow-y-auto border-r border-line px-2 py-3 xl:block xl:w-[190px] 2xl:w-[210px]",
            panel === "files" ? "w-full md:w-[220px]" : "hidden",
          )}
        >
          {Object.entries(folders).map(([folder, files]) => (
            <details open key={folder} className="mb-2">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded px-2 py-2 text-sm text-fg-muted">
                <Folder size={16} />
                <span className="min-w-0 flex-1 truncate">{folder}</span>
                <span className="rounded-full bg-active px-1.5 text-[10px]">{files!.length}</span>
                <ChevronDown size={12} />
              </summary>
              <div className="ml-3 border-l border-line pl-1">
                {files!.map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    aria-current={file?.path === item.path ? "true" : undefined}
                    title={item.theme}
                    onClick={() => {
                      setSelected(item.path);
                      setPanel("preview");
                    }}
                    className={cn(
                      "block w-full truncate rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-hover",
                      file?.path === item.path ? "bg-active font-medium text-fg" : "text-fg-muted",
                    )}
                  >
                    {item.path.split("/").at(-1)}
                  </button>
                ))}
              </div>
            </details>
          ))}
          {!output.files.length && (
            <p className="px-2 py-3 text-xs leading-5 text-fg-subtle">
              Generated files will appear here when the selected themes are valid.
            </p>
          )}
        </aside>
        <section
          aria-label="CSS preview"
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col xl:flex",
            panel === "preview" ? "flex" : "hidden md:flex",
          )}
        >
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-sidebar px-3">
            <PanelLeft size={15} className="shrink-0 text-fg-subtle" />
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted">
              {file?.path ?? "No file selected"}
            </span>
            <IconButton label="Copy CSS" disabled={!file} onClick={copy}>
              <Copy size={15} />
            </IconButton>
            <IconButton label="Download CSS file" disabled={!file} onClick={() => download(false)}>
              <Download size={16} />
            </IconButton>
            <IconButton
              label="Download all CSS files as ZIP"
              disabled={!file || !!output.problems.length}
              onClick={() => download(true)}
            >
              <Archive size={16} />
            </IconButton>
          </div>
          <div
            className="min-h-0 flex-1 overflow-auto"
            tabIndex={0}
            aria-label="Generated CSS code"
          >
            {file ? (
              <CodePreview content={file.content} />
            ) : (
              <div className="mx-auto max-w-sm px-6 py-16 text-center">
                <FileCode size={28} className="mx-auto mb-4 text-fg-dim" />
                <h2 className="text-sm font-medium">Your CSS preview</h2>
                <p className="mt-2 text-sm leading-6 text-fg-muted">
                  {output.problems.length
                    ? "Resolve the problems below or select a valid theme to preview its CSS."
                    : "Choose themes to see the generated files."}
                </p>
              </div>
            )}
          </div>
          {output.problems.length > 0 && (
            <details className="max-h-[35%] shrink-0 overflow-auto border-t border-warning-line bg-warning-subtle px-3 py-2 text-xs text-warning">
              <summary className="cursor-pointer font-medium">
                {pluralize(output.problems.length, "problem")} · ZIP export unavailable
              </summary>
              <ul className="mt-2 space-y-2 pb-1">
                {output.problems.map((problem) => (
                  <li key={problem} className="break-words leading-5">
                    {problem}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <footer
            className="flex min-h-8 shrink-0 items-center justify-between gap-2 border-t border-line bg-sidebar px-3 py-1 text-xs text-fg-muted"
            aria-live="polite"
          >
            <span className="flex items-center gap-1.5">
              {output.problems.length ? (
                <>
                  <TriangleAlert size={13} className="text-warning" />
                  {pluralize(output.problems.length, "problem")}
                </>
              ) : (
                <>
                  <Check size={14} />
                  No problems
                </>
              )}
            </span>
            <span>
              {pluralize(output.files.length, "file")} · {pluralize(tokenCount, "token")}
            </span>
          </footer>
        </section>
      </div>
      {confirm && (
        <Modal
          open
          title={confirm === "leave" ? "Unsaved export changes" : "Delete export configuration?"}
          onClose={() => setConfirm(null)}
          width={400}
          footer={
            <>
              <Button onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                variant={confirm === "delete" ? "danger" : "primary"}
                onClick={() => (confirm === "delete" ? onDelete?.() && onClose() : onClose())}
              >
                {confirm === "delete" ? "Delete configuration" : "Discard changes"}
              </Button>
            </>
          }
        >
          <p className="text-sm leading-6 text-fg-muted">
            {confirm === "leave"
              ? "Your configuration has changes that haven’t been saved."
              : `Delete “${name}” from your saved exports? Your tokens will stay in the workspace.`}
          </p>
        </Modal>
      )}
    </div>
  );
}
