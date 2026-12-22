import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getFrostConfig,
  initFrost,
  resetFrostController,
  setFrostTier,
} from "./frost-controller.js";
import { bindFrostSurface } from "./frost-engine.js";
import { attachCapLens, attachSwitchLens } from "./lens-controls.js";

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

function parseCssRgb(css: string): [number, number, number, number] {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*[,/]\s*([\d.]+))?\s*\)/.exec(css);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? Math.round(Number(m[4]) * 255) : 255];
  }
  return [252, 250, 247, 255];
}

function createFake2dContext(fillCalls: string[] = []) {
  let currentFill = "#000";
  return {
    canvas: { width: 100, height: 100 },
    set fillStyle(val: string) {
      currentFill = val;
      fillCalls.push(val);
    },
    get fillStyle() {
      return currentFill;
    },
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    direction: "ltr",
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    setTransform: vi.fn(),
    setLineDash: vi.fn(),
    clip: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(parseCssRgb(currentFill)) })),
    measureText: vi.fn(() => ({ width: 10, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 })),
    fillText: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

function installCanvasMocks() {
  const uniforms = new Map<string, number[]>();
  const glCanvases: HTMLCanvasElement[] = [];
  const fillCalls: string[] = [];
  let shaderIdx = 1;
  let texIdx = 1;
  let bufIdx = 1;
  let fboIdx = 1;

  const makeGl = () => ({
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    UNIFORM_BUFFER: 0x8a11,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    FLOAT: 0x1406,
    TEXTURE_2D: 0x0de1,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_MIN_FILTER: 0x2801,
    CLAMP_TO_EDGE: 0x812f,
    LINEAR: 0x2601,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    UNSIGNED_BYTE: 0x1401,
    TEXTURE0: 0x84c0,
    TEXTURE2: 0x84c2,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    UNPACK_COLORSPACE_CONVERSION_WEBGL: 0x9243,
    NONE: 0,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    TRIANGLES: 0x0004,
    BLEND: 0x0be2,
    DEPTH_TEST: 0x0b71,
    UNIFORM_OFFSET: 0x8a3b,
    UNIFORM_BLOCK_DATA_SIZE: 0x8a40,
    createShader: () => ({ id: shaderIdx++ }),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    createProgram: () => ({ id: 1 }),
    attachShader: vi.fn(),
    bindAttribLocation: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: () => true,
    deleteShader: vi.fn(),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    createBuffer: () => ({ id: bufIdx++ }),
    bindBuffer: vi.fn(),
    bindBufferBase: vi.fn(),
    bufferData: vi.fn(),
    bufferSubData: vi.fn(),
    deleteBuffer: vi.fn(),
    getAttribLocation: () => 0,
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: vi.fn(),
    getUniformIndices: (_p: unknown, names: string[]) => names.map((_, i) => i),
    getActiveUniforms: (_p: unknown, indices: number[]) => indices.map((i) => i * 16),
    getActiveUniformBlockParameter: () => 37 * 16,
    texParameteri: vi.fn(),
    createTexture: () => ({ id: texIdx++ }),
    bindTexture: vi.fn(),
    texImage2D: vi.fn(),
    texStorage2D: vi.fn(),
    texSubImage2D: vi.fn(),
    generateMipmap: vi.fn(),
    deleteTexture: vi.fn(),
    createFramebuffer: () => ({ id: fboIdx++ }),
    bindFramebuffer: vi.fn(),
    framebufferTexture2D: vi.fn(),
    checkFramebufferStatus: () => 0x8cd5,
    invalidateFramebuffer: vi.fn(),
    deleteFramebuffer: vi.fn(),
    pixelStorei: vi.fn(),
    activeTexture: vi.fn(),
    disable: vi.fn(),
    viewport: vi.fn(),
    drawArrays: vi.fn(),
    getUniformLocation: (_p: unknown, name: string) => ({ name }),
    uniform1i: vi.fn(),
    uniform1f: (loc: { name: string } | null, a: number) => {
      if (loc) uniforms.set(loc.name, [a]);
    },
    uniform2f: (loc: { name: string } | null, a: number, b: number) => {
      if (loc) uniforms.set(loc.name, [a, b]);
    },
    uniform3f: (loc: { name: string } | null, a: number, b: number, c: number) => {
      if (loc) uniforms.set(loc.name, [a, b, c]);
    },
    uniform4f: (loc: { name: string } | null, a: number, b: number, c: number, d: number) => {
      if (loc) uniforms.set(loc.name, [a, b, c, d]);
    },
    getExtension: (ext: string) =>
      ext === "WEBGL_lose_context" ? { loseContext: vi.fn() } : null,
  });

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
    if (type === "webgl2") {
      glCanvases.push(this);
      return makeGl() as unknown as WebGL2RenderingContext;
    }
    if (type === "2d") {
      return createFake2dContext(fillCalls);
    }
    return origGetContext.call(this, type as never);
  } as typeof HTMLCanvasElement.prototype.getContext;

  return {
    uniforms,
    glCanvases,
    fillCalls,
    restore: () => {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    },
  };
}

