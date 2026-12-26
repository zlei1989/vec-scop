# Qwen3-Embedding-0.6B 离线预计算可行性检查

- 检查时间：2026-12-26（Asia/Shanghai）
- 方式：只读环境检查 + 轻量网络探测。**未安装任何 Python 包，未下载模型权重，未修改工作区（本报告除外）。**
- **结论：方案 A 可行且推荐。A 没有硬阻塞。** 需要装依赖、下载约 1.21 GB 模型；用本机已有的 uv 管理版 CPython 3.12.15，不要用默认 `python3`（3.10.20）。B 目前没有可用凭证，C 只在以后确实跑不通 A 时再启用并明确标注。
- 关键结果：本机已装 Python 3.12.15（uv 管理）、Apple M4 Pro / 24 GB / 20 核 GPU、磁盘剩 34 GiB；没有任何 ML 包，也没有本地 embedding 模型缓存；huggingface.co 直连超时，但 hf-mirror.com 与 modelscope.cn 均可取到该模型及其文件；模型仓总 1,207,489,041 B（1.207 GB），其中 `model.safetensors` 1,191,586,416 B。
- 两个容易踩的坑：
  1. 代码侧沙箱（workspace-write）拒绝写 `~/.cache`；uv 在默认缓存下直接报 `Could not acquire lock ... Operation not permitted`。执行安装/下载时要把 `UV_CACHE_DIR`、`HF_HOME` 指到工作区（或 `/tmp`），pip 用 `--no-cache-dir`/`PIP_CACHE_DIR`；模型不要用默认的 `~/.cache/huggingface`。
  2. 默认 `python3` 是 3.10.20，装不了最新 torch 2.16 / transformers 5.27（它们要求 Python ≥3.11）；最新的 numpy/scipy/scikit-learn 又要求 ≥3.12。因此应直接使用本机 uv 管理的 3.12.15。

## 1. 解释器、依赖、硬件、磁盘

| 项目 | 检测结果 |
|---|---|
| 系统/硬件 | macOS 26.0.1（25A362），Apple M4 Pro，20 核 GPU，Metal 4，24 GiB 内存，arm64 |
| 默认 `python3` | 3.10.20（`/Users/zhanglei1120/.openclaw/bin/python3`） |
| 其它解释器 | `/opt/homebrew/bin/python3.11` = 3.11.15；`/usr/bin/python3` = 3.9.6 |
| uv 管理版 Python | **3.12.15**，`/Users/zhanglei1120/.local/share/uv/python/cpython-3.12-macos-aarch64-none/bin/python3.12` |
| 工具 | uv 0.13.1、pip 26.1.2、Node v24.19.0、pnpm 12.4.2 |
| ML 包 | **全部未安装**：torch、transformers、sentence-transformers、umap-learn、scikit-learn、numpy 在 3.10、3.11、3.12、3.9 四个解释器中均 import 失败；3.10 只有 pip/setuptools |
| GPU 加速 | CUDA 不适用；Apple M4 Pro + Metal 4。因 torch 尚未安装，无法执行 `torch.backends.mps.is_available()` 实测；装完 torch 后 MPS 可用是预期，需复验，CPU 也可兜底 |
| 磁盘 | 数据卷 460 GiB，已用 93%，**可用 34 GiB**；足够装依赖（约 2–3 GB）和模型（1.21 GB） |

版本/平台要点：

- PyPI 当前最新：torch 2.16.0（requires_python ≥3.11）、transformers 5.27.1（≥3.11）、sentence-transformers 6.3.0（≥3.10）、umap-learn 0.6.1（≥3.10）、torch 的 macOS arm64 轮子 125 MB。
- numpy 2.5.5、scipy 1.18.1、scikit-learn 1.10.0 当前最新版均要求 Python ≥3.12；所以 **3.12.15 能直接用最新全家桶**。
- 若用 3.11，pip 会回退到 numpy 2.4.6、scipy 1.17.1、scikit-learn 1.9.1 等 3.11 兼容版本（也能用，但没必要）。若用默认 3.10，则 torch/transformers 也要装旧版，不建议。
- `/opt/homebrew/bin/python3.11` 的 `platform.mac_ver()` 返回空元组，uv 直接判定为 “Broken Python installation”，**不要用这个 3.11**。uv 管理的 3.12.15 的 `platform.mac_ver()` 正常返回 macOS 26.0.1，且已在 `/tmp` 验证可以创建 venv。
- 所需包都有 CPython 3.12 arm64 wheel（torch 2.16.0、numpy 2.5.5、scipy 1.18.1、scikit-learn 1.10.0、numba 0.68.1、llvmlite 0.50.0、tokenizers 等），预计不需要本地编译。
- sentence-transformers 6.3.0 要求 transformers ≥5.0、<6.0 且 tokenizers ≥0.19；transformers 5.27.1 要求 tokenizers <0.24，pip 会自动选 0.23.x（其 abi3 轮子支持 3.11+，3.12 可用）。

