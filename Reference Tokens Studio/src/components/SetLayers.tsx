import { useState } from "react";
import type { Brand } from "../lib/types";
import { brandSetIds, composedSet } from "../lib/sets";
import { updateBrand } from "../lib/mutations";
import { useStore } from "../state/store";
import { Button, Modal, Select } from "./ui";

export function SetLayers({ brand, onClose }: { brand: Brand; onClose: () => void }) {
  const { data, edit } = useStore();
  const [ids, setIds] = useState(brandSetIds(brand));
  const [add, setAdd] = useState("");
  const preview = composedSet(data, { ...brand, primitiveSetIds: ids });
  const total = ids.reduce(
    (n, id) => n + (data.primitiveSets.find((s) => s.id === id)?.tokens.length ?? 0),
    0,
  );
  function move(index: number, offset: number) {
    const next = [...ids];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setIds(next);
  }
  return (
    <Modal
      open
      title={`Token sets for ${brand.name}`}
      onClose={onClose}
      width={620}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            disabled={!preview}
            onClick={() => {
              edit(
                (d) => updateBrand(d, { ...brand, primitiveSetId: ids[0], primitiveSetIds: ids }),
                { kind: "edit", message: `Updated token set order for ${brand.name}` },
              );
              onClose();
            }}
          >
            Apply set order
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-fg-muted">
          Sets are applied from top to bottom. Later sets override earlier tokens with the same
          path. Shared sets remain reusable across brands.
        </p>
        <ol className="space-y-2">
          {ids.map((id, index) => (
            <li
              key={id}
              className="flex flex-wrap items-center gap-2 rounded border border-line p-2"
            >
              <span className="mr-auto text-sm">
                {index + 1}. {data.primitiveSets.find((s) => s.id === id)?.name ?? `Missing: ${id}`}
              </span>
              <Button
                size="sm"
                aria-label={`Move ${id} earlier`}
                disabled={index === 0}
                onClick={() => move(index, -1)}
              >
                Earlier
              </Button>
              <Button
                size="sm"
                aria-label={`Move ${id} later`}
                disabled={index === ids.length - 1}
                onClick={() => move(index, 1)}
              >
                Later
              </Button>
              <Button
                size="sm"
                aria-label={`Remove ${id} from brand`}
                disabled={ids.length === 1}
                onClick={() => setIds(ids.filter((x) => x !== id))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ol>
        <div className="flex gap-2">
          <Select aria-label="Set to add" value={add} onChange={(e) => setAdd(e.target.value)}>
            <option value="">Choose a token set</option>
            {data.primitiveSets
              .filter((s) => !ids.includes(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
          <Button
            disabled={!add}
            onClick={() => {
              setIds([...ids, add]);
              setAdd("");
            }}
          >
            Add layer
          </Button>
        </div>
        <p className="text-sm">
          {preview?.tokens.length ?? 0} effective primitive tokens ·{" "}
          {total - (preview?.tokens.length ?? 0)} overridden entries
        </p>
        <p className="text-xs text-fg-muted">
          References resolve against the final composition. Each source set must also validate on
          its own. Mapping issues are shown after applying the order.
        </p>
      </div>
    </Modal>
  );
}
