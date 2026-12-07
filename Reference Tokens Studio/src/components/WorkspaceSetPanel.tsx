import { useState } from "react";
import { Plus, Settings2 } from "lucide-react";
import { useStore } from "../state/store";
import { ALL_TOKENS, SEMANTIC_SET, useUI } from "../state/ui";
import { Button, CountBadge, IconButton, PanelHeader, SidePanel, TreeGroup, TreeItem } from "./ui";
import { TokenSetDialog } from "./TokenSetDialog";

export function WorkspaceSetPanel({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect?: (id: string) => void;
}) {
  const { data } = useStore();
  const { nav, navigate } = useUI();
  const [dialog, setDialog] = useState<"new" | "edit" | null>(null);
  const set = data.primitiveSets.find((item) => item.id === nav.setId);
  const count = data.primitiveSets.reduce(
    (n, item) => n + item.tokens.length,
    data.semantic.length,
  );
  const select = (id: string) => {
    if (onSelect) onSelect(id);
    else navigate({ view: "tokens", setId: id, tokenId: null });
    onClose();
  };
  return (
    <>
      <SidePanel open={open} onClose={onClose} label="Token sets">
        <PanelHeader
          title="Token sets"
          action={
            <div className="flex gap-1">
              <IconButton
                label="Manage token set"
                disabled={!set}
                onClick={() => setDialog("edit")}
              >
                <Settings2 size={16} />
              </IconButton>
              <IconButton label="Create token set" onClick={() => setDialog("new")}>
                <Plus size={17} />
              </IconButton>
            </div>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          <button
            type="button"
            className={`mb-1 flex h-8 w-full items-center justify-between rounded-md px-2 text-sm hover:bg-hover ${nav.setId === ALL_TOKENS ? "bg-active text-fg" : ""}`}
            onClick={() => select(ALL_TOKENS)}
            aria-current={nav.setId === ALL_TOKENS ? "page" : undefined}
          >
            All tokens <CountBadge>{count}</CountBadge>
          </button>
          <TreeGroup label="primitives" count={count - data.semantic.length}>
            {data.primitiveSets.map((item) => (
              <TreeItem
                key={item.id}
                title={item.name}
                active={nav.setId === item.id}
                onClick={() => select(item.id)}
                trailing={<CountBadge>{item.tokens.length}</CountBadge>}
              >
                {item.name.replace(/^primitives\//, "")}
              </TreeItem>
            ))}
          </TreeGroup>
          <TreeGroup
            label="semantic"
            count={data.semantic.length}
            active={nav.setId === SEMANTIC_SET}
            onClick={() => select(SEMANTIC_SET)}
          />
        </div>
      </SidePanel>
      {dialog && (
        <TokenSetDialog set={dialog === "edit" ? set : undefined} onClose={() => setDialog(null)} />
      )}
    </>
  );
}
