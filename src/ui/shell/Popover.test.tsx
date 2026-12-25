import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { expect, test, vi } from 'vitest';
import { Popover } from './Popover';

function Harness({ onClose, align }: { onClose?: () => void; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  return (
    <div>
      <button type="button">外部按钮</button>
      <div ref={anchorRef}>
        <button type="button" onClick={() => setOpen((value) => !value)}>
          打开浮窗
        </button>
        <Popover
          open={open}
          anchorRef={anchorRef}
          align={align}
          label="测试浮窗"
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        >
          <button type="button">浮窗内按钮</button>
        </Popover>
      </div>
    </div>
  );
}

test('浮窗可由触发按钮开关，点外部或按 Esc 收起，点内部不收起', async () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);

  await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
  expect(screen.getByRole('dialog', { name: '测试浮窗' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '浮窗内按钮' }));
  expect(screen.getByRole('dialog', { name: '测试浮窗' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '外部按钮' }));
  expect(screen.queryByRole('dialog', { name: '测试浮窗' })).not.toBeInTheDocument();
  expect(onClose).toHaveBeenCalledTimes(1);

  await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '测试浮窗' })).not.toBeInTheDocument();
  expect(onClose).toHaveBeenCalledTimes(2);

  await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
  await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
  expect(screen.queryByRole('dialog', { name: '测试浮窗' })).not.toBeInTheDocument();
});

function mockAnchorRect(rect: { left: number; right: number; top: number; bottom: number }) {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({
    left: rect.left,
    right: rect.right,
    top: rect.top,
    bottom: rect.bottom,
    x: rect.left,
    y: rect.top,
    width: rect.right - rect.left,
    height: rect.bottom - rect.top,
    toJSON: () => ({}),
  }));
}

function mockPanelSize(width: number, height: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
}

function mockViewport(width: number, height: number) {
  const widthDescriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  const heightDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
  return () => {
    if (widthDescriptor) Object.defineProperty(window, 'innerWidth', widthDescriptor);
    if (heightDescriptor) Object.defineProperty(window, 'innerHeight', heightDescriptor);
  };
}

test('浮窗挂到 body 并使用 fixed 定位，锚在触发按钮下方且靠右对齐', async () => {
  const restoreViewport = mockViewport(1024, 768);
  const rectSpy = mockAnchorRect({ left: 900, right: 980, top: 100, bottom: 128 });
  mockPanelSize(300, 200);
  try {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
    const dialog = screen.getByRole('dialog', { name: '测试浮窗' });
    expect(dialog.parentElement).toBe(document.body);
    expect(dialog.style.position).toBe('fixed');
    expect(dialog.style.left).toBe('680px');
    expect(dialog.style.top).toBe('134px');
    expect(dialog.style.visibility).toBe('visible');
  } finally {
    rectSpy.mockRestore();
    vi.restoreAllMocks();
    restoreViewport();
  }
});

test('空间不足时向上翻转并限制在视口内，窗口变化时重新定位', async () => {
  const restoreViewport = mockViewport(400, 600);
  const rectSpy = mockAnchorRect({ left: 300, right: 100, top: 500, bottom: 528 });
  mockPanelSize(300, 300);
  try {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
    const dialog = screen.getByRole('dialog', { name: '测试浮窗' });
    // 右侧放不下，左边界收口到 8px；下方放不下，翻到按钮上方。
    expect(dialog.style.left).toBe('8px');
    expect(dialog.style.top).toBe('194px');

    rectSpy.mockRestore();
    mockAnchorRect({ left: 100, right: 180, top: 40, bottom: 68 });
    await act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(dialog.style.left).toBe('8px');
    expect(dialog.style.top).toBe('74px');
  } finally {
    rectSpy.mockRestore();
    vi.restoreAllMocks();
    restoreViewport();
  }
});

test('面板上下都放不下时贴边收口，内容尺寸变化通过 ResizeObserver 重新定位', async () => {
  const restoreViewport = mockViewport(400, 300);
  const rectSpy = mockAnchorRect({ left: 100, right: 180, top: 100, bottom: 128 });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
  const heightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
  const observed: Element[] = [];
  let notify: ResizeObserverCallback | null = null;
  let disconnected = false;
  class FakeResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      notify = callback;
    }
    observe(target: Element) {
      observed.push(target);
    }
    unobserve() {}
    disconnect() {
      disconnected = true;
    }
  }
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  try {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
    const dialog = screen.getByRole('dialog', { name: '测试浮窗' });
    expect(observed).toHaveLength(2);
    expect(dialog.style.top).toBe('8px');
    expect(dialog.style.left).toBe('8px');

    rectSpy.mockRestore();
    mockAnchorRect({ left: 100, right: 180, top: 200, bottom: 228 });
    heightSpy.mockReturnValue(150);
    await act(() => {
      notify?.([], {} as ResizeObserver);
    });
    expect(dialog.style.top).toBe('44px');

    await userEvent.click(screen.getByRole('button', { name: '外部按钮' }));
    expect(disconnected).toBe(true);
  } finally {
    rectSpy.mockRestore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    restoreViewport();
  }
});

test('左对齐贴触发区左缘，重复定位保持稳定', async () => {
  const restoreViewport = mockViewport(1024, 768);
  const rectSpy = mockAnchorRect({ left: 100, right: 180, top: 40, bottom: 68 });
  mockPanelSize(300, 100);
  try {
    render(<Harness align="left" />);
    await userEvent.click(screen.getByRole('button', { name: '打开浮窗' }));
    const dialog = screen.getByRole('dialog', { name: '测试浮窗' });
    expect(dialog.style.left).toBe('100px');
    expect(dialog.style.top).toBe('74px');

    await act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(dialog.style.left).toBe('100px');
    expect(dialog.style.top).toBe('74px');
  } finally {
    rectSpy.mockRestore();
    vi.restoreAllMocks();
    restoreViewport();
  }
});
