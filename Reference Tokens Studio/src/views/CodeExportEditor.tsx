import { useEffect, useMemo, useState } from "react";
import { ChevronDown, MoreVertical, Trash2, X } from "lucide-react";
import {
  Button,
  Checkbox,
  Field,
  IconButton,
  MenuItem,
  Modal,
  Popover,
  Select,
  TextInput,
} from "../components/ui";
import { OptionalSetting, SettingsGroup, Toggle } from "../components/ExportControls";
import { ExportWorkbench } from "../components/ExportWorkbench";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import {
  DEFAULT_SCSS_OPTIONS,
  DEFAULT_TS_OPTIONS,
  readScssOptions,
  readTypeScriptOptions,
  type ScssExportOptions,
  type ThemeGroupSelection,
  type TypeScriptExportOptions,
} from "../lib/formatOptions";
import { scssExport } from "../lib/scssExport";
import { typescriptExport } from "../lib/typescriptExport";
import { expandedThemes } from "../lib/themes";
import type { ExportConfiguration } from "../lib/exportConfigurations";
import { repositoryKey } from "../lib/sync/types";
import { pluralize, uid } from "../lib/tokens";

function Choice<T extends string>({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: T;
  values: readonly T[];
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <Select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {values.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </Select>
    </Field>
  );
}
export function ExportThemeChoice({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { data } = useStore();
  const themes = useMemo(() => {
    try {
      return expandedThemes(data).brands;
    } catch {
      return [];
    }
  }, [data]);
  return (
    <Select aria-label="Theme" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">All themes</option>
      {value && !themes.some((theme) => theme.id === value) && (
        <option value={value}>Unavailable theme</option>
      )}
      {themes.map((theme) => (
        <option key={theme.id} value={theme.id}>
          {theme.name}
        </option>
      ))}
    </Select>
  );
}
function ThemeGroups({
  value,
  onChange,
}: {
  value: ThemeGroupSelection[];
  onChange: (value: ThemeGroupSelection[]) => void;
}) {
  const { data } = useStore();
  const [group, setGroup] = useState("");
  const groups = [
    { id: "brand" as const, name: "Brand", options: data.brands },
    {
      id: "mode" as const,
      name: "Appearance",
      options: [{ id: "base", name: "Base" }, ...(data.modes ?? [])],
    },
  ];
  return (
    <section className="space-y-3">
      <h2 className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
        Theme groups
      </h2>
      {value.map((selection) => {
        const current = groups.find((item) => item.id === selection.group)!;
        return (
          <div key={selection.group} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex items-center justify-between text-sm">
              <span>{current.name}</span>
              <IconButton
                size="sm"
                label={`Remove ${current.name.toLowerCase()} group`}
                onClick={() => onChange(value.filter((item) => item.group !== selection.group))}
              >
                <X size={13} />
              </IconButton>
            </div>
            {current.options.map((option) => (
              <Checkbox
                key={option.id}
                label={option.name}
                checked={selection.options.includes(option.id)}
                onChange={(checked) =>
                  onChange(
                    value.map((item) =>
                      item.group === selection.group
                        ? {
                            ...item,
                            options: checked
                              ? [...item.options, option.id]
                              : item.options.filter((id) => id !== option.id),
                          }
                        : item,
                    ),
                  )
                }
              />
            ))}
            {selection.options.some(
              (id) => !current.options.some((option) => option.id === id),
            ) && (
              <p className="text-xs text-danger">
                Some saved options are unavailable. Remove and add this group again.
              </p>
            )}
          </div>
        );
      })}
      {value.length < groups.length && (
        <div className="flex gap-2">
          <Select
            className="min-w-0 flex-1"
            aria-label="Select theme group"
            value={group}
            onChange={(event) => setGroup(event.target.value)}
          >
            <option value="">Select theme group…</option>
            {groups
              .filter((item) => !value.some((selection) => selection.group === item.id))
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </Select>
          <Button
            disabled={!group}
            onClick={() => {
              const item = groups.find((item) => item.id === group)!;
              onChange([
                ...value,
                { group: item.id, options: item.options.map((option) => option.id) },
              ]);
              setGroup("");
            }}
          >
            Add
          </Button>
        </div>
      )}
    </section>
  );
}
function ScssSettings({
  options,
  set,
}: {
  options: ScssExportOptions;
  set: <K extends keyof ScssExportOptions>(key: K, value: ScssExportOptions[K]) => void;
}) {
  return (
    <>
      <Choice
        label="Color space"
        value={options.colorSpace}
        values={["as-authored", "hex", "rgb", "hsl", "oklch", "display-p3"]}
        onChange={(v) => set("colorSpace", v)}
      />
      <SettingsGroup label="Naming">
        <OptionalSetting
          label="Prefix"
          value={options.prefix}
          placeholder="ds"
          onChange={(v) => set("prefix", v)}
        />
        <Choice
          label="Casing"
          value={options.casing}
          values={["kebab", "snake", "camel", "pascal"]}
          onChange={(v) => set("casing", v)}
        />
        <OptionalSetting
          label="Separator"
          value={options.separator}
          placeholder="-"
          onChange={(v) => set("separator", v)}
        />
      </SettingsGroup>
      <Choice
        label="Gamut"
        value={options.gamut}
        values={["auto", "srgb", "display-p3"]}
        onChange={(v) => set("gamut", v)}
      />
      <Toggle
        label="Emit variables"
        value={options.emitVariables}
        onChange={(v) => set("emitVariables", v)}
      />
      <Toggle label="Default" value={options.default} onChange={(v) => set("default", v)} />
      <ThemeGroups value={options.themeGroups} onChange={(v) => set("themeGroups", v)} />
      <SettingsGroup label="Files">
        <Choice
          label="Output strategy"
          value={options.outputStrategy}
          values={["partials", "single-file"]}
          onChange={(v) => set("outputStrategy", v)}
        />
        <Field label="Base file name">
          <TextInput
            value={options.baseFileName}
            onChange={(event) => set("baseFileName", event.target.value)}
          />
        </Field>
      </SettingsGroup>
    </>
  );
}
function TypeScriptSettings({
  options,
  set,
}: {
  options: TypeScriptExportOptions;
  set: <K extends keyof TypeScriptExportOptions>(key: K, value: TypeScriptExportOptions[K]) => void;
}) {
  const [shapes, setShapes] = useState<HTMLElement | null>(null);
  return (
    <>
      <Choice
        label="Color space"
        value={options.colorSpace}
        values={["as-authored", "hex", "rgb", "hsl", "oklch", "display-p3"]}
        onChange={(v) => set("colorSpace", v)}
      />
      <SettingsGroup label="Naming">
        <Choice
          label="Leading digits"
          value={options.leadingDigits}
          values={["quote", "prefix"]}
          onChange={(v) => set("leadingDigits", v)}
        />
        <Choice
          label="Key casing"
          value={options.keyCasing}
          values={["camelCase", "pascalCase", "kebab-case", "snake_case", "as-authored"]}
          onChange={(v) => set("keyCasing", v)}
        />
      </SettingsGroup>
      <div className="space-y-1.5">
        <span className="text-[13px] text-fg-muted">Shapes</span>
        <Button
          className="w-full justify-between"
          aria-label="Output shapes"
          aria-expanded={!!shapes}
          onClick={(event) => setShapes(shapes ? null : event.currentTarget)}
        >
          {pluralize(options.shapes.length, "option")}
          <ChevronDown size={14} />
        </Button>
      </div>
      <Popover anchor={shapes} open={!!shapes} onClose={() => setShapes(null)} width={240}>
        <div className="space-y-3 p-3">
          {(["nested", "flat"] as const).map((shape) => (
            <Checkbox
              key={shape}
              label={shape === "nested" ? "Nested objects" : "Flat token paths"}
              checked={options.shapes.includes(shape)}
              onChange={(checked) =>
                set(
                  "shapes",
                  checked ? [...options.shapes, shape] : options.shapes.filter((s) => s !== shape),
                )
              }
            />
          ))}
        </div>
      </Popover>
      <Choice
        label="Gamut"
        value={options.gamut}
        values={["auto", "srgb", "display-p3"]}
        onChange={(v) => set("gamut", v)}
      />
      <Choice
        label="Values"
        value={options.values}
        values={["css-strings", "native"]}
        onChange={(v) => set("values", v)}
      />
      <Toggle
        label="Include descriptions"
        value={options.includeDescriptions}
        onChange={(v) => set("includeDescriptions", v)}
      />
      <Toggle
        label="Numeric keys"
        value={options.numericKeys}
        onChange={(v) => set("numericKeys", v)}
      />
      <Toggle
        label="Include token types"
        value={options.includeTokenTypes}
        onChange={(v) => set("includeTokenTypes", v)}
      />
      <Choice
        label="Module format"
        value={options.moduleFormat}
        values={["dual", "esm", "commonjs"]}
        onChange={(v) => set("moduleFormat", v)}
      />
      <Toggle
        label="Emit declarations"
        value={options.emitDeclarations}
        onChange={(v) => set("emitDeclarations", v)}
      />
      <Toggle
        label="Emit package JSON"
        value={options.emitPackageJson}
        onChange={(v) => set("emitPackageJson", v)}
      />
      <ThemeGroups value={options.themeGroups} onChange={(v) => set("themeGroups", v)} />
      <SettingsGroup label="Files">
        <Choice
          label="Output strategy"
          value={options.outputStrategy}
          values={["by-type", "by-theme", "single-file"]}
          onChange={(v) => set("outputStrategy", v)}
        />
        {options.outputStrategy === "single-file" && (
          <Field label="Base file name">
            <TextInput
              value={options.baseFileName}
              onChange={(event) => set("baseFileName", event.target.value)}
            />
          </Field>
        )}
      </SettingsGroup>
    </>
  );
}

export function CodeExportEditor({
  format,
  configuration,
  onClose,
  onSave,
  onDelete,
}: {
  format: "scss" | "typescript";
  configuration?: ExportConfiguration;
  onClose: () => void;
  onSave: (configuration: ExportConfiguration) => boolean;
  onDelete: () => boolean;
}) {
  const { data, state, changes, remoteHead } = useStore();
  const { navigate } = useUI();
  const [id] = useState(() => configuration?.id ?? uid("export"));
  const [name, setName] = useState(configuration?.name ?? "");
  const [themeId, setThemeId] = useState(configuration?.themeId ?? "");
  const [scss, setScss] = useState(() => readScssOptions(configuration?.scss));
  const [ts, setTs] = useState(() => readTypeScriptOptions(configuration?.typescript));
  const options = format === "scss" ? scss : ts;
  const snapshot = JSON.stringify({ name, themeId, options });
  const [baseline, setBaseline] = useState(snapshot);
  const [savedOnce, setSavedOnce] = useState(!!configuration);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const dirty = snapshot !== baseline;
  const title = format === "scss" ? "SCSS Variables" : "TypeScript";
  const repository = state.settings.sync ? repositoryKey(state.settings.sync) : "local-workspace";
  const revision = changes.length ? "uncommitted" : remoteHead || "local";
  const output = useMemo(
    () =>
      format === "scss"
        ? scssExport(data, themeId, scss)
        : typescriptExport(data, themeId, ts, {
            branch: state.currentBranch,
            revision,
            repository,
          }),
    [data, themeId, scss, ts, format, state.currentBranch, revision, repository],
  );
  useEffect(() => {
    navigate({ exportEditorName: name || `New ${title}` });
  }, [name, title, navigate]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  function save() {
    if (!name.trim()) return;
    if (
      onSave({
        id,
        name: name.trim(),
        themeId,
        format,
        ...(format === "scss" ? { scss } : { typescript: ts }),
      })
    ) {
      setName(name.trim());
      setBaseline(JSON.stringify({ name: name.trim(), themeId, options }));
      setSavedOnce(true);
    }
  }
  return (
    <>
      <ExportWorkbench
        title={title}
        name={name}
        output={output}
        onBack={() => (dirty ? setConfirm("leave") : onClose())}
        header={
          <>
            <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
              <TextInput
                aria-label="Export name"
                placeholder="Export name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <span className="hidden shrink-0 rounded-full border border-line-strong bg-active px-2 py-1 text-xs sm:inline">
              {title}
            </span>
          </>
        }
        actions={
          <>
            <Button
              variant="primary"
              disabled={!name.trim() || (savedOnce && !dirty)}
              onClick={save}
            >
              {savedOnce ? "Save" : "Save export"}
            </Button>
            <IconButton
              label="Export options"
              onClick={(event) => setMenu(menu ? null : event.currentTarget)}
            >
              <MoreVertical size={17} />
            </IconButton>
          </>
        }
        settings={
          <div className="space-y-5">
            {format === "scss" ? (
              <ScssSettings
                options={scss}
                set={(key, value) => setScss((current) => ({ ...current, [key]: value }))}
              />
            ) : (
              <TypeScriptSettings
                options={ts}
                set={(key, value) => setTs((current) => ({ ...current, [key]: value }))}
              />
            )}
            <Field label="Preview scope">
              <ExportThemeChoice value={themeId} onChange={setThemeId} />
            </Field>
            <p className="text-xs leading-5 text-fg-dim">
              {changes.length
                ? "Includes your uncommitted changes. "
                : "Generated from the current workspace. "}
              Configurations are saved in this browser.
            </p>
          </div>
        }
      />
      <Popover anchor={menu} open={!!menu} onClose={() => setMenu(null)} align="end" width={210}>
        <div role="menu" className="p-1">
          <MenuItem
            onSelect={() => {
              if (format === "scss") setScss(structuredClone(DEFAULT_SCSS_OPTIONS));
              else setTs(structuredClone(DEFAULT_TS_OPTIONS));
              setThemeId("");
              setMenu(null);
            }}
          >
            Reset settings
          </MenuItem>
          {savedOnce && (
            <MenuItem
              danger
              icon={<Trash2 size={14} />}
              onSelect={() => {
                setMenu(null);
                setConfirm("delete");
              }}
            >
              Delete export
            </MenuItem>
          )}
        </div>
      </Popover>
      <Modal
        open={!!confirm}
        title={confirm === "delete" ? "Delete export?" : "Discard unsaved changes?"}
        onClose={() => setConfirm(null)}
        footer={
          <>
            <Button onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm === "delete" && !onDelete()) return;
                onClose();
              }}
            >
              {confirm === "delete" ? "Delete export" : "Discard changes"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg-muted">
          {confirm === "delete"
            ? "This removes the saved export configuration from this browser."
            : "Changes to this export configuration have not been saved."}
        </p>
      </Modal>
    </>
  );
}
