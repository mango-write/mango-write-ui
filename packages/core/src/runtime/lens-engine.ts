/**
 * MangoWrite UI · 微透镜控件共享 WebGL2 渲染引擎（仅桌面浏览器运行时子路径）
 *
 * 全文档共用单一 WebGL2 上下文并向每个控件的局部 <canvas> 输出：
 * - 不扫全页 DOM（仅绘制极小的局部轨道/选框 + 折光透镜着色器），静止 0 FPS；
 * - 实时读取宿主 CSS 语义 token（纸面底色、芒果橙 --accent、--control-knob、--danger），深浅主题自动同步；
 * - 接入全局霜控制器：非 liquid 档 / WebGL2 不可用 / 上下文丢失时立刻卸画布并无闪烁退回 DOM+CSS 控件。
 */
import type { LensState } from "../headless/lens-core.js";
import { clamp, MOTION_SPRINGS, stepSpring, type Spring } from "../headless/motion-core.js";
import {
  getFrostConfig,
  notifyFrostWebGLLost,
  subscribeFrostConfig,
  type FrostConfigSnapshot,
} from "./frost-controller.js";
import { prefersReducedMotion } from "./motion-runtime.js";

export type LensRgb = [number, number, number];

export interface ResolvedLensTokens {
  dark: boolean;
  invalid: boolean;
  surfaceCss: string;
  surfaceRgb: LensRgb;
  trackCss: string;
  sliderTrackCss: string;
  wellCss: string;
  borderCss: string;
  accentCss: string;
  accentSolidCss: string;
  knobCss: string;
  knobRgb: LensRgb;
  knobEdgeRgb: LensRgb;
  onAccentCss: string;
  parseColor: (css: string) => [number, number, number, number];
}

export interface LensViewSpec {
  /** 画布宽（CSS px） */
  width: number;
  /** 画布高（CSS px） */
  height: number;
  /** CSS px / 设计单位 */
  unit: number;
  /** 画布相对宿主的偏移（CSS px，负值用于给膨胀透镜和柔和投影留呼吸空间） */
  offsetX: number;
  offsetY: number;
  /** 可选覆盖画布堆叠层级（例如分段控件静止态落于文字下方 z-index: 0，移动/按压态升至文字上方 z-index: 3） */
  zIndex?: number;
  /** 物理步进；返回 true 表示仍在运动 */
  step?: (dt: number, reducedMotion: boolean) => boolean;
  /** 绘制底层 bg（轨道/选框/勾线）与可选顶层 fg，并返回透镜几何光学状态 */
  draw: (
    bg: CanvasRenderingContext2D,
    fg: CanvasRenderingContext2D,
    tokens: ResolvedLensTokens,
  ) => LensState;
  /** 画布本帧输出完毕后回调（用于仅在首帧真实落笔后隐藏 DOM 底托，零闪烁） */
  onDrawn?: () => void;
  /** 高光随指针轻度偏转（默认 true） */
  cursorLight?: boolean;
  /** 1 = 清澈透镜下隐藏 fg，透出折射 bg（预留给分段透镜） */
  fgUnderLens?: number;
}

export interface LensViewHandle {
  invalidate: () => void;
  /** 在透镜中心触发一束轻柔的落位微光（源自 liquid-glass brief glow） */
  pulseLight: () => void;
  destroy: () => void;
}

const SHADER_DPR_REF = 2.27;

const QUAD = new Float32Array([
  -1, 1, 0, 1,
  -1, -1, 0, 0,
  1, 1, 1, 1,
  -1, -1, 0, 0,
  1, -1, 1, 0,
  1, 1, 1, 1,
]);

