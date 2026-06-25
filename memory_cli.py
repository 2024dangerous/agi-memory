from __future__ import annotations

import argparse
import json

from memory_core import MemoryStore


def main() -> None:
    parser = argparse.ArgumentParser(description="Test the AGI memory store without MCP.")
    sub = parser.add_subparsers(dest="command", required=True)

    remember = sub.add_parser("remember")
    remember.add_argument("content")
    remember.add_argument("--type", default="fact")
    remember.add_argument("--tags", default="")
    remember.add_argument("--importance", type=int, default=3)

    search = sub.add_parser("search")
    search.add_argument("query")
    search.add_argument("--limit", type=int, default=8)

    recent = sub.add_parser("recent")
    recent.add_argument("--limit", type=int, default=10)

    graph = sub.add_parser("graph")
    graph.add_argument("--query", default=None)

    args = parser.parse_args()
    store = MemoryStore()

    if args.command == "remember":
        tags = [item.strip() for item in args.tags.split(",") if item.strip()]
        print(json.dumps(store.remember(args.content, type=args.type, tags=tags, importance=args.importance, source="cli"), ensure_ascii=False, indent=2))
    elif args.command == "search":
        print(json.dumps([item.__dict__ for item in store.search(args.query, args.limit)], ensure_ascii=False, indent=2))
    elif args.command == "recent":
        print(json.dumps(store.recent(args.limit), ensure_ascii=False, indent=2))
    elif args.command == "graph":
        print(json.dumps(store.read_graph(args.query), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

