#!/usr/bin/env python3
"""
Vibrun v1 — Zero-dependency offline-first sync backend & static PWA server.
Stores synced runs, PBs, social posts, replies, follows, clubs, and idempotency keys in SQLite.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import socket
import sqlite3
import ssl
import subprocess
import sys
import threading
import uuid
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

APP_DIR = Path(__file__).resolve().parent
DB_PATH = APP_DIR / "vibrun.db"
CERTS_DIR = APP_DIR / ".certs"
SERVER_INFO: dict[str, Any] = {
    "lan_ip": "127.0.0.1",
    "http_port": 8095,
    "https_port": 0,
    "https_enabled": False,
}

# Ensure correct MIME types across Linux distros for ES modules & PWA files
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("video/webm", ".webm")


def detect_lan_ip() -> str:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        sock.close()
    return "127.0.0.1"


def ensure_local_tls_cert(certs_dir: Path, lan_ip: str) -> tuple[Path, Path] | None:
    """Generate a self-signed SAN TLS cert for local Wi-Fi HTTPS PWA installation."""
    certs_dir.mkdir(parents=True, exist_ok=True)
    cert_path = certs_dir / "vibrun-local.pem"
    key_path = certs_dir / "vibrun-local.key"
    meta_path = certs_dir / "san-ip.txt"

    if cert_path.exists() and key_path.exists() and meta_path.exists():
        if meta_path.read_text(encoding="utf-8").strip() == lan_ip:
            return cert_path, key_path

    san_entries = ["DNS:localhost", "IP:127.0.0.1"]
    if lan_ip and lan_ip != "127.0.0.1":
        san_entries.append(f"IP:{lan_ip}")
    san = ",".join(san_entries)

    cmd = [
        "openssl",
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-sha256",
        "-days",
        "365",
        "-keyout",
        str(key_path),
        "-out",
        str(cert_path),
        "-subj",
        "/CN=Vibrun Local PWA",
        "-addext",
        f"subjectAltName={san}",
    ]
    try:
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15)
        if res.returncode == 0 and cert_path.exists() and key_path.exists():
            meta_path.write_text(lan_ip, encoding="utf-8")
            return cert_path, key_path
    except Exception:
        return None
    return None


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db(db_path: Path = DB_PATH) -> None:
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS idempotency_keys (
            idem_key TEXT PRIMARY KEY,
            endpoint TEXT NOT NULL,
            response_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS runs (
            id TEXT PRIMARY KEY,
            client_run_id TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL,
            distance_category TEXT NOT NULL,
            distance_meters REAL NOT NULL,
            moving_time_sec INTEGER NOT NULL,
            elapsed_time_sec INTEGER NOT NULL,
            paused_time_sec INTEGER DEFAULT 0,
            avg_pace_sec_km REAL NOT NULL,
            elevation_gain_m REAL DEFAULT 0,
            start_mode TEXT DEFAULT 'manual',
            stop_mode TEXT DEFAULT 'manual',
            visibility TEXT DEFAULT 'public',
            is_pb INTEGER DEFAULT 0,
            splits_json TEXT DEFAULT '[]',
            track_json TEXT DEFAULT '[]',
            media_count INTEGER DEFAULT 0,
            wearable_name TEXT,
            avg_hr_bpm INTEGER,
            max_hr_bpm INTEGER,
            avg_cadence_spm INTEGER,
            dominant_hr_zone TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS wearables (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            model TEXT,
            device_type TEXT DEFAULT 'SMART_BAND',
            protocol TEXT,
            battery_pct INTEGER DEFAULT 100,
            connection_mode TEXT DEFAULT 'sim_ble',
            paired_at TEXT NOT NULL,
            last_sync_json TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS personal_bests (
            category TEXT PRIMARY KEY,
            run_id TEXT,
            duration_sec INTEGER NOT NULL,
            achieved_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS runners (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            display_name TEXT NOT NULL,
            city TEXT NOT NULL,
            primary_tier TEXT NOT NULL,
            pace_label TEXT NOT NULL,
            weekly_km REAL NOT NULL,
            bio TEXT NOT NULL,
            initials TEXT NOT NULL,
            accent TEXT NOT NULL,
            is_following INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS clubs (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            city TEXT NOT NULL,
            focus_tier TEXT NOT NULL,
            schedule_label TEXT NOT NULL,
            next_run TEXT NOT NULL,
            member_count INTEGER NOT NULL,
            is_joined INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS posts (
            id TEXT PRIMARY KEY,
            client_post_id TEXT UNIQUE NOT NULL,
            author_name TEXT NOT NULL,
            author_handle TEXT NOT NULL,
            author_initials TEXT NOT NULL,
            author_accent TEXT NOT NULL,
            post_type TEXT NOT NULL,
            category_tag TEXT NOT NULL,
            title TEXT,
            body TEXT NOT NULL,
            stats_json TEXT,
            media_json TEXT DEFAULT '[]',
            likes_count INTEGER DEFAULT 0,
            liked_by_me INTEGER DEFAULT 0,
            replies_json TEXT DEFAULT '[]',
            visibility TEXT DEFAULT 'public',
            created_at TEXT NOT NULL
        );
        """
    )

    # Seed runners if empty
    if cur.execute("SELECT COUNT(*) FROM runners").fetchone()[0] == 0:
        seed_runners = [
            ("r-nadia", "nadia.strides", "Nadia Pratama", "Bali", "5K", "4'32\"/km", 38.0, "Chasing sub-20 5K with sunrise track vibes.", "NP", "#D7FF2F", 1),
            ("r-rafa", "rafa.tempo", "Rafa Wijaya", "Bandung", "10K", "4'48\"/km", 56.0, "Rolling hills, cold coffee, 10K threshold blocks.", "RW", "#2CE5C2", 0),
            ("r-claire", "claire.long", "Claire Santoso", "Jakarta", "20K", "5'12\"/km", 68.0, "Sunday 20K progression crew. Zero skips.", "CS", "#FF5722", 1),
            ("r-bima", "bima.ultra", "Bima Mahendra", "Lombok", "50K_PLUS", "6'05\"/km", 94.0, "Rinjani ridgelines & 50K+ off-grid OSM tracks.", "BM", "#A78BFA", 0),
            ("r-kenji", "kenji.cadence", "Kenji Takahashi", "Tokyo", "5K", "4'08\"/km", 44.0, "180 spm minimalist running & night street reels.", "KT", "#38BDF8", 0),
            ("r-sora", "sora.miles", "Sora Kusuma", "Yogyakarta", "20K", "5'28\"/km", 52.0, "Easy miles, photo stops mid-run, good company.", "SK", "#FACC15", 0),
        ]
        cur.executemany(
            """INSERT INTO runners
               (id, username, display_name, city, primary_tier, pace_label, weekly_km, bio, initials, accent, is_following)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            seed_runners,
        )

    # Seed clubs if empty
    if cur.execute("SELECT COUNT(*) FROM clubs").fetchone()[0] == 0:
        seed_clubs = [
            ("c-volt5k", "Volt Track 5K", "Denpasar", "5K", "Tue & Thu · 06:00", "5×1K Rhythm Intervals", 142, 1),
            ("c-tempo10", "Dawn Tempo 10K", "Bandung", "10K", "Wed · 05:30", "10K Coastal Cruise", 96, 0),
            ("c-long20", "Sunday 20K Collective", "Jakarta", "20K", "Sun · 05:15", "20K Negative Split Loop", 218, 0),
            ("c-ultra50", "Ridge Line 50K+", "Lombok", "50K_PLUS", "Sat · 04:30", "52K Back-to-Back Prep", 64, 0),
        ]
        cur.executemany(
            """INSERT INTO clubs
               (id, name, city, focus_tier, schedule_label, next_run, member_count, is_joined)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            seed_clubs,
        )

    # Seed posts if empty
    if cur.execute("SELECT COUNT(*) FROM posts").fetchone()[0] == 0:
        seed_posts = [
            (
                "p-seed-1",
                "seed-post-1",
                "Nadia Pratama",
                "@nadia.strides",
                "NP",
                "#D7FF2F",
                "RUN_ACTIVITY",
                "5K",
                "Golden Hour 5K PB",
                "Auto-started right off the curb, shot a quick clip at km 3 without touching pause, and hit a new 5K PB even with airplane mode on. Zero lost data hits different.",
                json.dumps({"distance_km": 5.04, "pace": "4'26\"", "time": "22:21", "elev_m": 42, "is_pb": True, "pb_label": "5K PB"}),
                json.dumps([{"type": "ROUTE_BADGE", "label": "3D OSM · 42m gain"}]),
                34,
                0,
                json.dumps([
                    {"id": "rp-1", "author": "Rafa Wijaya", "handle": "@rafa.tempo", "body": "Sub-4:30 splits!! Clean finish too.", "created_at": "2026-12-31T10:12:00Z"}
                ]),
                "public",
                "2026-12-31T09:45:00Z",
            ),
            (
                "p-seed-2",
                "seed-post-2",
                "Bima Mahendra",
                "@bima.ultra",
                "BM",
                "#A78BFA",
                "RUN_ACTIVITY",
                "50K_PLUS",
                "Savanna Ridge 52K Ultra Block",
                "Zero cell signal for 5 hours straight. Vibrun's adaptive GPS + offline 3D terrain mesh tracked every ridge climb and reminded me to fuel every 45 min. Stopped at the warung and smart auto-stop cleanly trimmed the tail.",
                json.dumps({"distance_km": 52.18, "pace": "6'14\"", "time": "5:25:19", "elev_m": 1640, "is_pb": True, "pb_label": "50K Ultra"}),
                json.dumps([{"type": "ROUTE_BADGE", "label": "3D DEM · 1,640m gain"}]),
                89,
                1,
                json.dumps([
                    {"id": "rp-2", "author": "Claire Santoso", "handle": "@claire.long", "body": "1,640m gain offline without losing a single track point is wild.", "created_at": "2026-12-30T19:02:00Z"}
                ]),
                "public",
                "2026-12-30T18:15:00Z",
            ),
            (
                "p-seed-3",
                "seed-post-3",
                "Claire Santoso",
                "@claire.long",
                "CS",
                "#FF5722",
                "TEXT_THREAD",
                "20K",
                None,
                "Honest check-in: what's everyone fueling with on 20K+ long runs? Tried dates + sea salt water today and felt way smoother after km 14 than heavy gels.",
                None,
                json.dumps([]),
                27,
                0,
                json.dumps([
                    {"id": "rp-3", "author": "Sora Kusuma", "handle": "@sora.miles", "body": "Banana at km 10 + electrolytes works like magic for me.", "created_at": "2026-12-29T13:18:00Z"},
                    {"id": "rp-4", "author": "Bima Mahendra", "handle": "@bima.ultra", "body": "Steamed sweet potato + pinch of salt for anything >= 50K.", "created_at": "2026-12-29T13:40:00Z"},
                ]),
                "public",
                "2026-12-29T12:50:00Z",
            ),
        ]
        cur.executemany(
            """INSERT INTO posts
               (id, client_post_id, author_name, author_handle, author_initials, author_accent,
                post_type, category_tag, title, body, stats_json, media_json,
                likes_count, liked_by_me, replies_json, visibility, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            seed_posts,
        )

    # Seed initial Personal Bests if empty
    if cur.execute("SELECT COUNT(*) FROM personal_bests").fetchone()[0] == 0:
        seed_pbs = [
            ("1K", "seed-pb-1k", 248, "2026-11-12T06:20:00Z"),
            ("5K", "seed-pb-5k", 1435, "2026-11-28T06:45:00Z"),
            ("10K", "seed-pb-10k", 3120, "2026-12-08T07:10:00Z"),
            ("20K", "seed-pb-20k", 6690, "2026-12-19T08:05:00Z"),
        ]
        cur.executemany(
            "INSERT INTO personal_bests (category, run_id, duration_sec, achieved_at) VALUES (?, ?, ?, ?)",
            seed_pbs,
        )

    # Safe additive schema migration for pre-existing vibrun.db files
    existing_cols = {row[1] for row in cur.execute("PRAGMA table_info(runs)").fetchall()}
    for col_name, col_type in [
        ("wearable_name", "TEXT"),
        ("avg_hr_bpm", "INTEGER"),
        ("max_hr_bpm", "INTEGER"),
        ("avg_cadence_spm", "INTEGER"),
        ("dominant_hr_zone", "TEXT"),
    ]:
        if col_name not in existing_cols:
            cur.execute(f"ALTER TABLE runs ADD COLUMN {col_name} {col_type}")

    wear_cols = {row[1] for row in cur.execute("PRAGMA table_info(wearables)").fetchall()}
    for col_name, col_type in [
        ("last_sync_json", "TEXT"),
        ("synced_at", "TEXT"),
    ]:
        if col_name not in wear_cols:
            cur.execute(f"ALTER TABLE wearables ADD COLUMN {col_name} {col_type}")

    conn.commit()
    conn.close()


def db_connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def get_bootstrap_payload() -> dict[str, Any]:
    conn = db_connect()
    try:
        posts = []
        for row in conn.execute("SELECT * FROM posts ORDER BY created_at DESC LIMIT 60").fetchall():
            posts.append(
                {
                    "id": row["id"],
                    "client_post_id": row["client_post_id"],
                    "author_name": row["author_name"],
                    "author_handle": row["author_handle"],
                    "author_initials": row["author_initials"],
                    "author_accent": row["author_accent"],
                    "post_type": row["post_type"],
                    "category_tag": row["category_tag"],
                    "title": row["title"],
                    "body": row["body"],
                    "stats": json.loads(row["stats_json"]) if row["stats_json"] else None,
                    "media": json.loads(row["media_json"]) if row["media_json"] else [],
                    "likes_count": row["likes_count"],
                    "liked_by_me": bool(row["liked_by_me"]),
                    "replies": json.loads(row["replies_json"]) if row["replies_json"] else [],
                    "visibility": row["visibility"],
                    "created_at": row["created_at"],
                }
            )
        runners = [
            {**dict(r), "is_following": bool(r["is_following"])}
            for r in conn.execute("SELECT * FROM runners ORDER BY display_name ASC").fetchall()
        ]
        clubs = [
            {**dict(c), "is_joined": bool(c["is_joined"])}
            for c in conn.execute("SELECT * FROM clubs ORDER BY member_count DESC").fetchall()
        ]
        pbs = {
            r["category"]: {
                "category": r["category"],
                "run_id": r["run_id"],
                "duration_sec": r["duration_sec"],
                "achieved_at": r["achieved_at"],
            }
            for r in conn.execute("SELECT * FROM personal_bests").fetchall()
        }
        runs_count = conn.execute("SELECT COUNT(*) FROM runs").fetchone()[0]
        wearables = [dict(w) for w in conn.execute("SELECT * FROM wearables ORDER BY paired_at DESC").fetchall()]
        return {
            "server_time": utc_now(),
            "posts": posts,
            "runners": runners,
            "clubs": clubs,
            "pbs": pbs,
            "wearables": wearables,
            "runs_count": runs_count,
        }
    finally:
        conn.close()


def upsert_run(conn: sqlite3.Connection, payload: dict[str, Any], idem_key: str) -> tuple[int, dict[str, Any]]:
    cached = conn.execute(
        "SELECT response_json FROM idempotency_keys WHERE idem_key = ?", (idem_key,)
    ).fetchone()
    if cached:
        resp = json.loads(cached["response_json"])
        resp["deduplicated"] = True
        return HTTPStatus.OK, resp

    client_run_id = payload.get("client_run_id") or idem_key
    existing = conn.execute(
        "SELECT id FROM runs WHERE client_run_id = ?", (client_run_id,)
    ).fetchone()
    if existing:
        resp = {"server_run_id": existing["id"], "client_run_id": client_run_id, "status": "synced", "deduplicated": True}
        return HTTPStatus.OK, resp

    run_id = f"run-{uuid.uuid4().hex[:10]}"
    now = utc_now()
    conn.execute(
        """INSERT INTO runs
           (id, client_run_id, title, distance_category, distance_meters, moving_time_sec,
            elapsed_time_sec, paused_time_sec, avg_pace_sec_km, elevation_gain_m,
            start_mode, stop_mode, visibility, is_pb, splits_json, track_json, media_count,
            wearable_name, avg_hr_bpm, max_hr_bpm, avg_cadence_spm, dominant_hr_zone, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            run_id,
            client_run_id,
            payload.get("title") or "Vibrun Session",
            payload.get("distance_category") or "5K",
            float(payload.get("distance_meters") or 0),
            int(payload.get("moving_time_sec") or 0),
            int(payload.get("elapsed_time_sec") or payload.get("moving_time_sec") or 0),
            int(payload.get("paused_time_sec") or 0),
            float(payload.get("avg_pace_sec_km") or 0),
            float(payload.get("elevation_gain_m") or 0),
            payload.get("start_mode") or "manual",
            payload.get("stop_mode") or "manual",
            payload.get("visibility") or "public",
            1 if payload.get("is_pb") else 0,
            json.dumps(payload.get("splits") or []),
            json.dumps((payload.get("track") or [])[:500]),
            int(payload.get("media_count") or 0),
            payload.get("wearable_name"),
            int(payload["avg_hr_bpm"]) if payload.get("avg_hr_bpm") is not None else None,
            int(payload["max_hr_bpm"]) if payload.get("max_hr_bpm") is not None else None,
            int(payload["avg_cadence_spm"]) if payload.get("avg_cadence_spm") is not None else None,
            payload.get("dominant_hr_zone"),
            payload.get("created_at") or now,
        ),
    )

    for pb in payload.get("new_pbs") or []:
        cat = pb.get("category")
        dur = int(pb.get("duration_sec") or 0)
        if cat and dur > 0:
            row = conn.execute("SELECT duration_sec FROM personal_bests WHERE category = ?", (cat,)).fetchone()
            if row is None or dur < row["duration_sec"]:
                conn.execute(
                    """INSERT INTO personal_bests (category, run_id, duration_sec, achieved_at)
                       VALUES (?, ?, ?, ?)
                       ON CONFLICT(category) DO UPDATE SET
                         run_id = excluded.run_id,
                         duration_sec = excluded.duration_sec,
                         achieved_at = excluded.achieved_at""",
                    (cat, run_id, dur, now),
                )

    resp = {"server_run_id": run_id, "client_run_id": client_run_id, "status": "synced", "deduplicated": False}
    conn.execute(
        "INSERT OR REPLACE INTO idempotency_keys (idem_key, endpoint, response_json, created_at) VALUES (?, ?, ?, ?)",
        (idem_key, "POST /v1/runs", json.dumps(resp), now),
    )
    return HTTPStatus.CREATED, resp


