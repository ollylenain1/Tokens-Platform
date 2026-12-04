import { useState } from "react";
import { Button, Modal } from "./ui";
import { importDocument, type ImportResult } from "../lib/importer";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { validateProject } from "../lib/resolve";

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { data, edit } = useStore();
  const { toast, navigate } = useUI();
  const [result, setResult] = useState<ImportResult | null>(null),
    [error, setError] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const next =
    result?.workspace ??
    (result ? { ...data, primitiveSets: [...data.primitiveSets, ...result.sets] } : null);
  const issues = next ? validateProject(next) : [];
  async function load(files: FileList | null) {
    setError("");
    setResult(null);
    setConfirmed(false);
    if (!files?.length) return;
    try {
      const all: ImportResult = { sets: [], warnings: [] };
      for (const file of Array.from(files)) {
        if (file.size > 5_000_000) throw new Error("Each JSON file must be smaller than 5 MB.");
        const r = importDocument(await file.text(), file.name);
        if (r.workspace) {
          if (files.length !== 1) throw new Error("Import workspace backups one at a time.");
          all.workspace = r.workspace;
        }
        all.sets.push(...r.sets);
        all.warnings.push(...r.warnings);
      }
      setResult(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    }
  }
  return (
    <Modal
      open
      title="Import tokens"
      onClose={onClose}
      width={640}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!next || (!!result?.workspace && !confirmed)}
            onClick={() => {
              if (!next) return;
              edit(() => next, {
                kind: "edit",
                message: result?.workspace ? "Restored workspace backup" : "Imported token sets",
              });
              navigate({
                view: "tokens",
                setId: next.primitiveSets[next.primitiveSets.length - 1]?.id ?? "semantic",
                tokenId: null,
              });
              toast("Imported into your draft. Review and push to save in the repository.");
              onClose();
            }}
          >
            Import into draft
          </Button>
        </>
      }
    >
      <div className="space-y-4 p-1">
        <p className="text-sm text-fg-muted">
          Choose DTCG JSON, Tokens Studio value/type JSON, or a workspace backup. Imports are
          previewed before changing your draft.
        </p>
        <input
          aria-label="Token JSON files"
          type="file"
          accept=".json,application/json"
          multiple
          onChange={(e) => void load(e.target.files)}
          className="w-full text-sm"
        />
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        {result && (
          <>
            <p>
              {result.workspace
                ? "Replace this draft with the workspace backup"
                : `Add ${result.sets.length} token sets containing ${result.sets.reduce((n, s) => n + s.tokens.length, 0)} tokens`}
            </p>
            {result.workspace && (
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                Replace the current branch’s draft. Repository files change only after a push.
              </label>
            )}
            {result.warnings.map((w, i) => (
              <p key={i} className="text-sm text-amber-300">
                {w}
              </p>
            ))}
            <p className="text-sm">
              {issues.length
                ? `${issues.length} validation issues to fix before release.`
                : "All references and values validate."}
            </p>
            {issues.slice(0, 8).map((i) => (
              <p key={i.key} className="text-xs text-amber-300">
                {i.path}: {i.message}
              </p>
            ))}
            <ul className="max-h-52 overflow-auto text-sm">
              {(result.workspace?.primitiveSets ?? result.sets).map((s) => (
                <li key={s.id} className="border-b border-line py-2">
                  {s.name} · {s.tokens.length} tokens
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
