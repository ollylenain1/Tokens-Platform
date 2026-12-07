import { isShadowValue } from "../lib/tokens";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  Folder,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";
import type { ShadowValue, TokenType, TokenValue } from "../lib/types";
import type { Resolution } from "../lib/resolve";
import { cn, formatValue, shadowToCss } from "../lib/tokens";
import { useUI } from "../state/ui";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-40",
        size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-8 px-3 text-sm",
        variant === "primary" && "bg-action text-on-action hover:bg-action-hover",
        variant === "secondary" &&
          "border border-control-line bg-control text-fg hover:border-line-hover hover:bg-hover",
        variant === "ghost" && "text-fg-muted hover:bg-hover hover:text-fg",
        variant === "danger" &&
          "border border-danger-line bg-danger-subtle text-danger hover:bg-danger-hover",
        className,
      )}
      {...props}
    />
  );
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: "sm" | "md";
};

export function IconButton({
  label,
  size = "md",
  className,
  type = "button",
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-md text-fg-muted transition-colors hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40",
        size === "sm" ? "size-6" : "size-7",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid h-5 min-w-5 place-items-center rounded bg-active px-1 font-sans text-[11px] text-fg-subtle">
      {children}
    </kbd>
  );
}

export function Swatch({
  color,
  size = 16,
  className,
}: {
  color: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 rounded-full shadow-swatch", className)}
      style={{ width: size, height: size, backgroundColor: color }}
    />
  );
}

export function ShadowSwatch({ shadow, size = 18 }: { shadow: ShadowValue; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-[5px] bg-specimen"
      style={{ width: size, height: size }}
    >
      <span
        className="rounded-[2px] bg-specimen-raised"
        style={{
          width: Math.round(size * 0.5),
          height: Math.round(size * 0.5),
          boxShadow: shadowToCss(shadow),
        }}
      />
    </span>
  );
}

export function ValuePreview({
  type,
  value,
  size = 16,
}: {
  type: TokenType | null;
  value: TokenValue | null;
  size?: number;
}) {
  if (value == null || type == null) return null;
  if (type === "color" && typeof value === "string") return <Swatch color={value} size={size} />;
  if (type === "shadow" && isShadowValue(value))
    return <ShadowSwatch shadow={value} size={size + 2} />;
  return null;
}

export function RefPill({
  children,
  tone = "default",
  className,
  title,
}: {
  children: ReactNode;
  tone?: "default" | "error" | "muted";
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-block h-[22px] max-w-full truncate rounded-md border px-1.5 align-middle font-mono text-xs leading-5",
        tone === "default" && "border-accent-line bg-accent-subtle text-accent-fg",
        tone === "error" && "border-danger-line bg-danger-subtle text-danger",
        tone === "muted" && "border-dashed border-line-strong text-fg-dim",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function CountBadge({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "danger" | "accent";
}) {
  return (
    <span
      className={cn(
        "inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[11px] tabular-nums",
        tone === "default" && "bg-active text-fg-subtle",
        tone === "danger" && "bg-danger-subtle text-danger",
        tone === "accent" && "bg-accent-subtle text-accent-fg",
      )}
    >
      {children}
    </span>
  );
}

export function Avatar({
  initials,
  size = 24,
  className,
}: {
  initials: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center rounded-full bg-accent-subtle font-medium text-accent-fg",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials}
    </span>
  );
}

export const inputClass =
  "h-8 w-full rounded-lg border border-line-strong bg-sunken px-2.5 text-[13px] text-fg outline-none transition-colors placeholder:text-fg-dim focus:border-focus focus-visible:outline-none disabled:opacity-50";

/** Sticky header cell used by the dense token tables. */
export const thClass =
  "sticky top-0 z-20 h-9 border-b border-line bg-table-header px-3 text-left text-xs font-normal uppercase tracking-[0.02em] text-fg-muted";

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-medium text-fg-muted">{label}</span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-xs text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs leading-relaxed text-fg-subtle">{hint}</span>
      ) : null}
    </label>
  );
}

