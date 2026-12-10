# 🎓 GraphoClip — Conversor de Vídeos para Cursos Online e Redes Sociais

> 🌐 [English](README.md) · **Português (BR)**

Sistema web (100% no navegador, sem servidor para a edição) que ajuda a transformar um vídeo bruto em uma aula pronta para **Udemy, Hotmart, Kiwify, Teachable** e similares — e também em **cortes virais para TikTok, Instagram Reels e YouTube Shorts**, além de um **plano completo de canal dark no YouTube** (canal sem aparecer) voltado à monetização.

Toda exportação é convertida para o **formato exato que cada plataforma aceita** (veja a tabela abaixo) e, com a conta conectada, o vídeo/corte pode ser **enviado direto** para YouTube, TikTok ou Instagram — sem baixar e subir na mão.

## 🚀 Como usar

Basta abrir o arquivo `index.html` no navegador (Chrome ou Edge recomendados). Não precisa instalar nada.

> Opcional: sirva a pasta com qualquer servidor estático, por exemplo `python -m http.server 8000` e acesse `http://localhost:8000`. Servir em `http://localhost` / `http://127.0.0.1` é **necessário** para a publicação direta (as plataformas só autorizam origens locais).

> **A primeira conversão para MP4 precisa de internet**: o conversor (FFmpeg.wasm) é baixado uma única vez (~30 MB) e fica em cache no navegador. Se a conversão falhar, o sistema baixa a gravação bruta e avisa, em vez de falhar em silêncio.

## ✨ O que faz

1. **Upload e prévia do vídeo** — arraste MP4/MOV/WEBM; mostra duração, resolução, tamanho e formato. Tem vídeo de exemplo e uma **aula de demonstração** com roteiro para testar tudo sem arquivo.
2. **Melhoria de qualidade** — sliders de brilho, contraste, saturação e volume aplicados em tempo real, presets (“Udemy Profissional”, “Hotmart Vibrante”, “Aula/Tela Clara”…), realce de nitidez, redução de ruído e normalização de áudio. Exporta convertido para o perfil da plataforma (abaixo) via FFmpeg no navegador.
3. **Legendas automáticas** — cole o roteiro/transcrição e as frases são distribuídas na linha do tempo do vídeo; também aceita enviar `.srt`/`.vtt` pronto e transcrição ao vivo pelo microfone (Web Speech API, Chrome/Edge). Editor inline, legenda sobre o vídeo e downloads `.SRT`/`.VTT`.
4. **Análise & Cortes ✂️** — a partir do roteiro, detecta:
   - vícios de linguagem (“então”, “né”, “basicamente”, “tipo assim”…),
   - trechos repetidos,
   - frases longas demais, ritmo de fala inadequado, abertura sem gancho e fechamento fraco;
   - estima quanto o vídeo pode encurtar e sugere uma **nova duração**.
5. **Distribuição do conteúdo 🧩** — compara a duração com o ideal de cada plataforma (Udemy 3–8 min/aula, Hotmart 5–12 min etc.), divide vídeos longos em aulas equilibradas, gera títulos a partir dos temas detectados no roteiro e desenha a divisão na linha do tempo.
6. **Conexão com a página do curso 🔗** — cadastre plataforma, URL/nome do curso, token/webhook; teste a conexão, sincronize/importe a estrutura e publique o pacote (vídeo + legendas + aulas) como rascunho. As credenciais ficam só no navegador (localStorage).
7. **Exportar 📤** — checklist automático da aula e downloads: vídeo melhorado, legenda `.SRT`, legenda `.VTT`, relatório de cortes (`.txt`), estrutura do curso (`.json`) e instruções de upload passo a passo para a plataforma escolhida. Inclui o **🛡️ Validador de Qualidade**: estima a probabilidade de aprovação em Udemy, Hotmart, Kiwify, Teachable, YouTube (longo) e Shorts/TikTok/Reels a partir do seu vídeo/roteiro/legendas/título/ajustes — checks técnicos, de conteúdo e de conformidade (resolução, formato, duração, legendas, estrutura, gancho, vícios, repetições, ritmo, promoção externa e promessas enganosas), com bloqueadores destacados primeiro e relatório baixável (`.txt`).
8. **Shorts & Canal Dark 📱** — a suíte para redes sociais:
   - **Gerador de cortes virais** para TikTok, Instagram Reels e YouTube Shorts: escolhe os trechos com melhor gancho do seu roteiro/vídeo, gera título, texto de capa, legenda com hashtags e o motivo do potencial; prévia 9:16 e **exportação real de cada corte em MP4 H.264/AAC 1080×1920** com um clique.
   - **Auxiliar de Canal Dark (YouTube)**: por nicho (curiosidades, finanças, história, motivação, receitas, tecnologia/IA, quiz, esportes, ciência, educação) e formato sem aparecer (narração + banco de imagens, slides, texto na tela, compilação comentada de conteúdo próprio/licenciado), gera nomes do canal, descrição pronta, pilares de conteúdo, calendário de 14 dias, roteiros de Shorts (gancho/corpo/fechamento/CTA), estrutura de vídeo longo para AdSense e o **roteiro de monetização** (requisitos do Programa de Parceiros do YouTube: 1.000 inscritos + 4.000h públicas em 12 meses OU 10 milhões de views válidas em Shorts em 90 dias, além do cuidado com conteúdo reutilizado/direitos autorais). Kit completo baixável em `.txt`.

