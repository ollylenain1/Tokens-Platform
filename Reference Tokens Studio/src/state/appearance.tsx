import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import {
  readAppearance,
  resolveAppearance,
  saveAppearance,
  watchAppearance,
  type Appearance,
  type AppearancePreference,
} from "../lib/appearance";

interface AppearanceValue {
  preference: AppearancePreference;
  appearance: Appearance;
  saved: boolean;
  setPreference: (preference: AppearancePreference) => void;
}

const AppearanceContext = createContext<AppearanceValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(readAppearance);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [saved, setSaved] = useState(true);
  const appearance = resolveAppearance(preference, systemDark);

  useEffect(
    () =>
      watchAppearance(setSystemDark, (next) => {
        setPreferenceState(next);
        setSaved(true);
      }),
    [],
  );

  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = appearance;
    document.documentElement.style.colorScheme = appearance;
  }, [appearance]);

  const setPreference = (next: AppearancePreference) => {
    setPreferenceState(next);
    setSaved(saveAppearance(next));
  };

  return (
    <AppearanceContext.Provider value={{ preference, appearance, saved, setPreference }}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error("useAppearance must be used inside AppearanceProvider");
  return value;
}
