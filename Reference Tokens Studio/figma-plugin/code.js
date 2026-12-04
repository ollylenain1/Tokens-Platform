const sourceKey = "tokensPlatformSource",
  idKey = "tokensPlatformId";
const required = (test, message) => {
  if (!test) throw new Error(message);
};
const text = (v) => typeof v === "string" && v.length > 0;
function validatePayload(payload) {
  required(
    payload?.format === "tokens-platform-figma" &&
      payload.schemaVersion === 1 &&
      text(payload.source) &&
      Array.isArray(payload.collections),
    "Choose a Tokens Platform Figma export.",
  );
  const collectionIds = new Set(),
    keys = new Set(),
    byName = new Map();
  for (const c of payload.collections) {
    required(
      text(c.id) &&
        text(c.name) &&
        c.kind !== "extension" &&
        Array.isArray(c.modes) &&
        c.modes.length > 0 &&
        c.modes.every(text) &&
        new Set(c.modes).size === c.modes.length &&
        Array.isArray(c.variables),
      "Invalid collection or modes.",
    );
    required(!collectionIds.has(c.id), "Duplicate collection identity.");
    collectionIds.add(c.id);
    for (const v of c.variables) {
      required(
        text(v.tokenId) &&
          text(v.name) &&
          ["COLOR", "FLOAT", "STRING", "BOOLEAN"].includes(v.figmaType) &&
          v.modes &&
          typeof v.modes === "object",
        "Invalid variable.",
      );
      const key = `${c.id}:${v.tokenId}`,
        name = `${c.id}:${v.name}`;
      required(!keys.has(key) && !byName.has(name), "Duplicate variable identity or name.");
      keys.add(key);
      byName.set(name, v);
      for (const mode of c.modes) {
        const entry = v.modes[mode];
        required(entry, "Every exported mode must have a value. Fix blocked themes before export.");
        if (entry.isAlias) continue;
        const value = entry.value;
        if (v.figmaType === "COLOR")
          required(
            value &&
              ["r", "g", "b", "a"].every(
                (k) =>
                  typeof value[k] === "number" &&
                  Number.isFinite(value[k]) &&
                  value[k] >= 0 &&
                  value[k] <= 1,
              ),
            "Invalid colour value.",
          );
        if (v.figmaType === "FLOAT")
          required(typeof value === "number" && Number.isFinite(value), "Invalid numeric value.");
        if (v.figmaType === "STRING") required(typeof value === "string", "Invalid string value.");
        if (v.figmaType === "BOOLEAN")
          required(typeof value === "boolean", "Invalid boolean value.");
      }
    }
  }
  for (const c of payload.collections)
    for (const v of c.variables)
      for (const entry of Object.values(v.modes))
        if (entry.isAlias) {
          const target = byName.get(`${entry.aliasTargetCollection}:${entry.aliasTarget}`);
          required(
            target && target.figmaType === v.figmaType,
            `Missing or incompatible alias for ${v.name}.`,
          );
        }
  const visited = new Set();
  function visit(collection, name, mode, trail = new Set()) {
    const node = `${collection}:${name}:${mode}`;
    required(!trail.has(node), `Reference cycle involving ${name}.`);
    if (visited.has(node)) return;
    const variable = byName.get(`${collection}:${name}`),
      entry = variable.modes[mode] ?? Object.values(variable.modes)[0];
    if (entry.isAlias) {
      const target = byName.get(`${entry.aliasTargetCollection}:${entry.aliasTarget}`);
      const targetMode = Object.prototype.hasOwnProperty.call(target.modes, mode)
        ? mode
        : Object.keys(target.modes)[0];
      visit(entry.aliasTargetCollection, entry.aliasTarget, targetMode, new Set([...trail, node]));
    }
    visited.add(node);
  }
  for (const c of payload.collections)
    for (const v of c.variables) for (const mode of c.modes) visit(c.id, v.name, mode);
  return payload;
}
async function planImport(figma, payload) {
  validatePayload(payload);
  const collections = await figma.variables.getLocalVariableCollectionsAsync(),
    variables = await figma.variables.getLocalVariablesAsync();
  const ownedCollections = collections.filter((c) => c.getPluginData(sourceKey) === payload.source);
  const ownedVariables = variables.filter((v) => v.getPluginData(sourceKey) === payload.source);
  const summary = {
    create: 0,
    update: 0,
    rename: 0,
    retain: 0,
    collections: 0,
    modes: 0,
    excluded: payload.excluded?.length ?? 0,
  };
  const incoming = new Set();
  for (const c of payload.collections) {
    const existing = ownedCollections.find((x) => x.getPluginData(idKey) === c.id);
    if (!existing) summary.collections++;
    const modes = existing ? JSON.parse(existing.getPluginData("tokensPlatformModes") || "{}") : {};
    summary.modes += c.modes.filter(
      (m) => !existing?.modes.some((x) => x.modeId === modes[m]),
    ).length;
    for (const v of c.variables) {
      const key = `${c.id}:${v.tokenId}`;
      incoming.add(key);
      const found = ownedVariables.find((x) => x.getPluginData(idKey) === key);
      if (!found) summary.create++;
      else {
        required(
          found.resolvedType === v.figmaType,
          `${v.name} changed type. Create a new token identity to preserve existing bindings.`,
        );
        required(
          existing && found.variableCollectionId === existing.id,
          `${v.name} belongs to a different collection.`,
        );
        summary.update++;
        if (found.name !== v.name) summary.rename++;
      }
    }
  }
  summary.retain = ownedVariables.filter((v) => !incoming.has(v.getPluginData(idKey))).length;
  return { summary, ownedCollections, ownedVariables };
}
async function applyImport(figma, payload) {
  const plan = await planImport(figma, payload),
    collections = new Map(),
    variables = new Map(),
    names = new Map(),
    modes = new Map();
  // Persist identities as each object is created, making retry safe after a mode-limit error.
  for (const c of payload.collections) {
    let target = plan.ownedCollections.find((x) => x.getPluginData(idKey) === c.id);
    const created = !target;
    if (!target) {
      target = figma.variables.createVariableCollection(c.name);
      target.setPluginData(sourceKey, payload.source);
      target.setPluginData(idKey, c.id);
    }
    target.name = c.name;
    collections.set(c.id, target);
    const modeMap = JSON.parse(target.getPluginData("tokensPlatformModes") || "{}");
    for (const [index, mode] of c.modes.entries()) {
      const name = payload.modeLabels?.[mode] || mode;
      if (!target.modes.some((m) => m.modeId === modeMap[mode])) {
        modeMap[mode] = created && index === 0 ? target.defaultModeId : target.addMode(name);
        target.setPluginData("tokensPlatformModes", JSON.stringify(modeMap));
      }
      target.renameMode(modeMap[mode], name);
    }
    modes.set(c.id, modeMap);
    for (const v of c.variables) {
      const key = `${c.id}:${v.tokenId}`;
      let variable = plan.ownedVariables.find((x) => x.getPluginData(idKey) === key);
      if (!variable) {
        variable = figma.variables.createVariable(v.name, target, v.figmaType);
        variable.setPluginData(sourceKey, payload.source);
        variable.setPluginData(idKey, key);
      }
      variable.name = v.name;
      variable.description = v.description || "";
      variables.set(key, variable);
      names.set(`${c.id}:${v.name}`, variable);
    }
  }
  // All identities exist before aliases are assigned, including forward references.
  for (const c of payload.collections)
    for (const v of c.variables) {
      const variable = variables.get(`${c.id}:${v.tokenId}`);
      for (const mode of c.modes) {
        const entry = v.modes[mode];
        let value = entry.value;
        if (entry.isAlias)
          value = figma.variables.createVariableAlias(
            names.get(`${entry.aliasTargetCollection}:${entry.aliasTarget}`),
          );
        else if (v.figmaType === "COLOR")
          value = { r: value.r, g: value.g, b: value.b, a: value.a };
        variable.setValueForMode(modes.get(c.id)[mode], value);
      }
    }
  return plan.summary;
}

figma.showUI(__html__, { width: 480, height: 570, themeColors: true });
let currentPayload = null,
  busy = false;
figma.ui.onmessage = async (message) => {
  if (busy) return;
  busy = true;
  try {
    if (message.type === "preview") {
      currentPayload = null;
      const payload = JSON.parse(message.json),
        plan = await planImport(figma, payload);
      currentPayload = payload;
      figma.ui.postMessage({
        type: "preview",
        summary: plan.summary,
        source: payload.source,
        revision: payload.revision,
      });
    } else if (message.type === "apply") {
      if (!currentPayload) throw new Error("Load and review an export first.");
      const summary = await applyImport(figma, currentPayload);
      figma.commitUndo();
      figma.ui.postMessage({ type: "done", summary });
      currentPayload = null;
    }
  } catch (e) {
    figma.ui.postMessage({
      type: "error",
      message:
        e.message +
        (message.type === "apply"
          ? " Some changes may have been applied. Use Undo to revert, or fix the issue and reload the export to retry."
          : ""),
    });
  } finally {
    busy = false;
  }
};