9. **Criar a partir de link do YouTube 📺** — cole qualquer link `youtube.com`/`youtu.be`/`/shorts/` na coluna do vídeo:
    - *Sem servidor (página estática):* importa título/autor (oEmbed), legendas quando o vídeo as expõe diretamente e mostra o player do YouTube incorporado — depois gera cortes/cursos a partir do roteiro importado (para exportar os trechos em MP4, envie o mesmo vídeo como arquivo — ex.: o download do seu próprio canal no YouTube Studio).
    - *Com o servidor local opcional (`pip install yt-dlp` + `python server/server.py`, veja `server/README.md`):* baixa o vídeo (até 1080p, MP4) e as legendas automáticas para dentro do editor — pipeline completo (melhorar, cortar, exportar MP4 por plataforma, enviar direto) sobre aquele vídeo. Use apenas conteúdo seu ou licenciado.

## 🎞️ Formatos de saída por plataforma (o que cada botão exporta)

| Destino | Arquivo | Resolução | Quadro/taxa |
|---|---|---|---|
| Udemy | MP4 · H.264 · AAC 192k | 1920×1080 (mín. 720p) | 30fps · ~5M vídeo |
| Hotmart Sparkle | MP4 · H.264 · AAC 192k | 1920×1080 (mín. 720p) | 30fps · ~5M vídeo |
| Kiwify / Teachable | MP4 · H.264 · AAC 192k | 1920×1080 (mín. 720p) | 30fps · ~5M vídeo |
| TikTok | MP4 · H.264 · AAC 128k | 1080×1920 (9:16) | 30fps · ~2,5M vídeo |
| Instagram Reels | MP4 · H.264 · AAC 128k | 1080×1920 (9:16) | 30fps · ~3M vídeo |
| YouTube Shorts | MP4 · H.264 · AAC 128k | 1080×1920 (9:16) | 30fps · ~3M vídeo |
| YouTube longo (canal dark) | MP4 · H.264 · AAC 192k | 1920×1080 (16:9) | 30fps · ~8M vídeo |

Todos com pixel format `yuv420p`, áudio estéreo 48kHz e `faststart` (MP4 otimizado para streaming/aceitação das plataformas). A conversão usa o FFmpeg compilado para navegador (FFmpeg.wasm), baixado uma vez na primeira exportação. Arquivos muito grandes podem estourar a memória do navegador; nesses casos o sistema baixa a gravação em tempo real e avisa.

## 🚀 Publicação automática (enviar direto, sem baixar e subir na mão)

Na aba **Shorts & Canal Dark → 🚀 Publicação automática**, conecte a plataforma uma vez:

