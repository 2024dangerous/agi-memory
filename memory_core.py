from __future__ import annotations

import hashlib
import json
import math
import re
import sqlite3
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


DB_FILENAME = "memory.sqlite"
VECTOR_DIMS = 256


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


def normalize_tags(tags: list[str] | str | None) -> list[str]:
    if tags is None:
        return []
    if isinstance(tags, str):
        try:
            loaded = json.loads(tags)
            if isinstance(loaded, list):
                return [str(item).strip() for item in loaded if str(item).strip()]
        except json.JSONDecodeError:
            return [part.strip() for part in tags.split(",") if part.strip()]
    return [str(item).strip() for item in tags if str(item).strip()]


def tokenize(text: str) -> list[str]:
    lowered = text.lower()
    words = re.findall(r"[a-z0-9_./:\\-]+", lowered)
    cjk = re.findall(r"[\u4e00-\u9fff]", lowered)
    bigrams = [f"{cjk[i]}{cjk[i + 1]}" for i in range(len(cjk) - 1)]
    return words + cjk + bigrams


def text_vector(text: str) -> list[float]:
    vector = [0.0] * VECTOR_DIMS
    for token in tokenize(text):
        digest = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
        index = int.from_bytes(digest[:4], "big") % VECTOR_DIMS
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vector[index] += sign
    norm = math.sqrt(sum(value * value for value in vector))
    if norm == 0:
        return vector
    return [value / norm for value in vector]


def cosine_from_json(vector_json: str, query_vector: list[float]) -> float:
    try:
        vector = json.loads(vector_json)
    except json.JSONDecodeError:
        return 0.0
    if not isinstance(vector, list) or len(vector) != len(query_vector):
        return 0.0
    return float(sum(float(a) * b for a, b in zip(vector, query_vector)))


def recency_score(timestamp: str) -> float:
    try:
        created = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    except ValueError:
        return 0.0
    age_days = max((datetime.now(timezone.utc) - created).total_seconds() / 86400.0, 0.0)
    return 1.0 / (1.0 + age_days / 30.0)


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


@dataclass
class SearchResult:
    id: str
    type: str
    content: str
    summary: str
    tags: list[str]
    importance: int
    confidence: float
    source: str
    created_at: str
    updated_at: str
    score: float


