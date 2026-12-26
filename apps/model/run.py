"""Start the local ML compute service on 127.0.0.1 only.

Usage (the pnpm wrapper resolves the repository .venv and forwards env vars):
  pnpm dev:ml

Environment:
  LABELING_ML_PORT     default 8765
  LABELING_MODEL_PATH  default apps/model/models then <repo>/models/Qwen3-Embedding-0.6B
  LABELING_DATA_DIR    default <repo>/data (used for the local ml-service.pid)
"""

from __future__ import annotations

import atexit
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")


def _data_dir() -> Path:
    configured = os.environ.get("LABELING_DATA_DIR", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    return ROOT / "data"


def _model_path() -> Path:
    configured = os.environ.get("LABELING_MODEL_PATH", "").strip()
    if configured:
        return Path(configured).expanduser()
    candidates = [
        HERE / "models" / "Qwen3-Embedding-0.6B",
        ROOT / "models" / "Qwen3-Embedding-0.6B",
    ]
    return next((candidate for candidate in candidates if candidate.exists()), candidates[1])


def main() -> None:
    import uvicorn

    raw_port = os.environ.get("LABELING_ML_PORT", "8765").strip() or "8765"
    try:
        port = int(raw_port)
    except ValueError:
        print(f"[labeling-ml] LABELING_ML_PORT 不是合法端口：{raw_port!r}", file=sys.stderr)
        raise SystemExit(2)
    if not (1 <= port <= 65535):
        print(f"[labeling-ml] LABELING_ML_PORT 超出端口范围：{port}", file=sys.stderr)
        raise SystemExit(2)

    data_dir = _data_dir()
    data_dir.mkdir(parents=True, exist_ok=True)
    pid_file = data_dir / "ml-service.pid"
    pid_file.write_text(str(os.getpid()), encoding="utf-8")

    def cleanup_pid() -> None:
        try:
            if pid_file.read_text(encoding="utf-8").strip() == str(os.getpid()):
                pid_file.unlink(missing_ok=True)
        except OSError:
            pass

    atexit.register(cleanup_pid)
    print(
        f"[labeling-ml] listening on http://127.0.0.1:{port} (local only); "
        f"model={_model_path()}",
        flush=True,
    )
    try:
        uvicorn.run(
            "app:app",
            host="127.0.0.1",
            port=port,
            log_level="info",
            access_log=True,
            app_dir=str(HERE),
        )
    finally:
        cleanup_pid()


if __name__ == "__main__":
    main()
