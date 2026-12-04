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

## Open the team repository

The app supports GitLab.com and self-hosted GitLab. Choose **Connect GitLab**, enter your project path (for example `group/subgroup/design-tokens`), branch and token folder. The defaults are `main` and `dtcg-tokens`; the project is left empty until you configure it. Public projects can be read without a token. Source files are read at one immutable commit.

Earlier connection settings for other providers are not reused or converted to a GitLab project. Their cached drafts remain in browser storage. No remote repository or token files are migrated by this change.

In **Repository tokens**, choose a file and edit a token's JSON value, alias, description or path. Edits retain other JSON members and untouched files exactly. Unique paths have their references updated during rename. Paths shared by several source layers require checking their references in the theme preview. Rename metadata retains the original path for repeated Figma imports.

Use **File actions** to copy, rename or remove a token file. Copies and renames preserve the file contents. Removing a source file is blocked when it introduces theme errors. Select rows to deprecate, reactivate or delete tokens together, and filter by lifecycle status. Deprecation reasons are stored in the original DTCG documents. **History** shows commits affecting the token folder, pinned to the loaded revision.

Use **Theme preview** to choose a palette and mode, inspect resolved values, see components rendered with the generated CSS properties, or export CSS, TypeScript and Figma variables. The editor supports all 11 types present in this repository, including typography, layered shadows, cubic Bézier curves and relative letter spacing. Other JSON token types are preserved during editing and report an error if a CSS conversion is unavailable. JSON Pointer references and group inheritance through `$extends` report explicit validation errors.

Use **Connect for editing** to enter a repository access token. Credentials stay in memory. Create a branch, edit tokens, review the file diff in **Changes & review**, commit and open a merge request. Every suggested palette/mode combination is checked before committing. Drafts are recovered per repository, folder and branch. Changes to the same source file by another author require an explicit conflict decision.

The **Releases** tab creates tags on the reviewed default branch and can stage an earlier release as a new draft. Restore a release on a feature branch, then review and commit that draft.

The Figma export adds the selected composition as one mode in the repository collection. It converts colours to sRGB and rem dimensions at 16px per rem. Unsupported variable types and relative units are listed in the export feedback. Shadows and typography remain available in CSS and TypeScript. Complete the Figma pilot described below before publishing the library.

The browser caches the last loaded source snapshot for each branch alongside its draft. A refresh checks the remote commit before reusing those bytes. Cached snapshots remain available during an outage and are labelled when disconnected. Private projects and write operations require an access token. The app reports GitLab rate limits and retains the local draft.

Add the validation job from [docs/ci-examples.md](docs/ci-examples.md) to your GitLab project when starting the team pilot.

## Connect a versioned workspace

1. Create or select an existing repository with at least one commit, such as a README. The app does not create repositories.
2. Open Integrations. Enter the GitLab project path, such as `group/subgroup/project`, the branch, and the token folder.
3. Enter a personal access token in the app. Use a GitLab token with API access and a project role that permits the intended operation. Provider protections still apply.
4. Connect. This only reads the repository. If no workspace exists, edit or import tokens and use Branches → Initialise token workspace to create the reviewed files.

The default API root is `https://gitlab.com/api/v4`. Self-hosted installations can use their HTTPS API root ending in `/api/v4`; they must permit authenticated browser requests from the app's origin. Credentials are kept in memory, sent only to the configured API root, and cleared when disconnected or the page closes. They are not stored in localStorage, exports, or repository files. Reconnect after reloading.

## Versioned workspace file layout

For the default `tokens` folder:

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

Every push is a single GitLab commit. The app checks the branch head and sends file revision guards for updates and deletions. A stale branch must be pulled before pushing. The app never deletes unrelated repository files, and it refuses to initialise over colliding files outside an existing workspace.

## Author, review and release

