# Qwen3-Embedding-0.6B 本地环境与性能测试

测试日期：2026-12-25（Asia/Shanghai）  
机器：Intel Core i7-1260P / 15.7 GiB RAM / NVIDIA GeForce RTX 2050 4 GiB / Windows 11

## 结论

**可以跑，RTX 2050 的 4 GiB 显存对日常文本块完全够用。** 实测（BF16、SDPA、未使用 `torch.compile`）：

- 单条短查询（带模型自带的 query 指令）：中位 **46.3 ms**，约 21.6 次/秒
- 约 11 token 的短中文批量：峰值 **315.7 条/秒**（batch 64）
- 512 token 的文档：约 **5.2 条/秒**、**2670 token/秒**（batch 4 起吞吐基本饱和）
- 单条文本：2048 token 约 1.71 秒；4096 token 约 6.91 秒但已打满 4 GiB；**8192 token 在 batch=1 下 OOM**
- 4 GiB 显存下建议把长文档切到 **1–2K token 一块**；32K 是模型的上下文上限，不是这张卡的舒适区

> 实测证明模型确实在工作：用自带指令把 `"Which planet is known as the Red Planet?"` 与三篇文档做余弦相似度，
> Mars 文档排第一（GPU BF16：0.6096；CPU FP32：0.6103），Jupiter 0.4356、Photosynthesis 0.1905。

## 已安装的内容

| 组件 | 版本 / 位置 |
|---|---|
| 虚拟环境 | `apps\model\.venv\`（Python 3.12.10，独立于系统 Python） |
| PyTorch | `2.11.0+cu128`（CUDA 12.8 运行时；`torch.cuda.is_available() == True`） |
| transformers | `5.27.1` |
| sentence-transformers | `6.3.0` |
| huggingface_hub | `2.8.0` |
| 模型 | `apps\model\models\Qwen3-Embedding-0.6B\`（595,776,512 参数，1024 维向量，支持 query/document 指令） |
| 完整锁定依赖 | `apps/model/requirements.lock.txt`（49 个包，`pip check` 通过） |

模型权重来自 `hf-mirror.com`（本次直连 huggingface.co 超时），对应 Qwen 仓库提交
`97b0c614be4d77ee51c0cef4e5f07c00f9eb65b3`。`model.safetensors` 为 1,191,586,416 字节，
SHA-256 `0437e45c94563b09e13cb7a64478fc406947a93cb34a7e05870fc8dcd48e23fd`，已校验。
模型可完全离线加载（`local_files_only=True`）。

磁盘占用：`apps/model/.venv` 约 4.63 GB，模型约 1.12 GB；工作目录在 D 盘，测试结束后 D 盘剩余约 4.2 GB。

## 快速使用

```powershell
# 重跑完整 GPU 基准（结果覆盖写入 benchmark_results.json）
.\apps\model\.venv\Scripts\python.exe apps\model\benchmark\benchmark_embedding.py

# 只跑短文本的 CPU 基准
.\apps\model\.venv\Scripts\python.exe apps\model\benchmark\benchmark_embedding.py --device cpu --dtype float32 --suite short --out benchmark_cpu_short.json

# 查看脚本参数
.\apps\model\.venv\Scripts\python.exe apps\model\benchmark\benchmark_embedding.py --help
```

在自己的代码里加载（模型已在工作目录，无需联网）：

```python
import torch
from sentence_transformers import SentenceTransformer

