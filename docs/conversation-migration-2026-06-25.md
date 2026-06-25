# Conversation Migration - 2026-06-25

This document migrates the current working conversation into the AGI Memory project.

Sensitive credentials and raw authentication tokens are intentionally excluded.

## Context

- User account environment: Windows user `v_pchzhou`.
- Project path: `C:\Users\v_pchzhou\agi-memory`.
- The user prefers Chinese communication and practical, direct answers.
- The active goal became building a local memory system that can be used by Codex and inspected/edited by the user.

## Account And Billing Discussion

- The local Codex configuration showed ChatGPT login mode rather than API-key mode.
- The user asked whether Codex was using ChatGPT Plus quota.
- Conclusion: the current Codex session was using ChatGPT account auth, not `OPENAI_API_KEY`.
- API usage and ChatGPT Plus usage were clarified as separate:
  - ChatGPT Plus is for ChatGPT/Codex-style interactive product usage.
  - OpenAI API is for programmatic model calls and is billed separately through the platform account.
- API billing and usage pages were identified:
  - `https://platform.openai.com/settings/organization/billing/overview`
  - `https://platform.openai.com/usage`

## Sora And Video Generation Discussion

- The user asked whether Plus can use Sora and whether OpenAI still has video generation.
- Based on the checked official information at the time of the conversation, Sora web/app availability was discussed as discontinued, and the user was advised to consider other video generation products.
- Domestic AI video tools discussed:
  - Kling / 可灵
  - 即梦
  - Hailuo / 海螺
  - Vidu
  - 通义万相
  - Seedance / 字节 video models

## AGI Direction

- The user asked whether they could implement AGI.
- The direction was reframed into a practical staged path:
  - Full AGI is not a realistic short-term solo build.
  - A domain agent with memory, tools, planning, and feedback loops is realistic.
  - First concrete milestone: build a local memory system.

## Memory System Design

The proposed first version:

- Local storage: SQLite.
- Retrieval:
  - SQLite FTS5 keyword search.
  - Local hashed vector semantic recall.
  - Recency, importance, and confidence scoring.
- Memory types:
  - `fact`
  - `event`
  - `lesson`
  - `preference`
  - `project`
  - `note`
- Graph layer:
  - entities
  - observations
  - relations
- MCP tools:
  - `remember`
  - `search_memory`
  - `recent_memories`
  - `update_memory`
  - `forget_memory`
  - `create_entity`
  - `add_observation`
  - `add_relation`
  - `read_graph`

## Implemented Project Files

Core files:

- `memory_core.py`
- `server.py`
- `memory_cli.py`
- `test_mcp.py`
- `README.md`

UI files:

- `ui_server.py`
- `web/index.html`
- `web/styles.css`
- `web/app.js`

Desktop shell files:

- `package.json`
- `package-lock.json`
- `desktop/main.js`
- `Start-AGI-Memory.cmd`
- `Start-AGI-Memory.ps1`

Database:

- `memory.sqlite`

## MCP Integration

Codex config was extended with:

```toml
[mcp_servers.agi_memory]
command = 'python'
args = ['C:\Users\v_pchzhou\agi-memory\server.py']
startup_timeout_sec = 30
```

The MCP server was verified with:

- `initialize`
- `tools/list`
- `tools/call search_memory`

## UI Implementation

A local Web UI was built at:

```text
http://127.0.0.1:8787
```

It supports:

- viewing memories
- searching memories
- filtering by memory type
- creating memories
- editing memories
- deleting memories
- showing graph JSON
- showing related memories
- rebuilding memory links

## Desktop App Implementation

An Electron shell was added so the memory system can open like a desktop application rather than only a browser page.

Launch options:

- Desktop shortcut: `AGI Memory`
- Script: `C:\Users\v_pchzhou\agi-memory\Start-AGI-Memory.cmd`
- Development command:

```powershell
cd C:\Users\v_pchzhou\agi-memory
npm run desktop
```

The user explicitly decided not to package it as an `.exe` yet because more features are still being developed.

## Memory Links Enhancement

The user pointed out that the system did not visibly show memory-to-memory relationships.

The project was enhanced with:

- `memory_links` table.
- Automatic link generation between memories.
- Link scoring based on:
  - local semantic vector similarity
  - shared tags
  - same memory type
- New APIs:
  - `GET /api/memories/{id}/related`
  - `POST /api/links/rebuild`
- UI panel:
  - `相关记忆`
  - relation reasons such as shared tags and same type

## Seed Memories Added During Development

The database was seeded with project and preference memories, including:

- User prefers Chinese, direct, practical answers.
- AGI Memory project path and retrieval design.
- AGI Memory has a desktop shell and local Web UI.

## Current State

The project is a local memory application with:

- MCP server for Codex integration.
- SQLite persistence.
- Hybrid memory retrieval.
- Knowledge graph primitives.
- Automatic memory-to-memory links.
- Local Web UI.
- Electron desktop shell.

The next natural development steps are:

- manual relation editing in the UI
- visual graph view instead of JSON graph output
- import/export
- backup and restore
- richer memory write policy
- optional true embedding model backend
- tray icon and app lifecycle polish

