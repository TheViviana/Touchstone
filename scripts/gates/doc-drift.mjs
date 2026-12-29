/** 文档与实现之间的语义漂移校验：风格令牌对照 tokens.css、更新器公钥对照 tauri.conf.json。 */

const STYLE_TOKEN_NAMES = ['--gap', '--r-card', '--r-inner', '--r-ctl', '--ctl-h'];

/** 取出第一段 `:root { ... }` 的声明体：文档令牌片段与 tokens.css 的浅色根块都靠它解析。 */
function firstRootBlock(css) {
  const start = css.indexOf(':root');
  if (start === -1) return '';
  const open = css.indexOf('{', start);
  if (open === -1) return '';
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return '';
}

function customProp(block, name) {
  const match = new RegExp(`(?:^|[\\s;])${name}\\s*:\\s*([^;]+);`).exec(block);
  return match ? match[1].trim() : null;
}

/** 界面风格文档的令牌片段必须与 src/styles/tokens.css 的浅色 :root 一致，防止规范与实现各自漂移。 */
export function checkStyleTokens(styleDocText, tokensCssText) {
  const docBlock = firstRootBlock(String(styleDocText ?? ''));
  const cssBlock = firstRootBlock(String(tokensCssText ?? ''));
  const violations = [];
  for (const name of STYLE_TOKEN_NAMES) {
    const docValue = customProp(docBlock, name);
    const cssValue = customProp(cssBlock, name);
    if (docValue === null || cssValue === null) {
      violations.push({ token: name, reason: 'STYLE_TOKEN_MISSING' });
    } else if (docValue !== cssValue) {
      violations.push({ token: name, reason: 'STYLE_TOKEN_DRIFT', doc: docValue, css: cssValue });
    }
  }
  return violations;
}

/** 更新器公钥与当前状态文档的漂移：配置必须是真实公钥，当前状态文档不得再写占位公钥。 */
export function checkUpdaterPubkeyState(config, docs) {
  const violations = [];
  const pubkey = String(config?.plugins?.updater?.pubkey ?? '');
  if (pubkey.trim().length < 64 || /占位|placeholder|example|todo/i.test(pubkey)) {
    violations.push({ reason: 'UPDATER_PUBKEY_PLACEHOLDER' });
    return violations;
  }
  for (const doc of docs) {
    if (/占位公钥/.test(String(doc.text ?? ''))) {
      violations.push({ reason: 'DOC_STALE_UPDATER_PUBKEY', path: doc.path });
    }
  }
  return violations;
}
