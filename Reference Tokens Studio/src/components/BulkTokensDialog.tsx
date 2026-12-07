import { applyTokenSelection, selectionKey, type TokenSelection } from "../lib/tokenBrowser";
import { useState } from "react";
import type { PrimitiveToken, SemanticToken } from "../lib/types";
import { countPrimitiveReferences, countSemanticReferences } from "../lib/mutations";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { Button, Checkbox, Modal, Select, TextInput } from "./ui";

export function BulkTokensDialog({
  tokens,
  setId,
  entries,
  onClose,
}: {
  tokens: (PrimitiveToken | SemanticToken)[];
  setId: string | null;
  entries?: TokenSelection[];
  onClose: () => void;
}) {
  const { data, edit } = useStore();
  const { toast } = useUI();
  const candidates = entries ?? tokens.map((token) => ({ token, setId }));
  const [ids, setIds] = useState<string[]>(candidates.map(selectionKey));
  const [action, setAction] = useState("deprecate");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const chosen = candidates.filter((entry) => ids.includes(selectionKey(entry)));
  const references = chosen.reduce(
    (n, { token: t, setId }) =>
      n +
      (setId
        ? countPrimitiveReferences(data, setId, t.path)
        : countSemanticReferences(data, t.path)),
    0,
  );
  function apply() {
    edit((d) => applyTokenSelection(d, chosen, action, reason), {
      kind: "edit",
      message: `${action === "delete" ? "Deleted" : action === "deprecate" ? "Deprecated" : "Reactivated"} ${chosen.length} tokens`,
    });
    toast("Bulk changes staged in your draft.");
    onClose();
  }
  return (
    <Modal
      open
      title="Bulk edit tokens"
      onClose={onClose}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!ids.length || (action === "delete" && !confirmed)}
            onClick={apply}
          >
            Apply to {ids.length} tokens
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-fg-muted">
          Choose from the tokens matching your current filters. Changes stay in your draft until you
          push.
        </p>
        <Select
          aria-label="Bulk action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setConfirmed(false);
          }}
        >
          <option value="deprecate">Mark deprecated</option>
          <option value="activate">Mark active</option>
          <option value="delete">Delete tokens</option>
        </Select>
        {action === "deprecate" && (
          <TextInput
            aria-label="Bulk deprecation reason"
            placeholder="Replacement or migration guidance (optional)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        <Checkbox
          checked={ids.length === candidates.length}
          onChange={(checked) => {
            setIds(checked ? candidates.map(selectionKey) : []);
            setConfirmed(false);
          }}
          label="Select all filtered tokens"
        />
        <div className="max-h-64 space-y-2 overflow-auto border-y border-line py-3">
          {candidates.map((entry) => (
            <Checkbox
              key={selectionKey(entry)}
              checked={ids.includes(selectionKey(entry))}
              label={entry.token.path}
              description={
                entries
                  ? (data.primitiveSets.find((set) => set.id === entry.setId)?.name ?? "semantic")
                  : undefined
              }
              onChange={(checked) => {
                setIds((current) =>
                  checked
                    ? [...current, selectionKey(entry)]
                    : current.filter((id) => id !== selectionKey(entry)),
                );
                setConfirmed(false);
              }}
            />
          ))}
        </div>
        <p className="text-sm text-fg-muted">
          {references} references point to the selected tokens
          {chosen.some((entry) => entry.setId === null)
            ? ". Deleting semantic tokens also removes their brand and appearance mappings"
            : ""}
          .
        </p>
        {action === "delete" && (
          <Checkbox
            checked={confirmed}
            onChange={setConfirmed}
            label={`Delete these ${ids.length} tokens from this draft`}
            description="Remaining references to deleted paths will become validation errors. Deprecating preserves existing consumers."
          />
        )}
      </div>
    </Modal>
  );
}