class MemoryStore:
    def __init__(self, db_path: str | Path | None = None) -> None:
        base_dir = Path(__file__).resolve().parent
        self.db_path = Path(db_path) if db_path else base_dir / DB_FILENAME
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self.conn.execute("PRAGMA journal_mode = WAL")
        self._init_schema()

    def close(self) -> None:
        self.conn.close()

    def _init_schema(self) -> None:
        self.conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS memories (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL CHECK(type IN ('fact', 'event', 'lesson', 'preference', 'project', 'note')),
                content TEXT NOT NULL,
                summary TEXT NOT NULL DEFAULT '',
                embedding TEXT NOT NULL,
                tags TEXT NOT NULL DEFAULT '[]',
                importance INTEGER NOT NULL DEFAULT 3 CHECK(importance BETWEEN 1 AND 5),
                confidence REAL NOT NULL DEFAULT 0.8 CHECK(confidence BETWEEN 0 AND 1),
                source TEXT NOT NULL DEFAULT 'manual',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                last_accessed_at TEXT,
                access_count INTEGER NOT NULL DEFAULT 0,
                expires_at TEXT
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
                id UNINDEXED,
                content,
                summary,
                tags
            );

            CREATE TABLE IF NOT EXISTS entities (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE,
                type TEXT NOT NULL DEFAULT 'thing',
                summary TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS observations (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
                content TEXT NOT NULL,
                confidence REAL NOT NULL DEFAULT 0.8,
                source TEXT NOT NULL DEFAULT 'manual',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS relations (
                id TEXT PRIMARY KEY,
                from_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
                relation TEXT NOT NULL,
                to_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
                confidence REAL NOT NULL DEFAULT 0.8,
                source TEXT NOT NULL DEFAULT 'manual',
                created_at TEXT NOT NULL,
                UNIQUE(from_entity_id, relation, to_entity_id)
            );
            CREATE TABLE IF NOT EXISTS memory_links (
                id TEXT PRIMARY KEY,
                from_memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
                to_memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
                relation TEXT NOT NULL DEFAULT 'related',
                weight REAL NOT NULL,
                reasons TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(from_memory_id, to_memory_id, relation)
            );
            """
        )
        self.conn.commit()

    def remember(
        self,
        content: str,
        type: str = "fact",
        tags: list[str] | str | None = None,
        importance: int = 3,
        confidence: float = 0.8,
        source: str = "manual",
        summary: str = "",
    ) -> dict[str, Any]:
        content = content.strip()
        if not content:
            raise ValueError("content is required")
        if type not in {"fact", "event", "lesson", "preference", "project", "note"}:
            raise ValueError("invalid memory type")
        memory_id = new_id("mem")
        now = utc_now()
        clean_tags = normalize_tags(tags)
        embedding = json.dumps(text_vector(f"{summary}\n{content}\n{' '.join(clean_tags)}"))
        with self.conn:
            self.conn.execute(
                """
                INSERT INTO memories
                    (id, type, content, summary, embedding, tags, importance, confidence, source, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    memory_id,
                    type,
                    content,
                    summary.strip(),
                    embedding,
                    json.dumps(clean_tags, ensure_ascii=False),
                    int(clamp(importance, 1, 5)),
                    clamp(float(confidence), 0.0, 1.0),
                    source,
                    now,
                    now,
                ),
            )
            self.conn.execute(
                "INSERT INTO memories_fts (id, content, summary, tags) VALUES (?, ?, ?, ?)",
                (memory_id, content, summary.strip(), " ".join(clean_tags)),
            )
        self.rebuild_links_for_memory(memory_id)
        return {"id": memory_id, "created_at": now}

    def rebuild_links_for_memory(self, memory_id: str, limit: int = 8) -> list[dict[str, Any]]:
        row = self.conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
        if row is None:
            raise ValueError("memory not found")
        current_tags = set(json.loads(row["tags"]))
        current_vector = json.loads(row["embedding"])
        candidates = self.conn.execute("SELECT * FROM memories WHERE id != ?", (memory_id,)).fetchall()
        scored: list[dict[str, Any]] = []
        for other in candidates:
            other_tags = set(json.loads(other["tags"]))
            vector_score = max(cosine_from_json(other["embedding"], current_vector), 0.0)
            shared_tags = sorted(current_tags & other_tags)
            tag_score = len(shared_tags) / max(len(current_tags | other_tags), 1)
            type_score = 0.15 if other["type"] == row["type"] else 0.0
            weight = vector_score * 0.72 + tag_score * 0.20 + type_score
            reasons = []
            if vector_score >= 0.18:
                reasons.append(f"semantic:{vector_score:.2f}")
            if shared_tags:
                reasons.append("tags:" + ",".join(shared_tags))
            if other["type"] == row["type"]:
                reasons.append("same_type")
            if weight >= 0.12:
                scored.append({"id": other["id"], "weight": round(weight, 4), "reasons": reasons})
        scored.sort(key=lambda item: item["weight"], reverse=True)
        now = utc_now()
        with self.conn:
            self.conn.execute("DELETE FROM memory_links WHERE from_memory_id = ? OR to_memory_id = ?", (memory_id, memory_id))
            for item in scored[:limit]:
                for left, right in ((memory_id, item["id"]), (item["id"], memory_id)):
                    self.conn.execute(
                        """
                        INSERT OR REPLACE INTO memory_links
                            (id, from_memory_id, to_memory_id, relation, weight, reasons, created_at, updated_at)
                        VALUES (
                            COALESCE((SELECT id FROM memory_links WHERE from_memory_id = ? AND to_memory_id = ? AND relation = 'related'), ?),
                            ?, ?, 'related', ?, ?,
                            COALESCE((SELECT created_at FROM memory_links WHERE from_memory_id = ? AND to_memory_id = ? AND relation = 'related'), ?),
                            ?
                        )
                        """,
                        (left, right, new_id("lnk"), left, right, item["weight"], json.dumps(item["reasons"], ensure_ascii=False), left, right, now, now),
                    )
        return scored[:limit]

    def related_memories(self, memory_id: str, limit: int = 8) -> list[dict[str, Any]]:
        rows = self.conn.execute(
            """
            SELECT l.relation, l.weight, l.reasons, m.id, m.type, m.content, m.summary, m.tags,
                   m.importance, m.confidence, m.source, m.created_at, m.updated_at
            FROM memory_links l
            JOIN memories m ON m.id = l.to_memory_id
            WHERE l.from_memory_id = ?
            ORDER BY l.weight DESC, m.updated_at DESC
            LIMIT ?
            """,
            (memory_id, int(clamp(limit, 1, 50))),
        ).fetchall()
        results = []
        for row in rows:
            item = self._row_to_dict(row)
            item["reasons"] = json.loads(item["reasons"])
            results.append(item)
        return results

    def rebuild_all_links(self) -> dict[str, Any]:
        rows = self.conn.execute("SELECT id FROM memories ORDER BY updated_at DESC").fetchall()
        count = 0
        for row in rows:
            count += len(self.rebuild_links_for_memory(row["id"]))
        return {"memories": len(rows), "links": count}
    def search(self, query: str, limit: int = 8, types: list[str] | None = None, mode: str = "exact") -> list[SearchResult]:
        query = query.strip()
        if not query:
            return []
        mode = mode if mode in {"exact", "hybrid", "semantic"} else "exact"
        limit = int(clamp(limit, 1, 50))
        query_vector = text_vector(query)
        query_lower = query.lower()
        query_terms = [query_lower]
        query_terms.extend(term for term in re.split(r"[\s,，]+", query_lower) if term)
        query_terms = sorted(set(query_terms), key=len, reverse=True)

        candidates: dict[str, sqlite3.Row] = {}
        params: list[Any] = []
        type_filter = ""
        if types:
            placeholders = ",".join("?" for _ in types)
            type_filter = f"WHERE type IN ({placeholders})"
            params.extend(types)

        for row in self.conn.execute(f"SELECT * FROM memories {type_filter}", params):
            candidates[row["id"]] = row

        fts_scores: dict[str, float] = {}
        fts_query = " OR ".join(tokenize(query)[:16])
        if fts_query:
            try:
                for row in self.conn.execute(
                    """
                    SELECT id, bm25(memories_fts) AS rank
                    FROM memories_fts
                    WHERE memories_fts MATCH ?
                    ORDER BY rank
                    LIMIT 50
                    """,
                    (fts_query,),
                ):
                    fts_scores[row["id"]] = 1.0 / (1.0 + abs(float(row["rank"])))
            except sqlite3.OperationalError:
                pass

        scored: list[SearchResult] = []
        for row in candidates.values():
            tags = json.loads(row["tags"])
            searchable_text = " ".join((
                row["content"] or "",
                row["summary"] or "",
                " ".join(tags),
            )).lower()
            exact_score = 1.0 if any(term and term in searchable_text for term in query_terms) else 0.0
            vector_score = max(cosine_from_json(row["embedding"], query_vector), 0.0)
            keyword_score = fts_scores.get(row["id"], 0.0)

            if mode == "exact" and exact_score <= 0.0:
                continue
            if mode == "semantic" and vector_score <= 0.08 and keyword_score <= 0.0:
                continue
            if mode == "hybrid" and exact_score <= 0.0 and vector_score <= 0.12 and keyword_score <= 0.0:
                continue

            if mode == "semantic":
                final_score = (
                    vector_score * 0.66
                    + keyword_score * 0.14
                    + exact_score * 0.10
                    + recency_score(row["updated_at"]) * 0.05
                    + (row["importance"] / 5.0) * 0.04
                    + row["confidence"] * 0.01
                )
            elif mode == "hybrid":
                final_score = (
                    exact_score * 0.42
                    + keyword_score * 0.22
                    + vector_score * 0.24
                    + recency_score(row["updated_at"]) * 0.06
                    + (row["importance"] / 5.0) * 0.05
                    + row["confidence"] * 0.01
                )
            else:
                final_score = (
                    exact_score * 0.55
                    + keyword_score * 0.25
                    + vector_score * 0.10
                    + recency_score(row["updated_at"]) * 0.05
                    + (row["importance"] / 5.0) * 0.04
                    + row["confidence"] * 0.01
                )

            scored.append(
                SearchResult(
                    id=row["id"],
                    type=row["type"],
                    content=row["content"],
                    summary=row["summary"],
                    tags=tags,
                    importance=row["importance"],
                    confidence=row["confidence"],
                    source=row["source"],
                    created_at=row["created_at"],
                    updated_at=row["updated_at"],
                    score=round(final_score, 4),
                )
            )

        scored.sort(key=lambda item: item.score, reverse=True)
        selected = scored[:limit]
        if selected:
            now = utc_now()
            with self.conn:
                self.conn.executemany(
                    """
                    UPDATE memories
                    SET last_accessed_at = ?, access_count = access_count + 1
                    WHERE id = ?
                    """,
                    [(now, item.id) for item in selected],
                )
        return selected
    def recent(self, limit: int = 10) -> list[dict[str, Any]]:
        rows = self.conn.execute(
            """
            SELECT id, type, content, summary, tags, importance, confidence, source, created_at, updated_at
            FROM memories
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (int(clamp(limit, 1, 50)),),
        ).fetchall()
        return [self._row_to_dict(row) for row in rows]

    def update_memory(self, memory_id: str, content: str | None = None, summary: str | None = None, tags: list[str] | str | None = None, importance: int | None = None, confidence: float | None = None) -> dict[str, Any]:
        row = self.conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
        if row is None:
            raise ValueError("memory not found")
        new_content = row["content"] if content is None else content.strip()
        new_summary = row["summary"] if summary is None else summary.strip()
        new_tags = json.loads(row["tags"]) if tags is None else normalize_tags(tags)
        new_importance = row["importance"] if importance is None else int(clamp(importance, 1, 5))
        new_confidence = row["confidence"] if confidence is None else clamp(float(confidence), 0.0, 1.0)
        now = utc_now()
        embedding = json.dumps(text_vector(f"{new_summary}\n{new_content}\n{' '.join(new_tags)}"))
        with self.conn:
            self.conn.execute(
                """
                UPDATE memories
                SET content = ?, summary = ?, tags = ?, importance = ?, confidence = ?, embedding = ?, updated_at = ?
                WHERE id = ?
                """,
                (new_content, new_summary, json.dumps(new_tags, ensure_ascii=False), new_importance, new_confidence, embedding, now, memory_id),
            )
            self.conn.execute("DELETE FROM memories_fts WHERE id = ?", (memory_id,))
            self.conn.execute(
                "INSERT INTO memories_fts (id, content, summary, tags) VALUES (?, ?, ?, ?)",
                (memory_id, new_content, new_summary, " ".join(new_tags)),
            )
        self.rebuild_links_for_memory(memory_id)
        return {"id": memory_id, "updated_at": now}

    def forget(self, memory_id: str) -> dict[str, Any]:
        with self.conn:
            deleted = self.conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,)).rowcount
            self.conn.execute("DELETE FROM memories_fts WHERE id = ?", (memory_id,))
        return {"id": memory_id, "deleted": bool(deleted)}

    def create_entity(self, name: str, type: str = "thing", summary: str = "") -> dict[str, Any]:
        name = name.strip()
        if not name:
            raise ValueError("name is required")
        now = utc_now()
        entity_id = new_id("ent")
        with self.conn:
            existing = self.conn.execute("SELECT id FROM entities WHERE name = ?", (name,)).fetchone()
            if existing:
                return {"id": existing["id"], "created": False}
            self.conn.execute(
                "INSERT INTO entities (id, name, type, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                (entity_id, name, type.strip() or "thing", summary.strip(), now, now),
            )
        return {"id": entity_id, "created": True}

    def add_observation(self, entity_name: str, content: str, confidence: float = 0.8, source: str = "manual") -> dict[str, Any]:
        entity = self.create_entity(entity_name)
        obs_id = new_id("obs")
        now = utc_now()
        with self.conn:
            self.conn.execute(
                "INSERT INTO observations (id, entity_id, content, confidence, source, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (obs_id, entity["id"], content.strip(), clamp(float(confidence), 0.0, 1.0), source, now),
            )
        return {"id": obs_id, "entity_id": entity["id"], "created_at": now}

    def add_relation(self, from_entity: str, relation: str, to_entity: str, confidence: float = 0.8, source: str = "manual") -> dict[str, Any]:
        left = self.create_entity(from_entity)
        right = self.create_entity(to_entity)
        rel_id = new_id("rel")
        now = utc_now()
        with self.conn:
            self.conn.execute(
                """
                INSERT OR IGNORE INTO relations
                    (id, from_entity_id, relation, to_entity_id, confidence, source, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (rel_id, left["id"], relation.strip(), right["id"], clamp(float(confidence), 0.0, 1.0), source, now),
            )
            row = self.conn.execute(
                "SELECT id FROM relations WHERE from_entity_id = ? AND relation = ? AND to_entity_id = ?",
                (left["id"], relation.strip(), right["id"]),
            ).fetchone()
        return {"id": row["id"], "created_at": now}

    def read_memory_graph(self, query: str | None = None, limit: int = 80) -> dict[str, Any]:
        limit = int(clamp(limit, 1, 100))
        if query:
            like = f'%{query.strip()}%'
            exact = self.conn.execute('SELECT * FROM memories WHERE id = ?', (query,)).fetchone()
            rows = [exact] if exact is not None else self.conn.execute(
                '''
                SELECT id, type, content, summary, tags, importance, confidence, source, created_at, updated_at
                FROM memories
                WHERE content LIKE ? OR summary LIKE ? OR tags LIKE ?
                ORDER BY updated_at DESC
                LIMIT ?
                ''',
                (like, like, like, limit),
            ).fetchall()
        else:
            rows = self.conn.execute(
                '''
                SELECT id, type, content, summary, tags, importance, confidence, source, created_at, updated_at
                FROM memories
                ORDER BY updated_at DESC
                LIMIT ?
                ''',
                (limit,),
            ).fetchall()
        rows = [row for row in rows if row is not None]
        memory_ids = [row['id'] for row in rows]
        if not memory_ids:
            return {'entities': [], 'observations': [], 'relations': []}
        placeholders = ','.join('?' for _ in memory_ids)
        links = self.conn.execute(
            f'''
            SELECT id, from_memory_id, to_memory_id, relation, weight, reasons, created_at, updated_at
            FROM memory_links
            WHERE from_memory_id IN ({placeholders}) OR to_memory_id IN ({placeholders})
            ORDER BY weight DESC, updated_at DESC
            LIMIT 240
            ''',
            memory_ids + memory_ids,
        ).fetchall()
        entities = []
        observations = []
        for row in rows:
            tags = json.loads(row['tags']) if isinstance(row['tags'], str) else row['tags']
            title = row['summary'] or row['content'][:42] or row['id']
            entities.append({
                'id': row['id'],
                'name': row['id'],
                'type': row['type'],
                'summary': title,
                'content': row['content'],
                'tags': tags,
                'importance': row['importance'],
                'confidence': row['confidence'],
                'source': row['source'],
                'created_at': row['created_at'],
                'updated_at': row['updated_at'],
            })
            observations.append({
                'id': row['id'],
                'entity_id': row['id'],
                'content': row['content'],
                'confidence': row['confidence'],
                'source': row['source'],
                'created_at': row['created_at'],
            })
        relations = []
        seen_pairs = set()
        for row in links:
            pair = tuple(sorted((row['from_memory_id'], row['to_memory_id'])))
            if pair in seen_pairs:
                continue
            seen_pairs.add(pair)
            relations.append({
                'id': row['id'],
                'from_entity': row['from_memory_id'],
                'relation': row['relation'],
                'to_entity': row['to_memory_id'],
                'confidence': row['weight'],
                'weight': row['weight'],
                'reasons': json.loads(row['reasons'] or '[]'),
                'source': 'memory_links',
                'created_at': row['created_at'],
                'updated_at': row['updated_at'],
            })
        return {'entities': entities, 'observations': observations, 'relations': relations}

    def read_graph(self, query: str | None = None, limit: int = 20) -> dict[str, Any]:
        limit = int(clamp(limit, 1, 100))
        if query:
            like = f"%{query.strip()}%"
            entities = self.conn.execute(
                """
                SELECT * FROM entities
                WHERE name LIKE ? OR summary LIKE ?
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (like, like, limit),
            ).fetchall()
        else:
            entities = self.conn.execute("SELECT * FROM entities ORDER BY updated_at DESC LIMIT ?", (limit,)).fetchall()
        entity_ids = [row["id"] for row in entities]
        if not entity_ids:
            return {"entities": [], "observations": [], "relations": []}
        placeholders = ",".join("?" for _ in entity_ids)
        observations = self.conn.execute(
            f"SELECT * FROM observations WHERE entity_id IN ({placeholders}) ORDER BY created_at DESC",
            entity_ids,
        ).fetchall()
        relations = self.conn.execute(
            f"""
            SELECT r.id, lf.name AS from_entity, r.relation, rt.name AS to_entity, r.confidence, r.source, r.created_at
            FROM relations r
            JOIN entities lf ON lf.id = r.from_entity_id
            JOIN entities rt ON rt.id = r.to_entity_id
            WHERE r.from_entity_id IN ({placeholders}) OR r.to_entity_id IN ({placeholders})
            ORDER BY r.created_at DESC
            """,
            entity_ids + entity_ids,
        ).fetchall()
        return {
            "entities": [dict(row) for row in entities],
            "observations": [dict(row) for row in observations],
            "relations": [dict(row) for row in relations],
        }

    def _row_to_dict(self, row: sqlite3.Row) -> dict[str, Any]:
        data = dict(row)
        if "tags" in data:
            data["tags"] = json.loads(data["tags"])
        return data









