import { ArrowRight } from "lucide-react";
import { CHANGELOG } from "../data/changelog";
import { useUI } from "../state/ui";
import { Button, Modal } from "./ui";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function WorkspaceCover() {
  return (
    <svg
      viewBox="0 0 640 280"
      aria-hidden="true"
      focusable="false"
      className="mb-6 block w-full rounded-lg"
    >
      <rect width="640" height="280" rx="10" fill="#c4b5fd" />
      <path d="M280 0H630a10 10 0 0 1 10 10v270H422Z" fill="#b29aef" />
      <circle cx="636" cy="20" r="134" fill="#a78bdf" />
      <g fill="#30204f" fontFamily="Inter, sans-serif">
        <text x="32" y="48" fontSize="13" fontWeight="500" letterSpacing="1.4">
          TOKENS PLATFORM
        </text>
        <text x="32" y="119" fontSize="38" fontWeight="600" letterSpacing="-1.5">
          One place.
        </text>
        <text x="32" y="163" fontSize="38" fontWeight="600" letterSpacing="-1.5">
          Every token.
        </text>
        <text x="32" y="220" fontSize="14">
          Create. Connect. Collaborate.
        </text>
      </g>
      <g transform="translate(328 50) rotate(-6 140 110)">
        <rect x="6" y="9" width="276" height="208" rx="14" fill="#30204f" opacity="0.16" />
        <rect width="276" height="208" rx="14" fill="#211c2d" stroke="#493c61" strokeWidth="2" />
        <g fontFamily="Inter, sans-serif" fontSize="12" fill="#f4efff">
          <rect x="18" y="19" width="22" height="22" rx="6" fill="#7152e5" />
          <path d="m24 30 5-5 5 5-5 5Z" fill="none" stroke="#fff" strokeWidth="1.5" />
          <text x="50" y="34" fontWeight="600">
            Design tokens
          </text>
          <text x="224" y="34" fill="#bcb1cf">
            27 types
          </text>
          <path d="M0 56H276M16 105H260M16 151H260" stroke="#3d334d" />
          <rect x="18" y="72" width="22" height="22" rx="6" fill="#bda3ff" />
          <text x="52" y="86">
            color.brand.primary
          </text>
          <text x="226" y="86" fill="#c4b5fd">
            Aa
          </text>
          <rect x="18" y="118" width="22" height="22" rx="6" fill="#a7e5ce" />
          <text x="52" y="132">
            color.surface.success
          </text>
          <text x="226" y="132" fill="#a7e5ce">
            Aa
          </text>
          <rect x="18" y="164" width="22" height="22" rx="6" fill="#f6d593" />
          <text x="52" y="178">
            color.surface.warning
          </text>
          <text x="226" y="178" fill="#f6d593">
            Aa
          </text>
        </g>
      </g>
    </svg>
  );
}

export function Changelog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate } = useUI();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={<span className="text-lg font-semibold">Changelog</span>}
      width={680}
      scrollable
    >
      <div className="divide-y divide-line">
        {CHANGELOG.map((entry) => (
          <article key={entry.id} className="py-8 first:pt-0 last:pb-2">
            {entry.cover === "workspace" && <WorkspaceCover />}
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
              <span className="rounded-full bg-accent-subtle px-2 py-1 font-medium text-accent-fg">
                {entry.category}
              </span>
              <time dateTime={entry.date} className="text-fg-muted">
                {dateFormatter.format(new Date(`${entry.date}T00:00:00Z`))}
              </time>
            </div>
            <h3 className="text-2xl font-semibold tracking-tight text-fg">{entry.title}</h3>
            <p className="mt-4 text-sm leading-6 text-fg-muted">{entry.description}</p>
            <h4 className="mb-3 mt-6 text-base font-semibold text-fg">What’s new</h4>
            <ul className="list-disc space-y-4 pl-5 text-sm leading-6 text-fg-muted marker:text-fg-dim">
              {entry.highlights.map((highlight) => (
                <li key={highlight.title} className="pl-1">
                  <strong className="font-semibold text-fg">{highlight.title}</strong>{" "}
                  {highlight.description}
                </li>
              ))}
            </ul>
            {entry.action && (
              <Button
                className="mt-6"
                onClick={() => {
                  navigate({ view: entry.action!.view, tokenId: null, intent: null });
                  onClose();
                }}
              >
                {entry.action.label}
                <ArrowRight size={14} />
              </Button>
            )}
          </article>
        ))}
      </div>
    </Modal>
  );
}