function mockHostRect(el: HTMLElement, width: number, height: number) {
  Object.defineProperty(el, "offsetWidth", { value: width, configurable: true });
  Object.defineProperty(el, "offsetHeight", { value: height, configurable: true });
  el.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: width,
      bottom: height,
      width,
      height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

describe("runtime/frost & lens degradation and responsiveness", () => {
  let restoreCanvas: (() => void) | null = null;
  let rafQueue: Array<FrameRequestCallback> = [];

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

    rafQueue = [];
    let rafId = 1;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      rafQueue.push(cb);
      return rafId++;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });

  afterEach(() => {
    restoreCanvas?.();
    restoreCanvas = null;
    resetFrostController();
    vi.unstubAllGlobals();
  });

  const flushRaf = (ts = 16) => {
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const cb of batch) cb(ts);
  };

  it("auto-syncs tier to documentElement on first getFrostConfig/bind even without initFrost()", () => {
    installMatchMediaMock();
    const mocks = installCanvasMocks();
    restoreCanvas = mocks.restore;

    const snap = getFrostConfig();
    expect(snap.resolvedTier).toBe("liquid");
    expect(document.documentElement.dataset.frostTier).toBe("liquid");
    expect(document.documentElement.dataset.frostPreset).toBe("balanced");
    expect(document.documentElement.style.getPropertyValue("--frost-opacity")).toBe("0.62");
  });

  it("forces solid tier for forced-colors, reduced-transparency, [data-fx=low], and missing backdrop-filter", async () => {
    const mm = installMatchMediaMock();
    const mocks = installCanvasMocks();
    restoreCanvas = mocks.restore;

    expect(initFrost({ defaultTier: "liquid" }).resolvedTier).toBe("liquid");

    mm.setMatch("(forced-colors: active)", true);
    expect(getFrostConfig().resolvedTier).toBe("solid");
    expect(document.documentElement.dataset.frostTier).toBe("solid");

    mm.setMatch("(forced-colors: active)", false);
    expect(getFrostConfig().resolvedTier).toBe("liquid");

    mm.setMatch("(prefers-reduced-transparency: reduce)", true);
    expect(getFrostConfig().resolvedTier).toBe("solid");

    mm.setMatch("(prefers-reduced-transparency: reduce)", false);
    expect(getFrostConfig().resolvedTier).toBe("liquid");

    document.documentElement.dataset.fx = "low";
    await Promise.resolve();
    expect(getFrostConfig().resolvedTier).toBe("solid");
    expect(document.documentElement.dataset.frostTier).toBe("solid");
    delete document.documentElement.dataset.fx;
    await Promise.resolve();
    expect(getFrostConfig().resolvedTier).toBe("liquid");

    vi.stubGlobal("CSS", { supports: () => false });
    expect(getFrostConfig().resolvedTier).toBe("solid");
  });

  it("stops frost & lens render loops and clears ready marks when leaving liquid tier", () => {
    installMatchMediaMock();
    const mocks = installCanvasMocks();
    restoreCanvas = mocks.restore;

    initFrost({ defaultTier: "liquid" });

    const frostHost = document.createElement("div");
    frostHost.className = "mw-popover mw-frost";
    mockHostRect(frostHost, 200, 64);
    document.body.appendChild(frostHost);

    const switchHost = document.createElement("button");
    switchHost.className = "mw-toggle-switch";
    mockHostRect(switchHost, 52, 24);
    document.body.appendChild(switchHost);

    const frostHandle = bindFrostSurface(frostHost, { variant: "regular" });
    const switchHandle = attachSwitchLens(switchHost, { initialChecked: true });

    flushRaf(16);
    expect(frostHost.hasAttribute("data-mw-frost-ready")).toBe(true);
    expect(frostHost.querySelector(".mw-frost-canvas")).not.toBeNull();
    expect(switchHost.hasAttribute("data-mw-lens-ready")).toBe(true);
    expect(switchHost.querySelector(".mw-lens-canvas")).not.toBeNull();

    setFrostTier("lightweight");
    expect(frostHost.hasAttribute("data-mw-frost-ready")).toBe(false);
    expect(frostHost.querySelector(".mw-frost-canvas")).toBeNull();
    expect(switchHost.hasAttribute("data-mw-lens-ready")).toBe(false);
    expect(switchHost.querySelector(".mw-lens-canvas")).toBeNull();

    frostHandle.destroy();
    switchHandle.destroy();
  });

  it("resolves uTone, nearest [data-theme]/[data-frost-preset], host --bg-surface, and solid fallback for tiny hosts", async () => {
    const mm = installMatchMediaMock();
    const mocks = installCanvasMocks();
    restoreCanvas = mocks.restore;

    initFrost({ defaultTier: "liquid" });

    document.documentElement.style.setProperty("--bg-surface", "rgb(253, 252, 250)");
    const outer = document.createElement("div");
    outer.dataset.theme = "light";
    outer.dataset.frostPreset = "tinted";
    const inner = document.createElement("div");
    inner.dataset.theme = "dark";
    inner.dataset.frostPreset = "clear";

    const host = document.createElement("div");
    host.className = "mw-dialog mw-frost mw-frost--thick";
    host.style.setProperty("--bg-surface", "rgb(24, 23, 22)");
    mockHostRect(host, 240, 120);
    inner.appendChild(host);
    outer.appendChild(inner);
    document.body.appendChild(outer);

    const handle = bindFrostSurface(host, { variant: "thick" });
    flushRaf(16);

    expect(host.dataset.mwFrostTone).toBe("dark");
    expect(mocks.uniforms.get("uTone")).toEqual([0.62, 1.06, 1]);
    // Local clear preset (0.35) overrides outer tinted preset (0.85) -> 0.86 + 0.12*0.35 = 0.902
    expect(mocks.uniforms.get("uFrost")?.[0]).toBeCloseTo(0.902, 3);
    // surfaceColorOf reads host's computed --bg-surface when ancestors are transparent
    expect(mocks.uniforms.get("uSurface")?.[0]).toBeCloseTo(24 / 255, 2);

    // Flipping local [data-theme] updates tone & redraws
    inner.dataset.theme = "light";
    await Promise.resolve();
    flushRaf(32);
    expect(host.dataset.mwFrostTone).toBe("light");
    expect(mocks.uniforms.get("uTone")).toEqual([1.07, 1, 0]);

    // OS matchMedia dark change triggers redraw when no local [data-theme] overrides
    delete outer.dataset.theme;
    delete inner.dataset.theme;
    mm.setMatch("(prefers-color-scheme: dark)", true);
    flushRaf(48);
    expect(host.dataset.mwFrostTone).toBe("dark");

    // Multiple static backdrop mutations coalesce into a single rAF
    const bgNode = document.createElement("p");
    bgNode.textContent = "one";
    document.body.appendChild(bgNode);
    bgNode.textContent = "two";
    await Promise.resolve();
    expect(rafQueue.length).toBe(1);
    flushRaf(64);

    // Too-small/narrow host (<20px) falls back to solid and clears ready
    mockHostRect(host, 16, 16);
    handle.refresh();
    flushRaf(80);
    expect(host.hasAttribute("data-mw-frost-solid")).toBe(true);
    expect(host.hasAttribute("data-mw-frost-ready")).toBe(false);

    handle.destroy();
    expect(host.hasAttribute("data-mw-frost-host")).toBe(false);
    expect(host.hasAttribute("data-mw-frost-solid")).toBe(false);
  });

  it("notifies frost controller on lens webglcontextlost, reads --accent-solid for Switch, and preserves attachCapLens export", () => {
    installMatchMediaMock();
    const mocks = installCanvasMocks();
    restoreCanvas = mocks.restore;

    initFrost({ defaultTier: "liquid" });

    const sw = document.createElement("button");
    sw.className = "mw-toggle-switch";
    sw.style.setProperty("--accent-solid", "rgb(194, 65, 12)");
    sw.style.setProperty("--control-knob", "rgb(255, 255, 255)");
    mockHostRect(sw, 52, 24);
    document.body.appendChild(sw);

    const swHandle = attachSwitchLens(sw, { initialChecked: true });
    flushRaf(16);
    expect(mocks.fillCalls).toContain("rgb(194, 65, 12)");

    const capHost = document.createElement("span");
    mockHostRect(capHost, 18, 18);
    document.body.appendChild(capHost);
    const capHandle = attachCapLens(capHost, { kind: "checkbox", initialState: "checked" });
    flushRaf(32);
    expect(capHost.hasAttribute("data-mw-lens-ready")).toBe(true);

    // Simulate WebGL context loss on lens GL canvas -> degrades global tier out of liquid
    const lensGlCanvas = mocks.glCanvases[mocks.glCanvases.length - 1]!;
    lensGlCanvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(getFrostConfig().resolvedTier).toBe("lightweight");
    expect(sw.hasAttribute("data-mw-lens-ready")).toBe(false);
    expect(capHost.hasAttribute("data-mw-lens-ready")).toBe(false);

    swHandle.destroy();
    capHandle.destroy();
  });
});
