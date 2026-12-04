export type TokenType =
  | "color"
  | "dimension"
  | "fontFamily"
  | "fontWeight"
  | "number"
  | "duration"
  | "shadow";

export interface ShadowValue {
  color: string;
  offsetX: string;
  offsetY: string;
  blur: string;
  spread: string;
}

/** Authoring values: hex colors, `8px`, `{alias.path}` references, or a shadow composite. */
export type TokenValue = string | ShadowValue;

export interface PrimitiveToken {
  deprecated?: boolean | string;
  extensions?: Record<string, unknown>;
  id: string;
  path: string;
  type: TokenType;
  value: TokenValue;
  description: string;
}

export interface PrimitiveSet {
  id: string;
  name: string;
  tokens: PrimitiveToken[];
}

/** Shared semantic contract entry. Values come from per-brand mappings. */
export interface SemanticToken {
  deprecated?: boolean | string;
  extensions?: Record<string, unknown>;
  id: string;
  path: string;
  type: TokenType;
  description: string;
}

export interface Brand {
  /** Export-only source identity for expanded appearances. */
  sourceBrandId?: string;
  /** Ordered layers; later sets win. Omitted in legacy single-set workspaces. */
  primitiveSetIds?: string[];
  id: string;
  name: string;
  color: string;
  primitiveSetId: string;
}

export interface ProjectData {
  modes?: { id: string; name: string; mappings: Record<string, Record<string, string>> }[];
  primitiveSets: PrimitiveSet[];
  semantic: SemanticToken[];
  brands: Brand[];
  /** brandId -> semantic token id -> `{primitive.path}` reference ("" when unmapped). */
  mappings: Record<string, Record<string, string>>;
}

export interface Commit {
  id: string;
  message: string;
  author: string;
  date: number;
  changes: number;
}

export interface IncomingEdit {
  setId: string;
  tokenId: string;
  path: string;
  from: string;
  to: string;
}

export interface IncomingCommit extends Commit {
  edits: IncomingEdit[];
}

export interface BranchState {
  name: string;
  /** Last state synchronized with GitLab. */
  base: ProjectData;
  /** Local working copy. */
  working: ProjectData;
  commits: Commit[];
  /** Remote commits that have not been pulled yet. */
  incoming: IncomingCommit[];
}

export type ActivityKind =
  | "edit"
  | "commit"
  | "pull"
  | "publish"
  | "export"
  | "branch"
  | "settings";

export interface ActivityEntry {
  id: string;
  kind: ActivityKind;
  message: string;
  detail?: string;
  actor: string;
  date: number;
  branch: string;
}

export type FigmaStrategy = "modes" | "extended";

export interface Settings {
  sync?: import("./sync/types").SyncConfig;
  gitlabHost: "gitlab.com" | "self-managed";
  selfManagedUrl: string;
  repository: string;
  tokenPath: string;
  gitlabConnected: boolean;
  figmaFile: string;
  figmaConnected: boolean;
  strategy: FigmaStrategy;
}

export interface PublishedVariable {
  key: string;
  tokenId: string;
  collection: string;
  name: string;
  /** mode -> serialized value */
  values: Record<string, string>;
}

export interface PublishedSnapshot {
  date: number;
  branch: string;
  strategy: FigmaStrategy;
  variables: PublishedVariable[];
}

export interface AppState {
  branches: Record<string, BranchState>;
  branchOrder: string[];
  currentBranch: string;
  published: PublishedSnapshot | null;
  activity: ActivityEntry[];
  settings: Settings;
}