const VERTEX_SRC = `#version 300 es
in vec2 aPos;
in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// 源自 bilalgursen/liquid-glass (MIT) 的微透镜片段着色器（std140 UBO，逐像素平滑折射 + 色散 + 边缘光 + 焦散 + 双层投影）
const FRAGMENT_SRC = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

layout( std140 ) uniform Lens {
  vec2 uSize;
  float uUnit;
  vec2 uCenter;
  vec2 uStretch;
  vec2 uHalf;
  float uRadius;
  float uBevel;
  float uRefract;
  vec2 uShift;
  float uMag;
  float uDisp;
  float uBlurC;
  float uBlurE;
  float uBlurShift;
  vec3 uSurface;
  float uTopRefl;
  vec3 uFrostCenter;
  vec3 uFrostEdge;
  float uFrost;
  float uInner;
  vec2 uLightDir;
  float uLightMix;
  float uDevicePx;
  float uRim;
  float uCaustic;
  vec4 uLight;
  float uLensOn;
  float uFgHide;
  float uShSoft;
  float uShOff;
  float uShOp;
  float uTopBase;
  float uBezelShine;
  float uCssPx;
  vec4 uRimBorder;
  float uRimBorderW;
  float uFgAlpha;
};
uniform sampler2D uBack;
uniform sampler2D uFront;

in vec2 vUv;
out vec4 outColor;

vec2 px;
vec2 p;
vec2 st;
vec2 stBack;
vec4 baseTexel;
vec4 base;
vec2 local;
vec2 q;
float dist;
vec2 qH;
float h;
vec2 qHx;
vec2 qHy;
vec3 normal;
float depth;
float edge;
vec2 qDx;
vec2 qDy;
vec2 sdfDir;
vec2 refr;
vec2 origin;
vec2 magnified;
vec2 atG;
vec2 uvG;
float disp;
vec2 atR;
vec2 uvR;
vec2 stR;
float lod;
vec4 texelR;
vec2 uvGreen;
vec2 stG;
vec4 texelG;
vec2 atB;
vec2 uvB;
vec2 stB;
vec4 texelB;
vec3 glass;
float nx;
float up;
float left;
float right;
float down;
float lightCos;
float facing;
vec3 rimCol;
float away;
float lean;
float rimW;
float aa;
float mask;
vec2 stFg;
vec2 stFront;
vec4 fgTexel;
vec4 fg;
vec2 qNear;
vec2 qFar;
float keep;
vec4 col;

void main() {
  px = ( vec2( vUv.x, ( 1.0 - vUv.y ) ) * uSize );
  p = ( px / vec2( uUnit ) );
  st = vec2( vUv.x, vUv.y );
  stBack = st;
  baseTexel = texture( uBack, stBack );
  base = baseTexel;

  local = ( ( p - uCenter ) / uStretch );
  q = ( ( abs( local ) - uHalf ) + vec2( uRadius ) );
  dist = ( ( length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) ) - uRadius );

  qH = ( ( abs( local ) - uHalf ) + vec2( uRadius ) );
  h = sqrt( ( 1.0 - pow( ( 1.0 - pow( clamp( ( ( - ( ( length( max( qH, 0.0 ) ) + min( max( qH.x, qH.y ), 0.0 ) ) - uRadius ) ) / uBevel ), 0.0, 1.0 ), 0.7142857142857143 ) ), 2.0 ) ) );
  qHx = ( ( abs( ( local + vec2( 1.25, 0.0 ) ) ) - uHalf ) + vec2( uRadius ) );
  qHy = ( ( abs( ( local + vec2( 0.0, 1.25 ) ) ) - uHalf ) + vec2( uRadius ) );
  normal = normalize( vec3( ( - ( ( vec2( ( sqrt( ( 1.0 - pow( ( 1.0 - pow( clamp( ( ( - ( ( length( max( qHx, 0.0 ) ) + min( max( qHx.x, qHx.y ), 0.0 ) ) - uRadius ) ) / uBevel ), 0.0, 1.0 ), 0.7142857142857143 ) ), 2.0 ) ) ) - h ), ( sqrt( ( 1.0 - pow( ( 1.0 - pow( clamp( ( ( - ( ( length( max( qHy, 0.0 ) ) + min( max( qHy.x, qHy.y ), 0.0 ) ) - uRadius ) ) / uBevel ), 0.0, 1.0 ), 0.7142857142857143 ) ), 2.0 ) ) ) - h ) ) / vec2( 1.25 ) ) * vec2( 42.0 ) ) ), 1.0 ) );
  depth = clamp( ( 1.0 - h ), 0.0, 1.0 );
  edge = smoothstep( ( uBevel * 0.35 ), 0.0, ( - dist ) );
  qDx = ( ( abs( ( local + vec2( 1.25, 0.0 ) ) ) - uHalf ) + vec2( uRadius ) );
  qDy = ( ( abs( ( local + vec2( 0.0, 1.25 ) ) ) - uHalf ) + vec2( uRadius ) );
  sdfDir = normalize( vec2( ( ( ( length( max( qDx, 0.0 ) ) + min( max( qDx.x, qDx.y ), 0.0 ) ) - uRadius ) - dist ), ( ( ( length( max( qDy, 0.0 ) ) + min( max( qDy.x, qDy.y ), 0.0 ) ) - uRadius ) - dist ) ) );

  refr = ( - ( ( sdfDir * vec2( uRefract ) ) * vec2( pow( edge, 1.6 ) ) ) );
  origin = ( uCenter + uShift );
  magnified = ( local * vec2( ( 1.0 / ( ( uMag * h ) + 1.0 ) ) ) );
  atG = ( ( ( origin + magnified ) + refr ) * vec2( uUnit ) );
  uvG = clamp( vec2( ( atG.x / uSize.x ), ( 1.0 - ( atG.y / uSize.y ) ) ), vec2( 0.0005, 0.0005 ), vec2( 0.9995, 0.9995 ) );
  disp = ( uDisp * 0.35 );
  atR = ( ( ( origin + magnified ) + ( refr * vec2( ( disp + 1.0 ) ) ) ) * vec2( uUnit ) );
  uvR = clamp( vec2( ( atR.x / uSize.x ), ( 1.0 - ( atR.y / uSize.y ) ) ), vec2( 0.0005, 0.0005 ), vec2( 0.9995, 0.9995 ) );
  stR = uvR;
  lod = max( ( mix( uBlurC, uBlurE, pow( edge, 1.3 ) ) + uBlurShift ), 0.0 );
  texelR = textureLod( uBack, stR, lod );
  uvGreen = uvG;
  stG = uvGreen;
  texelG = textureLod( uBack, stG, lod );
  atB = ( ( ( origin + magnified ) + ( refr * vec2( ( 1.0 - disp ) ) ) ) * vec2( uUnit ) );
  uvB = clamp( vec2( ( atB.x / uSize.x ), ( 1.0 - ( atB.y / uSize.y ) ) ), vec2( 0.0005, 0.0005 ), vec2( 0.9995, 0.9995 ) );
  stB = uvB;
  texelB = textureLod( uBack, stB, lod );
  glass = vec3( ( texelR.xyz + ( vec3( ( 1.0 - texelR.w ) ) * uSurface ) ).x, ( texelG.xyz + ( vec3( ( 1.0 - texelG.w ) ) * uSurface ) ).y, ( texelB.xyz + ( vec3( ( 1.0 - texelB.w ) ) * uSurface ) ).z );

  nx = ( local.x / uHalf.x );
  glass = ( glass * pow( clamp( ( vec3( 1.0 ) - ( vec3( 1.0, 1.0, 0.72 ) * vec3( ( ( ( ( smoothstep( 0.75, -0.05, ( local.y / uHalf.y ) ) * ( ( nx * -0.12 ) + 1.0 ) ) * uTopRefl ) * 0.6 ) + uTopBase ) ) ) ), vec3( 0.0 ), vec3( 1.0 ) ), vec3( 0.45454545454545453 ) ) );

  glass = mix( glass, mix( uFrostCenter, uFrostEdge, pow( depth, 1.6 ) ), uFrost );

  up = clamp( ( - sdfDir.y ), 0.0, 1.0 );
  left = clamp( ( - sdfDir.x ), 0.0, 1.0 );
  right = clamp( sdfDir.x, 0.0, 1.0 );
  down = clamp( sdfDir.y, 0.0, 1.0 );
  glass = ( glass * vec3( pow( clamp( ( 1.0 - ( ( ( smoothstep( ( uBevel * -0.19 ), ( uBevel * -0.024 ), dist ) * ( ( ( up + ( left * 0.6 ) ) + ( right * 0.3 ) ) + ( down * 0.15 ) ) ) * uInner ) * 2.2 ) ), 0.0, 1.0 ), 0.45454545454545453 ) ) );
  glass = ( glass * vec3( pow( clamp( ( 1.0 - ( ( ( smoothstep( ( uBevel * -0.73 ), ( uBevel * -0.13 ), dist ) * left ) * uInner ) * 2.0 ) ), 0.0, 1.0 ), 0.45454545454545453 ) ) );
  glass = ( glass * vec3( pow( clamp( ( 1.0 - ( ( ( exp( ( - pow( ( ( dist + ( uBevel * 0.45 ) ) / ( uBevel * 0.26 ) ), 2.0 ) ) ) * ( ( ( ( right * 0.9 ) + ( up * 0.5 ) ) + ( left * 0.4 ) ) + ( down * 0.3 ) ) ) * uInner ) * 1.5 ) ), 0.0, 1.0 ), 0.45454545454545453 ) ) );

  lightCos = dot( sdfDir, uLightDir );
  facing = clamp( lightCos, 0.0, 1.0 );
  rimCol = mix( vec3( 1.0, 1.0, 1.0 ), mix( vec3( 0.88, 0.92, 1.04 ), vec3( 1.15, 0.96, 0.80 ), smoothstep( 0.1, -0.5, nx ) ), ( down * 0.6 ) );
  away = clamp( ( - lightCos ), 0.0, 1.0 );
  lean = ( uLightMix * 0.4 );
  rimCol = mix( rimCol, vec3( 0.98, 0.68, 0.42 ), ( mix( left, away, lean ) * 0.55 ) );
  rimW = max( ( uDevicePx * 1.1 ), 1.0 );
  glass = ( glass + ( rimCol * vec3( ( ( ( smoothstep( ( rimW * 1.6 ), 0.0, abs( ( dist + ( rimW * 1.8 ) ) ) ) * mix( ( ( ( ( pow( right, 2.0 ) * exp( ( - pow( ( local.y / 30.0 ), 2.0 ) ) ) ) * 0.9 ) + ( pow( down, 2.0 ) * 0.2 ) ) + ( pow( left, 2.0 ) * 0.55 ) ), ( ( pow( facing, 2.0 ) * 0.9 ) + ( pow( away, 2.0 ) * 0.55 ) ), lean ) ) * uRim ) + ( ( pow( clamp( ( 1.0 - normal.z ), 0.0, 1.0 ), 6.0 ) * mix( right, facing, lean ) ) * 0.02 ) ) ) ) );

  glass = ( glass + ( vec3( 1.0, 0.92, 0.86 ) * vec3( ( ( smoothstep( 0.72, 0.98, depth ) * down ) * uCaustic ) ) ) );

  glass = mix( glass, vec3( 1.0, 1.0, 1.0 ), ( uLight.w * max( ( 1.0 - ( length( ( ( p - uCenter ) - uLight.xy ) ) / max( uLight.z, 0.001 ) ) ), 0.0 ) ) );

  aa = max( fwidth( dist ), 0.0001 );
  if ( uRimBorderW > 0.0 && uRimBorder.w > 0.0 ) {
    glass = mix( glass, uRimBorder.rgb, smoothstep( -uRimBorderW - aa, -uRimBorderW + aa, dist ) * uRimBorder.w );
  }
  if ( uBezelShine > 0.0 ) {
    float toLight = abs( sdfDir.x + sdfDir.y );
    float along = max( -dist, 0.0 ) / ( 1.22 * uCssPx * sqrt( max( 1.0, toLight ) ) );
    if ( along < 1.0 ) {
      glass = mix( glass, vec3( 1.0 ), uBezelShine * pow( min( 1.0, toLight ), 1.5 ) * ( 1.0 - pow( along, 1.5 ) ) );
    }
  }
  mask = ( smoothstep( aa, ( - aa ), dist ) * uLensOn );

  // Foreground layer on top:
  // uFgHide <= 1.5: 控件全量替换模式（Switch/Slider/Checkbox），透镜外画 base+阴影
  // uFgHide > 1.5:  仅透镜模式（SelectButton），透镜外保持完全透明只留柔影，由原生 DOM 显示清晰文字；
  //                 静止态位于文字下方（uFgAlpha=0），移动/按压态位于文字上方按 uFgAlpha 平滑交接
  stFg = vec2( vUv.x, vUv.y );
  stFront = stFg;
  fgTexel = texture( uFront, stFront );
  qNear = ( ( abs( ( local - vec2( 0.0, uShOff ) ) ) - uHalf ) + vec2( uRadius ) );
  qFar = ( ( abs( ( local - vec2( 0.0, ( uShOff * 1.6 ) ) ) ) - uHalf ) + vec2( uRadius ) );
  keep = pow( clamp( ( 1.0 - ( ( clamp( ( ( ( ( ( 1.0 - smoothstep( -6.0, uShSoft, ( ( length( max( qNear, 0.0 ) ) + min( max( qNear.x, qNear.y ), 0.0 ) ) - uRadius ) ) ) * uShOp ) + ( ( 1.0 - smoothstep( -10.0, ( uShSoft * 1.5 ), ( ( length( max( qFar, 0.0 ) ) + min( max( qFar.x, qFar.y ), 0.0 ) ) - uRadius ) ) ) * uShOp ) ) * ( ( smoothstep( -0.1, 0.9, ( local.y / uHalf.y ) ) * 0.92 ) + 0.08 ) ) * smoothstep( -4.0, 14.0, dist ) ), 0.0, 0.85 ) * smoothstep( 0.0, 14.0, min( min( px.x, px.y ), min( ( uSize.x - px.x ), ( uSize.y - px.y ) ) ) ) ) * uLensOn ) ), 0.0, 1.0 ), 0.45454545454545453 );

  if ( uFgHide > 1.5 ) {
    float fgMix = uFgAlpha >= 0.0 ? uFgAlpha : smoothstep( 0.6, 0.95, uFrost );
    fg = fgTexel * vec4( mask * fgMix );
    col = fg + mix( vec4( 0.0, 0.0, 0.0, ( 1.0 - keep ) ), vec4( clamp( glass, vec3( 0.0 ), vec3( 1.0 ) ), 1.0 ), mask ) * vec4( 1.0 - fg.w );
  } else {
    fg = ( fgTexel * vec4( ( 1.0 - ( ( mask * ( 1.0 - uFrost ) ) * uFgHide ) ) ) );
    col = ( fg + ( mix( vec4( ( base.xyz * vec3( keep ) ), ( base.w + ( ( 1.0 - base.w ) * ( 1.0 - keep ) ) ) ), vec4( clamp( glass, vec3( 0.0 ), vec3( 1.0 ) ), 1.0 ), mask ) * vec4( ( 1.0 - fg.w ) ) ) );
  }
  outColor = max( vec4( col.xyz, col.w ), 0.0 );
}
`;