def upsert_post(conn: sqlite3.Connection, payload: dict[str, Any], idem_key: str) -> tuple[int, dict[str, Any]]:
    cached = conn.execute(
        "SELECT response_json FROM idempotency_keys WHERE idem_key = ?", (idem_key,)
    ).fetchone()
    if cached:
        resp = json.loads(cached["response_json"])
        resp["deduplicated"] = True
        return HTTPStatus.OK, resp

    client_post_id = payload.get("client_post_id") or idem_key
    existing = conn.execute("SELECT id FROM posts WHERE client_post_id = ?", (client_post_id,)).fetchone()
    if existing:
        resp = {"server_post_id": existing["id"], "client_post_id": client_post_id, "status": "synced", "deduplicated": True}
        return HTTPStatus.OK, resp

    post_id = f"post-{uuid.uuid4().hex[:10]}"
    now = utc_now()
    # Strip raw large video blobs from SQLite demo metadata while preserving captions & badges
    safe_media = []
    for m in payload.get("media") or []:
        if isinstance(m, dict):
            safe_media.append(
                {
                    "type": m.get("type", "PHOTO"),
                    "label": m.get("label", "In-app capture"),
                    "has_overlay": bool(m.get("has_overlay")),
                }
            )
    conn.execute(
        """INSERT INTO posts
           (id, client_post_id, author_name, author_handle, author_initials, author_accent,
            post_type, category_tag, title, body, stats_json, media_json,
            likes_count, liked_by_me, replies_json, visibility, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            post_id,
            client_post_id,
            payload.get("author_name") or "You",
            payload.get("author_handle") or "@you.vibrun",
            payload.get("author_initials") or "VR",
            payload.get("author_accent") or "#D7FF2F",
            payload.get("post_type") or "TEXT_THREAD",
            payload.get("category_tag") or "5K",
            payload.get("title"),
            payload.get("body") or "",
            json.dumps(payload["stats"]) if payload.get("stats") else None,
            json.dumps(safe_media),
            int(payload.get("likes_count") or 0),
            1 if payload.get("liked_by_me") else 0,
            json.dumps(payload.get("replies") or []),
            payload.get("visibility") or "public",
            payload.get("created_at") or now,
        ),
    )

    resp = {"server_post_id": post_id, "client_post_id": client_post_id, "status": "synced", "deduplicated": False}
    conn.execute(
        "INSERT OR REPLACE INTO idempotency_keys (idem_key, endpoint, response_json, created_at) VALUES (?, ?, ?, ?)",
        (idem_key, "POST /v1/posts", json.dumps(resp), now),
    )
    return HTTPStatus.CREATED, resp


def upsert_wearable(conn: sqlite3.Connection, payload: dict[str, Any]) -> dict[str, Any]:
    dev_id = payload.get("id") or "xiaomi-band-9-active"
    now = utc_now()
    sync_json = json.dumps(payload) if payload.get("last_synced_at") else None
    conn.execute(
        """INSERT INTO wearables (id, name, model, device_type, protocol, battery_pct, connection_mode, paired_at, last_sync_json, synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             model = excluded.model,
             device_type = excluded.device_type,
             protocol = excluded.protocol,
             battery_pct = excluded.battery_pct,
             connection_mode = excluded.connection_mode,
             paired_at = excluded.paired_at,
             last_sync_json = COALESCE(excluded.last_sync_json, wearables.last_sync_json),
             synced_at = COALESCE(excluded.synced_at, wearables.synced_at)""",
        (
            dev_id,
            payload.get("name") or "Xiaomi Smart Band 9 Active",
            payload.get("model") or "M2435B1",
            payload.get("device_type") or "SMART_BAND",
            payload.get("protocol") or "BLE 5.3 · GATT 0x180D / 0xFE95",
            int(payload.get("battery_pct") or 100),
            payload.get("connection_mode") or "sim_ble",
            payload.get("paired_at") or now,
            sync_json,
            payload.get("last_synced_at"),
        ),
    )
    return {"ok": True, "id": dev_id, "name": payload.get("name") or "Xiaomi Smart Band 9 Active", "synced_at": payload.get("last_synced_at")}


def toggle_like(conn: sqlite3.Connection, post_id: str) -> dict[str, Any]:
    row = conn.execute("SELECT likes_count, liked_by_me FROM posts WHERE id = ?", (post_id,)).fetchone()
    if not row:
        return {"ok": False, "error": "post_not_found"}
    new_liked = 0 if row["liked_by_me"] else 1
    new_count = max(0, int(row["likes_count"]) + (1 if new_liked else -1))
    conn.execute("UPDATE posts SET likes_count = ?, liked_by_me = ? WHERE id = ?", (new_count, new_liked, post_id))
    return {"ok": True, "id": post_id, "likes_count": new_count, "liked_by_me": bool(new_liked)}


def add_reply(conn: sqlite3.Connection, post_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    row = conn.execute("SELECT replies_json FROM posts WHERE id = ?", (post_id,)).fetchone()
    if not row:
        return {"ok": False, "error": "post_not_found"}
    replies = json.loads(row["replies_json"] or "[]")
    reply = {
        "id": f"rp-{uuid.uuid4().hex[:8]}",
        "author": payload.get("author") or "You",
        "handle": payload.get("handle") or "@you.vibrun",
        "body": (payload.get("body") or "").strip(),
        "created_at": utc_now(),
    }
    if not reply["body"]:
        return {"ok": False, "error": "empty_reply"}
    replies.append(reply)
    conn.execute("UPDATE posts SET replies_json = ? WHERE id = ?", (json.dumps(replies), post_id))
    return {"ok": True, "post_id": post_id, "reply": reply, "reply_count": len(replies)}


def toggle_follow(conn: sqlite3.Connection, runner_id: str) -> dict[str, Any]:
    row = conn.execute("SELECT is_following FROM runners WHERE id = ?", (runner_id,)).fetchone()
    if not row:
        return {"ok": False, "error": "runner_not_found"}
    new_val = 0 if row["is_following"] else 1
    conn.execute("UPDATE runners SET is_following = ? WHERE id = ?", (new_val, runner_id))
    return {"ok": True, "runner_id": runner_id, "is_following": bool(new_val)}


def toggle_club(conn: sqlite3.Connection, club_id: str) -> dict[str, Any]:
    row = conn.execute("SELECT is_joined, member_count FROM clubs WHERE id = ?", (club_id,)).fetchone()
    if not row:
        return {"ok": False, "error": "club_not_found"}
    new_joined = 0 if row["is_joined"] else 1
    new_count = max(0, int(row["member_count"]) + (1 if new_joined else -1))
    conn.execute("UPDATE clubs SET is_joined = ?, member_count = ? WHERE id = ?", (new_joined, new_count, club_id))
    return {"ok": True, "club_id": club_id, "is_joined": bool(new_joined), "member_count": new_count}


class VibrunHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def end_headers(self) -> None:
        path = urlparse(self.path).path
        if path == "/sw.js":
            self.send_header("Service-Worker-Allowed", "/")
            self.send_header("Cache-Control", "no-cache")
        elif path.endswith((".mjs", ".js", ".css", ".html", ".webmanifest")):
            self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _send_json(self, code: int, data: dict[str, Any]) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def log_message(self, format: str, *args: Any) -> None:
        sys.stdout.write(f"[vibrun] {self.address_string()} - {format % args}\n")

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json(HTTPStatus.OK, {"status": "ok", "app": "vibrun", "server_time": utc_now()})
            return

        if path == "/api/lan-info":
            ip = SERVER_INFO["lan_ip"]
            hp = SERVER_INFO["http_port"]
            sp = SERVER_INFO["https_port"]
            enabled = bool(SERVER_INFO["https_enabled"])
            self._send_json(
                HTTPStatus.OK,
                {
                    "lan_ip": ip,
                    "http_port": hp,
                    "https_port": sp if enabled else 0,
                    "https_enabled": enabled,
                    "http_url": f"http://{ip}:{hp}/",
                    "https_url": f"https://{ip}:{sp}/" if enabled else None,
                },
            )
            return

        if path == "/v1/bootstrap":
            self._send_json(HTTPStatus.OK, get_bootstrap_payload())
            return

        if path == "/v1/users/me/pbs":
            conn = db_connect()
            try:
                pbs = [dict(r) for r in conn.execute("SELECT * FROM personal_bests ORDER BY duration_sec ASC").fetchall()]
                self._send_json(HTTPStatus.OK, {"pbs": pbs})
            finally:
                conn.close()
            return

        if path == "/v1/users/me/wearables":
            conn = db_connect()
            try:
                wearables = [dict(w) for w in conn.execute("SELECT * FROM wearables ORDER BY paired_at DESC").fetchall()]
                self._send_json(HTTPStatus.OK, {"wearables": wearables})
            finally:
                conn.close()
            return

        # Block exposing raw sqlite db, server source, or TLS private keys over HTTP
        if path.endswith((".py", ".db", ".db-wal", ".db-shm", ".sh", ".pem", ".key", ".crt")) or "/.certs/" in path:
            self.send_error(HTTPStatus.FORBIDDEN)
            return

        if path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            payload = self._read_json()
        except Exception as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": f"invalid_json: {exc}"})
            return

        idem_key = self.headers.get("Idempotency-Key") or payload.get("client_id") or uuid.uuid4().hex
        conn = db_connect()
        try:
            if path == "/v1/runs":
                code, resp = upsert_run(conn, payload, idem_key)
                conn.commit()
                self._send_json(code, resp)
                return

            if path == "/v1/users/me/wearables":
                resp = upsert_wearable(conn, payload)
                conn.commit()
                self._send_json(HTTPStatus.OK, resp)
                return

            if path == "/v1/posts":
                code, resp = upsert_post(conn, payload, idem_key)
                conn.commit()
                self._send_json(code, resp)
                return

            if path.startswith("/v1/posts/") and path.endswith("/like"):
                post_id = path.split("/")[3]
                resp = toggle_like(conn, post_id)
                conn.commit()
                self._send_json(HTTPStatus.OK if resp.get("ok") else HTTPStatus.NOT_FOUND, resp)
                return

            if path.startswith("/v1/posts/") and path.endswith("/replies"):
                post_id = path.split("/")[3]
                resp = add_reply(conn, post_id, payload)
                conn.commit()
                self._send_json(HTTPStatus.OK if resp.get("ok") else HTTPStatus.BAD_REQUEST, resp)
                return

            if path == "/v1/network/follow":
                runner_id = payload.get("runner_id", "")
                resp = toggle_follow(conn, runner_id)
                conn.commit()
                self._send_json(HTTPStatus.OK if resp.get("ok") else HTTPStatus.NOT_FOUND, resp)
                return

            if path.startswith("/v1/network/clubs/") and path.endswith("/join"):
                club_id = path.split("/")[4]
                resp = toggle_club(conn, club_id)
                conn.commit()
                self._send_json(HTTPStatus.OK if resp.get("ok") else HTTPStatus.NOT_FOUND, resp)
                return

            if path == "/v1/sync":
                results = []
                for item in payload.get("items") or []:
                    etype = item.get("entity_type")
                    data = item.get("payload") or {}
                    key = item.get("client_id") or uuid.uuid4().hex
                    if etype == "RUN":
                        _, r = upsert_run(conn, data, key)
                        results.append({"outbox_id": item.get("outbox_id"), "ok": True, "result": r})
                    elif etype == "POST":
                        _, r = upsert_post(conn, data, key)
                        results.append({"outbox_id": item.get("outbox_id"), "ok": True, "result": r})
                    elif etype == "LIKE":
                        r = toggle_like(conn, data.get("post_id", ""))
                        results.append({"outbox_id": item.get("outbox_id"), "ok": r.get("ok", True), "result": r})
                    elif etype == "REPLY":
                        r = add_reply(conn, data.get("post_id", ""), data)
                        results.append({"outbox_id": item.get("outbox_id"), "ok": r.get("ok", True), "result": r})
                    elif etype == "FOLLOW":
                        r = toggle_follow(conn, data.get("runner_id", ""))
                        results.append({"outbox_id": item.get("outbox_id"), "ok": r.get("ok", True), "result": r})
                    elif etype == "CLUB_JOIN":
                        r = toggle_club(conn, data.get("club_id", ""))
                        results.append({"outbox_id": item.get("outbox_id"), "ok": r.get("ok", True), "result": r})
                    elif etype == "WEARABLE" or etype == "WEARABLE_SYNC":
                        r = upsert_wearable(conn, data)
                        results.append({"outbox_id": item.get("outbox_id"), "ok": r.get("ok", True), "result": r})
                    else:
                        results.append({"outbox_id": item.get("outbox_id"), "ok": False, "error": "unknown_type"})
                conn.commit()
                self._send_json(HTTPStatus.OK, {"synced_at": utc_now(), "results": results})
                return

            self._send_json(HTTPStatus.NOT_FOUND, {"error": "not_found", "path": path})
        finally:
            conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Vibrun Mobile v1 PWA & Sync Server")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface (use 0.0.0.0 for phone LAN install)")
    parser.add_argument("--port", type=int, default=8095, help="HTTP port number (default: 8095)")
    parser.add_argument("--https-port", type=int, default=8443, help="HTTPS port for mobile PWA install (0 to disable)")
    args = parser.parse_args()

    init_db()
    lan_ip = detect_lan_ip()
    SERVER_INFO["lan_ip"] = lan_ip
    SERVER_INFO["http_port"] = args.port
    SERVER_INFO["https_port"] = args.https_port
    SERVER_INFO["https_enabled"] = False

    http_server = ThreadingHTTPServer((args.host, args.port), VibrunHandler)
    https_server: ThreadingHTTPServer | None = None

    if args.https_port and args.https_port > 0:
        cert_pair = ensure_local_tls_cert(CERTS_DIR, lan_ip)
        if cert_pair:
            cert_path, key_path = cert_pair
            try:
                ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                ctx.load_cert_chain(certfile=str(cert_path), keyfile=str(key_path))
                https_server = ThreadingHTTPServer((args.host, args.https_port), VibrunHandler)
                https_server.socket = ctx.wrap_socket(https_server.socket, server_side=True)
                SERVER_INFO["https_enabled"] = True
                threading.Thread(target=https_server.serve_forever, daemon=True).start()
            except Exception as exc:
                print(f"[vibrun] HTTPS listener skipped: {exc}")
                https_server = None

    print(f"Vibrun v1 Desktop HTTP:  http://127.0.0.1:{args.port}")
    if SERVER_INFO["https_enabled"]:
        print(f"Vibrun v1 Mobile HTTPS:  https://{lan_ip}:{args.https_port}  (scan QR in app to install!)")
    print(f"Offline PWA shell:       {APP_DIR}")
    print(f"SQLite sync store:       {DB_PATH}")
    try:
        http_server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Vibrun server...")
        http_server.server_close()
        if https_server:
            https_server.server_close()


if __name__ == "__main__":
    main()