### 沙箱实测限制

- 本会话 DSH 权限是 workspace-write。`touch ~/.cache/...` 被拒；`uv python list` 因无法创建 `~/.cache/uv/.tmp*` 而失败。
- 验证：`UV_CACHE_DIR=/tmp/embedcheck-uv uv python list --only-installed` 成功；`/tmp` 可写。
- 因此后续安装/下载请显式设置缓存目录（见第 6 节命令）。如果 lead 所在会话权限更宽，这条可放宽，但显式设置无害。

## 2. 本地模型缓存

以下位置均不存在或为空：

- `~/.cache/huggingface`、`~/.cache/huggingface/hub`
- `~/.cache/modelscope`
- `~/.ollama`、`~/.lmstudio`、`~/Library/Application Support/LM Studio`
- `~/Library/Caches/huggingface`、`~/Library/Caches/modelscope`、`~/Library/Caches/ollama`
- `~/.cache/torch`、`~/.cache/sentence_transformers`
- `ollama` 命令不存在

另外，在 `~` 下 4–6 层内搜索未发现 `Qwen3-Embedding*`、`bge-*`、`gte-large*`、`e5-large*`、`*.gguf`、`*.safetensors`；没有可复用的 embedding 模型权重。`~` 下唯一相关的是别处项目里的 JS 库：`~/Coding/likecode-nex/node_modules/@huggingface/transformers`（v3.8.1，无模型权重）。`~/.cache/uv` 中有 482 MB 缓存，但未发现 torch/transformers 包。

## 3. 网络可达性（全部为小请求/HEAD，带超时）

| 目标 | 结果 |
|---|---|
| huggingface.co | **连接超时**（10 s，HTTP 000） |
| hf-mirror.com | **200**；首页 0.79 s；模型 API/树/config/文件均可达 |
| modelscope.cn | **200**；首页 0.36 s；模型页、文件列表、resolve 文件均可达 |
| pypi.org | **200**；首页 0.63 s；但 `/simple/` 页有 50.5 MB，10 s 只流式读到 1.58 MB（索引慢） |
| PyPI 国内镜像 | 阿里/腾讯/清华 `/simple/` 均 200，页面耗时约 3–7 s |
| npmjs / npmmirror / jsdelivr | 200；npmmirror 0.25 s（只有浏览器方案才需要） |
| github.com、raw.githubusercontent.com | 连接超时；api.github.com 200 |

### Qwen/Qwen3-Embedding-0.6B 可达性与文件大小

通过 hf-mirror 的 Hugging Face API 和文件树确认（huggingface.co 本身不可直连，但镜像可见同一 model id）：

- 模型公开、`gated=false`，无需 HF_TOKEN；当前 revision：`97b0c614be4d77ee51c0cef4e5f07c00f9eb65b3`（lastModified 2026-04-20）。
- **仓库共 13 个文件，总计 1,207,489,041 B = 1.207 GB（1.125 GiB）**。
- **`model.safetensors` = 1,191,586,416 B（1.192 GB）**；其余为 tokenizer/vocab/merges/config，约 16 MB。
- 可达性：hf-mirror 的模型 API 200、文件树 200、`config.json` 200（727 B）；`model.safetensors` HEAD 返回 200，`x-linked-size`/`Content-Length` = 1,191,586,416，302 后到 `cas-bridge.xethub.hf.co`（Xet CDN）也返回 200。
- ModelScope 备份：模型页 200、文件列表 API 200、`model.safetensors` HEAD 200；与 HF 同 sha256（`0437e45c...23fd`）。
- 设置环境变量 `HF_ENDPOINT=https://hf-mirror.com` 即可让 huggingface_hub 走镜像；当前环境里没有设置 `HF_ENDPOINT`。

### 下载速度/耗时估算

