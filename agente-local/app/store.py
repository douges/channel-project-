"""Persistência local (SQLite): reuniões, relatórios, ações e linha do tempo.

Fica tudo na sua máquina (agente.db). Nenhum dado sai do computador no modo
simulação; nos modos reais, só as chamadas às APIs configuradas (Graph/Jira/IA).
"""
import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime

from .config import Config

_lock = threading.Lock()


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(Config.db_path)
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def _db():
    conn = _conn()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with _lock, _db() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS meetings (
            id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, start TEXT, end TEXT,
            attendees TEXT, status TEXT, join_url TEXT, created_at TEXT, transcript TEXT);
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id INTEGER, title TEXT,
            summary TEXT, data TEXT, engine TEXT, created_at TEXT);
        CREATE TABLE IF NOT EXISTS timeline (
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT, kind TEXT, title TEXT, detail TEXT, ref TEXT);
        """)


def _row(r: sqlite3.Row) -> dict:
    d = dict(r)
    if "attendees" in d and isinstance(d["attendees"], str):
        d["attendees"] = json.loads(d["attendees"] or "[]")
    if "data" in d and isinstance(d["data"], str):
        d["data"] = json.loads(d["data"] or "{}")
    return d


def add_timeline(kind: str, title: str, detail: str = "", ref: str = "") -> None:
    with _lock, _db() as c:
        c.execute("INSERT INTO timeline(ts,kind,title,detail,ref) VALUES (?,?,?,?,?)",
                  (datetime.now().isoformat(timespec="minutes"), kind, title, detail, ref))


def create_meeting(m: dict, status: str) -> dict:
    with _lock, _db() as c:
        cur = c.execute(
            "INSERT INTO meetings(title,start,end,attendees,status,created_at) VALUES (?,?,?,?,?,?)",
            (m["title"], m["start"], m["end"], json.dumps(m["attendees"]),
             status, datetime.now().isoformat(timespec="minutes")))
        mid = cur.lastrowid
    add_timeline("reuniao", m["title"], f"Status: {status}", str(mid))
    return get_meeting(mid)


def get_meeting(mid: int) -> dict | None:
    with _lock, _db() as c:
        r = c.execute("SELECT * FROM meetings WHERE id=?", (mid,)).fetchone()
    return _row(r) if r else None


def list_meetings() -> list[dict]:
    with _lock, _db() as c:
        rows = c.execute("SELECT * FROM meetings ORDER BY id DESC").fetchall()
    return [_row(r) for r in rows]


def set_meeting_status(mid: int, status: str, join_url: str = "") -> dict | None:
    with _lock, _db() as c:
        c.execute("UPDATE meetings SET status=?, join_url=? WHERE id=?", (status, join_url, mid))
    return get_meeting(mid)


def save_transcript(mid: int, transcript: str) -> None:
    with _lock, _db() as c:
        c.execute("UPDATE meetings SET transcript=? WHERE id=?", (transcript, mid))


def save_report(mid: int, title: str, report: dict) -> dict:
    with _lock, _db() as c:
        cur = c.execute(
            "INSERT INTO reports(meeting_id,title,summary,data,engine,created_at) VALUES (?,?,?,?,?,?)",
            (mid, title, report.get("resumo", ""), json.dumps(report, ensure_ascii=False),
             report.get("engine", ""), datetime.now().isoformat(timespec="minutes")))
        rid = cur.lastrowid
    add_timeline("relatorio", title, report.get("resumo", "")[:180], str(rid))
    for a in report.get("acoes", []):
        add_timeline("acao", f"{a.get('responsavel','')}: {a.get('tarefa','')[:90]}",
                     a.get("prazo", ""), str(mid))
    return {"id": rid, **report}


def list_reports() -> list[dict]:
    with _lock, _db() as c:
        rows = c.execute("SELECT * FROM reports ORDER BY id DESC").fetchall()
    return [_row(r) for r in rows]


def list_timeline() -> list[dict]:
    with _lock, _db() as c:
        rows = c.execute("SELECT * FROM timeline ORDER BY id DESC LIMIT 100").fetchall()
    return [dict(r) for r in rows]
