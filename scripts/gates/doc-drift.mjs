/** 文档与实现之间的语义漂移校验：风格令牌对照 tokens.css、更新器公钥对照 tauri.conf.json，以及发布说明表达规范。 */

const STYLE_TOKEN_NAMES = ['--gap', '--r-card', '--r-inner', '--r-ctl', '--ctl-h'];
const GENERATOR_KEYS = ['ContentProducer', 'ProduceID', 'ReservedCode', 'AIGC'];
const GENERATOR_FOOTER = ['内容由AI生成', 'AI生成，仅供参考'];
const RELEASE_TEMPLATE_SECTIONS = [
  '## 新增',
  '## 改进',
  '## 修复',
  '## 本次实测范围',
  '## 已知问题',
  '## 未验证',
];
const RELEASE_TEMPLATE_GATE_ANCHORS = ['提交', 'SHA-256', 'src-tauri/target/release/bundle/'];
const CHANGELOG_RETENTION_STATEMENT = '不代表重新执行过';

/** 生成器元数据与生成声明脚注不属于仓库事实，出现在任意 Markdown 头部或正文都拦截。 */
export function checkDocPurity(files) {
  const violations = [];
  for (const file of files) {
    const head = file.text.split('\n').slice(0, 20).join('\n');
    if (GENERATOR_KEYS.some((key) => new RegExp(`^${key}\\s*:`, 'm').test(head))) {
      violations.push({ path: file.path, reason: 'generator-metadata' });
      continue;
    }
    if (GENERATOR_FOOTER.some((marker) => file.text.includes(marker))) {
      violations.push({ path: file.path, reason: 'generator-footer' });
    }
  }
  return violations;
}

/**
 * 发布说明模板必须保留六节表达结构与发布门禁要求的提交号、SHA-256、产物路径；
 * ChangeLog 顶部必须保留「按当时记录保留、不代表重新执行过测试」的声明。
 */
export function checkReleaseNotesConventions(templateText, changelogText) {
  const violations = [];
  const template = templateText == null ? '' : String(templateText);
  if (template.trim().length === 0) {
    violations.push({ reason: 'RELEASE_NOTES_TEMPLATE_MISSING' });
  } else {
    const missing = [...RELEASE_TEMPLATE_SECTIONS, ...RELEASE_TEMPLATE_GATE_ANCHORS].filter(
      (token) => !template.includes(token),
    );
    if (missing.length > 0) {
      violations.push({ reason: 'RELEASE_NOTES_TEMPLATE_INCOMPLETE', detail: missing.join('、') });
    }
  }
  if (!String(changelogText ?? '').includes(CHANGELOG_RETENTION_STATEMENT)) {
    violations.push({ reason: 'CHANGELOG_RETENTION_STATEMENT_MISSING' });
  }
  return violations;
}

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
