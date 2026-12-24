/** 移植自 Crucible（用户指定参考项目）的单画布流体背景渲染器。 */

import { compile, FRAG, MOTION, PALETTES, PIXEL_CAP, VERT, type Variant } from './fluidShader';

type Theme = 'dark' | 'light';

/**
 * 环境光效不需要 60fps：30fps 足以维持缓慢流动，同时把 WebGL 绘制与上层玻璃模糊的
 * 合成压力砍半，避免切页时首帧被上一页的动画抢走主线程/GPU。
 */
const FRAME_MS = 1000 / 30;

export interface BackdropRenderer {
  attach(host: HTMLElement): void;
  detach(): void;
  setTheme(theme: Theme): void;
  setVariant(variant: Variant): void;
}

let cached: BackdropRenderer | null | undefined;

function createRenderer(initialVariant: Variant): BackdropRenderer | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'fluid-backdrop';
  const context =
    canvas.getContext('webgl', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    }) ?? canvas.getContext('experimental-webgl');
  if (!context) return null;
  const gl = context as WebGLRenderingContext;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = {
    res: gl.getUniformLocation(program, 'uRes'),
    time: gl.getUniformLocation(program, 'uTime'),
    light: gl.getUniformLocation(program, 'uLight'),
    power: gl.getUniformLocation(program, 'uPower'),
    base: gl.getUniformLocation(program, 'uBase'),
    deep: gl.getUniformLocation(program, 'uDeep'),
    mid: gl.getUniformLocation(program, 'uMid'),
    warm: gl.getUniformLocation(program, 'uWarm'),
    hot: gl.getUniformLocation(program, 'uHot'),
  };
  let motion = MOTION[initialVariant];
  let cap = PIXEL_CAP[initialVariant];
  const origin = performance.now();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let theme: Theme = 'dark';
  let raf = 0;
  let last = 0;

  const resize = () => {
    // 隐藏页或零尺寸宿主不分配、不重设绘图缓冲区。
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return false;
    const ratio = window.devicePixelRatio || 1;
    let width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    let height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (width * height > cap) {
      const scale = Math.sqrt(cap / (width * height));
      width = Math.max(1, Math.round(width * scale));
      height = Math.max(1, Math.round(height * scale));
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.uniform2f(u.res, width, height);
    return true;
  };

  const draw = (time: number) => {
    const palette = PALETTES[theme];
    gl.uniform1f(u.time, time);
    gl.uniform2f(u.light, motion.light[0], motion.light[1]);
    gl.uniform1f(u.power, motion.power);
    gl.uniform3fv(u.base, palette.base);
    gl.uniform3fv(u.deep, palette.deep);
    gl.uniform3fv(u.mid, palette.mid);
    gl.uniform3fv(u.warm, palette.warm);
    gl.uniform3fv(u.hot, palette.hot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const frame = () => draw(reduced ? 4 : Math.max(0, (performance.now() - origin) / 1000));

  let running = false;

  const loop = (now: number) => {
    if (!running) return;
    raf = window.requestAnimationFrame(loop);
    if (document.hidden) return;
    if (now - last < FRAME_MS) return;
    last = now;
    frame();
  };

  const start = () => {
    if (running || reduced || document.hidden) return;
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
    running = true;
    last = 0;
    raf = window.requestAnimationFrame(loop);
  };

  const onVisibility = () => {
    if (document.hidden) stop();
    else start();
  };

  const stop = () => {
    running = false;
    if (raf !== 0) window.cancelAnimationFrame(raf);
    raf = 0;
  };

  // 页面被 hidden 切走时宿主尺寸变 0：停帧且不改写画布缓冲区，
  // 避免隐藏页继续吃 GPU，也避免来回切换时反复重分配显存。
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (canvas.parentElement === null) return;
          if (canvas.clientWidth === 0 || canvas.clientHeight === 0) {
            stop();
            return;
          }
          if (resize()) {
            frame();
            start();
          }
        });

  return {
    attach(host) {
      if (canvas.parentElement === host) return;
      canvas.remove();
      host.appendChild(canvas);
      observer?.disconnect();
      observer?.observe(canvas);
      document.addEventListener('visibilitychange', onVisibility);
      if (!resize()) return;
      frame();
      start();
    },
    detach() {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
      if (canvas.parentElement) canvas.parentElement.removeChild(canvas);
    },
    setTheme(next) {
      if (theme === next) return;
      theme = next;
      if (canvas.parentElement && canvas.clientWidth > 0) frame();
    },
    setVariant(next) {
      motion = MOTION[next];
      cap = PIXEL_CAP[next];
      if (!canvas.parentElement || !resize()) return;
      frame();
    },
  };
}

/** 全应用只惰性创建一个 canvas、context 与着色器程序；variant 只更新参数。 */
export function getBackdropRenderer(variant: Variant): BackdropRenderer | null {
  if (cached === undefined) cached = createRenderer(variant);
  return cached;
}
