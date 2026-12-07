import { useEffect, useState, type ReactNode } from "react";
import { Braces, ChevronRight, Code2, SwatchBook } from "lucide-react";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { repositoryKey } from "../lib/sync/types";
import { cn } from "../lib/tokens";
import { CssExportEditor } from "./CssExportEditor";
import { CodeExportEditor } from "./CodeExportEditor";
import { JsonExportView } from "./JsonExportView";
import {
  parseExportConfigurations,
  type CodeFormat,
  type ExportConfiguration,
  type ExportFormat,
} from "../lib/exportConfigurations";

const FORMATS: Record<
  ExportFormat,
  { label: string; badge: string; description: string; icon: ReactNode; tone: string }
> = {
  css: {
    label: "CSS Variables",
    badge: "CSS",
    description: "CSS custom properties for use directly in your stylesheets.",
    icon: <Code2 size={22} />,
    tone: "bg-info/15 text-info",
  },
  scss: {
    label: "SCSS Variables",
    badge: "SCSS",
    description: "Sass variables and nested token maps, with @use/@forward partials.",
    icon: <span className="font-serif text-2xl italic">S</span>,
    tone: "bg-accent-subtle text-accent-fg",
  },
  typescript: {
    label: "TypeScript",
    badge: "TYPESCRIPT",
    description: "Typed token objects, declarations and ESM/CommonJS packages.",
    icon: <span className="text-base font-semibold">TS</span>,
    tone: "bg-info/15 text-info",
  },
  raw: {
    label: "Raw JSON",
    badge: "RAW",
    description: "Authored token sets, theme configuration and a complete workspace backup.",
    icon: <Braces size={22} />,
    tone: "bg-warning-subtle text-warning",
  },
  dtcg: {
    label: "DTCG JSON",
    badge: "DTCG",
    description: "Design Tokens Community Group (DTCG) token JSON.",
    icon: <Braces size={22} />,
    tone: "bg-warning-subtle text-warning",
  },
  figma: {
    label: "Figma Variables",
    badge: "FIGMA",
    description: "Variables JSON for import through the internal Figma plugin.",
    icon: <SwatchBook size={21} />,
    tone: "bg-warning-subtle text-warning",
  },
};
const CODE_FORMATS: CodeFormat[] = ["css", "scss", "typescript"];

function FormatIcon({ format }: { format: ExportFormat }) {
  return (
    <span
      className={cn("grid size-10 shrink-0 place-items-center rounded-lg", FORMATS[format].tone)}
    >
      {FORMATS[format].icon}
    </span>
  );
}
function FormatBadge({ format }: { format: ExportFormat }) {
  return (
    <span className="shrink-0 rounded-full border border-line-strong bg-active px-2 py-0.5 text-[11px] font-medium text-fg">
      {FORMATS[format].badge}
    </span>
  );
}
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-fg-muted">
      {children}
      <span className="h-px flex-1 bg-line" />
    </h2>
  );
}
function loadConfigurations(key: string) {
  try {
    return { key, items: parseExportConfigurations(localStorage.getItem(key)), error: "" };
  } catch {
    return {
      key,
      items: [] as ExportConfiguration[],
      error:
        "Saved configurations could not be read in this browser. You can still preview and download exports.",
    };
  }
}

