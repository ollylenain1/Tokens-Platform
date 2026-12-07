import { useEffect, useId, useRef, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useAppearance } from "../state/appearance";
import { cn } from "../lib/tokens";
import { IconButton, Popover } from "./ui";

const options = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function AppearanceControl() {
  const { preference, appearance, saved, setPreference } = useAppearance();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const optionsRef = useRef<HTMLFieldSetElement>(null);
  const id = useId();
  useEffect(() => {
    if (!anchor) return;
    // The popover measures itself while hidden before showing its positioned content.
    const frame = requestAnimationFrame(() => {
      optionsRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [anchor]);
  const close = () => {
    anchor?.focus();
    setAnchor(null);
  };
  const Icon = preference === "system" ? Monitor : appearance === "dark" ? Moon : Sun;
  return (
    <>
      <IconButton
        label={`Platform appearance: ${preference}`}
        aria-expanded={!!anchor}
        aria-controls={anchor ? id : undefined}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        <Icon size={17} />
      </IconButton>
      <Popover anchor={anchor} open={!!anchor} onClose={close} align="end" width={232}>
        <fieldset ref={optionsRef} id={id} className="p-2">
          <legend className="px-2 pt-2 text-sm font-medium">Platform appearance</legend>
          {options.map(({ value, label, icon: OptionIcon }) => (
            <label
              key={value}
              className={cn(
                "relative mt-1 flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus",
                preference === value && "bg-selected text-accent-fg",
              )}
            >
              <input
                className="sr-only"
                type="radio"
                name={id}
                value={value}
                checked={preference === value}
                onChange={() => setPreference(value)}
              />
              <OptionIcon size={16} />
              <span className="flex-1">{label}</span>
              {preference === value && <Check size={15} />}
            </label>
          ))}
          <p className="px-2 pb-1 pt-3 text-xs leading-relaxed text-fg-subtle" role="status">
            {!saved
              ? "Applied for this session. Browser storage is unavailable."
              : preference === "system"
                ? `Follows your device. Currently ${appearance}.`
                : "Saved for this browser."}
          </p>
        </fieldset>
      </Popover>
    </>
  );
}