const UNIFORM_NAMES = [
  "uSize",
  "uUnit",
  "uCenter",
  "uStretch",
  "uHalf",
  "uRadius",
  "uBevel",
  "uRefract",
  "uShift",
  "uMag",
  "uDisp",
  "uBlurC",
  "uBlurE",
  "uBlurShift",
  "uSurface",
  "uTopRefl",
  "uFrostCenter",
  "uFrostEdge",
  "uFrost",
  "uInner",
  "uLightDir",
  "uLightMix",
  "uDevicePx",
  "uRim",
  "uCaustic",
  "uLight",
  "uLensOn",
  "uFgHide",
  "uShSoft",
  "uShOff",
  "uShOp",
  "uTopBase",
  "uBezelShine",
  "uCssPx",
  "uRimBorder",
  "uRimBorderW",
  "uFgAlpha",
] as const;

type UniformName = (typeof UNIFORM_NAMES)[number];

interface InternalLensView {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  getSpec: () => LensViewSpec;
  bgCanvas: HTMLCanvasElement;
  fgCanvas: HTMLCanvasElement;
  bgTex: WebGLTexture | null;
  fgTex: WebGLTexture | null;
  devW: number;
  devH: number;
  dpr: number;
  dirty: boolean;
  visible: boolean;
  ready: boolean;
  manageReady: boolean;
  lensX: number;
  lensY: number;
  lensHx: number;
  lensHy: number;
  aim: number;
  lightGlow: Spring;
  lightX: number;
  lightY: number;
  lightPress: boolean;
  lightHold: number;
  onDetach?: () => void;
}

