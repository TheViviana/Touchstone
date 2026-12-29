import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkStyleTokens, checkUpdaterPubkeyState } from './doc-drift.mjs';

const GENERATOR_KEYS = ['ContentProducer', 'ProduceID', 'ReservedCode', 'AIGC'];
const GENERATOR_FOOTER = ['内容由AI生成', 'AI生成，仅供参考'];
const CONFIG = JSON.parse(
  readFileSync(new URL('../../config/quality-gates.json', import.meta.url), 'utf8'),
);

export function checkThresholdText(text, config = CONFIG) {
  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
  const expected = [
    ['fileSizeMaxLines', String(config.fileSizeMaxLines)],
    ['jsTotalGzip', mb(config.bundle.jsTotalGzipBytes)],
    ['cssTotalGzip', kb(config.bundle.cssTotalGzipBytes)],
    ['jsChunkGzip', kb(config.bundle.jsChunkGzipBytes)],
    ['coverageKernelServicesMinPct', `${config.coverage.kernelServicesMinPct}%`],
    ['coverageOverallMinPct', `${config.coverage.overallMinPct}%`],
    ['coverageBranchMinPct', `分支 ≥ ${config.coverage.branchMinPct}%`],
    ['coverageMaxDropPoints', String(config.coverage.maxDropPoints)],
    ['cleaningFidelityMinChars', String(config.cleaning.fidelityMinChars)],
    ['cleaningFidelityMinCharsPdf', String(config.cleaning.fidelityMinCharsPdf)],
    ['cleaningCleanMinChars', String(config.cleaning.cleanMinChars)],
    ['cleaningCleanMinLinks', String(config.cleaning.cleanMinLinks)],
    ['cleaningCleanMinFootnotes', String(config.cleaning.cleanMinFootnotes)],
    ['cleaningStructureConfirmMinRatio', String(config.cleaning.structureConfirmMinRatio)],
    ['ragRetrievalMin', String(config.rag.retrievalMin)],
    ['ragItems', String(config.rag.items)],
    ['ragAnswerMin', `答案组满足率 ≥ ${config.rag.answerMin}`],
    ['ragCitationHitMin', `引用命中率 ≥ ${config.rag.citationHitMin}`],
    ['publishTimeoutSeconds', String(config.publishTimeoutSeconds)],
  ];
  if (config.perf) {
    expected.push(
      ['perfColdStartMs', `启动 ≤ ${config.perf.coldStartMs} ms`],
      ['perfFirstPaintMs', `首屏渲染 ≤ ${config.perf.firstPaintMs} ms`],
      ['perfIndexLoadMs', `索引加载 ≤ ${config.perf.indexLoad100kMs} ms`],
      ['perfRetrievalP95Ms', `检索 p95 ≤ ${config.perf.retrievalP95_100kMs} ms`],
    );
  }
  return expected.filter(([, token]) => !text.includes(token)).map(([name]) => name);
}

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

/** 证据评审（docs/reviews/*.md）是 03-COMMITS.md §四明确保留的关键文档，
 *  必须在 00-INDEX 单独登记，否则新增评审会从文档地图里静默漏登。 */
export function checkIndexRegistration(indexText, reviewFiles) {
  const text = String(indexText ?? '');
  const missing = [];
  for (const file of reviewFiles) {
    const name = file.split('/').pop();
    if (name && !text.includes(name)) missing.push({ path: file });
  }
  return missing;
}

function collectReviewFiles(root) {
  const dir = join(root, 'docs', 'reviews');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .map((name) => relative(root, join(dir, name)).replaceAll('\\', '/'));
}

export function checkLayerPlaceholders(docsText, layers) {
  const violations = [];
  for (const layer of layers) {
    const row = docsText
      .split('\n')
      .find((line) => new RegExp(`^\\|\\s*${layer.name}\\s*\\|`).test(line));
    if (!row) continue;
    const code = layer.text.replace(/\/\/.*$/gm, '').replace(/\s+/g, '');
    if (code === 'export{};' && !/预留|占位/.test(row)) {
      violations.push({ layer: layer.name, reason: 'placeholder-undocumented' });
    }
  }
  return violations;
}

const DELIVERY_SECTIONS = ['8.1', '8.2', '8.3', '8.4'];
/** 只有像路径的 token 才是交付物；`fidelity` 这类能力名不参与存在性校验。 */
const PATH_TOKEN = /\/|\.(?:ts|tsx|js|mjs|cjs|json|css|md|yml|yaml|toml|sql|rs)$/;

