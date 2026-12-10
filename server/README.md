# CourseStudio — servidor local (importação do YouTube)

Servidor opcional em Python (stdlib + `yt-dlp`) que permite **criar a partir de links do YouTube** dentro do CourseStudio:

- importar **título, autor, duração e legendas** (pt/en, com tempos) de qualquer vídeo público;
- **baixar o vídeo** (até 1080p, MP4) para `server/files/` e carregá-lo no editor para cortar, melhorar a qualidade, exportar em MP4 e enviar direto às plataformas.

## Como rodar

```bash
pip install yt-dlp
python server/server.py
```

Depois abra **http://127.0.0.1:8765** no navegador (o servidor já serve a página do CourseStudio) — ou abra o `index.html` normalmente: o painel detecta o servidor em `127.0.0.1:8765` automaticamente.

No CourseStudio, na coluna do vídeo, cole o link em **“📺 Criar a partir de um link do YouTube”** e use:

- **📥 Importar roteiro** — só metadados + legendas (rápido, não baixa o vídeo);
- **🎬 Baixar vídeo (servidor local) p/ editar** — baixa o arquivo e carrega no player para editar/cortar/exportar.

## Endpoints

| Rota | Descrição |
|---|---|
| `GET /api/health` | `{ok, ytDlp}` — se o CourseStudio encontra o servidor |
| `POST /api/youtube/import` `{url}` | Metadados + legendas com tempos (sem baixar o vídeo) |
| `POST /api/youtube/download` `{url}` | Baixa o vídeo (≤1080p, MP4) para `server/files/` e devolve `fileUrl` + metadados + legendas |
| `GET /files/<arquivo>` | Arquivo de vídeo baixado (com CORS para o editor) |
| `/*` | Arquivos estáticos do projeto |

## Observações

- Escuta apenas em `127.0.0.1` (sua máquina). Nada é exposto à internet.
- Requer `yt-dlp` atualizado para novos formatos do YouTube: atualize com `pip install -U yt-dlp`.
- Vídeos privados/membros ou com restrição de região podem falhar na extração.
- **Direitos:** use apenas links de vídeos seus ou devidamente licenciados. Reenviar conteúdo de terceiros sem autorização pode gerar bloqueios de direitos autorais e reprovação na monetização.
- Sem este servidor, a importação funciona em modo básico: título via oEmbed, legendas diretas quando o vídeo as expõe, e player do YouTube incorporado para assistir e gerar cortes pelo roteiro.