model = SentenceTransformer(
    "apps/model/models/Qwen3-Embedding-0.6B",
    device="cuda",
    local_files_only=True,
    model_kwargs={"torch_dtype": torch.bfloat16, "attn_implementation": "sdpa"},
)
query = "这条评论在说什么？"
docs = ["模型训练需要数据标注。", "今天的天气很好。"]
query_vec = model.encode_query(query, normalize_embeddings=True)
doc_vecs = model.encode_document(docs, normalize_embeddings=True)
scores = doc_vecs @ query_vec        # 归一化后为余弦相似度
```

检索场景中，query 侧建议用 `encode_query`（会自动加模型配置里的检索指令），document 侧用 `encode_document`。

## GPU 测试结果（RTX 2050 4 GiB，BF16）

测试口径：每次计时包含 tokenize、前向、last-token pooling、L2 归一化和转 NumPy；已预热，表中为重复计时的中位数。
短文本基准由 32 条中文短句循环成每轮 128 条，平均 **10.9 token/条**（8–14）。除特别说明外重复 3 次；2048/4096 token 单条测试重复 2 次。
「PyTorch 峰值」= `max_memory_allocated`（含权重和激活）；「驱动占用」= 显存总量 − `mem_get_info` 空闲值（含 CUDA 上下文等）。

### 短文本：batch size 扫描

| batch | 中位耗时 | 吞吐（条/秒） | 约 ms/条 | PyTorch 峰值 |
|---:|---:|---:|---:|---:|
| 1 | 5.507 s / 128 条 | 23.24 | 43.0 | 1.12 GiB |
| 4 | 1.567 s | 81.71 | 12.2 | 1.12 GiB |
| 8 | 0.893 s | 143.41 | 7.0 | 1.12 GiB |
| 16 | 0.590 s | 217.10 | 4.6 | 1.13 GiB |
| 32 | 0.429 s | 298.42 | 3.4 | 1.13 GiB |
| 64 | 0.406 s | **315.70** | 3.2 | 1.14 GiB |

batch 32 已到峰值的 ~95%，batch 64 只再多 ~6%。在线低延迟场景 batch=1 约 43 ms/条；离线批量处理可用 32–64。

### 固定 512 token：batch size 扫描

| batch | 中位耗时 | 吞吐（条/秒） | token/秒 | PyTorch 峰值 | 驱动占用 |
|---:|---:|---:|---:|---:|---:|
| 1 | 0.212 s | 4.71 | 2412 | 1.18 GiB | 2.00 GiB |
| 2 | 0.403 s | 4.97 | 2544 | 1.24 GiB | 2.07 GiB |
| 4 | 0.766 s | 5.22 | 2673 | 1.37 GiB | 2.22 GiB |
| 8 | 1.541 s | 5.19 | 2658 | 1.61 GiB | 2.50 GiB |
| 16 | 3.103 s | 5.16 | 2640 | 2.11 GiB | 3.00 GiB |
| 32 | 6.127 s | 5.22 | 2674 | 3.10 GiB | 4.00 GiB（打满） |

512 token 时已经是计算瓶颈，batch 从 4 加到 32 基本不增加吞吐，只是更吃显存。**建议 batch 4–8**；batch 32 虽然没 OOM，但显存已到 4.00/4.00 GiB，不建议常规使用。

### 单条文本长度扫描（batch=1）

输入用中文段落重复构造，实际 token 数与目标一致（见 JSON）。

| token 数 | 中位耗时 | token/秒 | PyTorch 峰值 | 驱动占用 |
|---:|---:|---:|---:|---:|
| 128 | 0.054 s | 2391 | 1.13 GiB | 1.93 GiB |
| 256 | 0.099 s | 2587 | 1.14 GiB | 1.95 GiB |
| 512 | 0.213 s | 2409 | 1.18 GiB | 2.00 GiB |
| 1024 | 0.548 s | 1870 | 1.32 GiB | 2.16 GiB |
| 2048 | 1.709 s | 1198 | 1.80 GiB | 2.66 GiB |
| 4096 | 6.905 s | 593 | 3.65 GiB | 4.00 GiB（打满） |
| 8192 | **OOM** | — | — | — |

结论：**2048 token 以内比较舒服，4096 是边界（能成功但显存打满，token/秒 从 2048 的 1198 掉到 593），8192 失败**。
长文档请切块。Win11/WDDM 在显存不足时会先回退到共享内存，所以 OOM 报错里的 allocated 数可能大于 4 GiB；以成功完成的记录为准。

### 加载与显存基准

- 模型加载 **2.415 s**；加载后 PyTorch `allocated` 1.110 GiB、`reserved` 1.133 GiB、驱动侧占用 1.902 GiB
- 模型参数：595,776,512；向量维度 1024；`max_seq_length` 32768
- 单条带指令的短 query：20 次中位 **46.3 ms**，最短 39.3 ms，最长 66.7 ms
- 显存清理后模型权重仍占 1.118 GiB（`reserved` 1.268 GiB，`max_*` 字段包含失败调用前的历史峰值）

## CPU 对比（i7-1260P，Float32）

同样 128 条短中文句子，CPU 上以 Float32 运行（PyTorch 默认线程设置，无量化）：

| batch | 吞吐（条/秒） | token/秒 |
|---:|---:|---:|
| 1 | 10.06 | 110 |
| 4 | 16.07 | 176 |
| 8 | 18.83 | 206 |
| 16 | 18.93 | 207 |
| 32 | **23.27** | 255 |
| 64 | 21.27 | 233 |

- 单条带指令的短 query：中位 **146.0 ms**（GPU 46.3 ms，GPU 约 **3.15×** 更快）
- 短文本最佳吞吐：GPU 315.7 vs CPU 23.27 条/秒，GPU 约 **13.6×** 更快
- CPU 加载耗时 3.285 s，进程 RSS 约 2.99 GiB
- CPU 也能正确跑出相同排序（Mars 第一，相似度 0.6103）；只是吞吐低很多，适合做兜底

注：CPU 查询的加速比低于批量吞吐，主要是 query 指令本身有额外 token，单条时 GPU 启动和 Python 开销占比更高。

## 文件说明

| 文件 | 说明 |
|---|---|
| `apps/model/benchmark/benchmark_embedding.py` | 可复现的基准脚本，支持 `--device cuda/cpu`、`--dtype`、`--suite full/short`、`--lengths` |
| `apps/model/benchmark/benchmark_results.json` | GPU 完整结果（原始时间、每次重复、内存） |
| `apps/model/benchmark/benchmark_cpu_short.json` | CPU 短文本对比结果 |
| `apps/model/benchmark/benchmark_run.log` / `apps/model/benchmark/benchmark_cpu_short.log` | 两次运行的控制台输出（含 PowerShell 汇总的 stderr 进度条） |
| `apps/model/requirements.txt` | 直接依赖版本 |
| `apps/model/requirements.lock.txt` | 当前 `apps/model/.venv` 的完整冻结版本 |
| `apps/model/models\Qwen3-Embedding-0.6B\` | 模型文件（离线可用） |

重建环境的顺序（仅供参考，当前环境已经装好）：先建 `apps/model/.venv`，再从 PyTorch cu128 索引安装对应 torch 轮子，
最后安装 `sentence-transformers==6.3.0` 等依赖。PyTorch 轮子来自
`https://download.pytorch.org/whl/cu128`（本次使用的 wheel SHA-256 为
`7c78215c3af4f62e63f2b2e360f1722fc719b0853c7ac22666483d9810613a4c`）；其余包在这次安装时从清华 PyPI 镜像获取。

## 实用建议

- 离线打标/入库：短文本用 batch 32–64；长文档按 1–2K token 切块，batch 4–8。
- 4 GiB 卡不要同时留给其它显存程序；实测 512 token × batch 32 已把显存顶到 4.00 GiB。
- 模型上下文标称 32K，但这张卡默认 BF16 下 8K 已经 OOM；需要更长上下文时请减小 batch、缩短块，或换更大显存/量化方案。
- 不需要 query 指令的纯文档向量化直接用 `encode_document` / `encode`；检索质量更依赖 query 侧指令和切块策略。
- 按实测峰值粗算（不含 IO 和其它开销）：1 万条 10 token 级短文本约 32 秒；1 万条 512 token 文档约 32 分钟。
