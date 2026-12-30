/** 零依赖 W3C WebDriver HTTP 客户端：面向 tauri-driver（默认 127.0.0.1:4444）。 */
const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class WebDriverClient {
  constructor(baseUrl, sessionId) {
    this.baseUrl = baseUrl;
    this.sessionId = sessionId;
  }

  path(suffix) {
    return `/session/${this.sessionId}${suffix}`;
  }

  async request(method, path, body, timeoutMs = 30_000) {
    // 单条 WebDriver 命令必须有超时：驱动/应用卡死时不能把整个 CI 步拖到 6 小时。
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    let parsed;
    try {
      parsed = text === '' ? {} : JSON.parse(text);
    } catch {
      throw new Error(`WebDriver ${method} ${path} 返回非 JSON（${response.status}）：${text}`);
    }
    const value = parsed.value;
    if (!response.ok) {
      const detail = value && typeof value === 'object' ? `${value.error}: ${value.message}` : text;
      throw new Error(`WebDriver ${method} ${path} 失败（${response.status}）：${detail}`);
    }
    if (value && typeof value === 'object' && typeof value.error === 'string') {
      throw new Error(`WebDriver ${method} ${path} ${value.error}: ${value.message}`);
    }
    return value;
  }

  async findElement(testId) {
    const value = await this.request('POST', this.path('/element'), {
      using: 'css selector',
      value: `[data-testid="${testId}"]`,
    });
    return value?.[ELEMENT_KEY];
  }

  /**
   * 直接读 DOM 文本：WebKitWebDriver 的 Get Element Text 对 overflow:hidden + 省略号裁剪的
   * 元素（如 staging-title / note-row）会返回空串，改走 textContent 避免假阴性。
   */
  async textOf(testId) {
    const text = await this.execute(
      `const el = document.querySelector('[data-testid="' + arguments[0] + '"]');
       if (!el) return null;
       return (el.textContent || '').trim();`,
      [testId],
    );
    return text === null || text === undefined ? '' : String(text);
  }

  async clickElement(elementId) {
    await this.request('POST', this.path(`/element/${elementId}/click`), {});
  }

  async click(testId) {
    await this.waitForElement(testId, 30_000);
    const elementId = await this.findElement(testId);
    await this.clickElement(elementId);
  }

  /**
   * 绕过键盘事件直接写入受控输入框（CJK 文本在 WebKitWebDriver 下经 sendKeys 不稳）。
   * 原生 input/textarea 走原型上的 value setter；contenteditable 编辑器（问答输入框，CL-368）写 textContent
   * 并把选区落到末尾后派发 input 事件，等价一次完整输入（CL-372）。
   */
  async fill(testId, text) {
    const elementId = await this.waitForElement(testId, 15_000);
    await this.clickElement(elementId);
    const ok = await this.execute(
      `const el = document.querySelector('[data-testid="' + arguments[0] + '"]');
       if (!el) return false;
       if (el.isContentEditable) {
         el.focus();
         el.textContent = arguments[1];
         const range = document.createRange();
         range.selectNodeContents(el);
         range.collapse(false);
         const selection = window.getSelection();
         if (selection) {
           selection.removeAllRanges();
           selection.addRange(range);
         }
         const event =
           typeof InputEvent === 'function'
             ? new InputEvent('input', { bubbles: true, inputType: 'insertText', data: arguments[1] })
             : new Event('input', { bubbles: true });
         el.dispatchEvent(event);
         return true;
       }
       const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
       const desc = Object.getOwnPropertyDescriptor(proto, 'value');
       if (!desc || typeof desc.set !== 'function') return false;
       desc.set.call(el, arguments[1]);
       el.dispatchEvent(new Event('input', { bubbles: true }));
       return true;`,
      [testId, text],
    );
    if (ok !== true) throw new Error(`写入输入框 [data-testid="${testId}"] 失败`);
  }

  async execute(script, args = []) {
    return this.request('POST', this.path('/execute/sync'), { script, args });
  }

  async executeAsync(script, args = []) {
    return this.request('POST', this.path('/execute/async'), { script, args });
  }

  async isDisabled(testId) {
    const disabled = await this.execute(
      `const el = document.querySelector('[data-testid="' + arguments[0] + '"]'); return el ? Boolean(el.disabled) : true;`,
      [testId],
    );
    return Boolean(disabled);
  }

  async waitForElement(testId, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    let lastError = '';
    while (Date.now() < deadline) {
      try {
        const elementId = await this.findElement(testId);
        if (elementId) return elementId;
        lastError = '元素未返回 id';
      } catch (error) {
        lastError = String(error);
      }
      await sleep(200);
    }
    throw new Error(`等待元素 [data-testid="${testId}"] 超时（${timeoutMs}ms）：${lastError}`);
  }

  async waitForText(testId, needle, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    let lastText = '';
    while (Date.now() < deadline) {
      try {
        lastText = await this.textOf(testId);
        if (lastText.includes(needle)) return lastText;
      } catch (error) {
        lastText = String(error);
      }
      await sleep(200);
    }
    throw new Error(
      `等待 [data-testid="${testId}"] 文本包含「${needle}」超时（${timeoutMs}ms）；实际：${lastText}`,
    );
  }

  async waitForEnabled(testId, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (!(await this.isDisabled(testId))) return;
      } catch {
        // 元素尚未渲染，继续等待。
      }
      await sleep(200);
    }
    throw new Error(`等待 [data-testid="${testId}"] 可点击超时（${timeoutMs}ms）`);
  }

  async waitForCondition(script, args, timeoutMs, label) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.execute(script, args)) return;
      } catch {
        // 页面尚未就绪，继续等待。
      }
      await sleep(200);
    }
    throw new Error(`等待条件「${label}」超时（${timeoutMs}ms）`);
  }

  async screenshot() {
    const base64 = await this.request('GET', this.path('/screenshot'));
    return typeof base64 === 'string' ? Buffer.from(base64, 'base64') : null;
  }

  async close() {
    try {
      await this.request('DELETE', this.path(''));
    } catch {
      // 会话已失效或应用已退出时忽略。
    }
  }
}

