"""Configuração do agente local. Tudo por variáveis de ambiente / arquivo .env.

Sem credenciais = modo simulação (mock), ideal para testar o fluxo sem TI.
Com credenciais = adaptadores reais (Microsoft Graph + Jira Cloud).
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv(ROOT / ".env")


def get(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


class classproperty:  # property que funciona acessando pela classe (Config.x)
    def __init__(self, func):
        self.func = func

    def __get__(self, obj, typ=None):
        return self.func(typ)


class Config:
    host = get("AGENTE_HOST", "127.0.0.1")          # local por padrão: não expõe na rede
    port = int(get("AGENTE_PORT", "8765"))
    db_path = get("AGENTE_DB", str(ROOT / "agente.db"))
    llm_provider = get("AGENTE_LLM", "auto").lower()  # auto | mock | ollama | openai
    ollama_url = get("OLLAMA_URL", "http://127.0.0.1:11434")
    ollama_model = get("OLLAMA_MODEL", "llama3.1:8b")
    openai_key = get("OPENAI_API_KEY", "")
    openai_model = get("OPENAI_MODEL", "gpt-4o-mini")

    # Microsoft Graph (Azure app registration) — vazio = modo simulação
    ms_tenant = get("MS_TENANT_ID", "")
    ms_client = get("MS_CLIENT_ID", "")
    ms_secret = get("MS_CLIENT_SECRET", "")
    ms_user_id = get("MS_USER_ID", "")  # usuário cujos email/calendário serão lidos (app-only)

    # Jira Cloud — vazio = modo simulação
    jira_base = get("JIRA_BASE_URL", "").rstrip("/")  # ex.: https://suaempresa.atlassian.net
    jira_email = get("JIRA_EMAIL", "")
    jira_token = get("JIRA_API_TOKEN", "")
    jira_project = get("JIRA_PROJECT", "PROJ")

    @classproperty
    def graph_enabled(cls) -> bool:
        return bool(cls.ms_tenant and cls.ms_client and cls.ms_secret and cls.ms_user_id)

    @classproperty
    def jira_enabled(cls) -> bool:
        return bool(cls.jira_base and cls.jira_email and cls.jira_token)
