import { useState } from "react";
import type { PrimitiveSet } from "../lib/types";
import { addSet, removeSet, renameSet } from "../lib/mutations";
import { brandSetIds } from "../lib/sets";
import { uid } from "../lib/tokens";
import { useStore } from "../state/store";
import { useUI } from "../state/ui";
import { Button, Checkbox, Modal, Select, TextInput } from "./ui";

export function TokenSetDialog({ set, onClose }: { set?: PrimitiveSet; onClose: () => void }) {
  const { data, edit } = useStore();
  const { navigate, toast } = useUI();
  const [name, setName] = useState(set?.name ?? "");
  const [source, setSource] = useState("");
  const [confirm, setConfirm] = useState(false);
  const used = set ? data.brands.filter((b) => brandSetIds(b).includes(set.id)) : [];
  const problem = !name.trim()
    ? "Enter a set name."
    : data.primitiveSets.some(
          (s) => s.id !== set?.id && s.name.toLowerCase() === name.trim().toLowerCase(),
        )
      ? "A set with this name already exists."
      : "";
  function save() {
    if (problem) return;
    const id = set?.id ?? uid("set");
    edit(
      (d) =>
        set
          ? renameSet(d, id, name.trim())
          : addSet(d, {
              id,
              name: name.trim(),
              tokens: (d.primitiveSets.find((s) => s.id === source)?.tokens ?? []).map((t) => ({
                ...t,
                id: uid("tok"),
              })),
            }),
      { kind: "edit", message: `${set ? "Renamed" : "Created"} token set ${name.trim()}` },
    );
    navigate({ view: "tokens", setId: id, tokenId: null });
    toast("Token set saved in your draft.");
    onClose();
  }
  return (
    <Modal
      open
      title={set ? "Manage token set" : "Create token set"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!!problem} onClick={save}>
            {set ? "Save set name" : "Create set"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block space-y-2 text-sm">
          Set name
          <TextInput
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="primitives/shared"
          />
        </label>
        {name && problem && (
          <p role="alert" className="text-sm text-red-300">
            {problem}
          </p>
        )}
        {!set && (
          <label className="block space-y-2 text-sm">
            Starting tokens
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">Empty set</option>
              {data.primitiveSets.map((s) => (
                <option key={s.id} value={s.id}>
                  Copy {s.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        <p className="text-sm text-fg-muted">
          Use Themes → select a brand → Token set order to share this set or layer it with other
          sets. Renaming preserves token identities and references.
        </p>
        {set && (
          <div className="space-y-3 border-t border-line pt-4">
            {used.length ? (
              <p className="text-sm text-fg-muted">
                Used by {used.map((b) => b.name).join(", ")}. Remove this set from those brands
                before deleting it.
              </p>
            ) : (
              <>
                <Checkbox
                  checked={confirm}
                  onChange={setConfirm}
                  label={`Delete this unused set and its ${set.tokens.length} tokens`}
                />
                <Button
                  variant="danger"
                  disabled={!confirm}
                  onClick={() => {
                    edit((d) => removeSet(d, set.id), {
                      kind: "edit",
                      message: `Deleted token set ${set.name}`,
                    });
                    navigate({
                      setId: data.primitiveSets.find((s) => s.id !== set.id)?.id ?? "semantic",
                      tokenId: null,
                    });
                    onClose();
                  }}
                >
                  Delete set
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