interface LensEngine {
  add: (view: InternalLensView) => void;
  remove: (view: InternalLensView) => void;
  wake: () => void;
  invalidateAll: () => void;
  isAlive: () => boolean;
  dispose: () => void;
}

const engines = new WeakMap<Document, LensEngine>();

function makeOffscreen(doc: Document): HTMLCanvasElement {
  const c = doc.createElement("canvas");
  c.width = 2;
  c.height = 2;
  return c;
}

function createLensEngine(doc: Document): LensEngine | null {
  const win = doc.defaultView;
  if (!win) return null;

  const glCanvas = doc.createElement("canvas");
  const gl = glCanvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
  });
  if (!gl) return null;

  const probe = doc.createElement("canvas");
  probe.width = probe.height = 1;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  const colorCache = new Map<string, [number, number, number, number]>();

  const parseRgba = (css: string): [number, number, number, number] => {
    const cached = colorCache.get(css);
    if (cached) return cached;
    if (!probeCtx) return [0.97, 0.96, 0.95, 1];
    probeCtx.clearRect(0, 0, 1, 1);
    probeCtx.fillStyle = css;
    probeCtx.fillRect(0, 0, 1, 1);
    const d = probeCtx.getImageData(0, 0, 1, 1).data;
    const out: [number, number, number, number] = [
      (d[0] ?? 248) / 255,
      (d[1] ?? 246) / 255,
      (d[2] ?? 242) / 255,
      (d[3] ?? 255) / 255,
    ];
    if (colorCache.size > 160) colorCache.clear();
    colorCache.set(css, out);
    return out;
  };

  const formatCssColor = (r: number, g: number, b: number, a?: number) => {
    const channels = a === undefined ? [r, g, b] : [r, g, b, a];
    const fn = a === undefined ? "rgb" : "rgba";
    return `${fn}(${channels.join(",")})`;
  };

  const resolveSurfaceCss = (host: HTMLElement): string => {
    let cur: HTMLElement | null = host.parentElement;
    while (cur) {
      const bg = win.getComputedStyle(cur).backgroundColor;
      if (bg && bg !== "transparent" && !bg.endsWith(", 0)") && !bg.endsWith("/ 0)")) {
        const [, , , a] = parseRgba(bg);
        if (a > 0.85) return bg;
      }
      cur = cur.parentElement;
    }
    const cs = win.getComputedStyle(host);
    return cs.getPropertyValue("--bg-surface").trim() || formatCssColor(250, 249, 246);
  };

  const resolveTokens = (host: HTMLElement): ResolvedLensTokens => {
    const cs = win.getComputedStyle(host);
    const readVar = (name: string, fallback: string) =>
      cs.getPropertyValue(name).trim() || fallback;
    const surfaceCss = resolveSurfaceCss(host);
    const sRgba = parseRgba(surfaceCss);
    const surfaceRgb: LensRgb = [sRgba[0], sRgba[1], sRgba[2]];
    const scopedTheme = (
      host.closest('[data-theme="dark"], [data-theme="light"]') as HTMLElement | null
    )?.dataset.theme;
    const prefersDark =
      typeof win.matchMedia === "function" &&
      win.matchMedia("(prefers-color-scheme: dark)").matches;
    const luma = 0.299 * surfaceRgb[0] + 0.587 * surfaceRgb[1] + 0.114 * surfaceRgb[2];
    const dark =
      scopedTheme === "dark"
        ? true
        : scopedTheme === "light"
          ? false
          : prefersDark || luma < 0.5;
    const invalid = host.hasAttribute("data-invalid");
    const accentCss = invalid
      ? readVar("--danger", formatCssColor(220, 38, 38))
      : readVar("--accent", formatCssColor(249, 115, 22));
    const accentSolidCss = invalid
      ? readVar("--danger", formatCssColor(220, 38, 38))
      : readVar("--accent-solid", readVar("--accent", formatCssColor(249, 115, 22)));
    const knobCss = readVar("--control-knob", formatCssColor(255, 255, 255));
    const kRgba = parseRgba(knobCss);
    const knobRgb: LensRgb = [kRgba[0], kRgba[1], kRgba[2]];
    const knobEdgeRgb: LensRgb = [
      Math.max(0, knobRgb[0] * 0.92),
      Math.max(0, knobRgb[1] * 0.92),
      Math.max(0, knobRgb[2] * 0.93),
    ];
    return {
      dark,
      invalid,
      surfaceCss,
      surfaceRgb,
      trackCss: readVar(
        "--fill-strong",
        dark ? formatCssColor(255, 255, 255, 0.22) : formatCssColor(31, 27, 23, 0.16),
      ),
      sliderTrackCss: readVar(
        "--fill-default",
        dark ? formatCssColor(255, 255, 255, 0.14) : formatCssColor(31, 27, 23, 0.1),
      ),
      wellCss: readVar(
        "--control-bg",
        dark ? formatCssColor(255, 255, 255, 0.08) : formatCssColor(31, 27, 23, 0.06),
      ),
      borderCss: readVar(
        "--border-strong",
        dark ? formatCssColor(255, 255, 255, 0.2) : formatCssColor(31, 27, 23, 0.18),
      ),
      accentCss,
      accentSolidCss,
      knobCss,
      knobRgb,
      knobEdgeRgb,
      onAccentCss: readVar("--text-on-accent", formatCssColor(255, 255, 255)),
      parseColor: parseRgba,
    };
  };

  let glW = 0;
  let glH = 0;
  let at = {} as Record<UniformName, number>;
  let block = new Float32Array(0);
  let alive = false;
  let disposed = false;
  let glProgram: WebGLProgram | null = null;
  let glVbo: WebGLBuffer | null = null;
  let glUbo: WebGLBuffer | null = null;

  const setUp = (): boolean => {
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return false;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, "aPos");
    gl.bindAttribLocation(program, 1, "aUv");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteProgram(program);
      return false;
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    glProgram = program;
    gl.useProgram(program);
    const vbo = gl.createBuffer();
    glVbo = vbo;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    const lensIdx = gl.getUniformBlockIndex(program, "Lens");
    gl.uniformBlockBinding(program, lensIdx, 0);
    const indices = gl.getUniformIndices(program, [...UNIFORM_NAMES]);
    if (!indices) return false;
    const offsets = gl.getActiveUniforms(program, indices, gl.UNIFORM_OFFSET) as number[];
    const map = {} as Record<UniformName, number>;
    UNIFORM_NAMES.forEach((name, i) => {
      map[name] = (offsets[i] ?? 0) / 4;
    });
    at = map;
    const byteSize = gl.getActiveUniformBlockParameter(
      program,
      lensIdx,
      gl.UNIFORM_BLOCK_DATA_SIZE,
    ) as number;
    block = new Float32Array(byteSize / 4);
    const ubo = gl.createBuffer();
    glUbo = ubo;
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, block.byteLength, gl.DYNAMIC_DRAW);
    gl.uniform1i(gl.getUniformLocation(program, "uBack"), 0);
    gl.uniform1i(gl.getUniformLocation(program, "uFront"), 1);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    return true;
  };

  alive = setUp();
  if (!alive) return null;

  const upload = (
    tex: WebGLTexture | null,
    unitIdx: number,
    layer: HTMLCanvasElement,
    mipmapped: boolean,
  ): WebGLTexture | null => {
    gl.activeTexture(gl.TEXTURE0 + unitIdx);
    if (!tex) {
      tex = gl.createTexture();
      if (!tex) return null;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
      );
    } else {
      gl.bindTexture(gl.TEXTURE_2D, tex);
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, layer);
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  };

  const views = new Set<InternalLensView>();
  const ac = new AbortController();
  let themeMo: MutationObserver | null = null;
  let pointerX = 0;
  let pointerY = 0;
  let hasPointer = false;
  let raf = 0;
  let lastNow = 0;

  const wake = () => {
    if (!raf && alive && !disposed && views.size > 0) {
      raf = win.requestAnimationFrame(tick);
    }
  };

  const invalidateAll = () => {
    for (const v of views) v.dirty = true;
    wake();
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
  glCanvas.addEventListener(
    "webglcontextrestored",
    () => {
      if (disposed) return;
      for (const v of views) {
        v.bgTex = v.fgTex = null;
        v.dirty = true;
      }
      alive = setUp();
      if (alive) wake();
    },
    { signal: ac.signal },
  );

  win.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      pointerX = e.clientX;
      pointerY = e.clientY;
      hasPointer = true;
      // 仅对鼠标附近 220px 内且正在可见的透镜微调边缘高光朝向，避免全页唤醒
      for (const v of views) {
        if (!v.visible || v.lensHx <= 0) continue;
        const spec = v.getSpec();
        if (spec.cursorLight === false) continue;
        const r = v.canvas.getBoundingClientRect();
        const cx = r.left + v.lensX * spec.unit;
        const cy = r.top + v.lensY * spec.unit;
        if (Math.hypot(pointerX - cx, pointerY - cy) > 220) continue;
        const angle = Math.round((Math.atan2(pointerY - cy, pointerX - cx) * 360) / Math.PI);
        if (angle !== v.aim) {
          v.aim = angle;
          v.dirty = true;
          wake();
        }
      }
    },
    { passive: true, signal: ac.signal },
  );

  win.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      for (const v of views) {
        if (!v.visible || !v.host.contains(e.target)) continue;
        const spec = v.getSpec();
        const r = v.canvas.getBoundingClientRect();
        v.lightX = (e.clientX - r.left) / spec.unit - v.lensX;
        v.lightY = (e.clientY - r.top) / spec.unit - v.lensY;
        v.lightPress = true;
        v.dirty = true;
        wake();
      }
    },
    { passive: true, signal: ac.signal },
  );

  const releaseLight = () => {
    for (const v of views) {
      if (!v.lightPress) continue;
      v.lightPress = false;
      v.dirty = true;
      wake();
    }
  };
  win.addEventListener("pointerup", releaseLight, { passive: true, signal: ac.signal });
  win.addEventListener("pointercancel", releaseLight, { passive: true, signal: ac.signal });
  win.addEventListener("blur", releaseLight, { signal: ac.signal });

  if (typeof win.matchMedia === "function") {
    const onThemeMedia = () => {
      colorCache.clear();
      invalidateAll();
    };
    const onMotionMedia = () => invalidateAll();
    win.matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", onThemeMedia, {
      signal: ac.signal,
    });
    win.matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change", onMotionMedia, {
      signal: ac.signal,
    });
  }

  const unsubFrost = subscribeFrostConfig((snap) => {
    if (snap.resolvedTier !== "liquid") {
      dispose();
    } else {
      colorCache.clear();
      invalidateAll();
    }
  });

  if (typeof MutationObserver !== "undefined") {
    themeMo = new MutationObserver((records) => {
      if (disposed || views.size === 0) return;
      let relevant = false;
      for (const r of records) {
        if (r.target === doc.documentElement) {
          relevant = true;
          break;
        }
        if (r.target instanceof Element) {
          for (const v of views) {
            if (r.target === v.host || r.target.contains(v.host)) {
              relevant = true;
              break;
            }
          }
          if (relevant) break;
        }
      }
      if (!relevant) return;
      colorCache.clear();
      invalidateAll();
    });
    themeMo.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "data-fx"],
      subtree: true,
    });
  }

  const drawView = (v: InternalLensView) => {
    if (getFrostConfig().resolvedTier !== "liquid") return;
    const spec = v.getSpec();
    if (!(spec.width > 1 && spec.height > 1 && spec.unit > 0)) return;
    const dpr = Math.min(win.devicePixelRatio || 1, 2);
    const devW = Math.max(2, Math.round(spec.width * dpr));
    const devH = Math.max(2, Math.round(spec.height * dpr));

    v.canvas.style.left = `${spec.offsetX}px`;
    v.canvas.style.top = `${spec.offsetY}px`;
    v.canvas.style.width = `${spec.width}px`;
    v.canvas.style.height = `${spec.height}px`;
    if (spec.zIndex !== undefined) v.canvas.style.zIndex = String(spec.zIndex);
    else v.canvas.style.removeProperty("z-index");

    if (v.devW !== devW || v.devH !== devH || v.dpr !== dpr) {
      v.devW = devW;
      v.devH = devH;
      v.dpr = dpr;
      v.canvas.width = devW;
      v.canvas.height = devH;
      v.bgCanvas.width = devW;
      v.bgCanvas.height = devH;
      v.fgCanvas.width = devW;
      v.fgCanvas.height = devH;
    }

    const bgCtx = v.bgCanvas.getContext("2d");
    const fgCtx = v.fgCanvas.getContext("2d");
    if (!bgCtx || !fgCtx) return;

    bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bgCtx.clearRect(0, 0, spec.width, spec.height);
    fgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fgCtx.clearRect(0, 0, spec.width, spec.height);

    const tokens = resolveTokens(v.host);
    const lens = spec.draw(bgCtx, fgCtx, tokens);

    v.lensX = lens.x;
    v.lensY = lens.y;
    v.lensHx = lens.visible === false ? 0 : lens.hx;
    v.lensHy = lens.visible === false ? 0 : lens.hy;

    if (glW < devW || glH < devH) {
      glW = Math.max(glW, devW);
      glH = Math.max(glH, devH);
      glCanvas.width = glW;
      glCanvas.height = glH;
    }

    v.bgTex = upload(v.bgTex, 0, v.bgCanvas, true);
    v.fgTex = upload(v.fgTex, 1, v.fgCanvas, false);

    // 计算指针方向对边缘高光的轻度偏转
    let ldx = 0;
    let ldy = -1;
    let lMix = 0;
    if (hasPointer && spec.cursorLight !== false) {
      const r = v.canvas.getBoundingClientRect();
      const cx = r.left + lens.x * spec.unit;
      const cy = r.top + lens.y * spec.unit;
      const dx = pointerX - cx;
      const dy = pointerY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        ldx = dx / dist;
        ldy = dy / dist;
        lMix = clamp(1 - dist / 240, 0, 1);
      }
    }

    const deviceUnit = spec.unit * dpr;
    const blurShift = Math.log2(Math.max(deviceUnit, 0.2) / SHADER_DPR_REF);
    const fc = lens.frostCenter ?? tokens.knobRgb;
    const fe = lens.frostEdge ?? tokens.knobEdgeRgb;
    const lightRadius = Math.max(Math.max(lens.hx, lens.hy) * 1.6, 20);
    const lightAlpha = clamp(v.lightGlow.x, 0, 1) * (tokens.dark ? 0.22 : 0.34);

    block[at.uSize] = devW;
    block[at.uSize + 1] = devH;
    block[at.uUnit] = deviceUnit;
    block[at.uCenter] = lens.x;
    block[at.uCenter + 1] = lens.y;
    block[at.uStretch] = lens.stretchX;
    block[at.uStretch + 1] = lens.stretchY;
    block[at.uHalf] = Math.max(lens.hx, 0.5);
    block[at.uHalf + 1] = Math.max(lens.hy, 0.5);
    block[at.uRadius] = Math.max(0, lens.radius);
    block[at.uBevel] = Math.max(1, lens.bevel);
    block[at.uRefract] = lens.refract;
    block[at.uShift] = lens.shiftX;
    block[at.uShift + 1] = lens.shiftY ?? 0;
    block[at.uMag] = lens.mag;
    block[at.uDisp] = lens.disp;
    block[at.uBlurC] = lens.blurCenter;
    block[at.uBlurE] = lens.blurEdge;
    block[at.uBlurShift] = blurShift;
    block[at.uSurface] = tokens.surfaceRgb[0];
    block[at.uSurface + 1] = tokens.surfaceRgb[1];
    block[at.uSurface + 2] = tokens.surfaceRgb[2];
    block[at.uTopRefl] = lens.topRefl;
    block[at.uFrostCenter] = fc[0];
    block[at.uFrostCenter + 1] = fc[1];
    block[at.uFrostCenter + 2] = fc[2];
    block[at.uFrostEdge] = fe[0];
    block[at.uFrostEdge + 1] = fe[1];
    block[at.uFrostEdge + 2] = fe[2];
    block[at.uFrost] = lens.frost;
    block[at.uInner] = lens.inner;
    block[at.uLightDir] = ldx;
    block[at.uLightDir + 1] = ldy;
    block[at.uLightMix] = lMix;
    block[at.uDevicePx] = 1 / Math.max(deviceUnit, 0.2);
    block[at.uRim] = lens.rim;
    block[at.uCaustic] = lens.caustic;
    block[at.uLight] = v.lightX;
    block[at.uLight + 1] = v.lightY;
    block[at.uLight + 2] = lightRadius;
    block[at.uLight + 3] = lightAlpha;
    block[at.uLensOn] = lens.visible === false ? 0 : 1;
    block[at.uFgHide] = spec.fgUnderLens ?? 0;
    block[at.uShSoft] = lens.shadowSoftness;
    block[at.uShOff] = lens.shadowOffset;
    block[at.uShOp] = lens.shadowOpacity;
    block[at.uTopBase] = lens.topBase ?? 0.02;
    block[at.uBezelShine] = lens.bezelShine ?? 0;
    block[at.uCssPx] = 1 / Math.max(spec.unit, 0.1);
    const rb = lens.rimBorderRgb ?? [1, 1, 1];
    block[at.uRimBorder] = rb[0];
    block[at.uRimBorder + 1] = rb[1];
    block[at.uRimBorder + 2] = rb[2];
    block[at.uRimBorder + 3] = lens.rimBorderAlpha ?? 0;
    block[at.uRimBorderW] = (lens.rimBorderWidth ?? 0.75) / Math.max(spec.unit, 0.1);
    block[at.uFgAlpha] = lens.fgAlpha ?? -1;

    gl.viewport(0, 0, devW, devH);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    v.ctx.clearRect(0, 0, devW, devH);
    v.ctx.drawImage(glCanvas, 0, glH - devH, devW, devH, 0, 0, devW, devH);

    if (!v.ready && getFrostConfig().resolvedTier === "liquid") {
      v.ready = true;
      if (v.manageReady) {
        v.host.dataset.mwLensReady = "";
      }
    }
    spec.onDrawn?.();
  };

  const tick = (now: number) => {
    raf = 0;
    if (!alive) return;
    const dt = lastNow ? Math.min((now - lastNow) / 1000, 1 / 30) : 1 / 60;
    lastNow = now;
    const reduced = prefersReducedMotion();
    let keepRunning = false;

    for (const v of views) {
      const spec = v.getSpec();
      const stepped = spec.step ? spec.step(dt, reduced) : false;
      let glowing = false;
      if (!reduced) {
        if (v.lightHold > 0) {
          v.lightHold = Math.max(0, v.lightHold - dt);
        }
        const lit = v.lightPress || v.lightHold > 0;
        glowing =
          stepSpring(
            v.lightGlow,
            lit ? 1 : 0,
            lit ? MOTION_SPRINGS.press : { omega: 12, zeta: 1 },
            dt,
          ) || v.lightHold > 0;
      } else {
        v.lightHold = 0;
        v.lightGlow.x = v.lightGlow.v = 0;
      }
      if (stepped || glowing) {
        v.dirty = true;
        keepRunning = true;
      }
      if (v.visible && v.dirty) {
        v.dirty = false;
        drawView(v);
      }
    }

    if (keepRunning) wake();
    else lastNow = 0;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    alive = false;
    if (raf) {
      win.cancelAnimationFrame(raf);
      raf = 0;
      lastNow = 0;
    }
    ac.abort();
    unsubFrost();
    themeMo?.disconnect();
    themeMo = null;
    for (const v of views) {
      v.ready = false;
      if (v.manageReady) {
        delete v.host.dataset.mwLensReady;
      }
      if (v.bgTex) {
        gl.deleteTexture(v.bgTex);
        v.bgTex = null;
      }
      if (v.fgTex) {
        gl.deleteTexture(v.fgTex);
        v.fgTex = null;
      }
    }
    views.clear();
    if (glVbo) {
      gl.deleteBuffer(glVbo);
      glVbo = null;
    }
    if (glUbo) {
      gl.deleteBuffer(glUbo);
      glUbo = null;
    }
    if (glProgram) {
      gl.deleteProgram(glProgram);
      glProgram = null;
    }
    try {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // 忽略测试环境上下文释放异常
    }
    if (engines.get(doc) === engine) {
      engines.delete(doc);
    }
  };

  const engine: LensEngine = {
    add: (v) => {
      if (disposed) return;
      views.add(v);
      wake();
    },
    remove: (v) => {
      views.delete(v);
      v.ready = false;
      if (v.manageReady) {
        delete v.host.dataset.mwLensReady;
      }
      if (v.bgTex) {
        gl.deleteTexture(v.bgTex);
        v.bgTex = null;
      }
      if (v.fgTex) {
        gl.deleteTexture(v.fgTex);
        v.fgTex = null;
      }
      if (views.size === 0) {
        dispose();
      }
    },
    wake,
    invalidateAll,
    isAlive: () => alive && !disposed,
    dispose,
  };

  engines.set(doc, engine);
  return engine;
}

