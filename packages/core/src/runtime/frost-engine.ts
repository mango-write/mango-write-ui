/**
 * MangoWrite UI · 单实例 WebGL2 液态玻璃霜渲染引擎（仅桌面浏览器运行时子路径）
 *
 * Optics, shader pipeline, FROST_PASS, BACK_SKIP, MIRROR, LIGHT and GLOW formulas
 * adapted from bilalgursen/liquid-glass `engine.ts` (MIT License).
 *
 * 相比参考实现的架构强化：
 * 1. 按 Document 隔离实例（WeakMap），所有监听与 Observer 统一受 AbortController 管理，
 *    上下文丢失或降级至 lightweight/solid 时彻底释放监听、纹理、FBO 与画布；
 * 2. 逐面显式注册 `bindFrostSurface(host, opts)`，绝不盲扫 `.mw-frost`，完整尊重
 *    最大化实底（disabled）、隔离 iframe（hasIframe）与无障碍降级优先级；
 * 3. 全局 `--frost-opacity`（0 ~ 1）实时驱动折射、磨砂、覆盖率与环境倒影协同变化。
 */
import {
  clampFrostOpacity,
  FROST_PRESET_OPACITY,
  parseFrostPreset,
  resolveFrostOptics,
  type FrostConfigSnapshot,
  type FrostVariant,
  type ResolvedFrostOptics,
} from "../headless/frost-core.js";
import {
  clamp,
  MOTION_GLOW,
  MOTION_LIGHT,
  smoothstep,
  stepSpring,
  type Spring,
} from "../headless/motion-core.js";
import { drawAround, drawDom, type DomSnapshotFound } from "./dom-snapshot.js";
import {
  getFrostConfig,
  notifyFrostWebGLLost,
  subscribeFrostConfig,
} from "./frost-controller.js";
import { prefersReducedMotion, registerAfterMotionHook } from "./motion-runtime.js";

type Rgb = [number, number, number];
type Rgba = [number, number, number, number];

const DESIGN_HEIGHT = 120;
const AROUND_SCALE = 0.5;
const AROUND_EVERY = 380;
const REPAINT_EVERY = 120;
const BACK_SKIP_MOST = 1;
// 背景快照四周外扩采样边距（CSS px），让边缘模糊核与弧面折射都采样真实页面像素，彻底消除 CLAMP_TO_EDGE 边缘涂抹台阶
const BACK_PAD = 28;
// 仅超大型面板启用双 Pass 低分 FBO，常规 Popover/Select/Menu/Toast 全程单 Pass 全分辨率无缝渲染
const FROST_PASS = { area: 640_000, sigma: 8, texel: 2.5, most: 2 };
const CHOICES = ':is([role="option"],[role="menuitem"],[data-mw-frost-pick])';

const MIRROR = {
  line: 0.62,
  band: 0.24,
  depth: 0.22,
  fall: 1.4,
  soft: 1.0,
  gain: 1.45,
  dim: 0.1,
  under: 0.08,
  underFull: 0.26,
  reach: 0.45,
  reachMin: 20,
  reachMax: 72,
  near: 0.25,
  mid: 0.35,
  far: 0.4,
  bounce: 0.65,
  tint: 0.85,
};

const VERTEX_SHADER = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 uSize, uCenter, uHalf;
uniform float uUnit, uDevicePx, uCssPx;
uniform vec4 uCorners, uFieldCorners;
// Glisse 弧面 Bezel 光学参数：x=斜切宽，y=外缘最大折光拉距，z=中心微放大，w=边缘色散展宽
uniform vec4 uBezel;
uniform float uBezelShine;
uniform vec3 uSurface, uColor, uBorder, uTone;
uniform float uBorderWidth, uBorderAlpha;
uniform sampler2D uBack, uAround, uFrostPic;
uniform float uFrost, uFrostBlur, uSaturation;
uniform vec4 uFrostPass;
uniform float uBackSkip;
// 背景快照相对画布原点的外扩包围盒（设计单位：minX, minY, width, height）
uniform vec4 uBackBox;
uniform vec4 uAroundBox, uMirror, uSeen;
uniform float uAroundScale, uReach, uFall, uSoft;
uniform vec2 uUnder;
uniform vec4 uGlow, uLight;
out vec4 outColor;

vec2 toUv(vec2 d) {
  vec2 st = (d - uBackBox.xy) / max(uBackBox.zw, vec2(1e-3));
  return clamp(vec2(st.x, 1.0 - st.y), vec2(0.001), vec2(0.999));
}

vec3 backdrop(vec2 st, float lod) {
  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));
  return c.rgb + (1.0 - c.a) * uSurface;
}

vec3 around(vec2 d, float spread) {
  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));
  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));
  return c.rgb + (1.0 - c.a) * uSurface;
}

vec3 frosted(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.72 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 24; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 24.0) * 2.4 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;
    total += w;
  }
  return sum / total;
}

float roundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float bodyRect(vec2 p, vec4 r) {
  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));
}

float frostDeep(float d) {
  if (uFrostPass.x < 1.5) return 0.0;
  float band = 4.0 * uFrostPass.y * uDevicePx;
  return 1.0 - smoothstep(-band, -0.5 * band, d);
}

