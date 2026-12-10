# 🎓 GraphoClip — Video Converter for Online Courses & Social Media

> 🌐 **English** · [Português (BR)](README.pt-BR.md)

A web system (100% in the browser, no server required for editing) that helps you turn a raw video into a ready-to-publish lesson for **Udemy, Hotmart, Kiwify, Teachable** and similar platforms — and also into **viral cuts for TikTok, Instagram Reels and YouTube Shorts**, plus a complete **faceless ("dark channel") YouTube plan** focused on monetization.

Every export is converted to the **exact format each platform accepts** (see the table below), and with a connected account the video/cut can be **sent directly** to YouTube, TikTok or Instagram — no manual download-then-upload.

## 🚀 How to run

Just open `index.html` in your browser (Chrome or Edge recommended). Nothing to install.

> Optional: serve the folder with any static server, e.g. `python -m http.server 8000` and visit `http://localhost:8000`. Serving over `http://localhost` / `http://127.0.0.1` is **required** for direct publishing features (platforms only authorize local origins).

> **First MP4 conversion needs internet**: the converter (FFmpeg.wasm) is downloaded once (~30 MB) and then cached by the browser. If conversion fails, the system downloads the raw recording and warns you instead of failing silently.

## ✨ What it does

1. **Upload & preview** — drag & drop MP4/MOV/WEBM; shows duration, resolution, size and format. Includes a sample video and a full **demo lesson** (with script) so you can test everything without a file.
2. **Quality enhancement** — real-time sliders for brightness, contrast, saturation and volume; presets (“Udemy Professional”, “Hotmart Vibrant”, “Clear Classroom”…), sharpening, noise reduction, stabilization and audio normalization/loudness. Exports converted to the target platform profile (below) via in-browser FFmpeg.
3. **Automatic subtitles** — paste your script/transcript and phrases are distributed over the video timeline; also accepts uploading an existing `.srt`/`.vtt` and live microphone transcription (Web Speech API, Chrome/Edge). Inline subtitle editor, on-video overlay, and `.SRT`/`.VTT` downloads.
4. **Cut analysis ✂️** — from your script it detects:
   - filler words (“um”, “like”, “basically”, “you know”… in PT: “então”, “né”, “tipo”…),
   - repeated passages,
   - overly long sentences, wrong speaking pace, weak opening hook and weak ending;
   - estimates how much shorter the video can get, and suggests a **new duration**.
5. **Better content distribution 🧩** — compares duration with each platform's ideal lesson length (Udemy 3–8 min/class, Hotmart 5–12 min, etc.), splits long videos into balanced lessons, generates titles from the detected topics, and draws the split on the timeline.
6. **Course page connection 🔗** — register platform, course URL/name, token/webhook; test the connection, sync/import the course structure and publish the package (video + subtitles + lessons) as a draft. Credentials stay only in your browser (localStorage).
7. **Export 📤** — automatic lesson checklist and downloads: enhanced video, `.SRT`, `.VTT`, cut report (`.txt`), course structure (`.json`) and step-by-step upload instructions for the chosen platform. Includes the **🛡️ Quality Validator**: estimates approval probability for Udemy, Hotmart, Kiwify, Teachable, YouTube (long) and Shorts/TikTok/Reels from your video/transcript/subtitles/title/settings — technical, content and compliance checks (resolution, format, duration, subtitles, structure, hook, filler words, repetitions, pace, external promotion and misleading promises), with blockers highlighted first and a downloadable report (`.txt`).
8. **Shorts & Dark Channel 📱** — the social-media suite:
   - **Viral cut generator** for TikTok, Instagram Reels and YouTube Shorts: picks the strongest-hook passages from your script/video, generates title, cover text, caption with hashtags and a “why it can go viral” note; 9:16 preview and **one-click real export of each cut as MP4 H.264/AAC 1080×1920**.
   - **Faceless YouTube channel assistant**: by niche (curiosities, finance, history, motivation, recipes, tech/AI, quiz, sports, science, education) and faceless format (narration + stock footage, slides, on-screen text, commented compilations of owned/licensed content), it generates channel names, a ready description, content pillars, a 14-day publishing calendar, Shorts scripts (hook/body/payoff/CTA), a long-form AdSense outline, and the **monetization roadmap** (YouTube Partner Program requirements: 1,000 subscribers + 4,000 public watch hours in 12 months **or** 10M valid Shorts views in 90 days, plus reused-content/copyright care). Full kit downloadable as `.txt`.

9. **Create from a YouTube link 📺** — paste any `youtube.com`/`youtu.be`/`/shorts/` link in the video column:
    - *No server (static page):* imports title/author (oEmbed), subtitles when the video exposes them directly, and shows the embedded YouTube player — then generate cuts/courses from the imported script (to export MP4 clips, upload the same video as a file — e.g. your own download from YouTube Studio).
    - *With the optional local server (`pip install yt-dlp` + `python server/server.py`, see `server/README.md`):* downloads the video (up to 1080p MP4) and its automatic subtitles into the editor — full pipeline (enhance, cut, export per-platform MP4, direct-send) on that video. Use only your own or licensed content.

