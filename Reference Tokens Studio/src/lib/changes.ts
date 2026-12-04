import { brandSetIds } from "./sets";
import type { ProjectData, TokenType } from "./types";
import { TYPE_LABELS, formatValue, pluralize } from "./tokens";

export type ChangeKind = "added" | "removed" | "modified" | "renamed";

export interface ChangeItem {
  key: string;
  kind: ChangeKind;
  /** Grouping label in the review list. */
  group: string;
  impact: string;
  title: string;
  subject: string;
  before?: string;
  after?: string;
  type?: TokenType;
}

export const SHARED_GROUP = "Shared semantics";

function impactFor(names: string[]): string {
  return names.length ? `Affects ${names.join(", ")}` : "Not used by any brand";
}

/** Designer-friendly token-level changes between the synced state and the working copy. */
export function computeChanges(base: ProjectData, next: ProjectData): ChangeItem[] {
  const items: ChangeItem[] = [];
  if (JSON.stringify(base.modes ?? []) !== JSON.stringify(next.modes ?? []))
    items.push({
      key: "appearance-modes",
      kind: "modified",
      group: "Appearance",
      impact: "Affects brand and appearance combinations",
      title: "Appearance modes",
      subject: "Theme mappings",
      before: JSON.stringify(base.modes ?? []),
      after: JSON.stringify(next.modes ?? []),
    });
  const brandsForSet = (data: ProjectData, setId: string) =>
    data.brands.filter((b) => brandSetIds(b).includes(setId)).map((b) => b.name);

  const baseSets = new Map(base.primitiveSets.map((s) => [s.id, s]));
  const nextSetIds = new Set(next.primitiveSets.map((s) => s.id));
  for (const set of next.primitiveSets) {
    const before = baseSets.get(set.id);
    const impact = impactFor(brandsForSet(next, set.id));
    const group = set.name;
    const subject = `Primitive · ${set.name}`;
    if (!before) {
      items.push({
        key: `set+${set.id}`,
        kind: "added",
        group,
        impact,
        title: set.name,
        subject: "Primitive set",
        after: pluralize(set.tokens.length, "token"),
      });
      continue;
    }
    if (before.name !== set.name) {
      items.push({
        key: `set~${set.id}`,
        kind: "renamed",
        group,
        impact,
        title: set.name,
        subject: "Primitive set",
        before: before.name,
        after: set.name,
      });
    }
    const beforeTokens = new Map(before.tokens.map((t) => [t.id, t]));
    const nextIds = new Set(set.tokens.map((t) => t.id));
    for (const token of set.tokens) {
      const prior = beforeTokens.get(token.id);
      if (!prior) {
        items.push({
          key: `p+${token.id}`,
          kind: "added",
          group,
          impact,
          title: token.path,
          subject,
          after: formatValue(token.value),
          type: token.type,
        });
        continue;
      }
      if (prior.path !== token.path) {
        items.push({
          key: `p~${token.id}`,
          kind: "renamed",
          group,
          impact,
          title: token.path,
          subject,
          before: prior.path,
          after: token.path,
        });
      }
      if (prior.type !== token.type) {
        items.push({
          key: `pt${token.id}`,
          kind: "modified",
          group,
          impact,
          title: token.path,
          subject: `${subject} · type`,
          before: TYPE_LABELS[prior.type],
          after: TYPE_LABELS[token.type],
        });
      } else if (formatValue(prior.value) !== formatValue(token.value)) {
        items.push({
          key: `pv${token.id}`,
          kind: "modified",
          group,
          impact,
          title: token.path,
          subject,
          before: formatValue(prior.value),
          after: formatValue(token.value),
          type: token.type,
        });
      }
      for (const field of ["deprecated", "extensions"] as const) {
        const before = JSON.stringify(prior[field] ?? (field === "deprecated" ? false : {}));
        const after = JSON.stringify(token[field] ?? (field === "deprecated" ? false : {}));
        if (before !== after)
          items.push({
            key: `pm:${token.id}:${field}`,
            kind: "modified",
            group,
            impact,
            title: token.path,
            subject: `${subject} · ${field}`,
            before,
            after,
          });
      }
      if (prior.description !== token.description) {
        items.push({
          key: `pd${token.id}`,
          kind: "modified",
          group,
          impact,
          title: token.path,
          subject: `${subject} · description`,
          before: prior.description || "—",
          after: token.description || "—",
        });
      }
    }
    for (const prior of before.tokens) {
      if (nextIds.has(prior.id)) continue;
      items.push({
        key: `p-${prior.id}`,
        kind: "removed",
        group,
        impact,
        title: prior.path,
        subject,
        before: formatValue(prior.value),
        type: prior.type,
      });
    }
  }
  for (const set of base.primitiveSets) {
    if (nextSetIds.has(set.id)) continue;
    items.push({
      key: `set-${set.id}`,
      kind: "removed",
      group: set.name,
      impact: impactFor(brandsForSet(base, set.id)),
      title: set.name,
      subject: "Primitive set",
      before: pluralize(set.tokens.length, "token"),
    });
  }

  const shared = { group: SHARED_GROUP, impact: "Affects all brands" };
  const baseSemantic = new Map(base.semantic.map((t) => [t.id, t]));
  const nextSemanticIds = new Set(next.semantic.map((t) => t.id));
  for (const token of next.semantic) {
    const prior = baseSemantic.get(token.id);
    const subject = "Semantic contract";
    if (!prior) {
      const mapped = next.brands.filter((b) => next.mappings[b.id]?.[token.id]).length;
      items.push({
        key: `s+${token.id}`,
        kind: "added",
        ...shared,
        title: token.path,
        subject,
        after: `${TYPE_LABELS[token.type]} · mapped in ${mapped} of ${pluralize(next.brands.length, "brand")}`,
      });
      continue;
    }
    if (prior.path !== token.path) {
      items.push({
        key: `s~${token.id}`,
        kind: "renamed",
        ...shared,
        title: token.path,
        subject,
        before: prior.path,
        after: token.path,
      });
    }
    if (prior.type !== token.type) {
      items.push({
        key: `st${token.id}`,
        kind: "modified",
        ...shared,
        title: token.path,
        subject: `${subject} · type`,
        before: TYPE_LABELS[prior.type],
        after: TYPE_LABELS[token.type],
      });
    }
    for (const field of ["deprecated", "extensions"] as const) {
      const before = JSON.stringify(prior[field] ?? (field === "deprecated" ? false : {}));
      const after = JSON.stringify(token[field] ?? (field === "deprecated" ? false : {}));
      if (before !== after)
        items.push({
          key: `sm:${token.id}:${field}`,
          kind: "modified",
          ...shared,
          title: token.path,
          subject: `${subject} · ${field}`,
          before,
          after,
        });
    }
    if (prior.description !== token.description) {
      items.push({
        key: `sd${token.id}`,
        kind: "modified",
        ...shared,
        title: token.path,
        subject: `${subject} · description`,
        before: prior.description || "—",
        after: token.description || "—",
      });
    }
  }
  for (const prior of base.semantic) {
    if (nextSemanticIds.has(prior.id)) continue;
    items.push({
      key: `s-${prior.id}`,
      kind: "removed",
      ...shared,
      title: prior.path,
      subject: "Semantic contract",
      before: TYPE_LABELS[prior.type],
    });
  }

  const baseBrands = new Map(base.brands.map((b) => [b.id, b]));
  const nextBrandIds = new Set(next.brands.map((b) => b.id));
  const setName = (data: ProjectData, id: string) =>
    data.primitiveSets.find((s) => s.id === id)?.name ?? "missing set";
  for (const brand of next.brands) {
    const prior = baseBrands.get(brand.id);
    const group = brand.name;
    const impact = `Affects ${brand.name}`;
    if (!prior) {
      items.push({
        key: `b+${brand.id}`,
        kind: "added",
        group,
        impact,
        title: brand.name,
        subject: "Brand",
        after: `Uses ${brandSetIds(brand)
          .map((id) => setName(next, id))
          .join(" → ")}`,
      });
      continue;
    }
    if (prior.name !== brand.name) {
      items.push({
        key: `b~${brand.id}`,
        kind: "renamed",
        group,
        impact,
        title: brand.name,
        subject: "Brand",
        before: prior.name,
        after: brand.name,
      });
    }
    if (JSON.stringify(brandSetIds(prior)) !== JSON.stringify(brandSetIds(brand))) {
      items.push({
        key: `bs${brand.id}`,
        kind: "modified",
        group,
        impact,
        title: brand.name,
        subject: "Brand · primitive set",
        before: brandSetIds(prior)
          .map((id) => setName(base, id))
          .join(" → "),
        after: brandSetIds(brand)
          .map((id) => setName(next, id))
          .join(" → "),
      });
    }
    if (prior.color !== brand.color) {
      items.push({
        key: `bc${brand.id}`,
        kind: "modified",
        group,
        impact,
        title: brand.name,
        subject: "Brand · indicator color",
        before: prior.color,
        after: brand.color,
        type: "color",
      });
    }
    const priorMapping = base.mappings[brand.id] ?? {};
    const nextMapping = next.mappings[brand.id] ?? {};
    for (const token of next.semantic) {
      if (!baseSemantic.has(token.id)) continue;
      const before = priorMapping[token.id] ?? "";
      const after = nextMapping[token.id] ?? "";
      if (before === after) continue;
      items.push({
        key: `m${brand.id}:${token.id}`,
        kind: before ? (after ? "modified" : "removed") : "added",
        group,
        impact,
        title: token.path,
        subject: `${brand.name} mapping`,
        before: before || undefined,
        after: after || undefined,
      });
    }
  }
  for (const prior of base.brands) {
    if (nextBrandIds.has(prior.id)) continue;
    items.push({
      key: `b-${prior.id}`,
      kind: "removed",
      group: prior.name,
      impact: `Affects ${prior.name}`,
      title: prior.name,
      subject: "Brand",
      before: `${pluralize(Object.keys(base.mappings[prior.id] ?? {}).length, "mapping")}`,
    });
  }

  return items;
}
