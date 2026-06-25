from __future__ import annotations

import json
import sys
import traceback
from typing import Any

from memory_core import MemoryStore


sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")

store = MemoryStore()


def text_response(payload: Any) -> dict[str, Any]:
    return {
        "content": [
            {
                "type": "text",
                "text": json.dumps(payload, ensure_ascii=False, indent=2),
            }
        ]
    }


TOOLS: list[dict[str, Any]] = [
    {
        "name": "remember",
        "description": "Store a long-term memory. Use only for stable preferences, project facts, important events, or reusable lessons.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "content": {"type": "string"},
                "type": {"type": "string", "enum": ["fact", "event", "lesson", "preference", "project", "note"], "default": "fact"},
                "tags": {"type": "array", "items": {"type": "string"}, "default": []},
                "importance": {"type": "integer", "minimum": 1, "maximum": 5, "default": 3},
                "confidence": {"type": "number", "minimum": 0, "maximum": 1, "default": 0.8},
                "source": {"type": "string", "default": "agent"},
                "summary": {"type": "string", "default": ""},
            },
            "required": ["content"],
        },
    },
    {
        "name": "search_memory",
        "description": "Hybrid search over long-term memories using keyword, local vector, recency, importance, and confidence scores.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 8},
                "types": {"type": "array", "items": {"type": "string"}, "default": []},
            },
            "required": ["query"],
        },
    },
    {
        "name": "recent_memories",
        "description": "List recently written memories.",
        "inputSchema": {
            "type": "object",
            "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 50, "default": 10}},
        },
    },
    {
        "name": "update_memory",
        "description": "Update an existing memory by id.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "content": {"type": "string"},
                "summary": {"type": "string"},
                "tags": {"type": "array", "items": {"type": "string"}},
                "importance": {"type": "integer", "minimum": 1, "maximum": 5},
                "confidence": {"type": "number", "minimum": 0, "maximum": 1},
            },
            "required": ["id"],
        },
    },
    {
        "name": "forget_memory",
        "description": "Delete a memory by id.",
        "inputSchema": {
            "type": "object",
            "properties": {"id": {"type": "string"}},
            "required": ["id"],
        },
    },
    {
        "name": "create_entity",
        "description": "Create or open a graph entity, such as a user, project, tool, organization, or topic.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string"},
                "type": {"type": "string", "default": "thing"},
                "summary": {"type": "string", "default": ""},
            },
            "required": ["name"],
        },
    },
    {
        "name": "add_observation",
        "description": "Attach an atomic observation to an entity.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "entity_name": {"type": "string"},
                "content": {"type": "string"},
                "confidence": {"type": "number", "minimum": 0, "maximum": 1, "default": 0.8},
                "source": {"type": "string", "default": "agent"},
            },
            "required": ["entity_name", "content"],
        },
    },
    {
        "name": "add_relation",
        "description": "Create a typed relation between two graph entities.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "from_entity": {"type": "string"},
                "relation": {"type": "string"},
                "to_entity": {"type": "string"},
                "confidence": {"type": "number", "minimum": 0, "maximum": 1, "default": 0.8},
                "source": {"type": "string", "default": "agent"},
            },
            "required": ["from_entity", "relation", "to_entity"],
        },
    },
    {
        "name": "read_graph",
        "description": "Read graph entities, observations, and relations. Optionally filter by query text.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer", "minimum": 1, "maximum": 100, "default": 20},
            },
        },
    },
]


def call_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "remember":
        return text_response(store.remember(**args))
    if name == "search_memory":
        results = [result.__dict__ for result in store.search(args["query"], args.get("limit", 8), args.get("types") or None)]
        return text_response({"results": results})
    if name == "recent_memories":
        return text_response({"results": store.recent(args.get("limit", 10))})
    if name == "update_memory":
        memory_id = args.pop("id")
        return text_response(store.update_memory(memory_id, **args))
    if name == "forget_memory":
        return text_response(store.forget(args["id"]))
    if name == "create_entity":
        return text_response(store.create_entity(**args))
    if name == "add_observation":
        return text_response(store.add_observation(**args))
    if name == "add_relation":
        return text_response(store.add_relation(**args))
    if name == "read_graph":
        return text_response(store.read_graph(args.get("query"), args.get("limit", 20)))
    raise ValueError(f"unknown tool: {name}")


def handle(request: dict[str, Any]) -> dict[str, Any] | None:
    method = request.get("method")
    request_id = request.get("id")
    try:
        if method == "initialize":
            result = {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "agi-memory", "version": "0.1.0"},
            }
        elif method == "notifications/initialized":
            return None
        elif method == "tools/list":
            result = {"tools": TOOLS}
        elif method == "tools/call":
            params = request.get("params") or {}
            result = call_tool(params.get("name", ""), params.get("arguments") or {})
        else:
            return {"jsonrpc": "2.0", "id": request_id, "error": {"code": -32601, "message": f"method not found: {method}"}}
        return {"jsonrpc": "2.0", "id": request_id, "result": result}
    except Exception as exc:
        return {
            "jsonrpc": "2.0",
            "id": request_id,
            "error": {"code": -32000, "message": str(exc), "data": traceback.format_exc(limit=5)},
        }


def main() -> None:
    for line in sys.stdin:
        line = line.strip().lstrip("`ufeff")
        if not line:
            continue
        response = handle(json.loads(line))
        if response is not None:
            sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()



