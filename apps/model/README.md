# apps/model · VecScope 的本地模型计算服务

这里集中存放 VecScope 的模型侧代码、启动/停止脚本、Python 依赖和 Qwen 基准资料：

- `app.py`、`run.py`、`__init__.py`：仅监听回环地址的 FastAPI 计算服务，负责本地 Qwen 嵌入、UMAP 与 HDBSCAN。
- `scripts/start.mjs`、`scripts/stop.mjs`：启动/停止计算服务；根目录的 `pnpm dev:ml`、`pnpm ml:stop` 只是它们的 pnpm 封装。
- `requirements.txt`、`requirements.lock.txt`：模型与计算服务直接依赖及锁定环境。
- `benchmark/`：Qwen3-Embedding-0.6B 本地性能基准脚本、结果和运行日志。
- `.env.example`：模型服务相关的环境变量示例。

`apps/web` 与 `packages/server` 不直接加载模型：Next.js 服务端只调用本服务的回环 HTTP 接口，契约见 `docs/ml-service.md`。

## 本地运行

从仓库根目录执行（需要先 `pnpm install`）：

```powershell
pnpm dev:ml          # 启动 apps/model 的计算服务（默认 127.0.0.1:8765）
pnpm ml:stop         # 停止计算服务
pnpm dev             # 同时启动 Next.js 与计算服务
```

Python 虚拟环境与 Qwen 权重也在这个应用内：`apps/model/.venv` 与 `apps/model/models/Qwen3-Embedding-0.6B`（默认读取；也可设置 `LABELING_PYTHON` / `LABELING_MODEL_PATH` 指向其他本地位置）。启动脚本仍兼容旧的仓库根 `.venv` / `models` 布局。详见根 README 的“前置要求”和 `docs/qwen-local-runtime.md`。

## 依赖与基准

```powershell
apps\model\.venv\Scripts\python.exe -m pip install -r apps\model\requirements.txt
apps\model\.venv\Scripts\python.exe apps\model\benchmark\benchmark_embedding.py
apps\model\.venv\Scripts\python.exe apps\model\benchmark\benchmark_embedding.py --device cpu --suite short --out benchmark_cpu_short.json
```

完整的 HTTP 接口、数据制品、缓存与重试语义见 `docs/ml-service.md`；环境与性能实测见 `docs/qwen-local-runtime.md`。
