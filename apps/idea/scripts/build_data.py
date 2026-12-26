#!/usr/bin/env python3
"""Build the page data from the three real final-call request snapshots.

The log structure, counts, tool calls, grouping evidence and event order are real.
Each directory holds only the last call of its session, but that request carries
the earlier calls' messages inside its cumulative history.
The label-library corpus, embeddings, UMAP positions and HDBSCAN clusters are
explicitly illustrative.  Run:

    python3 scripts/build_data.py
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import random
import re
from collections import Counter, defaultdict
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
WORKSPACE = APP.parent
DATA = APP / "public" / "data"
CORPUS_PATH = APP / "scripts" / "library-corpus.json"
SAMPLE_ROOT = Path(os.environ.get("IDEA_SAMPLE_ROOT", WORKSPACE)).expanduser().resolve()

DIRS = {
    "A": SAMPLE_ROOT / "wwERVJ5t_ddde17ce-8324-4dc9-b512-fbab4c6b4849",
    "B": SAMPLE_ROOT / "MsYU5AOO_e3565be3-65da-4cbe-8a7b-3d2853c40bb2",
    "C": SAMPLE_ROOT / "DbPzOGje_b3b09705-fc59-45fe-830e-7e86a4a6e97e",
}

DIMS = 1024
SIM_THRESHOLD = 0.62
MIN_CLUSTER_SIZE = 5

# --- illustrative label-library definitions ---------------------------------

USER_LABELS = [
    ("goal", "目标设定"),
    ("clarify", "需求澄清"),
    ("redirect", "方向转向"),
    ("constraint", "约束补充"),
    ("acceptance", "验收标准"),
    ("approve", "方案确认"),
    ("process", "过程反馈"),
    ("feedback", "验收反馈"),
    ("error", "报错求助"),
    ("capability", "能力咨询"),
]
ASSISTANT_LABELS = [
    ("propose", "提出方案"),
    ("capability", "能力说明"),
    ("ask", "询问澄清"),
    ("plan", "计划说明"),
    ("progress", "执行汇报"),
    ("delivery", "交付总结"),
    ("verify", "验收答复"),
    ("closing", "确认收尾"),
]
USER_COLORS = {
    "goal": "#c73525",
    "clarify": "#b06a3b",
    "redirect": "#8d3a2b",
    "constraint": "#94743a",
    "acceptance": "#6f7a43",
    "approve": "#3f7768",
    "process": "#5c6f84",
    "feedback": "#7b5b79",
    "error": "#a76648",
    "capability": "#4c6a76",
}
ASSISTANT_COLORS = {
    "propose": "#7e3c2e",
    "capability": "#b4863e",
    "ask": "#3f7768",
    "plan": "#586f86",
    "progress": "#6e7a42",
    "delivery": "#c73525",
    "verify": "#7b5b79",
    "closing": "#8a6a4f",
}

# 2D positions are designed for legibility; values are illustrative.
USER_LAYOUT = {
    "goal": {"center": (28, 26), "offset": (0, -7), "anchor": "middle", "spread": 3.4},
    "clarify": {"center": (52, 16), "offset": (0, -7), "anchor": "middle", "spread": 3.2},
    "redirect": {"center": (78, 26), "offset": (8, 0), "anchor": "start", "spread": 3.7},
    "constraint": {"center": (88, 50), "offset": (8, 0), "anchor": "start", "spread": 3.2},
    "acceptance": {"center": (70, 70), "offset": (8, 3), "anchor": "start", "spread": 3.4},
    "approve": {"center": (44, 78), "offset": (0, 9), "anchor": "middle", "spread": 3.3},
    "process": {"center": (18, 66), "offset": (-7, 4), "anchor": "end", "spread": 3.6},
    "feedback": {"center": (8, 46), "offset": (-7, 0), "anchor": "end", "spread": 3.1},
    "error": {"center": (30, 50), "offset": (-7, 0), "anchor": "end", "spread": 3.6},
    "capability": {"center": (54, 44), "offset": (-2, -8), "anchor": "middle", "spread": 3.4},
}
ASSISTANT_LAYOUT = {
    "propose": {"center": (30, 26), "offset": (0, -7), "anchor": "middle", "spread": 3.4},
    "capability": {"center": (55, 16), "offset": (0, -7), "anchor": "middle", "spread": 3.3},
    "ask": {"center": (78, 30), "offset": (8, 0), "anchor": "start", "spread": 3.5},
    "plan": {"center": (82, 54), "offset": (8, 0), "anchor": "start", "spread": 3.4},
    "progress": {"center": (62, 72), "offset": (0, 9), "anchor": "middle", "spread": 3.6},
    "delivery": {"center": (38, 74), "offset": (0, 9), "anchor": "middle", "spread": 3.6},
    "verify": {"center": (16, 56), "offset": (-7, 0), "anchor": "end", "spread": 3.4},
    "closing": {"center": (16, 34), "offset": (-7, 0), "anchor": "end", "spread": 3.4},
}

# Human events, keyed by message index.  Values: target label, two runner-ups.
HUMAN_SPECS = {
    2: ("u:goal", ["u:constraint", "u:clarify"]),
    137: ("u:clarify", ["u:constraint", "u:acceptance"]),
    201: ("u:approve", ["u:goal", "u:clarify"]),
    483: ("u:process", ["u:feedback", "u:error"]),
    628: ("u:feedback", ["u:error", "u:process"]),
    679: ("u:feedback", ["u:clarify", "u:error"]),
    694: ("u:redirect", ["u:approve", "u:goal"]),
}

# Assistant visible-text events, keyed by message index or "final".
ASSISTANT_SPECS = {
    214: ("a:progress", ["a:plan", "a:delivery"]),
    233: ("a:progress", ["a:plan", "a:delivery"]),
    255: ("a:progress", ["a:plan", "a:delivery"]),
    501: ("a:progress", ["a:plan", "a:delivery"]),
    627: ("a:delivery", ["a:progress", "a:closing"]),
    678: ("a:verify", ["a:delivery", "a:capability"]),
    693: ("a:verify", ["a:delivery", "a:capability"]),
    "final": ("a:delivery", ["a:verify", "a:closing"]),
}

INJECTION_PREFIXES = (
    "<system-reminder>",
    "The user switched this session to plan mode.",
    "The user changed the approval policy",
    "background job ",
)

TOOL_RULES = [
    {
        "tools": ["read", "read_image"],
        "label": "读文件",
        "target": "file_path / path",
        "color": "#b06a3b",
    },
    {
        "tools": ["write", "edit", "apply_patch"],
        "label": "写文件",
        "target": "path / 补丁里的文件头",
        "color": "#c73525",
    },
    {
        "tools": ["bash"],
        "label": "执行指令",
        "target": "description；没有就取命令首段",
        "color": "#171614",
    },
    {
        "tools": ["grep", "glob"],
        "label": "检索",
        "target": "pattern @ path",
        "color": "#5c6f84",
    },
    {
        "tools": ["ask_user_question"],
        "label": "询问用户",
        "target": "question.header",
        "color": "#7b5b79",
    },
    {
        "tools": ["exit_plan_mode", "todo_write", "create_goal"],
        "label": "计划 / 待办",
        "target": "计划标题 / 待办内容",
        "color": "#3f7768",
    },
    {
        "tools": ["job_output", "job_list", "list_agents"],
        "label": "后台 / 代理",
        "target": "job_id / 代理列表",
        "color": "#7b6f63",
    },
]

ACTION_COLORS = {
    "执行指令": "#171614",
    "写文件": "#c73525",
    "读文件": "#b06a3b",
    "检索": "#5c6f84",
    "询问用户": "#7b5b79",
    "计划 / 待办": "#3f7768",
    "后台 / 代理": "#7b6f63",
    "查找工具 / 技能": "#8a6a4f",
    "查询能力 / 渲染界面": "#4c6a76",
    "其他": "#9b8d7e",
}


# ---------------------------------------------------------------------------
# Low-level parsing
# ---------------------------------------------------------------------------


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="replace")


def split_http(text: str):
    candidates = []
    for sep in ("\r\n\r\n", "\n\n"):
        index = text.find(sep)
        if index != -1:
            candidates.append((index, len(sep)))
    index, width = min(candidates, key=lambda item: item[0])
    head, body = text[:index], text[index + width :].strip()
    lines = head.splitlines()
    request_line = lines[0] if lines else ""
    headers = {}
    for line in lines[1:]:
        if ":" in line:
            key, value = line.split(":", 1)
            headers[key.strip().lower()] = value.strip()
    return request_line, headers, body


def load_request(path: Path):
    request_line, headers, body = split_http(read_text(path))
    return {
        "requestLine": request_line,
        "headers": headers,
        "body": body,
        "json": json.loads(body),
        "bytes": len(body.encode("utf-8")),
    }


def parse_sse(path: Path):
    text = read_text(path)
    events = []
    for block in re.split(r"\n\n", text):
        data_lines = []
        for line in block.split("\n"):
            if line.startswith("data:"):
                data_lines.append(line[5:].lstrip())
        if not data_lines:
            continue
        payload = "\n".join(data_lines).strip()
        if payload == "[DONE]":
            continue
        try:
            events.append(json.loads(payload))
        except json.JSONDecodeError:
            continue
    return events


def chat_text(events):
    parts = []
    for event in events:
        for choice in event.get("choices") or []:
            delta = choice.get("delta") or {}
            content = delta.get("content")
            if content:
                parts.append(str(content))
    return "".join(parts)


def responses_text(events):
    for event in reversed(events):
        if event.get("type") == "response.completed":
            response = event.get("response") or {}
            parts = []
            for item in response.get("output") or []:
                if item.get("type") == "message":
                    for part in item.get("content") or []:
                        if part.get("type") in ("output_text", "text"):
                            parts.append(part.get("text") or "")
            return "".join(parts)
    return ""


def last_usage(events):
    for event in reversed(events):
        if event.get("usage"):
            return event["usage"]
    return None


def final_answer(events):
    """Read the final answer from the maas response only."""
    text = chat_text(events)
    if not text.strip():
        text = responses_text(events)
    return text or ""


def response_model(events, fallback=None):
    for event in reversed(events):
        if event.get("model"):
            return event["model"]
        response = event.get("response")
        if isinstance(response, dict) and response.get("model"):
            return response["model"]
    return fallback


def join_content(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        pieces = []
        for part in content:
            if isinstance(part, dict) and part.get("type") in (
                "text",
                "input_text",
                "output_text",
            ):
                pieces.append(part.get("text") or "")
        return "".join(pieces)
    return ""


def join_any_text(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            str(part.get("text") or "")
            for part in content
            if isinstance(part, dict)
        )
    return ""


# ---------------------------------------------------------------------------
# Anonymisation
# ---------------------------------------------------------------------------


PATH_REPLACEMENTS = [
    (
        "/Users/zhanglei1120/Coding/ftdev_ai4se/llm_gateway_control_plane",
        "[项目]",
    ),
    ("/Users/zhanglei1120/Coding/ftdev_ai4se/llm_gateway", "[项目]"),
    ("/Users/zhaohongyang1/WebstormProjects/demos/react19-demo", "[项目]"),
    ("/Users/zhanglei1120/WebstormProjects/demos/react19-demo", "[项目]"),
    ("/Users/zhanglei1120/Coding/ftdev_ai4se/", "~/workspace/"),
    ("/Users/zhaohongyang1/WebstormProjects/", "~/workspace/"),
    ("/Users/zhanglei1120/WebstormProjects/", "~/workspace/"),
    ("/Users/zhaohongyang1/.jingleAI-dev/", "~/.assistant/"),
    ("/Users/zhanglei1120/.jingleAI-dev/", "~/.assistant/"),
    ("/Users/zhanglei1120/", "~/"),
    ("/Users/zhaohongyang1/", "~/"),
    ("/Users/zhouyang429/", "~/"),
]

NAME_REPLACEMENTS = [
    (DIRS["A"].name, "trace-a"),
    (DIRS["B"].name, "trace-b"),
    (DIRS["C"].name, "trace-c"),
    ("llm_gateway_control_plane", "[项目]"),
    ("llm_gateway", "[项目]"),
    ("react19-demo", "[项目]"),
    # Some tool descriptions in the trace used the short project name directly.
    ("gateway", "[项目]"),
    ("control-plane", "[项目]"),
    ("demo-app", "[项目]"),
    ("llmg", "example"),
    ("ftdev_ai4se", "workspace"),
    ("ftdev", "team"),
    ("JingleAI", "桌面助手"),
    ("jingleAI", "桌面助手"),
    ("zhanglei1120", "engineer-a"),
    ("zhaohongyang1", "engineer-b"),
    ("zhouyang429", "engineer-c"),
    ("wwERVJ5t", "trace-a"),
    ("MsYU5AOO", "trace-b"),
    ("DbPzOGje", "trace-c"),
    ("jd/", ""),
]

INTERNAL_HOST_RE = re.compile(
    r"\b(?:[A-Za-z0-9-]+\.)+(?:jd\.com|jdcloud\.com|jdl\.com|jd\.local)\b",
    re.IGNORECASE,
)
USER_HOME_RE = re.compile(r"/Users/[^/\s\"'`]+/")


def sanitize(value) -> str:
    if value is None:
        return ""
    text = str(value)
    for old, new in PATH_REPLACEMENTS:
        text = text.replace(old, new)
    for old, new in NAME_REPLACEMENTS:
        text = text.replace(old, new)
    text = INTERNAL_HOST_RE.sub("llm-host.internal", text)
    text = USER_HOME_RE.sub("~/", text)
    return text


def clean_text(value, limit=None) -> str:
    text = sanitize(value)
    if limit is not None and len(text) > limit:
        text = text[:limit].rstrip() + "…"
    return text


def alias_path(path) -> str:
    if not path:
        return ""
    text = sanitize(path)
    text = text.replace("~/workspace/", "")
    return text.lstrip("/")


# ---------------------------------------------------------------------------
# Synthetic vectors
# ---------------------------------------------------------------------------


def normalize(vector):
    norm = math.sqrt(sum(v * v for v in vector))
    if norm == 0:
        return [0.0 for _ in vector]
    return [v / norm for v in vector]


def random_unit(rng, dims=DIMS):
    return normalize([rng.gauss(0.0, 1.0) for _ in range(dims)])


def cosine(a, b):
    return sum(x * y for x, y in zip(a, b))


def blend(parts):
    result = [0.0] * DIMS
    for weight, vector in parts:
        for index, value in enumerate(vector):
            result[index] += weight * value
    return normalize(result)


def round_vector(vector, places=4):
    return [round(value, places) for value in vector]


# ---------------------------------------------------------------------------
# Parse samples
# ---------------------------------------------------------------------------


def sample_files(sample_dir: Path):
    return {
        name: (sample_dir / name).stat().st_size
        for name in ("maas-in.log", "maas-out.log")
    }


def headers_for_display(request, keep=("erp", "trace-id", "x-exchange-attempt", "x-exchange-request-time", "content-type")):
    rows = []
    for key in keep:
        value = request["headers"].get(key)
        if value is not None:
            rows.append({"name": key, "value": sanitize(value)})
    return rows


def human_texts_from_messages(messages):
    """For the B comparison: extract the actually-typed user text."""
    human = []
    dropped_context_chars = 0
    for message in messages:
        if message.get("role") != "user":
            continue
        content = message.get("content")
        if isinstance(content, list):
            kept = []
            for part in content:
                if not isinstance(part, dict):
                    continue
                text = part.get("text") or ""
                if text.startswith("以下是参考上下文"):
                    dropped_context_chars += len(text)
                    continue
                if text:
                    kept.append(text)
            text = "".join(kept)
        else:
            text = str(content or "")
        if text.strip():
            human.append(text)
    return human, dropped_context_chars


def human_texts_from_responses(items):
    """Extract the actually typed human messages from a Responses input list."""
    human = []
    dropped_context_chars = 0
    for item in items:
        if item.get("type") != "message" or item.get("role") != "user":
            continue
        content = item.get("content")
        if isinstance(content, list):
            kept = []
            for part in content:
                if not isinstance(part, dict):
                    continue
                text = part.get("text") or ""
                if text.startswith("以下是参考上下文"):
                    dropped_context_chars += len(text)
                    continue
                if text:
                    kept.append(text)
            text = "".join(kept)
        else:
            text = str(content or "")
        if text.strip():
            human.append(text)
    return human, dropped_context_chars


def parse_sample(key: str):
    sample_dir = DIRS[key]
    maas_in = load_request(sample_dir / "maas-in.log")
    maas_out_events = parse_sse(sample_dir / "maas-out.log")
    answer = final_answer(maas_out_events)
    usage = last_usage(maas_out_events) or {}

    maas_payload = maas_in["json"]
    maas_messages = maas_payload.get("messages") or []
    maas_input = maas_payload.get("input") or []
    message_rows = maas_messages

    role_counts = Counter(message.get("role") for message in message_rows)
    human_messages = []
    injected_messages = []
    for message in message_rows:
        if message.get("role") != "user":
            continue
        text = join_content(message.get("content"))
        if text.startswith(INJECTION_PREFIXES):
            injected_messages.append(text)
        else:
            human_messages.append(text)

    tool_defs = maas_payload.get("tools") or []
    tool_calls = []
    assistant_texts = []
    reasoning_chars = 0
    for message in message_rows:
        if message.get("role") == "assistant":
            reasoning_chars += len(message.get("reasoning_content") or "")
            text = join_content(message.get("content"))
            if text.strip():
                assistant_texts.append(text)
            for tool_call in message.get("tool_calls") or []:
                function = tool_call.get("function") or {}
                tool_calls.append(function.get("name") or "")
        if message.get("role") == "tool":
            tool_calls.append("")

    # Responses input items.
    input_types = Counter(item.get("type") for item in maas_input)
    function_calls = [
        item
        for item in maas_input
        if item.get("type") == "function_call"
    ]
    function_outputs = [
        item
        for item in maas_input
        if item.get("type") == "function_call_output"
    ]
    input_messages = [
        item
        for item in maas_input
        if item.get("type") == "message"
    ]
    input_texts = []
    for item in maas_input:
        if item.get("type") == "message" and item.get("role") == "assistant":
            input_texts.append(join_content(item.get("content")))

    human_b, dropped_context_chars = human_texts_from_responses(maas_input)
    used_tools = {
        item.get("name")
        for item in function_calls
        if item.get("name")
    } if function_calls else {
        name for name in tool_calls if name
    }

    response_echo_instructions = 0
    response_echo_tools = 0
    for event in maas_out_events:
        response = event.get("response")
        if isinstance(response, dict):
            if response.get("instructions"):
                response_echo_instructions += 1
            if response.get("tools"):
                response_echo_tools = max(response_echo_tools, len(response["tools"]))

    system_text = ""
    if message_rows and message_rows[0].get("role") == "system":
        system_text = join_content(message_rows[0].get("content"))
    instructions = maas_payload.get("instructions") or ""

    model_maas = maas_payload.get("model")
    model_response = response_model(maas_out_events)

    return {
        "key": key,
        "sampleDir": sample_dir,
        "maas_in": maas_in,
        "maas_out_events": maas_out_events,
        "answer": sanitize(answer),
        "answerRaw": answer,
        "usage": usage,
        "role_counts": role_counts,
        "human_messages": human_messages,
        "human_messages_b": human_b,
        "dropped_context_chars": dropped_context_chars,
        "injected_messages": injected_messages,
        "tool_defs": tool_defs,
        "tool_calls": [name for name in tool_calls if name],
        "used_tools": used_tools,
        "assistant_texts": assistant_texts,
        "reasoning_chars": reasoning_chars,
        "input_types": input_types,
        "function_calls": function_calls,
        "function_outputs": function_outputs,
        "input_messages": input_messages,
        "input_assistant_texts": input_texts,
        "maas_messages": maas_messages,
        "maas_input": maas_input,
        "files": sample_files(sample_dir),
        "request_time": maas_in["headers"].get("x-exchange-request-time"),
        "erp": maas_in["headers"].get("erp"),
        "trace": maas_in["headers"].get("trace-id"),
        "attempt": maas_in["headers"].get("x-exchange-attempt"),
        "response_echo_instructions": response_echo_instructions,
        "response_echo_tools": response_echo_tools,
        "system_text": system_text,
        "instructions": instructions,
        "model_maas": model_maas,
        "model_response": model_response,
    }


# ---------------------------------------------------------------------------
# Action labels
# ---------------------------------------------------------------------------


def parse_tool_arguments(raw):
    if isinstance(raw, dict):
        return raw
    if not raw:
        return {}
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except (TypeError, json.JSONDecodeError):
        return {}


def first_path(args):
    for key in ("file_path", "path", "target_file", "file"):
        value = args.get(key)
        if isinstance(value, str) and value:
            return value
    return ""


def patch_files(patch_text: str):
    files = []
    for match in re.finditer(r"^\*\*\* (?:Add|Update|Delete) File: (.+)$", patch_text, re.M):
        files.append(match.group(1).strip())
    for match in re.finditer(r"^\*\*\* Move to: (.+)$", patch_text, re.M):
        files.append(match.group(1).strip())
    deduped = []
    for item in files:
        if item not in deduped:
            deduped.append(item)
    return deduped


BASH_TEST_RE = re.compile(
    r"\b(npm test|npm run (?:test|build|lint|typecheck|compile|check|verify)|"
    r"pnpm\b.*\b(?:test|build|lint|typecheck|check)|vitest|jest|"
    r"mvn\b.*\b(?:test|package|verify|compile)|node --(?:check|test)|"
    r"eslint|prettier|vue-tsc|tsc\b|playwright test)\b",
    re.IGNORECASE,
)


def bash_kind(command: str, description: str) -> str:
    text = f"{description} {command}".lower()
    if BASH_TEST_RE.search(text):
        return "验证 / 构建 / 测试"
    if re.search(r"\bgit\b", text):
        return "git / 版本控制"
    if re.search(r"\b(curl|wget)\b", text):
        return "HTTP 抓取"
    if re.search(r"\bpython3?\b", text):
        return "脚本 / 文档改写"
    if re.search(
        r"\b(ls|cat|sed|head|tail|find|grep|rg|pwd|wc|tree|stat|file|realpath|du|awk)\b",
        text,
    ):
        return "查看 / 检索 / 环境"
    return "其他"


def short_command(command: str) -> str:
    text = sanitize(" ".join(str(command).splitlines()).strip())
    if len(text) > 160:
        text = text[:160].rstrip() + "…"
    return text


def action_for(tool: str, args: dict):
    if tool in ("read", "read_image"):
        return "读文件", alias_path(first_path(args)), {}
    if tool in ("write", "edit"):
        return "写文件", alias_path(first_path(args)), {}
    if tool == "apply_patch":
        files = patch_files(str(args.get("input") or ""))
        if len(files) == 1:
            target = alias_path(files[0])
        elif files:
            target = f"{alias_path(files[0])} 等 {len(files)} 个文件"
        else:
            target = "补丁中的文件"
        return "写文件", target, {"files": [alias_path(item) for item in files]}
    if tool == "bash":
        command = str(args.get("command") or "")
        description = str(args.get("description") or "")
        target = description or short_command(command)
        return "执行指令", clean_text(target, 140), {
            "kind": bash_kind(command, description),
            "command": clean_text(short_command(command), 160),
        }
    if tool == "grep":
        pattern = str(args.get("pattern") or "")
        path = first_path(args)
        target = f"「{clean_text(pattern, 48)}」 @ {alias_path(path)}"
        return "检索", target, {}
    if tool == "glob":
        pattern = str(args.get("pattern") or "")
        path = first_path(args)
        return "检索", f"「{clean_text(pattern, 48)}」 @ {alias_path(path)}", {}
    if tool == "ls":
        return "检索", alias_path(first_path(args)), {}
    if tool == "ask_user_question":
        questions = args.get("questions") or []
        headers = []
        for question in questions:
            if isinstance(question, dict) and question.get("header"):
                headers.append(str(question["header"]))
        return "询问用户", clean_text("、".join(headers) or "向用户提问", 160), {
            "headers": [clean_text(header, 60) for header in headers]
        }
    if tool == "exit_plan_mode":
        plan = str(args.get("plan") or "")
        title = ""
        for line in plan.splitlines():
            line = line.strip().lstrip("#").strip()
            if line:
                title = line
                break
        return "计划 / 待办", clean_text(title, 80) or "提交计划", {
            "planTitle": clean_text(title, 100)
        }
    if tool == "todo_write":
        todos = args.get("todos") or []
        return "计划 / 待办", f"待办 {len(todos)} 项", {}
    if tool == "job_output":
        return "后台 / 代理", f"后台任务 {args.get('job_id', '')}", {}
    if tool == "job_list":
        return "后台 / 代理", "后台任务列表", {}
    if tool == "list_agents":
        return "后台 / 代理", "代理列表", {}
    if tool == "tool_search":
        return "查找工具 / 技能", clean_text(args.get("query") or "工具检索", 60), {}
    if tool == "skill_query":
        return "查找工具 / 技能", clean_text(args.get("keyword") or "技能检索", 60), {}
    if tool.startswith("a2ui_"):
        return "查询能力 / 渲染界面", tool.replace("a2ui_", ""), {}
    if tool == "conversation_history":
        return "其他", clean_text(args.get("query") or "会话历史", 60), {}
    if tool == "open_runtime_preview":
        return "查询能力 / 渲染界面", alias_path(args.get("path") or "运行预览"), {}
    return "其他", clean_text(tool or "未知工具", 60), {}


def args_preview(tool: str, args: dict):
    """A small sanitised object for the three or four worked examples."""
    if tool in ("read", "read_image", "write", "edit"):
        return {"file_path" if tool != "read" else "file_path": alias_path(first_path(args))}
    if tool == "apply_patch":
        files = patch_files(str(args.get("input") or ""))
        return {"input": "*** Begin Patch …", "files": [alias_path(item) for item in files]}
    if tool == "bash":
        return {
            "description": clean_text(args.get("description") or "", 80),
            "command": clean_text(short_command(str(args.get("command") or "")), 160),
        }
    if tool == "grep":
        return {
            "pattern": clean_text(args.get("pattern") or "", 60),
            "path": alias_path(first_path(args)),
        }
    if tool == "ask_user_question":
        questions = args.get("questions") or []
        return {
            "questions": [
                {"header": clean_text(question.get("header") or "", 50)}
                for question in questions
                if isinstance(question, dict)
            ]
        }
    if tool == "exit_plan_mode":
        plan = str(args.get("plan") or "")
        title = next(
            (line.strip().lstrip("#").strip() for line in plan.splitlines() if line.strip()),
            "",
        )
        return {"plan": clean_text(title, 80)}
    if tool in ("tool_search", "skill_query"):
        return {
            key: clean_text(value, 60)
            for key, value in args.items()
            if key in ("query", "keyword", "action") and value is not None
        }
    if tool in ("job_output", "job_list", "list_agents"):
        return {
            key: clean_text(str(value), 80)
            for key, value in args.items()
            if key in ("job_id", "wait", "timeout_ms", "task_id") and value is not None
        }
    return {"args": "…"}


# ---------------------------------------------------------------------------
# Events for the mainline sample
# ---------------------------------------------------------------------------


def build_main_events(sample):
    messages = sample["maas_messages"]
    events = []
    call_meta = {}

    def append_event(event):
        event["order"] = len(events) + 1
        events.append(event)

    for index, message in enumerate(messages):
        role = message.get("role")
        if role == "user":
            text = join_content(message.get("content"))
            if text.startswith(INJECTION_PREFIXES):
                continue
            spec = HUMAN_SPECS.get(index)
            if not spec:
                raise RuntimeError(f"human message {index} has no label spec")
            append_event(
                {
                    "kind": "human",
                    "library": "human",
                    "msg": index,
                    "via": "message",
                    "text": sanitize(text),
                    "chars": len(text),
                    "labelSpec": spec,
                }
            )
        elif role == "assistant":
            text = join_content(message.get("content"))
            if text.strip():
                spec = ASSISTANT_SPECS.get(index)
                if not spec:
                    raise RuntimeError(f"assistant text {index} has no label spec")
                append_event(
                    {
                        "kind": "assistant",
                        "library": "assistant",
                        "msg": index,
                        "via": "message",
                        "text": clean_text(text, 280),
                        "chars": len(text),
                        "truncated": len(sanitize(text)) > 280,
                        "labelSpec": spec,
                    }
                )
            for tool_call in message.get("tool_calls") or []:
                function = tool_call.get("function") or {}
                tool = function.get("name") or ""
                args = parse_tool_arguments(function.get("arguments"))
                label, target, extra = action_for(tool, args)
                append_event(
                    {
                        "kind": "tool",
                        "msg": index,
                        "via": "tool_call",
                        "tool": tool,
                        "label": label,
                        "target": clean_text(target, 180),
                        "extra": extra,
                    }
                )
                call_meta[tool_call.get("id")] = (tool, args)
        elif role == "tool":
            tool_call_id = message.get("tool_call_id")
            tool, args = call_meta.get(tool_call_id, (None, {}))
            content = join_content(message.get("content"))
            if tool == "ask_user_question":
                spec = HUMAN_SPECS.get(index)
                if not spec:
                    raise RuntimeError(f"tool answer {index} has no label spec")
                append_event(
                    {
                        "kind": "human",
                        "library": "human",
                        "msg": index,
                        "via": "tool_answer",
                        "text": sanitize(answer_text(args, content)),
                        "chars": len(answer_text(args, content)),
                        "labelSpec": spec,
                    }
                )
            elif tool == "exit_plan_mode" and "Plan approved" in content:
                spec = HUMAN_SPECS.get(index)
                if not spec:
                    raise RuntimeError(f"plan approval {index} has no label spec")
                append_event(
                    {
                        "kind": "human",
                        "library": "human",
                        "msg": index,
                        "via": "plan_approval",
                        "text": "批准计划：Plan approved — plan mode exited",
                        "chars": len("批准计划：Plan approved — plan mode exited"),
                        "labelSpec": spec,
                    }
                )

    final_spec = ASSISTANT_SPECS["final"]
    append_event(
        {
            "kind": "assistant",
            "library": "assistant",
            "msg": "final",
            "via": "response",
            "text": clean_text(sample["answerRaw"], 320),
            "chars": len(sample["answerRaw"]),
            "truncated": len(sanitize(sample["answerRaw"])) > 320,
            "labelSpec": final_spec,
        }
    )
    return events


def answer_text(args, content: str) -> str:
    try:
        payload = json.loads(content)
    except (TypeError, json.JSONDecodeError):
        return content
    answers = payload.get("answers") if isinstance(payload, dict) else None
    if not answers:
        return content
    questions = args.get("questions") or []
    headers = {
        question.get("id"): question.get("header")
        for question in questions
        if isinstance(question, dict)
    }
    parts = []
    for answer in answers:
        if not isinstance(answer, dict):
            continue
        header = headers.get(answer.get("id")) or answer.get("id") or "回答"
        values = []
        selected = answer.get("selected") or []
        if selected:
            values.extend(str(item) for item in selected)
        custom = answer.get("custom")
        if custom:
            values.append(str(custom))
        if not values:
            values.append("（未填写）")
        parts.append(f"{header}：{' / '.join(values)}")
    return "；".join(parts)


# ---------------------------------------------------------------------------
# Illustrative label library
# ---------------------------------------------------------------------------


def corpus_lookup(corpus, library_key):
    section = corpus[library_key]
    return {label["id"]: label for label in section["labels"]}


def make_label_library(library_key, corpus, labels_spec, layout, colors, seed):
    section = corpus[library_key]
    by_id = corpus_lookup(corpus, library_key)
    rng = random.Random(seed)
    prefix = "u" if library_key == "user" else "a"
    base_vectors = {}
    for label_id, _ in labels_spec:
        base_vectors[label_id] = random_unit(rng)

    points = []
    point_vectors = {}
    label_points = defaultdict(list)

    for label_id, name in labels_spec:
        source_label = by_id[label_id]
        for index, text in enumerate(source_label["items"]):
            point_id = f"{prefix}-{label_id}-{index + 1:02d}"
            vector = normalize(
                [base + 0.55 * noise for base, noise in zip(base_vectors[label_id], random_unit(rng))]
            )
            point_vectors[point_id] = vector
            center_x, center_y = layout[label_id]["center"]
            spread = layout[label_id]["spread"]
            x = max(4.5, min(95.5, center_x + rng.gauss(0, spread)))
            y = max(4.5, min(95.5, center_y + rng.gauss(0, spread)))
            points.append(
                {
                    "id": point_id,
                    "text": text,
                    "x": round(x, 2),
                    "y": round(y, 2),
                    "labelId": f"{prefix}:{label_id}",
                    "noise": False,
                }
            )
            label_points[label_id].append((x, y))

    # Mark core points by radial distance (illustrative HDBSCAN-like density view).
    for label_id, coords in label_points.items():
        center_x, center_y = layout[label_id]["center"]
        distances = sorted(
            math.hypot(x - center_x, y - center_y) for x, y in coords
        )
        threshold = distances[int(len(distances) * 0.7) - 1]
        for point in points:
            if point["labelId"] != f"{prefix}:{label_id}":
                continue
            distance = math.hypot(point["x"] - center_x, point["y"] - center_y)
            point["core"] = distance <= threshold

    noise_texts = section.get("noise") or []
    centers = [layout[label_id]["center"] for label_id, _ in labels_spec]
    placed_noise = []
    for index, text in enumerate(noise_texts):
        while True:
            x = rng.uniform(6, 94)
            y = rng.uniform(6, 94)
            if all(math.hypot(x - cx, y - cy) > 12 for cx, cy in centers):
                break
        if any(math.hypot(x - px, y - py) < 5 for px, py in placed_noise):
            continue
        placed_noise.append((x, y))
        points.append(
            {
                "id": f"{prefix}-noise-{index + 1:02d}",
                "text": text,
                "x": round(x, 2),
                "y": round(y, 2),
                "labelId": None,
                "noise": True,
                "core": False,
            }
        )

    centroids = {}
    for label_id, _ in labels_spec:
        member_vectors = [
            point_vectors[point["id"]]
            for point in points
            if point["labelId"] == f"{prefix}:{label_id}"
        ]
        summed = [0.0] * DIMS
        for vector in member_vectors:
            for index, value in enumerate(vector):
                summed[index] += value
        centroids[label_id] = normalize(summed)

    labels = []
    for label_id, name in labels_spec:
        source_label = by_id[label_id]
        coords = label_points[label_id]
        centroid_2d = (
            sum(item[0] for item in coords) / len(coords),
            sum(item[1] for item in coords) / len(coords),
        )
        labels.append(
            {
                "id": f"{prefix}:{label_id}",
                "name": name,
                "shortId": label_id,
                "definition": source_label["definition"],
                "color": colors[label_id],
                "count": len(source_label["items"]),
                "examples": source_label["items"][:3],
                "center2d": list(layout[label_id]["center"]),
                "centroid2d": [round(centroid_2d[0], 2), round(centroid_2d[1], 2)],
                "labelOffset": list(layout[label_id]["offset"]),
                "labelAnchor": layout[label_id]["anchor"],
                "centroid": round_vector(centroids[label_id]),
            }
        )

    # Three worked embedding examples per library.
    label_order = [label_id for label_id, _ in labels_spec]
    example_ids = [label_order[0], label_order[len(label_order) // 2], label_order[-1]]
    embed_samples = []
    for label_id in example_ids:
        point_id = f"{prefix}-{label_id}-01"
        point = next(item for item in points if item["id"] == point_id)
        embed_samples.append(
            {
                "id": point_id,
                "text": point["text"],
                "labelId": f"{prefix}:{label_id}",
                "labelName": next(name for lid, name in labels_spec if lid == label_id),
                "vector": round_vector(point_vectors[point_id]),
            }
        )

    section_meta = {
        "key": library_key,
        "prefix": prefix,
        "title": "人类话语标签库" if library_key == "user" else "模型话语标签库",
        "subtitle": (
            "示意语料中的用户输入"
            if library_key == "user"
            else "示意语料中的模型输出"
        ),
        "totalInputs": sum(len(by_id[label_id]["items"]) for label_id, _ in labels_spec)
        + len(noise_texts),
        "clusterCount": len(labels),
        "noiseCount": len(noise_texts),
        "minClusterSize": MIN_CLUSTER_SIZE,
        "labels": labels,
        "points": sorted(points, key=lambda item: (item["noise"], item["labelId"] or "", item["id"])),
        "embedSamples": embed_samples,
    }
    return section_meta, centroids, point_vectors


def load_library():
    corpus = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
    human, human_centroids, human_vectors = make_label_library(
        "user", corpus, USER_LABELS, USER_LAYOUT, USER_COLORS, seed=20261225
    )
    assistant, assistant_centroids, assistant_vectors = make_label_library(
        "assistant",
        corpus,
        ASSISTANT_LABELS,
        ASSISTANT_LAYOUT,
        ASSISTANT_COLORS,
        seed=20261226,
    )
    labels_by_library = {
        "human": {label["id"]: label for label in human["labels"]},
        "assistant": {label["id"]: label for label in assistant["labels"]},
    }
    vectors_by_library = {
        "human": human_vectors,
        "assistant": assistant_vectors,
    }
    library = {
        "meta": {
            "illustrative": True,
            "note": "示意语料与示意模型输出：标签库用于演示聚类和匹配的过程，不是正式金标。",
            "model": "Qwen3-Embedding-0.6B（示意）",
            "dims": DIMS,
            "minClusterSize": MIN_CLUSTER_SIZE,
            "noHumanReview": True,
        },
        "human": human,
        "assistant": assistant,
    }
    return library, labels_by_library, {
        "human": human_centroids,
        "assistant": assistant_centroids,
    }


# ---------------------------------------------------------------------------
# Attach vectors + similarity to semantic events
# ---------------------------------------------------------------------------


def attach_semantics(events, library, labels_by_library, centroids, rng):
    for event in events:
        if event["kind"] not in ("human", "assistant"):
            continue
        library_key = event["library"]
        target, runners = event.pop("labelSpec")
        label_set = labels_by_library[library_key]
        centroids_for_library = centroids[library_key]
        if target not in label_set:
            raise RuntimeError(f"unknown target label {target}")
        for runner in runners:
            if runner not in label_set:
                raise RuntimeError(f"unknown runner label {runner}")

        vector = blend(
            [
                (0.85, centroids_for_library[target.split(":", 1)[1]]),
                (0.42, centroids_for_library[runners[0].split(":", 1)[1]]),
                (0.24, centroids_for_library[runners[1].split(":", 1)[1]]),
                (0.28, random_unit(rng)),
            ]
        )
        scores = []
        for label_id, centroid in centroids_for_library.items():
            prefix = "u" if library_key == "human" else "a"
            namespaced = f"{prefix}:{label_id}"
            scores.append((namespaced, cosine(vector, centroid)))
        scores.sort(key=lambda item: item[1], reverse=True)
        top = [
            {
                "labelId": label_id,
                "labelName": label_set[label_id]["name"],
                "score": round(score, 3),
            }
            for label_id, score in scores[:3]
        ]
        chosen = top[0]
        label = label_set[target]
        if chosen["labelId"] != target:
            # The synthetic vectors should always hit the target; fail loudly if not.
            raise RuntimeError(
                f"event {event['order']} expected {target}, got {chosen['labelId']}"
            )
        event["labelId"] = chosen["labelId"]
        event["label"] = chosen["labelName"]
        event["top"] = top
        event["vector"] = round_vector(vector)
        event["vectorNorm"] = round(cosine(vector, vector), 4)
        # 2D location for the UMAP-style figure: near the label's designed centre.
        center = label["center2d"]
        event["umap"] = [
            round(max(4.5, min(95.5, center[0] + rng.gauss(0, 2.2))), 2),
            round(max(4.5, min(95.5, center[1] + rng.gauss(0, 2.2))), 2),
        ]
        event["libraryLabel"] = label["name"]
    return events


# ---------------------------------------------------------------------------
# Assemble the atlas
# ---------------------------------------------------------------------------


def build():
    missing = [
        str(sample_dir)
        for sample_dir in DIRS.values()
        if not (sample_dir / "maas-in.log").exists()
        or not (sample_dir / "maas-out.log").exists()
    ]
    if missing:
        raise SystemExit(
            "找不到原始样本日志目录：\n  "
            + "\n  ".join(missing)
            + "\n请设置 IDEA_SAMPLE_ROOT 指向包含三个 trace 目录的样本根目录后重试。"
        )
    DATA.mkdir(parents=True, exist_ok=True)
    samples = {key: parse_sample(key) for key in DIRS}

    main = samples["A"]
    comparison = samples["B"]
    excluded = samples["C"]

    main_messages = main["maas_messages"]
    main_human = main["human_messages"]
    main_injected = main["injected_messages"]
    main_roles = main["role_counts"]

    library, labels_by_library, centroids = load_library()

    # De-duplicate exact message contents for the mainline sample.
    content_groups = defaultdict(list)
    for index, message in enumerate(main_messages):
        content = join_content(message.get("content"))
        if content.strip():
            content_groups[content].append(index)
    dup_groups = [indices for indices in content_groups.values() if len(indices) > 1]
    dup_messages = sum(len(indices) for indices in dup_groups)
    dup_copies = sum(len(indices) - 1 for indices in dup_groups)
    dup_chars = sum(
        len(text) * (len(indices) - 1)
        for text, indices in content_groups.items()
        if len(indices) > 1
    )

    # Build events from A, then attach illustrative semantic vectors.
    events = build_main_events(main)
    events = attach_semantics(
        events, library, labels_by_library, centroids, random.Random(20261227)
    )

    # Tool counts, action counts, bash sub-kinds and write files.
    tool_counts = Counter()
    action_counts = Counter()
    bash_kinds = Counter()
    write_files = set()
    example_pool = {}
    for event in events:
        if event["kind"] != "tool":
            continue
        tool_counts[event["tool"]] += 1
        action_counts[event["label"]] += 1
        if event["tool"] == "bash":
            bash_kinds[event["extra"].get("kind", "其他")] += 1
        if event["tool"] in ("write", "edit") and event["target"]:
            write_files.add(event["target"])
        if event["tool"] == "apply_patch":
            write_files.update(event["extra"].get("files") or [])
        if event["tool"] not in example_pool:
            example_pool[event["tool"]] = event

    # Worked examples (prefer a verification bash and the first plan/ask calls).
    def first_tool(name, predicate=None):
        for event in events:
            if event["kind"] == "tool" and event["tool"] == name and (
                predicate is None or predicate(event)
            ):
                return event
        return None

    examples_raw = []
    for tool, predicate in [
        ("read", None),
        ("apply_patch", None),
        ("bash", lambda event: event["extra"].get("kind") == "验证 / 构建 / 测试"),
        ("grep", None),
        ("ask_user_question", None),
        ("exit_plan_mode", None),
        ("job_output", None),
    ]:
        event = first_tool(tool, predicate)
        if not event:
            continue
        examples_raw.append(
            {
                "tool": tool,
                "args": args_preview(tool, parse_tool_arguments(
                    next(
                        (
                            function.get("arguments")
                            for message in main_messages
                            for tool_call in (message.get("tool_calls") or [])
                            for function in [tool_call.get("function") or {}]
                            if function.get("name") == tool
                        ),
                        "",
                    )
                ))
                if tool != "bash"
                else {"description": event["target"], "command": event["extra"].get("command", "")},
                "label": event["label"],
                "target": event["target"],
            }
        )

    # Build the representative structure excerpt from real A messages.
    def message_object(index):
        message = main_messages[index]
        role = message.get("role")
        content = join_content(message.get("content"))
        tool_calls = []
        for tool_call in message.get("tool_calls") or []:
            function = tool_call.get("function") or {}
            name = function.get("name") or ""
            args = parse_tool_arguments(function.get("arguments"))
            tool_calls.append({"name": name, "args": args_preview(name, args)})
        preview = clean_text(content, 160) if (content and role != "tool") else None
        return {
            "index": index,
            "role": role,
            "chars": len(content),
            "contentPreview": preview,
            "toolCalls": tool_calls,
        }

    first_patch = next(
        index
        for index, message in enumerate(main_messages)
        if any(
            (tool_call.get("function") or {}).get("name") == "apply_patch"
            for tool_call in (message.get("tool_calls") or [])
        )
    )
    patch_result = next(
        (
            index
            for index in range(first_patch + 1, len(main_messages))
            if main_messages[index].get("role") == "tool"
        ),
        None,
    )
    structure_sample = [
        {
            "index": 0,
            "role": "system",
            "chars": len(main["system_text"]),
            "contentPreview": clean_text(main["system_text"], 72),
            "toolCalls": [],
        },
        message_object(2),
        message_object(7),
        message_object(8),
        message_object(13),
        message_object(14),
        message_object(first_patch),
        *( [message_object(patch_result)] if patch_result is not None else [] ),
        {
            "index": "final",
            "role": "assistant",
            "chars": len(main["answerRaw"]),
            "contentPreview": clean_text(main["answerRaw"], 160),
            "toolCalls": [],
        },
    ]

    # Responses-shaped comparison excerpt (real items from B).
    def response_item_object(index):
        item = comparison["maas_input"][index]
        item_type = item.get("type")
        base = {"index": index, "type": item_type}
        if item_type == "message":
            base["role"] = item.get("role")
            content = join_content(item.get("content"))
            base["chars"] = len(content)
            base["textPreview"] = clean_text(content, 160)
        elif item_type == "function_call":
            base["name"] = item.get("name")
            base["args"] = args_preview(
                item.get("name") or "",
                parse_tool_arguments(item.get("arguments")),
            )
        elif item_type == "function_call_output":
            base["chars"] = len(join_content(item.get("output")))
            base["omitted"] = True
        elif item_type == "reasoning":
            base["chars"] = len(join_any_text(item.get("content")))
            base["omitted"] = True
        return base

    outputs = [
        index
        for index, item in enumerate(comparison["maas_input"])
        if item.get("type") == "function_call_output"
    ]
    first_call = next(
        index for index, item in enumerate(comparison["maas_input"])
        if item.get("type") == "function_call"
    )
    response_sample = [
        response_item_object(0),
        response_item_object(1),
        response_item_object(2),
        response_item_object(first_call),
        response_item_object(outputs[0]),
    ]

    # 2D labels (prefixed) by library for the library meta.
    # Grouping evidence is assembled explicitly because most of it is inference.
    grouping = {
        "evidenceRows": [
            {
                "field": "人",
                "value": "3 个 ERP（A / B / C）",
                "from": "maas-in 的 erp 请求头",
                "type": "direct",
                "note": "三个目录各 1 人；本页只展示工程师 A / B，C 是标题生成侧调用。",
            },
            {
                "field": "仓库",
                "value": "3 个仓库",
                "from": "系统上下文的工作目录、文件路径、package.json、git remote",
                "type": "inferred",
                "note": "没有结构化 repo 字段；同一 remote 的第二个 clone 不计成新仓库。",
            },
            {
                "field": "分支",
                "value": "2 / 3 个仓库有分支证据（均 main）；1 个 unknown",
                "from": "git branch --show-current 的工具输出",
                "type": "tool",
                "note": "有 2 次 branch 查询，都是 main；没有 checkout / switch 事件。",
            },
            {
                "field": "日志集",
                "value": "3 份最终请求快照",
                "from": "每个目录的 maas-in / maas-out",
                "type": "direct",
                "note": "没有同会话的早期请求快照；每份日志集都只看得见最终一次调用。",
            },
        ],
        "people": [
            {
                "id": "A",
                "name": "工程师 A",
                "erp": "engineer-a",
                "role": "主线样本",
                "excluded": False,
                "repos": [
                    {
                        "id": "repo-1",
                        "name": "仓库 1",
                        "branch": "main",
                        "branchKnown": True,
                        "evidence": [
                            "系统上下文：工作目录指向仓库",
                            "git branch --show-current → main",
                        ],
                        "logs": [
                            {
                                "id": "trace-a",
                                "kind": "trace",
                                "name": "trace-a",
                                "session": None,
                                "messages": 775,
                                "toolCalls": 401,
                                "note": "请求快照；没有稳定会话 ID",
                            }
                        ],
                    },
                    {
                        "id": "repo-2",
                        "name": "仓库 2",
                        "branch": "main",
                        "branchKnown": True,
                        "evidence": [
                            "文件路径与 git remote 指向同一个仓库",
                            "另一个 clone 停在旧提交：按 remote 去重，不算新仓库",
                        ],
                        "logs": [
                            {
                                "id": "trace-a",
                                "kind": "trace",
                                "name": "trace-a",
                                "session": None,
                                "messages": 775,
                                "toolCalls": 401,
                                "note": "同一个 trace 同时触及两个仓库",
                            }
                        ],
                    },
                ],
            },
            {
                "id": "B",
                "name": "工程师 B",
                "erp": "engineer-b",
                "role": "对照样本",
                "excluded": False,
                "repos": [
                    {
                        "id": "repo-3",
                        "name": "仓库 3",
                        "branch": "unknown",
                        "branchKnown": False,
                        "evidence": [
                            "环境上下文：工作目录指向仓库",
                            "package.json 能识别仓库",
                        ],
                        "logs": [
                            {
                                "id": "trace-b",
                                "kind": "trace",
                                "name": "trace-b",
                                "session": None,
                                "messages": 61,
                                "unit": "项 input",
                                "toolCalls": 19,
                                "note": "Responses input 61 项；只读 maas 时没有稳定的会话 ID",
                            }
                        ],
                    }
                ],
            },
            {
                "id": "C",
                "name": "工程师 C",
                "erp": "engineer-c",
                "role": "排除",
                "excluded": True,
                "reason": "对话列表标题生成器：1 条系统提示词、0 个工具、输出是一个标题。不是研发会话。",
                "repos": [],
            },
        ],
        "coverage": [
            {"label": "研发人", "value": "2 人"},
            {"label": "仓库", "value": "3 个"},
            {"label": "已知分支值的仓库", "value": "2 / 3"},
            {"label": "分支切换", "value": "0 次"},
            {"label": "带稳定会话 ID 的样本", "value": "0 / 3"},
            {"label": "日志集（最终请求快照）", "value": "3 份"},
            {"label": "同仓库多会话", "value": "0 组"},
        ],
        "note": "这棵树很薄：每个仓库只有一个最终快照，不能拿样本规模当能力判断。B 的分支缺失，是“没有证据”，不是“没有分支”；只读 maas 时也没有稳定的会话 ID。",
    }

    action_rows = [
        {
            "label": label,
            "count": count,
            "color": ACTION_COLORS.get(label, "#7b6f63"),
        }
        for label, count in action_counts.most_common()
    ]

    tool_rows = [
        {
            "tool": tool,
            "count": count,
            "label": action_for(tool, {})[0] if tool in {
                "read", "read_image", "write", "edit", "apply_patch", "bash",
                "grep", "glob", "ls", "ask_user_question", "exit_plan_mode",
                "todo_write", "job_output", "job_list", "list_agents",
                "tool_search", "skill_query",
            } else "其他",
        }
        for tool, count in tool_counts.most_common()
    ]

    examples = []
    for example in examples_raw:
        examples.append(example)

    # Use the human texts actually typed for the B comparison card.
    comparison_human = comparison["human_messages_b"]
    comparison_context_chars = comparison["dropped_context_chars"]

    # Injected messages and chars for A.
    injected_chars = sum(len(text) for text in main_injected)
    human_chars = sum(len(text) for text in main_human)
    assistant_text_chars = sum(len(text) for text in main["assistant_texts"])

    cache_ratio = None
    usage = main["usage"] or {}
    prompt_tokens = usage.get("prompt_tokens")
    cached_tokens = (usage.get("prompt_tokens_details") or {}).get("cached_tokens")
    if prompt_tokens and cached_tokens is not None:
        cache_ratio = round(cached_tokens / prompt_tokens, 5)

    b_usage = comparison["usage"] or {}
    b_prompt = b_usage.get("prompt_tokens")
    b_cached = (b_usage.get("prompt_tokens_details") or {}).get("cached_tokens")
    b_cache_ratio = round(b_cached / b_prompt, 5) if b_prompt and b_cached is not None else None

    atlas = {
        "meta": {
            "generated": "2026-12-26",
            "title": "从日志，到等级",
            "subtitle": "把一次真实的模型调用，拆成一条可以复核的证据链",
            "note": "日志结构真实 · 计算数值为示意 · 判定为演示规则",
            "anonymization": "人员、ERP、项目名、包前缀、主机与绝对路径在页面中已脱敏；项目名不进入页面，引文里以 [项目] 代替；归集只展示人到仓库/分支的聚合。取数只读每个目录的 maas-in / maas-out，user 侧日志不参与；原始日志保留在工作区。",
            "sourceNote": "三份最终请求快照；页面只读每个目录的 maas-in / maas-out，先混在一起，归集时才挂回人。",
        },
        "samples": {
            "main": {
                "key": "A",
                "name": "工程师 A",
                "erp": "engineer-a",
                "role": "主线样本",
                "kind": "研发会话",
                "app": "DeepSeek Harness",
                "api": "Chat Completions",
                "upstreamModel": clean_text(main["model_maas"], 80),
                "responseModel": clean_text(main["model_response"], 80),
                "time": sanitize(main["request_time"]),
                "attempt": main["attempt"],
                "trace": "trace-a",
                "repos": ["repo-1", "repo-2"],
                "branch": "main",
                "files": main["files"],
                "toolDefinitions": len(main["tool_defs"]),
                "toolsUsed": len(main["used_tools"]),
                "counts": {
                    "messages": len(main_messages),
                    "system": main_roles.get("system", 0),
                    "userRole": main_roles.get("user", 0),
                    "humanMessages": len(main_human),
                    "injectedUserMessages": len(main_injected),
                    "assistant": main_roles.get("assistant", 0),
                    "assistantTextInRequest": len(main["assistant_texts"]),
                    "assistantWithTools": sum(
                        1
                        for message in main_messages
                        if message.get("role") == "assistant"
                        and (message.get("tool_calls") or [])
                    ),
                    "toolCalls": len(main["tool_calls"]),
                    "toolResults": main_roles.get("tool", 0),
                    "humanEvents": sum(1 for event in events if event["kind"] == "human"),
                    "assistantEvents": sum(1 for event in events if event["kind"] == "assistant"),
                    "toolEvents": sum(1 for event in events if event["kind"] == "tool"),
                    "semanticEvents": sum(
                        1 for event in events if event["kind"] in ("human", "assistant")
                    ),
                    "events": len(events),
                    "finalAnswerChars": len(main["answerRaw"]),
                    "reasoningChars": main["reasoning_chars"],
                    "systemChars": len(main["system_text"]),
                    "humanChars": human_chars,
                    "injectedChars": injected_chars,
                    "assistantTextChars": assistant_text_chars,
                },
                "usage": {
                    "promptTokens": prompt_tokens,
                    "cachedTokens": cached_tokens,
                    "cacheRatio": cache_ratio,
                    "completionTokens": usage.get("completion_tokens"),
                },
                "note": "目录里只有最终请求快照；更早调用以累计上下文形式留在请求里，早期请求文件不在样本里。",
            },
            "comparison": {
                "key": "B",
                "name": "工程师 B",
                "erp": "engineer-b",
                "role": "对照样本",
                "kind": "研发会话",
                "app": "桌面助手",
                "api": "Responses（网关入口是 Chat）",
                "upstreamModel": clean_text(comparison["model_maas"], 80),
                "responseModel": clean_text(comparison["model_response"], 80),
                "time": sanitize(comparison["request_time"]),
                "attempt": comparison["attempt"],
                "trace": "trace-b",
                "repos": ["repo-3"],
                "branch": "unknown",
                "files": comparison["files"],
                "toolDefinitions": len(comparison["tool_defs"]),
                "toolsUsed": len(comparison["used_tools"]),
                "counts": {
                    "messages": len(comparison["input_messages"]),
                    "humanMessages": len(comparison_human),
                    "humanChars": sum(len(text) for text in comparison_human),
                    "contextCharsDroppedFromHuman": comparison_context_chars,
                    "assistantTextInRequest": sum(
                        1
                        for text in comparison["input_assistant_texts"]
                        if text.strip()
                    ),
                    "toolCalls": len(comparison["function_calls"]),
                    "toolResults": len(comparison["function_outputs"]),
                    "inputItems": len(comparison["maas_input"]),
                    "finalAnswerChars": len(comparison["answerRaw"]),
                    "systemChars": len(comparison["instructions"]),
                    "instructionsChars": len(comparison["instructions"]),
                    "reasoningChars": comparison["reasoning_chars"],
                },
                "inputTypes": [
                    {"type": key, "count": value}
                    for key, value in comparison["input_types"].most_common()
                ],
                "humanSamples": [clean_text(text, 80) for text in comparison_human],
                "usage": {
                    "promptTokens": b_prompt,
                    "cachedTokens": b_cached,
                    "cacheRatio": b_cache_ratio,
                },
                "note": "同一个目录内，网关入口是 Chat Completions，上游落盘是 Responses。",
            },
            "excluded": {
                "key": "C",
                "name": "工程师 C",
                "erp": "engineer-c",
                "role": "排除项",
                "kind": "标题生成侧调用",
                "app": "桌面助手",
                "api": "Responses",
                "upstreamModel": clean_text(excluded["model_maas"], 80),
                "responseModel": clean_text(excluded["model_response"], 80),
                "time": sanitize(excluded["request_time"]),
                "trace": "trace-c",
                "files": excluded["files"],
                "toolDefinitions": len(excluded["tool_defs"]),
                "reason": "对话标题生成器：1 条系统提示词、0 个工具、输出是一个标题。不是研发会话。",
                "finalAnswer": clean_text(excluded["answerRaw"], 40),
                "counts": {
                    "messages": len(excluded["input_messages"]),
                    "inputItems": len(excluded["maas_input"]),
                    "toolCalls": 0,
                    "finalAnswerChars": len(excluded["answerRaw"]),
                },
            },
        },
        "dedupe": {
            "main": {
                "messagesRaw": len(main_messages),
                "messagesAfterInjected": len(main_messages) - len(main_injected),
                "injectedMessages": len(main_injected),
                "humanMessages": len(main_human),
                "duplicateGroups": len(dup_groups),
                "duplicateMessages": dup_messages,
                "duplicateCopies": dup_copies,
                "duplicateChars": dup_chars,
                "earlierAssistantMessages": main_roles.get("assistant", 0),
                "earlierCallsLowerBound": main_roles.get("assistant", 0) + 1,
                "cacheRead": cached_tokens,
                "cacheRatio": cache_ratio,
            },
            "comparison": {
                "instructionsEchoes": comparison["response_echo_instructions"],
                "toolsEchoed": comparison["response_echo_tools"],
                "maasOutChars": len(read_text(DIRS["B"] / "maas-out.log")),
                "finalAnswerChars": len(comparison["answerRaw"]),
                "entryApi": "Chat Completions",
                "upstreamApi": "Responses",
            },
            "excluded": {
                "instructionsEchoes": excluded["response_echo_instructions"],
                "toolsEchoed": excluded["response_echo_tools"],
            },
            "notes": [
                "三份日志集都只导出各自最后一次调用；模型每次调用都会带上此前的全部上下文，因此最后请求已包含之前的请求与响应。",
                "每个会话只读最后一次调用的 maas-in / maas-out 两份；更早的调用不再读，避免重复处理；user 侧文件不参与。",
                "日志集 01 的最后请求有 775 条消息（含 346 条此前 assistant 输出、401 条工具消息）；由旧 assistant 反推至少 347 次调用。",
                "一份 maas-in 的 775 条消息里有 23 条注入型 user 消息；去掉后是 752 条。",
                "早先调用留下的 346 条 assistant 输出只在这份请求里处理一次；样本缺少早期请求文件，不能虚报早期请求的字节数。",
                "一份 maas-out 重复回显 instructions 与 tools；这属于份内响应清洗，不是跨调用重叠。",
            ],
        },
        "structure": {
            "main": {
                "format": "Chat Completions",
                "api": "POST /v1/chat/completions",
                "requestLine": sanitize(main["maas_in"]["requestLine"]),
                "headers": headers_for_display(main["maas_in"]),
                "bodyFields": [
                    {"key": "model", "value": clean_text(main["model_maas"], 60)},
                    {"key": "messages", "value": f"{len(main_messages)} 条"},
                    {"key": "tools", "value": f"{len(main['tool_defs'])} 个定义"},
                    {"key": "stream", "value": str(main["maas_in"]["json"].get("stream"))},
                    {"key": "reasoning_effort", "value": str(main["maas_in"]["json"].get("reasoning_effort"))},
                ],
                "roleStrip": "".join(
                    {"system": "S", "user": "U", "assistant": "A", "tool": "T"}.get(
                        message.get("role"), "?"
                    )
                    for message in main_messages
                ),
                "categoryStrip": "".join(
                    (
                        "S"
                        if message.get("role") == "system"
                        else "A"
                        if message.get("role") == "assistant"
                        else "T"
                        if message.get("role") == "tool"
                        else "I"
                        if join_content(message.get("content")).startswith(INJECTION_PREFIXES)
                        else "H"
                    )
                    for message in main_messages
                ),
                "roleCounts": [
                    {"role": role, "count": main_roles.get(role, 0)}
                    for role in ("system", "user", "assistant", "tool")
                ],
                "humanEnvelope": {
                    "userRole": main_roles.get("user", 0),
                    "human": len(main_human),
                    "injected": len(main_injected),
                },
                "assistantEnvelope": {
                    "total": main_roles.get("assistant", 0),
                    "withText": len(main["assistant_texts"]),
                    "withTools": sum(
                        1
                        for message in main_messages
                        if message.get("role") == "assistant"
                        and (message.get("tool_calls") or [])
                    ),
                    "withReasoning": sum(
                        1
                        for message in main_messages
                        if message.get("role") == "assistant"
                        and message.get("reasoning_content")
                    ),
                },
                "sample": structure_sample,
                "sampleNote": "字段级摘录：来自真实消息；arguments 原为 JSON 字符串，此处展开显示；工具结果正文省略。",
            },
            "comparison": {
                "format": "Responses",
                "api": "POST /v1/responses",
                "requestLine": sanitize(comparison["maas_in"]["requestLine"]),
                "headers": headers_for_display(comparison["maas_in"]),
                "bodyFields": [
                    {"key": "model", "value": clean_text(comparison["model_maas"], 60)},
                    {"key": "instructions", "value": f"{len(comparison['instructions'])} 字"},
                    {"key": "input", "value": f"{len(comparison['maas_input'])} 项"},
                    {"key": "tools", "value": f"{len(comparison['tool_defs'])} 个定义"},
                    {"key": "reasoning", "value": str(comparison["maas_in"]["json"].get("reasoning"))},
                ],
                "inputTypes": [
                    {"type": key, "count": value}
                    for key, value in comparison["input_types"].most_common()
                ],
                "sample": response_sample,
                "sampleNote": "真实 Responses 片段；instructions 与工具定义未展开；reasoning 不进顺序数组。",
                "entryApi": "Chat Completions",
                "upstreamApi": "Responses",
            },
            "mapping": [
                {"chat": "messages[].role = system", "responses": "instructions", "note": "系统提示"},
                {"chat": "messages[].role = user", "responses": "input[].type = message, role = user", "note": "content 变为 input_text 分段"},
                {"chat": "assistant.tool_calls[]", "responses": "function_call", "note": "call_id / name / arguments"},
                {"chat": "messages[].role = tool", "responses": "function_call_output", "note": "用 call_id 对齐"},
                {"chat": "assistant.content", "responses": "message(role = assistant) + output_text", "note": "可见正文"},
                {"chat": "reasoning_content", "responses": "reasoning item", "note": "都不进顺序数组"},
            ],
        },
        "grouping": grouping,
        "actions": {
            "rules": TOOL_RULES,
            "toolCounts": tool_rows,
            "actionCounts": action_rows,
            "bashKinds": [
                {"label": label, "count": count}
                for label, count in bash_kinds.most_common()
            ],
            "examples": examples,
            "writeCalls": action_counts.get("写文件", 0),
            "totalToolCalls": len(main["tool_calls"]),
            "distinctWriteFiles": len(write_files),
            "note": "读 / 写 / 执行是过程证据。工具数量不是等级依据，见正式文档。",
        },
        "events": events,
    }

    # remove fields that were only for this build; assertions for leaked data
    serialized = json.dumps(atlas, ensure_ascii=False, indent=2)
    banned = [
        "zhanglei1120",
        "zhaohongyang1",
        "zhouyang429",
        "llm_gateway",
        "gateway",
        "control-plane",
        "demo-app",
        "llm-gateway.internal",
        "llmg",
        "ftdev_ai4se",
        "ftdev",
        "jingleai",
        "jw-llmgc",
        "jdcloud",
        "MsYU5AOO",
        "wwERVJ5t",
        "DbPzOGje",
        "authorization",
    ]
    serialized_lower = serialized.lower()
    for token in banned:
        if token.lower() in serialized_lower:
            pos = serialized_lower.find(token.lower())
            print("LEAK", token, repr(serialized[max(0, pos - 220):pos + 220]))
            raise RuntimeError(f"leak check failed: {token}")

    library_serialized = json.dumps(library, ensure_ascii=False, indent=2)
    for token in banned:
        if token.lower() in library_serialized.lower():
            raise RuntimeError(f"library leak check failed: {token}")

    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "atlas.json").write_text(serialized + "\n", encoding="utf-8")
    (DATA / "library.json").write_text(library_serialized + "\n", encoding="utf-8")

    print("wrote", DATA / "atlas.json", len(serialized), "bytes")
    print("wrote", DATA / "library.json", len(library_serialized), "bytes")
    print("main events:", len(events), {
        kind: sum(1 for event in events if event["kind"] == kind)
        for kind in ("human", "assistant", "tool")
    })
    print("main labels:", Counter(
        event["label"] for event in events if event["kind"] in ("human", "assistant")
    ))
    print("actions:", action_counts.most_common())
    print("bash kinds:", bash_kinds.most_common())
    print("library:", {
        key: {
            "labels": library[key]["clusterCount"],
            "noise": library[key]["noiseCount"],
            "total": library[key]["totalInputs"],
        }
        for key in ("human", "assistant")
    })
    print("human texts:", [text[:40] for text in main_human])
    print("comparison human:", comparison_human)
    print("elapsed ok")


if __name__ == "__main__":
    build()
