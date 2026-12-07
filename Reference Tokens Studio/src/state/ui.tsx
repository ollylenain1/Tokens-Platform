import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type View =
  | "repository"
  | "tokens"
  | "themes"
  | "exports"
  | "branches"
  | "activity"
  | "integrations";
export type Intent = "publish" | "add-brand" | "pull" | "commit" | null;
export type ExportTarget = "figma" | "dtcg" | null;

export const NEW_TOKEN = "__new__";
export const SEMANTIC_SET = "semantic";
export const ALL_TOKENS = "__all_tokens__";

export interface NavState {
  view: View;
  /** Tokens view: primitive set id, SEMANTIC_SET or ALL_TOKENS. */
  setId: string;
  /** Tokens view: inspected token id or NEW_TOKEN. */
  tokenId: string | null;
  /** Themes view: selected brand option. */
  brandId: string | null;
  themeGroup: "brand" | "mode";
  /** Themes view: semantic token row to highlight. */
  focusTokenId: string | null;
  exportTarget: ExportTarget;
  exportEditorName: string | null;
  intent: Intent;
}

interface Toast {
  id: number;
  message: string;
  tone: "default" | "success" | "error";
}

interface UIValue {
  nav: NavState;
  navigate: (patch: Partial<NavState>) => void;
  toasts: Toast[];
  toast: (message: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

const UIContext = createContext<UIValue | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [nav, setNav] = useState<NavState>({
    view: "tokens",
    setId: ALL_TOKENS,
    tokenId: null,
    brandId: null,
    themeGroup: "brand",
    focusTokenId: null,
    exportTarget: null,
    exportEditorName: null,
    intent: null,
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const navigate = useCallback(
    (patch: Partial<NavState>) =>
      setNav((current) => ({
        ...current,
        ...(patch.view && patch.view !== current.view ? { exportEditorName: null } : {}),
        ...patch,
      })),
    [],
  );
  const dismissToast = useCallback(
    (id: number) => setToasts((current) => current.filter((t) => t.id !== id)),
    [],
  );
  const toast = useCallback(
    (message: string, tone: Toast["tone"] = "success") => {
      const id = ++counter.current;
      setToasts((current) => [...current.slice(-2), { id, message, tone }]);
      window.setTimeout(() => dismissToast(id), 3200);
    },
    [dismissToast],
  );

  const value = useMemo(
    () => ({ nav, navigate, toasts, toast, dismissToast }),
    [nav, navigate, toasts, toast, dismissToast],
  );
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI(): UIValue {
  const value = useContext(UIContext);
  if (!value) throw new Error("useUI must be used inside UIProvider");
  return value;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}
