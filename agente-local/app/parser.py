"""Entende pedidos de reunião em português natural, ex.:

"preciso de uma reunião amanhã às 14h com Ana Souza e Bruno, título Revisão do Projeto, duração 1h30"

Extrai título, data/hora, duração e participantes (nomes do diretório ou emails).
Campos que faltam são devolvidos em `missing` para o agente pedir — nunca inventa.
"""
import re
import unicodedata
from datetime import datetime, timedelta

WEEKDAYS = {
    "segunda": 0, "terca": 1, "quarta": 2, "quinta": 3, "sexta": 4, "sabado": 5, "domingo": 6,
}


def _norm(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c)
    )


def resolve_person(token: str, people: list[dict]) -> dict | None:
    token = token.strip().strip(",.;")
    if "@" in token:
        for p in people:
            if p["email"].lower() == token.lower():
                return p
        name = token.split("@")[0].replace(".", " ").title()
        return {"name": name, "email": token.lower(), "role": "Convidado"}
    first = _norm(token).split()[0] if token.split() else ""
    for p in people:
        if _norm(p["name"]) == _norm(token) or _norm(p["name"]).split()[0] == first:
            return p
    if len(token.split()) >= 2:  # nome completo não cadastrado: mantém como convidado sem email
        return {"name": token.title(), "email": "", "role": "Não encontrado no diretório"}
    return None


def _parse_duration(norm: str) -> int:
    m = re.search(r"duracao[^0-9]*(\d+)\s*h(?:\s*e\s*(\d+)\s*min)?", norm)
    if m:
        return int(m.group(1)) * 60 + int(m.group(2) or 0)
    m = re.search(r"duracao[^0-9]*(\d+)\s*min", norm)
    if m:
        return int(m.group(1))
    m = re.search(r"\b(\d+)h(\d{2})\b", norm)  # 1h30 solto
    if m:
        return int(m.group(1)) * 60 + int(m.group(2))
    return 60


def _parse_datetime(norm: str, now: datetime) -> datetime | None:
    day = None
    if "amanha" in norm:
        day = (now + timedelta(days=1)).date()
    elif "hoje" in norm:
        day = now.date()
    else:
        m = re.search(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", norm)
        if m:
            year = int(m.group(3)) if m.group(3) else now.year
            if year < 100:
                year += 2000
            try:
                day = datetime(year, int(m.group(2)), int(m.group(1))).date()
            except ValueError:
                day = None
        if day is None:
            for name, weekday in WEEKDAYS.items():
                if name in norm:
                    delta = (weekday - now.weekday()) % 7 or 7
                    day = (now + timedelta(days=delta)).date()
                    break

    hour, minute = None, 0
    m = re.search(r"(?:as|a|às|para)\s*(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|horas?)?\b", norm)
    if m and ("as" in norm or "h" in norm or ":" in norm):
        hour, minute = int(m.group(1)), int(m.group(2) or 0)
    if hour is None:
        m = re.search(r"\b(\d{1,2}):(\d{2})\b", norm)
        if m:
            hour, minute = int(m.group(1)), int(m.group(2))
    if day is None or hour is None or hour > 23:
        return None
    return datetime(day.year, day.month, day.day, hour, minute)


def _parse_people(raw: str, people: list[dict]) -> list[dict]:
    emails = re.findall(r"[\w.+-]+@[\w-]+\.[\w.]+", raw)
    found: list[dict] = []
    for e in emails:
        p = resolve_person(e, people)
        if p and p not in found:
            found.append(p)
    m = re.search(r"\bcom\b(.+?)(?:,|\.|titulo|título|duracao|duração|$)", raw, re.I)
    if m:
        segment = m.group(1)
        parts = re.split(r"\s+e\s+|,|;", segment)
        for part in parts:
            part = part.strip()
            if part and "@" not in part:
                p = resolve_person(part, people)
                if p and p not in found:
                    found.append(p)
    return found


def _parse_title(raw: str, norm: str, people: list[dict]) -> str:
    m = re.search(r't[ií]tulo\s*[:\-]?\s*["“]?([^"”,.;\n]+)', raw, re.I)
    if m:
        return m.group(1).strip().strip('"')
    m = re.search(r'reuniao\s+(?:sobre|de|para)\s+["“]?([^"”,;\n]+)', raw, re.I)
    if m and "com" not in _norm(m.group(1))[:10]:
        return m.group(1).strip().strip('"').title()
    names = ", ".join(p["name"] for p in people)
    return f"Reunião com {names}" if names else "Reunião"


def parse_meeting_request(text: str, people: list[dict], now: datetime | None = None) -> dict:
    now = now or datetime.now()
    norm = _norm(text)
    attendees = _parse_people(text, people)
    start = _parse_datetime(norm, now)
    duration = _parse_duration(norm)
    missing = []
    if start is None:
        missing.append("data e horário (ex.: amanhã às 14h, sexta 10:30, 20/12 às 9h)")
    if not attendees:
        missing.append("participantes (ex.: com Ana Souza e Bruno Lima)")
    end = start + timedelta(minutes=duration) if start else None
    return {
        "title": _parse_title(text, norm, attendees),
        "start": start.isoformat(timespec="minutes") if start else None,
        "end": end.isoformat(timespec="minutes") if end else None,
        "duration_min": duration,
        "attendees": attendees,
        "online": True,  # reunião do Teams por padrão
        "missing": missing,
    }
