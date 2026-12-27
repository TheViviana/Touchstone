#!/usr/bin/env node
/**
 * Tauri updater 静态清单 latest.json 生成器（T3 · D5，ADR 0075）：
 * 只支持 macOS aarch64；必须提供真实 .sig 签名与发布说明，缺签名/版本非法/路径泄漏一律失败，
 * 绝不用占位签名伪造更新清单。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LATEST_REPO = 'TheViviana/Touchstone';
export const MACOS_AARCH64 = 'darwin-aarch64';

const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const ARTIFACT_PATTERN = /^[A-Za-z0-9._-]+\.app\.tar\.gz$/;
const SIGNATURE_PATTERN = /^[A-Za-z0-9+/=\s]+$/;

function rejectLeak(text, label) {
  const value = String(text ?? '');
  if (
    value.includes('/Users/') ||
    value.includes('/home/') ||
    /[A-Za-z]:\\Users\\/i.test(value) ||
    value.includes('/private/var/') ||
    value.includes('/var/folders/')
  ) {
    throw new Error(`${label} 不得包含本机绝对路径或用户名`);
  }
}

export function buildLatestJson({
  version,
  notes,
  pubDate,
  artifactFileName,
  signature,
  repo = LATEST_REPO,
  tag = null,
} = {}) {
  const normalizedVersion = String(version ?? '').trim();
  if (!VERSION_PATTERN.test(normalizedVersion)) {
    throw new Error(`版本号非法（不得带 v 前缀）：${normalizedVersion || '（空）'}`);
  }
  const artifact = String(artifactFileName ?? '').trim();
  if (
    !ARTIFACT_PATTERN.test(artifact) ||
    artifact !== basename(artifact) ||
    artifact.includes('..')
  ) {
    throw new Error(`更新产物文件名非法：${artifact || '（空）'}`);
  }
  rejectLeak(artifact, '更新产物文件名');
  const cleanNotes = String(notes ?? '').trim();
  if (cleanNotes === '') throw new Error('发布说明不能为空');
  rejectLeak(cleanNotes, '发布说明');
  const cleanPubDate = String(pubDate ?? '').trim();
  if (cleanPubDate === '' || Number.isNaN(Date.parse(cleanPubDate))) {
    throw new Error(`pub_date 不是合法时间：${cleanPubDate || '（空）'}`);
  }
  const cleanSignature = String(signature ?? '').trim();
  if (cleanSignature === '') {
    throw new Error('缺少更新签名（.sig）；请先配置 TAURI_SIGNING_PRIVATE_KEY 并重新构建');
  }
  if (!SIGNATURE_PATTERN.test(cleanSignature)) {
    throw new Error('更新签名内容非法（应为 base64 编码的 minisign 签名）');
  }
  rejectLeak(cleanSignature, '更新签名');
  const cleanRepo = String(repo ?? '').trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleanRepo)) {
    throw new Error(`仓库标识非法：${cleanRepo || '（空）'}`);
  }
  const cleanTag = String(tag ?? `v${normalizedVersion}`).trim();
  if (!/^v\d+\.\d+\.\d+/.test(cleanTag) || cleanTag.includes('/') || cleanTag.includes('..')) {
    throw new Error(`tag 非法：${cleanTag || '（空）'}`);
  }
  const url = `https://github.com/${cleanRepo}/releases/download/${cleanTag}/${artifact}`;
  return {
    version: normalizedVersion,
    notes: cleanNotes,
    pub_date: cleanPubDate,
    platforms: {
      [MACOS_AARCH64]: {
        signature: cleanSignature,
        url,
      },
    },
  };
}

export function renderLatestJson(input) {
  return `${JSON.stringify(buildLatestJson(input), null, 2)}\n`;
}

function parseArgs(argv) {
  const options = { tag: null, pubDate: null, repo: LATEST_REPO };
  const names = new Map([
    ['--version', 'version'],
    ['--artifact', 'artifact'],
    ['--sig', 'sig'],
    ['--notes-file', 'notesFile'],
    ['--out', 'out'],
    ['--tag', 'tag'],
    ['--pub-date', 'pubDate'],
    ['--repo', 'repo'],
  ]);
  for (let index = 0; index < argv.length; index += 1) {
    const key = names.get(argv[index]);
    if (!key) throw new Error(`未知参数：${argv[index]}`);
    const value = argv[index + 1];
    if (!value) throw new Error(`${argv[index]} 需要参数值`);
    options[key] = value;
    index += 1;
  }
  return options;
}

export function generateLatestJsonCli(argv) {
  const options = parseArgs(argv);
  for (const key of ['version', 'artifact', 'sig', 'notesFile', 'out']) {
    if (!options[key])
      throw new Error(`缺少必需参数：--${key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`);
  }
  if (!existsSync(options.artifact)) {
    throw new Error(`更新产物不存在：${basename(options.artifact)}`);
  }
  if (!existsSync(options.sig)) {
    throw new Error(
      `缺少签名文件：${basename(options.sig)}；请确认 TAURI_SIGNING_PRIVATE_KEY 已配置`,
    );
  }
  if (!existsSync(options.notesFile)) {
    throw new Error(`发布说明不存在：docs/releases/${options.version}.md`);
  }
  const signature = readFileSync(options.sig, 'utf8');
  const notes = readFileSync(options.notesFile, 'utf8');
  const artifactFileName = basename(options.artifact);
  if (!artifactFileName.endsWith('.app.tar.gz')) {
    throw new Error(`更新产物应为 .app.tar.gz：${artifactFileName}`);
  }
  const body = renderLatestJson({
    version: options.version,
    notes,
    pubDate: options.pubDate ?? new Date().toISOString(),
    artifactFileName,
    signature,
    repo: options.repo,
    tag: options.tag,
  });
  const outPath = resolve(options.out);
  writeFileSync(outPath, body, 'utf8');
  return { outPath, body };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  try {
    const { outPath } = generateLatestJsonCli(process.argv.slice(2));
    process.stdout.write(`latest.json 已生成：${basename(outPath)}\n`);
  } catch (error) {
    process.stderr.write(
      `latest-json: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  }
}
