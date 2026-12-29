#!/usr/bin/env python3
"""从 Releases 列表重写 Issue 表单的版本下拉选项。

输入：stdin 为 `gh api --paginate --slurp "repos/<owner>/<repo>/releases?per_page=100"` 的 JSON
输出：改写带 BEGIN/END RELEASE OPTIONS 锚点的 YAML；无变化时不写文件。
"""

import json
import re
import sys
from pathlib import Path

FORMS = [
    Path(".github/ISSUE_TEMPLATE/bug_report.yml"),
    Path(".github/ISSUE_TEMPLATE/feature_request.yml"),
]
BEGIN = "# BEGIN RELEASE OPTIONS"
END = "# END RELEASE OPTIONS"
MAX_OPTIONS = 20
SEMVER = re.compile(r"^\d+\.\d+\.\d+$")


def flatten_releases(raw: str) -> list:
    data = json.loads(raw)
    if not data:
        return []
    if isinstance(data[0], list):
        return [item for page in data for item in page]
    return data


def collect_versions(releases: list) -> list:
    versions, seen = [], set()
    items = sorted(
        releases,
        key=lambda r: r.get("published_at") or r.get("created_at") or "",
        reverse=True,
    )
    for release in items:
        if release.get("draft") or release.get("prerelease"):
            continue
        tag = (release.get("tag_name") or "").strip()
        version = tag[1:] if tag.startswith("v") else tag
        if not SEMVER.match(version) or version in seen:
            continue
        seen.add(version)
        versions.append(version)
        if len(versions) >= MAX_OPTIONS:
            break
    return versions


def rewrite(path: Path, versions: list) -> bool:
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    try:
        start = next(i for i, line in enumerate(lines) if line.strip() == BEGIN)
        end = next(i for i, line in enumerate(lines) if i > start and line.strip() == END)
    except StopIteration:
        raise SystemExit(f"{path}: 找不到 {BEGIN} / {END} 锚点")

    head = lines[start]
    indent = head[: len(head) - len(head.lstrip())]
    block = [f"{indent}{BEGIN}"] + [f"{indent}- v{v}" for v in versions] + [f"{indent}{END}"]

    if block == lines[start : end + 1]:
        return False

    updated = lines[:start] + block + lines[end + 1 :]
    path.write_text("\n".join(updated) + "\n", encoding="utf-8")
    return True


def main() -> None:
    raw = sys.stdin.read()
    if not raw.strip():
        raise SystemExit("stdin 为空：需要 Releases JSON")

    versions = collect_versions(flatten_releases(raw))
    if not versions:
        raise SystemExit("Releases 中没有可用的正式版本号")

    changed = [str(p) for p in FORMS if p.exists() and rewrite(p, versions)]
    print("已更新：" + "、".join(changed) if changed else "版本选项无变化")


if __name__ == "__main__":
    main()