未实际下载权重（按约束只做 HEAD/小文件探测）。用同一仓库的非权重文件测得：

| 文件/来源 | 大小 | 平均速度 |
|---|---|---|
| hf-mirror `tokenizer.json` | 11.4 MB | ≈3.26 MB/s |
| hf-mirror `merges.txt` | 1.67 MB | ≈0.79 MB/s（小文件受延迟影响大） |
| ModelScope `merges.txt` | 1.67 MB | ≈3.55 MB/s |

按实测 0.8–3.5 MB/s 估算，**1.207 GB 权重约需 6–25 分钟**；若稳定在 3 MB/s 左右约 6–7 分钟。Xet CDN 权重通道未实测，可能更快或更慢。依赖包约 0.3–0.4 GB，预计再加 1–5 分钟（取决于镜像）。**整套 10–30 分钟量级**。没有网络/磁盘的硬阻塞。

## 4. 环境变量里的 API 与本地服务

只查看变量名和非空状态，未打印任何值（长度也未展开）：

- 已设置：`AIEVAL_PROBE_GATEWAY_BASE_URL`、`AIEVAL_PROBE_CC_MODEL`、`LIKECODE_LLM_URL`、`PING_AUTH`。
- 未设置：`OPENAI_API_KEY`、`DASHSCOPE_API_KEY`、`QWEN_API_KEY`、`HF_TOKEN`、`HUGGINGFACE_HUB_TOKEN`、`MODEL_SCOPE_API_TOKEN`。
- 也没有 `HF_ENDPOINT`、`http_proxy`/`HTTPS_PROXY` 等代理设置。

判断：前三个名称像内部 LLM 网关/模型配置，权限相关的是 `PING_AUTH`；**无法仅凭变量名确认是否存在 embedding 接口或该接口是不是 Qwen3-Embedding**。按约束我未读取端点值，也没有向内部网关发请求。若要通过它们做 B，需要 lead/用户明确允许读取并使用这些值，并确认 `/embeddings` 能力和模型身份；否则不能用来支撑“Qwen3-Embedding-0.6B”这个声明。

本地推理服务：

- `127.0.0.1` 的 11434（Ollama 默认）、8000、8080、8001、1234、3000 端口均无服务。
- 5000 端口是 macOS AirPlay Receiver（`Server: AirTunes`，返回 403），不是推理服务。
- 无 `ollama` 命令，无 LM Studio/Ollama 缓存。
- 说明：`ps` 命令在沙箱中被拒，以上主要依据端口探测、二进制和缓存/模型目录检查。

**B 结论：目前没有可直接使用的 embedding API。** 没有 OpenAI/DashScope/Qwen 密钥，也没有本地 embedding 服务；仅有 4 个未验证的内部网关/认证相关变量。

## 5. 浏览器端（transformers.js / ONNX）判断

结论：**技术上能加载，但对这个演示不现实、不推荐。** 它只能在浏览器内跑一份量化后的真模型，和离线预计算相比没有任何额外可信度，却引入首屏 541 MB 级下载、WebGPU 依赖和本地文件/跨域问题。

依据：

- 存在官方 ONNX 社区转换：`onnx-community/Qwen3-Embedding-0.6B-ONNX`，`library_name: transformers.js`、`pipeline_tag: feature-extraction`，config 架构为 `Qwen3Model`。其 README 给出了直接可用的 Transformers.js 示例：
  `pipeline("feature-extraction", "onnx-community/Qwen3-Embedding-0.6B-ONNX", { dtype: ..., device: "webgpu" })`，`extractor(texts, { pooling: "last_token", normalize: true })`。
- `last_token` pooling 对 Qwen3 embedding 的支持是后续补上的（transformers.js PR #1335；PR #1964 修复批量时未按 attention mask 取最后一个真实 token 的问题）。本机别处项目中的 `@huggingface/transformers` 3.8.1 源码已含 `last_token`。npm 最新 `@huggingface/transformers` 是 4.3.2，包本身不大（npm unpacked 约 10 MB），大头是模型文件。
- ONNX 文件大小（HF 文件树实测，含外置数据文件）：

| 精度/变体 | 下载大小 |
|---|---|
| fp32（model.onnx + model.onnx_data） | 约 2.4 GB |
| fp16 | 约 1.2 GB |
| q8 / uint8 / quantized | 613.5 MB（约 585 MiB） |
| q4f16 | 567.5 MB（约 541 MiB） |
| q4 | 914.1 MB |
| bnb4 | 886.6 MB |

