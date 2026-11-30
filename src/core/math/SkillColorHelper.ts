export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface RgbaColor extends RgbColor {
  a: number;
}

// Neutral muted slate base used when strain is in the 0-10% non-existent zone
const NEUTRAL_BASE_RGB: RgbColor = { r: 92, g: 96, b: 108 };
const PASTEL_WHITE_MIX = 0.78;
const BASE_PEAK_ALPHA = 0.95;

/**
 * Piecewise C1-continuous eased intensity curve:
 * - 0.00 - 0.10: 0 (non-existent)
 * - 0.10 - 0.30: quadratic ease-in to 0.15 (faint)
 * - 0.30 - 0.60: cubic Hermite fast ramp from 0.15 to 0.80 (clearly visible)
 * - 0.60 - 0.90: power ease-out from 0.80 slowly up to 1.00 (100% brightness/contrast at 90)
 * - 0.90 - 1.00: 1.00 (pastel white highlight ramp handled separately)
 */
export function evalSkillIntensityCurve(rawIntensity: number): number {
  const x = Math.max(0, Math.min(1, rawIntensity));
  if (x <= 0.10) return 0;

  if (x <= 0.30) {
    const u = (x - 0.10) / 0.20;
    return 0.15 * u * u;
  }

  if (x <= 0.60) {
    const u = (x - 0.30) / 0.30;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    // Endpoint tangents match 0.15*u^2 (slope 1.5 -> 0.45) and 0.80 + 0.20*(1-(1-u)^1.6) (slope 1.067 -> 0.32)
    return h00 * 0.15 + h10 * 0.45 + h01 * 0.80 + h11 * 0.32;
  }

  if (x >= 0.90) return 1;

  const u = Math.min(1, Math.max(0, (x - 0.60) / 0.30));
  return 0.80 + 0.20 * (1 - Math.pow(Math.max(0, 1 - u), 1.6));
}

/**
 * Smoothstep ramp in [0, 1] over the 90-100% peak zone for shifting from full
 * category accent color toward a pastel almost-white highlight.
 */
export function evalSkillPastelBoost(rawIntensity: number): number {
  const x = Math.max(0, Math.min(1, rawIntensity));
  if (x <= 0.90) return 0;
  const w = Math.min(1, (x - 0.90) / 0.10);
  return w * w * (3 - 2 * w);
}

/**
 * Maps raw strain [0, 1] and a category accent RGB into an RGBA color along the
 * neutral -> category accent (at 90%) -> pastel almost-white (at 100%) gradient.
 */
export function getSkillGradientRgba(rawIntensity: number, accentRgb: RgbColor): RgbaColor {
  const v = evalSkillIntensityCurve(rawIntensity);
  if (v <= 0) {
    return { ...NEUTRAL_BASE_RGB, a: 0 };
  }

  let r = NEUTRAL_BASE_RGB.r + (accentRgb.r - NEUTRAL_BASE_RGB.r) * v;
  let g = NEUTRAL_BASE_RGB.g + (accentRgb.g - NEUTRAL_BASE_RGB.g) * v;
  let b = NEUTRAL_BASE_RGB.b + (accentRgb.b - NEUTRAL_BASE_RGB.b) * v;
  let a = BASE_PEAK_ALPHA * v;

  const boost = evalSkillPastelBoost(rawIntensity);
  if (boost > 0) {
    const whiteMix = PASTEL_WHITE_MIX * boost;
    r += (255 - r) * whiteMix;
    g += (255 - g) * whiteMix;
    b += (255 - b) * whiteMix;
    a += (1.0 - BASE_PEAK_ALPHA) * boost;
  }

  return {
    r: Math.round(r),
    g: Math.round(g),
    b: Math.round(b),
    a
  };
}

/**
 * Returns an opaque `rgb(...)` combo color for playfield hitobjects along the same
 * curve and gradient as the skills graph.
 */
export function getSkillGradientCss(rawIntensity: number, accentRgb: RgbColor): string {
  const { r, g, b } = getSkillGradientRgba(rawIntensity, accentRgb);
  return `rgb(${r},${g},${b})`;
}

/**
 * Resolves a CSS custom property hex color (with fallback) into `{ r, g, b }`.
 */
export function resolveCssHexToRgb(cssVar: string | undefined, fallbackHex: string): RgbColor {
  let colorStr = fallbackHex;
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && cssVar) {
    const computed = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
    if (computed) colorStr = computed;
  }
  const hex = colorStr.replace('#', '');
  const fullHex = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
  const num = parseInt(fullHex, 16);
  if (!Number.isFinite(num)) {
    return { ...NEUTRAL_BASE_RGB };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}
