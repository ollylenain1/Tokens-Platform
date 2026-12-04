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
