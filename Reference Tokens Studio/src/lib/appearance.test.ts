import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_KEY,
  readAppearance,
  resolveAppearance,
  saveAppearance,
  watchAppearance,
} from "./appearance";

afterEach(() => vi.unstubAllGlobals());

describe("platform appearance preference", () => {
  it("persists only the appearance setting, retaining unrelated workspace data", () => {
    const data = new Map([["workspace-draft", "keep me"]]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
      },
    });
    expect(readAppearance()).toBe("system");
    expect(saveAppearance("dark")).toBe(true);
    expect(readAppearance()).toBe("dark");
    expect(data.get("workspace-draft")).toBe("keep me");
    data.set(APPEARANCE_KEY, "invalid");
    expect(readAppearance()).toBe("system");
  });

  it("keeps appearance usable when browser storage throws", () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("blocked");
      },
    });
    expect(readAppearance()).toBe("system");
    expect(saveAppearance("light")).toBe(false);
    expect(resolveAppearance("light", true)).toBe("light");
    expect(resolveAppearance("dark", false)).toBe("dark");
  });

  it("follows OS changes and appearance changes from other tabs, and cleans up listeners", () => {
    const events = new EventTarget();
    const media = Object.assign(new EventTarget(), { matches: false });
    const storage = {};
    vi.stubGlobal("window", {
      localStorage: storage,
      matchMedia: () => media,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    });
    const onSystem = vi.fn(),
      onPreference = vi.fn();
    const stop = watchAppearance(onSystem, onPreference);
    media.matches = true;
    media.dispatchEvent(new Event("change"));
    expect(resolveAppearance("system", onSystem.mock.lastCall![0])).toBe("dark");
    expect(resolveAppearance("light", onSystem.mock.lastCall![0])).toBe("light");
    const dispatch = (key: string | null, value: string | null) =>
      events.dispatchEvent(
        Object.assign(new Event("storage"), { key, newValue: value, storageArea: storage }),
      );
    dispatch("workspace-draft", "dark");
    expect(onPreference).not.toHaveBeenCalled();
    dispatch(APPEARANCE_KEY, "light");
    expect(onPreference).toHaveBeenLastCalledWith("light");
    dispatch(null, null);
    expect(onPreference).toHaveBeenLastCalledWith("system");
    stop();
    onSystem.mockClear();
    onPreference.mockClear();
    media.dispatchEvent(new Event("change"));
    dispatch(APPEARANCE_KEY, "dark");
    expect(onSystem).not.toHaveBeenCalled();
    expect(onPreference).not.toHaveBeenCalled();
  });

  it("applies the same preference before first paint, even with blocked storage", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const bootstrap = html.match(/<script>([\s\S]*?)<\/script>/)![1];
    for (const saved of [null, "light", "dark", "system", "invalid", "blocked"]) {
      for (const systemDark of [true, false]) {
        const document = {
          documentElement: {
            dataset: {} as Record<string, string>,
            style: {} as Record<string, string>,
          },
        };
        runInNewContext(bootstrap, {
          document,
          matchMedia: () => ({ matches: systemDark }),
          localStorage: {
            getItem: () => {
              if (saved === "blocked") throw new Error("blocked");
              return saved;
            },
          },
        });
        const expected =
          saved === "light" || saved === "dark" ? saved : systemDark ? "dark" : "light";
        expect(document.documentElement.dataset.appearance).toBe(expected);
        expect(document.documentElement.style.colorScheme).toBe(expected);
      }
    }
  });
});

describe("semantic platform palettes", () => {
  const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
  const blocks = [...css.matchAll(/:root(?:\[data-appearance="dark"\])?\s*\{([^}]+)\}/g)];
  const palettes = blocks.map((block) =>
    Object.fromEntries(
      [...block[1].matchAll(/--app-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]),
    ),
  );
  const luminance = (hex: string) =>
    hex
      .slice(1)
      .match(/../g)!
      .map((s) => parseInt(s, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => {
    const x = luminance(a),
      y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  it("defines the same semantic roles in both modes", () => {
    expect(palettes).toHaveLength(2);
    expect(Object.keys(palettes[0]).sort()).toEqual(Object.keys(palettes[1]).sort());
  });

  it("keeps UI text readable on its surfaces and focus and control edges distinguishable", () => {
    for (const [mode, p] of palettes.entries()) {
      for (const bg of ["canvas", "sidebar", "sunken", "raised", "active", "hover", "selected"]) {
        for (const fg of [
          "fg",
          "fg-nav",
          "fg-muted",
          "fg-subtle",
          "fg-dim",
          "accent-fg",
          "danger",
          "success",
          "warning",
          "info",
        ])
          expect(contrast(p[fg], p[bg]), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const status of ["danger", "success", "warning"])
        expect(
          contrast(p[status], p[`${status}-subtle`]),
          `${mode}: ${status} status`,
        ).toBeGreaterThanOrEqual(4.5);
      for (const bg of ["action", "action-hover"])
        expect(contrast(p["on-action"], p[bg]), `${mode}: action`).toBeGreaterThanOrEqual(4.5);
      for (const bg of ["canvas", "sidebar", "sunken", "raised"])
        for (const fg of ["focus", "line-strong"])
          expect(contrast(p[fg], p[bg]), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
});
