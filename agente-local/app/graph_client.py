"""Microsoft Graph (Outlook/Teams/Calendário/transcrição) — adaptador real.

Usa client_credentials (app-only) com as permissões concedidas pelo admin do
tenant em MS_USER_ID. Sem credenciais, o servidor usa os dados de simulação
(mock_data.py) e este módulo não é chamado.

Permissões necessárias no Azure (admin consent):
Mail.Read, Calendars.ReadWrite, ChannelMessage.Read.All,
OnlineMeetingTranscript.Read.All, User.Read.All
"""
import json
import urllib.parse
import urllib.request

from .config import Config

GRAPH = "https://graph.microsoft.com/v1.0"
_token: dict = {}


def _access_token() -> str:
    if _token.get("value") and _token.get("expires_at", 0) > 0:
        import time
        if time.time() < _token["expires_at"] - 60:
            return _token["value"]
    import time
    body = urllib.parse.urlencode({
        "client_id": Config.ms_client, "client_secret": Config.ms_secret,
        "scope": "https://graph.microsoft.com/.default", "grant_type": "client_credentials",
    }).encode()
    req = urllib.request.Request(
        f"https://login.microsoftonline.com/{Config.ms_tenant}/oauth2/v2.0/token", data=body)
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read())
    _token.update(value=data["access_token"], expires_at=time.time() + int(data.get("expires_in", 3600)))
    return _token["value"]


def _get(path: str) -> dict:
    req = urllib.request.Request(f"{GRAPH}{path}",
                                 headers={"Authorization": f"Bearer {_access_token()}"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read())


def _post(path: str, payload: dict) -> dict:
    req = urllib.request.Request(
        f"{GRAPH}{path}", data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {_access_token()}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read() or b"{}")


def find_user(name_or_email: str) -> dict | None:
    term = urllib.parse.quote(name_or_email)
    data = _get(f"/users?$search=%22{term}%22&$top=5&$select=displayName,mail,userPrincipalName")
    users = data.get("value", [])
    if not users:
        return None
    u = users[0]
    return {"name": u.get("displayName", ""), "email": u.get("mail") or u.get("userPrincipalName", ""),
            "role": "Microsoft 365"}


def create_online_meeting(title: str, start: str, end: str, attendees: list[dict]) -> dict:
    """Cria o evento com reunião do Teams. Chamado SOMENTE após confirmação."""
    event = _post(f"/users/{Config.ms_user_id}/events", {
        "subject": title,
        "start": {"dateTime": start, "timeZone": "America/Sao_Paulo"},
        "end": {"dateTime": end, "timeZone": "America/Sao_Paulo"},
        "isOnlineMeeting": True,
        "onlineMeetingProvider": "teamsForBusiness",
        "attendees": [{"emailAddress": {"address": a["email"]}, "type": "required"}
                      for a in attendees if a.get("email")],
    })
    return {"id": event.get("id", ""), "join_url": event.get("onlineMeeting", {}).get("joinUrl", "")}


def latest_transcript(online_meeting_id: str) -> str:
    """Transcrição nativa do Teams após a reunião (requer 'Transcription' habilitada)."""
    data = _get(f"/users/{Config.ms_user_id}/onlineMeetings/{online_meeting_id}/transcripts")
    items = data.get("value", [])
    if not items:
        return ""
    tid = items[0]["id"]
    req = urllib.request.Request(
        f"{GRAPH}/users/{Config.ms_user_id}/onlineMeetings/{online_meeting_id}/transcripts/{tid}/content?$format=text/vtt",
        headers={"Authorization": f"Bearer {_access_token()}"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read().decode("utf-8", "ignore")