export function ExportsView() {
  const { state, log } = useStore();
  const { nav, navigate, toast } = useUI();
  const source = state.settings.sync ? repositoryKey(state.settings.sync) : "local-workspace";
  const storageKey = `tokens-platform:export-configurations:${source}`;
  const [saved, setSaved] = useState(() => loadConfigurations(storageKey));
  const [editor, setEditor] = useState<{
    format: ExportFormat;
    configuration?: ExportConfiguration;
  } | null>(null);
  useEffect(() => setSaved(loadConfigurations(storageKey)), [storageKey]);
  useEffect(() => {
    if (!nav.exportTarget) return;
    setEditor({ format: nav.exportTarget });
    navigate({
      exportTarget: null,
      exportEditorName: FORMATS[nav.exportTarget].label,
      intent: null,
    });
  }, [nav.exportTarget, navigate]);

  function persist(items: ExportConfiguration[]) {
    if (saved.error || saved.key !== storageKey) {
      toast("Saved configurations are unavailable. Try reopening Exports.", "error");
      return false;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
      setSaved({ key: storageKey, items, error: "" });
      return true;
    } catch {
      toast("Could not save configurations in this browser.", "error");
      return false;
    }
  }
  function openEditor(format: ExportFormat, configuration?: ExportConfiguration) {
    setEditor({ format, configuration });
    navigate({ exportEditorName: configuration?.name ?? FORMATS[format].label });
  }
  function closeEditor() {
    setEditor(null);
    navigate({ exportEditorName: null });
  }
  function saveConfiguration(configuration: ExportConfiguration) {
    const exists = saved.items.some((item) => item.id === configuration.id);
    if (
      !persist(
        exists
          ? saved.items.map((item) => (item.id === configuration.id ? configuration : item))
          : [...saved.items, configuration],
      )
    )
      return false;
    log({
      kind: "settings",
      message: `${exists ? "Updated" : "Created"} export configuration`,
      detail: configuration.name,
    });
    toast("Export configuration saved");
    setEditor({ format: configuration.format, configuration });
    return true;
  }
  function deleteConfiguration() {
    if (
      !editor?.configuration ||
      !persist(saved.items.filter((item) => item.id !== editor.configuration!.id))
    )
      return false;
    toast("Export configuration removed");
    return true;
  }
  if (editor && nav.exportEditorName !== null) {
    const props = {
      configuration: editor.configuration,
      onClose: closeEditor,
      onSave: saveConfiguration,
      onDelete: deleteConfiguration,
    };
    if (editor.format === "css") return <CssExportEditor key={storageKey} {...props} />;
    if (editor.format === "scss" || editor.format === "typescript")
      return (
        <CodeExportEditor
          key={`${storageKey}:${editor.format}`}
          format={editor.format}
          {...props}
        />
      );
    return (
      <JsonExportView
        key={`${storageKey}:${editor.format}`}
        format={editor.format}
        onClose={closeEditor}
      />
    );
  }
  function formatRows(formats: ExportFormat[]) {
    return (
      <div className="overflow-hidden rounded-xl border border-line bg-sidebar divide-y divide-line">
        {formats.map((format) => (
          <button
            key={format}
            type="button"
            onClick={() => openEditor(format)}
            className="flex w-full items-center gap-3 px-3 py-3.5 text-left transition-colors hover:bg-hover sm:px-4"
          >
            <FormatIcon format={format} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-fg">{FORMATS[format].label}</span>
              <span className="mt-0.5 block text-sm leading-5 text-fg-muted">
                {FORMATS[format].description}
              </span>
            </span>
            <span className="hidden sm:block">
              <FormatBadge format={format} />
            </span>
            <ChevronRight size={15} className="shrink-0 text-fg-dim sm:hidden" />
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[816px] px-6 pb-12 pt-7 sm:pt-8">
        <header className="mb-7">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Exports</h1>
          <p className="mt-1.5 text-sm leading-6 text-fg-muted">
            Configure how your design tokens are exported to code.
          </p>
        </header>
        <section className="mb-6" aria-label="Your exports">
          <SectionLabel>Your exports</SectionLabel>
          {saved.error && (
            <p role="alert" className="mb-3 text-sm text-warning">
              {saved.error}
            </p>
          )}
          {saved.items.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {saved.items.map((configuration) => (
                <button
                  key={configuration.id}
                  type="button"
                  onClick={() => openEditor(configuration.format, configuration)}
                  className="rounded-xl border border-line bg-sidebar p-4 text-left transition-colors hover:border-line-strong hover:bg-hover"
                >
                  <span className="mb-4 flex items-center justify-between gap-3">
                    <FormatIcon format={configuration.format} />
                    <FormatBadge format={configuration.format} />
                  </span>
                  <span className="block truncate text-base font-semibold">
                    {configuration.name}
                  </span>
                  <span className="mt-1 block text-sm text-fg-muted">Custom configuration</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-line-strong px-5 py-5">
              <p className="text-sm font-medium">No saved exports yet</p>
              <p className="mt-1 text-sm text-fg-muted">
                Choose a format below to create your first configuration.
              </p>
            </div>
          )}
        </section>
        <section className="mb-6" aria-label="Create new export">
          <SectionLabel>Create new</SectionLabel>
          {formatRows(CODE_FORMATS)}
        </section>
        <section aria-label="Other exports">
          <SectionLabel>Other exports</SectionLabel>
          {formatRows(["raw", "dtcg", "figma"])}
        </section>
      </div>
    </div>
  );
}
