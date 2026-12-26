#!/usr/bin/env python
"""Benchmark Qwen3-Embedding-0.6B on the local machine.

Only the encoder forward pass is exercised here: no text generation and no lm_head.
All timings include tokenization, the GPU forward pass, last-token pooling,
L2 normalization, and copying the result to a NumPy array.

Run (from the repository root):
    .\\.venv\\Scripts\\python.exe apps\\model\\benchmark\\benchmark_embedding.py
    .\\.venv\\Scripts\\python.exe apps\\model\\benchmark\\benchmark_embedding.py --device cpu --suite short
"""

from __future__ import annotations

import argparse
import gc
import importlib.metadata
import json
import platform
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import psutil
import torch
from sentence_transformers import SentenceTransformer


ROOT = Path(__file__).resolve().parent
REPO_ROOT = ROOT.parents[2]
DEFAULT_MODEL_DIR = REPO_ROOT / "models" / "Qwen3-Embedding-0.6B"
DTYPES = {"bfloat16": torch.bfloat16, "float16": torch.float16, "float32": torch.float32}

# A small, varied set of short Chinese sentences (roughly 15-30 tokens each).
SHORT_TEXTS = [
    "今天的天气很好，适合出门散步。",
    "这家餐厅的菜品很新鲜，服务也很周到。",
    "请把会议纪要发送到项目组的群里。",
    "新款手机的电池续航比上一代明显提升。",
    "机器学习模型需要大量高质量的数据进行训练。",
    "春天的公园里开满了各种颜色的花。",
    "他每天坚持跑步半小时，身体越来越健康。",
    "这份合同的条款还需要法务部门审核。",
    "周末我打算去图书馆借几本关于历史的书。",
    "高铁从北京到上海大约需要四个半小时。",
    "用户反馈的问题已经记录，我们会尽快处理。",
    "这款笔记本电脑重量很轻，适合经常出差的人。",
    "请确认一下明天的会议时间有没有变化。",
    "咖啡的香气弥漫在整个办公室里。",
    "数据标注的质量会直接影响模型的训练效果。",
    "沿海城市的夏季通常比较潮湿闷热。",
    "我昨天在网上买的两本书今天已经送到了。",
    "这个开源项目提供了详细的安装文档和示例代码。",
    "银行工作人员耐心地解释了新的利率政策。",
    "夜里的山路很安静，只能听见风声和虫鸣。",
    "团队决定下周开始测试新的推荐算法。",
    "这家医院的心内科门诊每周一到周五开放。",
    "为了避免数据丢失，请定期备份重要文件。",
    "小明的作文在全校比赛中获得了一等奖。",
    "这个季节的水果种类丰富，价格也比较实惠。",
    "公交车到站后，乘客们有序地排队上车。",
    "我们需要在周五之前完成这份市场调研报告。",
    "那只橘猫懒洋洋地趴在窗台上晒太阳。",
    "新版本的软件修复了若干已知问题和安全漏洞。",
    "学习一门新的语言需要长期的积累和练习。",
    "他利用业余时间学习了视频剪辑和动画制作。",
    "这场雨下了一整夜，清晨的街道格外干净。",
]

QUERY = "Which planet is known as the Red Planet?"
SANITY_DOCUMENTS = [
    "Jupiter is the largest planet in our solar system.",
    "Mars gets its reddish color from iron minerals in its soil.",
    "Photosynthesis lets plants turn sunlight into energy.",
]

LONG_BASE = (
    "数据标注是把原始文本、图片或音频整理成可供机器学习模型使用的训练数据的过程。"
    "高质量的数据标注需要明确的标注规范、统一的判断标准和可追溯的质检流程。"
    "在实际项目中，标注人员应当仔细阅读任务说明，并在遇到歧义时及时向负责人确认。"
    "模型训练完成后，我们还要用独立的验证集评估效果，并持续检查可能出现的问题。"
)


def gib(num_bytes: float) -> float:
    return round(num_bytes / (1024**3), 3)


