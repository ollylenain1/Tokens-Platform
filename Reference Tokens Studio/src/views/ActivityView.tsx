import { useState, type ReactNode } from "react";
import { ChevronDown, Clock, GitBranch, ListFilter, UserRound } from "lucide-react";
import type { ActivityEntry, ActivityKind } from "../lib/types";
import { cn } from "../lib/tokens";
import { useStore } from "../state/store";
import { Button, EmptyState } from "../components/ui";

const KINDS: Record<ActivityKind, { label: string; className: string }> = {
  edit: { label: "Edit", className: "bg-warning-subtle text-warning" },
  commit: { label: "Commit", className: "bg-info/15 text-info" },
  pull: { label: "Pull", className: "bg-accent-subtle text-accent-fg" },
  publish: { label: "Publish", className: "bg-success-subtle text-success" },
  export: { label: "Export", className: "bg-success-subtle text-success" },
  branch: { label: "Branch", className: "bg-accent-subtle text-accent-fg" },
  settings: { label: "Settings", className: "bg-active text-fg-muted" },
};

function ActivityFilter({
  label,
  value,
  onChange,
  icon,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative min-w-0 last:col-span-2 sm:w-40">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-subtle">
        {icon}
      </span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full appearance-none truncate rounded-lg border border-control-line bg-control pl-8 pr-8 text-sm text-fg outline-none transition-colors hover:border-line-hover focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus/30"
      >
        {children}
      </select>
      <ChevronDown
        size={15}
        aria-hidden
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-subtle"
      />
    </div>
  );
}

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase() || "?"
  );
}

export function ActivityLog({ activity }: { activity: ActivityEntry[] }) {
  const [kind, setKind] = useState("");
  const [branch, setBranch] = useState("");
  const [actor, setActor] = useState("");
  const entries = activity
    .filter(
      (entry) =>
        (!kind || entry.kind === kind) &&
        (!branch || entry.branch === branch) &&
        (!actor || entry.actor === actor),
    )
    .sort((a, b) => b.date - a.date);
  const branches = [...new Set(activity.map((entry) => entry.branch))].sort();
  const actors = [...new Set(activity.map((entry) => entry.actor))].sort();
  const filtered = !!(kind || branch || actor);
  function clearFilters() {
    setKind("");
    setBranch("");
    setActor("");
  }

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[816px] px-4 pb-12 pt-7 sm:px-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Activity</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
            Token, theme and workspace changes across all branches.
          </p>
        </header>
        <div className="mb-3 mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex items-center gap-2">
            <p role="status" className="whitespace-nowrap text-sm tabular-nums text-fg">
              {entries.length} {entries.length === 1 ? "item" : "items"}
            </p>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </div>
          <div
            className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto"
            role="group"
            aria-label="Activity filters"
          >
            <ActivityFilter
              label="Filter activity by type"
              value={kind}
              onChange={setKind}
              icon={<ListFilter size={16} aria-hidden />}
            >
              <option value="">All types</option>
              {Object.entries(KINDS).map(([value, meta]) => (
                <option key={value} value={value}>
                  {meta.label}
                </option>
              ))}
            </ActivityFilter>
            <ActivityFilter
              label="Filter activity by branch"
              value={branch}
              onChange={setBranch}
              icon={<GitBranch size={16} aria-hidden />}
            >
              <option value="">All branches</option>
              {branches.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </ActivityFilter>
            <ActivityFilter
              label="Filter activity by user"
              value={actor}
              onChange={setActor}
              icon={<UserRound size={16} aria-hidden />}
            >
              <option value="">All users</option>
              {actors.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </ActivityFilter>
          </div>
        </div>
        <div
          className="overflow-x-auto rounded-t-lg focus-visible:outline-2 focus-visible:outline-focus"
          role="region"
          aria-label="Activity records"
          tabIndex={0}
        >
          <table className="w-full min-w-[768px] table-fixed border-collapse text-left text-sm">
            <caption className="sr-only">Project activity, newest first. Dates are in UTC.</caption>
            <thead className="bg-table-header text-xs uppercase text-fg-muted">
              <tr>
                <th scope="col" className="w-[152px] px-2 py-3 font-medium">
                  Date (UTC)
                </th>
                <th scope="col" className="w-[140px] px-2 py-3 font-medium">
                  User
                </th>
                <th scope="col" className="px-2 py-3 font-medium">
                  Event
                </th>
                <th scope="col" className="w-24 px-2 py-3 font-medium">
                  Type
                </th>
                <th scope="col" className="w-24 px-2 py-3 font-medium">
                  Branch
                </th>
                <th scope="col" className="w-[72px] px-2 py-3 font-medium">
                  Client
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => {
                const meta = KINDS[entry.kind];
                const timestamp = new Date(entry.date).toISOString();
                return (
                  <tr
                    key={entry.id}
                    className="border-b border-line align-top transition-colors hover:bg-hover/50"
                  >
                    <td className="px-2 py-2.5 text-fg-muted">
                      <time
                        dateTime={timestamp}
                        title={timestamp}
                        className="whitespace-nowrap tabular-nums"
                      >
                        {timestamp.slice(0, 16).replace("T", " ")}
                      </time>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex min-w-0 items-center gap-1.5" title={entry.actor}>
                        <span
                          aria-hidden
                          className="grid size-5 shrink-0 place-items-center rounded-full bg-accent-subtle text-[9px] font-semibold text-accent-fg"
                        >
                          {initials(entry.actor)}
                        </span>
                        <span className="truncate">{entry.actor}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <p className="break-words leading-5">{entry.message}</p>
                      {entry.detail && (
                        <p className="mt-1 break-words leading-5 text-fg-muted">{entry.detail}</p>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      <span
                        className={cn(
                          "inline-flex max-w-full rounded-full px-2 py-0.5 text-xs font-semibold",
                          meta.className,
                        )}
                      >
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-fg-muted">
                      <span className="block truncate" title={entry.branch}>
                        {entry.branch}
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="inline-flex rounded-full bg-active px-2 py-0.5 text-xs font-semibold text-fg">
                        Web
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!entries.length && (
          <div className="border-b border-line">
            <EmptyState
              icon={<Clock size={20} />}
              title={filtered ? "No matching activity" : "No activity yet"}
            >
              {filtered
                ? "Try another type, branch or user, or clear the filters."
                : "Your token edits, theme changes and repository actions will appear here."}
            </EmptyState>
          </div>
        )}
      </div>
    </div>
  );
}

export function ActivityView() {
  const { state } = useStore();
  return <ActivityLog activity={state.activity} />;
}
