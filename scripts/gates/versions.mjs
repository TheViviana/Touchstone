import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;
const ENGINE_RANGE = /^>=(\d+\.\d+\.\d+)\s+<(\d+(?:\.\d+){0,2})$/;

const SEMVER_BOUND = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/;

export function parseVersion(text) {
  const match = SEMVER.exec(String(text).trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function parseBound(text) {
  const match = SEMVER_BOUND.exec(String(text).trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

export function compareVersions(left, right) {
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const a = left[i] ?? 0;
    const b = right[i] ?? 0;
    if (a !== b) return a < b ? -1 : 1;
  }
  return 0;
}

export function checkVersionSources(input) {
  const violations = [];
  const nvmrc = parseVersion(input.nvmrc ?? '');
  if (!nvmrc) {
    violations.push({ rule: 'NVMRC_INVALID', detail: String(input.nvmrc) });
  }

  const range = ENGINE_RANGE.exec(String(input.engineRange ?? '').trim());
  if (!range) {
    violations.push({ rule: 'ENGINES_INVALID', detail: String(input.engineRange) });
  } else if (nvmrc) {
    const lower = parseBound(range[1]);
    const upper = parseBound(range[2]);
    if (compareVersions(nvmrc, lower) < 0 || compareVersions(nvmrc, upper) >= 0) {
      violations.push({
        rule: 'ENGINES_MISMATCH',
        detail: `.nvmrc ${input.nvmrc} 不在 engines ${input.engineRange} 内`,
      });
    }
  }

  for (const workflow of input.workflows ?? []) {
    if (!workflow.text.includes('setup-node')) continue;
    if (/^\s*node-version:/m.test(workflow.text)) {
      violations.push({ rule: 'CI_HARDCODED_NODE', detail: workflow.path });
      continue;
    }
    if (!workflow.text.includes('node-version-file: .nvmrc')) {
      violations.push({ rule: 'CI_NODE_NOT_FROM_NVMRC', detail: workflow.path });
    }
  }

  const current = parseVersion(input.nodeVersion ?? '');
  if (!current) {
    violations.push({ rule: 'NODE_VERSION_UNKNOWN', detail: String(input.nodeVersion) });
  } else if (nvmrc) {
    if (current[0] !== nvmrc[0]) {
      violations.push({
        rule: 'NODE_MAJOR_MISMATCH',
        detail: `当前 ${input.nodeVersion}，.nvmrc ${input.nvmrc}`,
      });
    } else if (compareVersions(current, nvmrc) < 0) {
      violations.push({
        rule: 'NODE_TOO_OLD',
        detail: `当前 ${input.nodeVersion} < .nvmrc ${input.nvmrc}，先执行 nvm use`,
      });
    }
  }

  // 应用版本同源：package.json ↔ src-tauri/tauri.conf.json ↔ docs/releases/<version>.md。
  if (input.appVersion !== undefined) {
    if (!parseVersion(input.appVersion)) {
      violations.push({ rule: 'APP_VERSION_INVALID', detail: String(input.appVersion) });
    } else {
      if (
        input.tauriVersion !== undefined &&
        String(input.tauriVersion) !== String(input.appVersion)
      ) {
        violations.push({
          rule: 'TAURI_VERSION_MISMATCH',
          detail: `tauri.conf ${input.tauriVersion} ≠ package.json ${input.appVersion}`,
        });
      }
      if (Array.isArray(input.releaseNotes) && !input.releaseNotes.includes(input.appVersion)) {
        violations.push({
          rule: 'RELEASE_NOTES_MISSING',
          detail: `docs/releases/${input.appVersion}.md`,
        });
      }
    }
  }

  return violations;
}

export function readVersionSources(root, nodeVersion = process.versions.node) {
  const nvmrc = readFileSync(join(root, '.nvmrc'), 'utf8').trim();
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const workflowDir = join(root, '.github', 'workflows');
  let names = [];
  try {
    names = readdirSync(workflowDir).filter((name) => /\.ya?ml$/.test(name));
  } catch {
    names = [];
  }
  const workflows = names.map((name) => ({
    path: `.github/workflows/${name}`,
    text: readFileSync(join(workflowDir, name), 'utf8'),
  }));
  return {
    nvmrc,
    engineRange: pkg.engines?.node,
    workflows,
    nodeVersion,
    appVersion: pkg.version,
    tauriVersion: readTauriVersion(root),
    releaseNotes: readReleaseNotes(root),
  };
}

function readTauriVersion(root) {
  try {
    const conf = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
    return conf.version;
  } catch {
    return undefined;
  }
}

function readReleaseNotes(root) {
  try {
    return readdirSync(join(root, 'docs/releases'))
      .filter((name) => /^\d+\.\d+\.\d+\.md$/.test(name))
      .map((name) => name.replace(/\.md$/, ''));
  } catch {
    return undefined;
  }
}

export function checkEnvironment(root, nodeVersion = process.versions.node) {
  return checkVersionSources(readVersionSources(root, nodeVersion));
}

function report(violations) {
  for (const item of violations) {
    process.stderr.write(`VERSION_DRIFT ${item.rule} ${item.detail}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const violations = checkEnvironment(process.cwd());
  if (violations.length > 0) {
    report(violations);
    process.exit(1);
  }
  process.stdout.write('versions: ok\n');
}
