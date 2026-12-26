"""Local-only ML compute service for the JSONL classification workbench.

The service binds to 127.0.0.1 only (see run.py) and exposes stateless, JSON-only
stage endpoints. Next.js orchestrates stages, cache keys and persistence; this
service turns inputs into numbers:

  GET  /health          service/model/CUDA diagnostics (fast after first hash)
  GET  /model/status    last loaded model state
  POST /model/load      load the local Qwen3-Embedding-0.6B (BF16 CUDA or FP32 CPU)
  POST /embed           document-mode embeddings, L2-normalized, token counts
  POST /umap            UMAP coordinates (cluster space or 2D display)
  POST /hdbscan         HDBSCAN labels (-1 = noise) and membership probabilities

There is deliberately no network download path and no fake fallback: the model
must already exist locally and is opened with local_files_only=True.
"""

from __future__ import annotations

import gc
import hashlib
import importlib.metadata
import json
import os
import threading
import warnings
from pathlib import Path
from typing import Any, Literal

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

import numpy as np
import torch
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

SERVICE_VERSION = "1.0.0"
PROTOCOL_VERSION = 1
MODEL_ID = "Qwen/Qwen3-Embedding-0.6B"
MAX_SEQ_LENGTH = 2048
ROOT = Path(__file__).resolve().parents[2]

_MODEL_STATE_LOCK = threading.RLock()
_COMPUTE_LOCK = threading.Lock()
_META_LOCK = threading.Lock()
_model: Any | None = None
_model_device: str | None = None
_model_dtype: str | None = None
_model_load_error: str | None = None
_weights_sha256: str | None = None
_weights_sha_attempted = False


