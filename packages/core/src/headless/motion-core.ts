/**
 * MangoWrite UI · 跨框架物理动效内核（纯数学与无头状态，零 DOM / 框架依赖）
 *
 * 吸收自 bilalgursen/liquid-glass (MIT) 的解析解弹簧与分轴编排思想，
 * 并结合 MangoWrite DESIGN.md §10 黄金分割体系与键鼠分流预算。
 */

export interface Spring {
  x: number;
  v: number;
}

export interface SpringConfig {
  /** 角频率（rad/s），越大响应越快 */
  omega: number;
  /** 阻尼比（< 1 轻微回弹，= 1 临界阻尼无过冲） */
  zeta: number;
}

export type MotionTempo = "default" | "quick";
export type InputSource = "pointer" | "keyboard" | "programmatic";
export type PopupMotionKind = "grow" | "morph" | "rise" | "arrive";

export const VALID_MOTION_TEMPOS: readonly MotionTempo[] = ["default", "quick"];

export function parseMotionTempo(raw: string | null | undefined): MotionTempo {
  return raw === "quick" ? "quick" : "default";
}

export function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6));
  return t * t * (3 - 2 * t);
}

/**
 * 闭式解析解阻尼谐振弹簧：帧率无关（60/120Hz/低帧率皆数值稳定），打断时自然承接瞬时速度 v。
 * 返回 true 表示仍在运动。
 */
export function stepSpring(
  s: Spring,
  target: number,
  { omega, zeta }: SpringConfig,
  dt: number,
): boolean {
  if (!(dt > 0)) return Math.abs(s.x - target) >= 5e-4 || Math.abs(s.v) >= 0.005;
  const d = s.x - target;
  if (zeta > 0.9995) {
    const b = s.v + omega * d;
    const e = Math.exp(-omega * dt);
    s.x = target + (d + b * dt) * e;
    s.v = (s.v - omega * b * dt) * e;
  } else {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const b = (s.v + zeta * omega * d) / wd;
    const e = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const x = (d * cos + b * sin) * e;
    s.x = target + x;
    s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
  }
  const scale = Math.max(1, Math.abs(target));
  const settled = Math.abs(s.x - target) < 5e-4 * scale && Math.abs(s.v) < 0.005 * scale;
  if (settled) {
    s.x = target;
    s.v = 0;
  }
  return !settled;
}

/** iOS 经典橡皮筋阻尼映射：短拉近 1:1，长拉渐近 limit 永不越界。 */
export function rubberBand(offset: number, limit: number, resistance = 0.55): number {
  if (!(limit > 0)) return 0;
  return Math.sign(offset) * limit * (1 - 1 / ((Math.abs(offset) * resistance) / limit + 1));
}

/** 全库统一物理弹簧常量（与 DESIGN.md §10.2 对齐）。 */
export const MOTION_SPRINGS = {
  press: { omega: 16, zeta: 0.6 },
  hoverX: { omega: 17, zeta: 0.42 },
  hoverY: { omega: 12, zeta: 0.34 },
  slide: { omega: 16, zeta: 0.78 },
  slideQuick: { omega: 24, zeta: 0.85 },
  drag: { omega: 40, zeta: 0.999 },
  /** 手风琴块级弹簧（zeta 0.58 轻回弹；quick 档更克制且 250ms 内落定） */
  accordionBounce: { omega: Math.sqrt(300), zeta: 20 / (2 * Math.sqrt(300)) },
  accordionFlat: { omega: Math.sqrt(300), zeta: 1 },
  accordionQuickBounce: { omega: Math.sqrt(545), zeta: 35 / (2 * Math.sqrt(545)) },
  accordionQuickFlat: { omega: Math.sqrt(545), zeta: 1 },
} as const satisfies Record<string, SpringConfig>;

/** 定向流淌浮层（Menu / ActionMenu / Select / DatePicker）物理参数。 */
export const MOTION_GROW = {
  openPeriod: 0.46,
  openBounce: 0.14,
  closePeriod: 0.28,
  closeBounce: 0.04,
  quickOpenPeriod: 0.28,
  quickClosePeriod: 0.18,
  /** 主方向幂次领先、垂直方向延后跟随，形成液体倾倒感 */
  lead: 1.6,
  follow: 1.4,
  contentFrom: 0.28,
  contentTo: 0.86,
  contentBlurPx: 4.5,
} as const;

/** 原位化形浮层（Popover / HoverCard）多轴解耦物理参数。 */
export const MOTION_MORPH = {
  openSpeed: 28,
  openDamping: 1,
  crossSpeed: 17,
  crossDamping: 0.68,
  calmSpeed: 14,
  closeSpeed: 20,
  quickScale: 1.55,
  contentBlurPx: 4.5,
  maxStretch: 1.06,
} as const;