- Use New set in Tokens to create an empty set or copy an existing one. Manage set renames it without changing IDs and can delete unused sets. Create primitive tokens and a shared semantic contract in Tokens. Use references such as `{color.blue.500}` to express dependencies.
- Filter tokens by type, path/value/description or deprecation status. Bulk edit the filtered selection to deprecate, reactivate or delete tokens; review reference counts before deletion. Deprecation reasons appear in the review diff and DTCG metadata.
- Select a brand in Themes and choose Token set order to compose reusable sets. Later sets override earlier tokens with the same path. Each source set must also validate independently. Renaming a path supplied by several layers does not automatically rewrite ambiguous brand mappings.
- Map semantic tokens for each brand in Themes. Appearance modes inherit Base mappings; an override changes only the selected appearance. Use Base mapping removes an override.
- Use the component preview to inspect changes. It uses the sample semantic naming convention and fallbacks for missing preview roles.
- Create a feature branch. Local uncommitted edits move to that branch. Pull to combine independent edits; choose local or repository values for competing changes.
- Commit and push, then open a merge request. Review discussions, approvals and merging happen on the provider.
- Pull the approved default branch, then create a versioned release. Validation problems, unpushed edits and code generation errors block release creation. The app pins the version tag to the approved commit before creating the release and refuses to reuse a tag pointing elsewhere. If release creation fails after tagging, inspect the provider for an existing release and retry the same version; the tag is retained and never moved.
- Preview an earlier release and stage its contents as a new draft to restore it. Restoration creates a new commit after review; it does not reset repository history.

Configure protected default branches and required reviews on the provider. The app does not configure these controls or promise stronger release immutability than your repository's tag/release protections. Read-only users can inspect and export; write operations are checked by the provider.

## Import and delivery

Imports accept workspace backups, supported DTCG tokens, and Tokens Studio `type`/`value` JSON. File selection opens a preview before applying anything. Workspace restoration requires acknowledging replacement of the current draft. Unsupported types, group inheritance and JSON Pointer references are rejected explicitly rather than silently dropped. Group metadata that cannot be retained is listed in the preview.

Current authoring types are colour, dimension, font family, font weight, number, duration and a single shadow composite. Colours support CSS colour syntax including OKLCH. DTCG exports retain supported colour-space components; Figma output converts colours to sRGB. Token descriptions, deprecation metadata and extensions are retained in workspace backups and applicable DTCG token documents.

Exports provides complete DTCG theme documents, CSS/TypeScript, and Figma import JSON. Invalid references or themes block complete exports. Shadow tokens are included in DTCG/code output and explicitly excluded from Figma variables.

Install and use the internal plugin following [figma-plugin/README.md](figma-plugin/README.md). Figma assigns the plugin ID; configure it with `npm run build:plugin -- YOUR_NUMERIC_PLUGIN_ID`. Apply the exported JSON in a pilot file before using a production library. Each brand has its own resolved primitive collection, shared across its appearances; collection identities survive layer reordering. The plugin preserves variable identities on rename, retains missing variables, rejects incompatible type changes and reports partial failures. Applying variables does not publish the Figma library; publish it in Figma after reviewing the result.

## CI validation

For the selected repository's native files, run the bundled validator against its token directory.

```sh
node dist-tools/validate-workspace.mjs /path/to/token-repo/dtcg-tokens
```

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

Unpushed drafts are cached separately by repository and token folder. Download a workspace backup before clearing browser data or moving devices. Storage failures are shown in the app. A detected concurrent browser-tab overwrite stops caching and asks you to download a backup; it does not overwrite the other tab's saved draft. Repository history is the durable record of shared changes; the Activity screen is a local session/draft log.

Before wider rollout, verify the following with one real repository and one Figma pilot file:

1. Two members connect with their own credentials; a viewer cannot push, and protected-branch rules are enforced.
2. Both edit one token; a stale push fails, pull exposes the conflict, and the chosen resolution survives a fresh pull.
3. A feature branch is reviewed and merged; a release pins the approved version and its code outputs.
4. A previous release can be restored through a new reviewed commit.
5. Figma creation, repeat import, alias updates and renames preserve bound layers. Verify mode limits and wide-gamut colour conversion for your plan/file.
6. A consuming application loads the generated CSS/TypeScript and matches the selected brand and appearance.

The automated HTTP and Figma tests use deterministic mocks. They verify client behavior but do not prove account permissions, CORS, provider policy, Figma plan access or a production publish. Those checks require the selected repository and Figma plugin/file setup.

Provider behavior: [GitLab commits API](https://docs.gitlab.com/api/commits/) and [GitLab tags API](https://docs.gitlab.com/api/tags/). Repository protections must prevent others from retargeting published tags.
