# Repository-backed Tokens Platform

The source of truth is the configured GitLab project. The app is a static browser client. Credentials stay in memory. Browser storage holds recoverable drafts, source snapshots and non-secret connection settings.

## Current scope

The current deliverable is the platform foundation. On 4 December 2026, the user confirmed that the Figma file link will come later. Live Figma setup and team rollout are later phases. The foundation includes the token editor, GitLab adapter, review and release workflows, exports, plugin scaffold, automated validation and setup documentation. It can be built and reviewed without a Figma plugin ID, pilot file or write credential.

The foundation is implemented and its automated checks pass. The current GitLab adapter is covered by HTTP contract tests. Live GitLab account checks will follow when a project is configured. The later pilot checks below remain explicitly unverified; they do not block this foundation delivery.

## Implementation and verification sequence

1. **Integration architecture** — Implemented a direct GitLab adapter for GitLab.com and self-hosted instances, HTTPS API configuration, identity and write-permission checks, read-only public access, immutable-revision reads, guarded atomic commits, and explicit errors. Removed GitHub choices, API paths and defaults. Old provider settings are rejected before any request; existing browser drafts remain stored under their original keys. HTTP contract tests cover stale branches, file revision guards, path collisions, pagination and credential-safe errors. **Live GitLab account checks remain a later pilot step.**
2. **Token model** — Implemented a versioned canonical workspace with stable IDs, primitive sets, shared semantics, aliases, ordered reusable set composition, and independent brand/appearance choices. Later sets override earlier paths. The workspace importer covers seven documented types. Native repository editing supports all 11 types in the selected repository, preserves source JSON and group metadata, and resolves aliases in composite values. Tests cover serialization, colour metadata, precedence, invalid references, cycles and export consistency.
3. **Shared workflow and drafts** — Implemented recoverable drafts per repository/folder and branch, three-way merging with explicit conflict choices, real branch operations and provider-controlled access. Reconnect preserves the active in-memory draft. Browser storage failures and concurrent-tab changes are surfaced. No simulated successful writes or local token backend remain in the active workflow. **Two-member recovery and permission checks remain pending.**
4. **Authoring** — Implemented set creation/copy/rename/removal, token CRUD, reference-aware renames, import previews, filters, bulk deprecation/reactivation/deletion, deprecation reasons and reviewable metadata changes. In-use sets cannot be deleted. Ambiguous layered references are kept when renaming a source path. Browser checks exercised authoring, bulk edits, copied-set creation/removal, narrow-screen layout and modal keyboard focus.
5. **Themes and previews** — Implemented brand mappings, ordered set layers, appearance overrides and restoration of Base inheritance, validation and component previews. Browser checks verified mapping changes and set order. Automated tests verify consistent brand × appearance output and stable Figma collection identities across appearance expansion and layer reordering.
6. **Review, releases and restore** — Implemented file/token diffs, commits, GitLab merge request creation, history, releases on a clean validated default branch, and staging an earlier release as a new draft. Tags are explicitly pinned before release creation; mismatched existing tags are rejected, and same-commit retries are supported after partial failures. Branch/tag protection and approval requirements remain provider policies. **A real reviewed merge, release and restore cycle remains pending.**
7. **Figma and code delivery** — Implemented DTCG, CSS and TypeScript exports plus a private Figma plugin with preview, stable identity tracking, aliases, type guards, retained missing variables and explicit unsupported-shadow reporting. Plugin core tests cover rename/retry and binding preservation using a fake Figma API. The app, plugin code and standalone validator build successfully. **Figma-assigned plugin ID, pilot-file execution and consuming-app verification remain pending.**
8. **Pilot and documentation** — Added setup, migration/import limits, provider permissions, recovery guidance, CI examples and a six-step team pilot in the app README. Added executable tests for the packaged CI validator: valid generated repositories pass; stale output, malformed workspaces and broken references fail. **Team rollout is not yet verified.**

## Local verification

- GitLab is the only sync provider in both Repository tokens and Integrations. The default API root is `https://gitlab.com/api/v4`; self-hosted HTTPS API roots ending in `/api/v4` are supported. The project field is empty until configured, with `main` and `dtcg-tokens` as defaults. No project has been migrated or created.
- Browser verification after reload confirmed both GitLab-only connection screens, the empty project field, the GitLab API default and inline validation for a missing project. The app starts disconnected without trying the previous provider.
- `npm run check` passes TypeScript, 63 tests in ten files, and production builds for the static app, Figma plugin and standalone validator.
- Tests cover GitLab project paths, public reads, paginated trees and history, immutable revisions, guarded source/workspace commits, stale edits, merge requests, pinned releases, unsupported stored settings, draft recovery and token/code/Figma contracts. Provider and Figma tests use deterministic mocks.
- Native token editing preserves source JSON, inherited types, unknown metadata and composite values. The earlier 584-token fixture passed all 18 palette/appearance combinations; no-op edits preserved every byte, and all 18 CSS/TypeScript exports and Figma payloads validated.
- Prior browser checks exercised authoring, diff review, draft recovery, layer composition, component previews and narrow layouts. The latest native file/lifecycle/history controls still need browser checks in the pilot.
- Earlier public reads and CI validation used the former GitHub source. [Draft PR 1](https://github.com/ollylenain1/tokens/pull/1) and its [successful run](https://github.com/ollylenain1/tokens/actions/runs/47291578262) remain historical evidence for the validator, not verification of a GitLab connection. The GitHub repository and PR were left unchanged by the provider switch.
- An older browser-cached sample contains its original Orbit missing-reference example. The fresh seed is valid. Existing drafts are not silently overwritten during an app update.

## Later pilot and rollout

Complete these steps before wider team use. No Figma file or account sign-in is required to finish the current foundation phase.

- [ ] Configure the team's GitLab project and verify browser access to its existing files.
- [ ] Authenticate for writes through the app's Connect for editing form.
- [ ] Verify read/write users, CORS, protected branches and a two-member conflict/recovery flow on that repository.
- [ ] Add the documented GitLab CI validation job and verify it in the selected project.
- [ ] Review and merge the CI merge request, then verify a real reviewed token release and restore cycle.
- [ ] Supply the Figma-assigned plugin ID, run repeat imports and renames in a pilot file, and confirm existing variable bindings and required mode limits.
- [ ] Check generated tokens in the team's consuming app and select its internal static hosting destination.

GitLab project selection and live account checks are later setup steps. Figma setup remains deferred. The team pilot will also need the consuming application and internal hosting choices.

## Decisions

- GitLab accounts and project permissions govern access; protected branches and merge request approvals govern published changes.
- Browser drafts never count as a successful remote save.
- Native repository editing uses the existing DTCG files as the source of truth. Each configured project keeps its existing source layout. Versioned workspace documents retain their established model and generated artifacts.
- No fake successful connections, pushes, releases or Figma publication.
- Integration verification uses deterministic HTTP contract tests; real account and Figma checks are separately reported and never inferred from mocks.
- Live Figma setup is deferred at the user's request. Keep the plugin scaffold and export contract ready for that later phase without making the editor depend on them.

- GitLab is the sole sync provider. GitLab.com and self-hosted GitLab use the same client and workflow.