/** 覆盖层升起（Dialog / ConfirmHost）物理参数。 */
export const MOTION_RISE = {
  open: { omega: 20, zeta: 0.86 } satisfies SpringConfig,
  openQuick: { omega: 30, zeta: 0.92 } satisfies SpringConfig,
  close: { omega: 28, zeta: 1 } satisfies SpringConfig,
  startScale: 0.96,
  startOffsetY: 8,
  contentBlurPx: 3,
} as const;

/** 轻通知抵达（ToastHost）物理参数。 */
export const MOTION_ARRIVE = {
  open: { omega: 22, zeta: 0.78 } satisfies SpringConfig,
  openQuick: { omega: 32, zeta: 0.86 } satisfies SpringConfig,
  startScale: 0.94,
  startOffsetPx: 12,
  contentBlurPx: 3,
} as const;

/** 同轨胶囊游走（Tabs / SelectButton）与测宽推开（MwReveal）物理参数。 */
export const MOTION_RAIL = {
  move: { omega: 24, zeta: 0.82 } satisfies SpringConfig,
  moveQuick: { omega: 34, zeta: 0.88 } satisfies SpringConfig,
} as const;

export const MOTION_REVEAL = {
  open: { omega: 22, zeta: 0.86 } satisfies SpringConfig,
  openQuick: { omega: 32, zeta: 0.92 } satisfies SpringConfig,
  contentBlurPx: 2.5,
} as const;

/** 高效节拍单调时钟硬封顶（ms），确保低刷新率下也不会拖长总耗时。 */
export const MOTION_DEADLINE_MS = {
  default: { open: 520, close: 320 },
  quick: { open: 250, close: 200 },
} as const;

/** WebKit 裁剪 + 微模糊出现洋红边的安全阈值（设备像素）。 */
export const BLUR_SOFT_MIN_DEVICE_PX = 2;

export function formatSafeBlur(blurCssPx: number, dpr = 1): string {
  if (!(blurCssPx > 0) || blurCssPx * Math.max(dpr, 1) < BLUR_SOFT_MIN_DEVICE_PX) return "";
  return `blur(${blurCssPx.toFixed(1)}px)`;
}

/** 计算 `grow` 浮层主/副轴非对称进度（支持轻微过冲 p > 1）。 */
export function computeGrowAxes(
  progress: number,
  alongY: boolean,
): { px: number; py: number } {
  const ease = (leads: boolean) => {
    if (progress >= 1) return progress;
    const p = Math.max(progress, 0);
    return leads ? 1 - (1 - p) ** MOTION_GROW.lead : p ** MOTION_GROW.follow;
  };
  return {
    px: ease(!alongY),
    py: ease(alongY),
  };
}

/**
 * 二分计算矩形内容需要内缩多少比例才能完全落在圆角霜层轮廓内，
 * 避免 `morph` 过渡初期圆角裁切四角文字。
 */
export function fitRectInRoundedBox(
  box: { hx: number; hy: number; r: number },
  ox: number,
  oy: number,
  halfW: number,
  halfH: number,
): number {
  const r = Math.min(box.r, box.hx, box.hy);
  const inside = (k: number) => {
    const dx = Math.abs(ox * k) + halfW * k;
    const dy = Math.abs(oy * k) + halfH * k;
    if (dx > box.hx + 0.5 || dy > box.hy + 0.5) return false;
    const qx = dx - (box.hx - r);
    const qy = dy - (box.hy - r);
    return qx <= 0 || qy <= 0 || qx * qx + qy * qy <= (r + 0.5) * (r + 0.5);
  };
  if (inside(1)) return 1;
  let lo = 0.25;
  let hi = 1;
  for (let i = 0; i < 12; i += 1) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** 光动参数：保色相按压提亮（GLOW）与表面轻按光（LIGHT）。 */
export const MOTION_LIGHT = {
  strengthLight: 0.24,
  strengthDark: 0.14,
  sizeRatio: 0.85,
  sizeMin: 36,
  sizeMax: 168,
  risePeriod: 0.22,
  riseBounce: 0.16,
  fadePeriod: 0.38,
} as const;

export const MOTION_GLOW = {
  amount: 2.8,
  stack: 2.5,
  select: 0.42,
  selectReach: 1.5,
  selectSpread: 1.1,
  reach: 1.5,
  spread: 2.6,
  hold: 0.16,
  riseSpeed: 56,
  fadeSpeed: 6,
  spreadSpeed: 5.5,
} as const;
