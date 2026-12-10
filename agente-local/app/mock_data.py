"""Dados de demonstração (modo simulação).

Representam email (Outlook), conversas do Teams e board do Jira de um projeto
fictício. Servem para testar o cruzamento de informações e o fluxo de reunião
sem nenhuma credencial. Com Graph/Jira configurados, estes dados são trocados
pelos reais pelos adaptadores em graph_client.py / jira_client.py.
"""

PEOPLE = [
    {"name": "Douglas Leao", "email": "douglas.leao@empresa.com.br", "role": "Você (organizador)"},
    {"name": "Ana Souza", "email": "ana.souza@empresa.com.br", "role": "Gerente de projeto"},
    {"name": "Bruno Lima", "email": "bruno.lima@empresa.com.br", "role": "Desenvolvedor"},
    {"name": "Carla Mendes", "email": "carla.mendes@empresa.com.br", "role": "Analista de negócios"},
    {"name": "Diego Prado", "email": "diego.prado@empresa.com.br", "role": "Arquiteto de dados"},
]

EMAILS = [
    {
        "id": "mail-1", "from": "Ana Souza", "subject": "PROJ-101: homologação atrasada",
        "body": "Pessoal, a homologação do PROJ-101 está atrasada porque os dados de teste "
                "não chegaram. Precisamos revisar na reunião de amanhã.",
        "unread": True, "date": "hoje, 09:12",
    },
    {
        "id": "mail-2", "from": "Carla Mendes", "subject": "Re: PROJ-102 - prazo do relatório",
        "body": "Segue o relatório parcial do PROJ-102. Faltam os indicadores de qualidade; "
                "envio a versão final até sexta-feira.",
        "unread": True, "date": "hoje, 08:40",
    },
    {
        "id": "mail-3", "from": "Diego Prado", "subject": "Banco de dados: novo ambiente",
        "body": "Ambiente de staging pronto. Isso destrava o PROJ-103 e a migração dos dados.",
        "unread": False, "date": "ontem, 17:05",
    },
]

TEAMS_CHATS = [
    {
        "id": "chat-1", "channel": "Projeto Aurora (geral)", "from": "Bruno Lima",
        "text": "Terminei a correção do PROJ-101, falta só testar. Vou enviar o resultado até amanhã.",
        "date": "hoje, 10:03",
    },
    {
        "id": "chat-2", "channel": "Projeto Aurora (geral)", "from": "Ana Souza",
        "text": "Combinado na reunião: o Diego fica responsável pelo plano de migração do PROJ-103.",
        "date": "ontem, 15:22",
    },
    {
        "id": "chat-3", "channel": "Suporte N2", "from": "Carla Mendes",
        "text": "Cliente perguntou do chamado PROJ-102 de novo. Alguém tem novidade?",
        "date": "ontem, 11:48",
    },
]

JIRA_ISSUES = [
    {"key": "PROJ-101", "summary": "Homologação da integração com o CRM", "status": "Em andamento",
     "assignee": "Bruno Lima", "due": "vencido há 2 dias", "priority": "Alta"},
    {"key": "PROJ-102", "summary": "Relatório de indicadores de qualidade", "status": "Em revisão",
     "assignee": "Carla Mendes", "due": "sexta-feira", "priority": "Média"},
    {"key": "PROJ-103", "summary": "Plano de migração do banco de dados", "status": "A fazer",
     "assignee": "Diego Prado", "due": "sem prazo", "priority": "Alta"},
    {"key": "PROJ-104", "summary": "Documentação da API externa", "status": "Concluído",
     "assignee": "Ana Souza", "due": "concluído ontem", "priority": "Baixa"},
]

SAMPLE_TRANSCRIPT = """Ana Souza: Bom dia, pessoal. Objetivo da reunião é revisar o PROJ-101, que está atrasado.
Bruno Lima: A correção ficou pronta ontem, falta homologar. Vou enviar o resultado dos testes até amanhã.
Carla Mendes: O relatório de indicadores do PROJ-102 sai até sexta-feira, mas faltam os dados de qualidade.
Diego Prado: O ambiente de staging já está pronto, então o plano de migração do PROJ-103 pode começar.
Ana Souza: Fica decidido: reunião diária de 15 minutos até a homologação terminar.
Ana Souza: Bruno, você fica responsável por agendar os testes com o cliente.
Diego Prado: Risco: se os dados de teste não chegarem, a migração atrasa uma semana.
"""
