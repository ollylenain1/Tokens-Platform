# Tokens Platform

A static React application for creating, reviewing and delivering design tokens held in a GitLab repository. There is no token backend or database. Repository accounts, permissions, branch protection and merge requests govern shared changes.

This delivery establishes the platform foundation. Live Figma setup and the team pilot are later phases. The app, exports and plugin scaffold build without a Figma file link or plugin ID. The pilot steps below document the checks still needed before wider team use.

## Run locally

Use Node.js 22.12 or newer in the Node 22 release line.

```sh
npm ci
npm run dev
```

The preview runs at `http://127.0.0.1:4173`. `npm run check` runs TypeScript checks, automated tests, and production builds. `npm run build` produces the static app in `dist/`, Figma plugin code in `figma-plugin/code.js`, and a standalone validator in `dist-tools/validate-workspace.mjs`.

Deploy `dist/` to your team's HTTPS static hosting. The preview server is a development tool; the deployed app calls the selected provider directly and requires no application server. Do not add repository credentials to build environment variables or the static bundle.

## Token workspace

The workspace opens on **All tokens**, with project navigation, a token-set tree, and a compact table of names, types, authored values, resolved values, descriptions and source sets. Counts reflect the current workspace. **Preview theme** resolves semantic tokens using the selected brand's Base appearance; use Themes for other appearance modes.

Use the toolbar to search, filter, import or create tokens. Creating from All tokens opens the token drawer directly, with a destination-set selector. Row actions open the same drawer for editing, while checkbox selections support bulk lifecycle changes across sets. The validation badge opens the actual issues with links to review them. The same file-tree and table treatment is used in Repository tokens, where edits stay scoped to each token's source file. On narrow screens, navigation opens in drawers and tables scroll horizontally.

## Changelog

Open **Changelog** near the bottom of the sidebar, or search for it in Quick actions, to read major platform updates. Announcements open in a scrollable dialog without leaving the current view. Activity remains the history of individual workspace changes.

Maintain announcements in `src/data/changelog.ts`, newest first. Each entry has a stable ID, ISO date, title, category, summary and highlights; a cover illustration and a link to an existing app view are optional. Add entries for shipped features rather than planned work.

## Themes and exports

Themes uses two groups in the left sidebar: **brand** compares each brand's Base mappings, and **mode** compares Base with appearance overrides for the selected brand. Choose a brand above the mode table to change the comparison context. Click a value to edit its reference; **Use Base mapping** removes an override. The column menu holds option editing, token-set ordering and deletion. **Add option** creates an option in the current group. The main page is limited to group navigation and the comparison table.

Exports opens on **Your exports**, **Create new**, and **Other exports**. CSS Variables, SCSS Variables and TypeScript each open a full-page editor with format settings, a file tree and a live source preview. Configurations contain the name, format, theme scope and format-specific settings; they are saved in this browser per workspace/repository, not pushed to GitLab. Reopen a card to update or remove it. Older saved configurations receive default settings when reopened.

The CSS editor supports color space and gamut conversion, class/data-attribute/root selectors, variable prefix/casing/separator, CSS layers, source/description/deprecation comments, asset base URLs and minification. Aliases stay as `var(...)` references, including typed composite members. Each file contains a complete brand/appearance combination and its primitives. Files are grouped by brand, for example `northstar/base.css` and `northstar/dark.css`. The default selectors are `.brand\:northstar` and `.brand\:northstar.mode\:dark`; apply the HTML classes `brand:northstar` and `mode:dark` to select the latter. Root strategy files are alternatives: load the file for the appearance you need. Copy or download the selected file, or download all files as ZIP. Invalid themes report problems and block the complete ZIP; valid theme files remain available individually. Existing CSS configurations gain the new default settings when reopened.

