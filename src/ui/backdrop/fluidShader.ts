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

/** 深色以纯黑为底，只在受光处出现余烬；浅色是暖纸底上的低对比琥珀光。 */
export const PALETTES: Record<'dark' | 'light', Palette> = {
  dark: {
    base: [0.004, 0.004, 0.005],
    deep: [0.078, 0.024, 0.013],
    mid: [0.243, 0.063, 0.02],
    warm: [0.549, 0.149, 0.035],
    hot: [1.0, 0.616, 0.318],
  },
  light: {
    base: [0.945, 0.933, 0.91],
    deep: [0.898, 0.867, 0.816],
    mid: [0.925, 0.792, 0.647],
    warm: [0.902, 0.612, 0.353],
    hot: [0.851, 0.494, 0.259],
  },
};

export const MOTION: Record<Variant, Motion> = {
  cover: { power: 0.96, light: [-0.62, -0.5] },
  band: { power: 0.98, light: [0.62, -0.3] },
  // 业务页整页背景：光源压在中下部，整体更暗更慢，保证正文与玻璃面板可读。
  page: { power: 0.82, light: [0.12, -0.18] },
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
export const MAX_PIXELS = 1_600_000;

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
