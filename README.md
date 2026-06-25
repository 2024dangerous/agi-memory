# AGI Memory

Local long-term memory service for Codex or any MCP-capable agent.

## What It Stores

- Memories: facts, events, lessons, preferences, project notes.
- Graph entities: users, projects, tools, topics.
- Observations: atomic facts attached to entities.
- Relations: typed links between entities.

The database is `memory.sqlite` in this folder.

## Retrieval

Search is hybrid:

- SQLite FTS5 keyword matching.
- Local hashed text vectors for dependency-free semantic recall.
- Recency, importance, and confidence scoring.

No API key is required.

## Test Locally

```powershell
cd C:\Users\v_pchzhou\agi-memory
python memory_cli.py remember "用户偏好中文交流，回答要直接、实用。" --type preference --tags user,style --importance 5
python memory_cli.py search "用户喜欢什么回答风格"
python memory_cli.py recent
```



## Desktop App

Double-click `Start-AGI-Memory.cmd`, or use the desktop shortcut `AGI Memory`.

Development launch:

```powershell
cd C:\Users\v_pchzhou\agi-memory
npm run desktop
```
## Web UI

```powershell
cd C:\Users\v_pchzhou\agi-memory
python ui_server.py
```

Open `http://127.0.0.1:8787`.

The UI can search, create, edit, and delete memories. It also shows the current graph data.
## Codex MCP Config

Add this to `C:\Users\v_pchzhou\.codex\config.toml`:

```toml
[mcp_servers.agi_memory]
command = 'python'
args = ['C:\Users\v_pchzhou\agi-memory\server.py']
startup_timeout_sec = 30
```

Restart Codex after editing the config.

## Tool Names

- `remember`
- `search_memory`
- `recent_memories`
- `update_memory`
- `forget_memory`
- `create_entity`
- `add_observation`
- `add_relation`
- `read_graph`

## Write Policy

Good memories:

- Stable user preferences.
- Project facts and commands.
- Solved problems and reusable lessons.
- Important events worth recalling later.

Avoid storing:

- API keys, tokens, passwords.
- One-off chat noise.
- Unverified guesses.
- Sensitive personal data unless explicitly requested.



