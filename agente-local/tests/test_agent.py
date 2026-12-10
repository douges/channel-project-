"""Testes do agente local (stdlib unittest, sem rede e sem IA).

Rode:  python -m unittest discover -s tests -v
"""
import os
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ["AGENTE_LLM"] = "mock"  # heurística determinística nos testes
os.environ["AGENTE_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")

from app import crosslink, llm, mock_data, parser, store, teams  # noqa: E402
import server  # noqa: E402

NOW = datetime(2026, 12, 10, 9, 0)  # quinta-feira


class ParserTests(unittest.TestCase):
    def test_full_request(self):
        p = parser.parse_meeting_request(
            "preciso de reunião amanhã às 14h com Ana Souza e Bruno Lima, "
            "título Revisão do PROJ-101, duração 1h", mock_data.PEOPLE, now=NOW)
        self.assertEqual(p["missing"], [])
        self.assertEqual(p["title"], "Revisão do PROJ-101")
        self.assertEqual(p["start"], "2026-12-11T14:00")
        self.assertEqual(p["end"], "2026-12-11T15:00")
        self.assertEqual([a["name"] for a in p["attendees"]], ["Ana Souza", "Bruno Lima"])

    def test_missing_fields_are_reported_not_invented(self):
        p = parser.parse_meeting_request("preciso falar com Diego", mock_data.PEOPLE, now=NOW)
        self.assertIn("data e horário", " ".join(p["missing"]))
        p2 = parser.parse_meeting_request("reunião amanhã às 10h", mock_data.PEOPLE, now=NOW)
        self.assertTrue(any("participantes" in m for m in p2["missing"]))

    def test_weekday_and_duration_30min(self):
        p = parser.parse_meeting_request(
            "reuniao sexta às 10:30 com Carla, titulo PROJ-102, duracao 30min",
            mock_data.PEOPLE, now=NOW)
        self.assertEqual(p["start"], "2026-12-11T10:30")
        self.assertEqual(p["end"], "2026-12-11T11:00")


class CrosslinkTests(unittest.TestCase):
    def test_jira_linked_to_email_and_teams_and_pending(self):
        rows = crosslink.crosslink(mock_data.EMAILS, mock_data.TEAMS_CHATS, mock_data.JIRA_ISSUES)
        by_key = {r["key"]: r for r in rows}
        self.assertTrue(by_key["PROJ-101"]["pending"])          # vencido no Jira
        self.assertGreaterEqual(len(by_key["PROJ-101"]["sources"]), 2)  # email + Teams
        self.assertTrue(by_key["PROJ-104"]["done"])
        self.assertFalse(by_key["PROJ-104"]["pending"])


class ReportTests(unittest.TestCase):
    def test_heuristic_extracts_decision_action_risk(self):
        r = llm.heuristic_report(mock_data.SAMPLE_TRANSCRIPT, mock_data.PEOPLE)
        self.assertTrue(r["decisoes"])
        self.assertTrue(any(a["responsavel"] == "Bruno Lima" for a in r["acoes"]))
        self.assertTrue(r["riscos"])


class FlowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        store.init_db()

    def test_chat_asks_confirmation_before_sending(self):
        r = server.handle_chat(
            "preciso de reunião amanhã às 14h com Ana Souza e Bruno, título Revisão, duração 1h")
        self.assertIsNotNone(r["meeting"])
        self.assertEqual(r["meeting"]["status"], "aguardando_confirmacao")
        self.assertIn("ainda NÃO enviei", r["reply"])
        # Adaptive Card lista TODOS os envolvidos antes do envio
        card = teams.confirmation_card(r["meeting"])
        facts = " ".join(f["value"] for f in card["body"][2]["facts"])
        self.assertIn("Ana Souza", facts)
        self.assertIn("Bruno Lima", facts)
        # Só após confirmar o convite "é enviado" (simulação) e ganha link
        confirmed = server.confirm_meeting(r["meeting"]["id"])
        self.assertEqual(confirmed["status"], "convite_enviado")
        self.assertIn("agente-", confirmed["join_url"])

    def test_teams_activity_returns_card(self):
        act = server.handle_teams_activity({
            "type": "message", "text": "reuniao amanha as 9h com Diego Prado, titulo Migracao"})
        self.assertEqual(act["attachments"][0]["contentType"],
                         "application/vnd.microsoft.card.adaptive")

    def test_report_from_transcript_and_timeline(self):
        seed = store.create_meeting({
            "title": "Teste", "start": "2026-12-11T09:00", "end": "2026-12-11T10:00",
            "attendees": mock_data.PEOPLE[1:2]}, status="realizada")
        rep = server.generate_report(seed["id"], mock_data.SAMPLE_TRANSCRIPT)
        self.assertTrue(rep["acoes"])
        kinds = [t["kind"] for t in store.list_timeline()]
        self.assertIn("relatorio", kinds)
        self.assertIn("acao", kinds)


if __name__ == "__main__":
    unittest.main()
