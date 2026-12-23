import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getFrostConfig,
  initFrost,
  resetFrostController,
  setFrostTier,
} from "./frost-controller.js";
import { attachPopupMotion } from "./motion-runtime.js";

type MediaEntry = {
  matches: boolean;
  listeners: Set<(ev: { matches: boolean; media: string }) => void>;
};

function installMatchMediaMock(initial: Record<string, boolean> = {}) {
  const map = new Map<string, MediaEntry>();
  const getEntry = (query: string): MediaEntry => {
    let entry = map.get(query);
    if (!entry) {
      entry = { matches: Boolean(initial[query]), listeners: new Set() };
      map.set(query, entry);
    }
    return entry;
  };
  const mockFn = vi.fn((query: string) => {
    const entry = getEntry(query);
    return {
      get matches() {
        return entry.matches;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, fn: (ev: { matches: boolean; media: string }) => void) => {
        entry.listeners.add(fn);
      },
      removeEventListener: (_type: string, fn: (ev: { matches: boolean; media: string }) => void) => {
        entry.listeners.delete(fn);
      },
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    };
  });
  vi.stubGlobal("matchMedia", mockFn);
  window.matchMedia = mockFn as unknown as typeof window.matchMedia;
  return {
    setMatch(query: string, matches: boolean) {
      const entry = getEntry(query);
      entry.matches = matches;
      for (const fn of [...entry.listeners]) {
        fn({ matches, media: query });
      }
    },
  };
}

describe("runtime/frost-controller degradation and motion compositor discipline", () => {
  beforeEach(() => {
    resetFrostController();
    document.documentElement.className = "";
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.fx;
    delete document.documentElement.dataset.frostTier;
    delete document.documentElement.dataset.frostPreset;
    document.documentElement.style.removeProperty("--frost-opacity");
    document.body.innerHTML = "";
    localStorage.clear();

    vi.stubGlobal("CSS", {
      supports: (prop: string) => prop === "backdrop-filter" || prop === "-webkit-backdrop-filter",
    });
  });

  afterEach(() => {
    resetFrostController();
    vi.unstubAllGlobals();
  });

  it("auto-syncs lightweight tier to documentElement on first getFrostConfig even without initFrost()", () => {
    installMatchMediaMock();

    const snap = getFrostConfig();
    expect(snap.resolvedTier).toBe("lightweight");
    expect(document.documentElement.dataset.frostTier).toBe("lightweight");
    expect(document.documentElement.dataset.frostPreset).toBe("balanced");
    expect(document.documentElement.style.getPropertyValue("--frost-opacity")).toBe("0.62");
  });

  it("forces solid tier for forced-colors, reduced-transparency, [data-fx=low], and missing backdrop-filter", async () => {
    const mm = installMatchMediaMock();

    expect(initFrost({ defaultTier: "auto" }).resolvedTier).toBe("lightweight");

    mm.setMatch("(forced-colors: active)", true);
    expect(getFrostConfig().resolvedTier).toBe("solid");
    expect(document.documentElement.dataset.frostTier).toBe("solid");

    mm.setMatch("(forced-colors: active)", false);
    expect(getFrostConfig().resolvedTier).toBe("lightweight");

    mm.setMatch("(prefers-reduced-transparency: reduce)", true);
    expect(getFrostConfig().resolvedTier).toBe("solid");

    mm.setMatch("(prefers-reduced-transparency: reduce)", false);
    expect(getFrostConfig().resolvedTier).toBe("lightweight");

    document.documentElement.dataset.fx = "low";
    await Promise.resolve();
    expect(getFrostConfig().resolvedTier).toBe("solid");
    expect(document.documentElement.dataset.frostTier).toBe("solid");
    delete document.documentElement.dataset.fx;
    await Promise.resolve();
    expect(getFrostConfig().resolvedTier).toBe("lightweight");

    setFrostTier("solid");
    expect(getFrostConfig().resolvedTier).toBe("solid");
    setFrostTier("lightweight");
    expect(getFrostConfig().resolvedTier).toBe("lightweight");

    vi.stubGlobal("CSS", { supports: () => false });
    expect(getFrostConfig().resolvedTier).toBe("solid");
  });

  it("animates popup spring purely via compositor properties without touching filter", () => {
    installMatchMediaMock();
    const panel = document.createElement("div");
    panel.className = "mw-popover mw-frost";
    document.body.appendChild(panel);

    const handle = attachPopupMotion(panel, "morph");
    handle.setOpen(true, "pointer");

    expect(panel.getAttribute("data-mw-motion")).toBe("entering");
    expect(panel.style.translate).not.toBe("");
    expect(panel.style.scale).not.toBe("");
    expect(panel.style.opacity).not.toBe("");
    expect(panel.style.filter).toBe("");

    handle.destroy();
    panel.remove();
  });
});
