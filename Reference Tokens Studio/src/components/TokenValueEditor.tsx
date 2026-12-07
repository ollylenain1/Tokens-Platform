import { useEffect, useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, IconButton, Select, TextArea, TextInput } from "./ui";
import { colorHex, validColor } from "../lib/colors";
import {
  COMPOSITE_FIELDS,
  defaultTokenValue,
  isAlias,
  STROKE_STYLES,
  TEXT_CASES,
  TEXT_DECORATIONS,
  TOKEN_CATALOG,
  TOKEN_TYPES,
  TYPE_LABELS,
  valueObject,
  type TokenType,
  type TokenValue,
} from "../lib/tokenCatalog";

export function TokenTypeSelect({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (type: TokenType) => void;
  id?: string;
}) {
  return (
    <Select
      id={id}
      aria-label="Token Type"
      value={value}
      onChange={(event) => onChange(event.target.value as TokenType)}
      className="h-10"
    >
      {!TOKEN_TYPES.includes(value as TokenType) && <option value={value}>{value} (custom)</option>}
      {TOKEN_TYPES.map((type) => (
        <option key={type} value={type}>
          {TYPE_LABELS[type]}
        </option>
      ))}
    </Select>
  );
}

/** Controlled text keeps invalid intermediate JSON visible without overwriting the last valid value. */
export function JsonValueInput({
  value,
  onChange,
  onError,
  label = "Value JSON",
  objectOnly = false,
}: {
  value: unknown;
  onChange: (value: TokenValue) => void;
  onError?: (error: string) => void;
  label?: string;
  objectOnly?: boolean;
}) {
  const [text, setText] = useState(JSON.stringify(value, null, 2));
  const [error, setError] = useState("");
  const previousValue = useRef(value);
  useEffect(() => {
    if (previousValue.current !== value) {
      previousValue.current = value;
      setText(JSON.stringify(value, null, 2));
      setError("");
      onError?.("");
    }
  }, [value, onError]);
  return (
    <div>
      <TextArea
        aria-label={label}
        rows={10}
        spellCheck={false}
        value={text}
        className="font-mono text-xs"
        onChange={(event) => {
          setText(event.target.value);
          try {
            const parsed: unknown = JSON.parse(event.target.value);
            if (parsed === null) throw new Error("A token value cannot be null.");
            if (objectOnly && !valueObject(parsed))
              throw new Error("Extensions must be a JSON object.");
            previousValue.current = parsed;
            setError("");
            onError?.("");
            onChange(parsed as TokenValue);
          } catch (e) {
            const message =
              e instanceof SyntaxError
                ? "Enter valid JSON. Put text and aliases in double quotes."
                : e instanceof Error
                  ? e.message
                  : "Invalid value.";
            setError(message);
            onError?.(message);
          }
        }}
      />
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function ScalarInput({
  type,
  value,
  onChange,
  label,
}: {
  type: TokenType;
  value: unknown;
  onChange: (value: TokenValue) => void;
  label: string;
}) {
  const id = useId();
  const display = Array.isArray(value)
    ? value.join(", ")
    : valueObject(value)
      ? JSON.stringify(value)
      : String(value ?? "");
  const choices =
    type === "strokeStyle"
      ? STROKE_STYLES
      : type === "textCase"
        ? TEXT_CASES
        : type === "textDecoration"
          ? TEXT_DECORATIONS
          : null;
  if (type === "boolean" && !isAlias(value))
    return (
      <Select
        aria-label={label}
        className="h-10"
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "true")}
      >
        <option value="true">True</option>
        <option value="false">False</option>
      </Select>
    );
  if (choices && !valueObject(value))
    return (
      <>
        <TextInput
          aria-label={label}
          list={id}
          className="h-10"
          value={display}
          onChange={(e) => onChange(e.target.value)}
        />
        <datalist id={id}>
          {choices.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
      </>
    );
  if (type === "cubicBezier" && Array.isArray(value))
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {["X1", "Y1", "X2", "Y2"].map((axis, index) => (
          <Field key={axis} label={axis}>
            <TextInput
              type="number"
              step="any"
              value={String(value[index] ?? "")}
              className="h-10"
              onChange={(e) =>
                onChange(
                  value.map((n, i) =>
                    i === index ? (e.target.value === "" ? "" : Number(e.target.value)) : n,
                  ),
                )
              }
            />
          </Field>
        ))}
      </div>
    );
  return (
    <div className="flex items-center rounded-lg border border-control-line bg-control focus-within:border-focus">
      {type === "color" && (
        <label
          className="relative ml-3 mr-1 size-6 shrink-0 overflow-hidden rounded-full border border-line-strong"
          style={{ backgroundColor: validColor(display) ? display : "transparent" }}
          title="Choose color"
        >
          <input
            id={id}
            aria-label="Choose color"
            type="color"
            value={validColor(display) ? colorHex(display).slice(0, 7) : "#000000"}
            onChange={(e) => {
              const alpha = validColor(display) ? colorHex(display).slice(7) : "ff";
              onChange(e.target.value + (alpha === "ff" ? "" : alpha));
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      )}
      <TextInput
        aria-label={label}
        value={display}
        onChange={(e) => onChange(e.target.value)}
        placeholder={TOKEN_CATALOG[type].example || "{token.reference}"}
        className="h-10 border-0 bg-transparent font-mono focus:border-transparent"
      />
    </div>
  );
}

export function TokenValueEditor({
  type,
  value,
  onChange,
  onError,
  references = [],
}: {
  type: TokenType;
  value: TokenValue;
  onChange: (value: TokenValue) => void;
  onError?: (error: string) => void;
  references?: string[];
}) {
  const [raw, setRaw] = useState(false);
  const composite =
    !!COMPOSITE_FIELDS[type] || type === "gradient" || type === "cubicBezier" || valueObject(value);
  const alias = isAlias(value) || (typeof value === "string" && value.startsWith("{"));
  const fields = COMPOSITE_FIELDS[type];
  const compositeFields = (item: Record<string, unknown>, change: (next: TokenValue) => void) => (
    <div className="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2">
      {Object.entries(fields ?? {}).map(([key, kind]) => (
        <Field
          key={key}
          label={key.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase())}
        >
          <ScalarInput
            type={kind}
            value={item[key]}
            label={key}
            onChange={(next) => change({ ...item, [key]: next })}
          />
        </Field>
      ))}
      {type === "shadow" && (
        <Field label="Shadow placement">
          <Select
            value={item.inset === true ? "inset" : "outer"}
            onChange={(e) => change({ ...item, inset: e.target.value === "inset" })}
          >
            <option value="outer">Outer</option>
            <option value="inset">Inner</option>
          </Select>
        </Field>
      )}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-sm font-medium">
          Value <span className="text-danger">*</span>
        </label>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant={!alias && !raw ? "secondary" : "ghost"}
            onClick={() => {
              if (alias) onChange(defaultTokenValue(type));
              setRaw(false);
              onError?.("");
            }}
          >
            Value
          </Button>
          <Button
            size="sm"
            variant={alias && !raw ? "secondary" : "ghost"}
            onClick={() => {
              if (!alias) onChange("{");
              setRaw(false);
              onError?.("");
            }}
          >
            Reference
          </Button>
          {composite && (
            <Button size="sm" variant={raw ? "secondary" : "ghost"} onClick={() => setRaw(true)}>
              JSON
            </Button>
          )}
        </div>
      </div>
      {raw ? (
        <JsonValueInput key={type} value={value} onChange={onChange} onError={onError} />
      ) : alias ? (
        <>
          <TextInput
            aria-label="Token reference"
            className="h-10 font-mono"
            placeholder="{color.primary}"
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          />
          {references.length > 0 && (
            <Select
              aria-label="Choose a reference"
              value=""
              onChange={(e) => onChange(`{${e.target.value}}`)}
            >
              <option value="">Choose a compatible token…</option>
              {references.map((path) => (
                <option key={path}>{path}</option>
              ))}
            </Select>
          )}
        </>
      ) : type === "gradient" && Array.isArray(value) ? (
        <div className="space-y-3">
          {value.map((stop, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-line p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-fg-muted">Stop {i + 1}</span>
                <IconButton
                  label={`Remove stop ${i + 1}`}
                  disabled={value.length <= 2}
                  onClick={() => onChange(value.filter((_, index) => index !== i))}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
              {valueObject(stop) ? (
                <>
                  <ScalarInput
                    type="color"
                    label={`Stop ${i + 1} color`}
                    value={stop.color}
                    onChange={(next) =>
                      onChange(
                        value.map((item, index) => (index === i ? { ...stop, color: next } : item)),
                      )
                    }
                  />
                  <Field label="Position (0–1)">
                    <TextInput
                      type="number"
                      step="0.01"
                      min="0"
                      max="1"
                      value={String(stop.position ?? "")}
                      onChange={(e) =>
                        onChange(
                          value.map((item, index) =>
                            index === i
                              ? {
                                  ...stop,
                                  position: e.target.value === "" ? "" : Number(e.target.value),
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </Field>
                </>
              ) : (
                <ScalarInput
                  type="gradient"
                  label={`Stop ${i + 1} reference`}
                  value={stop}
                  onChange={(next) =>
                    onChange(value.map((item, index) => (index === i ? next : item)))
                  }
                />
              )}
            </div>
          ))}
          <Button onClick={() => onChange([...value, { color: "#ffffff", position: 1 }])}>
            <Plus size={14} />
            Add stop
          </Button>
        </div>
      ) : type === "shadow" && Array.isArray(value) ? (
        <div className="space-y-3">
          {value.map((layer, i) => (
            <div key={i} className="rounded-lg border border-line p-3">
              <div className="mb-2 flex justify-between">
                <span className="text-xs text-fg-muted">Layer {i + 1}</span>
                <IconButton
                  label={`Remove layer ${i + 1}`}
                  disabled={value.length < 2}
                  onClick={() => onChange(value.filter((_, index) => index !== i))}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
              {valueObject(layer) ? (
                compositeFields(layer, (next) =>
                  onChange(value.map((item, index) => (index === i ? next : item))),
                )
              ) : (
                <ScalarInput
                  type="shadow"
                  label={`Layer ${i + 1} reference`}
                  value={layer}
                  onChange={(next) =>
                    onChange(value.map((item, index) => (index === i ? next : item)))
                  }
                />
              )}
            </div>
          ))}
          <Button onClick={() => onChange([...value, defaultTokenValue("shadow")])}>
            <Plus size={14} />
            Add layer
          </Button>
        </div>
      ) : fields && valueObject(value) ? (
        <>
          {compositeFields(value, onChange)}
          {type === "shadow" && (
            <Button onClick={() => onChange([value, defaultTokenValue("shadow")])}>
              <Plus size={14} />
              Add layer
            </Button>
          )}
        </>
      ) : valueObject(value) ? (
        <JsonValueInput value={value} onChange={onChange} onError={onError} />
      ) : (
        <ScalarInput type={type} value={value} onChange={onChange} label="Token value" />
      )}
      <p className="text-xs leading-relaxed text-fg-subtle">
        Use a value or a reference such as {"{color.primary}"}. Composite fields also accept
        references.
      </p>
    </div>
  );
}

export function TokenTabs({ value, onChange }: { value: string; onChange: (tab: string) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Token details"
      className="flex shrink-0 gap-5 overflow-x-auto border-b border-line px-6"
    >
      {["Token", "Extensions", "Raw"].map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={value === tab}
          tabIndex={value === tab ? 0 : -1}
          onKeyDown={(event) => {
            const tabs = ["Token", "Extensions", "Raw"];
            const index = tabs.indexOf(tab);
            const next =
              event.key === "ArrowRight"
                ? (index + 1) % tabs.length
                : event.key === "ArrowLeft"
                  ? (index + tabs.length - 1) % tabs.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? tabs.length - 1
                      : -1;
            if (next < 0) return;
            event.preventDefault();
            onChange(tabs[next]);
            (
              event.currentTarget.parentElement?.querySelectorAll('[role="tab"]')[
                next
              ] as HTMLButtonElement
            )?.focus();
          }}
          onClick={() => onChange(tab)}
          className={`shrink-0 border-b-2 py-3 text-sm ${value === tab ? "border-focus text-fg" : "border-transparent text-fg-muted hover:text-fg"}`}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
