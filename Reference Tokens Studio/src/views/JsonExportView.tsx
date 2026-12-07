import { useMemo, useState } from "react";
import { ExportWorkbench } from "../components/ExportWorkbench";
import { ExportThemeChoice } from "./CodeExportEditor";
import {
  dtcgJsonExport,
  figmaJsonExport,
  rawJsonExport,
  type FigmaOutput,
} from "../lib/jsonExports";
import { repositoryKey } from "../lib/sync/types";
import { useStore } from "../state/store";
import { pluralize } from "../lib/tokens";

export function JsonExportView({
  format,
  onClose,
}: {
  format: "raw" | "dtcg" | "figma";
  onClose: () => void;
}) {
  const { data, state, remoteHead, changes } = useStore();
  const [themeId, setThemeId] = useState("");
  const source = state.settings.sync ? repositoryKey(state.settings.sync) : "local-workspace";
  const revision = changes.length ? "uncommitted" : remoteHead || "local";
  const title = { raw: "Raw JSON", dtcg: "DTCG JSON", figma: "Figma Variables" }[format];
  const output: FigmaOutput = useMemo(
    () =>
      format === "raw"
        ? rawJsonExport(data)
        : format === "dtcg"
          ? dtcgJsonExport(data, themeId)
          : figmaJsonExport(data, themeId, source, revision),
    [format, data, themeId, source, revision],
  );
  return (
    <ExportWorkbench
      title={title}
      name={title}
      output={output}
      onBack={onClose}
      blockIndividual={format === "figma"}
      downloadLabels
      actions={
        format !== "raw" && (
          <div className="w-36 sm:w-48">
            <ExportThemeChoice value={themeId} onChange={setThemeId} />
          </div>
        )
      }
      settingsLabel="Summary"
      settings={
        format === "figma" && (
          <div className="space-y-5">
            <section className="space-y-2 text-sm text-fg-muted">
              <h2 className="font-medium text-fg">Figma export summary</h2>
              <p>{pluralize(output.summary?.collections ?? 0, "collection")}</p>
              <p>{pluralize(output.summary?.variables ?? 0, "variable")}</p>
              <p>{pluralize(output.summary?.permutations ?? 0, "permutation")}</p>
            </section>
            <p className="text-xs leading-5 text-fg-subtle">
              Import figma-variables.json with the internal Figma plugin. Collection files provide
              individual previews.
            </p>
            <section className="border-t border-line pt-4">
              <h2 className="mb-3 text-sm font-medium">Creation order</h2>
              <ol className="space-y-1.5 pl-3 text-xs text-fg-muted">
                {output.summary?.creationOrder.map((item, index) => (
                  <li
                    key={`${item.collection}:${item.name}:${index}`}
                    title={item.collection}
                    className="break-words"
                  >
                    {item.name}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )
      }
    />
  );
}
