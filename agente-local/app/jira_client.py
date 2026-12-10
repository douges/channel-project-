"""Jira Cloud (REST API v3) — adaptador real. Sem credenciais, usa mock_data.

Autenticação: email + API token (Atlassian > Perfil > Segurança > Tokens de API).
Leitura de issues do projeto; comentários só com ação explícita do usuário.
"""
import base64
import json
import urllib.parse
import urllib.request

from .config import Config


def _headers() -> dict:
    raw = base64.b64encode(f"{Config.jira_email}:{Config.jira_token}".encode()).decode()
    return {"Authorization": f"Basic {raw}", "Accept": "application/json",
            "Content-Type": "application/json"}


def list_issues(max_results: int = 25) -> list[dict]:
    jql = urllib.parse.quote(f"project = {Config.jira_project} ORDER BY updated DESC")
    url = f"{Config.jira_base}/rest/api/3/search/jql?jql={jql}&maxResults={max_results}"
    req = urllib.request.Request(url, headers=_headers())
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read())
    issues = []
    for it in data.get("issues", []):
        f = it.get("fields", {})
        issues.append({
            "key": it.get("key", ""),
            "summary": f.get("summary", ""),
            "status": (f.get("status") or {}).get("name", ""),
            "assignee": ((f.get("assignee") or {}).get("displayName") or "sem responsável"),
            "due": f.get("duedate") or "sem prazo",
            "priority": ((f.get("priority") or {}).get("name") or ""),
        })
    return issues


def add_comment(key: str, text: str) -> bool:
    """Adiciona comentário (ex.: resumo da reunião). Usar só após confirmação."""
    payload = {"body": {"type": "doc", "version": 1, "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": text}]}]}}
    req = urllib.request.Request(
        f"{Config.jira_base}/rest/api/3/issue/{key}/comment",
        data=json.dumps(payload).encode(), headers=_headers(), method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.status in (200, 201)