export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, className)} />;
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(inputClass, "h-auto min-h-[68px] resize-y py-2 leading-relaxed", className)}
    />
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn("relative", className)}>
      <select {...props} className={cn(inputClass, "appearance-none pr-8")}>
        {children}
      </select>
      <ChevronDown
        size={14}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-subtle"
      />
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-fg">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-3.5 shrink-0 accent-focus"
      />
      <span>
        <span className="block">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs leading-relaxed text-fg-subtle">{description}</span>
        )}
      </span>
    </label>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search",
  className,
  inputRef,
  onKeyDown,
  autoFocus,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  autoFocus?: boolean;
  label?: string;
}) {
  return (
    <label
      className={cn(
        "flex h-8 items-center gap-2 rounded-lg border border-line-strong bg-sunken px-2.5 text-fg-subtle transition-colors focus-within:border-focus",
        className,
      )}
    >
      <Search size={14} className="shrink-0" />
      <input
        ref={inputRef}
        value={value}
        autoFocus={autoFocus}
        aria-label={label ?? placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-dim focus-visible:outline-none"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="text-fg-subtle hover:text-fg"
        >
          <X size={13} />
        </button>
      )}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  full,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  className?: string;
  full?: boolean;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "rounded-lg border border-line-strong bg-sunken p-0.5",
        full ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-7 whitespace-nowrap rounded-md px-2.5 text-[13px] transition-colors",
            full && "flex-1",
            option.value === value ? "bg-active text-fg" : "text-fg-subtle hover:text-fg",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 480,
  presentation = "modal",
  tabs,
  scrollable = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  presentation?: "modal" | "drawer";
  tabs?: ReactNode;
  scrollable?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useLayoutEffect(() => {
    if (!open || !dialogRef.current) return;
    const dialog = dialogRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById("root");
    const wasInert = root?.inert ?? false;
    const overflow = document.body.style.overflow;
    if (root) root.inert = true;
    document.body.style.overflow = "hidden";
    const controls = () =>
      [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
        ),
      ].filter((el) => el.getClientRects().length > 0);
    if (!dialog.contains(document.activeElement)) (controls()[0] ?? dialog).focus();
    const onKey = (event: KeyboardEvent) => {
      if (
        Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).slice(-1)[0] !==
        dialog
      )
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
      if (event.key === "Tab") {
        const elements = controls(),
          first = elements[0],
          last = elements[elements.length - 1];
        if (!first) {
          event.preventDefault();
          dialog.focus();
        } else if (
          event.shiftKey &&
          (document.activeElement === first || !dialog.contains(document.activeElement))
        ) {
          event.preventDefault();
          last.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last || !dialog.contains(document.activeElement))
        ) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (root) root.inert = wasInert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className={
        presentation === "drawer"
          ? "fixed inset-0 z-50 flex justify-end bg-overlay p-0 sm:p-2 animate-fade"
          : scrollable
            ? "fixed inset-0 z-50 flex items-center justify-center bg-overlay px-4 py-6 animate-fade"
            : "fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-overlay p-4 pt-[8vh] animate-fade"
      }
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={
          presentation === "drawer"
            ? "flex h-full w-full min-w-0 flex-col border border-line-strong bg-sidebar shadow-dialog sm:rounded-xl animate-drawer-right"
            : scrollable
              ? "flex max-h-[calc(100dvh-3rem)] w-full min-w-0 flex-col overflow-hidden rounded-xl border border-line-strong bg-sidebar shadow-dialog animate-pop"
              : "w-full rounded-xl border border-line-strong bg-sidebar shadow-dialog animate-pop"
        }
        style={{ maxWidth: width }}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2
              id={titleId}
              className={
                presentation === "drawer"
                  ? "text-xl font-semibold text-fg"
                  : "text-[15px] font-medium text-fg"
              }
            >
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-[13px] leading-relaxed text-fg-subtle">{description}</p>
            )}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-1.5 -mt-1">
            <X size={16} />
          </IconButton>
        </div>
        {tabs}
        <div
          className={
            presentation === "drawer"
              ? "min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6"
              : scrollable
                ? "min-h-0 flex-1 overflow-y-auto px-5 py-5"
                : "px-5 py-4"
          }
        >
          {children}
        </div>
        {footer && (
          <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Popover({
  anchor,
  open,
  onClose,
  children,
  width = 280,
  align = "start",
  className,
}: {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  align?: "start" | "end";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    const update = () => {
      const rect = anchor.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const w = Math.min(width, viewportWidth - 16);
      const preferred = align === "end" ? rect.right - w : rect.left;
      const left = Math.max(8, Math.min(preferred, viewportWidth - w - 8));
      const below = viewportHeight - rect.bottom - 8;
      const above = rect.top - 8;
      const placeBelow = below >= 260 || below >= above;
      const maxHeight = Math.max(160, Math.min(460, placeBelow ? below : above));
      setStyle(
        placeBelow
          ? { left, top: rect.bottom + 4, width: w, maxHeight }
          : { left, bottom: viewportHeight - rect.top + 4, width: w, maxHeight },
      );
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, anchor, width, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchor?.contains(target)) return;
      onCloseRef.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, anchor]);

  if (!open || !anchor) return null;
  return createPortal(
    <div
      ref={ref}
      className={cn(
        "fixed z-[60] flex flex-col overflow-hidden rounded-lg border border-line-strong bg-sidebar shadow-popover animate-pop",
        className,
      )}
      style={style}
    >
      {children}
    </div>,
    document.body,
  );
}

export function Menu({
  anchor,
  onClose,
  children,
  width = 220,
  align = "start",
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  align?: "start" | "end";
}) {
  return (
    <Popover anchor={anchor} open={!!anchor} onClose={onClose} width={width} align={align}>
      <div role="menu" className="overflow-y-auto p-1">
        {children}
      </div>
    </Popover>
  );
}

export function MenuItem({
  icon,
  children,
  onSelect,
  danger,
  disabled,
  hint,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors disabled:pointer-events-none disabled:opacity-40",
        danger ? "text-danger hover:bg-danger-hover" : "text-fg-nav hover:bg-hover hover:text-fg",
      )}
    >
      {icon && (
        <span
          className={cn(
            "grid size-4 place-items-center",
            danger ? "text-danger" : "text-fg-subtle",
          )}
        >
          {icon}
        </span>
      )}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="text-xs text-fg-dim">{hint}</span>}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2 pb-1 pt-1.5 text-[11px] uppercase tracking-[0.04em] text-fg-dim">
      {children}
    </div>
  );
}