class ServiceError(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        hint: str | None = None,
        status: int = 500,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.hint = hint
        self.status = status


def _model_path() -> Path:
    configured = os.environ.get("LABELING_MODEL_PATH", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    candidates = [
        (Path(__file__).resolve().parent / "models" / "Qwen3-Embedding-0.6B").resolve(),
        (ROOT / "models" / "Qwen3-Embedding-0.6B").resolve(),
    ]
    return next((candidate for candidate in candidates if candidate.exists()), candidates[1])


def _package_version(distribution: str, fallback: str = "unknown") -> str:
    try:
        return importlib.metadata.version(distribution)
    except importlib.metadata.PackageNotFoundError:
        return fallback


def _libraries() -> dict[str, str]:
    return {
        "torch": str(torch.__version__),
        "sentenceTransformers": _package_version("sentence-transformers"),
        "umap": _package_version("umap-learn"),
        "scikitLearn": _package_version("scikit-learn"),
        "numpy": str(np.__version__),
    }


def _cuda_status() -> dict[str, Any]:
    available = False
    device_name: str | None = None
    total_memory: int | None = None
    try:
        available = bool(torch.cuda.is_available())
        if available:
            device_name = str(torch.cuda.get_device_name(0))
            total_memory = int(torch.cuda.get_device_properties(0).total_memory)
    except Exception:  # CUDA 初始化失败不能拖垮健康检查；诊断里明确显示不可用
        available = False
        device_name = None
        total_memory = None
    return {
        "available": available,
        "deviceName": device_name,
        "totalMemoryBytes": total_memory,
        "torchVersion": str(torch.__version__),
    }


def _read_model_config(path: Path) -> dict[str, Any]:
    try:
        return json.loads((path / "config.json").read_text(encoding="utf-8"))
    except Exception:
        return {}


def _dimension_for(path: Path) -> int:
    state_dim = None
    with _MODEL_STATE_LOCK:
        if _model is not None:
            try:
                state_dim = int(_model.get_sentence_embedding_dimension())
            except Exception:
                state_dim = None
    if state_dim:
        return state_dim
    config = _read_model_config(path)
    try:
        return int(config.get("hidden_size") or 1024)
    except Exception:
        return 1024


def _weight_files(path: Path) -> list[Path]:
    found: list[Path] = []
    for name in ("model.safetensors", "pytorch_model.bin"):
        candidate = path / name
        if candidate.is_file():
            found.append(candidate)
    if not found:
        found.extend(sorted(path.glob("*.safetensors")))
    return found


def _weights_sha(path: Path) -> str | None:
    """Hash local weight bytes once; this identifies the model version in cache keys."""
    global _weights_sha256, _weights_sha_attempted
    with _META_LOCK:
        if _weights_sha_attempted:
            return _weights_sha256
        _weights_sha_attempted = True
        files = _weight_files(path)
        if not files:
            _weights_sha256 = None
            return None
        digest = hashlib.sha256()
        try:
            total = sum(file.stat().st_size for file in files)
            if len(files) == 1:
                with files[0].open("rb") as handle:
                    while True:
                        chunk = handle.read(1024 * 1024)
                        if not chunk:
                            break
                        digest.update(chunk)
            else:
                # 多个分片：把文件名与内容一起纳入，避免顺序歧义
                for file in files:
                    digest.update(file.name.encode("utf-8"))
                    with file.open("rb") as handle:
                        while True:
                            chunk = handle.read(1024 * 1024)
                            if not chunk:
                                break
                            digest.update(chunk)
            _weights_sha256 = digest.hexdigest() if total > 0 else None
        except OSError:
            _weights_sha256 = None
        return _weights_sha256


def _model_status() -> dict[str, Any]:
    path = _model_path()
    exists = path.is_dir()
    with _MODEL_STATE_LOCK:
        loaded = _model is not None
        loaded_device = _model_device if loaded else None
        loaded_dtype = _model_dtype if loaded else None
        load_error = _model_load_error
    return {
        "id": MODEL_ID,
        "path": str(path),
        "exists": exists,
        "localOnly": True,
        "dimension": _dimension_for(path),
        "maxSeqLength": MAX_SEQ_LENGTH,
        "weightsSha256": _weights_sha(path) if exists else None,
        "loaded": loaded,
        "loadedDevice": loaded_device,
        "loadedDtype": loaded_dtype,
        "loadError": load_error,
    }


def _health_payload() -> dict[str, Any]:
    path = _model_path()
    model = _model_status()
    problems: list[str] = []
    if not path.is_dir():
        problems.append(f"模型目录不存在：{path}")
    else:
        for required in ("config.json", "tokenizer.json", "tokenizer_config.json"):
            if not (path / required).is_file():
                problems.append(f"模型目录缺少必需文件 {required}：{path}")
        if not _weight_files(path):
            problems.append(f"模型目录缺少权重文件（model.safetensors / pytorch_model.bin）：{path}")
        elif model["weightsSha256"] is None:
            problems.append(f"无法读取模型权重指纹：{path}")
    cuda = _cuda_status()
    ok = len(problems) == 0
    return {
        "ok": ok,
        "service": "labeling-ml",
        "serviceVersion": SERVICE_VERSION,
        "protocolVersion": PROTOCOL_VERSION,
        "pid": os.getpid(),
        "model": model,
        "cuda": cuda,
        "libraries": _libraries(),
        "problems": problems,
    }


def _load_model(device: Literal["cuda", "cpu"], dtype: Literal["bfloat16", "float32"]) -> None:
    """Load or switch the single local model. Caller must hold _COMPUTE_LOCK."""
    global _model, _model_device, _model_dtype, _model_load_error
    if device == "cuda" and dtype != "bfloat16":
        raise ServiceError(
            "INVALID_REQUEST",
            "CUDA 运行固定使用 bfloat16。",
            "请把 dtype 设为 bfloat16，或明确选择 CPU/float32。",
            400,
        )
    if device == "cpu" and dtype != "float32":
        raise ServiceError(
            "INVALID_REQUEST",
            "CPU 运行固定使用 float32。",
            "请把 dtype 设为 float32，或选择 CUDA/bfloat16。",
            400,
        )
    if device == "cuda" and not _cuda_status()["available"]:
        raise ServiceError(
            "CUDA_UNAVAILABLE",
            "所选设备 CUDA 不可用：torch 未检测到可用 GPU。",
            "请检查 NVIDIA 驱动/CUDA 环境；或在新建运行中明确选择 CPU（同一模型、float32、速度较慢）。",
            503,
        )
    path = _model_path()
    if not path.is_dir() or not _weight_files(path):
        raise ServiceError(
            "MODEL_UNAVAILABLE",
            f"本地模型不可用：{path}",
            "请检查 LABELING_MODEL_PATH 是否指向本地 Qwen3-Embedding-0.6B 目录（需含 config.json、tokenizer 与权重文件）。",
            503,
        )
    with _MODEL_STATE_LOCK:
        if _model is not None and _model_device == device and _model_dtype == dtype:
            return
    # 切换设备/精度前释放旧模型，4 GiB 显存不允许同时驻留两份。
    with _MODEL_STATE_LOCK:
        _model = None
        _model_device = None
        _model_dtype = None
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    try:
        from sentence_transformers import SentenceTransformer

        torch_dtype = torch.bfloat16 if dtype == "bfloat16" else torch.float32
        model_kwargs = {
            "torch_dtype": torch_dtype,
            "attn_implementation": "sdpa" if device == "cuda" else "eager",
        }
        with _MODEL_STATE_LOCK:
            _model_load_error = None
        loaded = SentenceTransformer(
            str(path),
            device=device,
            local_files_only=True,
            model_kwargs=model_kwargs,
        )
        loaded.max_seq_length = min(int(getattr(loaded, "max_seq_length", MAX_SEQ_LENGTH) or MAX_SEQ_LENGTH), MAX_SEQ_LENGTH)
        with _MODEL_STATE_LOCK:
            _model = loaded
            _model_device = device
            _model_dtype = dtype
            _model_load_error = None
    except torch.cuda.OutOfMemoryError as error:  # type: ignore[attr-defined]
        with _MODEL_STATE_LOCK:
            _model_load_error = f"CUDA out of memory: {error}"
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        raise ServiceError(
            "OUT_OF_MEMORY",
            "加载 Qwen3-Embedding-0.6B 时 CUDA 显存不足。",
            "请关闭其它占用显存的程序后重试，或在新建运行中明确选择 CPU（同一模型，速度较慢）。",
            503,
        ) from error
    except Exception as error:  # noqa: BLE001 - 向调用方返回可操作诊断
        message = str(error)
        with _MODEL_STATE_LOCK:
            _model_load_error = f"{type(error).__name__}: {message}"
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        if "out of memory" in message.lower():
            raise ServiceError(
                "OUT_OF_MEMORY",
                f"加载本地模型时显存不足：{message}",
                "请关闭其它占用显存的程序后重试，或在新建运行中明确选择 CPU（同一模型、float32）。",
                503,
            ) from error
        raise ServiceError(
            "MODEL_LOAD_FAILED",
            f"加载本地 Qwen3-Embedding-0.6B 失败：{type(error).__name__}: {message}",
            f"请确认 {path} 是完整的本地模型目录、依赖环境与 docs/qwen-local-runtime.md 一致，然后重启 pnpm dev:ml。",
            503,
        ) from error


def _ensure_loaded(device: str | None, dtype: str | None) -> tuple[str, str]:
    if device is None and dtype is None:
        with _MODEL_STATE_LOCK:
            if _model is None or _model_device is None or _model_dtype is None:
                raise ServiceError(
                    "MODEL_NOT_LOADED",
                    "尚未加载嵌入模型。",
                    "请先调用 POST /model/load（或由 Next 服务端在嵌入阶段加载）。",
                    409,
                )
            return _model_device, _model_dtype
    device = device or ("cuda" if torch.cuda.is_available() else "cpu")
    dtype = dtype or ("bfloat16" if device == "cuda" else "float32")
    _load_model(device, dtype)  # type: ignore[arg-type]
    return device, dtype


def _finite_matrix(value: list[list[float]], name: str, minimum_rows: int) -> np.ndarray:
    if len(value) < minimum_rows:
        raise ServiceError(
            "INVALID_REQUEST",
            f"{name} 至少需要 {minimum_rows} 行，收到 {len(value)} 行。",
            None,
            400,
        )
    widths = {len(row) for row in value}
    if len(widths) != 1:
        raise ServiceError("INVALID_REQUEST", f"{name} 的每一行维度必须一致。", None, 400)
    width = next(iter(widths))
    if width <= 0:
        raise ServiceError("INVALID_REQUEST", f"{name} 的维度必须大于 0。", None, 400)
    matrix = np.asarray(value, dtype=np.float64)
    if matrix.ndim != 2 or matrix.shape != (len(value), width) or not np.isfinite(matrix).all():
        raise ServiceError(
            "INVALID_REQUEST",
            f"{name} 必须是有限的二维数值数组（收到 {len(value)}×{width}）。",
            None,
            400,
        )
    return matrix


class LoadModelRequest(BaseModel):
    device: Literal["cuda", "cpu"]
    dtype: Literal["bfloat16", "float32"]


class EmbedRequest(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=512)
    batchSize: int = Field(default=32, ge=1, le=64)
    device: Literal["cuda", "cpu"] | None = None
    dtype: Literal["bfloat16", "float32"] | None = None


class UmapRequest(BaseModel):
    vectors: list[list[float]] = Field(min_length=3)
    nNeighbors: int = Field(ge=2, le=1000)
    minDist: float = Field(ge=0, le=1)
    nComponents: int = Field(ge=1, le=200)
    metric: Literal["cosine", "euclidean"]
    seed: int = Field(ge=0, le=2_147_483_647)


class HdbscanRequest(BaseModel):
    coordinates: list[list[float]] = Field(min_length=2)
    minClusterSize: int = Field(ge=2)
    minSamples: int | None = Field(default=None, ge=1)
    clusterSelectionMethod: Literal["eom", "leaf"] = "eom"
    clusterSelectionEpsilon: float = Field(default=0, ge=0)
    allowSingleCluster: bool = False


app = FastAPI(title="labeling-ml", version=SERVICE_VERSION)


@app.exception_handler(ServiceError)
async def service_error_handler(_request: Request, error: ServiceError) -> JSONResponse:
    return JSONResponse(
        status_code=error.status,
        content={"error": {"code": error.code, "message": error.message, "hint": error.hint}},
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, error: RequestValidationError) -> JSONResponse:
    issues = error.errors()
    first = issues[0] if issues else {}
    location = ".".join(str(part) for part in first.get("loc", [])) or "(request)"
    message = f"请求参数不合法（{location}）：{first.get('msg', '格式错误')}"
    return JSONResponse(
        status_code=400,
        content={"error": {"code": "INVALID_REQUEST", "message": message, "hint": None}},
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(_request: Request, error: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": f"本地计算服务内部错误：{type(error).__name__}: {error}",
                "hint": "可重试；若持续失败请查看 pnpm dev:ml 的终端日志并重启服务。",
            }
        },
    )


@app.get("/health")
def health() -> dict[str, Any]:
    return _health_payload()


@app.get("/model/status")
def model_status() -> dict[str, Any]:
    return {"model": _model_status(), "cuda": _cuda_status(), "libraries": _libraries()}


@app.post("/model/load")
def load_model(request: LoadModelRequest) -> dict[str, Any]:
    with _COMPUTE_LOCK:
        _load_model(request.device, request.dtype)
        return {"model": _model_status(), "cuda": _cuda_status(), "libraries": _libraries()}


def _token_counts(texts: list[str]) -> tuple[list[int], list[bool]]:
    model = _model
    max_length = int(getattr(model, "max_seq_length", MAX_SEQ_LENGTH) or MAX_SEQ_LENGTH)
    tokenizer = model.tokenizer
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        encoded = tokenizer(
            texts,
            add_special_tokens=True,
            truncation=False,
            padding=False,
            return_attention_mask=False,
            return_token_type_ids=False,
        )
    input_ids = encoded["input_ids"]
    counts = [int(len(ids)) for ids in input_ids]
    return counts, [count > max_length for count in counts]


@app.post("/embed")
def embed(request: EmbedRequest) -> dict[str, Any]:
    with _COMPUTE_LOCK:
        try:
            _ensure_loaded(request.device, request.dtype)
        except ServiceError:
            raise
        if _model is None:
            raise ServiceError("MODEL_NOT_LOADED", "尚未加载嵌入模型。", None, 409)
        counts, token_truncated = _token_counts(request.texts)
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                embeddings = _model.encode_document(
                    request.texts,
                    batch_size=min(int(request.batchSize), 64),
                    show_progress_bar=False,
                    convert_to_numpy=True,
                    normalize_embeddings=True,
                )
            array = np.asarray(embeddings, dtype=np.float32)
            if array.ndim != 2 or array.shape[0] != len(request.texts) or array.shape[1] <= 0:
                raise RuntimeError(f"模型返回了意外的嵌入形状：{array.shape}")
            if not np.isfinite(array).all():
                raise RuntimeError("模型返回了非有限的嵌入值")
            # BF16 的 normalize_embeddings 在低精度下只做到近似归一化（实测范数偏差可达 1e-3 以上）。
            # 为了让每个视角嵌入严格满足规格里的 L2 归一化（也是组合向量公式的前提），
            # 在这里用更高的 float64 精度再归一化一次后回到 float32。
            norms = np.linalg.norm(array.astype(np.float64), axis=1, keepdims=True)
            if not np.isfinite(norms).all() or np.any(norms <= 1e-12):
                raise RuntimeError("模型返回了零向量或非法范数")
            array = (array.astype(np.float64) / norms).astype(np.float32)
            return {
                "vectors": array.tolist(),
                "dimension": int(array.shape[1]),
                "count": int(array.shape[0]),
                "tokenCounts": counts,
                "tokenTruncated": token_truncated,
                "model": _model_status(),
            }
        except torch.cuda.OutOfMemoryError as error:  # type: ignore[attr-defined]
            gc.collect()
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
            raise ServiceError(
                "OUT_OF_MEMORY",
                "CUDA 显存不足，无法完成本批文本嵌入。",
                f"请减小批量（当前 {request.batchSize}）或降低每个视角的最大字符数后重试；也可以在新建运行中明确选择 CPU（同一模型、较慢）。",
                503,
            ) from error
        except Exception as error:  # noqa: BLE001
            message = str(error)
            if "out of memory" in message.lower():
                gc.collect()
                if torch.cuda.is_available():
                    torch.cuda.empty_cache()
                raise ServiceError(
                    "OUT_OF_MEMORY",
                    f"嵌入时显存不足：{message}",
                    f"请减小批量（当前 {request.batchSize}）或降低每个视角的最大字符数后重试，或明确选择 CPU。",
                    503,
                ) from error
            raise ServiceError(
                "INFERENCE_FAILED",
                f"本地 Qwen 嵌入失败：{type(error).__name__}: {message}",
                "可重试；若持续失败请重启 pnpm dev:ml 并检查终端日志。",
                500,
            ) from error


@app.post("/umap")
def umap_endpoint(request: UmapRequest) -> dict[str, Any]:
    with _COMPUTE_LOCK:
        matrix = _finite_matrix(request.vectors, "vectors", 3)
        count = int(matrix.shape[0])
        effective_neighbors = min(request.nNeighbors, max(2, count - 1))
        effective_components = min(request.nComponents, max(1, count - 1))
        if effective_components < 1:
            raise ServiceError("INVALID_REQUEST", "记录太少，无法完成 UMAP 降维。", None, 400)
        try:
            import umap as umap_module

            umap_version = str(getattr(umap_module, "__version__", _package_version("umap-learn")))
            fallback: str | None = None

            def fit(init: str) -> np.ndarray:
                reducer = umap_module.UMAP(
                    n_neighbors=int(effective_neighbors),
                    n_components=int(effective_components),
                    min_dist=float(request.minDist),
                    metric=request.metric,
                    random_state=int(request.seed),
                    init=init,
                    n_jobs=1,
                    verbose=False,
                )
                return np.asarray(reducer.fit_transform(matrix.astype(np.float32)), dtype=np.float64)

            try:
                coordinates = fit("spectral")
                init_used = "spectral"
            except Exception as error:  # noqa: BLE001 - 谱初始化在极小/不连通数据上可能失败
                fallback = f"{type(error).__name__}: {str(error)[:300]}"
                coordinates = fit("random")
                init_used = "random"
            if (
                coordinates.ndim != 2
                or coordinates.shape != (count, effective_components)
                or not np.isfinite(coordinates).all()
            ):
                raise RuntimeError(f"UMAP 返回了意外的坐标形状：{coordinates.shape}")
            return {
                "coordinates": coordinates.tolist(),
                "effective": {
                    "nNeighbors": int(effective_neighbors),
                    "nComponents": int(effective_components),
                    "minDist": float(request.minDist),
                    "metric": request.metric,
                    "seed": int(request.seed),
                    "init": init_used,
                },
                "umapVersion": umap_version,
                "fallback": fallback,
            }
        except ServiceError:
            raise
        except Exception as error:  # noqa: BLE001
            raise ServiceError(
                "UMAP_FAILED",
                f"UMAP 降维失败：{type(error).__name__}: {error}",
                "可尝试减小 n_neighbors / n_components 或调整 min_dist 后新建运行；也可重试失败阶段。",
                500,
            ) from error


@app.post("/hdbscan")
def hdbscan_endpoint(request: HdbscanRequest) -> dict[str, Any]:
    with _COMPUTE_LOCK:
        matrix = _finite_matrix(request.coordinates, "coordinates", 2)
        count = int(matrix.shape[0])
        if request.minClusterSize > count:
            raise ServiceError(
                "INVALID_REQUEST",
                f"min_cluster_size（{request.minClusterSize}）不能大于记录数（{count}）。",
                "请减小 min_cluster_size 或增加数据后新建运行。",
                400,
            )
        try:
            import sklearn
            from sklearn.cluster import HDBSCAN

            clusterer = HDBSCAN(
                min_cluster_size=int(request.minClusterSize),
                min_samples=None if request.minSamples is None else int(request.minSamples),
                cluster_selection_method=request.clusterSelectionMethod,
                cluster_selection_epsilon=float(request.clusterSelectionEpsilon),
                allow_single_cluster=bool(request.allowSingleCluster),
                metric="euclidean",
                copy=True,
            )
            labels = clusterer.fit_predict(matrix)
            probabilities = np.asarray(clusterer.probabilities_, dtype=np.float64)
            if labels.shape != (count,) or probabilities.shape != (count,):
                raise RuntimeError("HDBSCAN 返回的标签/概率长度不一致")
            if not np.isfinite(probabilities).all():
                raise RuntimeError("HDBSCAN 返回了非有限的成员强度")
            labels_list = [int(value) for value in labels.tolist()]
            probability_list = [float(min(1.0, max(0.0, value))) for value in probabilities.tolist()]
            cluster_ids = {label for label in labels_list if label >= 0}
            return {
                "labels": labels_list,
                "probabilities": probability_list,
                "clusterCount": len(cluster_ids),
                "noiseCount": sum(1 for label in labels_list if label == -1),
                "sklearnVersion": str(sklearn.__version__),
            }
        except ServiceError:
            raise
        except Exception as error:  # noqa: BLE001
            raise ServiceError(
                "HDBSCAN_FAILED",
                f"HDBSCAN 聚类失败：{type(error).__name__}: {error}",
                "可调整 min_cluster_size / min_samples 后新建运行；也可重试失败阶段。",
                500,
            ) from error
