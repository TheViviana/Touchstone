#!/usr/bin/env python3
"""Prototype OpenAI-compatible /v1/rerank server for the P1-4b spike (not product code).

Contract matches src/adapters/rag/builtin/rerank.ts:
  POST /v1/rerank {"model","query","documents":[...],"top_n"?}
    -> {"results":[{"index":int,"relevance_score":float}, ...]}
Scores are sigmoid(logit) in 0..1, matching the retrieval code's 0.9/0.6 thresholds.
"""
import argparse
import json
import math
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import onnxruntime as ort
from transformers import AutoTokenizer


def sigmoid(x):
    return 1.0 / (1.0 + math.exp(-x))


class Scorer:
    def __init__(self, args):
        started = time.time()
        self.name = args.name
        self.max_length = args.max_length
        self.batch_size = args.batch_size
        self.tokenizer = AutoTokenizer.from_pretrained(args.model_dir)
        so = ort.SessionOptions()
        so.intra_op_num_threads = args.threads
        so.inter_op_num_threads = 1
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        providers = ["CPUExecutionProvider"]
        if args.provider == "coreml":
            providers = ["CoreMLExecutionProvider", "CPUExecutionProvider"]
        model_path = os.path.join(args.model_dir, args.model_file)
        self.session = ort.InferenceSession(model_path, so, providers=providers)
        self.input_names = [i.name for i in self.session.get_inputs()]
        self.lock = threading.Lock()
        self.load_ms = (time.time() - started) * 1000.0
        self.pad_id = self.tokenizer.pad_token_id or 1

    def score(self, query, documents):
        started = time.time()
        encoded = []
        for doc in documents:
            ids = self.tokenizer.encode(
                query, doc, truncation=True, max_length=self.max_length, add_special_tokens=True
            )
            encoded.append(ids)
        order = sorted(range(len(encoded)), key=lambda i: len(encoded[i]), reverse=True)
        scores = [0.0] * len(documents)
        total_tokens = 0
        for start in range(0, len(order), self.batch_size):
            batch_ids = order[start : start + self.batch_size]
            width = max(len(encoded[i]) for i in batch_ids)
            arr = np.full((len(batch_ids), width), self.pad_id, dtype=np.int64)
            mask = np.zeros((len(batch_ids), width), dtype=np.int64)
            for row, idx in enumerate(batch_ids):
                ids = encoded[idx]
                arr[row, : len(ids)] = ids
                mask[row, : len(ids)] = 1
                total_tokens += len(ids)
            feeds = {}
            for name in self.input_names:
                if name == "input_ids":
                    feeds[name] = arr
                elif name == "attention_mask":
                    feeds[name] = mask
                elif name == "token_type_ids":
                    feeds[name] = np.zeros((len(batch_ids), width), dtype=np.int64)
            with self.lock:
                logits = self.session.run(None, feeds)[0].reshape(-1)
            for row, idx in enumerate(batch_ids):
                scores[idx] = sigmoid(float(logits[row]))
        elapsed_ms = (time.time() - started) * 1000.0
        return scores, elapsed_ms, total_tokens


def make_handler(scorer, log_path):
    log_lock = threading.Lock()

    def log(entry):
        if not log_path:
            return
        with log_lock:
            with open(log_path, "a", encoding="utf-8") as handle:
                handle.write(json.dumps(entry, ensure_ascii=False) + "\n")

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            return

        def send_json(self, status, body):
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def do_GET(self):
            if self.path == "/health":
                self.send_json(
                    200,
                    {
                        "ok": True,
                        "model": scorer.name,
                        "loadMs": round(scorer.load_ms, 1),
                        "maxLength": scorer.max_length,
                        "batchSize": scorer.batch_size,
                        "threads": os.environ.get("OMP_NUM_THREADS", ""),
                    },
                )
                return
            self.send_json(404, {"error": "not found"})

        def do_POST(self):
            if self.path != "/v1/rerank":
                self.send_json(404, {"error": "not found"})
                return
            length = int(self.headers.get("content-length") or 0)
            if length <= 0 or length > 16 * 1024 * 1024:
                self.send_json(400, {"error": "bad content-length"})
                return
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                self.send_json(400, {"error": "bad json"})
                return
            query = body.get("query")
            documents = body.get("documents")
            if not isinstance(query, str) or not isinstance(documents, list):
                self.send_json(400, {"error": "query/documents required"})
                return
            if len(documents) == 0:
                self.send_json(200, {"model": scorer.name, "results": [], "elapsed_ms": 0.0})
                return
            try:
                scores, elapsed_ms, total_tokens = scorer.score(query, [str(d) for d in documents])
            except Exception as error:  # noqa: BLE001
                self.send_json(500, {"error": str(error)})
                return
            results = [
                {"index": index, "relevance_score": score}
                for index, score in sorted(enumerate(scores), key=lambda item: -item[1])
            ]
            top_n = body.get("top_n")
            if isinstance(top_n, int) and top_n > 0:
                results = results[:top_n]
            log(
                {
                    "ts": round(time.time(), 3),
                    "model": scorer.name,
                    "n": len(documents),
                    "tokens": total_tokens,
                    "elapsed_ms": round(elapsed_ms, 1),
                }
            )
            payload = json.dumps(
                {"model": scorer.name, "results": results}, ensure_ascii=False
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(payload)))
            self.send_header("x-rerank-ms", f"{elapsed_ms:.1f}")
            self.end_headers()
            self.wfile.write(payload)

    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-dir", required=True)
    parser.add_argument("--model-file", default="onnx/model_int8.onnx")
    parser.add_argument("--name", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--threads", type=int, default=8)
    parser.add_argument("--max-length", type=int, default=512)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--provider", choices=["cpu", "coreml"], default="cpu")
    parser.add_argument("--log", default="")
    args = parser.parse_args()
    scorer = Scorer(args)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(scorer, args.log))
    print(
        f"rerank_server: {args.name} on http://127.0.0.1:{args.port} loadMs={scorer.load_ms:.1f} "
        f"threads={args.threads} maxLength={args.max_length} batch={args.batch_size} "
        f"provider={args.provider}",
        flush=True,
    )
    server.serve_forever()


if __name__ == "__main__":
    main()