export function deliverySections(promptText) {
  const lines = String(promptText).split('\n');
  const sections = [];
  let current = null;
  for (const line of lines) {
    const heading = /^###\s+(8\.[1-9])(?:\s|$)/.exec(line);
    if (heading) {
      current = DELIVERY_SECTIONS.includes(heading[1]) ? { section: heading[1], lines: [] } : null;
      if (current) sections.push(current);
      continue;
    }
    if (/^#{2,3}\s/.test(line)) {
      current = null;
      continue;
    }
    if (current) current.lines.push(line);
  }
  return sections;
}

export function deliveryTokens(promptText) {
  return deliverySections(promptText).flatMap((section) => expandTokens(section.lines.join('\n')));
}

/** 支持 `src/{kernel,ports}/index.ts` 这类集合写法：展开成单值逐个校验，避免整条被过滤跳过。 */
function expandTokens(text) {
  return [...text.matchAll(/`([^`]+)`/g)]
    .map((match) => match[1].trim())
    .flatMap((token) => expandBraces(token));
}

function expandBraces(token) {
  const match = /\{([^{}]+)\}/.exec(token);
  if (!match) return [token];
  return match[1].split(',').flatMap((part) => expandBraces(token.replace(match[0], part.trim())));
}

/** 各段交付项总数（以 Prompt.md 的登记表为准），用于"已绑 + 待绑 = 总数"的守恒校验。 */
export const DELIVERY_SECTION_TOTALS = { 8.4: 8 };

const PENDING_ROW =
  /^\|\s*\d+\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|\s*$/;
const PENDING_ROW_V4 = /^\|\s*\d+\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*$/;

function deliveryRows(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const match = PENDING_ROW.exec(trimmed);
    if (match) {
      rows.push({ item: match[1], status: match[2], path: match[3], exports: match[4] });
      continue;
    }
    const legacy = PENDING_ROW_V4.exec(trimmed);
    if (legacy) {
      rows.push({ item: legacy[1], status: legacy[2], path: legacy[3], exports: '' });
    }
  }
  return rows;
}

export function summarizeDelivery(promptText, exists = existsSync) {
  return deliverySections(promptText).map(({ section, lines }) => {
    const text = lines.join('\n');
    const tokens = expandTokens(text).filter(
      (token) => PATH_TOKEN.test(token) && !token.includes('*'),
    );
    const missing = tokens.filter((token) => !exists(token));
    const rows = deliveryRows(text);
    const paths = rows
      .filter((row) => row.status === '已绑')
      .flatMap((row) => [...row.path.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim()));
    return {
      section,
      tokens: tokens.length,
      missing: missing.length,
      bound: rows.filter((row) => row.status === '已绑').length,
      pending: rows.filter((row) => row.status === '待绑').length,
      expected: DELIVERY_SECTION_TOTALS[section] ?? null,
      paths,
    };
  });
}

export function checkDeliveryAccounting(promptText) {
  return summarizeDelivery(promptText, () => true)
    .filter((item) => item.tokens === 0 && item.bound + item.pending === 0)
    .map((item) => ({ section: item.section, reason: 'NO_DELIVERABLE_ACCOUNTING' }));
}

/**
 * 已绑 + 待绑必须等于登记总数；已绑行必须有可达路径、待绑行不得偷填路径；
 * 绑到 `scripts/` 的交付项必须真的被某个 package.json 脚本调用；
 * 绑到源码的行必须导出登记表「必备导出」列声明的符号（防止把 App.tsx 绑到"回滚"）。
 */
export function checkPendingBindings(
  promptText,
  exists = existsSync,
  scriptCommands = [],
  readText = () => '',
) {
  const violations = [];
  const isSource = (token) => token.startsWith('src/') || token.startsWith('src-tauri/src/');
  for (const { section, lines } of deliverySections(promptText)) {
    const text = lines.join('\n');
    const rows = deliveryRows(text);
    if (rows.length === 0) continue;
    const expected = DELIVERY_SECTION_TOTALS[section];
    for (const row of rows) {
      if (row.status !== '已绑' && row.status !== '待绑') {
        violations.push({ section, reason: 'DELIVERY_STATUS_INVALID', item: row.item });
        continue;
      }
      const tokens = [...row.path.matchAll(/`([^`]+)`/g)].map((match) => match[1].trim());
      if (row.status === '已绑') {
        if (tokens.length === 0 || !tokens.every((token) => exists(token))) {
          violations.push({ section, reason: 'BOUND_PATH_MISSING', item: row.item });
          continue;
        }
        const script = tokens.find((token) => token.startsWith('scripts/'));
        if (script && !scriptCommands.some((command) => command.includes(script))) {
          violations.push({ section, reason: 'BOUND_SCRIPT_UNWIRED', item: row.item });
        }
        const declared = [...String(row.exports ?? '').matchAll(/`([^`]+)`/g)].map((match) =>
          match[1].trim(),
        );
        const testToken = tokens.find(
          (token) => token.startsWith('tests/') || /\.(?:spec|test)\.tsx?$/.test(token),
        );
        if (testToken) {
          const body = readText(testToken);
          if (!/\btest\s*\(/.test(body) || !/\bexpect\s*\(/.test(body)) {
            violations.push({ section, reason: 'BOUND_TEST_UNASSERTED', item: row.item });
          }
        }
        if (declared.length === 0) {
          if (tokens.some(isSource)) {
            violations.push({ section, reason: 'EXPORT_DECLARATION_MISSING', item: row.item });
          }
          continue;
        }
        const source = tokens.map((token) => readText(token)).join('\n');
        const exported = new Set(exportedNames(source));
        const missingSymbol = declared.find((name) => !exported.has(name));
        if (missingSymbol) {
          violations.push({
            section,
            reason: 'BOUND_SYMBOL_MISSING',
            item: `${row.item} ${missingSymbol}`,
          });
        }
      } else if (tokens.length > 0) {
        violations.push({ section, reason: 'PENDING_HAS_PATH', item: row.item });
      }
    }
    if (expected !== undefined) {
      const accounted = rows.filter((row) => row.status === '已绑' || row.status === '待绑').length;
      if (accounted !== expected) {
        violations.push({
          section,
          reason: 'DELIVERY_TOTAL_MISMATCH',
          item: `accounted=${accounted} expected=${expected}`,
        });
      }
    }
  }
  return violations;
}

const SOURCE_TOKEN = /\.(?:ts|tsx|rs)$/;

/**
 * 解析真实导出名，避免"用过 ≠ 导出"的误判：
 * TS 支持 `export function|const|class…`、`export default function X`、`export { a as b }`；
 * Rust 支持 `pub fn|struct|enum|trait|const|static|type`。
 */
export function exportedNames(text) {
  const names = new Set();
  const source = String(text ?? '');
  for (const match of source.matchAll(
    /^export\s+(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(
    /^export\s+default\s+(?:async\s+)?(?:function|class)\s+([A-Za-z_$][\w$]*)/gm,
  )) {
    names.add(match[1]);
  }
  for (const match of source.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm)) {
    for (const part of match[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/)
        .pop()
        ?.trim();
      if (name && /^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  for (const match of source.matchAll(
    /\bpub\s+(?:async\s+)?(?:fn|struct|enum|trait|const|static|type)\s+([A-Za-z_][\w]*)/g,
  )) {
    names.add(match[1]);
  }
  return [...names];
}

/**
 * 交付项不止"文件在"，还要有导出面与测试：源码必须导出符号并有同名测试文件
 * （Rust 用内联 `#[cfg(test)]`）。判据写成确定规则，避免"符号名"靠猜。
 */
export function checkDeliveryBindings(
  promptText,
  { exists = existsSync, readText = () => '' } = {},
) {
  const violations = [];
  for (const token of deliveryTokens(promptText)) {
    if (!SOURCE_TOKEN.test(token) || /[*?{}]/.test(token)) continue;
    // 只约束源码交付物；根目录的构建配置（如 vite.config.ts）不属于可测模块。
    if (!token.startsWith('src/') && !token.startsWith('src-tauri/src/')) continue;
    if (token.endsWith('.rs')) {
      if (!/#\[cfg\(test\)\]|#\[test\]/.test(readText(token))) {
        violations.push({ token, reason: 'NO_INLINE_TESTS' });
      }
      continue;
    }
    const source = readText(token);
    const names = exportedNames(source);
    const reexports = /^export\s+(?:type\s+)?(?:\*|\{)/m.test(source);
    if (names.length === 0 && !reexports) {
      violations.push({ token, reason: 'NO_EXPORT' });
      continue;
    }
    // 层级 barrel（`index.ts`）与纯再导出文件由使用方的测试间接覆盖，不要求同名测试与符号引用。
    if (/\/index\.tsx?$/.test(token) || names.length === 0) continue;
    const stem = token.replace(/\.[^.]+$/, '');
    const testPaths = ['.test.ts', '.test.tsx']
      .map((suffix) => `${stem}${suffix}`)
      .filter((path) => exists(path));
    if (testPaths.length === 0) {
      violations.push({ token, reason: 'NO_SIBLING_TEST' });
      continue;
    }
    const testText = testPaths.map((path) => readText(path)).join('\n');
    if (!names.some((name) => new RegExp(`\\b${name}\\b`).test(testText))) {
      violations.push({ token, reason: 'NO_EXPORT_IN_TEST' });
    }
  }
  return violations;
}

export function checkDeliveryArtifacts(promptText, exists = existsSync) {
  const missing = [];
  for (const token of deliveryTokens(promptText)) {
    // 目录 token（结尾带 `/`）同样按存在性校验：不再默默跳过。
    if (!token || !PATH_TOKEN.test(token) || token.includes('*')) continue;
    if (!exists(token)) missing.push(token);
  }
  return missing;
}

export function checkDocReferences(root) {
  const missing = [];
  for (const file of collectMarkdown(root)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\]\((?!https?:\/\/|#|mailto:|computer:\/\/)([^)]+)\)/g)) {
      const target = match[1].split('#')[0].trim();
      if (!target) continue;
      const resolved = normalize(join(dirname(file), target));
      if (!existsSync(resolved)) {
        missing.push({ path: relative(root, file), target });
      }
    }
  }
  return missing;
}

function collectMarkdown(root) {
  const results = [];
  walk(root, root, results, 0);
  return results;
}

function walk(dir, root, results, depth) {
  if (depth > 5) return;
  let stat;
  try {
    stat = statSync(dir);
  } catch {
    return;
  }
  if (!stat.isDirectory()) return;
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', 'coverage'].includes(name)) continue;
    const full = join(dir, name);
    const entry = statSync(full);
    if (entry.isDirectory()) {
      walk(full, root, results, depth + 1);
    } else if (name.endsWith('.md')) {
      results.push(full);
    }
  }
}

export function checkDocs(root) {
  const files = collectMarkdown(root).map((file) => ({
    path: relative(root, file),
    text: readFileSync(file, 'utf8'),
  }));
  const specPath = join(root, 'Prompt.md');
  const specText = existsSync(specPath) ? readFileSync(specPath, 'utf8') : null;
  const thresholds = specText !== null ? checkThresholdText(specText) : ['Prompt.md missing'];
  const artifacts =
    specText !== null
      ? checkDeliveryArtifacts(specText, (token) => existsSync(join(root, token)))
      : [];
  const bindings =
    specText !== null
      ? checkDeliveryBindings(specText, {
          exists: (token) => existsSync(join(root, token)),
          readText: (token) => {
            try {
              return readFileSync(join(root, token), 'utf8');
            } catch {
              return '';
            }
          },
        })
      : [];
  const modulesPath = join(root, 'docs/02-MODULES.md');
  const modulesText = existsSync(modulesPath) ? readFileSync(modulesPath, 'utf8') : '';
  const layers = ['kernel', 'ports', 'adapters', 'services', 'ui', 'theme']
    .map((name) => {
      const indexPath = join(root, 'src', name, 'index.ts');
      return existsSync(indexPath) ? { name, text: readFileSync(indexPath, 'utf8') } : null;
    })
    .filter(Boolean);
  const indexPath = join(root, 'docs/00-INDEX.md');
  const indexText = existsSync(indexPath) ? readFileSync(indexPath, 'utf8') : '';
  const styleDocPath = join(root, 'docs/09-UI-STYLE-PROMPT.md');
  const tokensCssPath = join(root, 'src/styles/tokens.css');
  const styleTokens =
    existsSync(styleDocPath) && existsSync(tokensCssPath)
      ? checkStyleTokens(readFileSync(styleDocPath, 'utf8'), readFileSync(tokensCssPath, 'utf8'))
      : [];
  const updaterConfig = readJsonFor(root)('src-tauri/tauri.conf.json');
  const updaterDocs = ['docs/07-RELEASE.md', 'docs/10-TROUBLESHOOTING.md']
    .filter((path) => existsSync(join(root, path)))
    .map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
  return {
    missing: checkDocReferences(root),
    impure: checkDocPurity(files),
    thresholds,
    artifacts,
    bindings,
    sections:
      specText !== null
        ? summarizeDelivery(specText, (token) => existsSync(join(root, token)))
        : [],
    accounting: specText !== null ? checkDeliveryAccounting(specText) : [],
    pending:
      specText !== null
        ? checkPendingBindings(specText, existsFor(root), scriptCommands(root), readTextFor(root))
        : [],
    layers: checkLayerPlaceholders(modulesText, layers),
    unindexed: checkIndexRegistration(indexText, collectReviewFiles(root)),
    styleTokens,
    pubkey: checkUpdaterPubkeyState(updaterConfig, updaterDocs),
  };
}

function existsFor(root) {
  return (token) => existsSync(join(root, token));
}

function scriptCommands(root) {
  const manifest = join(root, 'package.json');
  if (!existsSync(manifest)) return [];
  try {
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    return Object.values(pkg.scripts ?? {}).filter((value) => typeof value === 'string');
  } catch {
    return [];
  }
}

function readJsonFor(root) {
  return (token) => {
    try {
      return JSON.parse(readFileSync(join(root, token), 'utf8'));
    } catch {
      return null;
    }
  };
}

function readTextFor(root) {
  return (token) => {
    try {
      return readFileSync(join(root, token), 'utf8');
    } catch {
      return '';
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd();
  const {
    missing,
    impure,
    thresholds,
    artifacts,
    bindings,
    sections,
    accounting,
    pending,
    layers,
    unindexed,
    styleTokens,
    pubkey,
  } = checkDocs(root);
  if (
    missing.length > 0 ||
    impure.length > 0 ||
    thresholds.length > 0 ||
    artifacts.length > 0 ||
    bindings.length > 0 ||
    accounting.length > 0 ||
    pending.length > 0 ||
    layers.length > 0 ||
    unindexed.length > 0 ||
    styleTokens.length > 0 ||
    pubkey.length > 0
  ) {
    for (const item of missing) {
      process.stderr.write(`DOC_MISSING ${item.path} -> ${item.target}\n`);
    }
    for (const item of impure) {
      process.stderr.write(`DOC_IMPURE ${item.path} ${item.reason}\n`);
    }
    for (const item of thresholds) {
      process.stderr.write(`THRESHOLD_MISSING Prompt.md ${item}\n`);
    }
    for (const item of artifacts) {
      process.stderr.write(`DOC_ARTIFACT_MISSING Prompt.md 8.1-8.4 ${item}\n`);
    }
    for (const item of accounting) {
      process.stderr.write(`DOC_DELIVERY_ACCOUNTING ${item.reason} §${item.section}\n`);
    }
    for (const item of pending) {
      process.stderr.write(`DOC_DELIVERY_PENDING ${item.reason} §${item.section} ${item.item}\n`);
    }
    process.stderr.write(`${deliverySummary(sections)}\n`);
    for (const item of bindings) {
      process.stderr.write(`DOC_DELIVERY_BINDING ${item.reason} ${item.token}\n`);
    }
    for (const item of layers) {
      process.stderr.write(`DOC_LAYER ${item.layer} ${item.reason}\n`);
    }
    for (const item of unindexed) {
      process.stderr.write(`DOC_NOT_INDEXED ${item.path} 未在 docs/00-INDEX.md 登记\n`);
    }
    for (const item of styleTokens) {
      process.stderr.write(
        `${item.reason} ${item.token}${item.doc ? ` docs/09=${item.doc} tokens.css=${item.css}` : ''}\n`,
      );
    }
    for (const item of pubkey) {
      process.stderr.write(
        `${item.reason}${item.path ? ` ${item.path} 仍写「占位公钥」，与已配置真实公钥的 tauri.conf.json 不一致` : ' tauri.conf.json 的 plugins.updater.pubkey 不是真实公钥'}\n`,
      );
    }
    process.exit(1);
  }
  process.stdout.write(`${deliverySummary(sections)}\n`);
  process.stdout.write('docs: ok\n');
}

function deliverySummary(sections) {
  const parts = sections.map((item) => {
    const counted = item.expected
      ? ` bound=${item.bound} pending=${item.pending}/${item.expected}${
          item.paths.length > 0 ? ` paths=${item.paths.join(',')}` : ''
        }`
      : '';
    return `${item.section} tokens=${item.tokens} missing=${item.missing}${counted}`;
  });
  return `docs: delivery ${parts.join(' | ')}`;
}
