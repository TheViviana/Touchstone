#!/usr/bin/env python3
"""Fetch pinned P1-4b spike reranker ONNX models (not wired to pnpm check / CI).

Usage:
  python3 scripts/bench/spike/fetch-models.py [dest-root]

Default dest-root is .touchstone-bench/spike/models (gitignored). Requires huggingface_hub.
"""
import sys

from huggingface_hub import snapshot_download

DEST = sys.argv[1] if len(sys.argv) > 1 else ".touchstone-bench/spike/models"

JOBS = [
    (
        "onnx-community/bge-reranker-v2-m3-ONNX",
        "6f5ff65298512715a1e669753bc754d2bc8f367b",
        "bge-reranker-v2-m3-int8",
        [
            "onnx/model_int8.onnx",
            "config.json",
            "tokenizer.json",
            "tokenizer_config.json",
            "special_tokens_map.json",
            "quantize_config.json",
            "README.md",
        ],
    ),
    (
        "cross-encoder/mmarco-mMiniLMv2-L12-H384-v1",
        "1427fd652930e4ba29e8149678df786c240d8825",
        "mmarco-minilmv2-qint8-arm64",
        [
            "onnx/model_qint8_arm64.onnx",
            "config.json",
            "tokenizer.json",
            "tokenizer_config.json",
            "special_tokens_map.json",
            "sentencepiece.bpe.model",
            "README.md",
        ],
    ),
]

for repo, revision, local, patterns in JOBS:
    path = snapshot_download(
        repo_id=repo,
        revision=revision,
        local_dir=f"{DEST}/{local}",
        allow_patterns=patterns,
    )
    print(f"downloaded {repo}@{revision} -> {path}")