export function SidePanel({
  open,
  onClose,
  children,
  width = 210,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  label: string;
}) {
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-overlay lg:hidden" onClick={onClose} aria-hidden />
      )}
      <aside
        aria-label={label}
        className={cn(
          "min-h-0 shrink-0 flex-col border-r border-line bg-canvas",
          open
            ? "fixed inset-y-0 left-0 z-40 flex shadow-drawer lg:static lg:z-auto lg:shadow-none"
            : "hidden lg:flex",
        )}
        style={{ width }}
      >
        {children}
      </aside>
    </>
  );
}

export function PanelHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between pl-4 pr-2">
      <span className="text-xs uppercase tracking-[0.04em] text-fg-nav">{title}</span>
      {action}
    </div>
  );
}

export function TreeGroup({
  label,
  color,
  count,
  active,
  onClick,
  children,
}: {
  label: string;
  color?: string;
  count?: number;
  active?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const content = (
    <>
      <Folder size={16} fill="currentColor" strokeWidth={1.25} className="shrink-0 text-fg-nav" />
      <span className="flex-1 truncate text-left">{label}</span>
      {color && (
        <span className="size-2 shrink-0 rounded-[2px]" style={{ backgroundColor: color }} />
      )}
      {count !== undefined && <CountBadge>{count}</CountBadge>}
    </>
  );
  const rowClass = cn(
    "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm transition-colors",
    active ? "bg-raised text-fg" : "text-fg-muted",
  );
  return (
    <div className="mb-1">
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(rowClass, !active && "hover:bg-hover hover:text-fg")}
        >
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
      {children && (
        <div className="relative">
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-[13px] left-[14px] top-0 w-1.5 rounded-bl-[5px] border-b border-l border-line-strong"
          />
          {children}
        </div>
      )}
    </div>
  );
}

export function TreeItem({
  children,
  active,
  onClick,
  trailing,
  title,
}: {
  children: ReactNode;
  active?: boolean;
  onClick: () => void;
  trailing?: ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={cn(
        "relative z-10 flex h-8 w-full items-center gap-2 rounded-md pl-[22px] pr-2 text-left text-sm transition-colors",
        active ? "bg-raised font-medium text-fg" : "text-fg-muted hover:bg-hover hover:text-fg",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </button>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-3 grid size-10 place-items-center rounded-xl border border-line-strong bg-sidebar text-fg-subtle">
        {icon}
      </div>
      <div className="text-sm font-medium text-fg">{title}</div>
      {children && (
        <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-fg-subtle">{children}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ResolutionChain({
  resolution,
  className,
}: {
  resolution: Resolution;
  className?: string;
}) {
  const last = resolution.chain.length - 1;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-1 gap-y-0.5 font-mono text-[11px] leading-5 text-fg-subtle",
        className,
      )}
    >
      {resolution.chain.map((path, index) => (
        <Fragment key={`${path}-${index}`}>
          {index > 0 && <ArrowRight size={11} className="shrink-0 text-fg-dim" />}
          <span
            className={cn(
              index === 0 && "text-fg-muted",
              resolution.error && index === last && index > 0 && "text-danger",
            )}
          >
            {path}
          </span>
        </Fragment>
      ))}
      {resolution.value != null && !resolution.error && (
        <>
          <ArrowRight size={11} className="shrink-0 text-fg-dim" />
          <span className="inline-flex items-center gap-1 text-fg">
            <ValuePreview type={resolution.type} value={resolution.value} size={10} />
            {formatValue(resolution.value)}
          </span>
        </>
      )}
    </div>
  );
}

export function Toaster() {
  const { toasts, dismissToast } = useUI();
  return createPortal(
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 left-1/2 z-[70] flex w-[min(92vw,440px)] -translate-x-1/2 flex-col items-center gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-lg border border-line-strong bg-raised px-3.5 py-2.5 text-[13px] text-fg shadow-toast animate-toast"
        >
          {toast.tone === "error" ? (
            <TriangleAlert size={15} className="shrink-0 text-danger" />
          ) : (
            <CircleCheck
              size={15}
              className={cn(
                "shrink-0",
                toast.tone === "success" ? "text-success" : "text-fg-muted",
              )}
            />
          )}
          <span className="min-w-0">{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.id)}
            className="ml-1 shrink-0 text-fg-dim hover:text-fg"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