void main() {
  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;
  vec2 fc = pre ? gl_FragCoord.xy * uFrostPass.y : gl_FragCoord.xy;
  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;
  vec2 px = vec2(fc.x, uSize.y - fc.y);
  vec2 local = px / uUnit - uCenter;
  float dist = bodyRect(local, uCorners);

  float aa = max(fwidth(dist), 1e-4);
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  if (mask <= 0.0 && !pre) {
    outColor = vec4(0.0);
    return;
  }

  float e = 1.25;
  vec2 dir = normalize(vec2(bodyRect(local + vec2(e, 0.0), uCorners) - dist, bodyRect(local + vec2(0.0, e), uCorners) - dist) + 1e-6);

  // Glisse / iOS 26 圆弧斜切 Bezel 折射（f(x) = 1 - sqrt(x(2-x))）：
  // 在斜切内界 x=1 处同时满足位移=0 且一阶导数=0（C1 绝对连续），外缘折光浑然过渡进平面，绝无台阶感
  float fd = bodyRect(local, uFieldCorners);
  vec2 way = normalize(vec2(bodyRect(local + vec2(e, 0.0), uFieldCorners) - fd, bodyRect(local + vec2(0.0, e), uFieldCorners) - fd) + 1e-6);
  float bx = clamp(-dist / max(uBezel.x, 1e-3), 0.0, 1.0);
  float pull = uBezel.y * (1.0 - sqrt(max(0.0, (2.0 - bx) * bx)));
  vec2 base = uCenter + local / max(uBezel.z, 1e-3) - way * pull;
  vec2 spread = way * pull * uBezel.w;
  bool split = dot(spread, spread) * uUnit * uUnit >= 0.06;

  vec3 glass;
  if (uFrostBlur > 0.0 && dist < frostReach) {
    float deep = frostDeep(dist);
    vec3 frost = deep > 0.0 ? texture(uFrostPic, gl_FragCoord.xy * uFrostPass.zw).rgb : vec3(0.0);
    if (deep < 1.0) {
      vec3 here = split
        ? vec3(
            frosted(base + spread * 0.78, uFrostBlur).r,
            frosted(base, uFrostBlur).g,
            frosted(base - spread * 0.78, uFrostBlur).b
          )
        : frosted(base, uFrostBlur);
      frost = mix(here, frost, deep);
    }
    if (pre) {
      outColor = vec4(frost, 1.0);
      return;
    }
    glass = frost;
  } else {
    if (pre) {
      outColor = vec4(0.0);
      return;
    }
    glass = backdrop(toUv(base), 0.0);
  }

  if (uSaturation != 1.0) {
    glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  }

  // 最终 pass 饱和度之后只调制背景一次，随后与暖纸/暖炭霜底混合
  vec3 s = clamp(glass, 0.0, 1.0);
  vec3 g = clamp((s * uTone.x - 0.5) * uTone.y + 0.5, 0.0, 1.0);
  glass = mix(g, uColor, uFrost);

  // 极柔和的环境边缘色散倒影（仅提色不压黑，保留周遭暖色/冷色反射气韵）
  float into = clamp(-dist / max(uMirror.z, 0.01), 0.0, 1.0);
  float look = uReach * (1.0 - into);
  vec2 rimAt = uCenter + local - dir * dist;
  vec2 across = vec2(-dir.y, dir.x) * uSoft * 0.7;
  bool mirrors = uMirror.y > 0.0 && into < 1.0 && uReach > 0.0;
  if (mirrors) {
    float inside = min(uHalf.x, uHalf.y);
    vec3 seen = vec3(0.0);
    vec3 under = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float ahead = look * (0.4 + 0.3 * float(i));
      vec2 atPos = rimAt + dir * ahead;
      seen += (around(atPos, uSoft) * 0.4 + around(atPos + across, uSoft) * 0.3 + around(atPos - across, uSoft) * 0.3) * uSeen[i];
      vec2 below = rimAt - dir * min(ahead, inside);
      under += (around(below, uSoft) * 0.4 + around(below + across, uSoft) * 0.3 + around(below - across, uSoft) * 0.3) * uSeen[i];
    }
    vec3 lies = abs(under - uSurface);
    under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));
    vec3 differs = (seen - under) * uSeen.w;
    float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));
    vec3 hue = differs / max(much, 1e-4);
    much = min(much, 1.0);
    float band = pow(1.0 - into, uFall) * uMirror.y;
    float mirrorAmt = min(band, 1.0) * much;
    glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirrorAmt;
  }

  // 保色相按压提亮（GLOW）：黑仍为黑、白仍为白
  if (uGlow.w > 0.0) {
    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);
    float glowAt = uGlow.w * exp(-dot(gd, gd));
    float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    glass *= pow(glassL, 1.0 / (1.0 + glowAt)) / glassL;
  }

  // 表面按压轻光（LIGHT）
  if (uLight.w > 0.0) {
    float white = uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0);
    if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));
  }

  // 极细抗锯齿外描边（浅色近乎隐形，深色勾勒柔和白边）
  if (uBorderWidth > 0.0 && uBorderAlpha > 0.0) {
    glass = mix(glass, uBorder, smoothstep(-uBorderWidth - aa, -uBorderWidth + aa, dist) * uBorderAlpha);
  }

  // iOS 26 / Glisse 贴边弧面高光：紧贴 dist=0 最外缘最亮、1.22px 内顺滑消散，左上与右下呈对角玻璃反光，零双层台阶
  if (uBezelShine > 0.0) {
    float toLight = abs(dir.x + dir.y);
    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));
    if (along < 1.0) {
      glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));
    }
  }

  // 倒影/GLOW/LIGHT/描边/bezel 之后、乘 mask 之前，对距轮廓 >= 4 CSS px 的正文区逐通道保底/封顶
  vec3 safeGlass = uTone.z < 0.5
    ? max(glass, vec3(200.0 / 255.0))
    : min(glass, vec3(66.0 / 255.0));
  float bodySafe = smoothstep(2.0, 4.0, -dist / max(uCssPx, 1e-4));
  glass = mix(glass, safeGlass, bodySafe);

  outColor = vec4(clamp(glass, 0.0, 1.0), 1.0) * mask;
}
`;

const isVisibleColor = (c: string) =>
  !!c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c);

function surfaceColorOf(host: HTMLElement, doc: Document): string {
  for (let a = host.parentElement; a; a = a.parentElement) {
    const c = getComputedStyle(a).backgroundColor;
    if (isVisibleColor(c)) return c;
  }
  const hostToken = getComputedStyle(host).getPropertyValue("--bg-surface").trim();
  if (hostToken) return hostToken;
  const token = getComputedStyle(doc.documentElement).getPropertyValue("--bg-surface").trim();
  return token || "Canvas";
}

function isDarkTheme(el: Element, _doc: Document): boolean {
  const scoped = el.closest('[data-theme="dark"], [data-theme="light"]') as HTMLElement | null;
  if (scoped?.dataset.theme === "dark") return true;
  if (scoped?.dataset.theme === "light") return false;
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

function resolveEffectiveOpacity(
  host: HTMLElement,
  doc: Document,
  hostStyle: CSSStyleDeclaration,
  globalOpacity: number,
): number {
  const inlineRaw = host.style.getPropertyValue("--frost-opacity").trim();
  if (inlineRaw !== "") {
    const parsed = Number(inlineRaw);
    if (Number.isFinite(parsed)) return clampFrostOpacity(parsed);
  }
  const scoped = host.closest("[data-frost-preset]") as HTMLElement | null;
  if (scoped && scoped !== doc.documentElement) {
    const preset = parseFrostPreset(scoped.dataset.frostPreset);
    if (preset) return FROST_PRESET_OPACITY[preset];
  }
  const cssRaw = hostStyle.getPropertyValue("--frost-opacity").trim();
  if (cssRaw !== "") {
    const parsed = Number(cssRaw);
    if (Number.isFinite(parsed)) return clampFrostOpacity(parsed);
  }
  return globalOpacity;
}

interface Picture {
  tex: WebGLTexture | null;
  w: number;
  h: number;
}

interface InternalView {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  variant: FrostVariant;
  live: boolean;
  choices: boolean;
  dirty: boolean;
  repaint: boolean;
  visible: boolean;
  ready: boolean;
  hasIframe: boolean;
  lightGlow: Spring;
  lightX: number;
  lightY: number;
  lightPressed: boolean;
  flashGlow: Spring;
  flashSpread: Spring;
  flashX: number;
  flashY: number;
  flashHold: number;
  flashLevel: number;
  flashHeight: number;
  backPic: Picture;
  aroundPic: Picture;
  aroundAt: number;
  aroundW: number;
  aroundH: number;
  aroundReach: number;
  pageCanvas: HTMLCanvasElement;
  pageCtx: CanvasRenderingContext2D | null;
  pageKey: string;
  pageAt: number;
  pageLx: number;
  pageLy: number;
  pageSx: number;
  pageSy: number;
  pagePinned: Element[];
  pageRigid: boolean;
  pageScrolled: boolean;
  pageStale: boolean;
  sent: number[];
  boxKey: string;
  lastOptics: ResolvedFrostOptics | null;
  onBackStale: () => void;
  onAroundStale: () => void;
}

interface FrostEngine {
  add: (view: InternalView) => void;
  remove: (view: InternalView) => void;
  wake: () => void;
  invalidateAll: () => void;
  dispose: () => void;
}

const engines = new WeakMap<Document, FrostEngine>();

function createFrostEngine(doc: Document): FrostEngine | null {
  const win = doc.defaultView;
  if (!win) return null;
  const glCanvas = doc.createElement("canvas");
  const gl = glCanvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
  });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);

  const setFilters = (mipmapped: boolean) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
  };

  const makeBlankTex = (mipmapped: boolean) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    setFilters(mipmapped);
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  };

  const blankBack = makeBlankTex(true);
  const blankFlat = makeBlankTex(false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.uniform1i(gl.getUniformLocation(program, "uBack"), 0);
  gl.uniform1i(gl.getUniformLocation(program, "uAround"), 1);
  gl.uniform1i(gl.getUniformLocation(program, "uFrostPic"), 2);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, blankFlat);
  gl.activeTexture(gl.TEXTURE0);

  const frostPassLoc = gl.getUniformLocation(program, "uFrostPass");
  let frostPassHeld = 0;
  const frostPic = {
    tex: null as WebGLTexture | null,
    fbo: null as WebGLFramebuffer | null,
    w: 0,
    h: 0,
    broken: false,
  };

  const ensureFrostFbo = (w: number, h: number) => {
    if (frostPic.broken) return false;
    if (frostPic.tex && frostPic.w >= w && frostPic.h >= h) return true;
    const tw = Math.max(frostPic.w, w);
    const th = Math.max(frostPic.h, h);
    if (frostPic.tex) gl.deleteTexture(frostPic.tex);
    frostPic.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, frostPic.tex);
    setFilters(false);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, th);
    frostPic.fbo ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frostPic.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, frostPic.tex, 0);
    frostPic.broken = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    frostPic.w = tw;
    frostPic.h = th;
    return !frostPic.broken;
  };

  const upload = (to: Picture, from: HTMLCanvasElement, mipmapped: boolean) => {
    const w = from.width;
    const h = from.height;
    if (!to.tex || to.w !== w || to.h !== h) {
      if (to.tex) gl.deleteTexture(to.tex);
      to.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, to.tex);
      setFilters(mipmapped);
      gl.texStorage2D(
        gl.TEXTURE_2D,
        mipmapped ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1,
        gl.RGBA8,
        w,
        h,
      );
      to.w = w;
      to.h = h;
    } else {
      gl.bindTexture(gl.TEXTURE_2D, to.tex);
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, from);
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D);
  };

  const locations = new Map<string, WebGLUniformLocation | null>();
  const loc = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name) ?? null;
  };
  const sent: number[] = [];
  const names: string[] = [];
  const sizes: number[] = [];
  const held = new Map<string, [number, number, number, number]>();

  const setU = (name: string, a: number, b?: number, c?: number, d?: number) => {
    names.push(name);
    sizes.push(b === undefined ? 1 : c === undefined ? 2 : d === undefined ? 3 : 4);
    sent.push(a, b ?? 0, c ?? 0, d ?? 0);
  };

  const sendUniforms = () => {
    for (let i = 0; i < names.length; i += 1) {
      const at = i * 4;
      const a = sent[at]!;
      const b = sent[at + 1]!;
      const c = sent[at + 2]!;
      const d = sent[at + 3]!;
      const name = names[i]!;
      let h = held.get(name);
      if (h && h[0] === a && h[1] === b && h[2] === c && h[3] === d) continue;
      if (!h) held.set(name, (h = [a, b, c, d]));
      else [h[0], h[1], h[2], h[3]] = [a, b, c, d];
      const to = loc(name);
      if (sizes[i] === 1) gl.uniform1f(to, a);
      else if (sizes[i] === 2) gl.uniform2f(to, a, b);
      else if (sizes[i] === 3) gl.uniform3f(to, a, b, c);
      else gl.uniform4f(to, a, b, c, d);
    }
  };

  // 颜色解析缓存
  const probeCanvas = doc.createElement("canvas");
  probeCanvas.width = probeCanvas.height = 1;
  const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
  const colorCache = new Map<string, Rgba>();
  const resolveColor = (css: string): Rgba => {
    if (!probeCtx) return [1, 1, 1, 1];
    const cached = colorCache.get(css);
    if (cached) return cached;
    probeCtx.clearRect(0, 0, 1, 1);
    probeCtx.fillStyle = css;
    probeCtx.fillRect(0, 0, 1, 1);
    const [r = 255, g = 255, b = 255, a = 255] = probeCtx.getImageData(0, 0, 1, 1).data;
    const out: Rgba = [r / 255, g / 255, b / 255, a / 255];
    if (colorCache.size > 200) colorCache.clear();
    colorCache.set(css, out);
    return out;
  };

  const workBackCanvas = doc.createElement("canvas");
  const workBackCtx = workBackCanvas.getContext("2d");
  const workAroundCanvas = doc.createElement("canvas");
  const workAroundCtx = workAroundCanvas.getContext("2d");
  if (!workBackCtx || !workAroundCtx) return null;

  const views = new Set<InternalView>();
  const ac = new AbortController();
  let disposed = false;
  let raf = 0;
  let lastNow = 0;

  const drawView = (v: InternalView, refresh: boolean, repaint: boolean) => {
    const cfg = getFrostConfig();
    if (cfg.resolvedTier !== "liquid") return;

    const host = v.host;
    const rect = host.getBoundingClientRect();
    const w = host.offsetWidth || rect.width;
    const h = host.offsetHeight || rect.height;
    if (w < 4 || h < 4) return;
    if (w < 20 || h < 20 || host.closest('[data-fx="low"], .mw-lowfx')) {
      host.dataset.mwFrostSolid = "";
      if (v.ready) {
        v.ready = false;
        delete host.dataset.mwFrostReady;
        v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
      }
      return;
    }
    delete host.dataset.mwFrostSolid;

    const dpr = Math.min(win.devicePixelRatio || 1, 2);
    const devW = Math.max(2, Math.round(w * dpr));
    const devH = Math.max(2, Math.round(h * dpr));
    const boxKey = `${w.toFixed(1)}|${h.toFixed(1)}`;
    if (boxKey !== v.boxKey) {
      v.boxKey = boxKey;
      v.canvas.style.left = `${-host.clientLeft}px`;
      v.canvas.style.top = `${-host.clientTop}px`;
      v.canvas.style.width = `${w}px`;
      v.canvas.style.height = `${h}px`;
    }
    if (v.canvas.width !== devW || v.canvas.height !== devH) {
      v.canvas.width = devW;
      v.canvas.height = devH;
      v.sent.length = 0;
    }

    const st = getComputedStyle(host);
    const dark = isDarkTheme(host, doc);
    const effectiveOpacity = resolveEffectiveOpacity(host, doc, st, cfg.opacity);
    const optics = resolveFrostOptics(effectiveOpacity, dark, v.variant);
    v.lastOptics = optics;

    const hostSurfaceCss = surfaceColorOf(host, doc);
    const surfRgba = resolveColor(hostSurfaceCss);
    const surface: Rgb = [surfRgba[0], surfRgba[1], surfRgba[2]];

    const softDev = optics.blurPx * dpr;
    const skip =
      softDev > 0 ? clamp(Math.floor(Math.log2(softDev * 0.72) - 0.5), 0, BACK_SKIP_MOST) : 0;

    // 背景快照四周外扩 BACK_PAD（CSS px），避免边缘 24-tap 模糊核与弧面折光撞上 CLAMP_TO_EDGE 产生边缘台阶
    const capW = w + BACK_PAD * 2;
    const capH = h + BACK_PAD * 2;
    const capDevW = Math.max(2, Math.round(capW * dpr));
    const capDevH = Math.max(2, Math.round(capH * dpr));
    const bw = skip ? Math.max(2, Math.ceil(capDevW / 2 ** skip)) : capDevW;
    const bh = skip ? Math.max(2, Math.ceil(capDevH / 2 ** skip)) : capDevH;
    const now = performance.now();
    const region = {
      left: rect.left - BACK_PAD,
      top: rect.top - BACK_PAD,
      right: rect.left + w + BACK_PAD,
      bottom: rect.top + h + BACK_PAD,
    };
    const dx = rect.left - v.pageLx + win.scrollX - v.pageSx;
    const dy = rect.top - v.pageLy + win.scrollY - v.pageSy;
    const sameSize = v.pageCanvas.width === bw && v.pageCanvas.height === bh;
    const touchingPinned = v.pagePinned.some((el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && b.right > region.left && b.left < region.right && b.bottom > region.top && b.top < region.bottom;
    });
    const rides =
      !v.live &&
      v.pageRigid &&
      sameSize &&
      Math.abs(dx) < 0.05 &&
      Math.abs(dy) < 0.05 &&
      !touchingPinned;
    const key = `${bw}:${bh}:${Math.round(rect.left * 2)}:${Math.round(rect.top * 2)}:${Math.round(win.scrollX)}:${Math.round(win.scrollY)}`;
    const aged = now - v.pageAt > (v.live ? 16 : REPAINT_EVERY);
    const carried = rides && v.pageScrolled;
    v.pageScrolled = false;

    const motionActive = host.getAttribute("data-mw-motion") === "entering";
    const needBackPaint =
      (!motionActive || !v.backPic.tex) &&
      (v.pageStale ||
        !sameSize ||
        (key !== v.pageKey && !rides) ||
        (repaint && aged && !carried));

    let uploadedBack = false;
    if (needBackPaint) {
      if (!v.pageCtx) v.pageCtx = v.pageCanvas.getContext("2d");
      if (v.pageCtx) {
        if (v.pageCanvas.width !== bw || v.pageCanvas.height !== bh) {
          v.pageCanvas.width = bw;
          v.pageCanvas.height = bh;
        }
        v.pageCtx.setTransform(1, 0, 0, 1, 0, 0);
        v.pageCtx.fillStyle = hostSurfaceCss;
        v.pageCtx.fillRect(0, 0, bw, bh);
        v.pageCtx.setTransform(bw / capW, 0, 0, bh / capH, 0, 0);
        const found: DomSnapshotFound = { pinned: [], touched: false, loose: false, hasIframe: false };
        drawDom(v.pageCtx, doc.body, {
          origin: { left: rect.left - BACK_PAD, top: rect.top - BACK_PAD },
          region,
          skip: (el) => el === host || el.hasAttribute("data-mw-frost-skip"),
          onStale: v.onBackStale,
          found,
        });
        if (found.hasIframe) {
          // 隔离 iframe 上方无法采样内部像素，立即退回轻量 CSS 霜
          v.hasIframe = true;
          if (v.ready) {
            v.ready = false;
            delete host.dataset.mwFrostReady;
            v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
          }
          return;
        }
        v.hasIframe = false;
        v.pageStale = false;
        v.pageKey = key;
        v.pageAt = now;
        v.pageLx = rect.left;
        v.pageLy = rect.top;
        v.pageSx = win.scrollX;
        v.pageSy = win.scrollY;
        v.pagePinned = found.pinned;
        v.pageRigid = !found.loose && !found.touched;
        uploadedBack = true;
      }
    }

    // 环境边缘倒影快照（首帧先出画，次帧或低频再补环境倒影，避免点击瞬间二次全树扫描卡顿）
    const mirrorAmt = optics.mirror * clamp((1 - optics.tintCover) / 0.55);
    const reach = clamp(h * MIRROR.reach, MIRROR.reachMin, MIRROR.reachMax);
    const aw = Math.max(2, Math.ceil((w + 2 * reach) * AROUND_SCALE));
    const ah = Math.max(2, Math.ceil((h + 2 * reach) * AROUND_SCALE));
    let uploadedAround = false;
    if (
      mirrorAmt > 0.02 &&
      v.ready &&
      !motionActive &&
      (!v.aroundPic.tex ||
        v.aroundW !== aw ||
        v.aroundH !== ah ||
        (refresh && now - v.aroundAt > AROUND_EVERY))
    ) {
      if (workAroundCanvas.width !== aw || workAroundCanvas.height !== ah) {
        workAroundCanvas.width = aw;
        workAroundCanvas.height = ah;
      }
      workAroundCtx.setTransform(1, 0, 0, 1, 0, 0);
      // 预填页面底色而非透明黑，杜绝透明区域在倒影采样时渗出黑边
      workAroundCtx.fillStyle = hostSurfaceCss;
      workAroundCtx.fillRect(0, 0, aw, ah);
      workAroundCtx.setTransform(AROUND_SCALE, 0, 0, AROUND_SCALE, reach * AROUND_SCALE, reach * AROUND_SCALE);
      drawAround(
        workAroundCtx,
        doc.body,
        { left: rect.left, top: rect.top, width: w, height: h },
        reach,
        {
          skip: (el) => el === host || el.hasAttribute("data-mw-frost-skip"),
          onStale: v.onAroundStale,
        },
      );
      v.aroundW = aw;
      v.aroundH = ah;
      v.aroundReach = reach;
      v.aroundAt = now;
      uploadedAround = true;
    }

    const pxOf = (val: string) =>
      val.endsWith("%") ? (Math.min(w, h) * parseFloat(val)) / 100 : parseFloat(val) || 0;
    const unit = Math.max(Math.min(h, 160), 32) / DESIGN_HEIGHT;
    const clampR = (val: number) => Math.max(0, Math.min(val, w / 2 - 0.5, h / 2 - 0.5) / unit);
    const cTL = clampR(pxOf(st.borderTopLeftRadius));
    const cTR = clampR(pxOf(st.borderTopRightRadius));
    const cBR = clampR(pxOf(st.borderBottomRightRadius));
    const cBL = clampR(pxOf(st.borderBottomLeftRadius));
    // Glisse 弧面 Bezel 几何：斜切宽占短边半宽的 bendDepth（封顶 28px），折光拉距与斜切宽线性联动，C1 平滑收束到平面
    const bezelPx = Math.min(optics.bendDepth * Math.min(w, h) * 0.5, 28);
    const bezelU = Math.max(bezelPx / unit, 1);
    const pullU = (bezelPx * 0.55 * optics.refraction) / unit;
    const zoom = 1 + 0.015 * clamp(1 - effectiveOpacity);
    const splitAmt = 0.2 * optics.dispersion;
    const fieldR = (c: number) =>
      Math.min(Math.max(c, bezelU), Math.max(0, (Math.min(w, h) / 2 - 0.5) / unit));

    const sideMax = Math.max(w, h);
    const lightSpan = clamp(MOTION_LIGHT.sizeRatio * sideMax, MOTION_LIGHT.sizeMin, MOTION_LIGHT.sizeMax);
    const lightAlpha =
      clamp(v.lightGlow.x) * (dark ? MOTION_LIGHT.strengthDark : MOTION_LIGHT.strengthLight);
    const flashReach =
      v.flashHeight * (MOTION_GLOW.selectReach + MOTION_GLOW.selectSpread * clamp(v.flashSpread.x));
    const flashAmount = v.flashGlow.x > 0.004 ? Math.max(0, v.flashGlow.x) * MOTION_GLOW.amount : 0;

    // 贴边全宽顶栏（仅留底边，无上/左/右边框）不画四边弧面高光与白框，底边发丝线交由 CSS --border-subtle
    const edgePinned =
      host.classList.contains("mw-site-header") ||
      (pxOf(st.borderTopWidth) === 0 &&
        pxOf(st.borderLeftWidth) === 0 &&
        pxOf(st.borderRightWidth) === 0 &&
        pxOf(st.borderBottomWidth) > 0);
    const flatBar = host.hasAttribute("data-mw-frost-flat");
    const bezelShine = edgePinned
      ? 0
      : (dark ? (flatBar ? 0.08 : 0.16) : 0.72) * optics.rimLight;
    const borderAlpha = edgePinned ? 0 : optics.borderAlpha;

    sent.length = names.length = sizes.length = 0;
    setU("uSize", devW, devH);
    setU("uUnit", unit * dpr);
    setU("uDevicePx", 1 / (unit * dpr));
    setU("uCssPx", 1 / unit);
    setU("uCenter", w / 2 / unit, h / 2 / unit);
    setU("uHalf", Math.max(w / 2 / unit, 0.5), Math.max(h / 2 / unit, 0.5));
    setU("uCorners", cTL, cTR, cBR, cBL);
    setU("uFieldCorners", fieldR(cTL), fieldR(cTR), fieldR(cBR), fieldR(cBL));
    setU("uBezel", bezelU, pullU, zoom, splitAmt);
    setU("uBezelShine", bezelShine);
    setU("uFrost", optics.tintCover);
    setU("uFrostBlur", optics.blurPx / unit);
    setU("uSaturation", optics.saturation);
    setU("uBackSkip", skip);
    setU("uBackBox", -BACK_PAD / unit, -BACK_PAD / unit, capW / unit, capH / unit);
    setU("uSurface", surface[0], surface[1], surface[2]);
    setU("uColor", optics.tintRgb[0], optics.tintRgb[1], optics.tintRgb[2]);
    setU("uBorder", optics.borderRgb[0], optics.borderRgb[1], optics.borderRgb[2]);
    setU("uTone", optics.uTone[0], optics.uTone[1], optics.uTone[2]);
    setU("uBorderWidth", optics.borderWidth / unit);
    setU("uBorderAlpha", borderAlpha);

    const deep = (MIRROR.depth * Math.max(1, Math.min(w / 2, h / 2, reach))) / unit;
    const shares = MIRROR.near + MIRROR.mid + MIRROR.far;
    setU("uAroundBox", -reach / unit, -reach / unit, (w + 2 * reach) / unit, (h + 2 * reach) / unit);
    setU("uAroundScale", AROUND_SCALE * unit);
    setU("uReach", mirrorAmt > 0.02 && v.aroundPic.tex ? reach / unit : 0);
    setU("uMirror", MIRROR.line * mirrorAmt, MIRROR.band * mirrorAmt, deep, MIRROR.dim);
    setU("uSoft", (MIRROR.soft * reach) / unit);
    setU("uSeen", MIRROR.near / shares, MIRROR.mid / shares, MIRROR.far / shares, MIRROR.gain);
    setU("uFall", MIRROR.fall);
    setU("uUnder", MIRROR.under, MIRROR.underFull);
    setU("uGlow", v.flashX / unit, v.flashY / unit, Math.max(flashReach / unit, 1), flashAmount);
    setU("uLight", v.lightX / unit, v.lightY / unit, lightSpan / unit, lightAlpha);

    if (
      !uploadedBack &&
      !uploadedAround &&
      v.sent.length === sent.length &&
      sent.every((val, i) => val === v.sent[i])
    ) {
      return;
    }
    v.sent = sent.slice();

    if (glCanvas.width < devW || glCanvas.height < devH) {
      glCanvas.width = Math.max(glCanvas.width, devW);
      glCanvas.height = Math.max(glCanvas.height, devH);
    }

    gl.viewport(0, 0, devW, devH);
    try {
      gl.activeTexture(gl.TEXTURE0);
      if (uploadedBack) upload(v.backPic, v.pageCanvas, true);
      else gl.bindTexture(gl.TEXTURE_2D, v.backPic.tex ?? blankBack);

      gl.activeTexture(gl.TEXTURE1);
      if (uploadedAround) upload(v.aroundPic, workAroundCanvas, true);
      else gl.bindTexture(gl.TEXTURE_2D, v.aroundPic.tex ?? blankBack);
    } catch {
      // 跨域污染画布导致 texSubImage2D 失败：单面安全退回 CSS 霜，不阻断其它浮层与动画主循环
      v.pageCanvas = doc.createElement("canvas");
      v.pageCtx = null;
      v.pageStale = true;
      v.ready = false;
      delete host.dataset.mwFrostReady;
      v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
      return;
    }

    sendUniforms();

    // FROST_PASS：大面板柔和磨砂先跑低分 FBO（Tile GPU 友好 invalidateFramebuffer）
    const sigma = optics.blurPx * Math.min(1, optics.frostEdge) * dpr;
    const texel =
      sigma >= FROST_PASS.sigma && devW * devH >= FROST_PASS.area
        ? Math.min(FROST_PASS.most, Math.floor(sigma / FROST_PASS.texel))
        : 0;
    const fw = texel >= 2 ? Math.ceil(devW / texel) + 1 : 0;
    const fh = texel >= 2 ? Math.ceil(devH / texel) + 1 : 0;

    if (texel >= 2 && ensureFrostFbo(fw, fh)) {
      const sx = 1 / (texel * frostPic.w);
      const sy = 1 / (texel * frostPic.h);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, blankFlat);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frostPic.fbo);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
      gl.viewport(0, 0, fw, fh);
      gl.uniform4f(frostPassLoc, 1, texel, sx, sy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, devW, devH);
      gl.bindTexture(gl.TEXTURE_2D, frostPic.tex);
      gl.uniform4f(frostPassLoc, 2, texel, sx, sy);
      frostPassHeld = 2;
    } else if (frostPassHeld) {
      gl.uniform4f(frostPassLoc, 0, 1, 0, 0);
      frostPassHeld = 0;
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    v.ctx.clearRect(0, 0, devW, devH);
    v.ctx.drawImage(glCanvas, 0, glCanvas.height - devH, devW, devH, 0, 0, devW, devH);

    // 仅在仍处于 liquid 档且未降级时挂 ready，保证首帧零闪烁
    if (!v.ready && getFrostConfig().resolvedTier === "liquid") {
      v.ready = true;
      host.dataset.mwFrostReady = "";
      // 首帧落地后若需要环境倒影，留待空闲次帧再补充，不阻塞首帧展开
      if (mirrorAmt > 0.02 && !v.aroundPic.tex) {
        v.dirty = true;
        wake();
      }
    }
    if (host.dataset.mwFrostTone !== optics.tone) {
      host.dataset.mwFrostTone = optics.tone;
    }
  };

  const renderFrame = (dt: number) => {
    if (disposed) return;
    const still = prefersReducedMotion();
    let running = false;

    for (const v of views) {
      let glowing = false;
      if (!still) {
        const lTarget = v.lightPressed ? 1 : 0;
        const lSpring = v.lightPressed
          ? { omega: (2 * Math.PI) / MOTION_LIGHT.risePeriod, zeta: 1 - MOTION_LIGHT.riseBounce }
          : { omega: (2 * Math.PI) / MOTION_LIGHT.fadePeriod, zeta: 1 };
        if (stepSpring(v.lightGlow, lTarget, lSpring, dt)) glowing = true;

        const holding = v.flashHold > 0;
        v.flashHold = Math.max(0, v.flashHold - dt);
        const fActive = holding;
        const fa = stepSpring(
          v.flashGlow,
          fActive ? v.flashLevel : 0,
          { omega: fActive ? MOTION_GLOW.riseSpeed : MOTION_GLOW.fadeSpeed, zeta: 1 },
          dt,
        );
        const fb = stepSpring(
          v.flashSpread,
          fActive || v.flashGlow.x > 0.004 ? 1 : 0,
          { omega: MOTION_GLOW.spreadSpeed, zeta: 1 },
          dt,
        );
        if (holding || fa || (fb && v.flashGlow.x > 0.004)) glowing = true;
      } else {
        v.lightGlow.x = v.lightGlow.v = 0;
        v.flashGlow.x = v.flashGlow.v = v.flashSpread.x = v.flashSpread.v = v.flashHold = 0;
      }

      if (glowing || (v.live && v.visible)) running = true;
      if (!v.visible) continue;
      if (glowing || v.dirty || v.repaint || v.live) {
        const refresh = v.dirty;
        const repaint = v.repaint || refresh || v.live;
        v.dirty = false;
        v.repaint = false;
        drawView(v, refresh, repaint);
      }
    }

    if (running) wake();
    else lastNow = 0;
  };

  const tick = (now: number) => {
    raf = 0;
    if (disposed) return;
    const dt = lastNow ? Math.min((now - lastNow) / 1000, 1 / 30) : 1 / 60;
    lastNow = now;
    renderFrame(dt);
  };

  const wake = () => {
    if (!raf && !disposed && views.size > 0) {
      raf = win.requestAnimationFrame(tick);
    }
  };

  const invalidateAll = () => {
    for (const v of views) {
      v.dirty = true;
      v.pageStale = true;
    }
    wake();
  };

  // 与独立动效调度器同帧同步：布局弹簧更新后同一帧重绘玻璃，并取消重复挂起的独立 rAF
  const unhookMotion = registerAfterMotionHook((dt) => {
    if (disposed || views.size === 0) return;
    if (raf) {
      win.cancelAnimationFrame(raf);
      raf = 0;
    }
    lastNow = performance.now();
    renderFrame(dt);
  }, doc);

  win.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const choice = e.target.closest<HTMLElement>(CHOICES);
      for (const v of views) {
        if (!v.visible || !v.host.contains(e.target)) continue;
        // 贴边导航顶栏不触发全宽按压泛光重绘，避免点击顶栏按钮时阻塞浮层弹出
        if (v.host.hasAttribute("data-mw-frost-flat") || v.host.classList.contains("mw-site-header")) {
          continue;
        }
        const r = v.host.getBoundingClientRect();
        v.lightX = e.clientX - (r.left + r.width / 2);
        v.lightY = e.clientY - (r.top + r.height / 2);
        v.lightPressed = true;
        if (v.choices && choice && v.host.contains(choice)) {
          if (v.flashGlow.x < 0.08) v.flashSpread.x = v.flashSpread.v = 0;
          v.flashX = v.lightX;
          v.flashY = v.lightY;
          v.flashHeight = Math.max(choice.offsetHeight, 24);
          v.flashLevel = Math.min(Math.max(v.flashGlow.x, 0) + MOTION_GLOW.select, MOTION_GLOW.stack);
          v.flashHold = MOTION_GLOW.hold;
        }
        wake();
      }
    },
    { capture: true, passive: true, signal: ac.signal },
  );

  const onPointerUp = () => {
    let changed = false;
    for (const v of views) {
      if (v.lightPressed) {
        v.lightPressed = false;
        changed = true;
      }
    }
    if (changed) wake();
  };
  win.addEventListener("pointerup", onPointerUp, { capture: true, passive: true, signal: ac.signal });
  win.addEventListener("pointercancel", onPointerUp, { capture: true, passive: true, signal: ac.signal });
  win.addEventListener("resize", invalidateAll, { passive: true, signal: ac.signal });

  const invalidateOptics = () => {
    for (const v of views) {
      v.dirty = true;
    }
    wake();
  };

  if (typeof win.matchMedia === "function") {
    const onMediaChange = () => invalidateAll();
    win.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", onMediaChange, {
      signal: ac.signal,
    });
    win.matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change", onMediaChange, {
      signal: ac.signal,
    });
  }

  const isInternalNode = (node: Node): boolean => {
    if (node instanceof Element) {
      if (node.classList.contains("mw-frost-canvas") || node.classList.contains("mw-lens-canvas")) {
        return true;
      }
    }
    for (const v of views) {
      if (v.canvas === node || v.canvas.contains(node)) return true;
    }
    return false;
  };

  const isStrictlyInsideViewHost = (node: Node): boolean => {
    for (const v of views) {
      if (v.host !== node && v.host.contains(node)) return true;
    }
    return false;
  };

  const isHostOrAncestor = (node: Node): boolean => {
    if (!(node instanceof Element)) return false;
    for (const v of views) {
      if (node === v.host || node.contains(v.host)) return true;
    }
    return false;
  };

  const mo = new MutationObserver((records) => {
    if (disposed || views.size === 0) return;
    let backdropChanged = false;
    let opticsChanged = false;
    for (const r of records) {
      if (isInternalNode(r.target)) continue;
      if (r.type === "attributes") {
        const attr = r.attributeName;
        if (
          attr === "data-theme" ||
          attr === "data-frost-preset" ||
          attr === "data-frost-tier" ||
          attr === "data-fx"
        ) {
          if (r.target === doc.documentElement || isHostOrAncestor(r.target)) {
            if (attr === "data-theme") backdropChanged = true;
            else opticsChanged = true;
            continue;
          }
        }
        if (r.target === doc.documentElement) {
          if (attr === "class") backdropChanged = true;
          else if (attr === "style") opticsChanged = true;
          continue;
        }
        if (isStrictlyInsideViewHost(r.target)) continue;
        let isOwnHost = false;
        for (const v of views) {
          if (v.host === r.target) {
            isOwnHost = true;
            break;
          }
        }
        if (isOwnHost) {
          opticsChanged = true;
        } else {
          backdropChanged = true;
        }
      } else if (r.type === "childList") {
        if (isStrictlyInsideViewHost(r.target)) continue;
        const onlyInternal = [...r.addedNodes, ...r.removedNodes].every((n) => isInternalNode(n));
        if (!onlyInternal) backdropChanged = true;
      } else if (r.type === "characterData") {
        if (isStrictlyInsideViewHost(r.target)) continue;
        backdropChanged = true;
      }
    }
    if (backdropChanged) invalidateAll();
    else if (opticsChanged) invalidateOptics();
  });
  mo.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: [
      "class",
      "style",
      "data-theme",
      "data-frost-preset",
      "data-frost-tier",
      "data-fx",
      "hidden",
      "disabled",
      "data-state",
      "src",
    ],
    subtree: true,
    childList: true,
    characterData: true,
  });

  const unsubTier = subscribeFrostConfig((snap) => {
    if (snap.resolvedTier !== "liquid") {
      dispose();
    } else {
      invalidateOptics();
    }
  });

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (raf) win.cancelAnimationFrame(raf);
    raf = 0;
    ac.abort();
    mo.disconnect();
    unsubTier();
    unhookMotion();
    for (const v of views) {
      v.ready = false;
      delete v.host.dataset.mwFrostReady;
      delete v.host.dataset.mwFrostTone;
      delete v.host.dataset.mwFrostSolid;
      v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
      if (v.backPic.tex) gl.deleteTexture(v.backPic.tex);
      if (v.aroundPic.tex) gl.deleteTexture(v.aroundPic.tex);
      v.backPic.tex = null;
      v.aroundPic.tex = null;
    }
    views.clear();
    if (frostPic.tex) gl.deleteTexture(frostPic.tex);
    if (frostPic.fbo) gl.deleteFramebuffer(frostPic.fbo);
    gl.deleteTexture(blankBack);
    gl.deleteTexture(blankFlat);
    gl.deleteBuffer(vbo);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    try {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // 忽略测试环境上下文释放异常
    }
    engines.delete(doc);
  };

  glCanvas.addEventListener(
    "webglcontextlost",
    (e) => {
      e.preventDefault();
      dispose();
      notifyFrostWebGLLost();
    },
    { signal: ac.signal },
  );

  const engine: FrostEngine = {
    add: (v) => {
      views.add(v);
      wake();
    },
    remove: (v) => {
      views.delete(v);
      v.ready = false;
      delete v.host.dataset.mwFrostReady;
      delete v.host.dataset.mwFrostTone;
      if (v.backPic.tex) {
        gl.deleteTexture(v.backPic.tex);
        v.backPic.tex = null;
      }
      if (v.aroundPic.tex) {
        gl.deleteTexture(v.aroundPic.tex);
        v.aroundPic.tex = null;
      }
      if (views.size === 0 && raf) {
        // 保持已编译的 WebGL2 上下文与着色器热驻留，仅停掉 rAF（零空闲开销），避免每次弹浮层重新编译卡顿
        win.cancelAnimationFrame(raf);
        raf = 0;
        lastNow = 0;
      }
    },
    wake,
    invalidateAll,
    dispose,
  };

  engines.set(doc, engine);
  return engine;
}

function getOrCreateEngine(doc: Document): FrostEngine | null {
  return engines.get(doc) ?? createFrostEngine(doc);
}

/**
 * 空闲期预热 WebGL2 上下文与着色器编译（不启动 rAF、零空闲消耗），
 * 消除首次点击 Popover / Dialog / Select 时的冷启动着色器编译卡顿。
 */
export function prewarmFrostEngine(doc?: Document): void {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : null);
  if (!targetDoc) return;
  if (getFrostConfig().resolvedTier !== "liquid") return;
  getOrCreateEngine(targetDoc);
}

export interface FrostSurfaceOptions {
  /** 霜厚度：regular（普通浮层）| thick（覆盖层 Dialog / Confirm） */
  variant?: FrostVariant;
  /** 禁用液态霜（例如 Dialog 最大化切实底时传入 true） */
  disabled?: boolean;
  /** 背景实时重绘（仅动态画布/视频上方的极少数场景开启） */
  live?: boolean;
  /** 点击列表项是否带轻选择回响光（默认 true） */
  choices?: boolean;
}

export interface FrostSurfaceHandle {
  update: (next: Partial<FrostSurfaceOptions>) => void;
  refresh: () => void;
  destroy: () => void;
}

/**
 * 逐面显式注册液态玻璃霜：
 * - `resolvedTier === "liquid"` 且 `!disabled` 时挂接 WebGL2 画布并首帧置 `data-mw-frost-ready`；
 * - 切至 `lightweight` / `solid`、设置 `disabled`、遇到隔离 iframe 或上下文丢失时，
 *   立即清理画布与标记，无闪烁退回轻量级 CSS 霜或实底。
 */
export function bindFrostSurface(
  host: HTMLElement,
  initial: FrostSurfaceOptions = {},
): FrostSurfaceHandle {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  let opts: Required<FrostSurfaceOptions> = {
    variant: initial.variant ?? "regular",
    disabled: initial.disabled ?? false,
    live: initial.live ?? false,
    choices: initial.choices ?? true,
  };

  let view: InternalView | null = null;
  let io: IntersectionObserver | null = null;
  let ro: ResizeObserver | null = null;
  let scrollAc: AbortController | null = null;
  let destroyed = false;

  const detach = () => {
    scrollAc?.abort();
    scrollAc = null;
    io?.disconnect();
    io = null;
    ro?.disconnect();
    ro = null;
    if (view) {
      engines.get(doc)?.remove(view);
      view.canvas.remove();
      view = null;
    }
    delete host.dataset.mwFrostHost;
    delete host.dataset.mwFrostReady;
    delete host.dataset.mwFrostTone;
    delete host.dataset.mwFrostSolid;
  };

  const attach = () => {
    if (destroyed || view || opts.disabled || !win) return;
    if (getFrostConfig().resolvedTier !== "liquid") return;
    const engine = getOrCreateEngine(doc);
    if (!engine) return;

    const canvas = doc.createElement("canvas");
    canvas.className = "mw-frost-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    host.dataset.mwFrostHost = "";
    host.insertBefore(canvas, host.firstChild);

    view = {
      host,
      canvas,
      ctx,
      variant: opts.variant,
      live: opts.live,
      choices: opts.choices,
      dirty: true,
      repaint: true,
      visible: true,
      ready: false,
      hasIframe: false,
      lightGlow: { x: 0, v: 0 },
      lightX: 0,
      lightY: 0,
      lightPressed: false,
      flashGlow: { x: 0, v: 0 },
      flashSpread: { x: 0, v: 0 },
      flashX: 0,
      flashY: 0,
      flashHold: 0,
      flashLevel: 0,
      flashHeight: 32,
      backPic: { tex: null, w: 0, h: 0 },
      aroundPic: { tex: null, w: 0, h: 0 },
      aroundAt: 0,
      aroundW: 0,
      aroundH: 0,
      aroundReach: 0,
      pageCanvas: doc.createElement("canvas"),
      pageCtx: null,
      pageKey: "",
      pageAt: 0,
      pageLx: 0,
      pageLy: 0,
      pageSx: 0,
      pageSy: 0,
      pagePinned: [],
      pageRigid: false,
      pageScrolled: false,
      pageStale: true,
      sent: [],
      boxKey: "",
      lastOptics: null,
      onBackStale: () => {
        if (!view || destroyed) return;
        view.pageStale = true;
        view.repaint = true;
        engines.get(doc)?.wake();
      },
      onAroundStale: () => {
        if (!view || destroyed) return;
        view.dirty = true;
        engines.get(doc)?.wake();
      },
    };

    const markDirty = () => {
      if (!view) return;
      view.dirty = true;
      engines.get(doc)?.wake();
    };

    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(([entry]) => {
        if (!view || !entry) return;
        view.visible = entry.isIntersecting;
        if (view.visible) markDirty();
      });
      io.observe(host);
    }

    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(markDirty);
      ro.observe(host);
    }

    scrollAc = new AbortController();
    win.addEventListener(
      "scroll",
      (e) => {
        if (!view) return;
        const box = e.target instanceof Element ? e.target : null;
        if (!box) {
          view.pageScrolled = true;
        } else if (box.contains(host)) {
          view.pageStale = true;
        } else {
          // 嵌套容器独立滚动：仅当它与浮层相交时强制标脏重绘（避免表格独立滚动残留旧行）
          const a = box.getBoundingClientRect();
          const b = host.getBoundingClientRect();
          if (!(a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom)) {
            return;
          }
          view.pageStale = true;
        }
        view.repaint = true;
        engines.get(doc)?.wake();
      },
      { passive: true, capture: true, signal: scrollAc.signal },
    );

    engine.add(view);
  };

  const syncWithConfig = (snap: FrostConfigSnapshot) => {
    if (destroyed) return;
    if (snap.resolvedTier !== "liquid" || opts.disabled) {
      detach();
      return;
    }
    if (!view) {
      attach();
    } else {
      view.variant = opts.variant;
      view.live = opts.live;
      view.choices = opts.choices;
      view.dirty = true;
      engines.get(doc)?.wake();
    }
  };

  const unsub = subscribeFrostConfig(syncWithConfig);
  syncWithConfig(getFrostConfig());

  return {
    update: (next) => {
      opts = { ...opts, ...next };
      syncWithConfig(getFrostConfig());
    },
    refresh: () => {
      if (!view) return;
      if (host.getAttribute("data-mw-motion") !== "entering") {
        view.pageStale = true;
      }
      view.dirty = true;
      view.repaint = true;
      engines.get(doc)?.wake();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      unsub();
      detach();
    },
  };
}
