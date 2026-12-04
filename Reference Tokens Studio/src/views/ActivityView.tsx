import { useState } from "react";
import {
  ArrowDownToLine,
  Clock,
  Download,
  GitBranch,
  GitCommitHorizontal,
  Pencil,
  Settings2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import type { ActivityEntry, ActivityKind } from "../lib/types";
import { cn, relativeTime } from "../lib/tokens";
import { useStore } from "../state/store";
import { EmptyState, Segmented } from "../components/ui";

const KINDS: Record<ActivityKind, { label: string; icon: LucideIcon; className: string }> = {
  edit: { label: "Edits", icon: Pencil, className: "text-fg-muted" },
  commit: { label: "Commits", icon: GitCommitHorizontal, className: "text-sky-300" },
  pull: { label: "Pulls", icon: ArrowDownToLine, className: "text-pill-fg" },
  publish: { label: "Publishes", icon: Upload, className: "text-emerald-300" },
  export: { label: "Exports", icon: Download, className: "text-amber-200" },
  branch: { label: "Branches", icon: GitBranch, className: "text-sky-300" },
  settings: { label: "Settings", icon: Settings2, className: "text-fg-muted" },
};

const KIND_ORDER: ActivityKind[] = [
  "edit",
  "commit",
  "pull",
  "publish",
  "export",
  "branch",
  "settings",
];

function dayLabel(date: number, now: number): string {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return day.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export function ActivityView() {
  const { state } = useStore();
  const [kind, setKind] = useState<ActivityKind | "all">("all");
  const [scope, setScope] = useState<"all" | "current">("all");
  const now = Date.now();

  const inScope = state.activity.filter((e) => scope === "all" || e.branch === state.currentBranch);
  const entries = inScope.filter((e) => kind === "all" || e.kind === kind);
  const groups: [string, ActivityEntry[]][] = [];
  for (const entry of entries) {
    const label = dayLabel(entry.date, now);
    const last = groups[groups.length - 1];
    if (last && last[0] === label) last[1].push(entry);
    else groups.push([label, [entry]]);
  }
  const kinds = KIND_ORDER.filter((k) => inScope.some((e) => e.kind === k));

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[15px] text-fg">Activity</h1>
            <p className="mt-0.5 text-[13px] text-fg-subtle">
              Edits, commits, pulls, and publishes across this project.
            </p>
          </div>
          <Segmented
            label="Branch scope"
            value={scope}
            onChange={setScope}
            options={[
              { value: "all", label: "All branches" },
              { value: "current", label: state.currentBranch },
            ]}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by type">
          {(["all", ...kinds] as const).map((value) => {
            const count =
              value === "all" ? inScope.length : inScope.filter((e) => e.kind === value).length;
            const active = kind === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setKind(value)}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] transition-colors",
                  active
                    ? "border-[#3a3a3a] bg-active text-fg"
                    : "border-line-strong text-fg-subtle hover:text-fg",
                )}
              >
                {value === "all" ? "All" : KINDS[value].label}
                <span className="text-xs tabular-nums text-fg-dim">{count}</span>
              </button>
            );
          })}
        </div>

        {entries.length === 0 ? (
          <EmptyState icon={<Clock size={18} />} title="No activity yet">
            Nothing matches this filter on {scope === "all" ? "any branch" : state.currentBranch}.
          </EmptyState>
        ) : (
          groups.map(([label, items]) => (
            <section key={label} className="mt-6">
              <h2 className="mb-1 text-xs uppercase tracking-[0.04em] text-fg-subtle">{label}</h2>
              <ol>
                {items.map((entry) => {
                  const meta = KINDS[entry.kind];
                  const Icon = meta.icon;
                  return (
                    <li key={entry.id} className="relative flex gap-3 py-3">
                      <span
                        aria-hidden
                        className="absolute -bottom-3 left-[13.5px] top-10 w-px bg-line last:hidden"
                      />
                      <span className="relative z-10 grid size-7 shrink-0 place-items-center rounded-full border border-line-strong bg-sidebar">
                        <Icon size={14} className={meta.className} />
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <p className="text-[13px] leading-snug text-fg">{entry.message}</p>
                        {entry.detail && (
                          <p className="mt-0.5 text-xs leading-relaxed text-fg-subtle">
                            {entry.detail}
                          </p>
                        )}
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-fg-dim">
                          <span className="text-fg-subtle">{entry.actor}</span>
                          <span aria-hidden>·</span>
                          <span className="inline-flex items-center gap-1 font-mono">
                            <GitBranch size={11} />
                            {entry.branch}
                          </span>
                          <span aria-hidden>·</span>
                          <time
                            dateTime={new Date(entry.date).toISOString()}
                            title={new Date(entry.date).toLocaleString()}
                          >
                            {relativeTime(entry.date, now)}
                          </time>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
