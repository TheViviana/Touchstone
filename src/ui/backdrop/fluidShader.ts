/** 移植自 Crucible（用户指定参考项目）的余烬流体背景着色器；用于液态玻璃模式背景。 */

export type Variant = 'cover' | 'band' | 'page';
type Triple = [number, number, number];

export interface Palette {
  base: Triple;
  deep: Triple;
  mid: Triple;
  warm: Triple;
  hot: Triple;
}

interface Motion {
  power: number;
  light: [number, number];
}

/** 中性冷雾（ADR 0098 修订；ADR 0099 冷光对比；ADR 0100 浅色通透雾白；ADR 0101 再提冷光与通透）：
    深色为石墨蓝灰底上的冷蓝微光，浅色为高明度冷雾白底上的冰蓝冷光；橙色只留给界面强调色。
    字段名沿用原着色器（base/deep/mid/warm/hot），仅承载明暗层级。 */
export const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: {
    base: [0.01, 0.014, 0.022],
    deep: [0.038, 0.052, 0.078],
    mid: [0.105, 0.148, 0.215],
    warm: [0.225, 0.315, 0.455],
    hot: [0.52, 0.68, 0.9],
  },
  light: {
    base: [0.912, 0.925, 0.94],
    deep: [0.835, 0.865, 0.9],
    mid: [0.75, 0.805, 0.875],
    warm: [0.64, 0.73, 0.85],
    hot: [0.52, 0.655, 0.82],
  },
};

export const MOTION: Record<Variant, Motion> = {
  cover: { power: 0.96, light: [-0.62, -0.5] },
  band: { power: 0.98, light: [0.62, -0.3] },
  // 业务页整页背景：光源仍压在中下部；功率从 0.76 回调到 0.80（仍低于原始 0.82），
  // 配合更深底色与更亮冷光，让冷雾对比更清楚、透过薄玻璃更通透。
  page: { power: 0.8, light: [0.12, -0.18] },
};

export const VERT = [
  'attribute vec2 aPos;',
  'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }',
].join('\n');

export const FRAG = [
  'precision highp float;',
  'uniform vec2 uRes;',
  'uniform float uTime;',
  'uniform vec2 uLight;',
  'uniform float uPower;',
  'uniform vec3 uBase;',
  'uniform vec3 uDeep;',
  'uniform vec3 uMid;',
  'uniform vec3 uWarm;',
  'uniform vec3 uHot;',
  'float hash21(vec2 p){',
  '  p = fract(p * vec2(123.34, 456.21));',
  '  p += dot(p, p + 45.32);',
  '  return fract(p.x * p.y);',
  '}',
  'float vnoise(vec2 p){',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i);',
  '  float b = hash21(i + vec2(1.0, 0.0));',
  '  float c = hash21(i + vec2(0.0, 1.0));',
  '  float d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
  '}',
  'float fbm(vec2 p){',
  '  float v = 0.0;',
  '  float a = 0.52;',
  '  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);',
  '  for (int i = 0; i < 4; i++) {',
  '    v += a * vnoise(p);',
  '    p = rot * p * 2.03;',
  '    a *= 0.5;',
  '  }',
  '  return v;',
  '}',
  'void main(){',
  '  vec2 res = max(uRes, vec2(1.0));',
  '  vec2 uv = gl_FragCoord.xy / res;',
  '  vec2 p = (gl_FragCoord.xy - 0.5 * res) / res.y;',
  '  float t = uTime;',
  '  vec2 q = vec2(',
  '    fbm(p * 1.35 + vec2(0.0, t * 0.052)),',
  '    fbm(p * 1.35 + vec2(4.7, 8.3) - vec2(t * 0.046, 0.0))',
  '  );',
  '  vec2 r = vec2(',
  '    fbm(p * 1.85 + 2.55 * q + vec2(1.7, 9.2) + vec2(t * 0.072, -t * 0.028)),',
  '    fbm(p * 1.85 + 2.55 * q + vec2(8.3, 2.8) + vec2(-t * 0.038, t * 0.058))',
  '  );',
  '  vec2 wp = p + 0.54 * (r - 0.5);',
  '  float w = 0.0;',
  '  w += sin(wp.x * 8.0 + wp.y * 3.0 + t * 1.02);',
  '  w += sin(wp.y * 7.0 - wp.x * 2.0 - t * 0.84);',
  '  w += sin((wp.x + wp.y) * 6.15 + t * 0.63 + 1.7);',
  '  w += sin((wp.x - wp.y) * 5.05 - t * 0.52 + 3.1);',
  '  w *= 0.25;',
  '  float crest = pow(clamp(1.0 - abs(w) * 1.32, 0.0, 1.0), 4.0);',
  '  float trough = smoothstep(0.28, 1.0, abs(w));',
  '  vec2 lp = p - uLight;',
  '  float d = length(lp * vec2(0.92, 1.10));',
  '  float lit = pow(clamp(uPower - d * 0.82, 0.0, 1.0), 1.25);',
  '  float shade = (q.x - 0.5) * 0.42 + (r.y - 0.5) * 0.24;',
  '  vec3 col = mix(uBase, uDeep, smoothstep(0.02, 0.30, lit));',
  '  col = mix(col, uMid, smoothstep(0.30, 0.64, lit));',
  '  col = mix(col, uWarm, smoothstep(0.64, 0.94, lit));',
  '  col *= 1.0 + shade * 0.34;',
  '  col *= 1.0 - trough * 0.10;',
  '  col += uHot * crest * (0.02 + 0.16 * lit);',
  '  float band = sin(dot(p, normalize(vec2(0.62, -0.78))) * 2.35 - t * 0.40);',
  '  col += uHot * smoothstep(0.72, 1.0, band) * 0.045 * (0.2 + 0.8 * lit);',
  '  float vig = smoothstep(1.35, 0.30, length(uv - 0.5) * 1.52);',
  '  col *= mix(0.74, 1.0, vig);',
  '  float g = hash21(gl_FragCoord.xy * 0.73 + fract(t * 0.7) * 31.0);',
  '  col += (g - 0.5) * 0.010;',
  '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
  '}',
].join('\n');

// 背景是低频噪声，不需要满分辨率渲染；限制总像素可显著降低每帧片元开销。
// 业务页背景处在多层玻璃之下，可以再低一档。
const MAX_PIXELS = 1_600_000;

export const PIXEL_CAP: Record<Variant, number> = {
  cover: MAX_PIXELS,
  band: 900_000,
  page: 1_000_000,
};

export function compile(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}