def package_version(name: str) -> str | None:
    try:
        return importlib.metadata.version(name)
    except importlib.metadata.PackageNotFoundError:
        return None


def count_tokens(tokenizer, texts: list[str]) -> list[int]:
    encoded = tokenizer(texts, add_special_tokens=False, padding=False, truncation=False)
    return [len(ids) for ids in encoded["input_ids"]]


def build_long_text(tokenizer, target_tokens: int, base_text: str = LONG_BASE) -> tuple[str, int]:
    """Build a text that tokenizes to roughly target_tokens tokens."""
    base_ids = tokenizer(base_text, add_special_tokens=False)["input_ids"]
    ids = (base_ids * (target_tokens // len(base_ids) + 2))[:target_tokens]
    text = tokenizer.decode(ids, skip_special_tokens=True)
    actual = count_tokens(tokenizer, [text])[0]
    return text, actual


def cuda_snapshot() -> dict[str, Any] | None:
    if not torch.cuda.is_available():
        return None
    free, total = torch.cuda.mem_get_info()
    return {
        "total_gib": gib(total),
        "free_gib": gib(free),
        "used_gib": gib(total - free),
        "allocated_gib": gib(torch.cuda.memory_allocated()),
        "reserved_gib": gib(torch.cuda.memory_reserved()),
        "max_allocated_gib": gib(torch.cuda.max_memory_allocated()),
        "max_reserved_gib": gib(torch.cuda.max_memory_reserved()),
    }


def measure_encode(
    model: SentenceTransformer,
    texts: list[str],
    *,
    label: str,
    batch_size: int,
    repeats: int,
    warmup: int,
    prompt_name: str | None = None,
    token_counts: list[int] | None = None,
    use_cuda: bool,
) -> dict[str, Any]:
    """Time model.encode and record peak memory. No progress bar."""
    encode_kwargs: dict[str, Any] = {
        "batch_size": batch_size,
        "show_progress_bar": False,
        "convert_to_numpy": True,
        "normalize_embeddings": True,
    }
    if prompt_name is not None:
        encode_kwargs["prompt_name"] = prompt_name

    def call():
        return model.encode(texts, **encode_kwargs)

    for _ in range(warmup):
        result = call()
        del result
    if use_cuda:
        torch.cuda.synchronize()

    times: list[float] = []
    peak_alloc: list[int] = []
    peak_reserved: list[int] = []
    driver_used: list[int] = []
    for _ in range(repeats):
        gc.collect()
        if use_cuda:
            torch.cuda.synchronize()
            torch.cuda.empty_cache()
            torch.cuda.reset_peak_memory_stats()
        t0 = time.perf_counter()
        result = call()
        if use_cuda:
            torch.cuda.synchronize()
            peak_alloc.append(torch.cuda.max_memory_allocated())
            peak_reserved.append(torch.cuda.max_memory_reserved())
            free, total = torch.cuda.mem_get_info()
            driver_used.append(total - free)
        elapsed = time.perf_counter() - t0
        times.append(elapsed)
        del result
    gc.collect()
    if use_cuda:
        torch.cuda.empty_cache()

    if token_counts is None:
        token_counts = []
    total_tokens = sum(token_counts)
    median_s = statistics.median(times)
    record: dict[str, Any] = {
        "label": label,
        "status": "ok",
        "batch_size": batch_size,
        "num_texts": len(texts),
        "repeats": repeats,
        "times_s": [round(t, 4) for t in times],
        "median_s": round(median_s, 4),
        "min_s": round(min(times), 4),
        "max_s": round(max(times), 4),
        "texts_per_s": round(len(texts) / median_s, 2),
    }
    if total_tokens:
        record.update(
            {
                "avg_tokens_per_text": round(total_tokens / len(texts), 1),
                "total_tokens": total_tokens,
                "tokens_per_s": round(total_tokens / median_s, 1),
            }
        )
    if use_cuda and peak_alloc:
        record.update(
            {
                "peak_allocated_gib": gib(max(peak_alloc)),
                "peak_reserved_gib": gib(max(peak_reserved)),
                "peak_driver_used_gib": gib(max(driver_used)),
            }
        )
    return record


def safe_measure(*args, **kwargs) -> dict[str, Any]:
    """Run measure_encode, turning OOM/errors into JSON-friendly records."""
    label = kwargs.get("label", "unknown")
    batch_size = kwargs.get("batch_size", "?")
    try:
        return measure_encode(*args, **kwargs)
    except torch.cuda.OutOfMemoryError as exc:
        gc.collect()
        torch.cuda.empty_cache()
        return {
            "label": label,
            "batch_size": batch_size,
            "status": "oom",
            "error": str(exc).strip().splitlines()[0][:500],
        }
    except Exception as exc:  # noqa: BLE001 - keep the rest of the benchmark running
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        return {
            "label": label,
            "batch_size": batch_size,
            "status": "error",
            "error": f"{type(exc).__name__}: {exc}"[:800],
        }


def print_record(record: dict[str, Any]) -> None:
    if record["status"] != "ok":
        print(f"  {record['label']}: {record['status']} - {record.get('error', '')}", flush=True)
        return
    line = (
        f"  {record['label']}: {record['median_s']:.3f}s | "
        f"{record['texts_per_s']:.2f} texts/s"
    )
    if "tokens_per_s" in record:
        line += f" | {record['tokens_per_s']:.0f} tok/s"
    if "peak_allocated_gib" in record:
        line += (
            f" | peak alloc {record['peak_allocated_gib']:.2f} GiB"
            f" / driver {record['peak_driver_used_gib']:.2f} GiB"
        )
    print(line, flush=True)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--model-dir", type=Path, default=DEFAULT_MODEL_DIR)
    parser.add_argument("--device", default="cuda")
    parser.add_argument("--dtype", choices=list(DTYPES), default="bfloat16")
    parser.add_argument("--out", type=Path, default=ROOT / "benchmark_results.json")
    parser.add_argument(
        "--suite",
        choices=["full", "short"],
        default="full",
        help="'short' only measures short-text batches; 'full' also measures 512-token batches and sequence-length scaling",
    )
    parser.add_argument("--repeats", type=int, default=3)
    parser.add_argument("--small-repeats", type=int, default=20)
    parser.add_argument("--lengths", default="128,256,512,1024,2048,4096,8192")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    model_dir = args.model_dir.resolve()
    if not (model_dir / "model.safetensors").exists():
        print(f"Model not found at {model_dir}; run download_model.py first.", file=sys.stderr)
        return 2
    if args.device.startswith("cuda") and not torch.cuda.is_available():
        print("CUDA is not available; check the PyTorch install.", file=sys.stderr)
        return 2

    torch.set_grad_enabled(False)
    load_start = time.perf_counter()
    print(f"Loading {model_dir} on {args.device} ({args.dtype}) ...", flush=True)
    model = SentenceTransformer(
        str(model_dir),
        device=args.device,
        local_files_only=True,
        model_kwargs={
            "torch_dtype": DTYPES[args.dtype],
            "attn_implementation": "sdpa",
        },
    )
    model.eval()
    load_s = time.perf_counter() - load_start
    use_cuda = str(model.device).startswith("cuda")
    first_param = next(model.parameters())
    actual_device = str(first_param.device)
    actual_dtype = str(first_param.dtype)
    loaded_max_seq = int(model.max_seq_length)
    # The tokenizer advertises model_max_length=131072, while the Qwen3 config's
    # max_position_embeddings is 32768. Clamp to the model's position limit.
    config_json = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))
    config_max_seq = int(config_json.get("max_position_embeddings", loaded_max_seq))
    if loaded_max_seq > config_max_seq:
        model.max_seq_length = config_max_seq
    max_seq = int(model.max_seq_length)
    print(
        f"Loaded in {load_s:.2f}s | device={actual_device}, dtype={actual_dtype}, "
        f"max_seq_length={max_seq}",
        flush=True,
    )
    if actual_dtype.replace("torch.", "") != args.dtype:
        print(f"WARNING: requested dtype {args.dtype} but model is {actual_dtype}", flush=True)

    process = psutil.Process()
    device_info: dict[str, Any] = {
        "device_string": actual_device,
        "dtype": actual_dtype,
        "param_count": sum(p.numel() for p in model.parameters()),
        "max_seq_length": max_seq,
        "tokenizer_default_max_seq_length": loaded_max_seq,
        "load_seconds": round(load_s, 3),
        "rss_gib": gib(process.memory_info().rss),
    }
    if use_cuda:
        props = torch.cuda.get_device_properties(0)
        device_info.update(
            {
                "gpu_name": torch.cuda.get_device_name(0),
                "gpu_total_memory_gib": gib(props.total_memory),
                "compute_capability": f"{props.major}.{props.minor}",
                "torch_cuda_version": torch.version.cuda,
            }
        )
    print(
        "Device info: "
        + json.dumps(device_info, ensure_ascii=False),
        flush=True,
    )
    baseline = cuda_snapshot() if use_cuda else None
    print("Memory after load: " + json.dumps(baseline), flush=True)

    result: dict[str, Any] = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "command": " ".join(sys.argv),
        "environment": {
            "platform": platform.platform(),
            "python": sys.version.split()[0],
            "torch": torch.__version__,
            "torch_cuda": torch.version.cuda,
            "transformers": package_version("transformers"),
            "sentence_transformers": package_version("sentence-transformers"),
            "huggingface_hub": package_version("huggingface_hub"),
            "cpu_count_logical": psutil.cpu_count(logical=True),
            "ram_gib": gib(psutil.virtual_memory().total),
        },
        "model_dir": str(model_dir),
        "device_info": device_info,
        "memory_baseline": baseline,
        "sanity": None,
        "query_latency": None,
        "short_batch_sweep": [],
        "length_sweep": [],
        "batch512_sweep": [],
        "errors": [],
    }

    # ---- Semantic sanity check: does the real embedding retrieve the right document? ----
    print("Running semantic sanity check ...", flush=True)
    try:
        q = model.encode_query(QUERY, normalize_embeddings=True)
        docs = model.encode_document(SANITY_DOCUMENTS, normalize_embeddings=True)
        sims = (np.asarray(docs) @ np.asarray(q)).astype(float)
        top = int(np.argmax(sims))
        similarity = float(sims[top])
        sanity = {
            "query": QUERY,
            "documents": SANITY_DOCUMENTS,
            "similarities": [round(float(x), 4) for x in sims],
            "top_index": top,
            "top_document": SANITY_DOCUMENTS[top],
            "top_similarity": round(similarity, 4),
            "query_shape": list(np.asarray(q).shape),
            "documents_shape": list(np.asarray(docs).shape),
            "query_norm": round(float(np.linalg.norm(q)), 4),
            "doc_norm_min": round(float(np.linalg.norm(docs, axis=1).min()), 4),
            "doc_norm_max": round(float(np.linalg.norm(docs, axis=1).max()), 4),
            "passed": top == 1 and similarity > 0.5,
        }
        result["sanity"] = sanity
        print("Sanity: " + json.dumps(sanity, ensure_ascii=False), flush=True)
    except Exception as exc:  # noqa: BLE001
        result["errors"].append(f"sanity: {type(exc).__name__}: {exc}")
        print(f"Sanity check FAILED: {exc}", flush=True)

    # ---- Single short query latency (uses the model's built-in query instruction) ----
    print("Measuring single-query latency ...", flush=True)
    q_tokens = count_tokens(model.tokenizer, [QUERY])
    q_latency = safe_measure(
        model,
        [QUERY],
        label="query_prompt",
        batch_size=1,
        repeats=args.small_repeats,
        warmup=3,
        prompt_name="query",
        token_counts=None,
        use_cuda=use_cuda,
    )
    q_latency["prompt_tokens_without_instruction"] = q_tokens[0]
    if q_latency["status"] == "ok":
        q_latency["median_ms"] = round(q_latency["median_s"] * 1000, 2)
    result["query_latency"] = q_latency
    print_record(q_latency)

    if use_cuda:
        torch.cuda.reset_peak_memory_stats()

    # ---- Short-text throughput vs batch size ----
    short_texts = (SHORT_TEXTS * 4)[:128]
    short_counts = count_tokens(model.tokenizer, short_texts)
    print(
        f"Short texts: {len(short_texts)} texts, avg {np.mean(short_counts):.1f} tokens "
        f"(min {min(short_counts)}, max {max(short_counts)})",
        flush=True,
    )
    for batch_size in (1, 4, 8, 16, 32, 64):
        record = safe_measure(
            model,
            short_texts,
            label=f"short_batch_{batch_size}",
            batch_size=batch_size,
            repeats=args.repeats,
            warmup=1,
            token_counts=short_counts,
            use_cuda=use_cuda,
        )
        result["short_batch_sweep"].append(record)
        print_record(record)
        if record["status"] != "ok":
            break
    del short_texts, short_counts

    if args.suite == "full":
        # ---- Fixed ~512-token documents: batch size scaling ----
        text_512, actual_512 = build_long_text(model.tokenizer, 512)
        print(f"Fixed-length batch sweep: {actual_512} tokens per text", flush=True)
        for batch_size in (1, 2, 4, 8, 16, 32):
            record = safe_measure(
                model,
                [text_512] * batch_size,
                label=f"token512_batch_{batch_size}",
                batch_size=batch_size,
                repeats=args.repeats,
                warmup=1,
                token_counts=[actual_512] * batch_size,
                use_cuda=use_cuda,
            )
            result["batch512_sweep"].append(record)
            print_record(record)
            if record["status"] != "ok":
                break

        # ---- Single-document sequence-length scaling ----
        lengths = [int(x) for x in args.lengths.split(",") if x.strip()]
        print(f"Sequence-length sweep: {lengths}", flush=True)
        for target in lengths:
            text, actual = build_long_text(model.tokenizer, target)
            record = safe_measure(
                model,
                [text],
                label=f"tokens_{target}",
                batch_size=1,
                repeats=2 if target >= 2048 else args.repeats,
                warmup=1,
                token_counts=[actual],
                use_cuda=use_cuda,
            )
            record["target_tokens"] = target
            record["actual_tokens"] = actual
            result["length_sweep"].append(record)
            print_record(record)
            if record["status"] == "oom":
                print(f"Stopping length sweep after OOM at target {target}.", flush=True)
                break
            if record["status"] == "error":
                result["errors"].append(f"length {target}: {record.get('error', '')}")
                break
        del text_512

    result["memory_after"] = cuda_snapshot() if use_cuda else None
    result["finished_at_utc"] = datetime.now(timezone.utc).isoformat()

    out_path = args.out if args.out.is_absolute() else ROOT / args.out
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved results to {out_path}", flush=True)

    # A compact summary for terminal readers.
    print("\n===== SUMMARY =====", flush=True)
    print(
        f"{device_info.get('gpu_name', 'CPU')} | {actual_dtype} | "
        f"load {load_s:.2f}s | peak alloc after load "
        f"{baseline['allocated_gib'] if baseline else 'n/a'} GiB"
    )
    ok_short = [r for r in result["short_batch_sweep"] if r["status"] == "ok"]
    if ok_short:
        best = max(ok_short, key=lambda r: r["texts_per_s"])
        print(
            f"Best short-text throughput: {best['texts_per_s']:.1f} texts/s at batch {best['batch_size']} "
            f"(peak alloc {best.get('peak_allocated_gib', 'n/a')} GiB)"
        )
    if result["query_latency"] and result["query_latency"].get("status") == "ok":
        print(f"Single query (with instruction prompt): {result['query_latency']['median_ms']:.1f} ms")
    return 0 if result["sanity"] and result["sanity"].get("passed") else 1


if __name__ == "__main__":
    raise SystemExit(main())
