import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MOCK_EMBED_MODEL, MOCK_MODEL, MOCK_PORT } from './mock-server.mjs';

export const NOTE_NAME = '桌面端验收.md';
export const NOTE_TITLE = '桌面端验收';
export const NOTE_BODY = '# 桌面端验收\n\n## 备份\n\n每周做一次全量备份，增量每日一次。\n';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tomlString = (value) => JSON.stringify(value);

/** 主环境用当前完整配置；旧配置环境只保留 5 个旧键，其余依赖既有默认值（RB-17）。 */
export function makeEnvironment(mode = 'primary') {
  const base = mkdtempSync(join(tmpdir(), `touchstone-e2e-desktop-${mode}-`));
  const workspace = join(base, 'workspace');
  const configDir = join(base, 'config');
  const logDir = join(base, 'logs');
  const sourceDir = join(base, 'source');
  for (const dir of [workspace, configDir, logDir, sourceDir]) mkdirSync(dir, { recursive: true });
  const sourcePath = join(sourceDir, NOTE_NAME);
  writeFileSync(sourcePath, NOTE_BODY, 'utf8');
  const baseUrl = `http://127.0.0.1:${MOCK_PORT}`;
  const lines =
    mode === 'legacy'
      ? [
          `workspace = ${tomlString(workspace)}`,
          `rag_url = ${tomlString(baseUrl)}`,
          `llm_url = ${tomlString(baseUrl)}`,
          `llm_model = ${tomlString(MOCK_MODEL)}`,
          `rag_embed_model = ${tomlString(MOCK_EMBED_MODEL)}`,
        ]
      : [
          `workspace = ${tomlString(workspace)}`,
          `rag_url = ${tomlString(baseUrl)}`,
          `llm_url = ${tomlString(baseUrl)}`,
          `anythingllm_url = ${tomlString(baseUrl)}`,
          'rag_workspace = "default"',
          `llm_model = ${tomlString(MOCK_MODEL)}`,
          `rag_embed_model = ${tomlString(MOCK_EMBED_MODEL)}`,
          'rag_engine = "builtin"',
          'pdf_engine = "builtin"',
          'rag_rerank = false',
          'rag_contextual = "off"',
          'rag_self_check = "off"',
          'rag_min_score = 0.0',
        ];
  writeFileSync(join(configDir, 'config.toml'), `${lines.join('\n')}\n`, 'utf8');
  writeFileSync(
    join(configDir, 'secrets.json'),
    JSON.stringify({ omlx_api_key: 'e2e-mock-key' }),
    'utf8',
  );
  return { mode, base, workspace, configDir, logDir, sourceDir, sourcePath };
}

export function startDriver({ driverBin = 'tauri-driver', port = 4444, envPaths }) {
  const env = { ...process.env };
  delete env.TOUCHSTONE_RAG_URL;
  delete env.TOUCHSTONE_LLM_URL;
  delete env.TOUCHSTONE_ANYTHINGLLM_URL;
  Object.assign(env, {
    TOUCHSTONE_WORKSPACE: envPaths.workspace,
    TOUCHSTONE_CONFIG_DIR: envPaths.configDir,
    TOUCHSTONE_LOG_DIR: envPaths.logDir,
    WEBKIT_DISABLE_COMPOSITING_MODE: '1',
    WEBKIT_DISABLE_DMABUF_RENDERER: '1',
    GDK_BACKEND: 'x11',
  });
  const child = spawn(driverBin, ['--port', String(port)], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.on('error', (error) => {
    output += `\nspawn error: ${error}\n`;
  });
  return {
    child,
    output: () => output,
    stop: async () => {
      if (child.exitCode === null) {
        child.kill('SIGTERM');
        await sleep(500);
        if (child.exitCode === null) child.kill('SIGKILL');
      }
    },
  };
}
