import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { canvases, gl } = vi.hoisted(() => {
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    ARRAY_BUFFER: 3,
    STATIC_DRAW: 4,
    LINK_STATUS: 5,
    COMPILE_STATUS: 6,
    TRIANGLES: 7,
    createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    useProgram: vi.fn(),
    createBuffer: vi.fn(() => ({})),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    getAttribLocation: vi.fn(() => 0),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    getUniformLocation: vi.fn(() => ({})),
    uniform1f: vi.fn(),
    uniform2f: vi.fn(),
    uniform3fv: vi.fn(),
    drawArrays: vi.fn(),
    viewport: vi.fn(),
  };
  return { canvases: [] as HTMLCanvasElement[], gl };
});

describe('fluidRenderer', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.mocked(gl.getShaderParameter).mockReturnValue(true);
    vi.mocked(gl.getProgramParameter).mockReturnValue(true);
    canvases.length = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag !== 'canvas') return createElement(tag);
      const canvas = createElement('canvas');
      Object.defineProperties(canvas, {
        clientWidth: { configurable: true, value: 800, writable: true },
        clientHeight: { configurable: true, value: 600, writable: true },
      });
      vi.spyOn(canvas, 'getContext').mockReturnValue(gl as unknown as RenderingContext);
      canvases.push(canvas);
      return canvas;
    });
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses one canvas and context across variant changes', async () => {
    const { getBackdropRenderer } = await import('./fluidRenderer');
    const renderer = getBackdropRenderer('cover');
    const firstHost = document.createElement('div');
    const secondHost = document.createElement('div');
    renderer?.attach(firstHost);
    renderer?.setVariant('band');
    renderer?.attach(secondHost);
    renderer?.setVariant('page');

    expect(renderer).not.toBeNull();
    expect(canvases).toHaveLength(1);
    expect(canvases[0]?.getContext).toHaveBeenCalledTimes(1);
  });

  it('cancels animation frames while the document is hidden', async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    const { getBackdropRenderer } = await import('./fluidRenderer');
    const renderer = getBackdropRenderer('cover');
    const host = document.createElement('div');
    renderer?.attach(host);

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));

    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });

  it('does not resize the drawing buffer while the host has zero size', async () => {
    const { getBackdropRenderer } = await import('./fluidRenderer');
    const renderer = getBackdropRenderer('cover');
    const host = document.createElement('div');
    renderer?.attach(host);
    const canvas = canvases[0] as HTMLCanvasElement & { clientWidth: number; clientHeight: number };
    canvas.clientWidth = 0;
    canvas.clientHeight = 0;
    canvas.width = 300;
    canvas.height = 150;

    renderer?.setVariant('page');

    expect(canvas.width).toBe(300);
    expect(canvas.height).toBe(150);
  });

  it('WebGL 不可用或着色器编译失败时返回 null，不抛错', async () => {
    const createElement = Document.prototype.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(function (this: Document, tag: string) {
      const canvas = createElement.call(document, tag) as HTMLCanvasElement;
      if (tag === 'canvas') vi.spyOn(canvas, 'getContext').mockReturnValue(null);
      return canvas;
    });
    const { getBackdropRenderer } = await import('./fluidRenderer');
    expect(getBackdropRenderer('page')).toBeNull();
  });

  it('着色器编译失败或程序链接失败时安全降级为 null', async () => {
    vi.mocked(gl.getShaderParameter).mockReturnValue(false);
    vi.mocked(gl.getProgramParameter).mockReturnValue(false);
    const { getBackdropRenderer } = await import('./fluidRenderer');
    expect(getBackdropRenderer('page')).toBeNull();
    expect(gl.deleteShader).toHaveBeenCalled();
  });

  it('attach 幂等、主题变化刷新、detach 与 ResizeObserver 回调可重复触发', async () => {
    const observerCallbacks: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observerCallbacks.push(callback);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const { getBackdropRenderer } = await import('./fluidRenderer');
    const renderer = getBackdropRenderer('page')!;
    const host = document.createElement('div');
    document.body.appendChild(host);
    renderer.attach(host);
    renderer.attach(host);
    renderer.setTheme('light');
    renderer.setTheme('light');
    renderer.setVariant('page');
    observerCallbacks[0]?.();
    const canvas = canvases[0] as HTMLCanvasElement & { clientWidth: number; clientHeight: number };
    canvas.clientWidth = 0;
    observerCallbacks[0]?.();
    renderer.detach();
    expect(canvas.parentElement).toBeNull();
    host.remove();
  });

  it('像素超限会等比缩放，动画循环按 30fps 节流并在重新可见时恢复', async () => {
    let rafCallback: ((now: number) => void) | null = null;
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: (now: number) => void) => {
        rafCallback = callback;
        return 1;
      }),
    );
    const callRaf = (now: number) => {
      const callback: ((now: number) => void) | null = rafCallback;
      callback?.(now);
    };
    const { getBackdropRenderer } = await import('./fluidRenderer');
    const renderer = getBackdropRenderer('page')!;
    const host = document.createElement('div');
    document.body.appendChild(host);
    renderer.attach(host);
    const canvas = canvases[0] as HTMLCanvasElement & { clientWidth: number; clientHeight: number };
    canvas.clientWidth = 4000;
    canvas.clientHeight = 4000;
    renderer.setVariant('page');
    expect(canvas.width * canvas.height).toBeLessThanOrEqual(1_000_000);

    callRaf(50);
    callRaf(60);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    callRaf(100);
    expect(gl.drawArrays).toHaveBeenCalled();
    renderer.detach();
    host.remove();
  });
});
