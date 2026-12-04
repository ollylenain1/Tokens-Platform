export type AppearancePreference = "system" | "light" | "dark";
export type Appearance = Exclude<AppearancePreference, "system">;
export const APPEARANCE_KEY = "tokens-platform.appearance";

export function appearancePreference(value: unknown): AppearancePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveAppearance(
  preference: AppearancePreference,
  systemDark: boolean,
): Appearance {
  return preference === "system" ? (systemDark ? "dark" : "light") : preference;
}

export function readAppearance(): AppearancePreference {
  try {
    return appearancePreference(window.localStorage.getItem(APPEARANCE_KEY));
  } catch {
    return "system";
  }
}

export function saveAppearance(preference: AppearancePreference): boolean {
  try {
    window.localStorage.setItem(APPEARANCE_KEY, preference);
    return true;
  } catch {
    return false;
  }
}

/** Follow OS and other-tab changes without writing back or touching workspace data. */
export function watchAppearance(
  onSystem: (dark: boolean) => void,
  onPreference: (preference: AppearancePreference) => void,
) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const update = () => onSystem(media.matches);
  const sync = (event: StorageEvent) => {
    try {
      if (event.storageArea !== window.localStorage) return;
    } catch {
      return;
    }
    if (event.key === APPEARANCE_KEY || event.key === null)
      onPreference(appearancePreference(event.newValue));
  };
  update();
  media.addEventListener("change", update);
  window.addEventListener("storage", sync);
  return () => {
    media.removeEventListener("change", update);
    window.removeEventListener("storage", sync);
  };
}