- 有第三方汇总也给出相同量级：WebGPU q4f16 首次下载 541.2 MiB，WASM fallback 的 uint8 为 585.1 MiB（[localmodel.run](https://localmodel.run/browser/qwen3-embedding-0.6b)）。
- 1024 维输出本身不是瓶颈（只有几 KB）；瓶颈是 0.6B / 28 层的首次加载与推理，以及约 541–613 MiB 的模型传输。要实用必须走 WebGPU（Chrome/Edge、Safari 26+；Firefox 支持不完整）；没有 WebGPU 会回退 WASM，明显更慢。q4f16 的数值精度也低于服务端 bf16/fp32，相似度排名可能有细微差异。
- 当前页面在上下文中是 `file://` URL。此时从浏览器 `fetch()` 远程模型会受跨域/本地文件规则限制，直接加载本地模型也不可靠；若走浏览器内推理，需要额外起本地 HTTP 服务、配置 hf-mirror/模型静态资源的 CORS，并把约 541 MiB 的资产纳入演示分发，这和“离线打开页面看真实预计算”相比只增加脆弱性。
- 结论：把它当作备选技术验证可以；正式演示用 A 的离线向量 + 静态 JSON，更稳定也更诚实（可以用原始 bf16 输出，且 CORS/WebGPU/浏览器版本都与演示无关）。若一定要浏览器内跑，必须标明是量化版本，并接受首次下载 541 MiB+。

## 6. 结论与建议

### A（推荐，可行）：立即离线跑真实 Qwen3-Embedding-0.6B 预计算

**需要安装的包（Python 3.12.15 venv）**：torch、transformers、sentence-transformers、umap-learn、scikit-learn、numpy。GPU 不需要额外 CUDA 包；macOS arm64 的 torch wheel 自带 MPS。UMAP 依赖的 numba/llvmlite 会自动带入。

```bash
cd /Users/zhanglei1120/Workspaces/tmp/人才画像

# 沙箱下 ~/.cache 不可写，显式把缓存放进工作区
export UV_CACHE_DIR="$PWD/.cache/uv"
export HF_HOME="$PWD/.cache/huggingface"

# 用 uv 管理版 3.12.15（本机已有），不要用默认 python3=3.10
uv venv .venv-embed --python 3.12
# 也可显式指定：
# uv venv .venv-embed --python /Users/zhanglei1120/.local/share/uv/python/cpython-3.12-macos-aarch64-none/bin/python3.12

# PyPI 官方索引很慢；用阿里镜像。uv 0.13 的索引参数是 --default-index
uv pip install --python .venv-embed/bin/python \
  --default-index https://mirrors.aliyun.com/pypi/simple/ \
  torch transformers sentence-transformers umap-learn scikit-learn numpy

# 下载模型（约 1.21 GB；不要下载到 ~/.cache）
HF_ENDPOINT=https://hf-mirror.com \
.venv-embed/bin/python - <<'PY'
from huggingface_hub import snapshot_download
snapshot_download("Qwen/Qwen3-Embedding-0.6B", local_dir="models/Qwen3-Embedding-0.6B")
PY

# 验证 torch + MPS + 输出维度（应 print 1024）
.venv-embed/bin/python - <<'PY'
import torch
from sentence_transformers import SentenceTransformer
print("torch", torch.__version__, "mps_available", torch.backends.mps.is_available())
device = "mps" if torch.backends.mps.is_available() else "cpu"
m = SentenceTransformer("models/Qwen3-Embedding-0.6B", device=device)
v = m.encode(["示例：AI 研发五级评估"], normalize_embeddings=True)
print(v.shape)   # (1, 1024)
PY
```

操作说明：

- 若 Xet 下载卡住或报错，重试时加 `HF_HUB_DISABLE_XET=1`，走普通 HTTP 下载；hf-mirror 的 `resolve` 文件已实测可达（HEAD 直达 Xet CDN 200）。
- 若 hf-mirror 某些文件缺失，备选 ModelScope（先装 modelscope，或直接用其 API）：
  ```bash
  uv pip install --python .venv-embed/bin/python \
    --default-index https://mirrors.aliyun.com/pypi/simple/ modelscope
  MODELSCOPE_CACHE="$PWD/.cache/modelscope" \
  .venv-embed/bin/python -c "from modelscope import snapshot_download; snapshot_download('Qwen/Qwen3-Embedding-0.6B', local_dir='models/Qwen3-Embedding-0.6B')"
  ```
- 模型卡要求 transformers ≥4.51.0、sentence-transformers ≥2.7.0（当前 3.12 解析到最新版即可）。若最新版组合遇到兼容问题，优先改用模型卡的 Transformers 原生示例（`AutoTokenizer` + `AutoModel` + `last_token_pool`），再退到较旧版本组合；不是硬阻塞。
- 预计算流程：`SentenceTransformer.encode(..., normalize_embeddings=True)` 得到 1024 维向量 → 保存原始向量（bf16/fp32 转 float32 即可）→ `umap.UMAP(n_neighbors=min(15, n-1), metric="cosine", random_state=42).fit_transform(...)` 得到 2D → 与标签向量矩阵做点积即余弦相似度 → 写静态 JSON。标签建议作为文档向量（不加 query instruction）；query 可按模型卡加 `Instruct: ...\nQuery:`。务必固定并记录：model id、revision `97b0c614be4d77ee51c0cef4e5f07c00f9eb65b3`、pooling=last_token、normalize、指令模板、随机种子。
- 磁盘/内存：新增约 2–3 GB（venv + 1.21 GB 模型），当前剩余 34 GiB；内存 24 GB 足够。CPU 也能完成，MPS 是预期加速。
- 预计耗时：模型下载约 6–25 分钟（实测非权重文件 0.8–3.5 MB/s 推算），包安装约数分钟，几十条短标签的推理预计秒级到 1 分钟内（未实测）；总计 10–30 分钟量级。
- 交付注意：如果页面以 `file://` 打开，`fetch('vectors.json')` 常被浏览器拦截；用 `<script src="vectors.js">` 暴露全局变量，或用一个本地 HTTP server 打开演示页。生成的数据文件不要放 1024 维 × 大量条目的未压缩 float64；按演示需要的标签数保存即可。

### B（不推荐作为主方案）

目前无 `OPENAI_API_KEY`/`DASHSCOPE_API_KEY`/`QWEN_API_KEY`/HF token，无本地推理服务；只有 4 个未验证的内部网关/认证相关变量（未检查值/能力）。除非 lead/用户能确认某个内部 endpoint 支持 embeddings 且服务的就是 Qwen3-Embedding-0.6B，否则不能用它来声称“由 Qwen3-Embedding-0.6B 生成”。即使使用，也应如实标注模型来源；用别的 embedding 模型则属于替代方案，不是 A。

### C（最后备选，诚实标注）

只有在模型下载/安装最终失败且没有可用 API 时才考虑。届时页面须明确标注“演示用模拟/替代向量，非 Qwen3-Embedding-0.6B 真实输出”，不要保留真实模型的措辞。目前看没必要走到这一步。

## 7. 主要依据/外部资料

- [Qwen3-Embedding-0.6B 模型卡](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B)：0.6B、28 层、32K、1024 维（MRL 32–1024）、instruction-aware；要求 transformers≥4.51.0、sentence-transformers≥2.7.0。
- [onnx-community/Qwen3-Embedding-0.6B-ONNX](https://huggingface.co/onnx-community/Qwen3-Embedding-0.6B-ONNX)：Transformers.js feature-extraction 用法、`last_token` pooling、各精度文件。
- [transformers.js PR #1335](https://github.com/huggingface/transformers.js/pull/1335)（新增 `last_token` pooling）与 [PR #1964](https://github.com/huggingface/transformers.js/pull/1964)（批处理 pooling 修正）。
- [localmodel.run：Qwen3-Embedding-0.6B 浏览器下载量](https://localmodel.run/browser/qwen3-embedding-0.6b)：WebGPU q4f16 541.2 MiB、WASM uint8 585.1 MiB、量化档位尺寸。
- PyPI JSON 元数据（torch 2.16.0 / transformers 5.27.1 / sentence-transformers 6.3.0 / umap-learn 0.6.1 / numpy 2.5.5 / scipy 1.18.1 / scikit-learn 1.10.0 的 requires_python 与 macOS arm64 轮子）；HF API 与 hf-mirror 文件树（Qwen3-Embedding-0.6B 及 ONNX 文件大小）；ModelScope 文件列表 API。以上均为本次 2026-12-26 检查时点结果。
