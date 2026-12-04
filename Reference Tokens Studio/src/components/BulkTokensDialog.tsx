import { useState } from "react";
import type { PrimitiveToken, SemanticToken } from "../lib/types";
import {
  countPrimitiveReferences,
  countSemanticReferences,
  removePrimitive,
  removeSemantic,
  updateSet,
} from "../lib/mutations";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { Button, Checkbox, Modal, Select, TextInput } from "./ui";

export function BulkTokensDialog({
  tokens,
  setId,
  onClose,
}: {
  tokens: (PrimitiveToken | SemanticToken)[];
  setId: string | null;
  onClose: () => void;
}) {
  const { data, edit } = useStore();
  const { toast } = useUI();
  const [ids, setIds] = useState<string[]>(tokens.map((t) => t.id));
  const [action, setAction] = useState("deprecate");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const chosen = tokens.filter((t) => ids.includes(t.id));
  const references = chosen.reduce(
    (n, t) =>
      n +
      (setId
        ? countPrimitiveReferences(data, setId, t.path)
        : countSemanticReferences(data, t.path)),
    0,
  );
  function apply() {
    edit(
      (d) => {
        if (action === "delete")
          return chosen.reduce(
            (next, t) => (setId ? removePrimitive(next, setId, t.id) : removeSemantic(next, t.id)),
            d,
          );
        const metadata = { deprecated: action === "deprecate" ? reason.trim() || true : false };
        if (setId)
          return updateSet(d, setId, (s) => ({
            ...s,
            tokens: s.tokens.map((t) => (ids.includes(t.id) ? { ...t, ...metadata } : t)),
          }));
        return {
          ...d,
          semantic: d.semantic.map((t) => (ids.includes(t.id) ? { ...t, ...metadata } : t)),
        };
      },
      {
        kind: "edit",
        message: `${action === "delete" ? "Deleted" : action === "deprecate" ? "Deprecated" : "Reactivated"} ${chosen.length} tokens`,
      },
    );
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
          checked={ids.length === tokens.length}
          onChange={(checked) => {
            setIds(checked ? tokens.map((t) => t.id) : []);
            setConfirmed(false);
          }}
          label="Select all filtered tokens"
        />
        <div className="max-h-64 space-y-2 overflow-auto border-y border-line py-3">
          {tokens.map((t) => (
            <Checkbox
              key={t.id}
              checked={ids.includes(t.id)}
              label={t.path}
              onChange={(checked) => {
                setIds((current) =>
                  checked ? [...current, t.id] : current.filter((id) => id !== t.id),
                );
                setConfirmed(false);
              }}
            />
          ))}
        </div>
        <p className="text-sm text-fg-muted">
          {references} references point to the selected tokens
          {!setId ? ". Deleting also removes their brand and appearance mappings" : ""}.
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
