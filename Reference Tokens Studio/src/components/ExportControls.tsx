import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button, IconButton, TextInput } from "./ui";
import { cn } from "../lib/tokens";

export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-fg">
      {label}
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={value}
        onClick={() => onChange(!value)}
        className={cn(
          "flex h-6 w-11 shrink-0 items-center rounded-full p-1 transition-colors",
          value ? "bg-action" : "bg-line-strong",
        )}
      >
        <span
          className={cn(
            "size-4 rounded-full bg-white shadow-sm transition-transform",
            value && "translate-x-5",
          )}
        />
      </button>
    </label>
  );
}

export function SettingsGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[11px] font-medium uppercase tracking-wide text-fg-subtle">{label}</h2>
      <div className="ml-1 space-y-3 border-l border-line pl-3">{children}</div>
    </section>
  );
}

export function OptionalSetting({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string | null;
  placeholder: string;
  onChange: (value: string | null) => void;
}) {
  if (value === null)
    return (
      <div className="flex items-center justify-between text-sm">
        <span>{label}</span>
        <Button size="sm" onClick={() => onChange("")}>
          Add
        </Button>
      </div>
    );
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-sm" htmlFor={`css-${label}`}>
          {label}
        </label>
        <IconButton
          size="sm"
          label={`Remove ${label.toLowerCase()}`}
          onClick={() => onChange(null)}
        >
          <X size={13} />
        </IconButton>
      </div>
      <TextInput
        id={`css-${label}`}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
