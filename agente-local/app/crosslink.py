"""Cruzamento email x Teams x Jira: encontra onde a mesma pendência aparece.

Regras transparentes (sem caixa-preta):
- chave do Jira (PROJ-123) citada em email/chat liga a issue à fonte;
- email não lido ou prazo vencido no Jira marcam pendência;
- pessoa mencionada + palavra-chave em comum também relacionam.
Cada pendência lista as fontes, para você conferir na origem.
"""
import re

KEY_RE = re.compile(r"\b[A-Z]{2,10}-\d+\b")
STOPWORDS = {
    "para", "com", "sem", "que", "uma", "dos", "das", "nos", "nas", "por", "aos",
    "the", "reuniao", "email", "sobre", "projeto", "hoje", "amanha",
}


def _keys(text: str) -> set[str]:
    return set(KEY_RE.findall(text.upper()))


def _words(text: str) -> set[str]:
    words = set(re.findall(r"[a-zà-ÿ]{4,}", text.lower()))
    return words - STOPWORDS


def crosslink(emails: list[dict], chats: list[dict], issues: list[dict]) -> list[dict]:
    result = []
    for issue in issues:
        key_words = _words(issue["summary"])
        sources = []
        pending_reasons = []

        for mail in emails:
            text = f"{mail['subject']} {mail['body']}"
            if issue["key"] in _keys(text) or len(key_words & _words(text)) >= 2:
                sources.append({"type": "email", "label": f"Email de {mail['from']}: {mail['subject']}",
                                "unread": bool(mail.get("unread"))})
                if mail.get("unread"):
                    pending_reasons.append("email não lido sobre esta issue")

        for chat in chats:
            text = chat["text"]
            if issue["key"] in _keys(text) or len(key_words & _words(text)) >= 2:
                sources.append({"type": "teams", "label": f"Teams #{chat['channel']} — {chat['from']}: “{text[:90]}”",
                                "unread": False})

        status = issue.get("status", "").lower()
        done = "conclu" in status or "done" in status
        if not done and "vencido" in issue.get("due", "").lower():
            pending_reasons.append(f"prazo {issue['due']} no Jira")
        if not done and issue.get("due", "").lower().strip() in ("", "sem prazo"):
            pending_reasons.append("sem prazo definido no Jira")

        result.append({
            **issue,
            "sources": sources,
            "pending": bool(pending_reasons) if not done else False,
            "pending_reasons": [] if done else pending_reasons,
            "done": done,
        })
    result.sort(key=lambda r: (r["done"], not r["pending"], -len(r["sources"])))
    return result