- **YouTube (vídeos e Shorts):** login OAuth oficial do Google com um ID de cliente OAuth seu (grátis, ~5 min: Google Cloud Console → APIs e Serviços → Credenciais → Criar ID do cliente OAuth → Aplicativo Web → adicione a origem desta página em “Origens JavaScript autorizadas”; ative também a **YouTube Data API v3** em APIs e Serviços → Biblioteca). O upload usa o protocolo resumível oficial, com título/descrição/tags gerados pelo sistema e a privacidade escolhida (público/não listado/privado). Shorts saem com a URL `/shorts/...`.
- **TikTok:** OAuth pelo seu app no TikTok for Developers — cole **Client Key + Client Secret** e clique em *Entrar com TikTok (OAuth)*: abre a autorização oficial e o código é trocado pelo token automaticamente (cadastre a origem desta página como Redirect URI do app). Também dá para colar um access token manualmente. Os envios usam a Content Posting API (upload em chunks + acompanhamento do processamento). Apps **não auditados** pelo TikTok só postam como privado — por isso o padrão é `SELF_ONLY`; após a auditoria do app, a publicação pública funciona. O secret fica só no seu navegador (uso pessoal/local; em produção, essa troca deve ser feita em backend).
- **Instagram Reels:** Graph API com conta Business/Creator. Dá para colar um token `instagram_content_publish` **ou** conectar com **OAuth do Facebook** (App ID da Meta + login oficial, que detecta automaticamente a conta do Instagram vinculada à sua Página). Limitação oficial da Meta: o vídeo precisa estar numa **URL pública** (campo próprio no painel) — você hospeda o MP4 exportado (Drive público, Dropbox, seu servidor) e cola o link; criar o container, aguardar o processamento e publicar é automático.
- **Biblioteca local 🗂️:** todo vídeo/corte gerado é salvo automaticamente no navegador (IndexedDB), na aba Exportar — pré-visualize, baixe de novo ou envie depois pela conta OAuth conectada, sem precisar reexportar. Também dá para **importar um arquivo de vídeo local** para a biblioteca e enviar direto dali. Tokens TikTok/Instagram salvos são revalidados automaticamente ao abrir a página, e o botão **🧪 Testar todas as conexões** valida todas as plataformas configuradas com 1 clique (o token OAuth do YouTube é só da sessão e tem expiração — reconectar é 1 clique).

Com a plataforma conectada e “enviar automaticamente” ligado, **toda exportação de vídeo e de corte** é convertida para o formato da plataforma e enviada na hora (cópia local opcional). Nos cortes há o botão **🚀 Enviar direto** por card, e na aba Exportar o botão **🎬 Exportar e enviar direto** para a aula inteira.

## 📁 Estrutura do projeto

```
index.html          → página única (abas: Qualidade, Legendas, Análise, Conectar Curso, Shorts & Canal Dark, Exportar)
assets/style.css    → tema visual
assets/app.js       → lógica completa (vídeo, qualidade, legendas, análise, conversor, publicação direta, canal dark)
README.md           → English version
README.pt-BR.md     → este arquivo (português)
```

## ⚠️ Limitações honestas desta versão (protótipo local)

- A conversão para MP4/H.264/AAC roda no navegador via FFmpeg.wasm: a primeira exportação baixa o conversor (~30 MB, internet necessária nessa vez) e arquivos muito grandes podem estourar a memória do navegador (fallback = gravação em tempo real + aviso).
- Udemy/Hotmart não liberam publicação automática de vídeo para qualquer conta; por isso o Studio prepara o **pacote completo** e simula o envio pela conexão registrada (token/webhook).
- A publicação direta em redes sociais depende das **suas** credenciais/apps de plataforma (ID OAuth do Google, app do TikTok, token da Graph API) e das políticas de cada uma — nenhuma senha passa por este sistema.
- A análise de cortes é heurística sobre o roteiro. Detecção automática de silêncios no áudio exige a versão de produção abaixo.

## 🗺️ Roadmap de produção sugerido

- **FFmpeg em servidor** (MP4/H.264/AAC exatos por plataforma, upscale 1080p, loudnorm de áudio, corte automático de silêncios) para arquivos grandes.
- Transcrição automática com **Whisper** (legendas sincronizadas sem precisar do roteiro).
- Integrações oficiais por API/webhook para publicar direto no painel do instrutor, com renovação de tokens OAuth em backend (especialmente o ciclo de vida dos tokens do TikTok/Instagram).
