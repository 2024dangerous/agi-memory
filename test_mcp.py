from __future__ import annotations

import json
import subprocess
import sys


requests = [
    {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
    {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
    {
        "jsonrpc": "2.0",
        "id": 3,
        "method": "tools/call",
        "params": {"name": "search_memory", "arguments": {"query": "用户回答风格", "limit": 2}},
    },
]


payload = "\n".join(json.dumps(item, ensure_ascii=False) for item in requests) + "\n"
proc = subprocess.run(
    [sys.executable, "server.py"],
    input=payload,
    text=True,
    encoding="utf-8",
    capture_output=True,
    check=False,
)

print(proc.stdout)
if proc.stderr:
    print(proc.stderr, file=sys.stderr)
raise SystemExit(proc.returncode)
