import { useState } from "react";
import { Button, TextInput } from "./ui";
import { useStore } from "../state/store";
import { uid } from "../lib/tokens";
import type { ProjectData } from "../lib/types";
import { brandContext, resolveSemantic } from "../lib/resolve";

export function ModeControls({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const { data, edit } = useStore();
  const [adding, setAdding] = useState(false),
    [name, setName] = useState(""),
    [removing, setRemoving] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-sm">
      <label className="flex items-center gap-2">
        Appearance
        <select
          aria-label="Appearance mode"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setRemoving(false);
          }}
          className="rounded-lg border border-line-strong bg-canvas p-1.5"
        >
          <option value="">Base</option>
          {data.modes?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <Button onClick={() => setAdding(!adding)}>Add appearance</Button>
      {adding && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const id = uid("mode");
            edit(
              (d) => ({
                ...d,
                modes: [...(d.modes ?? []), { id, name: name.trim(), mappings: {} }],
              }),
              { kind: "edit", message: `Added appearance ${name.trim()}` },
            );
            onChange(id);
            setName("");
            setAdding(false);
          }}
        >
          <TextInput
            aria-label="Appearance name"
            placeholder="Dark, high contrast…"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            type="submit"
            disabled={!name.trim() || data.modes?.some((m) => m.name === name.trim())}
          >
            Add
          </Button>
        </form>
      )}
      {!!value &&
        (removing ? (
          <>
            <span>Remove this appearance and its overrides?</span>
            <Button
              variant="danger"
              onClick={() => {
                edit((d) => ({ ...d, modes: d.modes?.filter((m) => m.id !== value) }), {
                  kind: "edit",
                  message: "Removed appearance mode",
                });
                onChange("");
                setRemoving(false);
              }}
            >
              Remove
            </Button>
            <Button onClick={() => setRemoving(false)}>Cancel</Button>
          </>
        ) : (
          <Button onClick={() => setRemoving(true)}>Remove appearance…</Button>
        ))}
      <span className="text-fg-subtle">
        {value
          ? "Mappings override Base. Unchanged values inherit."
          : "Shared defaults for every appearance."}
      </span>
    </div>
  );
}

export function ThemePreview({ data }: { data: ProjectData }) {
  const [brandId, setBrand] = useState("");
  const brand = data.brands.find((b) => b.id === brandId) ?? data.brands[0];
  if (!brand) return null;
  const context = brandContext(data, brand);
  const get = (path: string, fallback: string) => {
    const token = data.semantic.find((t) => t.path === path);
    if (!token) return fallback;
    const r = resolveSemantic(data, context, brand, token);
    return typeof r.value === "string" ? r.value : fallback;
  };
  const background = get("color.background.default", "#fff"),
    text = get("color.text.default", "#111827"),
    muted = get("color.text.muted", "#64748b"),
    primary = get("color.interactive.primary.default", "#4f46e5"),
    onPrimary = get("color.text.on-primary", "#fff"),
    border = get("color.border.default", "#d1d5db"),
    radius = get("radius.control", "6px");
  return (
    <details className="shrink-0 border-b border-line">
      <summary className="cursor-pointer px-4 py-2 text-sm text-fg-muted">
        Component preview
      </summary>
      <div className="flex flex-wrap gap-4 px-4 pb-4">
        <label className="text-sm">
          Brand
          <select
            value={brand.id}
            onChange={(e) => setBrand(e.target.value)}
            className="ml-2 rounded border border-line-strong bg-canvas p-1"
          >
            {data.brands.map((b) => (
              <option value={b.id} key={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <p className="mt-2 max-w-56 text-xs text-fg-subtle">
            Uses the sample semantic names. Missing roles use preview defaults.
          </p>
        </label>
        <div
          className="flex-1 space-y-3 border p-5"
          style={{
            background,
            color: text,
            borderColor: border,
            borderRadius: get("radius.container", "12px"),
            fontFamily: get("font.family.body", "sans-serif"),
          }}
        >
          <h2 className="text-xl font-semibold">Make it yours</h2>
          <p style={{ color: muted }}>Your design decisions, applied to everyday components.</p>
          <label className="block text-sm">
            Project name
            <input
              placeholder="Design system"
              className="ml-3 border px-3 py-2"
              style={{ background, color: text, borderColor: border, borderRadius: radius }}
            />
          </label>
          <button
            className="px-4 py-2 text-sm"
            style={{ background: primary, color: onPrimary, borderRadius: radius }}
          >
            Create project
          </button>
        </div>
      </div>
    </details>
  );
}