## 🎞️ Output formats per platform (what each export button produces)

| Destination | File | Resolution | Frame/bitrate |
|---|---|---|---|
| Udemy | MP4 · H.264 · AAC 192k | 1920×1080 (min. 720p) | 30fps · ~5M video |
| Hotmart Sparkle | MP4 · H.264 · AAC 192k | 1920×1080 (min. 720p) | 30fps · ~5M video |
| Kiwify / Teachable | MP4 · H.264 · AAC 192k | 1920×1080 (min. 720p) | 30fps · ~5M video |
| TikTok | MP4 · H.264 · AAC 128k | 1080×1920 (9:16) | 30fps · ~2.5M video |
| Instagram Reels | MP4 · H.264 · AAC 128k | 1080×1920 (9:16) | 30fps · ~3M video |
| YouTube Shorts | MP4 · H.264 · AAC 128k | 1080×1920 (9:16) | 30fps · ~3M video |
| YouTube long-form (dark channel) | MP4 · H.264 · AAC 192k | 1920×1080 (16:9) | 30fps · ~8M video |

All with `yuv420p` pixel format, stereo 48kHz audio and `faststart` (streaming-optimized MP4). Conversion uses FFmpeg compiled to WebAssembly, downloaded once on the first export. Very large files may exceed browser memory; in that case the system falls back to a realtime recording download and tells you.

## 🚀 Direct publishing (send automatically, no manual upload)

In the **Shorts & Dark Channel → 🚀 Automatic publishing** section, connect a platform once:

- **YouTube (videos & Shorts):** official Google OAuth login with your own OAuth client ID (free, ~5 min: Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → Web application → add this page's origin under authorized JavaScript origins; also enable the **YouTube Data API v3** under APIs & Services → Library). Uploads use YouTube's resumable protocol with auto-generated title/description/tags and your chosen privacy (public/unlisted/private). Shorts get the `/shorts/...` URL.
- **TikTok:** OAuth via your TikTok for Developers app — paste the **Client Key + Client Secret** and click *Entrar com TikTok (OAuth)*: the official authorization window opens and the code is exchanged for a token automatically (register this page's origin as the app's Redirect URI). You can also paste an access token manually. Uploads use the Content Posting API (chunked file upload + processing polling). Note: apps **not audited** by TikTok can only post privately — the default privacy is `SELF_ONLY`; after app audit, public posting works. The secret is stored only in your browser (personal/local use; in production the exchange belongs on a backend).
- **Instagram Reels:** Graph API with a Business/Creator account. Either paste an `instagram_content_publish` token **or** connect with **Facebook OAuth** (Meta App ID + official Facebook login, which auto-detects your Page's linked Instagram account). Official Meta limitation: the video must be at a **public URL** (dedicated field in the panel) — you host the exported MP4 (public Drive/Dropbox/your server) and paste the link; container creation, processing wait and publishing are automatic.
- **Local library 🗂️:** every generated video/cut is automatically saved locally in the browser (IndexedDB) in the Export tab — preview, re-download or send it later via the connected OAuth account, with no re-export needed. You can also **import a local video file** into the library and send it straight from there. Saved TikTok/Instagram tokens are re-validated automatically when the page opens, and **🧪 Test all connections** validates every configured platform in one click (YouTube's OAuth token is session-only and expires — reconnecting is one click).

With a platform connected and “send automatically after converting” enabled, **every video and cut export** is converted to that platform's format and sent right away (local copy optional). Cuts also have a **🚀 Send directly** button per card, and the Export tab has **🎬 Export & send directly** for full lessons.

## 📁 Project structure

```
index.html          → single-page interface (tabs: Quality, Subtitles, Analysis, Connect Course, Shorts & Dark, Export)
assets/style.css    → visual theme
assets/app.js       → all logic (video, enhancement, subtitles, analysis, converter, direct publishing, dark channel)
README.md           → this file (English)
README.pt-BR.md     → versão em português
```

## ⚠️ Honest limitations of this local prototype

- Conversion to MP4/H.264/AAC runs in the browser via FFmpeg.wasm: the first export downloads the converter (~30 MB, internet required that once), and huge files can hit browser memory limits (fallback = realtime recording download + warning).
- Udemy/Hotmart don't allow automatic video publishing for every account; GraphoClip prepares the **complete package** and simulates sending it through the registered connection (token/webhook).
- Direct social publishing depends on **your own** platform credentials/apps (Google OAuth client, TikTok developer app, Meta Graph API token) and on each platform's policies above — no password ever passes through this system.
- Cut analysis is heuristic over your script. Fully automatic silence detection in the audio requires the production version below.

## 🗺️ Suggested production roadmap

- Server-side **FFmpeg** (exact MP4/H.264/AAC specs per platform, 1080p upscale, audio loudnorm, automatic silence cutting) for large files.
- Automatic transcription with **Whisper** (synced subtitles without needing your script).
- Official API integrations/webhooks to publish straight into instructor dashboards, plus OAuth token refresh on a backend (especially TikTok/Instagram token lifecycle).
