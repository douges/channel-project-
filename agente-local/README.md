# 🤖 Agente Local — Email × Teams × Jira × Reuniões

Agente que roda **na sua máquina** (só Python padrão — `pip install` não é necessário) e:

1. **Cruza informações** de email (Outlook), conversas do Teams e o board do Jira — mostrando atualizações, o que está pendente, vencido ou sem prazo, e em quais fontes cada issue aparece.
2. **Marca reuniões pelo chat** — você diz em linguagem natural (“preciso de reunião amanhã às 14h com Ana e Bruno, título Revisão, duração 1h”), o agente monta o convite e **pede sua confirmação listando todos os envolvidos antes de enviar**. Só depois do “Confirmar” o convite do Teams/Outlook é criado.
3. **Gera relatório das reuniões** — a partir da **transcrição nativa do Teams**, extrai resumo, decisões, tarefas combinadas (responsável + prazo), riscos e próximos passos, e alimenta um **cronograma de evolução** (linha do tempo no painel).

> **Estado atual: protótipo funcional em modo simulação.** Sem nenhuma credencial, ele usa dados de exemplo (`app/mock_data.py`) para você testar todos os fluxos. Os adaptadores reais (Microsoft Graph, Jira Cloud, Teams Bot, Ollama/OpenAI) já estão no código e são ligados só por variáveis de ambiente — ver “Ligar nas suas contas” abaixo.

## ▶️ Como rodar (modo simulação, 1 minuto)

Pré-requisito: **Python 3.10+**. Nada para instalar.

```powershell
cd agente-local
.\run.ps1        # ou: python server.py
```

Abra **http://127.0.0.1:8765** (o agente escuta só em `127.0.0.1` — não fica exposto na rede).

### O que testar no painel

| Aba | Teste |
|---|---|
| 💬 Conversar | Envie: `preciso de reunião amanhã às 14h com Ana Souza e Bruno Lima, título Revisão do PROJ-101, duração 1h` → aparece o cartão com **todos os envolvidos**; nada é enviado até você confirmar. `preciso falar com Diego` → o agente pede o que falta em vez de inventar. |
| 📌 Pendências | Jira × email × Teams cruzados: PROJ-101 vencido e citado em email não lido + chat; PROJ-103 sem prazo; PROJ-104 concluído. |
| 🎙️ Reuniões e relatórios | Na reunião de demonstração, clique em **“Gerar relatório da transcrição”** → resumo, decisões, tarefas e riscos. |
| 🗓️ Cronograma | Linha do tempo com convites, relatórios e tarefas combinadas. |

Testes automatizados (sem rede/IA):

```powershell
python -m unittest discover -s tests -v   # 8 testes: parser pt-BR, cruzamento, confirmação, relatório, Teams
```

## 🧠 IA dos relatórios (híbrida)

`AGENTE_LLM=auto` (padrão): tenta **Ollama local** → **OpenAI** (se houver chave) → **regras locais** determinísticas. O relatório mostra qual motor o gerou.

- **Ollama (recomendado):** já instalado nesta máquina com `llama3.1:8b`. Os dados da reunião nunca saem do PC. Pode demorar ~10–60s por relatório em CPU.
- **OpenAI/Azure OpenAI:** melhor qualidade/velocidade, mas o texto sai da máquina — verifique a política de dados da empresa antes de usar com material corporativo.
- **Mock/regras:** `AGENTE_LLM=mock` — extrai decisões (“fica decidido…”), tarefas (“Bruno vai enviar até…”) e riscos por expressões, sem IA. Instântaneo e previsível.

## 🔌 Ligar nas suas contas (quando tiver as credenciais)

Copie `.env.example` para `.env` e preencha. Sem preencher, continua em simulação.

### 1) Microsoft 365 — email, calendário, Teams, transcrições (Graph)