function getOrCreateLensEngine(doc: Document): LensEngine | null {
  return engines.get(doc) ?? createLensEngine(doc);
}

/**
 * 为单个交互控件注册微透镜画布：
 * 仅在全局 `resolvedTier === "liquid"` 时挂载并渲染，降级时零残留撤回 DOM+CSS。
 */
export function bindLensCanvas(
  host: HTMLElement,
  getSpec: () => LensViewSpec,
  options?: { onDetach?: () => void; onResize?: () => void; manageReady?: boolean },
): LensViewHandle {
  const doc = host.ownerDocument;
  const manageReady = options?.manageReady !== false;
  let view: InternalLensView | null = null;
  let io: IntersectionObserver | null = null;
  let ro: ResizeObserver | null = null;
  let attrMo: MutationObserver | null = null;
  let destroyed = false;

  const detach = () => {
    const hadView = view !== null;
    io?.disconnect();
    io = null;
    ro?.disconnect();
    ro = null;
    attrMo?.disconnect();
    attrMo = null;
    if (view) {
      engines.get(doc)?.remove(view);
      view.canvas.remove();
      view = null;
    }
    if (manageReady) {
      delete host.dataset.mwLensReady;
    }
    if (hadView) {
      options?.onDetach?.();
    }
  };

  const attach = () => {
    if (destroyed || view) return;
    if (getFrostConfig().resolvedTier !== "liquid") return;
    if (host.closest('[data-fx="low"], .mw-lowfx')) return;
    const engine = getOrCreateLensEngine(doc);
    if (!engine || !engine.isAlive()) return;

    const canvas = doc.createElement("canvas");
    canvas.className = "mw-lens-canvas";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    host.appendChild(canvas);

    view = {
      host,
      canvas,
      ctx,
      getSpec,
      bgCanvas: makeOffscreen(doc),
      fgCanvas: makeOffscreen(doc),
      bgTex: null,
      fgTex: null,
      devW: 0,
      devH: 0,
      dpr: 1,
      dirty: true,
      visible: true,
      ready: false,
      manageReady,
      lensX: 0,
      lensY: 0,
      lensHx: 0,
      lensHy: 0,
      aim: 9999,
      lightGlow: { x: 0, v: 0 },
      lightX: 0,
      lightY: 0,
      lightPress: false,
      lightHold: 0,
      onDetach: options?.onDetach,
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
      ro = new ResizeObserver(() => {
        options?.onResize?.();
        markDirty();
      });
      ro.observe(host);
    }
    if (typeof MutationObserver !== "undefined") {
      attrMo = new MutationObserver(() => markDirty());
      attrMo.observe(host, {
        attributes: true,
        attributeFilter: ["data-invalid"],
      });
    }

    engine.add(view);
  };

  const sync = (snap: FrostConfigSnapshot) => {
    if (destroyed) return;
    if (snap.resolvedTier !== "liquid") {
      detach();
      return;
    }
    if (!view) attach();
    else {
      view.dirty = true;
      engines.get(doc)?.wake();
    }
  };

  const unsub = subscribeFrostConfig(sync);
  sync(getFrostConfig());

  return {
    invalidate: () => {
      if (!view) return;
      view.dirty = true;
      engines.get(doc)?.wake();
    },
    pulseLight: () => {
      if (!view || prefersReducedMotion()) return;
      view.lightX = 0;
      view.lightY = 0;
      view.lightHold = 0.08;
      view.dirty = true;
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
