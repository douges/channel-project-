"""Integração com o Teams via Bot Framework (webhook /api/teams/messages).

Fluxo: usuário pede a reunião no chat do Teams -> agente responde com um
Adaptive Card listando título, horário e TODOS os envolvidos -> só cria o
convite do Outlook/Teams após o clique em "Confirmar e enviar convite".

No modo local, o endpoint recebe o mesmo JSON de atividade que o Azure Bot
envia (type/text/from/value). Para funcionar de verdade no Teams:
registrar Azure Bot + túnel HTTPS (ngrok) + app do Teams (teams-app/manifest.json).
Ver README.md. NOTA DE SEGURANÇA: em produção, validar o JWT do Bot Framework
(appId/senha do Azure Bot) antes de processar — TODO antes de uso corporativo.
"""


def confirmation_card(meeting: dict) -> dict:
    people_lines = "\n".join(
        f"• {a['name']} ({a.get('email') or 'email não encontrado'})" for a in meeting["attendees"])
    facts = [
        {"title": "Título", "value": meeting["title"]},
        {"title": "Quando", "value": f"{meeting['start']} até {meeting['end']}"},
        {"title": "Onde", "value": "Reunião do Microsoft Teams (online)"},
        {"title": "Convidados", "value": people_lines},
    ]
    return {
        "type": "AdaptiveCard", "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
        "version": "1.4",
        "body": [
            {"type": "TextBlock", "size": "Medium", "weight": "Bolder",
             "text": "Confirmar envio do convite?"},
            {"type": "TextBlock", "wrap": True,
             "text": "Confira todos os envolvidos antes de confirmar. Nada foi enviado ainda."},
            {"type": "FactSet", "facts": facts},
        ],
        "actions": [
            {"type": "Action.Submit", "title": "✅ Confirmar e enviar convite",
             "data": {"action": "confirm_meeting", "meeting_id": meeting["id"]}},
            {"type": "Action.Submit", "title": "❌ Cancelar",
             "data": {"action": "cancel_meeting", "meeting_id": meeting["id"]}},
        ],
    }


def text_reply(text: str) -> dict:
    return {"type": "message", "text": text}


def card_reply(meeting: dict) -> dict:
    return {
        "type": "message",
        "text": f"Confira a reunião '{meeting['title']}' antes de eu enviar o convite:",
        "attachments": [{
            "contentType": "application/vnd.microsoft.card.adaptive",
            "content": confirmation_card(meeting),
        }],
    }
