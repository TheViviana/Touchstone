#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * P0-1 十类坏输入/故障注入套件（ADR 0069）：
 * 逐类逐锚点运行 Rust 确定性测试，任一 filter 0 命中或失败即退出 1。
 */
export const FAULT_CATEGORIES = [
  {
    id: 'zero-byte',
    name: '0 字节',
    anchors: ['fs_ops::edge_tests::reads_empty_file_as_empty_string'],
  },
  {
    id: 'gbk-bom',
    name: 'GBK+BOM',
    anchors: ['fs_ops::edge_tests::utf8_bom_is_stripped_and_gbk_is_rejected_with_human_message'],
  },
  {
    id: 'readonly-permission',
    name: '只读目录/权限',
    anchors: [
      'fs_ops::edge_tests::read_only_directory_write_maps_to_file_read_only',
      'atomic_file::tests::unwritable_parent_returns_error_and_leaves_target_absent',
    ],
  },
  {
    id: 'symlink-loop',
    name: '符号链接环',
    anchors: ['fs_ops::edge_tests::symlink_loop_maps_to_file_escape_without_hanging'],
  },
  {
    id: 'overlong-path',
    name: '超长路径',
    anchors: ['fs_ops::edge_tests::overlong_path_segment_reports_path_too_long'],
  },
  {
    id: 'disk-full',
    name: '磁盘满模拟',
    anchors: [
      'fs_ops::edge_tests::write_atomic_maps_injected_enospc_to_disk_full_and_keeps_old_content',
      'atomic_file::tests::injected_write_failure_reports_disk_full_and_keeps_old_content',
      'atomic_file::tests::injected_rename_failure_reports_disk_full_and_keeps_old_content',
    ],
  },
  {
    id: 'concurrent-write',
    name: '并发双写',
    anchors: [
      'atomic_file::tests::concurrent_writes_never_interleave',
      'db::tests::busy_timeout_waits_for_concurrent_writer',
      'publish_lock::tests::lock_is_exclusive_and_written_with_pid',
    ],
  },
  {
    id: 'workspace-moved',
    name: '移走的工作区',
    anchors: [
      'workspace::tests::config_workspace_moved_away_reports_workspace_invalid_without_recreating',
    ],
  },
  {
    id: 'icloud-placeholder',
    name: 'iCloud 占位',
    anchors: ['fs_ops::edge_tests::icloud_placeholder_reports_file_placeholder_for_read_and_stat'],
  },
  {
    id: 'crash-half-write',
    name: '断电/崩溃半写',
    anchors: [
      'tmp_cleanup::tests::crash_kill_20_times_rebuilds_consistent_workspace',
      'atomic_file::tests::failed_rename_cleans_temp_file',
      'atomic_file::tests::writes_and_replaces_without_temp_residue',
    ],
  },
];

const RESULT_PATTERN =
  /test result:\s*(ok|FAILED)\.\s*(\d+) passed;\s*(\d+) failed;\s*(\d+) ignored/g;

/** 汇总一次 cargo test 输出中的通过/失败/忽略与结果状态。 */
export function summarizeCargoTestOutput(output) {
  let passed = 0;
  let failed = 0;
  let ignored = 0;
  let sawResult = false;
  let allOk = true;
  for (const match of String(output).matchAll(RESULT_PATTERN)) {
    sawResult = true;
    if (match[1] !== 'ok') allOk = false;
    passed += Number(match[2]);
    failed += Number(match[3]);
    ignored += Number(match[4]);
  }
  return { sawResult, allOk, passed, failed, ignored };
}

export function runFaultInjection({ root = process.cwd(), categories = FAULT_CATEGORIES } = {}) {
  const results = [];
  for (const category of categories) {
    let categoryPassed = 0;
    let categoryOk = true;
    const anchors = [];
    for (const anchor of category.anchors) {
      const run = spawnSync('cargo', ['test', '--locked', '--lib', anchor, '--', '--exact'], {
        cwd: join(root, 'src-tauri'),
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
      const output = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
      const summary = summarizeCargoTestOutput(output);
      const ok =
        run.status === 0 && summary.sawResult && summary.passed >= 1 && summary.failed === 0;
      if (!ok) categoryOk = false;
      categoryPassed += summary.passed;
      anchors.push({
        anchor,
        ok,
        passed: summary.passed,
        failed: summary.failed,
        status: run.status,
      });
      if (!ok) {
        process.stderr.write(`锚点失败或 0 命中：${anchor}\n`);
        process.stderr.write(`${output.slice(-2000)}\n`);
      }
    }
    results.push({ ...category, ok: categoryOk, passed: categoryPassed, anchors });
    process.stdout.write(
      `[${category.name}] ${categoryOk ? 'PASS' : 'FAIL'} ${categoryPassed} passed（${category.anchors.length} 锚点）\n`,
    );
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const results = runFaultInjection({ root });
  const failed = results.filter((item) => !item.ok);
  const totalPassed = results.reduce((sum, item) => sum + item.passed, 0);
  if (failed.length > 0) {
    process.stderr.write(
      `fault-injection: FAIL (${failed.length}/${results.length} categories failed)\n`,
    );
    process.exit(1);
  }
  const anchors = results.reduce((sum, item) => sum + item.anchors.length, 0);
  process.stdout.write(
    `fault-injection: ok (${results.length} categories, ${anchors} anchors, ${totalPassed} passed)\n`,
  );
}