1. **Azure Portal → App registrations → Novo registro** (plataforma atual: “Contas neste diretório organizacional” no tenant corporativo, ou conta Microsoft pessoal num tenant de teste).
2. **Permissões de API → Adicionar** (Application permissions, com **consentimento do admin/TI** no tenant corporativo):
   `Mail.Read`, `Calendars.ReadWrite`, `ChannelMessage.Read.All`, `OnlineMeetingTranscript.Read.All`, `User.Read.All`.
3. **Certificados e segredos → Novo segredo**; anote tenant ID, client ID e o segredo.
4. No `.env`: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` e `MS_USER_ID` (ID do usuário cujos email/calendário/transcrições serão lidos no modo app-only).

Com isso: o “Confirmar” cria o evento online do Teams de verdade (`app/graph_client.py:create_online_meeting`), e a transcrição nativa da reunião é baixada via Graph (`latest_transcript`) — **a transcrição nativa precisa estar habilitada** na reunião (configuração do Teams/organizador: “Transcrição” ligada para os participantes).

### 2) Jira Cloud

Gere um **API token** (Atlassian → perfil → Segurança → Tokens de API) e preencha `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT` (ex.: `PROJ`). O painel passa a ler o board real (`app/jira_client.py`). Comentar numa issue só acontece mediante ação sua explícita.

### 3) Agente dentro do Teams (Bot Framework)

O Teams só conversa com serviços **HTTPS públicos**. O caminho padrão:

1. **Azure Bot** (Azure Portal → criar Azure Bot + Web App Bot/App Service) com o App ID/secret; aponte o **endpoint de mensagens** para `https://SEU-TUNEL/api/teams/messages`.
2. Exponha este agente local com um túnel HTTPS (ex.: `ngrok http 8765`) — idealmente só para desenvolvimento/teste; em produção, o bot deve rodar num host sempre ligado (VM/App Service), pois **máquina desligada = agente offline**.
3. Instale o app do Teams: edite `teams-app/manifest.json` (troque `SUBSTITUA_PELO_APP_ID_DO_AZURE_BOT` e o `id`/domínios), comprima em zip e faça sideload em Teams → Apps → Gerenciar seus apps → Enviar um app.
4. No chat do Teams, peça a reunião normalmente: o agente responde com um **Adaptive Card de confirmação** (título, horário e todos os convidados) e só envia após o clique.

> ⚠️ **Segurança (antes de uso corporativo):** validar o JWT do Bot Framework (App ID/senha) no webhook, trocar o modo app-only por **OAuth delegado do usuário** (ler só a caixa de quem está falando), restringir quem pode falar com o agente, e revisar retenção/LGPD das transcrições (dados são salvos em `agente.db` local).

## 🗂️ Estrutura

```
server.py            API HTTP + webhook do Teams (só stdlib: roda sem pip install)
static/index.html    painel web local (chat, pendências, relatórios, cronograma)
app/parser.py        entende "reunião amanhã às 14h com Ana e Bruno, título X, 1h"
app/crosslink.py     cruzamento email × Teams × Jira (regras transparentes)
app/llm.py           relatório: Ollama -> OpenAI -> regras locais
app/graph_client.py  Microsoft Graph real (modo simulação ignora)
app/jira_client.py   Jira Cloud real            app/teams.py  Adaptive Card de confirmação
app/store.py         SQLite local (reuniões, relatórios, linha do tempo)
app/mock_data.py     dados de demonstração
teams-app/manifest.json   app do Teams (template)
tests/               8 testes automatizados
```

## 🗺️ Roadmap sugerido

- Microsoft Graph **change notifications** (webhooks) em vez de consulta manual: email/chat novo já atualiza as pendências.
- Relatório da reunião **postado automaticamente** no canal/grupo do Teams e como comentário nas issues do Jira citadas (sempre com sua confirmação).
- Criação de issues de Jira a partir das tarefas combinadas (com confirmação).
- Modo delegado (perfil de quem conversa) e agenda de “próximas reuniões de hoje” com busca da transcrição assim que a reunião termina.
