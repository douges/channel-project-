"""Agente pessoal local: email + Teams + Jira + reuniões transcritas.

Rode:  python server.py   ->  http://127.0.0.1:8765
Só biblioteca padrão do Python (nada para instalar). Sem credenciais,
roda em modo simulação com dados de exemplo (mock_data.py).

Rotas principais:
  GET  /api/health | /api/dashboard | /api/meetings | /api/reports | /api/timeline
  POST /api/chat            {"text": "preciso de reunião amanhã às 14h com Ana..."}
  POST /api/meetings/{id}/confirm | /cancel
  POST /api/meetings/{id}/transcript {"text": "..."}  -> gera relatório
  POST /api/teams/messages  (webhook do Bot Framework / Teams)
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import llm, mock_data, parser, store, teams
from app.config import Config

try:
    from app import graph_client, jira_client
except Exception:  # pragma: no cover
    graph_client = jira_client = None

STATIC = Path(__file__).resolve().parent / "static"


def fetch_sources() -> tuple[list, list, list, str]:
    """Email/Teams/Jira reais se configurados; senão, dados de simulação."""
    emails, chats, issues = mock_data.EMAILS, mock_data.TEAMS_CHATS, mock_data.JIRA_ISSUES
    mode = "simulação"
    if Config.jira_enabled and jira_client:
        try:
            issues = jira_client.list_issues()
            mode = "Jira real + simulação p/ email/Teams"
        except Exception as e:
            store.add_timeline("erro", "Falha ao ler Jira", str(e)[:160])
    return emails, chats, issues, mode


def handle_chat(text: str) -> dict:
    """Interpretador do chat: pede reunião -> devolve cartão de confirmação."""
    parsed = parser.parse_meeting_request(text, mock_data.PEOPLE)
    if parsed["missing"]:
        return {
            "reply": "Consigo marcar, mas faltam: " + "; ".join(parsed["missing"]) + ".",
            "meeting": None,
        }
    meeting = store.create_meeting(parsed, status="aguardando_confirmacao")
    people = ", ".join(f"{a['name']} ({a.get('email') or 'sem email'})" for a in meeting["attendees"])
    return {
        "reply": (f"Preparei o convite, mas ainda NÃO enviei. Confira:\n"
                  f"• Título: {meeting['title']}\n• Quando: {meeting['start']} até {meeting['end']}\n"
                  f"• Envolvidos: {people}\nConfirme ou cancele no cartão abaixo."),
        "meeting": meeting,
        "card": teams.confirmation_card(meeting),
    }


def confirm_meeting(mid: int) -> dict:
    meeting = store.get_meeting(mid)
    if not meeting:
        return {"error": "reunião não encontrada"}
    if Config.graph_enabled and graph_client:
        result = graph_client.create_online_meeting(
            meeting["title"], meeting["start"], meeting["end"], meeting["attendees"])
        join_url = result.get("join_url", "")
    else:
        join_url = f"(simulação) https://teams.microsoft.com/l/meetup-join/agente-{mid}"
    updated = store.set_meeting_status(mid, "convite_enviado", join_url)
    store.add_timeline("convite", meeting["title"],
                       "Convite enviado para: " + ", ".join(a["name"] for a in meeting["attendees"]), str(mid))
    return updated


def generate_report(mid: int, transcript: str) -> dict:
    meeting = store.get_meeting(mid)
    if not meeting:
        return {"error": "reunião não encontrada"}
    store.save_transcript(mid, transcript)
    report = llm.summarize(transcript, mock_data.PEOPLE)
    saved = store.save_report(mid, meeting["title"], report)
    store.set_meeting_status(mid, "relatorio_pronto", meeting.get("join_url", ""))
    return saved


def handle_teams_activity(activity: dict) -> dict:
    """Webhook do Teams (Bot Framework). Responde com texto ou Adaptive Card."""
    value = activity.get("value") or {}
    action = value.get("action")
    if action in ("confirm_meeting", "cancel_meeting"):
        mid = int(value.get("meeting_id", 0))
        if action == "confirm_meeting":
            m = confirm_meeting(mid)
            return teams.text_reply(
                f"✅ Convite enviado: '{m['title']}' — {m['start']}. Link: {m.get('join_url','')}")
        store.set_meeting_status(mid, "cancelada")
        return teams.text_reply("❌ Reunião cancelada. Nenhum convite foi enviado.")
    text = (activity.get("text") or "").strip()
    if not text:
        return teams.text_reply("Olá! Peça uma reunião, ex.: 'preciso de reunião amanhã às 14h com Ana Souza, título Revisão'")
    result = handle_chat(text)
    if result.get("meeting"):
        return teams.card_reply(result["meeting"])
    return teams.text_reply(result["reply"])


def seed_demo() -> None:
    """Primeira execução: uma reunião passada com transcrição, para testar o relatório."""
    if store.list_meetings():
        return
    from datetime import datetime, timedelta
    start = datetime.now() - timedelta(days=1)
    m = store.create_meeting({
        "title": "Revisão do Projeto Aurora", "start": start.isoformat(timespec="minutes"),
        "end": (start + timedelta(hours=1)).isoformat(timespec="minutes"),
        "attendees": mock_data.PEOPLE[1:4], "online": True, "missing": [],
    }, status="realizada")
    store.save_transcript(m["id"], mock_data.SAMPLE_TRANSCRIPT)
    store.add_timeline("transcricao", "Revisão do Projeto Aurora",
                       "Transcrição nativa do Teams recebida (simulação)", str(m["id"]))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # silencioso no console
        pass

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            return {}

    def do_GET(self):
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            f = STATIC / "index.html"
            data = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        elif path == "/api/health":
            self._json({
                "ok": True, "graph": Config.graph_enabled, "jira": Config.jira_enabled,
                "llm": Config.llm_provider, "ollama_model": Config.ollama_model,
                "port": Config.port,
            })
        elif path == "/api/dashboard":
            from app.crosslink import crosslink
            emails, chats, issues, mode = fetch_sources()
            self._json({
                "mode": mode, "emails": emails, "chats": chats,
                "crosslink": crosslink(emails, chats, issues),
                "people": mock_data.PEOPLE,
            })
        elif path == "/api/meetings":
            self._json(store.list_meetings())
        elif path == "/api/reports":
            self._json(store.list_reports())
        elif path == "/api/timeline":
            self._json(store.list_timeline())
        else:
            self._json({"error": "não encontrado"}, 404)

    def do_POST(self):
        path = urlparse(self.path).path
        body = self._body()
        try:
            if path == "/api/chat":
                self._json(handle_chat(body.get("text", "")))
            elif path == "/api/teams/messages":
                self._json(handle_teams_activity(body))
            elif path.startswith("/api/meetings/") and path.endswith("/confirm"):
                self._json(confirm_meeting(int(path.split("/")[3])))
            elif path.startswith("/api/meetings/") and path.endswith("/cancel"):
                mid = int(path.split("/")[3])
                store.set_meeting_status(mid, "cancelada")
                self._json(store.get_meeting(mid))
            elif path.startswith("/api/meetings/") and path.endswith("/transcript"):
                mid = int(path.split("/")[3])
                text = body.get("text", "")
                if not text.strip():
                    meeting = store.get_meeting(mid)
                    text = (meeting or {}).get("transcript") or mock_data.SAMPLE_TRANSCRIPT
                self._json(generate_report(mid, text))
            else:
                self._json({"error": "não encontrado"}, 404)
        except Exception as e:  # nunca derruba o agente por um pedido ruim
            self._json({"error": str(e)}, 500)


def main():
    store.init_db()
    seed_demo()
    server = ThreadingHTTPServer((Config.host, Config.port), Handler)
    print(f"Agente local no ar: http://{Config.host}:{Config.port}")
    print(f"Graph={'real' if Config.graph_enabled else 'simulação'} | "
          f"Jira={'real' if Config.jira_enabled else 'simulação'} | LLM={Config.llm_provider}")
    server.serve_forever()


if __name__ == "__main__":
    main()