SCSS exports resolved Sass variables and nested token maps. Configure color space/gamut, naming, variable emission and `!default`, theme groups and partials versus a combined file. Partials include `_functions.scss` and `index.scss` with [Sass `@forward`](https://sass-lang.com/documentation/at-rules/forward/) exports. For example, `@use "index" as ds` exposes `ds.$northstar-base-tokens` and `ds.token(ds.$northstar-base-tokens, "color", "gray", "900")`. Use Dart Sass for the module syntax. Prefixes are used literally, so include a trailing dash or underscore when wanted.

TypeScript exports nested and/or flat token objects, CSS-string or native structured values, optional descriptions and token-type metadata, declarations, ESM/CommonJS runtime files and a package manifest. Naming, numeric keys, theme groups, and grouping by token type, by theme or in one file are configurable. The default dual package has `index.js`, `index.cjs`, `.d.ts`/`.d.cts` declarations and `.ts` sources. Theme keys such as `northstarBase` keep appearances separate. Package exports select the matching runtime and declarations for import or require.

Raw JSON opens an authored token-set browser with `$themes.json`, `$metadata.json` and a lossless `workspace.json` backup. Token-set values and aliases remain as authored; use the workspace backup for round-trip imports into this app. DTCG JSON previews complete brand/appearance contexts with structured DTCG values and preserved references. Figma Variables shows collection, variable and permutation counts, creation order and exclusions. Download `figma-variables.json` for the internal Figma plugin; individual collection files are inspection documents.

All export viewers provide copy, selected-file download and a complete ZIP. Settings, files and preview use separate tabs on narrow screens. Invalid themes report diagnostics and block complete generated ZIPs; valid code/DTCG files remain available individually. Figma download is blocked until the selected scope is valid, and unsupported types appear as warnings. Raw workspace backups remain available even when token validation fails. A missing theme in a saved configuration must be reselected before downloading.

## Platform appearance

Use the appearance icon in the top bar to select **Light**, **Dark**, or **System**. System is the default and follows device changes while the app is open. The choice is saved in this browser, applied before the first paint, and synchronized across open tabs. If browser storage is unavailable, switching still works for the current session and the control explains that it could not save the preference.

The palettes live in `src/styles/tokens.css`. Components use semantic roles for surfaces, text, borders, actions, focus, selection, status, overlays and elevation. Change both palettes when adding a role; use utilities such as `bg-canvas`, `text-fg-muted`, `bg-selected`, `text-danger` and `shadow-dialog` instead of fixed colors. Shared controls in `src/components/ui.tsx` apply these roles consistently across the repository and workspace editors.

Platform appearance is independent of the design tokens being authored. Token swatches, brand colors and component previews retain their selected token values. Shadow specimens use stable sample surfaces so the same shadow can be compared in either platform mode.

Automated checks cover preference persistence, blocked storage, initial paint, system and cross-tab events, and palette parity. Contrast checks require 4.5:1 for the defined text/surface pairs and 3:1 for focus and control boundaries. This is targeted palette verification, not a full accessibility audit.

## Open the team repository

The app supports GitLab.com and self-hosted GitLab. Both connection screens use the setup fields documented in the [Tokens Studio GitLab guide](https://docs.tokens.studio/token-storage/remote/sync-git-gitlab), in the same order:

| Field                                     | What to enter                                                                                                                                                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                                      | A nickname for this connection.                                                                                                                                |
| Personal access token                     | A GitLab token with the `api` scope and suitable project permissions. Public native token repositories can be read without a token.                            |
| Repository (owner/repo)                   | The project path, such as `group/subgroup/design-tokens`, without the host.                                                                                    |
| Branch                                    | The branch to read and commit to, usually `main`.                                                                                                              |
| Token storage location (file/folder path) | A folder such as `dtcg-tokens`, or a single JSON file such as `tokens.json`.                                                                                   |
| Base URL (Optional)                       | Leave blank for GitLab.com, or enter a self-hosted hostname such as `gitlab.example.com`. HTTPS base URLs, including installation subpaths, are also accepted. |

The app derives the API URL from the base URL. Names are saved with connection settings and shown in the connection header; renaming a connection does not change its draft identity. Access tokens stay in memory. Existing folder configurations continue to load their saved drafts. Source files are read at one immutable commit.

A path ending in `.json` selects single-file sync. In **Repository tokens**, this edits one native DTCG document and restricts writes to that path; an absent file can be created as a local draft. Folder mode retains the existing multiple-file workflow. The setup alignment does not change token serialization or add support for Tokens Studio's combined token-set file format.

Earlier connection settings for other providers are not reused or converted to a GitLab project. Their cached drafts remain in browser storage. No remote repository or token files are migrated by this change.

In **Repository tokens**, choose a file and edit a token's value, alias, description, category or path. Both editors use a right-side drawer with Token, Extensions and Raw tabs. Structured controls cover gradients, layered shadows, borders, typography, transitions and cubic Bézier curves; JSON value editing remains available for composites. Extensions accepts namespaced JSON metadata, and Raw previews the serialized token. The footer stays visible while the form scrolls. Edits retain other JSON members and untouched files exactly. Unique paths have their references updated during rename. Paths shared by several source layers require checking their references in the theme preview. Rename metadata retains the original path for repeated Figma imports.

In folder mode, use **File actions** to copy, rename or remove a token file. Copies and renames preserve the file contents. Removing a source file is blocked when it introduces theme errors. Select rows to deprecate, reactivate or delete tokens together, and filter by lifecycle status. Deprecation reasons are stored in the original DTCG documents. **History** shows commits affecting the configured file or folder, pinned to the loaded revision.

Use **Theme preview** to choose a palette and mode, inspect resolved values, see components rendered with the generated CSS properties, or export CSS, TypeScript and Figma variables. The shared catalog supports 27 authoring types, including the 11 types in the original repository fixture, typography, layered shadows, cubic Bézier curves and relative letter spacing. Other JSON token types are preserved during editing and report an error if a CSS conversion is unavailable. JSON Pointer references and group inheritance through `$extends` report explicit validation errors.

Use **Connect for editing** to enter a repository access token. Credentials stay in memory. Create a branch, edit tokens, review the file diff in **Changes & review**, commit and open a merge request. Every suggested palette/mode combination is checked before committing. Drafts are recovered per repository, storage location and branch. Changes to the same source file by another author require an explicit conflict decision.

The **Releases** tab creates tags on the reviewed default branch and can stage an earlier release as a new draft. Restore a release on a feature branch, then review and commit that draft.

The Figma export adds the selected composition as one mode in the repository collection. It converts colours to sRGB and rem dimensions at 16px per rem. Unsupported variable types and relative units are listed in the export feedback. Shadows and typography remain available in CSS and TypeScript. Complete the Figma pilot described below before publishing the library.

The browser caches the last loaded source snapshot for each branch alongside its draft. A refresh checks the remote commit before reusing those bytes. Cached snapshots remain available during an outage and are labelled when disconnected. Private projects and write operations require an access token. The app reports GitLab rate limits and retains the local draft.

Add the validation job from [docs/ci-examples.md](docs/ci-examples.md) to your GitLab project when starting the team pilot.

## Connect a versioned workspace

1. Create or select an existing repository with at least one commit, such as a README. The app does not create repositories.
2. Open Integrations and complete the six fields above. Choose a folder for a workspace plus derived files, or a `.json` path for a single workspace document.
3. Enter a personal access token in the app. Use a GitLab token with API access and a project role that permits the intended operation. Provider protections still apply.
4. Connect. This only reads the repository. If no workspace exists, edit or import tokens and use Branches → Initialise token workspace to create the reviewed files.

The default API root is `https://gitlab.com/api/v4`. The optional Base URL field derives the matching `/api/v4` endpoint for a self-hosted installation; they must permit authenticated browser requests from the app's origin. Credentials are kept in memory, sent only to the configured API root, and cleared when disconnected or the page closes. They are not stored in localStorage, exports, or repository files. Reconnect after reloading.

## Versioned workspace file layout

In folder mode, the default `tokens` folder contains:

```text
tokens/
  workspace.json                 Canonical editable data and stable token IDs
  primitives/*.tokens.json       Derived DTCG primitive documents
  semantic/contract.json         Derived semantic contract metadata
  brands/*.mapping.json          Derived base brand mapping metadata
  generated/*.css                Resolved theme CSS
  generated/*.ts                 Typed theme values
```

Edit `workspace.json` when making changes directly in the repository. The other files are derived outputs. The app does not import edits made directly to generated files into the canonical document. Appearance overrides are stored in the workspace document; complete DTCG theme combinations are also available from Exports. A generation failure produces `generated/diagnostics.json` where possible and prevents a release.

In single-file mode, only the selected JSON file is written, containing the versioned workspace document. CSS, TypeScript and DTCG outputs remain available as downloads. Use **Repository tokens** for native DTCG files; the workspace editor expects its versioned workspace format.

Every push is a single GitLab commit. The app checks the branch head and sends file revision guards for updates and deletions. A stale branch must be pulled before pushing. The app never deletes unrelated repository files, and it refuses to initialise over colliding files outside an existing workspace.

## Author, review and release

- Use New set in Tokens to create an empty set or copy an existing one. Manage set renames it without changing IDs and can delete unused sets. Create primitive tokens and a shared semantic contract in Tokens. Use references such as `{color.blue.500}` to express dependencies.
- Filter tokens by type, path/value/description or deprecation status. Bulk edit the filtered selection to deprecate, reactivate or delete tokens; review reference counts before deletion. Deprecation reasons appear in the review diff and DTCG metadata.
- In Themes, open a brand column's menu and choose Token sets to compose reusable sets. Later sets override earlier tokens with the same path. Each source set must also validate independently. Renaming a path supplied by several layers does not automatically rewrite ambiguous brand mappings.
- Map semantic tokens for each brand in Themes. Appearance modes inherit Base mappings; an override changes only the selected appearance. Use Base mapping removes an override.
- Use the component preview to inspect changes. It uses the sample semantic naming convention and fallbacks for missing preview roles.
- Create a feature branch. Local uncommitted edits move to that branch. Pull to combine independent edits; choose local or repository values for competing changes.
- Commit and push, then open a merge request. Review discussions, approvals and merging happen on the provider.
- Pull the approved default branch, then create a versioned release. Validation problems, unpushed edits and code generation errors block release creation. The app pins the version tag to the approved commit before creating the release and refuses to reuse a tag pointing elsewhere. If release creation fails after tagging, inspect the provider for an existing release and retry the same version; the tag is retained and never moved.
- Preview an earlier release and stage its contents as a new draft to restore it. Restoration creates a new commit after review; it does not reset repository history.

Configure protected default branches and required reviews on the provider. The app does not configure these controls or promise stronger release immutability than your repository's tag/release protections. Read-only users can inspect and export; write operations are checked by the provider.

## Import and delivery

Imports accept workspace backups, supported DTCG tokens, and Tokens Studio `type`/`value` JSON. File selection opens a preview before applying anything. Workspace restoration requires acknowledging replacement of the current draft. Unsupported types, group inheritance and JSON Pointer references are rejected explicitly rather than silently dropped. Group metadata that cannot be retained is listed in the preview.

The alphabetically ordered picker includes 27 authoring types, informed by the [Tokens Studio type catalog](https://docs.tokens.studio/manage-tokens/token-types). Values are validated and retained through workspace storage, imports, references and exports.

| Authoring types                                                                                                                            | Storage                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Border, Color, Cubic Bezier, Dimension, Duration, Font Family, Font Weight, Gradient, Number, Shadow, Stroke Style, Transition, Typography | Corresponding DTCG type                                                            |
| Border Radius, Border Width, Font Size, Letter Spacing, Paragraph Spacing, Size, Space                                                     | `dimension`, with the authoring type in `$extensions.tokensPlatform.authoringType` |
| Line Height, Opacity                                                                                                                       | `number`, with authoring-type metadata                                             |
| Asset, Boolean, Text, Text Case, Text Decoration                                                                                           | Custom token types, outside the DTCG 2025.10 core type list                        |

These mappings use the [DTCG 2025.10 format](https://www.designtokens.org/tr/2025.10/format/) where applicable; they do not imply complete format or Tokens Studio compatibility. Relative letter spacing (`em` and `%`) is retained as an extension to core dimension units. Aliases support compatible underlying types and typed composite fields. Opacity is constrained to 0–1, and malformed composites or JSON block saving. Categories live in `$extensions.tokensPlatform.category`. Unknown metadata is retained.

Colours support CSS syntax including OKLCH. DTCG exports retain supported colour-space components; Figma output converts colours to sRGB. Boolean tokens export as Figma BOOLEAN variables; unsupported composites and relative units are reported as exclusions. CSS emits gradients at a fixed 180-degree angle because token stops do not carry an angle; custom stroke dash arrays fall back to `dashed`. Descriptions, deprecation and extensions are retained in workspace backups and applicable token documents.

Exports provides complete DTCG theme documents, CSS, SCSS, TypeScript, raw workspace JSON and Figma import JSON. Invalid references or themes block generated exports. Shadow tokens are included in DTCG/code output and explicitly excluded from Figma variables.

Install and use the internal plugin following [figma-plugin/README.md](figma-plugin/README.md). Figma assigns the plugin ID; configure it with `npm run build:plugin -- YOUR_NUMERIC_PLUGIN_ID`. Apply the exported JSON in a pilot file before using a production library. Each brand has its own resolved primitive collection, shared across its appearances; collection identities survive layer reordering. The plugin preserves variable identities on rename, retains missing variables, rejects incompatible type changes and reports partial failures. Applying variables does not publish the Figma library; publish it in Figma after reviewing the result.

## CI validation

For the selected repository's native files, run the bundled validator against its token directory.

```sh
node dist-tools/validate-workspace.mjs /path/to/token-repo/dtcg-tokens
```

For a single native DTCG document, pass its file path instead, for example `node dist-tools/validate-workspace.mjs /path/to/token-repo/tokens.json`. Only that file is read.

The command checks every combination of `neutral/*.json` and `mode/*.json`, layered over the remaining source files. To validate a custom composition, append ordered file paths relative to that directory.

```sh
node dist-tools/validate-workspace.mjs /path/to/token-repo/dtcg-tokens tailwind/default.json neutral/slate.json mode/dark.json
```

Build the validator with `npm run build:validator`. It is a standalone Node.js module, so it can be copied into the token repository without installing this app there:

```sh
node tools/validate-workspace.mjs tokens/workspace.json --check-generated
```

Alternatively, run it from the application checkout against an absolute token-workspace path:

```sh
npm run validate:tokens -- /path/to/token-repo/tokens/workspace.json --check-generated
```

The command exits nonzero for malformed workspace data, reference/type errors, invalid appearances, CSS name collisions, or missing/outdated derived artifacts. Run it in the token repository's pull/merge-request pipeline and make it a required check. Keep the validator version aligned with the app version. Example jobs are in [docs/ci-examples.md](docs/ci-examples.md).

## Recovery and team pilot

Unpushed drafts are cached separately by repository, storage location and branch. Download a workspace backup before clearing browser data or moving devices. Storage failures are shown in the app. A detected concurrent browser-tab overwrite stops caching and asks you to download a backup; it does not overwrite the other tab's saved draft. Repository history is the durable record of shared changes; the Activity screen is a local session/draft log.

Before wider rollout, verify the following with one real repository and one Figma pilot file:

1. Two members connect with their own credentials; a viewer cannot push, and protected-branch rules are enforced.
2. Both edit one token; a stale push fails, pull exposes the conflict, and the chosen resolution survives a fresh pull.
3. A feature branch is reviewed and merged; a release pins the approved version and its code outputs.
4. A previous release can be restored through a new reviewed commit.
5. Figma creation, repeat import, alias updates and renames preserve bound layers. Verify mode limits and wide-gamut colour conversion for your plan/file.
6. A consuming application loads the generated CSS/TypeScript and matches the selected brand and appearance.

The automated HTTP and Figma tests use deterministic mocks. They verify client behavior but do not prove account permissions, CORS, provider policy, Figma plan access or a production publish. Those checks require the selected repository and Figma plugin/file setup.

Provider behavior: [GitLab commits API](https://docs.gitlab.com/api/commits/) and [GitLab tags API](https://docs.gitlab.com/api/tags/). Repository protections must prevent others from retargeting published tags.