export async function waitForDriver(baseUrl, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/status`, {
        signal: AbortSignal.timeout(2_000),
      });
      if (response.ok) return;
    } catch {
      // tauri-driver 尚未监听，继续等待。
    }
    await sleep(250);
  }
  throw new Error(`tauri-driver 未在 ${timeoutMs}ms 内就绪：${baseUrl}`);
}

export async function createSession(baseUrl, binary, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          capabilities: {
            alwaysMatch: {
              'tauri:options': { application: binary },
            },
          },
        }),
        // 创建会话要拉起整个应用：CI 实测冷启动到会话就绪约 30～33 秒，单次给 90 秒留足余量，
        // 但绝不能无限等（超时后按 deadline 重试或失败）。
        signal: AbortSignal.timeout(90_000),
      });
      const text = await response.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        lastError = new Error(`创建会话返回非 JSON（${response.status}）：${text}`);
        await sleep(500);
        continue;
      }
      const value = parsed.value;
      const sessionId = value?.sessionId ?? parsed.sessionId;
      if (response.ok && sessionId && !value?.error) {
        const client = new WebDriverClient(baseUrl, sessionId);
        try {
          await client.request('POST', client.path('/timeouts'), {
            script: 30_000,
            pageLoad: 60_000,
            implicit: 0,
          });
        } catch {
          // 个别驱动不支持 /timeouts 时忽略，后续显式轮询仍生效。
        }
        return client;
      }
      lastError = new Error(
        `创建 WebDriver 会话失败（${response.status}）：${
          value && typeof value === 'object' ? `${value.error}: ${value.message}` : text
        }`,
      );
    } catch (error) {
      lastError = error;
    }
    await sleep(1_000);
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
