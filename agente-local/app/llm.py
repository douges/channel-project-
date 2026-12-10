"""Resumo/relatório de reunião com IA híbrida configurável.

Ordem (AGENTE_LLM=auto): Ollama local (llama3.1) -> OpenAI (se houver chave) ->
heurística local determinística. Nunca falha: sem IA, usa a heurística, que
extrai decisões e tarefas por regras de linguagem (verbos + responsáveis do
diretório + prazos citados). O painel mostra qual motor gerou cada relatório.
"""
import json
import re
import urllib.request
import urllib.error

from .config import Config

ACTION_VERBS = [
    "vou", "vai", "fica responsavel", "ficara responsavel", "enviar", "envio", "preparar",
    "agendar", "entregar", "corrigir", "revisar", "testar", "homologar", "documentar",
]
DECISION_WORDS = ["decidido", "combinado", "fica decidido", "acordado", "definido"]


def _call_json(url: str, payload: dict, timeout: int = 120) -> dict:
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _extract_json(text: str) -> dict | None:
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        data = json.loads(text[start:end + 1])
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


PROMPT = """Você é o secretário da reunião. Analise a transcrição e responda SOMENTE com JSON válido, neste formato exato:
{{"resumo": "2-3 frases do que foi tratado", "decisoes": ["decisão tomada", ...], "acoes": [{{"responsavel": "nome", "tarefa": "ação", "prazo": "quando, ou vazio"}}], "riscos": ["risco citado", ...], "proximos_passos": ["próximo passo", ...]}}
Use os nomes das pessoas como aparecem na transcrição. Não invente prazos que não foram ditos.

TRANSCRIÇÃO:
{transcript}
"""


def _ai_report(transcript: str) -> tuple[dict | None, str]:
    if Config.llm_provider in ("auto", "ollama"):
        try:
            data = _call_json(f"{Config.ollama_url}/api/generate", {
                "model": Config.ollama_model, "prompt": PROMPT.format(transcript=transcript),
                "stream": False, "options": {"temperature": 0.2},
            })
            parsed = _extract_json(data.get("response", ""))
            if parsed:
                return parsed, f"Ollama ({Config.ollama_model})"
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
            pass
    if Config.llm_provider in ("auto", "openai") and Config.openai_key:
        try:
            data = _call_json("https://api.openai.com/v1/chat/completions", {
                "model": Config.openai_model, "temperature": 0.2,
                "messages": [{"role": "user", "content": PROMPT.format(transcript=transcript)}],
            }, timeout=60)
            parsed = _extract_json(data["choices"][0]["message"]["content"])
            if parsed:
                return parsed, f"OpenAI ({Config.openai_model})"
        except Exception:  # qualquer falha de rede/chave cai para a heurística
            pass
    return None, ""


def heuristic_report(transcript: str, people: list[dict]) -> dict:
    """Extração por regras: transparente e funciona offline, sem IA."""
    names = [p["name"] for p in people] + ["Você"]
    decisions, actions, risks = [], [], []
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", transcript.replace("\n", " ")) if s.strip()]
    for sent in sentences:
        clean = re.sub(r"^[^:]{2,40}:", "", sent).strip()  # remove "Nome:" do início
        low = clean.lower()
        if any(w in low for w in DECISION_WORDS):
            decisions.append(clean)
        elif "risco" in low or "atrasa" in low or "depende de" in low:
            risks.append(clean)
        owner = next((n for n in names if n.lower().split()[0] in low), "")
        if any(v in low for v in ACTION_VERBS) and owner:
            due_m = re.search(r"(até|para)\s+([^.,;]+)", low)
            actions.append({
                "responsavel": owner, "tarefa": clean,
                "prazo": due_m.group(0).strip() if due_m else "",
            })
    first = re.sub(r"^[^:]{2,40}:", "", sentences[0]).strip() if sentences else ""
    return {
        "resumo": first or "Sem falas identificadas na transcrição.",
        "decisoes": decisions, "acoes": actions, "riscos": risks,
        "proximos_passos": [a["tarefa"] for a in actions],
    }


def summarize(transcript: str, people: list[dict]) -> dict:
    if Config.llm_provider != "mock":
        data, engine = _ai_report(transcript)
        if data:
            data.setdefault("decisoes", [])
            data.setdefault("acoes", [])
            data.setdefault("riscos", [])
            data.setdefault("proximos_passos", [])
            return data | {"engine": engine}
    return heuristic_report(transcript, people) | {"engine": "regras locais (sem IA)"}
