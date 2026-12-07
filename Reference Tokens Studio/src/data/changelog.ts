import type { View } from "../state/ui";

interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  category: string;
  cover?: "workspace";
  description: string;
  highlights: { title: string; description: string }[];
  action?: { label: string; view: View };
}

// Curated platform updates, newest first. Keep individual token edits in Activity.
// Add a stable ID and an ISO calendar date when publishing a new announcement.
export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    id: "2026-12-07-export-workspace",
    date: "2026-12-07",
    title: "A closer look at every export",
    category: "Exports update",
    description:
      "Configure your code exports and inspect every generated file before downloading. CSS, SCSS and TypeScript now have dedicated editors, alongside file browsers for JSON and Figma variables.",
    highlights: [
      {
        title: "Configure and save.",
        description:
          "Choose naming, color formats, themes and output settings for CSS, SCSS and TypeScript. Save configurations in this browser and reopen them whenever you need an export.",
      },
      {
        title: "Preview the whole output.",
        description:
          "Browse generated files, copy the selected source, download a single file or get the complete ZIP. Settings and previews stay accessible on smaller screens.",
      },
      {
        title: "Inspect JSON and Figma variables.",
        description:
          "Browse authored token sets and DTCG theme files. Review Figma collections, variable counts, creation order and exclusions before importing with the internal plugin.",
      },
    ],
    action: { label: "Explore exports", view: "exports" },
  },
  {
    id: "2026-12-06-workspace-foundations",
    date: "2026-12-06",
    title: "A new home for your design tokens",
    category: "Workspace update",
    cover: "workspace",
    description:
      "The foundations of your team’s token workspace are here. Create and organise tokens, explore themes, and review changes before sharing them through GitLab.",
    highlights: [
      {
        title: "More ways to create.",
        description:
          "Work with 27 token types, from colours and spacing to typography, gradients and layered shadows. Edit values, extensions and raw JSON in a dedicated token drawer.",
      },
      {
        title: "GitLab, your way.",
        description:
          "Set up GitLab.com or a self-hosted instance with a familiar connection form. Choose a token file or folder, then review your changes before committing.",
      },
      {
        title: "A clearer view of activity.",
        description:
          "See who changed what and when in a compact activity table. Filter by event type, branch or user to find the updates that matter.",
      },
      {
        title: "A workspace that feels right.",
        description:
          "Choose light, dark or system appearance, with layouts that adapt from your desktop to smaller screens.",
      },
    ],
    action: { label: "Explore tokens", view: "tokens" },
  },
];
