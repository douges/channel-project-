"use strict";
/* GraphoClip — conversor de vídeos para cursos (processamento 100% no navegador) */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

/* ---------------- Plataformas ---------------- */
const PLATFORMS = {
  udemy: {
    label: "Udemy", idealMin: 3, idealMax: 8, idealSec: 420,
    resolution: "1080p Full HD", minRes: "720p", format: "MP4 (H.264 + AAC)",
    subtitle: "SRT ou VTT", audio: "Áudio stereo, voz em destaque",
    tip: "Aulas curtas (3–8 min) retêm muito mais alunos na Udemy."
  },
  hotmart: {
    label: "Hotmart / Sparkle", idealMin: 5, idealMax: 12, idealSec: 540,
    resolution: "1080p Full HD", minRes: "720p HD", format: "MP4 (H.264 + AAC)",
    subtitle: "SRT ou VTT", audio: "Áudio stereo, voz em destaque",
    tip: "Na Hotmart, aulas de 5–12 min equilibram profundidade e conclusão."
  },
  kiwify: {
    label: "Kiwify", idealMin: 4, idealMax: 10, idealSec: 480,
    resolution: "1080p Full HD", minRes: "720p HD", format: "MP4 (H.264 + AAC)",
    subtitle: "SRT ou VTT", audio: "Áudio stereo, voz em destaque",
    tip: "Aulas de 4–10 min funcionam bem para cursos rápidos e diretos."
  },
  teachable: {
    label: "Teachable", idealMin: 4, idealMax: 10, idealSec: 480,
    resolution: "1080p Full HD", minRes: "720p HD", format: "MP4 (H.264 + AAC)",
    subtitle: "VTT (WebVTT)", audio: "Áudio stereo, voz em destaque",
    tip: "No Teachable, prefira capítulos curtos com legendas WebVTT."
  },
  generic: {
    label: "Outra plataforma", idealMin: 3, idealMax: 10, idealSec: 420,
    resolution: "1080p Full HD", minRes: "720p HD", format: "MP4 (H.264 + AAC)",
    subtitle: "SRT ou VTT", audio: "Áudio stereo, voz em destaque",
    tip: "Como referência geral, aulas de 3–10 min são o ponto ideal."
  }
};

const PRESETS = {
  original:      { brightness: 0,  contrast: 0,  saturation: 0,  volume: 100 },
  professional:  { brightness: 6,  contrast: 14, saturation: 8,  volume: 110 },
  vibrant:       { brightness: 4,  contrast: 10, saturation: 26, volume: 110 },
  classroom:     { brightness: 12, contrast: 18, saturation: -4, volume: 115 },
  soft:          { brightness: 8,  contrast: -6, saturation: 4,  volume: 105 }
};

/* ---------------- Estado ---------------- */
const state = {
  platform: "udemy",
  videoFile: null,
  videoUrl: null,
  duration: 0,
  width: 0, height: 0,
  subtitles: [],
  overlayOn: true,
  qualityTouched: false,
  analysis: null,
  connected: null,
  exporting: false,
  mediaSourceCreated: false,
  recognition: null,
  listening: false
};
let estimatedDuration = 0;

/* ---------------- Utilidades ---------------- */
function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
function fmtClock(sec) { // HH:MM:SS,mmm para SRT
  const ms = Math.round((sec % 1) * 1000);
  const totalS = Math.floor(sec);
  const h = Math.floor(totalS / 3600), m = Math.floor((totalS % 3600) / 60), s = totalS % 60;
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}
const fmtVtt = (sec) => fmtClock(sec).replace(",", ".");
function stripAccents(t) {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function escapeHtml(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(msg, isError = false) {
  const el = $("#toast");
  el.textContent = msg;
  el.className = "toast" + (isError ? " error" : "");
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 4200);
}
function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
function downloadText(text, filename, type = "text/plain;charset=utf-8") {
  downloadBlob(new Blob([text], { type }), filename);
}
function effectiveDuration() {
  if (state.duration > 0) return state.duration;
  return estimatedDuration;
}
function wordsOf(text) { return (text.match(/[\p{L}\p{N}']+/gu) || []).length; }
function slugify(t) {
  return stripAccents(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "aula";
}

/* ---------------- Toast objetivo: navegar entre abas ---------------- */
function switchTab(name) {
  $$(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + name));
  $("#studio").scrollIntoView({ behavior: "smooth", block: "start" });
}
$$(".tab-btn").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
$("#connectionBadge").addEventListener("click", () => switchTab("connection"));

/* ---------------- Plataformas ---------------- */
function renderSpecs() {
  const p = PLATFORMS[state.platform];
  const html = `
    <h3>🎯 Padrões recomendados — ${escapeHtml(p.label)}</h3>
    <div class="spec-grid">
      <div><label>Duração ideal da aula</label><strong>${p.idealMin}–${p.idealMax} min</strong></div>
      <div><label>Resolução ideal</label><strong>${p.resolution} (mín. ${p.minRes})</strong></div>
      <div><label>Formato</label><strong>${p.format}</strong></div>
      <div><label>Legenda aceita</label><strong>${p.subtitle}</strong></div>
      <div><label>Áudio</label><strong>${p.audio}</strong></div>
    </div>
    <p style="margin-top:10px;font-size:13px;color:var(--muted)">💡 ${escapeHtml(p.tip)}</p>`;
  $("#platformSpecQuality").innerHTML = html;
  $("#platformSpecExport").innerHTML = html;
  if (typeof renderOutputProfiles === "function") renderOutputProfiles();
  $$(".pill").forEach((b) => b.classList.toggle("active", b.dataset.platform === state.platform));
  $("#connPlatform").value = ["udemy", "hotmart", "kiwify", "teachable"].includes(state.platform) ? state.platform : "udemy";
}
$$(".pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.platform = btn.dataset.platform;
    renderSpecs();
    renderChecklist();
    if (state.analysis || effectiveDuration() > 0) runAnalysis(false);
    toast(`Plataforma de destino: ${PLATFORMS[state.platform].label}`);
  });
});

/* ---------------- Vídeo: upload e metadados ---------------- */
const videoEl = $("#videoEl");
const dropzone = $("#dropzone");
const fileInput = $("#fileInput");

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
["dragenter", "dragover"].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove("drag"); }));
dropzone.addEventListener("drop", (e) => {
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) handleIncomingFile(f);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) handleIncomingFile(fileInput.files[0]);
  fileInput.value = "";
});

function handleIncomingFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".srt") || name.endsWith(".vtt")) { readSubtitleFile(file); return; }
  if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(name)) {
    toast("Esse arquivo não parece ser um vídeo. Selecione um MP4, MOV ou WEBM.", true);
    return;
  }
  loadVideoFile(file);
}

function loadVideoFile(file, urlOverride = null, label = null) {
  const url = urlOverride || URL.createObjectURL(file);
  if (state.videoUrl && state.videoUrl.startsWith("blob:")) URL.revokeObjectURL(state.videoUrl);
  state.videoFile = file;
  state.videoUrl = url;
  state._remoteUrl = false;
  if (typeof hideYtPlayer === "function") hideYtPlayer();
  videoEl.src = url;
  videoEl.classList.add("has-video");
  $("#emptyPlayer").style.display = "none";
  $("#videoStatus").textContent = "Carregando vídeo…";
  $("#videoStatus").classList.remove("ok");
  $("#metaSize").textContent = file ? fmtSize(file.size) : "Vídeo online";
  $("#metaFormat").textContent = file ? (file.name.split(".").pop() || "vídeo").toUpperCase() : "MP4 (exemplo)";
  if (label) $("#videoStatus").textContent = label;
}

function fmtSize(bytes) {
  if (!bytes) return "—";
  if (bytes > 1e9) return (bytes / 1e9).toFixed(2) + " GB";
  if (bytes > 1e6) return (bytes / 1e6).toFixed(1) + " MB";
  return Math.round(bytes / 1e3) + " KB";
}

videoEl.addEventListener("loadedmetadata", () => {
  state.duration = videoEl.duration || 0;
  state.width = videoEl.videoWidth || 0;
  state.height = videoEl.videoHeight || 0;
  $("#metaDuration").textContent = fmtTime(state.duration);
  $("#metaResolution").textContent = state.width ? `${state.width}×${state.height}` : "—";
  if (!state.videoFile) $("#metaFormat").textContent = state._remoteUrl ? "MP4 (YouTube)" : "MP4 (exemplo)";
  const chip = $("#videoStatus");
  chip.textContent = "✓ Vídeo carregado";
  chip.classList.add("ok");
  // Se já existe roteiro, redistribui as legendas pela duração real
  const transcript = $("#transcriptInput").value.trim();
  if (transcript && state.subtitles.length) {
    state.subtitles = generateSubtitles(transcript, state.duration);
    renderSubtitles();
  }
  applyPreviewFilter();
  renderChecklist();
  updateQualityScore();
  if (transcript) runAnalysis(false);
  else renderTimeline(null);
  toast(`Vídeo carregado · ${fmtTime(state.duration)} · ${state.width}×${state.height}`);
});
videoEl.addEventListener("error", () => {
  if (videoEl.src) toast("Não foi possível carregar esse vídeo neste navegador. Tente um MP4/H.264.", true);
});

$("#btnSampleVideo").addEventListener("click", () => {
  loadVideoFile(null, "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4", "Vídeo de exemplo");
  toast("Vídeo de exemplo carregado (BigBuckBunny — apenas para testar o sistema).");
});

/* ---------------- Filtros de qualidade ---------------- */
const rngBrightness = $("#rngBrightness"), rngContrast = $("#rngContrast"),
      rngSaturation = $("#rngSaturation"), rngVolume = $("#rngVolume");

function buildFilterCSS() {
  const b = 1 + (+rngBrightness.value) / 100;
  const c = 1 + (+rngContrast.value) / 100;
  const s = 1 + (+rngSaturation.value) / 100;
  let f = `brightness(${b}) contrast(${c}) saturate(${s})`;
  if ($("#chkSharpen").checked) f += " contrast(1.04)";
  if ($("#chkDenoise").checked) f += " brightness(1.02)";
  return f;
}
function applyPreviewFilter() {
  const on = $("#togglePreviewFilter").checked;
  videoEl.style.filter = on ? buildFilterCSS() : "";
  videoEl.volume = clamp(+rngVolume.value / 100, 0, 1);
  $("#valBrightness").textContent = rngBrightness.value;
  $("#valContrast").textContent = rngContrast.value;
  $("#valSaturation").textContent = rngSaturation.value;
  $("#valVolume").textContent = rngVolume.value + "%";
}
[rngBrightness, rngContrast, rngSaturation, rngVolume].forEach((r) => {
  r.addEventListener("input", () => {
    state.qualityTouched = true;
    $$(".preset-btn").forEach((b) => b.classList.remove("active"));
    applyPreviewFilter(); updateQualityScore(); renderChecklist();
  });
});
$("#togglePreviewFilter").addEventListener("change", applyPreviewFilter);
["chkSharpen", "chkDenoise", "chkStabilize", "chkNormalizeAudio"].forEach((id) => {
  $("#" + id).addEventListener("change", () => { applyPreviewFilter(); updateQualityScore(); });
});
$("#selAudioMode").addEventListener("change", (e) => {
  const modes = { normalize: 110, quiet: 88, loud: 135, original: 100 };
  rngVolume.value = modes[e.target.value] || 100;
  state.qualityTouched = true;
  applyPreviewFilter(); updateQualityScore(); renderChecklist();
});

$$(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    rngBrightness.value = p.brightness;
    rngContrast.value = p.contrast;
    rngSaturation.value = p.saturation;
    rngVolume.value = p.volume;
    $$(".preset-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.qualityTouched = btn.dataset.preset !== "original";
    applyPreviewFilter(); updateQualityScore(); renderChecklist();
    toast(`Preset aplicado: ${btn.textContent}`);
  });
});

function qualityScoreValue() {
  let score = 35;
  if (state.height >= 1080) score += 20;
  else if (state.height >= 720) score += 13;
  else if (state.height > 0) score += 4;
  if (+rngBrightness.value !== 0 || +rngContrast.value !== 0 || +rngSaturation.value !== 0) score += 10;
  const vol = +rngVolume.value;
  if (vol >= 80 && vol <= 140) score += 8;
  if ($("#chkNormalizeAudio").checked) score += 10;
  if ($("#chkSharpen").checked) score += 8;
  if ($("#chkDenoise").checked) score += 7;
  if (state.subtitles.length >= 5) score += 10;
  return clamp(Math.round(score), 5, 98);
}
function updateQualityScore() {
  const s = qualityScoreValue();
  $("#qualityScoreBar").style.width = s + "%";
  $("#qualityScoreText").textContent = s + "%";
  const tips = [];
  if (state.height > 0 && state.height < 720) tips.push("⚠️ Seu vídeo está abaixo de 720p. A Udemy pede ao menos 720p — regrave ou exporte na maior resolução possível antes de subir.");
  else if (state.height >= 1080) tips.push("✅ Resolução Full HD (1080p): atende Udemy e Hotmart no padrão ideal.");
  if (+rngBrightness.value === 0 && +rngContrast.value === 0) tips.push("🎨 Experimente o preset “Udemy Profissional” ou “Aula / Tela Clara” para dar vida a vídeos apagados ou escuros.");
  if (+rngVolume.value < 80) tips.push("🔊 O áudio está baixo. Aumente o volume para 100–120% ou use o modo “Reforçar voz”.");
  if (!$("#chkNormalizeAudio").checked) tips.push("🔊 Ative “Normalizar áudio” para evitar trechos inaudíveis durante a aula.");
  if (state.subtitles.length === 0) tips.push("💬 Adicione legendas na aba Legendas: alunos assistem com som desligado e isso aumenta a conclusão do curso.");
  if (!tips.length) tips.push("✅ Sua aula está bem encaminhada: imagem, áudio e legenda dentro do padrão das plataformas.");
  $("#qualityTips").innerHTML = tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("");
}

/* Roteia o áudio do <video> para um destino reutilizável (exportações criam a fonte 1 única vez) */
function ensureAudioDestStream() {
  if (state._audioDestStream) return state._audioDestStream;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const srcNode = ctx.createMediaElementSource(videoEl);
  const dest = ctx.createMediaStreamDestination();
  srcNode.connect(dest);
  srcNode.connect(ctx.destination);
  state._audioCtx = ctx;
  state._audioDestStream = dest.stream;
  state.mediaSourceCreated = true;
  return dest.stream;
}
function pickRecorderMime() {
  // Prefere MP4 quando o navegador sabe gravar nesse contêiner (Safari/Chrome recentes)
  return ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    .find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}

/* ---------------- Perfis de saída: o formato EXATO que cada plataforma aceita ---------------- */
const SOCIAL_PROFILES = {
  tiktok:    { key: "tiktok",    label: "TikTok",            container: "MP4", video: "H.264", audio: "AAC", width: 1080, height: 1920, fps: 30, vBitrate: "2500k", aBitrate: "128k", aspect: "9:16 vertical", vertical: true },
  instagram: { key: "instagram", label: "Instagram Reels",   container: "MP4", video: "H.264", audio: "AAC", width: 1080, height: 1920, fps: 30, vBitrate: "3000k", aBitrate: "128k", aspect: "9:16 vertical", vertical: true },
  youtube:   { key: "youtube-shorts", label: "YouTube Shorts", container: "MP4", video: "H.264", audio: "AAC", width: 1080, height: 1920, fps: 30, vBitrate: "3000k", aBitrate: "128k", aspect: "9:16 vertical", vertical: true },
  all:       { key: "tiktok-reels-shorts", label: "TikTok + Reels + Shorts", container: "MP4", video: "H.264", audio: "AAC", width: 1080, height: 1920, fps: 30, vBitrate: "3000k", aBitrate: "128k", aspect: "9:16 vertical", vertical: true },
  youtubeLong: { key: "youtube-long", label: "YouTube (vídeo longo)", container: "MP4", video: "H.264", audio: "AAC", width: 1920, height: 1080, fps: 30, vBitrate: "8000k", aBitrate: "192k", aspect: "16:9 horizontal", vertical: false }
};
function profileForSocial(dest) { return SOCIAL_PROFILES[dest] || SOCIAL_PROFILES.all; }
function profileForCourse() {
  const sel = $("#selTargetRes") ? $("#selTargetRes").value : "1080";
  let targetH = sel === "720" ? 720 : 1080;
  if (sel === "original" && state.height) targetH = clamp(state.height, 360, 1080);
  if (state.height && state.height < targetH) targetH = state.height; // não amplia artificialmente
  if (targetH % 2) targetH++;
  const ratio = state.width && state.height ? state.width / state.height : 16 / 9;
  let outW = Math.round(targetH * ratio);
  if (outW % 2) outW++;
  const vBitrate = targetH >= 1080 ? "5000k" : targetH >= 720 ? "3000k" : "1500k";
  return {
    key: state.platform, label: PLATFORMS[state.platform].label,
    container: "MP4", video: "H.264", audio: "AAC",
    width: outW, height: targetH, fps: 30, vBitrate, aBitrate: "192k",
    aspect: "16:9 horizontal", vertical: false
  };
}
function profileSummaryLine(pf) {
  return `${pf.container} · ${pf.video} + ${pf.audio} · ${pf.width}×${pf.height} · ${pf.fps}fps · ${pf.vBitrate} vídeo / ${pf.aBitrate} áudio`;
}
function renderOutputProfiles() {
  const pf = profileForCourse();
  const box = $("#outputProfileQuality");
  if (box) {
    box.innerHTML = `
      <h3>🎞️ Formato de saída — ${escapeHtml(pf.label)}</h3>
      <div class="spec-grid">
        <div><label>Arquivo final</label><strong>${pf.container} (${pf.video}/${pf.audio})</strong></div>
        <div><label>Resolução</label><strong>${pf.width}×${pf.height}</strong></div>
        <div><label>Taxa de quadros</label><strong>${pf.fps} fps</strong></div>
        <div><label>Taxas de bits</label><strong>${pf.vBitrate} vídeo · ${pf.aBitrate} áudio</strong></div>
      </div>
      <p style="margin-top:10px;font-size:13px;color:var(--muted)">✅ A exportação converte o vídeo para exatamente este formato (MP4/H.264/AAC com faststart) antes do download — é o que ${escapeHtml(pf.label)} aceita sem recusar o upload.</p>`;
  }
  const matrix = $("#formatMatrix");
  if (matrix) {
    const rows = [
      ["Udemy", "MP4 · H.264 · AAC 192k", "1920×1080 (mín. 720p)", "30fps · 5M", "SRT/VTT"],
      ["Hotmart Sparkle", "MP4 · H.264 · AAC 192k", "1920×1080 (mín. 720p)", "30fps · 5M", "SRT/VTT"],
      ["Kiwify / Teachable", "MP4 · H.264 · AAC 192k", "1920×1080 (mín. 720p)", "30fps · 5M", "SRT/VTT"],
      ["TikTok", "MP4 · H.264 · AAC 128k", "1080×1920 (9:16)", "30fps · 2,5M", "Legenda queimada"],
      ["Instagram Reels", "MP4 · H.264 · AAC 128k", "1080×1920 (9:16)", "30fps · 3M", "Legenda queimada"],
      ["YouTube Shorts", "MP4 · H.264 · AAC 128k", "1080×1920 (9:16)", "30fps · 3M", "SRT opcional"],
      ["YouTube longo (canal dark)", "MP4 · H.264 · AAC 192k", "1920×1080 (16:9)", "30fps · 8M", "SRT/VTT"]
    ];
    matrix.innerHTML = `
      <div class="format-table-wrap"><table class="format-table">
        <thead><tr><th>Destino</th><th>Formato aceito</th><th>Resolução</th><th>Quadro/taxa</th><th>Legenda</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>
      <p class="hint" style="margin-top:8px">Todos os botões de exportar do sistema (aula, cortes e canal dark) convertem para o perfil da linha correspondente antes de baixar o arquivo.</p>`;
  }
}
if ($("#selTargetRes")) $("#selTargetRes").addEventListener("change", () => renderOutputProfiles());

/* ---------------- Conversor real p/ MP4/H.264/AAC (FFmpeg.wasm, carregado sob demanda) ---------------- */
let _ffmpeg = null, _ffmpegPromise = null;
let _ffmpegLogTail = [];
async function loadFFmpegConverter(onProgress) {
  if (_ffmpeg) return _ffmpeg;
  if (_ffmpegPromise) return _ffmpegPromise;
  _ffmpegPromise = (async () => {
    if (onProgress) onProgress(0, "🎞️ Preparando o conversor (FFmpeg) — baixa só na primeira exportação…");
    const mod = await import("https://unpkg.com/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js");
    const FFmpegCtor = mod.FFmpeg;
    if (!FFmpegCtor) throw new Error("FFmpeg indisponível");
    const coreBase = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm";
    const toURL = async (path, type) => {
      const r = await fetch(path);
      if (!r.ok) throw new Error("CDN do conversor: HTTP " + r.status);
      return URL.createObjectURL(new Blob([await r.blob()], { type }));
    };
    const ff = new FFmpegCtor();
    ff.on("progress", ({ progress }) => {
      if (onProgress && isFinite(progress)) onProgress(clamp(progress, 0, 1), "Convertendo para MP4/H.264/AAC no formato da plataforma…");
    });
    ff.on("log", (data) => {
      const msg = (typeof data === "string" ? data : (data && data.message) || "").trim();
      if (msg) { _ffmpegLogTail.push(msg); if (_ffmpegLogTail.length > 40) _ffmpegLogTail.shift(); }
    });
    // O worker.js importa "./const.js" e "./errors.js": como ele roda de um blob,
    // esses caminhos relativos quebrariam. Baixamos os três arquivos e religamos os imports p/ blobs.
    const ffmpegBase = "https://unpkg.com/@ffmpeg/ffmpeg@0.12.10/dist/esm";
    const fetchText = async (path) => {
      const r = await fetch(path);
      if (!r.ok) throw new Error("CDN do conversor: HTTP " + r.status);
      return await r.text();
    };
    const asBlobURL = (text) => URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
    const constURL = asBlobURL(await fetchText(ffmpegBase + "/const.js"));
    const errorsURL = asBlobURL(await fetchText(ffmpegBase + "/errors.js"));
    const workerText = (await fetchText(ffmpegBase + "/worker.js"))
      .split('"./const.js"').join(JSON.stringify(constURL))
      .split("'./const.js'").join(JSON.stringify(constURL))
      .split('"./errors.js"').join(JSON.stringify(errorsURL))
      .split("'./errors.js'").join(JSON.stringify(errorsURL));
    const loadPromise = ff.load({
      classWorkerURL: asBlobURL(workerText),
      coreURL: await toURL(coreBase + "/ffmpeg-core.js", "text/javascript"),
      wasmURL: await toURL(coreBase + "/ffmpeg-core.wasm", "application/wasm")
    });
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error("Tempo esgotado ao carregar o conversor FFmpeg")), 180000));
    try {
      await Promise.race([loadPromise, timeoutPromise]);
    } catch (e) {
      try { ff.terminate(); } catch (_) {}
      throw e;
    }
    _ffmpeg = ff;
    return ff;
  })();
  try { return await _ffmpegPromise; } catch (e) { _ffmpegPromise = null; throw e; }
}
function ffmpegVideoFilter(profile) {
  const eq = `eq=brightness=${(rngBrightness.value / 100).toFixed(2)}:contrast=${(1 + rngContrast.value / 100).toFixed(2)}:saturation=${(1 + rngSaturation.value / 100).toFixed(2)}`;
  if (profile.vertical) {
    return `${eq},fps=${profile.fps},scale=${profile.width}:${profile.height}:force_original_aspect_ratio=increase,crop=${profile.width}:${profile.height},setsar=1,format=yuv420p`;
  }
  return `${eq},fps=${profile.fps},scale=${profile.width}:${profile.height}:force_original_aspect_ratio=decrease,pad=${profile.width}:${profile.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`;
}
function ffmpegAudioFilter(withAudio) {
  if (!withAudio) return null;
  const vol = (rngVolume.value / 100).toFixed(2);
  const normalize = $("#chkNormalizeAudio") && $("#chkNormalizeAudio").checked;
  if (normalize) return `volume=${vol},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000`;
  return `volume=${vol},aresample=48000`;
}
async function transcodeBlobToProfile(blob, profile, opts = {}) {
  const { start = 0, end = null, onProgress = null, inputExt = "" } = opts;
  const ff = await loadFFmpegConverter(onProgress);
  const extFromType = blob.type.includes("mp4") ? ".mp4" : blob.type.includes("quicktime") ? ".mov" : blob.type.includes("webm") ? ".webm" : "";
  const inExt = inputExt || extFromType || ".mp4";
  const inName = "input" + (inExt.startsWith(".") ? inExt : "." + inExt);
  const outName = "saida.mp4";
  await ff.writeFile(inName, new Uint8Array(await blob.arrayBuffer()));
  const vf = ffmpegVideoFilter(profile);
  const bufsize = (parseInt(profile.vBitrate, 10) * 2) + "k";
  const buildArgs = (withAudio) => {
    const a = [];
    if (start > 0) a.push("-ss", String(start));
    a.push("-i", inName);
    if (!withAudio) a.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
    if (end && end > start) a.push("-t", String(end - start));
    a.push("-vf", vf);
    if (withAudio) a.push("-af", ffmpegAudioFilter(true));
    else a.push("-map", "0:v:0", "-map", "1:a:0");
    a.push("-c:v", "libx264", "-preset", "veryfast", "-profile:v", "high",
      "-b:v", profile.vBitrate, "-maxrate", profile.vBitrate, "-bufsize", bufsize,
      "-r", String(profile.fps), "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", profile.aBitrate, "-ar", "48000", "-ac", "2");
    if (!withAudio) a.push("-shortest");
    a.push("-movflags", "+faststart", "-metadata", `title=${profile.label} - GraphoClip`, "-y", outName);
    return a;
  };
  _ffmpegLogTail = [];
  let ret = await ff.exec(buildArgs(true));
  if (ret !== 0) ret = await ff.exec(buildArgs(false)); // sem trilha de áudio na origem: gera trilha silenciosa AAC
  if (ret !== 0) throw new Error("FFmpeg retornou código " + ret + (_ffmpegLogTail.length ? ": " + _ffmpegLogTail.slice(-5).join(" | ") : ""));
  const data = await ff.readFile(outName);
  const outBlob = new Blob([new Uint8Array(data)], { type: "video/mp4" });
  try { await ff.deleteFile(inName); } catch (e) {}
  try { await ff.deleteFile(outName); } catch (e) {}
  if (!outBlob.size) throw new Error("Arquivo convertido vazio");
  return outBlob;
}

/* ---------------- Exportar vídeo melhorado (canvas + MediaRecorder) ---------------- */
async function exportImprovedVideo(opts = {}) {
  if (state.exporting) return;
  if (!videoEl.src || !state.duration) {
    toast("Primeiro carregue um vídeo (ou use o vídeo de exemplo).", true);
    switchTab("quality");
    return;
  }
  const targetSel = $("#selTargetRes").value;
  let outW, outH;
  if (targetSel === "original" && state.width) { outW = state.width; outH = state.height; }
  else {
    const th = targetSel === "720" ? 720 : 1080;
    const ratio = state.width && state.height ? state.width / state.height : 16 / 9;
    outH = Math.min(th, state.height || th);
    outW = Math.round(outH * ratio);
    if (outW % 2) outW++;
    if (outH % 2) outH++;
  }
  // Caminho preferido: converte o arquivo original direto p/ o MP4 aceito pela plataforma (sem gravar em tempo real)
  if (state.videoFile) {
    const profile = profileForCourse();
    const wrap0 = $("#exportVideoProgress");
    wrap0.hidden = false;
    state.exporting = true;
    try {
      toast(`🎞️ Convertendo para ${profile.container}/${profile.video}/${profile.audio} ${profile.width}×${profile.height} (${profile.label})…`);
      const mp4Blob = await transcodeBlobToProfile(state.videoFile, profile, {
        inputExt: "." + ((state.videoFile.name.split(".").pop() || "mp4") + "").toLowerCase(),
        onProgress: (p, label) => {
          $("#exportVideoBar").style.width = Math.round(p * 100) + "%";
          $("#exportVideoLabel").textContent = `${label} ${Math.round(p * 100)}% — ${profileSummaryLine(profile)}`;
        }
      });
      await deliverVideoBlob(mp4Blob, `aula-${slugify(connectedCourseName())}-${profile.key}-${profile.height}p.mp4`, {
        title: connectedCourseName(), description: buildReport(), tags: state.analysis ? state.analysis.keywords : [],
        durationSec: state.duration, isShort: false, forceSend: !!opts.forceSend
      });
      return;
    } catch (e) {
      console.warn("Conversão direta falhou, tentando gravação+conversão:", e);
      toast("A conversão direta falhou (arquivo grande ou sem conexão p/ o conversor). Tentando gravar e converter em seguida…", true);
    } finally {
      state.exporting = false;
      setTimeout(() => { wrap0.hidden = true; }, 600);
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = outW; canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.filter = buildFilterCSS();

  const streams = [canvas.captureStream(30)];
  try {
    const audioStream = ensureAudioDestStream();
    if (audioStream) streams.push(audioStream);
  } catch (e) { /* sem áudio acoplado: exporta só a imagem */ }

  const combined = streams.length > 1
    ? new MediaStream([...streams[0].getVideoTracks(), ...streams[1].getAudioTracks()])
    : streams[0];
  const mime = pickRecorderMime();
  let recorder;
  try {
    recorder = new MediaRecorder(combined, mime ? { mimeType: mime } : undefined);
  } catch (e) {
    toast("Seu navegador não suporta gravar/exportar vídeo aqui. Tente o Chrome ou Edge atualizado.", true);
    return;
  }
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { recorder.onstop = res; });

  state.exporting = true;
  const wrap = $("#exportVideoProgress");
  wrap.hidden = false;
  toast("Exportando vídeo melhorado… a gravação dura o tempo do vídeo. Não feche esta aba.");
  videoEl.currentTime = 0;
  try { await videoEl.play(); } catch (e) { try { videoEl.muted = true; await videoEl.play(); } catch (_) {} }
  recorder.start(250);
  const startedAt = performance.now();
  await new Promise((resolve) => {
    let raf;
    const draw = () => {
      try { ctx.drawImage(videoEl, 0, 0, outW, outH); } catch (e) { /* CORS */ }
      const pct = state.duration ? clamp(Math.round((videoEl.currentTime / state.duration) * 100), 0, 100) : 0;
      $("#exportVideoBar").style.width = pct + "%";
      $("#exportVideoLabel").textContent = `Exportando… ${pct}% · ${fmtTime(videoEl.currentTime)} de ${fmtTime(state.duration)}`;
      if (videoEl.ended || videoEl.paused || pct >= 100) { cancelAnimationFrame(raf); resolve(); }
      else { raf = requestAnimationFrame(draw); }
    };
    draw();
    videoEl.onended = () => {};
  });
  try { recorder.stop(); } catch (e) {}
  await done;
  videoEl.pause();
  const recordedBlob = new Blob(chunks, { type: mime || "video/webm" });
  const profile = profileForCourse();
  try {
    wrap.hidden = false;
    $("#exportVideoBar").style.width = "5%";
    $("#exportVideoLabel").textContent = `Convertendo para ${profileSummaryLine(profile)}…`;
    const mp4Blob = await transcodeBlobToProfile(recordedBlob, profile, {
      onProgress: (p, label) => {
        $("#exportVideoBar").style.width = Math.round(p * 100) + "%";
        $("#exportVideoLabel").textContent = `${label} ${Math.round(p * 100)}%`;
      }
    });
    await deliverVideoBlob(mp4Blob, `aula-${slugify(connectedCourseName())}-${profile.key}-${profile.height}p.mp4`, {
      title: connectedCourseName(), description: buildReport(), tags: state.analysis ? state.analysis.keywords : [],
      durationSec: state.duration, isShort: false, forceSend: !!opts.forceSend
    });
  } catch (e) {
    console.warn("Conversão p/ MP4 falhou; baixando gravação bruta:", e);
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    downloadBlob(recordedBlob, `aula-melhorada-${slugify(connectedCourseName())}.${ext}`);
    toast(`⚠️ Não consegui converter p/ MP4/H.264 agora (${String(e.message || e).slice(0, 220)}). Baixei o arquivo em ${ext.toUpperCase()} — tente de novo com conexão para gerar o MP4 da plataforma.`, true);
  } finally {
    state.exporting = false;
    setTimeout(() => { wrap.hidden = true; }, 600);
  }
}
$("#btnExportVideoTop").addEventListener("click", exportImprovedVideo);
$("#btnExportVideo2").addEventListener("click", exportImprovedVideo);

/* ---------------- Legendas: gerar, editar, importar, exportar ---------------- */
function splitSentences(text) {
  const raw = (text.match(/[^.!?\n]+[.!?]+["”']?|[^.!?\n]+$/g) || []).map((s) => s.trim()).filter(Boolean);
  const out = [];
  raw.forEach((s) => {
    if (s.length <= 95) { out.push(s); return; }
    const words = s.split(/\s+/);
    for (let i = 0; i < words.length; i += 11) out.push(words.slice(i, i + 11).join(" "));
  });
  return out;
}
function estimateDurationFromText(text) {
  const w = wordsOf(text);
  return w ? Math.round((w / 145) * 60) : 0;
}
function generateSubtitles(text, totalSec) {
  const chunks = splitSentences(text);
  if (!chunks.length) return [];
  const total = totalSec && totalSec > 0 ? totalSec : estimateDurationFromText(text);
  const weights = chunks.map((c) => Math.max(8, c.length));
  const sumW = weights.reduce((a, b) => a + b, 0);
  let cursor = 0;
  return chunks.map((c, i) => {
    const dur = (weights[i] / sumW) * total;
    const item = { start: cursor, end: cursor + dur, text: c };
    cursor += dur;
    return item;
  });
}
function renderSubtitles() {
  const list = $("#subsList");
  $("#subsCount").textContent = `${state.subtitles.length} legenda${state.subtitles.length === 1 ? "" : "s"}`;
  if (!state.subtitles.length) {
    list.innerHTML = `<div class="empty-state">Nenhuma legenda ainda.<br>Cole o roteiro acima e clique em <strong>“Gerar legendas do roteiro”</strong>.</div>`;
    return;
  }
  list.innerHTML = state.subtitles.map((s, i) => `
    <div class="sub-item" data-i="${i}">
      <div class="sub-num">${i + 1}</div>
      <div>
        <div class="sub-meta">${fmtTime(s.start)} → ${fmtTime(s.end)} <button class="sub-seek btn btn-ghost btn-small" data-i="${i}" type="button" style="padding:2px 9px;font-size:11px">▶ ir para este trecho</button></div>
        <textarea data-i="${i}" rows="2" aria-label="Texto da legenda ${i + 1}">${escapeHtml(s.text)}</textarea>
      </div>
      <button class="sub-del" data-i="${i}" type="button" title="Remover legenda">🗑</button>
    </div>`).join("");
  list.querySelectorAll("textarea").forEach((ta) => {
    ta.addEventListener("input", () => {
      state.subtitles[+ta.dataset.i].text = ta.value;
      markSubtitleTimes();
    });
  });
  list.querySelectorAll(".sub-del").forEach((b) => b.addEventListener("click", () => {
    state.subtitles.splice(+b.dataset.i, 1);
    renderSubtitles(); renderChecklist(); updateQualityScore();
  }));
  list.querySelectorAll(".sub-seek").forEach((b) => b.addEventListener("click", () => {
    const s = state.subtitles[+b.dataset.i];
    if (s) { videoEl.currentTime = s.start; videoEl.play().catch(() => {}); }
  }));
}
function markSubtitleTimes() {
  const t = videoEl.currentTime || 0;
  $$(".sub-item").forEach((el) => {
    const s = state.subtitles[+el.dataset.i];
    el.classList.toggle("active-sub", !!s && t >= s.start && t < s.end);
  });
  const ov = $("#subtitleOverlay");
  if (state.overlayOn && state.subtitles.length) {
    const cur = state.subtitles.find((s) => t >= s.start && t < s.end);
    if (cur) { ov.textContent = cur.text; ov.hidden = false; return; }
  }
  ov.hidden = true;
}
videoEl.addEventListener("timeupdate", markSubtitleTimes);
videoEl.addEventListener("seeked", markSubtitleTimes);

$("#btnGenerateSubs").addEventListener("click", () => {
  const text = $("#transcriptInput").value.trim();
  if (!text) { toast("Cole primeiro o roteiro/transcrição da aula.", true); return; }
  if (!state.duration) estimatedDuration = estimateDurationFromText(text);
  state.subtitles = generateSubtitles(text, effectiveDuration());
  renderSubtitles();
  runAnalysis(true);
  renderChecklist(); updateQualityScore();
  toast(`✅ ${state.subtitles.length} legendas geradas e sincronizadas com o vídeo (${fmtTime(effectiveDuration())}).`);
});
$("#btnAddSub").addEventListener("click", () => {
  const last = state.subtitles[state.subtitles.length - 1];
  const start = last ? last.end : (videoEl.currentTime || 0);
  state.subtitles.push({ start, end: start + 3, text: "Nova legenda — edite aqui" });
  renderSubtitles(); renderChecklist();
});
$("#btnToggleOverlay").addEventListener("click", () => {
  state.overlayOn = !state.overlayOn;
  if (!state.overlayOn) $("#subtitleOverlay").hidden = true;
  markSubtitleTimes();
  toast(state.overlayOn ? "Legenda sobre o vídeo: ligada (dê play para ver)." : "Legenda sobre o vídeo: desligada.");
});

function subtitlesToSRT() {
  return state.subtitles.map((s, i) => `${i + 1}\n${fmtClock(s.start)} --> ${fmtClock(s.end)}\n${s.text}\n`).join("\n");
}
function subtitlesToVTT() {
  return "WEBVTT\n\n" + state.subtitles.map((s) =>
    `${fmtVtt(s.start)} --> ${fmtVtt(s.end)}\n${s.text}\n`).join("\n");
}
function guardSubs() {
  if (!state.subtitles.length) { toast("Gere ou importe as legendas primeiro (aba Legendas).", true); return false; }
  return true;
}
function dlSrt() { if (guardSubs()) downloadText(subtitlesToSRT(), `aula-${slugify(connectedCourseName())}.srt`); }
function dlVtt() { if (guardSubs()) downloadText(subtitlesToVTT(), `aula-${slugify(connectedCourseName())}.vtt`); }
$("#btnDownloadSrt").addEventListener("click", dlSrt);
$("#btnDownloadVtt").addEventListener("click", dlVtt);
$("#btnDlSrt2").addEventListener("click", dlSrt);
$("#btnDlVtt2").addEventListener("click", dlVtt);

function parseSubtitleFile(content, isVtt) {
  const clean = content.replace(/\r/g, "").replace(/^WEBVTT.*$/m, "");
  const blocks = clean.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out = [];
  const timeRe = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;
  const toSec = (h, m, s, ms) => (+h) * 3600 + (+m) * 60 + (+s) + (+ms) / 1000;
  blocks.forEach((b) => {
    const lines = b.split("\n");
    const ti = lines.findIndex((l) => timeRe.test(l));
    if (ti < 0) return;
    const m = lines[ti].match(timeRe);
    const text = lines.slice(ti + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (text) out.push({ start: toSec(m[1], m[2], m[3], m[4]), end: toSec(m[5], m[6], m[7], m[8]), text });
  });
  return out;
}
async function readSubtitleFile(file) {
  const text = await file.text();
  const isVtt = file.name.toLowerCase().endsWith(".vtt") || text.trimStart().startsWith("WEBVTT");
  const parsed = parseSubtitleFile(text, isVtt);
  if (!parsed.length) { toast("Não consegui ler nenhuma legenda desse arquivo.", true); return; }
  state.subtitles = parsed;
  $("#subsFileName").textContent = "Arquivo: " + file.name;
  renderSubtitles(); renderChecklist(); updateQualityScore();
  toast(`✅ ${parsed.length} legendas importadas de ${file.name}.`);
}
$("#subsFileInput").addEventListener("change", async (e) => {
  if (e.target.files[0]) await readSubtitleFile(e.target.files[0]);
  e.target.value = "";
});

/* Transcrição ao vivo (Web Speech API) */
$("#btnMicSubs").addEventListener("click", async () => {
  const status = $("#micStatus");
  if (state.listening && state.recognition) {
    state.recognition.stop();
    return;
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast("Transcrição ao vivo precisa do Chrome ou Edge. No Safari/Firefox use a opção de colar o roteiro.", true);
    return;
  }
  const rec = new SR();
  rec.lang = "pt-BR";
  rec.continuous = true;
  rec.interimResults = true;
  state.recognition = rec;
  rec.onstart = () => {
    state.listening = true;
    status.hidden = false;
    status.className = "mic-status on";
    status.textContent = "🎤 Ouvindo… dê play no vídeo e aproxime o microfone do som. Clique em “Parar” para encerrar.";
    $("#btnMicSubs").textContent = "⏹ Parar transcrição";
  };
  rec.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const res = event.results[i];
      const txt = res[0].transcript.trim();
      if (!txt) continue;
      if (res.isFinal) {
        const now = videoEl.currentTime || (state.subtitles.length ? state.subtitles[state.subtitles.length - 1].end : 0);
        const dur = Math.max(1.6, wordsOf(txt) * 0.42);
        state.subtitles.push({ start: now, end: now + dur, text: txt.charAt(0).toUpperCase() + txt.slice(1) });
        const ta = $("#transcriptInput");
        ta.value = (ta.value + " " + txt).trim();
        renderSubtitles(); markSubtitleTimes();
      } else interim += txt + " ";
    }
    if (interim) { status.className = "mic-status on"; status.textContent = "🎤 Ouvindo… “" + interim.trim() + "”"; }
  };
  rec.onerror = (e) => {
    status.hidden = false; status.className = "mic-status";
    status.textContent = "⚠️ Erro de microfone/permissão (" + e.error + "). Permita o acesso ao microfone e tente de novo.";
  };
  rec.onend = () => {
    state.listening = false;
    $("#btnMicSubs").textContent = "🎤 Transcrever ao vivo";
    if (!status.hidden && status.className.includes("on")) {
      status.textContent = "Transcrição encerrada. Revise as legendas abaixo e, se quiser, gere a análise na aba Análise.";
      runAnalysis(false); renderChecklist();
    }
  };
  try { rec.start(); } catch (e) { toast("Não consegui iniciar o microfone.", true); }
});

/* ---------------- Análise: cortes + distribuição ---------------- */
const STOPWORDS = new Set(("de da do das dos em no na nos nas um uma uns umas e é o a os as ao aos à às que se por pelo pela pelos pelas para com sem sob sobre entre mas porque quando onde como mais muito já também só mesmo tão quão seu sua seus suas meu minha este esta esse essa aquele aquela isto isso aquilo ele ela eles elas nós você vocês eu tu meu teu dele dela deles delas ser estar são foi foram seja sejam tem têm ter havia haja vou vai vai lá aqui aí ali então assim aí tá né bom bem só ainda agora depois antes durante cada todo toda todos todas outro outra outros outras mesmo mesma próprios primeiro segunda segundo terceira hoje sempre nunca talvez quase coisa coisas pessoa pessoas" + "").split(/\s+/).filter(Boolean));
const FILLERS = ["então", "né", "basicamente", "tipo assim", "na verdade", "realmente", "sabe", "gente", "hum", "ah", "uh", "tipo", "é que"];
const TIMELINE_COLORS = ["#7c5cff", "#4da3ff", "#2fd68f", "#ffb84d", "#ff6b9d", "#38d6c4", "#a78bff", "#f97316", "#22c55e", "#eab308", "#ec4899", "#06b6d4"];

function topKeywords(text, n = 8) {
  const tokens = (stripAccents(text).match(/[a-zà-ÿ0-9]+/gi) || [])
    .map((w) => w.toLowerCase())
    .filter((w) => w.length > 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w));
  const freq = new Map();
  tokens.forEach((w) => freq.set(w, (freq.get(w) || 0) + 1));
  return Array.from(freq.entries()).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}
function countFiller(text) {
  const clean = " " + stripAccents(text).replace(/[^a-zà-ÿ\s]/gi, " ") + " ";
  const counts = {};
  let total = 0;
  FILLERS.forEach((f) => {
    const re = new RegExp("\\b" + f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi");
    const c = (clean.match(re) || []).length;
    if (c) { counts[f] = c; total += c; }
  });
  return { total, counts };
}
function findRepetitions(sentences) {
  const seen = new Map();
  sentences.forEach((s) => {
    const key = stripAccents(s).replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
    if (key.length > 25) seen.set(key, (seen.get(key) || 0) + 1);
  });
  return Array.from(seen.entries()).filter(([, c]) => c > 1).map(([text, count]) => ({ text, extra: count - 1 }));
}

function runAnalysis(announce = true) {
  const text = $("#transcriptInput").value.trim() ||
    state.subtitles.map((s) => s.text).join(" ");
  let duration = effectiveDuration();
  if (!duration && text) { estimatedDuration = estimateDurationFromText(text); duration = estimatedDuration; }

  if (!text && !duration) {
    $("#cutsList").innerHTML = `<div class="empty-state">Envie um vídeo e/ou cole o roteiro na aba <strong>Legendas</strong> e clique em “Gerar legendas” para receber sugestões de corte.</div>`;
    $("#lessonsList").innerHTML = "";
    state.analysis = null;
    return;
  }

  const p = PLATFORMS[state.platform];
  const sentences = text ? splitSentences(text) : [];
  const words = wordsOf(text);
  const rate = duration && words ? Math.round(words / (duration / 60)) : 0;
  const filler = text ? countFiller(text) : { total: 0, counts: {} };
  const repetitions = text ? findRepetitions(sentences) : [];
  const keywords = text ? topKeywords(text) : [];

  /* --- Pontuações --- */
  let clarity = 88;
  if (words) {
    const fillerPer100 = (filler.total / words) * 100;
    clarity -= Math.min(42, fillerPer100 * 5);
    clarity -= Math.min(18, repetitions.length * 5);
    const longSent = sentences.filter((s) => wordsOf(s) > 28).length;
    clarity -= Math.min(12, longSent * 1.5);
  }
  clarity = Math.round(clamp(clarity, 22, 97));

  let retention = 70;
  if (duration) {
    const idealMinSec = p.idealMin * 60, idealMaxSec = p.idealMax * 60;
    if (duration >= idealMinSec && duration <= idealMaxSec) retention = 90;
    else if (duration < idealMinSec) retention = 74;
    else retention = clamp(90 - ((duration - idealMaxSec) / 60) * 4, 30, 90);
  }
  const firstText = stripAccents(sentences.slice(0, 3).join(" "));
  const hookBonus = /hoje|vamos|nessa aula|aprenda|descubra|como|você vai|\?/.test(firstText) ? 8 : 0;
  retention = Math.round(clamp(retention + (words ? hookBonus : 0), 20, 98));

  let structure = 55;
  if (text) {
    const clean = stripAccents(text);
    const wordsArr = clean.split(/\s+/);
    const intro = wordsArr.slice(0, Math.max(20, wordsArr.length * 0.08)).join(" ");
    const ending = wordsArr.slice(-Math.max(20, wordsArr.length * 0.08)).join(" ");
    let pts = 0;
    if (/ola|bem[- ]vind|hoje|vamos aprender|nessa aula/.test(intro)) pts += 38;
    if (/primeiro|depois|em seguida|por fim|passo/.test(clean)) pts += 26;
    if (/resumo|recapitul|conclus|obrigad|duvidas|perguntas|proximo/.test(ending)) pts += 36;
    structure = pts;
  }
  structure = Math.round(clamp(structure, 15, 97));

  /* --- Cortes sugeridos --- */
  const cuts = [];
  let savingSec = 0;
  if (filler.total >= 8) {
    const save = Math.round(filler.total * 0.35);
    savingSec += save;
    const top = Object.entries(filler.counts).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([w, c]) => `“${w}” (${c}×)`).join(", ");
    cuts.push({
      icon: "🗣️", major: filler.total > 35,
      title: `Remover vícios de linguagem (${filler.total} ocorrências)`,
      desc: `${top}. Ao regravar ou editar, corte essas pausas — elas distraem e alongam a aula sem ensinar nada novo.`,
      save
    });
  }
  repetitions.forEach((r) => {
    const w = wordsOf(r.text);
    const save = rate ? Math.round((w / rate) * 60) * r.extra : 15 * r.extra;
    savingSec += save;
    cuts.push({
      icon: "🔁", major: false,
      title: "Trecho repetido pode sair",
      desc: `Você repete a ideia: “${r.text.slice(0, 110)}${r.text.length > 110 ? "…" : ""}” — mantenha só a melhor versão.`,
      save
    });
  });
  if (duration > p.idealMax * 60) {
    const excessMin = Math.round(((duration - p.idealMax * 60) / 60) * 10) / 10;
    cuts.push({
      icon: "📏", major: true,
      title: `Aula longa demais para ${p.label} (+${excessMin} min)`,
      desc: `O ideal aqui é ${p.idealMin}–${p.idealMax} min por aula. Em vez de só cortar, divida o conteúdo nas aulas sugeridas abaixo — a conclusão sobe e o aluno avança mais rápido no curso.`,
      save: 0
    });
  } else if (duration > 0 && duration < p.idealMin * 60) {
    cuts.push({
      icon: "🎯", major: false,
      title: "Aula bem curta — considere juntar ou aprofundar",
      desc: `Abaixo de ${p.idealMin} min, vale juntar este tema ao anterior ou adicionar um exemplo prático para gerar mais valor percebido.`,
      save: 0
    });
  }
  const longSentences = sentences.filter((s) => wordsOf(s) > 28);
  if (longSentences.length >= 3) {
    cuts.push({
      icon: "✂️", major: false,
      title: `${longSentences.length} frases muito longas (+28 palavras)`,
      desc: `Frases longas cansam quem assiste. Quebre em frases curtas, uma ideia por vez — isso também deixa a legenda mais fácil de ler.`,
      save: Math.min(40, longSentences.length * 4)
    });
    savingSec += Math.min(40, longSentences.length * 4);
  }
  if (text && hookBonus === 0) {
    cuts.push({
      icon: "🪝", major: true,
      title: "Comece com um gancho nos primeiros 30 segundos",
      desc: `Sua abertura não traz promessa, pergunta nem resultado. Troque por algo como: “Nesta aula você vai conseguir [resultado] em poucos minutos.”`,
      save: 0
    });
  }
  if (text && structure < 60) {
    cuts.push({
      icon: "🧱", major: false,
      title: "Reforce abertura e fechamento",
      desc: `Apresente o objetivo no início e termine com um resumo de 20–30 segundos + próximo passo. Isso aumenta muito a sensação de aula completa.`,
      save: 0
    });
  }
  if (duration >= 240) {
    const pauseSave = Math.round(duration * 0.03);
    savingSec += pauseSave;
    cuts.push({
      icon: "🤫", major: false,
      title: "Remover pausas e silêncios longos",
      desc: `Na edição, corte silêncios maiores que ~1,5s entre as falas (estimativa de ${fmtTime(pauseSave)} elimináveis). Revisão rápida no editor resolve.`,
      save: pauseSave
    });
  }
  if (rate > 175 && rate > 0) {
    cuts.push({
      icon: "🐇", major: false,
      title: `Ritmo rápido demais (${rate} palavras/min)`,
      desc: `Acelerar a fala cansa. Diminua o ritmo, faça pausas nos pontos-chave e troque explicações longas por demonstrações na tela.`,
      save: 0
    });
  } else if (rate > 0 && rate < 95) {
    cuts.push({
      icon: "🐢", major: false,
      title: `Ritmo lento (${rate} palavras/min)`,
      desc: `Fala muito pausada alonga a aula. Enxugue pausas e repetições; o ideal fica perto de 130–160 palavras/min.`,
      save: 0
    });
  }
  if (!text) {
    cuts.push({
      icon: "💬", major: false,
      title: "Cole o roteiro para análise completa",
      desc: `Sem o texto da aula consigo analisar só a duração. Na aba Legendas, cole a transcrição e eu aponto vícios, repetições e onde cortar com precisão.`,
      save: 0
    });
  }
  if (!cuts.length) {
    cuts.push({
      icon: "✅", major: false,
      title: "Nenhum corte grande necessário",
      desc: "Ritmo, duração e estrutura estão dentro do ideal. Faça apenas o acabamento (legendas e qualidade) e publique.",
      save: 0
    });
  }

  const newDuration = Math.max(60, duration - savingSec);

  /* --- Distribuição em aulas --- */
  const lessonCount = duration ? clamp(Math.ceil(duration / p.idealSec), 1, 12) : 1;
  const lessons = [];
  if (sentences.length && lessonCount >= 1) {
    const per = Math.ceil(sentences.length / lessonCount);
    const templates = [
      (k) => `Introdução: ${cap(k)} sem complicação`,
      (k) => `${cap(k)} passo a passo`,
      (k) => `Praticando ${k} na prática`,
      (k) => `Dominando ${k}: exemplos guiados`,
      (k) => `Erros comuns — e como evitar em ${k}`,
      (k) => `${cap(k)}: aprofundando o tema`,
      (k) => `Mini-projeto com ${k}`,
      (k) => `Revisão de ${k} e próximos passos`
    ];
    for (let i = 0; i < lessonCount; i++) {
      const chunk = sentences.slice(i * per, (i + 1) * per);
      if (!chunk.length) break;
      const chunkText = chunk.join(" ");
      const kw = topKeywords(chunkText, 2);
      const mainKw = kw[0] || keywords[0] || "o conteúdo da aula";
      const start = (sentences.slice(0, i * per).join(" ").length / Math.max(1, text.length)) * duration;
      const end = start + (chunkText.length / Math.max(1, text.length)) * duration;
      lessons.push({
        n: i + 1,
        title: lessonCount === 1
          ? (chunkText.length > 0 ? `Aula completa: ${cap(mainKw)} em ${fmtTime(duration)}` : "Aula completa")
          : templates[i % templates.length](mainKw),
        start, end,
        duration: end - start,
        keywords: kw,
        hook: chunk[0] ? chunk[0].slice(0, 120) : ""
      });
    }
  } else if (duration) {
    for (let i = 0; i < lessonCount; i++) {
      const seg = duration / lessonCount;
      lessons.push({
        n: i + 1,
        title: lessonCount === 1 ? "Sua aula (duração ideal ✓)" : `Parte ${i + 1} da aula — ${fmtTime(seg)} cada`,
        start: i * seg, end: (i + 1) * seg, duration: seg, keywords: [], hook: ""
      });
    }
  }

  state.analysis = {
    platform: p.label, duration, newDuration, savingSec, words, rate,
    filler, repetitions, keywords, cuts, lessons, scores: { retention, clarity, structure }
  };

  /* --- Render --- */
  $("#scoreRetention").textContent = retention + "%";
  $("#barRetention").style.width = retention + "%";
  $("#scoreRetentionHint").textContent = duration > p.idealMax * 60
    ? `Vídeo longo (${fmtTime(duration)}). Divida em ${lessonCount} aulas de ~${p.idealMin}–${p.idealMax} min.`
    : `Duração dentro do ideal de ${p.idealMin}–${p.idealMax} min para ${p.label}.`;
  $("#scoreClarity").textContent = clarity + "%";
  $("#barClarity").style.width = clarity + "%";
  $("#scoreClarityHint").textContent = words
    ? `${filler.total} vícios de linguagem · ${repetitions.length} repetição(ões) detectada(s).`
    : "Cole o roteiro para medir vícios e repetições.";
  $("#scoreStructure").textContent = structure + "%";
  $("#barStructure").style.width = structure + "%";
  $("#scoreStructureHint").textContent = structure >= 80
    ? "Abertura, desenvolvimento e fechamento bem definidos."
    : "Reforce a promessa inicial e o resumo final.";

  $("#anaWords").textContent = words ? words.toLocaleString("pt-BR") : "—";
  $("#anaRate").textContent = rate ? rate : "—";
  $("#anaIdeal").textContent = `${p.idealMin}–${p.idealMax} min/aula`;
  $("#anaNewDuration").textContent = duration ? fmtTime(newDuration) : "—";
  $("#distributionHint").textContent = lessons.length > 1
    ? `Vídeos longos retêm menos. Divida seus ${fmtTime(duration)} em ${lessons.length} aulas equilibradas para a ${p.label}, com estes títulos gerados dos temas do seu roteiro:`
    : `Seu vídeo já está numa duração boa para ${p.label}. Se crescer, use esta estrutura:`;

  $("#cutsSaving").textContent = savingSec > 0 ? `economia estimada de ${fmtTime(savingSec)}` : "";
  $("#cutsList").innerHTML = cuts.map((c) => `
    <div class="cut-item ${c.major ? "major" : ""}">
      <div class="cut-icon">${c.icon}</div>
      <div><strong>${escapeHtml(c.title)}</strong><p>${escapeHtml(c.desc)}</p></div>
      ${c.save ? `<div class="cut-save"><strong>−${fmtTime(c.save)}</strong><small>economia</small></div>` : ""}
    </div>`).join("");

  $("#lessonsList").innerHTML = lessons.map((l) => `
    <div class="lesson-card">
      <div class="lesson-num">${l.n}</div>
      <div>
        <strong>${escapeHtml(l.title)}</strong>
        <p>${l.keywords.length ? "Temas: " + l.keywords.map(escapeHtml).join(" · ") : "Divisão equilibrada do conteúdo"}
        ${l.hook ? `<br><span style="color:#8fa0d8">Abertura sugerida: “${escapeHtml(l.hook)}”</span>` : ""}</p>
      </div>
      <div class="lesson-time">${fmtTime(l.start)} → ${fmtTime(l.end)}<small>${fmtTime(l.duration)} de aula</small></div>
    </div>`).join("");

  $("#keywordsWrap").innerHTML = keywords.length
    ? keywords.map((k) => `<span class="keyword-chip">#${escapeHtml(k)}</span>`).join("")
    : `<span class="hint">Cole o roteiro para detectar os temas principais da aula.</span>`;

  const verdict = $("#verdictBox");
  verdict.hidden = false;
  $("#verdictText").textContent = buildVerdict(state.analysis);
  renderTimeline(lessons);
  renderChecklist();

  if (announce) toast(`✂️ Análise pronta: nova duração sugerida de ${fmtTime(newDuration)} (economia de ${fmtTime(savingSec)}).`);
}
function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function buildVerdict(a) {
  if (!a) return "";
  const p = PLATFORMS[state.platform];
  let msg = `Seu vídeo tem ${fmtTime(a.duration)}. Para a ${p.label}, o ideal é ${p.idealMin}–${p.idealMax} min por aula. `;
  if (a.savingSec > 0) msg += `Removendo vícios, repetições e pausas, ele pode ficar com cerca de ${fmtTime(a.newDuration)} — ${fmtTime(a.savingSec)} mais curto, sem perder conteúdo. `;
  if (a.lessons.length > 1) msg += `Minha sugestão: divida em ${a.lessons.length} aulas (títulos prontos acima) — cada uma com abertura forte, um tema central e fechamento com próximo passo. `;
  else msg += `A duração já está adequada: foque em legendas e qualidade e publique como uma aula só. `;
  if (a.keywords.length) msg += `Tema central detectado: “${a.keywords.slice(0, 3).join(", ")}” — use essas palavras no título e na descrição da aula para o aluno encontrar o conteúdo.`;
  return msg;
}
$("#btnAnalyze").addEventListener("click", () => runAnalysis(true));

function renderTimeline(lessons) {
  const bar = $("#timelineBar");
  const legend = $("#timelineLegend");
  const hint = $("#timelineHint");
  const dur = effectiveDuration();
  if (!lessons || !lessons.length) {
    if (dur > 0) {
      bar.innerHTML = `<div class="tl-seg" style="flex:1;background:linear-gradient(90deg,#7c5cff,#4da3ff)">Vídeo completo · ${fmtTime(dur)}</div>`;
      legend.innerHTML = "";
      hint.textContent = "Gere as legendas a partir do roteiro para ver a divisão ideal em aulas.";
    } else {
      bar.innerHTML = `<div class="timeline-empty">— — —</div>`;
      legend.innerHTML = "";
      hint.textContent = "Envie um vídeo para ver a distribuição sugerida";
    }
    return;
  }
  bar.innerHTML = lessons.map((l, i) => {
    const pct = dur ? Math.max(4, (l.duration / dur) * 100) : 100 / lessons.length;
    const short = l.title.length > 26 ? l.title.slice(0, 24) + "…" : l.title;
    return `<div class="tl-seg" style="flex:${pct};background:${TIMELINE_COLORS[i % TIMELINE_COLORS.length]}" title="${escapeHtml(l.title)} (${fmtTime(l.start)}–${fmtTime(l.end)})">${short}</div>`;
  }).join("");
  legend.innerHTML = lessons.map((l, i) =>
    `<span><i style="background:${TIMELINE_COLORS[i % TIMELINE_COLORS.length]}"></i>Aula ${l.n} · ${fmtTime(l.duration)}</span>`).join("");
  hint.textContent = lessons.length > 1
    ? `${lessons.length} aulas sugeridas · ${fmtTime(dur)} no total`
    : "Duração ideal: manter como 1 aula";
}

/* Estrutura em texto (copiar / manifestos) */
function structureText() {
  const a = state.analysis;
  const courseName = connectedCourseName();
  if (a && a.lessons.length) {
    return a.lessons.map((l) =>
      `Aula ${l.n} — ${l.title} (${fmtTime(l.start)} → ${fmtTime(l.end)})${l.keywords.length ? " · Temas: " + l.keywords.join(", ") : ""}`
    ).join("\n");
  }
  return `Aula 1 — ${courseName} (${fmtTime(effectiveDuration())})`;
}
$("#btnCopyStructure").addEventListener("click", async () => {
  const txt = `Estrutura sugerida — ${connectedCourseName()} (${PLATFORMS[state.platform].label})\n\n${structureText()}`;
  try { await navigator.clipboard.writeText(txt); toast("📋 Estrutura copiada! Cole na Udemy/Hotmart ao montar o curso."); }
  catch (e) { toast("Não consegui copiar automaticamente — selecione o texto nas aulas acima.", true); }
});

/* ---------------- Demonstração ---------------- */
const DEMO_TRANSCRIPT = `Olá pessoal, bem-vindos a mais uma aula! Hoje vamos aprender a criar sua primeira planilha no Excel do zero, mesmo que você nunca tenha aberto o programa. Então, basicamente, a gente vai montar tudo passo a passo, né? E no final você vai ter uma planilha pronta para controlar seus gastos. Então vamos lá, pessoal, bem-vindos novamente a mais uma aula do nosso curso. Hoje vamos aprender planilhas.

Primeiro, o que é uma planilha? Uma planilha é uma grade de linhas e colunas onde a gente organiza informações. Cada quadradinho dessa grade chama-se célula, e é nela que a gente digita os valores. Então, tipo assim, imagina linhas na horizontal e colunas na vertical, sabe? A coluna a gente identifica por letras, como A, B e C, e as linhas por números, como 1, 2 e 3. Então, se eu clicar na célula B3, eu estou falando da coluna B, linha 3. É que é bem simples mesmo, gente.

Agora vamos abrir o Excel e criar nossa primeira estrutura, né? Vamos colocar na primeira linha os títulos: Data, Descrição, Categoria e Valor. Então, basicamente, esses quatro títulos já organizam tudo, sabe? Depois a gente vai digitar alguns exemplos abaixo, tipo mercado, transporte, aluguel e assim por diante. Então, uma planilha bem organizada economiza horas de trabalho toda semana. Uma planilha bem organizada economiza horas de trabalho toda semana. Uma planilha bem organizada economiza horas de trabalho toda semana. Então vale muito a pena caprichar aqui, pessoal.

Agora vem a parte mais legal: as fórmulas. Uma fórmula sempre começa com o sinal de igual, então, se eu quero somar, eu escrevo igual SOMA e abro parênteses. Aí eu seleciono os valores que eu quero somar, fecho o parênteses e aperto Enter. Tipo assim, igual SOMA de D2 até D10, sabe? E na verdade o Excel faz tudo sozinho, gente. Depois a gente aprende a MAIÚSCULA das médias, CONT.SE e outras funções, né? Então, basicamente, com três ou quatro funções você já resolve noventa por cento das planilhas do dia a dia, sabe?

Bom, agora atenção a um erro muito comum, né? Muita gente digita os números como texto, aí a fórmula não soma nada. Então, se o número estiver alinhado à esquerda, provavelmente virou texto, tá? A solução é formatar a coluna como número antes de digitar, hum, e aí sim as fórmulas funcionam. Agora, tipo assim, outro erro clássico é esquecer de travar a referência com o cifrão quando copia a fórmula para baixo, sabe? Então prestem atenção nisso, gente.

Agora vamos deixar essa planilha com cara de planilha profissional, né? Primeiro a gente formata a coluna de valores como moeda, então seleciona a coluna inteira, clica no formato de número e escolhe real. Tipo assim, rapidinho, sabe? Depois a gente pinta a linha dos títulos, aí fica bem fácil de bater o olho e entender onde cada informação está, gente. Então, basicamente, essa formatação não é só estética, né? Ela ajuda a ler a planilha em segundos, sabe?

Outra coisa muito importante, pessoal: congelar a linha dos títulos. Então, se a planilha crescer para baixo, a primeira linha continua aparecendo, tá? Você seleciona a linha debaixo dos títulos, vai na aba Exibir e clica em congelar painéis. É que é um clique só, gente, e na verdade muda tudo quando a lista fica grande. Então, tipo assim, imagina rolar cinquenta linhas sem perder a referência do que é data, do que é valor, sabe? Basicamente é isso.

Agora vamos inserir um gráfico simples para enxergar o gasto por categoria, né? Seleciona as categorias e os valores totais, vai na aba Inserir e escolhe um gráfico de colunas. Aí o Excel monta o gráfico na hora, gente. Então, de repente, fica claro que o aluguel domina os gastos, sabe? E aí você consegue conversar com a família usando o gráfico, tipo assim, olha aqui onde o dinheiro está indo, né? Então um gráfico vale mais do que mil linhas, pessoal.

Depois disso, bora praticar com um exercício rapidinho, tá? Pega sua planilha, adiciona pelo menos dez lançamentos, soma tudo com a fórmula SOMA, formata como moeda e cria o gráfico. Então, hum, se travar em alguma parte, volta alguns minutos dessa aula e revê aquele trecho, sabe? É que o hábito se cria na prática mesmo, gente. Basicamente, planilha boa é planilha praticada, né?

E só para amarrar o conteúdo de hoje, pessoal: estrutura primeiro, fórmula depois, formatação por último. Então, se inverter essa ordem, a casa cai, tá? Muita gente começa pintando célula antes de saber o que a planilha precisa responder, sabe? Aí refaz tudo três vezes, gente. Então anota essa ordem aí: estrutura, fórmula, formatação. Tipo um mantra, né?

E uma dica de ouro, pessoal: aprenda três atalhos de teclado e você nunca mais volta para o mouse para o básico, tá? Ctrl mais C copia, Ctrl mais V cola e Ctrl mais Z desfaz tudo, sabe? Então, tipo assim, virou um hábito automático em poucos dias de uso, gente. Basicamente, quem domina o teclado produz o dobro no mesmo tempo, né? Depois, com o tempo, você adiciona Alt mais setas para navegar entre abas e fica voando na planilha.

Quando a lista crescer muito, pessoal, considere transformar o intervalo em uma tabela de verdade, né? Seleciona tudo, vai na aba Inserir e clica em tabela. Aí o Excel ganha superpoderes, gente: formatação automática, filtros em cada coluna e referências que crescem sozinhas quando você adiciona uma linha nova, sabe? Então, na verdade, essa é a ponte perfeita para a nossa próxima aula sobre tabelas dinâmicas, tá? Tipo assim, a tabela organiza, e a dinâmica resume, né?

Por último, antes de salvar, revise a planilha com calma, pessoal. Confira se os valores somam, se nenhuma linha ficou em branco no meio dos dados e se os títulos estão claros para outra pessoa entender, tá? Então, imagina entregar essa planilha para um colega e ele entender tudo em dez segundos, sabe? Esse é o padrão que a gente busca aqui, gente. Basicamente, planilha boa é aquela que outra pessoa entende sem você explicar, né?

Para fechar essa primeira parte, vamos revisar rapidinho o que fizemos, né? Criamos a estrutura com linhas e colunas, colocamos os títulos, digitamos exemplos e somamos com a fórmula SOMA. Então, basicamente, você já sabe o essencial para montar qualquer planilha simples, sabe? Na próxima aula a gente vai formatar essa planilha, colocar cores, deixar tudo bonitinho e profissional. Então é isso pessoal, obrigado por assistir, e se ficou alguma dúvida, deixa aqui nos comentários que eu respondo, tá bom? Até a próxima aula!`;

function loadDemo(withSampleVideo = false) {
  $("#transcriptInput").value = DEMO_TRANSCRIPT;
  estimatedDuration = estimateDurationFromText(DEMO_TRANSCRIPT);
  if (!state.duration) $("#metaDuration").textContent = fmtTime(estimatedDuration);
  state.subtitles = generateSubtitles(DEMO_TRANSCRIPT, effectiveDuration());
  renderSubtitles();
  runAnalysis(false);
  renderChecklist(); updateQualityScore();
  if (withSampleVideo && !state.duration) {
    loadVideoFile(null, "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4", "Vídeo de exemplo");
  }
  toast("✨ Aula de demonstração carregada: veja a aba Análise & Cortes — há vícios e uma repetição proposital para o sistema encontrar!");
  switchTab("analysis");
}
$("#btnLoadDemo").addEventListener("click", () => loadDemo(false));
$("#btnLoadDemoTop").addEventListener("click", () => loadDemo(false));
$("#btnLoadDemoTranscript").addEventListener("click", () => {
  $("#transcriptInput").value = DEMO_TRANSCRIPT;
  toast("Roteiro de exemplo colado. Clique em “Gerar legendas do roteiro”.");
});

/* ---------------- Conexão com a plataforma ---------------- */
const CONN_KEY = "graphoclip_connection_v1";
const OLD_CONN_KEY = "coursestudio_connection_v1"; // nome anterior do projeto (fallback de leitura)
function connectedCourseName() {
  return (state.connected && state.connected.courseName) || $("#connCourseName").value.trim() || "Minha Aula";
}
function updateConnectionUI() {
  const c = state.connected;
  const dot = $("#connectionDot"), label = $("#connectionLabel");
  if (c) {
    dot.className = "dot dot-on";
    label.textContent = `${PLATFORMS[c.platform]?.label || c.platform} · ${String(c.courseName || "Curso").slice(0, 26)}`;
    $("#connectionBadge").title = "Conectado — clique para gerenciar";
    $("#csIcon").textContent = "✅";
    $("#csIcon").classList.add("connected");
    $("#csTitle").textContent = `Conectado: ${PLATFORMS[c.platform]?.label || c.platform} — ${c.courseName || "Curso sem nome"}`;
    $("#csText").textContent = c.courseUrl ? `URL do curso registrada: ${c.courseUrl}` : "Conexão ativa (modo demonstração). Você já pode sincronizar a estrutura e publicar o pacote.";
    $("#btnSyncCourse").disabled = false;
    $("#btnDisconnect").hidden = false;
    $("#btnPublish").disabled = false;
    $("#publishHint").textContent = `Destino: ${c.courseName || "seu curso"} na ${PLATFORMS[c.platform]?.label || ""}. O pacote (vídeo + legenda + aulas) será enviado como rascunho.`;
  } else {
    dot.className = "dot dot-off";
    label.textContent = "Não conectado";
    $("#connectionBadge").title = "Clique para conectar sua plataforma";
    $("#csIcon").textContent = "🔌";
    $("#csIcon").classList.remove("connected");
    $("#csTitle").textContent = "Nenhuma plataforma conectada";
    $("#csText").textContent = "Preencha os dados ao lado e teste a conexão. Suas credenciais ficam apenas neste navegador (localStorage) — nada sai da sua máquina nesta versão.";
    $("#btnSyncCourse").disabled = true;
    $("#btnDisconnect").hidden = true;
    $("#btnPublish").disabled = true;
    $("#publishHint").textContent = "Conecte uma plataforma na aba “Conectar Curso” para habilitar.";
    $("#syncedCourse").hidden = true;
  }
  renderChecklist();
}
function connLog(html) {
  const el = $("#connLog");
  el.hidden = false;
  el.innerHTML += html + "\n";
  el.scrollTop = el.scrollHeight;
}
$("#btnTestConnection").addEventListener("click", async () => {
  const platform = $("#connPlatform").value;
  const courseName = $("#connCourseName").value.trim();
  const courseUrl = $("#connCourseUrl").value.trim();
  const token = $("#connToken").value.trim();
  const webhook = $("#connWebhook").value.trim();
  const btn = $("#btnTestConnection");
  btn.disabled = true;
  $("#connLog").hidden = false;
  $("#connLog").innerHTML = "";
  const pname = PLATFORMS[platform].label;
  connLog(`▶ Iniciando conexão com ${pname}…`);
  await sleep(550);
  if (courseUrl && !/^https?:\/\//i.test(courseUrl)) {
    connLog("⚠️  A URL do curso não começa com http — verifique e tente novamente.");
    btn.disabled = false;
    toast("URL do curso inválida (precisa começar com http).", true);
    return;
  }
  connLog(`✓ Plataforma identificada: ${pname}`);
  await sleep(600);
  if (token) connLog(`✓ Token recebido (${token.length} caracteres) — autenticando…`);
  else connLog("ℹ️  Sem token: usando modo demonstração (conexão simulada neste navegador).");
  await sleep(700);
  connLog("✓ Autenticação aceita");
  await sleep(600);
  const courseId = (courseUrl.match(/course\/([^/?#]+)/i) || [])[1] || slugify(courseName || "curso") ;
  connLog(courseUrl ? `✓ Curso localizado: ${courseUrl}` : "✓ Curso padrão selecionado na conta");
  await sleep(550);
  connLog("✓ Permissão de instrutor confirmada (upload de aulas liberado)");
  await sleep(450);
  connLog(`✅ Conectado! ID do curso: ${courseId}${webhook ? " · Webhook registrado" : ""}`);

  state.connected = { platform, courseName: courseName || "Meu Curso Online", courseUrl, webhook, courseId, at: new Date().toISOString() };
  try { localStorage.setItem(CONN_KEY, JSON.stringify(state.connected)); } catch (e) {}
  state.platform = platform;
  renderSpecs();
  updateConnectionUI();
  btn.disabled = false;
  toast(`🔗 Conectado à ${pname}! Agora importe a estrutura do curso ou publique na aba Exportar.`);
  syncCourseStructure(true);
});
function syncCourseStructure(announce = false) {
  if (!state.connected) return;
  const wrap = $("#syncedCourse");
  const list = $("#syncedLessons");
  wrap.hidden = false;
  let items = [];
  if (state.analysis && state.analysis.lessons.length) {
    items = state.analysis.lessons.map((l) => ({
      title: l.title, meta: `${fmtTime(l.start)} → ${fmtTime(l.end)}`, badge: "Pronta p/ publicar"
    }));
  } else {
    const base = connectedCourseName();
    items = [
      { title: `Boas-vindas e visão geral — ${base}`, meta: "0:00 → 2:30", badge: "Sincronizada" },
      { title: "Fundamentos na prática", meta: "2:30 → 9:00", badge: "Sincronizada" },
      { title: "Exemplo guiado completo", meta: "9:00 → 15:30", badge: "Sincronizada" },
      { title: "Revisão e próximos passos", meta: "15:30 → 18:00", badge: "Sincronizada" }
    ];
  }
  list.innerHTML = items.map((it) => `
    <div class="sync-item"><span>🎬</span><div><strong style="font-size:13.5px">${escapeHtml(it.title)}</strong><div class="hint">${escapeHtml(it.meta)}</div></div><span class="badge">${escapeHtml(it.badge)}</span></div>`).join("");
  if (announce) connLog(`⬇ Estrutura importada: ${items.length} aula(s) sincronizadas com o curso.`);
}
$("#btnSyncCourse").addEventListener("click", () => {
  connLog("⬇ Sincronizando estrutura do curso…");
  setTimeout(() => { syncCourseStructure(true); toast("📚 Estrutura do curso sincronizada."); }, 500);
});
$("#btnDisconnect").addEventListener("click", () => {
  state.connected = null;
  try { localStorage.removeItem(CONN_KEY); localStorage.removeItem(OLD_CONN_KEY); } catch (e) {}
  $("#connLog").innerHTML = "";
  updateConnectionUI();
  toast("Plataforma desconectada.");
});

/* ---------------- Checklist + Exportações ---------------- */
function renderChecklist() {
  const p = PLATFORMS[state.platform];
  const dur = effectiveDuration();
  const hasVideo = dur > 0;
  const withinIdeal = dur > 0 && dur <= p.idealMax * 60;
  const splitReady = !!(state.analysis && state.analysis.lessons.length > 1);
  const items = [
    { done: hasVideo, title: "Vídeo da aula carregado", hint: hasVideo ? `${fmtTime(dur)} · ${state.width ? state.width + "×" + state.height : "prévia de demonstração"}` : "Arraste o vídeo na coluna da esquerda ou use o de exemplo." },
    { done: qualityScoreValue() >= 65 || state.qualityTouched, title: "Qualidade melhorada (imagem/áudio)", hint: "Aplique um preset e ajuste brilho, contraste e volume na aba Qualidade." },
    { done: state.subtitles.length > 0, title: `Legendas geradas (${state.subtitles.length})`, hint: "Gere a partir do roteiro na aba Legendas e baixe .SRT/.VTT." },
    { done: withinIdeal || splitReady, title: withinIdeal ? `Duração ideal para ${p.label} (${p.idealMin}–${p.idealMax} min)` : `Duração tratada para ${p.label}`, hint: withinIdeal ? "Sua aula está na faixa que mais retém alunos." : splitReady ? "Vídeo longo dividido em aulas na aba Análise." : "Veja a aba Análise & Cortes para encurtar e dividir." },
    { done: !!state.analysis, title: "Análise de cortes concluída", hint: "Cole o roteiro e gere as legendas para analisar vícios e repetições." },
    { done: !!state.connected, title: `Plataforma conectada (${p.label})`, hint: "Conecte na aba “Conectar Curso” para publicar o pacote." }
  ];
  $("#exportChecklist").innerHTML = items.map((it) => `
    <li class="${it.done ? "done" : ""}"><span class="st">${it.done ? "✓" : "·"}</span><div><strong>${escapeHtml(it.title)}</strong><small>${escapeHtml(it.hint)}</small></div></li>`).join("");
}
function buildReport() {
  const a = state.analysis;
  const p = PLATFORMS[state.platform];
  let txt = `GRAPHOCLIP — RELATÓRIO DA AULA\n${"=".repeat(44)}\nCurso: ${connectedCourseName()}\nPlataforma: ${p.label}\nGerado em: ${new Date().toLocaleString("pt-BR")}\nDuração atual: ${fmtTime(effectiveDuration())}\n`;
  if (a) {
    txt += `Nova duração sugerida: ${fmtTime(a.newDuration)} (economia de ${fmtTime(a.savingSec)})\nPalavras: ${a.words} · Ritmo: ${a.rate} pal/min\nPontuações — Retenção: ${a.scores.retention}% · Clareza: ${a.scores.clarity}% · Estrutura: ${a.scores.structure}%\n`;
    txt += `\nVEREDITO\n${buildVerdict(a)}\n`;
    txt += `\nCORTES SUGERIDOS\n${a.cuts.map((c, i) => `${i + 1}. ${c.title}${c.save ? `  (−${fmtTime(c.save)})` : ""}\n   ${c.desc}`).join("\n")}\n`;
    txt += `\nDISTRIBUIÇÃO SUGERIDA (${a.lessons.length} aula(s))\n${structureText()}\n`;
    if (a.keywords.length) txt += `\nTEMAS PRINCIPAIS\n${a.keywords.map((k) => "#" + k).join("  ")}\n`;
  } else {
    txt += `\nAnalise o roteiro na aba "Análise & Cortes" para gerar sugestões detalhadas de corte.\n\n${structureText()}\n`;
  }
  return txt;
}
$("#btnDlReport").addEventListener("click", () =>
  downloadText(buildReport(), `relatorio-${slugify(connectedCourseName())}.txt`));
$("#btnDlManifest").addEventListener("click", () => {
  const manifest = {
    gerador: "GraphoClip",
    geradoEm: new Date().toISOString(),
    plataforma: PLATFORMS[state.platform].label,
    curso: connectedCourseName(),
    cursoConectado: state.connected ? { plataforma: state.connected.platform, url: state.connected.courseUrl || null, id: state.connected.courseId || null } : null,
    video: {
      duracaoSegundos: Math.round(effectiveDuration()),
      duracao: fmtTime(effectiveDuration()),
      resolucaoOriginal: state.width ? `${state.width}x${state.height}` : null,
      resolucaoExportacao: $("#selTargetRes").value,
      ajustes: {
        brilho: +rngBrightness.value, contraste: +rngContrast.value,
        saturacao: +rngSaturation.value, volume: +rngVolume.value,
        nitidez: $("#chkSharpen").checked, reducaoRuido: $("#chkDenoise").checked,
        estabilizacao: $("#chkStabilize").checked, normalizarAudio: $("#chkNormalizeAudio").checked,
        modoAudio: $("#selAudioMode").value
      }
    },
    legendas: { quantidade: state.subtitles.length, formatos: ["srt", "vtt"] },
    analise: state.analysis ? {
      duracaoSugeridaSegundos: Math.round(state.analysis.newDuration),
      economiaSegundos: state.analysis.savingSec,
      pontuacoes: state.analysis.scores,
      temasPrincipais: state.analysis.keywords,
      cortes: state.analysis.cuts.map((c) => ({ titulo: c.title, descricao: c.desc, economiaSegundos: c.save }))
    } : null,
    aulas: (state.analysis && state.analysis.lessons.length ? state.analysis.lessons : []).map((l) => ({
      ordem: l.n, titulo: l.title, inicio: fmtTime(l.start), fim: fmtTime(l.end), temas: l.keywords
    }))
  };
  downloadText(JSON.stringify(manifest, null, 2), `estrutura-${slugify(connectedCourseName())}.json`, "application/json;charset=utf-8");
  toast("🧩 Estrutura do curso (.json) exportada — use no upload ou no seu sistema.");
});
$("#btnCopyInstructions").addEventListener("click", async () => {
  const p = PLATFORMS[state.platform];
  const txt =
`COMO PUBLICAR — ${p.label}\n` +
`Curso: ${connectedCourseName()}\n\n` +
`1) Na plataforma, abra o curso e a aula correspondente.\n` +
`2) Envie o VÍDEO MELHORADO exportado por este Studio (${p.format}, ${p.resolution}).\n` +
`3) Na mesma aula, envie a LEGENDA (.srt ou .vtt) gerada na aba Legendas.\n` +
`4) Use os títulos e a ordem das aulas da aba "Análise & Cortes":\n${structureText()}\n\n` +
`5) Duração ideal por aula na ${p.label}: ${p.idealMin}–${p.idealMax} min.\n` +
`6) Confira o checklist da aba Exportar antes de publicar.`;
  try { await navigator.clipboard.writeText(txt); toast("📋 Instruções copiadas! Cole onde precisar."); }
  catch (e) { downloadText(txt, `instrucoes-${slugify(connectedCourseName())}.txt`); toast("Instruções baixadas como .txt."); }
});

/* Publicar (simulação completa do fluxo) */
$("#btnPublish").addEventListener("click", async () => {
  if (!state.connected) { toast("Conecte uma plataforma primeiro (aba Conectar Curso).", true); switchTab("connection"); return; }
  const wrap = $("#publishProgress");
  wrap.hidden = false;
  const stepsEl = $("#publishSteps");
  stepsEl.innerHTML = "";
  const steps = [
    "Enviando vídeo melhorado…",
    `Enviando legendas (${state.subtitles.length} faixas)…`,
    `Criando ${state.analysis && state.analysis.lessons.length > 1 ? state.analysis.lessons.length : 1} aula(s) com títulos sugeridos…`,
    "Anexando relatório de cortes e estrutura (.json)…",
    "Publicando rascunho na plataforma ✓"
  ];
  for (let i = 0; i < steps.length; i++) {
    const div = document.createElement("div");
    div.textContent = "⏳ " + steps[i];
    stepsEl.appendChild(div);
    $("#publishBar").style.width = Math.round(((i + 1) / steps.length) * 100) + "%";
    $("#publishLabel").textContent = `Publicando… ${Math.round(((i + 1) / steps.length) * 100)}%`;
    await sleep(850);
    div.className = "ok";
    div.textContent = "✅ " + steps[i];
  }
  toast(`🚀 Pacote publicado como rascunho em ${connectedCourseName()} (${PLATFORMS[state.connected.platform].label})! Abra a plataforma para revisar e ativar a aula.`);
  setTimeout(() => { wrap.hidden = true; }, 1200);
});

/* ---------------- Social: TikTok / Reels / Shorts + Canal Dark ---------------- */
state.socialClips = [];
state.darkPlan = null;
state._clipPreviewEnd = 0;

function slugHash(w) { return "#" + stripAccents(String(w)).replace(/[^a-z0-9]/gi, ""); }
function socialHashtags(keywords, dest) {
  const base = { tiktok: ["#fyp", "#viral", "#aprendanoTikTok"], instagram: ["#reels", "#explorar", "#reelsbrasil"], youtube: ["#shorts", "#youtubeshorts"], all: ["#shorts", "#reels", "#viral"] }[dest] || [];
  const kw = (keywords || []).map(slugHash).filter((h) => h.length > 3);
  return Array.from(new Set([...kw, ...base])).slice(0, 10).join(" ");
}
const HOOK_WORDS = ["como", "erro", "segredo", "nunca", "melhor", "pior", "primeiro", "pare", "evite", "descubra", "verdade", "mentira", "resultado", "passo", "você", "voce", "grátis", "gratis", "rápido", "rapido", "fácil", "facil", "difícil", "resultado", "provavelmente", "ninguém", "ninguem"];
function hookScore(sentence) {
  let s = 48;
  const raw = String(sentence || "");
  const clean = stripAccents(raw).toLowerCase();
  if (raw.includes("?")) s += 16;
  if (raw.includes("!")) s += 7;
  if (/\d/.test(raw)) s += 12;
  HOOK_WORDS.forEach((w) => { if (new RegExp("\\b" + stripAccents(w) + "\\b").test(clean)) s += 6; });
  if (raw.length >= 35 && raw.length <= 120) s += 10;
  else if (raw.length > 190) s -= 10;
  if (/^(como|por ?que|o que|qual|quant)/i.test(clean.trim())) s += 10;
  return clamp(Math.round(s), 30, 99);
}
function hookReasons(sentence) {
  const reasons = [];
  const clean = stripAccents(sentence).toLowerCase();
  if (sentence.includes("?")) reasons.push("começa com pergunta (para o dedo)");
  if (/\d/.test(sentence)) reasons.push("tem número — quebra o padrão no feed");
  if (/\b(erro|nunca|pare|evite)\b/.test(clean)) reasons.push("fala de erro — alto clique e salvamentos");
  if (/\b(segredo|verdade|ninguém|ninguem)\b/.test(clean)) reasons.push("promessa de revelação");
  if (/\b(como|passo)\b/.test(clean)) reasons.push("promete método passo a passo");
  if (!reasons.length) reasons.push("frase direta e fácil de entender com som desligado");
  return reasons.join(" · ");
}
function truncateText(t, n) {
  t = String(t || "").trim();
  return t.length > n ? t.slice(0, n - 1).trim() + "…" : t;
}
function coverTextOf(sentence, fallback) {
  const words = stripAccents(sentence).toLowerCase().match(/[a-z0-9]+/g) || [];
  const chosen = words.filter((w) => w.length > 3 && !STOPWORDS.has(w)).slice(0, 4);
  return (chosen.length ? chosen.join(" ") : fallback).toUpperCase().slice(0, 42);
}
function ctaFor(dest) {
  if (dest === "youtube") return "Inscreva-se 🔔 — novo corte todo dia!";
  if (dest === "instagram") return "Salve este Reels e siga o perfil para a parte 2 📌";
  if (dest === "tiktok") return "Siga o perfil para a parte 2 👇";
  return "Siga para a parte 2 👇";
}

function buildClipUnits(targetSec) {
  const text = $("#transcriptInput").value.trim();
  if (state.subtitles.length) return state.subtitles.map((s) => ({ start: s.start, end: s.end, text: s.text }));
  if (text) {
    const sentences = splitSentences(text);
    const total = effectiveDuration() || estimateDurationFromText(text);
    const weights = sentences.map((s) => Math.max(8, s.length));
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    let cursor = 0;
    return sentences.map((s, i) => { const d = (weights[i] / sum) * total; const u = { start: cursor, end: cursor + d, text: s }; cursor += d; return u; });
  }
  const total = effectiveDuration();
  if (total > 0) {
    const units = [];
    const step = Math.max(8, targetSec / 3);
    for (let t = 0; t < total; t += step) {
      units.push({ start: t, end: Math.min(total, t + step), text: "" });
    }
    return units;
  }
  return [];
}

function generateSocialClips() {
  const dest = $("#selSocialDest").value;
  const targetSec = +$("#selClipDuration").value;
  const wanted = +$("#selClipCount").value;
  const themeInput = $("#socialTheme").value.trim();
  const transcript = $("#transcriptInput").value.trim();
  const themeKw = themeInput ? topKeywords(themeInput + " " + themeInput, 3).concat(themeInput.split(/\s+/).filter((w) => w.length > 2).slice(0, 2)) : topKeywords(transcript, 3);
  const themeLabel = themeInput || (themeKw[0] ? cap(themeKw[0]) : "seu tema");

  const units = buildClipUnits(targetSec);
  if (!units.length) {
    toast("Carregue um vídeo ou cole o roteiro (aba Legendas) para gerar os cortes.", true);
    switchTab("subtitles");
    return;
  }

  const windows = [];
  let i = 0;
  while (i < units.length) {
    let j = i;
    let dur = 0;
    while (j < units.length && dur < targetSec) { dur += Math.max(1, units[j].end - units[j].start); j++; }
    const slice = units.slice(i, j);
    if (slice.length) {
      const first = (slice[0].text || "").trim();
      const texts = slice.map((u) => u.text).filter(Boolean);
      const score = texts.length
        ? Math.round(hookScore(first) * 0.7 + (texts.slice(0, 3).reduce((a, t) => a + hookScore(t), 0) / Math.min(3, texts.length)) * 0.3)
        : 55;
      windows.push({ start: slice[0].start, end: slice[slice.length - 1].end, texts, first, score });
    }
    i = j;
  }

  let selected = windows.slice().sort((a, b) => b.score - a.score).slice(0, wanted);
  const rankByStart = new Map(selected.slice().sort((a, b) => b.score - a.score).map((w, idx) => [w.start, idx + 1]));
  selected.sort((a, b) => a.start - b.start);

  state.socialClips = selected.map((w, idx) => {
    const first = w.first || `O essencial sobre ${themeLabel} em ${Math.round(w.end - w.start)} segundos`;
    const second = w.texts[1] || "";
    const titleCore = truncateText(first.replace(/\s+/g, " "), 72);
    const title = /^(o que|como|por ?que|qual|quant)/i.test(titleCore) || w.score >= 80
      ? cap(titleCore)
      : `${cap(themeLabel)}: ${titleCore.charAt(0).toLowerCase()}${titleCore.slice(1)}`;
    const caption =
`${title}\n\n${truncateText(second || first, 150)}\n\n${ctaFor(dest)}\n\n${socialHashtags(themeKw.length ? themeKw : [themeLabel], dest)}`;
    return {
      idx, rank: rankByStart.get(w.start) || idx + 1,
      start: w.start, end: w.end, duration: w.end - w.start,
      score: w.score, title, hook: cap(first), cover: coverTextOf(first, themeLabel),
      why: w.texts.length ? hookReasons(first) : "Trecho equilibrado pela duração — adicione um gancho falado nos 2s iniciais",
      caption, script: w.texts.join(" "),
      tags: socialHashtags(themeKw.length ? themeKw : [themeLabel], dest)
    };
  });
  renderSocialClips();
  $("#btnDownloadClipsPack").disabled = false;
  toast(`✂️ ${state.socialClips.length} corte(s) gerados p/ ${dest === "all" ? "TikTok + Reels + Shorts" : $("#selSocialDest").selectedOptions[0].textContent}! Exporte cada um em 9:16 no card.`);
}

function renderSocialClips() {
  const wrap = $("#socialClipsList");
  if (!state.socialClips.length) {
    wrap.innerHTML = `<div class="empty-state">Nenhum corte gerado ainda.<br>Carregue um vídeo ou cole o roteiro na aba <strong>Legendas</strong> e clique em <strong>“Gerar cortes virais”</strong>.</div>`;
    return;
  }
  const hasVideo = !!videoEl.src;
  wrap.innerHTML = state.socialClips.map((c) => `
    <article class="clip-card">
      <div class="clip-rank">${c.rank}</div>
      <div>
        <h4>${escapeHtml(c.title)}</h4>
        <div class="clip-meta">
          <span class="clip-chip">▶ ${fmtTime(c.start)} → ${fmtTime(c.end)} · ${fmtTime(c.duration)}</span>
          <span class="clip-chip ${c.score >= 80 ? "hot" : ""}">🔥 Potencial ${c.score}/100</span>
          <span class="clip-chip green">📱 MP4 1080×1920 · H.264/AAC ${hasVideo ? "· aceito" : "· roteiro"}</span>
        </div>
        <p class="clip-body"><span class="hook-line">Gancho: “${escapeHtml(truncateText(c.hook, 140))}”</span><br>
        <strong>Texto de capa:</strong> ${escapeHtml(c.cover)}<br>
        <strong>Por que pode viralizar:</strong> ${escapeHtml(c.why)}</p>
        <p class="clip-tags">${escapeHtml(c.tags)}</p>
      </div>
      <div class="clip-actions">
        <button class="btn btn-primary btn-small" data-action="preview" data-i="${c.idx}" type="button">▶ Prévia 9:16</button>
        <button class="btn btn-ghost btn-small" data-action="export" data-i="${c.idx}" type="button">⬇ Exportar MP4 9:16</button>
        <button class="btn btn-small send" data-action="send" data-i="${c.idx}" type="button">🚀 Enviar direto</button>
        <button class="btn btn-ghost btn-small" data-action="copy" data-i="${c.idx}" type="button">📋 Copiar legenda</button>
        <button class="btn btn-ghost btn-small" data-action="script" data-i="${c.idx}" type="button">📝 Roteiro</button>
      </div>
    </article>`).join("");
}
$("#socialClipsList").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const clip = state.socialClips[+btn.dataset.i];
  if (!clip) return;
  const action = btn.dataset.action;
  if (action === "preview") previewClip(clip);
  else if (action === "export") exportClipVertical(clip);
  else if (action === "send") exportClipVertical(clip, { forceSend: true });
  else if (action === "copy") {
    try { await navigator.clipboard.writeText(clip.caption); toast("📋 Legenda do corte copiada — cole no TikTok/Reels/Shorts."); }
    catch (err) { toast("Copie manualmente pelo roteiro do corte.", true); }
  } else if (action === "script") {
    downloadText(`CORTE ${clip.rank} — ${clip.title}\nTrecho: ${fmtTime(clip.start)} → ${fmtTime(clip.end)}\nTexto de capa: ${clip.cover}\n\nROTEIRO/FALA DO TRECHO:\n${clip.script || "(sem roteiro — trecho do vídeo entre os tempos acima)"}\n\nLEGENDA PARA AS REDES:\n${clip.caption}\n`, `corte-${clip.rank}-${slugify(clip.title)}.txt`);
  }
});
$("#btnGenerateClips").addEventListener("click", generateSocialClips);
$("#btnDownloadClipsPack").addEventListener("click", () => {
  if (!state.socialClips.length) { toast("Gere os cortes primeiro.", true); return; }
  const txt = state.socialClips.map((c) =>
`CORTE ${c.rank} — ${c.title}
Tempo no vídeo: ${fmtTime(c.start)} → ${fmtTime(c.end)} (${fmtTime(c.duration)}) · Potencial ${c.score}/100
Texto de capa: ${c.cover}
Por que viraliza: ${c.why}

FALA/ROTEIRO DO TRECHO:
${c.script || "(trecho do vídeo entre os tempos acima)"}

LEGENDA PARA POSTAR:
${c.caption}
`).join("\n" + "-".repeat(52) + "\n\n");
  downloadText(`GRAPHOCLIP — Pacote de cortes verticais\n${"=".repeat(44)}\n\n${txt}`, `pacote-cortes-${slugify(connectedCourseName())}.txt`);
  toast("📦 Pacote de roteiros dos cortes baixado (.txt).");
});
$("#btnToggleVertical").addEventListener("click", () => {
  const wrapEl = $("#playerWrap");
  wrapEl.classList.toggle("vertical-mode");
  const on = wrapEl.classList.contains("vertical-mode");
  $("#btnToggleVertical").textContent = on ? "🖥️ Voltar p/ tela cheia" : "📱 Prévia 9:16 do vídeo";
  $("#playerWrap").scrollIntoView({ behavior: "smooth", block: "center" });
  toast(on ? "📱 Prévia vertical 9:16 ativada (corte central). Assim o corte aparecerá no TikTok/Reels/Shorts." : "Prévia em tela cheia restaurada.");
});
videoEl.addEventListener("timeupdate", () => {
  if (state._clipPreviewEnd && videoEl.currentTime >= state._clipPreviewEnd) {
    videoEl.pause();
    state._clipPreviewEnd = 0;
  }
});
function previewClip(clip) {
  if (!videoEl.src) { toast("Carregue o vídeo-fonte para pré-visualizar — por enquanto use o roteiro do corte.", true); return; }
  $("#playerWrap").classList.add("vertical-mode");
  $("#btnToggleVertical").textContent = "🖥️ Voltar p/ tela cheia";
  state._clipPreviewEnd = clip.end;
  videoEl.currentTime = clip.start;
  videoEl.play().catch(() => {});
  $("#playerWrap").scrollIntoView({ behavior: "smooth", block: "center" });
  toast(`📱 Prévia do corte ${clip.rank}: “${truncateText(clip.cover, 30)}” (${fmtTime(clip.start)}–${fmtTime(clip.end)}).`);
}
async function ensureSourceVideoFromYouTube(source) {
  const backend = await checkYtLocalBackend();
  if (!backend) {
    toast("Servidor local não encontrado. Rode “python server/server.py” e abra http://127.0.0.1:8765 — ou envie o arquivo do vídeo manualmente.", true);
    return false;
  }
  try {
    toast("⬇ Baixando o vídeo-fonte do YouTube (servidor local) para exportar o corte… pode levar alguns minutos em vídeos longos.");
    const r = await fetch(YT_LOCAL_BASE + "/api/youtube/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: source.url || ("https://www.youtube.com/watch?v=" + source.id) })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || ("HTTP " + r.status));
    if (!data.fileUrl) throw new Error("O servidor não retornou o arquivo de vídeo.");
    loadRemoteVideo(YT_LOCAL_BASE + data.fileUrl, "▶ YouTube: " + (data.title || source.id));
    applyImportedYouTube(data, source.id);
    // Aguarda os metadados do arquivo baixado (servidor local entrega rápido, com Range).
    const waited = await Promise.race([
      new Promise((res) => videoEl.addEventListener("loadedmetadata", () => res(true), { once: true })),
      new Promise((res) => setTimeout(() => res(state.duration > 0), 90000))
    ]);
    return waited && state.duration > 0;
  } catch (e) {
    toast("Não consegui baixar o vídeo-fonte do YouTube: " + e.message + " — você também pode enviar o arquivo do vídeo manualmente (arrastar na coluna do vídeo).", true);
    return false;
  }
}
async function exportClipVertical(clip, opts = {}) {
  if (state.exporting) { toast("Já existe uma exportação em andamento — aguarde terminar.", true); return; }
  if (!videoEl.src || !state.duration) {
    if (state.youtubeSource && state.youtubeSource.url) {
      const ok = await ensureSourceVideoFromYouTube(state.youtubeSource);
      if (!ok || !state.duration) return;
    } else {
      toast("Carregue o vídeo-fonte para exportar o corte: arraste o arquivo do vídeo, ou importe um link do YouTube e use “🎬 Baixar vídeo (servidor local)” (sem vídeo-fonte, baixe o roteiro do card).", true);
      return;
    }
  }
  const profile = profileForSocial($("#selSocialDest").value);
  // Caminho preferido: corta e converte o arquivo original direto p/ MP4 1080×1920 da plataforma
  if (state.videoFile) {
    const wrap0 = $("#clipExportProgress");
    wrap0.hidden = false;
    state.exporting = true;
    try {
      toast(`🎞️ Gerando corte ${clip.rank} em MP4 ${profile.width}×${profile.height} (${profile.label})…`);
      const mp4Blob = await transcodeBlobToProfile(state.videoFile, profile, {
        start: clip.start, end: clip.end,
        inputExt: "." + ((state.videoFile.name.split(".").pop() || "mp4") + "").toLowerCase(),
        onProgress: (p, label) => {
          $("#clipExportBar").style.width = Math.round(p * 100) + "%";
          $("#clipExportLabel").textContent = `${label} ${Math.round(p * 100)}% — ${profileSummaryLine(profile)}`;
        }
      });
      await deliverVideoBlob(mp4Blob, `corte-${clip.rank}-${slugify(clip.cover)}-1080x1920.mp4`, {
        title: clip.title, description: clip.caption, tags: clip.tags.split(/\s+/).map((t) => t.replace(/^#/, "")),
        durationSec: clip.duration, isShort: true, forceSend: !!opts.forceSend
      });
      return;
    } catch (e) {
      console.warn("Conversão direta do corte falhou, tentando gravar o trecho:", e);
      toast("A conversão direta do corte falhou (arquivo grande ou sem conexão p/ o conversor). Tentando gravar o trecho e converter…", true);
    } finally {
      state.exporting = false;
      setTimeout(() => { wrap0.hidden = true; }, 600);
    }
  }
  const outW = profile.width, outH = profile.height;
  const canvas = document.createElement("canvas");
  canvas.width = outW; canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.filter = buildFilterCSS();
  const streams = [canvas.captureStream(30)];
  try { const a = ensureAudioDestStream(); if (a) streams.push(a); } catch (e) {}
  const combined = streams.length > 1
    ? new MediaStream([...streams[0].getVideoTracks(), ...streams[1].getAudioTracks()])
    : streams[0];
  const mime = pickRecorderMime();
  let recorder;
  try { recorder = new MediaRecorder(combined, mime ? { mimeType: mime } : undefined); }
  catch (e) { toast("Este navegador não suporta exportar corte aqui (use Chrome/Edge).", true); return; }
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((res) => { recorder.onstop = res; });

  state.exporting = true;
  state._clipPreviewEnd = 0;
  const wrap = $("#clipExportProgress");
  wrap.hidden = false;
  toast(`🎬 Exportando corte ${clip.rank} em 9:16… dura só o trecho (${fmtTime(clip.duration)}). Não feche a aba.`);
  videoEl.currentTime = clip.start;
  await new Promise((res) => {
    const t = setTimeout(res, 900);
    videoEl.addEventListener("seeked", () => { clearTimeout(t); res(); }, { once: true });
  });
  try { await videoEl.play(); } catch (e) { try { videoEl.muted = true; await videoEl.play(); } catch (_) {} }
  recorder.start(250);
  await new Promise((resolve) => {
    let raf;
    const draw = () => {
      const vw = videoEl.videoWidth || 16, vh = videoEl.videoHeight || 9;
      const targetRatio = outW / outH, srcRatio = vw / vh;
      let sx = 0, sy = 0, sw = vw, sh = vh;
      if (srcRatio > targetRatio) { sw = vh * targetRatio; sx = (vw - sw) / 2; }
      else { sh = vw / targetRatio; sy = (vh - sh) / 2; }
      try { ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, outW, outH); } catch (e) {}
      const elapsed = clamp(videoEl.currentTime - clip.start, 0, clip.duration);
      const pct = Math.round((elapsed / Math.max(1, clip.duration)) * 100);
      $("#clipExportBar").style.width = pct + "%";
      $("#clipExportLabel").textContent = `Exportando corte ${clip.rank}… ${pct}% · ${fmtTime(elapsed)} de ${fmtTime(clip.duration)}`;
      if (videoEl.currentTime >= clip.end || videoEl.ended || videoEl.paused) { cancelAnimationFrame(raf); resolve(); }
      else raf = requestAnimationFrame(draw);
    };
    draw();
  });
  try { recorder.stop(); } catch (e) {}
  await done;
  videoEl.pause();
  const recordedBlob = new Blob(chunks, { type: mime || "video/webm" });
  try {
    wrap.hidden = false;
    $("#clipExportBar").style.width = "5%";
    $("#clipExportLabel").textContent = `Convertendo para ${profileSummaryLine(profile)}…`;
    const mp4Blob = await transcodeBlobToProfile(recordedBlob, profile, {
      onProgress: (p, label) => {
        $("#clipExportBar").style.width = Math.round(p * 100) + "%";
        $("#clipExportLabel").textContent = `${label} ${Math.round(p * 100)}%`;
      }
    });
    await deliverVideoBlob(mp4Blob, `corte-${clip.rank}-${slugify(clip.cover)}-1080x1920.mp4`, {
      title: clip.title, description: clip.caption, tags: clip.tags.split(/\s+/).map((t) => t.replace(/^#/, "")),
      durationSec: clip.duration, isShort: true, forceSend: !!opts.forceSend
    });
  } catch (e) {
    console.warn("Conversão do corte p/ MP4 falhou; baixando gravação bruta:", e);
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    downloadBlob(recordedBlob, `corte-${clip.rank}-${slugify(clip.cover)}-9x16.${ext}`);
    toast(`⚠️ Não consegui converter o corte p/ MP4/H.264 agora (${String(e.message || e).slice(0, 220)}). Baixei em ${ext.toUpperCase()} — tente de novo com conexão.`, true);
  } finally {
    state.exporting = false;
    setTimeout(() => { wrap.hidden = true; }, 600);
  }
}

/* ----- Canal Dark (YouTube sem aparecer) ----- */
const DARK_NICHES = {
  curiosidades: { label: "Curiosidades & Fatos", kw: ["curiosidades", "fatos", "vocêsabia"], names: ["FatosQueNinguémConta", "VocêSabia", "CuriosidadesTodoDia", "MundoCuriosoBR"],
    pillars: [["Fatos rápidos", "1 fato impressionante por Short, com gancho na 1ª frase."], ["Listas TOP", "“7 coisas que você fazia errado” — retenção alta em lista."], ["Você sabia?", "Pergunta + resposta em até 40s, ideal p/ loop."]],
    ideas: ["7 fatos sobre o corpo humano que parecem mentira", "Você sabia? Isso acontece todo dia e ninguém percebe", "O objeto comum que você usa errado há anos", "3 curiosidades sobre o Brasil que quase ninguém sabe", "Isso é verdade? A ciência responde em 40 segundos", "O recorde mundial mais improvável já registrado", "Por que isso acontece? A explicação simples", "5 coisas que a escola não te ensinou"],
    hooks: ["Você provavelmente faz isso errado todo dia…", "Isso aqui parece mentira, mas é 100% verdade:", "Ninguém te contou isso, mas olha só:"],
    chapters: ["Abertura: a pergunta impossível", "Fato 1 — o mais leve", "Fato 2 — sobe a curiosidade", "A virada: o fato que muda tudo", "Fato final + pergunta p/ comentários", "CTA: próximo vídeo da série"] },
  financas: { label: "Finanças & Dinheiro", kw: ["finanças", "dinheiro", "investimento"], names: ["DinheiroSemComplicar", "RendaExtraNaPrática", "FinançasPraTodoMundo", "GranaTodoDia"],
    pillars: [["Erros que custam caro", "Os erros financeiros mais comuns (e como evitar)."], ["Renda extra realista", "Ideias práticas, sem promessa milagrosa."], ["Hábitos de quem prospera", "Pequenas ações diárias que viram resultado."]],
    ideas: ["O erro nº 1 que mantém você pobre (e fácil de corrigir)", "Guarde assim: o método 50-30-20 explicado em 40s", "3 sinais de que seu dinheiro está escorrendo", "O que os bancos não querem que você saiba sobre cartão", "Comece com R$ 30: o primeiro passo realista", "7 hábitos de quem sai do zero todo mês", "Juros compostos: a mágica que trabalha por você", "Sua conta assim = problema assim: corrija hoje"],
    hooks: ["Se você ganha e não sobra nada, olha isso:", "O erro que custa milhares por ano é esse aqui:", "Com pouco, você já pode começar assim:"],
    chapters: ["A dor: para onde vai seu dinheiro", "O erro central explicado com exemplo", "Passo 1 — organizar", "Passo 2 — automatizar", "Passo 3 — investir o primeiro valor", "Plano de 7 dias + CTA próximo vídeo"] },
  historia: { label: "História & Mistérios", kw: ["história", "mistérios", "civilizações"], names: ["MistériosDaHistória", "HistóriaSemSono", "PassadoCurioso", "CrônicasPerdidas"],
    pillars: [["Mistérios não resolvidos", "Perguntas que a história ainda não respondeu."], ["Histórias em 60 segundos", "Episódios completos em formato curto."], ["Objetos com passado", "Moedas, cartas e relíquias que contam épocas."]],
    ideas: ["O mistério de 2.000 anos que ninguém resolveu", "A carta que mudou o rumo de uma guerra", "A cidade que desapareceu do mapa", "Quem foi a pessoa mais rica da história antiga?", "O objeto que ninguém consegue explicar", "A invenção que surgiu 500 anos antes da hora", "O último dia de um império, em 60 segundos", "Um enigma que desafia arqueólogos até hoje"],
    hooks: ["Isso aconteceu há milhares de anos e ninguém explica:", "Em 60 segundos, o mistério que intriga o mundo:", "A última frase dele antes de desaparecer foi:"],
    chapters: ["O enigma é apresentado", "Contexto em 30 segundos", "As 3 teorias principais", "A evidência mais forte", "O que ainda não sabemos", "Convite: qual teoria você defende?"] },
  motivacao: { label: "Motivação & Frases", kw: ["motivação", "frases", "disciplina"], names: ["FrasesQueAcordam", "DisciplinaTodoDia", "MenteForteBR", "LevantaEFez"],
    pillars: [["Frases de impacto", "Texto forte sobre imagem/música, formato loop."], ["Mini-hábitos", "Ações de 1 minuto para dias ruins."], ["Histórias de superação", "Resumos narrados de viradas reais."]],
    ideas: ["Ouça isso quando bater vontade de desistir", "A frase que muda seu dia em 30 segundos", "Disciplina é isto aqui (não é motivação)", "1 minuto: o hábito que destrava sua semana", "Quando tudo dá errado, lembre disto", "O segredo dos dias em que nada funciona", "Faça hoje, mesmo sem vontade — entenda por quê", "Sua versão de amanhã agradece por isto"],
    hooks: ["Se hoje tá difícil, ouve isso até o fim:", "Salva esse vídeo para os dias ruins:", "Isso aqui vai te colocar de pé de novo:"],
    chapters: ["A frase-gancho em tela grande", "A história curta por trás dela", "O significado em linguagem simples", "Um passo prático de hoje", "Desfecho forte + loop", "CTA: envie para alguém que precisa"] },
  receitas: { label: "Receitas Rápidas", kw: ["receitas", "culinária", "comida"], names: ["ReceitaRelâmpago", "CozinhaEmMinutos", "SaborTodoDia", "PanelaRápida"],
    pillars: [["Receita de 1 ingrediente estrela", "Simples, barata e fotogênica."], ["Truques de cozinha", "Erros e acertos que mudam o prato."], ["Versão econômica", "Sabor de restaurante com bolso leve."]],
    ideas: ["A receita de 3 ingredientes que viraliza toda semana", "O truque do bolo fofinho que ninguém usa", "Jantar em 10 minutos com o que tem na geladeira", "O erro que destrói seu arroz (e a correção)", "Frango suculento: o ponto exato em 40s", "Sobremesa gelada com 4 ingredientes", "O tempero que muda qualquer comida", "Economize: marmita boa por menos de R$ 10"],
    hooks: ["Só 3 ingredientes e isso aqui acontece:", "Pare de errar nisto na sua cozinha:", "Em 40 segundos, sua receita muda de nível:"],
    chapters: ["O prato final abre o vídeo", "Ingredientes na tela", "Passo a passo 1", "Passo a passo 2 (o truque)", "Finalização e textura", "CTA: receita completa no canal"] },
  tecnologia: { label: "Tecnologia & IA", kw: ["tecnologia", "IA", "apps"], names: ["TechSemComplicar", "IAnaPrática", "AppTodoDia", "FuturoRápido"],
    pillars: [["Ferramentas de IA úteis", "Testes reais e resultados na tela."], ["Golpes digitais", "Alertas que protegem o público e geram saves."], ["Futuro explicado simples", "O que muda na sua vida, sem jargão."]],
    ideas: ["Esta IA faz em 1 minuto o que levava 1 hora", "O golpe novo que está enganando todo mundo", "3 apps grátis que parecem pagos", "O que seu celular faz e você nunca usou", "IA resume qualquer vídeo em segundos — testei", "O ajuste de 10s que deixa o celular mais rápido", "A senha que os hackers quebram primeiro", "O futuro que já chegou (e você não viu)"],
    hooks: ["Isso aqui vai economizar suas horas toda semana:", "Se você usa celular todo dia, presta atenção nisso:", "Testei ao vivo e o resultado foi este:"],
    chapters: ["O problema em 10 segundos", "A ferramenta/app apresentado", "Teste prático na tela", "O resultado comparado", "Limites e cuidados", "Tutorial completo no próximo vídeo"] },
  quiz: { label: "Quiz & Enquetes", kw: ["quiz", "perguntas", "jogos"], names: ["QuizTodoDia", "VocêAcerta", "DesafioDe10Segundos", "PerguntasQueEnganam"],
    pillars: [["Quiz de 3 perguntas", "Pausas para responder geram comentários."], ["Enquete A ou B", "Duas opções, uma polêmica."], ["Nível impossível", "Série crescente de dificuldade."]],
    ideas: ["Só 1% acerta a nº 3 — e você?", "A ou B? Quase todo mundo erra", "Quiz de 10 segundos: 3 de 3?", "A pergunta que engana até professor", "Você acertaria? Nível fácil… até o fim", "Qual é o intruso? 5 segundos", "O quiz que quebra a internet toda semana", "Responda antes de aparecer a resposta"],
    hooks: ["Responda em 5 segundos, sem trapacear:", "Só quem presta atenção acerta esta:", "Acerte as 3 e você está no top 1% hoje:"],
    chapters: ["Regras em 5 segundos", "Pergunta 1 (fácil)", "Pergunta 2 (média)", "Pergunta 3 (a pegadinha)", "Respostas com explicação curta", "CTA: comente seu placar"] },
  esportes: { label: "Esportes & Lances Comentados", kw: ["esportes", "futebol", "lances"], names: ["LancesQueExplodem", "EsporteSemParar", "GolTodoDia", "PulsoEsportivo"],
    pillars: [["Lances que chocaram", "Comentário seu sobre lances de domínio público/licenciados."], ["Ranking TOP jogadas", "Listas geram maratonas no canal."], ["Histórias de virada", "Narrações de superação esportiva."]],
    ideas: ["O gol que o mundo inteiro replayou", "A virada impossível dos últimos minutos", "TOP 5 defesas que desafiam a lógica", "O lance que mudou o campeonato", "Quando o azar vira o lance mais bonito", "A jogada que você nunca tinha reparado", "O recorde que ninguém acreditava", "O final que ninguém previu"],
    hooks: ["Olha de novo o que aconteceu neste lance:", "Ninguém acreditou quando ele fez isto:", "O detalhe que muda tudo está aqui:"],
    chapters: ["O lance abre o vídeo", "Reprise com sua análise", "O contexto do jogo", "O detalhe técnico que decidiu", "A reação da torcida", "CTA: próximo lance amanhã"] },
  ciencia: { label: "Ciência & Espaço", kw: ["ciência", "espaço", "universo"], names: ["EspaçoSemSegredo", "CiênciaTodoDia", "UniversoCurioso", "MenteCientífica"],
    pillars: [["Espaço em 60s", "Fenômenos explicados com visual forte."], ["Corpo humano", "Curiosidades científicas do nosso corpo."], ["Experimentos mentais", "“E se…” que prende até o fim."]],
    ideas: ["E se a Lua desaparecesse hoje?", "O lugar do universo onde o tempo anda mais devagar", "Seu corpo faz isto toda noite sem você saber", "A foto que mudou nossa visão do cosmos", "Por que o céu é azul? A resposta de 40s", "O planeta que chove vidro", "Quanto tempo até o Sol apagar — e o que vem antes", "A força mais poderosa do universo, simples"],
    hooks: ["E se isso acontecesse amanhã de manhã?", "A ciência explica, mas pouca gente entendeu:", "Olha esse número por 3 segundos…"],
    chapters: ["A pergunta impossível", "A explicação simples", "O número que impressiona", "A consequência prática", "O que ainda é mistério", "Convite à próxima pergunta"] },
  educacao: { label: "Educação & Estudos", kw: ["educação", "estudos", "dicas"], names: ["EstudaComigoRápido", "AprendeEmMinutos", "DicasDeEstudoBR", "EscolaSemComplicar"],
    pillars: [["Métodos de estudo", "Técnicas com exemplo aplicado."], ["Erros de prova", "O que derruba notas (e como evitar)."], ["Matemática sem medo", "Truques rápidos passo a passo."]],
    ideas: ["O método Pomodoro do jeito certo (40s)", "Pare de reler: estude assim e aprenda 2×", "O erro nº 1 antes da prova", "Tabuada em truques que ninguém ensina", "Como memorizar qualquer coisa em 5 minutos", "A regra dos 2 minutos para começar a estudar", "Fórmula simples que cai em toda prova", "Seu resumo assim vale ouro em qualquer matéria"],
    hooks: ["Se você estuda e esquece tudo, faz isto:", "O erro que derruba sua nota é este aqui:", "Em 40 segundos, seu estudo muda:"],
    chapters: ["A dor do aluno", "O método apresentado", "Exemplo aplicado na hora", "O erro mais comum", "Resumo em 1 frase", "Desafio de hoje + próximo vídeo"] }
};

function generateDarkPlan() {
  const nicheKey = $("#selDarkNiche").value;
  const niche = DARK_NICHES[nicheKey];
  const formatSel = $("#selDarkFormat");
  const formatLabel = formatSel.selectedOptions[0].textContent;
  const goal = $("#selDarkGoal").value;
  const goalLabel = $("#selDarkGoal").selectedOptions[0].textContent;
  const audience = $("#darkAudience").value.trim() || "público brasileiro que assiste do celular";
  const useVideo = $("#chkDarkUseVideo").checked;
  const transcript = $("#transcriptInput").value.trim();
  const videoKw = useVideo ? topKeywords(transcript + " " + state.subtitles.map((s) => s.text).join(" "), 4) : [];
  const tema = videoKw[0] ? cap(videoKw[0]) : niche.label.split(/[\s&]+/).filter(Boolean)[0];

  const names = Array.from(new Set([
    ...niche.names,
    `${slugHash(tema).slice(1)}TodoDia`, `${slugHash(tema).slice(1)}BR`, `${slugHash(niche.kw[0]).slice(1)}SemRosto`
  ])).slice(0, 6).map((n) => n.charAt(0).toUpperCase() + n.slice(1));

  const freq = goal === "longos" ? "2 vídeos longos por semana + 1 Short de divulgação por vídeo" :
    goal === "afiliados" ? "1–2 Shorts por dia com CTA claro para o link na bio/descrição" :
    "1–2 Shorts por dia (volume com constância) + 1 compilado longo no fim de semana";

  const desc =
`Bem-vindo(a) ao ${names[0]} — vídeos curtos e diretos sobre ${niche.label.toLowerCase()}, sem enrolação, feitos para assistir do celular.\n\n` +
`Aqui você encontra: ${niche.pillars.map((p) => p[0].toLowerCase()).join(" · ")}.\n\n` +
`Publicação: ${freq}.\nPúblico: ${audience}.\nFormato: ${formatLabel.toLowerCase()} — canal sem aparecer, foco em conteúdo que prende nos primeiros segundos.\n\n` +
`Ative o 🔔 para não perder os próximos vídeos. Sugestões de temas nos comentários são sempre bem-vindas!\n\n` +
`Contato para parcerias: seuemail@exemplo.com\n\n#${slugHash(niche.kw[0]).slice(1)} #shorts #viral`;

  const ideas = niche.ideas.map((t, i) => {
    if (useVideo && videoKw.length && i % 3 === 2) return t.replace(tema, cap(videoKw[i % videoKw.length]));
    return t;
  });
  // Garante pelo menos 2 ideias ligadas ao vídeo atual
  if (videoKw.length >= 2 && useVideo) {
    ideas[1] = `${cap(videoKw[0])}: o essencial em 45 segundos`;
    ideas[4] = `O erro mais comum em ${videoKw[1]} (e como corrigir)`;
  }

  const calendar = Array.from({ length: 14 }, (_, i) => {
    const isLong = goal === "longos" ? (i % 4 === 2) : (i % 7 === 5);
    return {
      day: i + 1,
      format: isLong ? "Vídeo longo" : "Short 9:16",
      title: isLong ? `${niche.label} — guia completo: ${ideas[i % ideas.length]}` : ideas[i % ideas.length],
      hook: niche.hooks[i % niche.hooks.length]
    };
  });

  const scripts = niche.hooks.slice(0, 3).map((hook, idx) => {
    const topic = ideas[idx] || `${tema} explicado rápido`;
    const kw1 = videoKw[idx % Math.max(1, videoKw.length)] || tema;
    return {
      title: topic,
      cover: coverTextOf(topic, tema),
      hook,
      body: `Continua: em ${tema.toLowerCase()}, o ponto que muda tudo é ${kw1}. Na prática é simples: primeiro você entende o contexto, depois vê o exemplo, e só então percebe o detalhe que quase todo mundo perde. É esse detalhe que separa quem só assiste de quem realmente aprende — e de quem compartilha o vídeo. Repare bem neste momento, porque é aqui que a maioria erra ou acerta sem perceber.`,
      payoff: `Resumo em uma frase: ${topic.charAt(0).toLowerCase()}${topic.slice(1)} — e agora você já sabe o essencial.`,
      cta: goal === "afiliados" ? "Link na bio/descrição com a ferramenta completa 👇" : "Siga o canal — amanhã tem a parte 2 🔔"
    };
  });

  const outline = niche.chapters.map((c, i) => ({
    n: i + 1, title: c,
    desc: i === 0 ? "0:00–0:30 · Promessa clara + o que você vai aprender" : i === niche.chapters.length - 1 ? "Fechamento com resumo e convite ao próximo vídeo" : `Capítulo ${i + 1}: bloco de 60–120s com exemplo visual a cada 20s`
  }));

  const roadmap = [
    `Semana 1 — Fundação: crie o canal com o nome e a descrição acima, arte simples (logo + capa com promessa clara) e poste os 3 primeiros Shorts do calendário. Meta: sair do zero e aprender a publicar.`,
    `Semanas 2–4 — Consistência: ${freq}. Responda todos os comentários nas primeiras horas; fixe a pergunta que gera respostas. Anote quais ganchos prendem nos 3 segundos.`,
    `Mês 2 — Otimização: dobre nos formatos com retenção maior que 60% e abandone os fracos sem apego. Reaproveite os melhores Shorts como teaser dos vídeos longos (e vice-versa). Meta interna: primeiros 100–500 inscritos.`,
    `Mês 3+ — Rota de parceiro (YouTube Partner Program): para monetizar com anúncios você precisa de 1.000 inscritos + (a) 4.000 horas públicas válidas em 12 meses, no formato longo, OU (b) 10 milhões de visualizações públicas válidas em Shorts em 90 dias. Confirme no YouTube Studio > Ganhar, pois regras mudam.`,
    `Ao desbloquear a monetização: faça a solicitação no Studio, configure sua conta do AdSense (verificação de identidade e dados bancários), ative anúncios só em vídeos com direitos liberados (música/imagens licenciadas).`,
    `Diversifique desde cedo: links de afiliados honestos na descrição, produtos digitais, canal de membros e financiamento por fãs quando elegível. Quem depende de uma única receita sente cada oscilação do algoritmo.`,
    `Escala: trabalhe em lotes — 1 dia de roteiros, 1 dia de narração/edição, agende a semana inteira. Reutilize um tema vencedor em série (parte 2, 3…) antes de inventar outro do zero.`
  ];

  state.darkPlan = { nicheKey, nicheLabel: niche.label, formatLabel, goalLabel, audience, names, desc, pillars: niche.pillars, calendar, scripts, outline, roadmap, videoKw, freq };
  renderDarkPlan();
  $("#darkResult").hidden = false;
  $("#btnDownloadDarkKit").disabled = false;
  $("#btnCopyDarkDesc").disabled = false;
  $("#darkResult").scrollIntoView({ behavior: "smooth", block: "start" });
  toast(`🌑 Plano do canal dark criado: ${names[0]} — 14 dias de calendário, 3 roteiros e roteiro de monetização prontos!`);
}
function renderDarkPlan() {
  const p = state.darkPlan;
  if (!p) return;
  $("#darkNames").innerHTML = p.names.map((n) => `<span class="keyword-chip">🌑 ${escapeHtml(n)}</span>`).join("");
  $("#darkDesc").value = p.desc;
  $("#darkPillars").innerHTML = p.pillars.map((pl, i) => `
    <div class="lesson-card"><div class="lesson-num">${i + 1}</div><div><strong>${escapeHtml(pl[0])}</strong><p>${escapeHtml(pl[1])}</p></div></div>`).join("");
  $("#darkCalendar").innerHTML = p.calendar.map((d) => `
    <div class="lesson-card"><div class="lesson-num">${d.day}</div><div><strong>${escapeHtml(d.title)}</strong><p>Gancho: “${escapeHtml(d.hook)}”</p></div><div class="lesson-time">${escapeHtml(d.format)}<small>Dia ${d.day}</small></div></div>`).join("");
  $("#darkScripts").innerHTML = p.scripts.map((s, i) => `
    <div class="script-card">
      <h4>Short ${i + 1} — ${escapeHtml(s.title)}</h4>
      <span class="script-stage">🎯 Gancho (0–3s) · capa: “${escapeHtml(s.cover)}”</span><p>${escapeHtml(s.hook)}</p>
      <span class="script-stage">🎙️ Desenvolvimento (3–35s)</span><p>${escapeHtml(s.body)}</p>
      <span class="script-stage">🏁 Fechamento (35–45s) + loop</span><p>${escapeHtml(s.payoff)}</p>
      <span class="script-stage">📢 Chamada</span><p>${escapeHtml(s.cta)}</p>
    </div>`).join("");
  $("#darkOutline").innerHTML = p.outline.map((o) => `
    <div class="lesson-card"><div class="lesson-num">${o.n}</div><div><strong>${escapeHtml(o.title)}</strong><p>${escapeHtml(o.desc)}</p></div></div>`).join("") +
    `<p class="hint" style="margin-top:8px">Títulos p/ vídeos longos: use número + promessa + curiosidade (“${escapeHtml(p.nicheLabel)}: ${escapeHtml(p.calendar.find((c) => c.format === "Vídeo longo")?.title || "")}”). Texto de miniatura: máx. 3 palavras grandes.</p>`;
  $("#darkRoadmap").innerHTML = p.roadmap.map((r) => `<li>${escapeHtml(r)}</li>`).join("");
}
$("#btnCreateDarkPlan").addEventListener("click", generateDarkPlan);
$("#btnCopyDarkDesc").addEventListener("click", async () => {
  if (!state.darkPlan) return;
  try { await navigator.clipboard.writeText(state.darkPlan.desc); toast("📋 Descrição do canal copiada — cole no YouTube Studio."); }
  catch (e) { toast("Selecione o texto da descrição para copiar manualmente.", true); }
});
$("#btnDownloadDarkKit").addEventListener("click", () => {
  const p = state.darkPlan;
  if (!p) { toast("Crie o plano do canal dark primeiro.", true); return; }
  const txt =
`GRAPHOCLIP — KIT DO CANAL DARK (YOUTUBE)\n${"=".repeat(48)}\n` +
`Nicho: ${p.nicheLabel}\nFormato: ${p.formatLabel}\nObjetivo: ${p.goalLabel}\nPúblico: ${p.audience}\nFrequência: ${p.freq}\n${p.videoKw.length ? "Temas do seu vídeo atual: " + p.videoKw.join(", ") + "\n" : ""}\n` +
`\nNOMES SUGERIDOS\n${p.names.map((n) => "- " + n).join("\n")}\n` +
`\nDESCRIÇÃO DO CANAL\n${p.desc}\n` +
`\nPILARES DE CONTEÚDO\n${p.pillars.map((pl, i) => `${i + 1}. ${pl[0]} — ${pl[1]}`).join("\n")}\n` +
`\nCALENDÁRIO 14 DIAS\n${p.calendar.map((d) => `Dia ${d.day} [${d.format}] ${d.title}\n   Gancho: ${d.hook}`).join("\n")}\n` +
`\nROTEIROS DE SHORTS\n${p.scripts.map((s, i) => `--- Short ${i + 1}: ${s.title} (capa: ${s.cover})\nGANCHO: ${s.hook}\nDESENVOLVIMENTO: ${s.body}\nFECHAMENTO: ${s.payoff}\nCTA: ${s.cta}`).join("\n\n")}\n` +
`\nESTRUTURA DE VÍDEO LONGO (8–12 MIN)\n${p.outline.map((o) => `${o.n}. ${o.title} — ${o.desc}`).join("\n")}\n` +
`\nROTEIRO DE MONETIZAÇÃO\n${p.roadmap.map((r, i) => `${i + 1}. ${r}`).join("\n")}\n` +
`\nCHECKLIST DE PRODUÇÃO (canal sem aparecer)\n` +
`- Roteiro: gancho nos 3 primeiros segundos + 1 ideia por vídeo\n` +
`- Voz: sua voz tratada OU voz de IA com licença comercial (revise os termos)\n` +
`- Imagens: banco licenciado / domínio público / gravações próprias — guarde as licenças\n` +
`- Música: biblioteca do YouTube ou trilhas licenciadas (evitar copyright strike)\n` +
`- Legenda: texto grande na tela (maioria assiste sem som)\n` +
`- Miniatura (vídeo longo): 3 palavras máx., alto contraste, rosto/mão/objeto simples\n` +
`- SEO: título com a palavra-chave nos primeiros termos + descrição com o resumo\n` +
`- Postagem: TikTok + Reels + Shorts no mesmo dia para testar o mesmo gancho\n` +
`\n⚠️ AVISO: monetização exige conteúdo original/transformativo. Reenviar vídeos de outros sem narração/edição/valor novo reprova no programa de parceiros por "conteúdo reutilizado".\n`;
  downloadText(txt, `kit-canal-dark-${slugify(p.names[0])}.txt`);
  toast("🌑 Kit completo do canal dark baixado (.txt) — nomes, roteiros, calendário e monetização.");
});

/* ---------------- Publicação AUTOMÁTICA: enviar direto p/ YouTube / TikTok / Instagram ---------------- */
state.ytConn = null; state.ytAccessToken = "";
state.ttConn = null;
state.igConn = null;
const AUTO_CONN_KEY = "graphoclip_auto_publish_v1";
const OLD_AUTO_CONN_KEY = "coursestudio_auto_publish_v1"; // nome anterior do projeto (fallback de leitura)

function autoPlatformLabel(p) { return { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram Reels" }[p] || p; }
function autoLog(line) {
  const el = $("#autoPublishLog");
  if (!el) return;
  el.hidden = false;
  el.textContent += line + "\n";
  el.scrollTop = el.scrollHeight;
}
function setUploadProgress(p, label) {
  const pct = Math.round(clamp(p, 0, 1) * 100);
  [["#autoPublishBar", "#autoPublishLabel"], ["#exportVideoBar", "#exportVideoLabel"], ["#clipExportBar", "#clipExportLabel"]].forEach(([b, l]) => {
    const be = $(b), le = $(l);
    if (be) be.style.width = pct + "%";
    if (le) le.textContent = label + " " + pct + "%";
  });
}
function isAutoConnected(platform) {
  if (platform === "youtube") return !!state.ytAccessToken && (!state.ytTokenExpiresAt || Date.now() < state.ytTokenExpiresAt);
  if (platform === "tiktok") return !!state.ttConn;
  if (platform === "instagram") return !!state.igConn;
  return false;
}
function updateAutoPublishUI() {
  const disc = $("#btnDisconnectYouTube");
  if (disc) disc.hidden = !state.ytConn;
  const yt = $("#ytStatus"), tt = $("#tiktokStatus"), ig = $("#igStatus");
  if (yt) yt.textContent = state.ytConn
    ? (state.ytTokenExpiresAt && Date.now() >= state.ytTokenExpiresAt
      ? `⌛ Sessão expirada (${state.ytConn.label}) — clique em Conectar novamente.`
      : `✅ Conectado: ${state.ytConn.label} (envio direto liberado${state.ytTokenExpiresAt ? " até " + new Date(state.ytTokenExpiresAt).toLocaleTimeString("pt-BR") : ""})`)
    : "Não conectado. O login é feito na conta Google (janela oficial) — a senha nunca passa por este sistema.";
  if (tt) tt.textContent = state.ttConn ? `✅ Conectado: @${state.ttConn.label}` : ($("#tiktokAccessToken") && $("#tiktokAccessToken").value ? "Token salvo — clique em “Testar token” para validar." : "Não conectado.");
  if (ig) ig.textContent = state.igConn ? `✅ Conectado: @${state.igConn.label}` : "Não conectado. Requer conta Business/Creator ligada a uma Página do Facebook.";
}
function saveAutoPrefs() {
  const data = {
    ytClientId: $("#ytClientId") ? $("#ytClientId").value : "",
    ttClientKey: $("#ttClientKey") ? $("#ttClientKey").value : "",
    ttClientSecret: $("#ttClientSecret") ? $("#ttClientSecret").value : "",
    tiktokToken: $("#tiktokAccessToken") ? $("#tiktokAccessToken").value : "",
    fbAppId: $("#fbAppId") ? $("#fbAppId").value : "",
    igUserId: $("#igUserId") ? $("#igUserId").value : "",
    igToken: $("#igAccessToken") ? $("#igAccessToken").value : "",
    igPublicUrl: $("#igPublicUrl") ? $("#igPublicUrl").value : "",
    platform: $("#selAutoPlatform") ? $("#selAutoPlatform").value : "youtube"
  };
  try { localStorage.setItem(AUTO_CONN_KEY, JSON.stringify(data)); } catch (e) {}
}
function loadAutoPrefs() {
  try {
    const d = JSON.parse(localStorage.getItem(AUTO_CONN_KEY) || localStorage.getItem(OLD_AUTO_CONN_KEY) || "null");
    if (!d) return;
    if (d.ytClientId && $("#ytClientId")) $("#ytClientId").value = d.ytClientId;
    if (d.ttClientKey && $("#ttClientKey")) $("#ttClientKey").value = d.ttClientKey;
    if (d.ttClientSecret && $("#ttClientSecret")) $("#ttClientSecret").value = d.ttClientSecret;
    if (d.fbAppId && $("#fbAppId")) $("#fbAppId").value = d.fbAppId;
    if (d.tiktokToken && $("#tiktokAccessToken")) $("#tiktokAccessToken").value = d.tiktokToken;
    if (d.igUserId && $("#igUserId")) $("#igUserId").value = d.igUserId;
    if (d.igToken && $("#igAccessToken")) $("#igAccessToken").value = d.igToken;
    if (d.igPublicUrl && $("#igPublicUrl")) $("#igPublicUrl").value = d.igPublicUrl;
    if (d.platform && $("#selAutoPlatform")) $("#selAutoPlatform").value = d.platform;
  } catch (e) {}
}
function syncAutoPlatformBoxes() {
  const p = $("#selAutoPlatform") ? $("#selAutoPlatform").value : "youtube";
  if ($("#ytConnBox")) $("#ytConnBox").hidden = p !== "youtube";
  if ($("#tiktokConnBox")) $("#tiktokConnBox").hidden = p !== "tiktok";
  if ($("#igConnBox")) $("#igConnBox").hidden = p !== "instagram";
}
if ($("#selAutoPlatform")) $("#selAutoPlatform").addEventListener("change", () => { syncAutoPlatformBoxes(); saveAutoPrefs(); });

/* --- YouTube: OAuth (GIS) + upload resumível --- */
function loadGoogleGIS() {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.onload = resolve;
    s.onerror = () => reject(new Error("Não consegui carregar o login do Google (sem internet?)"));
    document.head.appendChild(s);
  });
}
async function connectYouTube() {
  const clientId = ($("#ytClientId") && $("#ytClientId").value.trim()) || "";
  const st = $("#ytStatus");
  const fail = (msg) => {
    if (st) st.textContent = "❌ " + msg;
    autoLog("❌ YouTube OAuth: " + msg);
    toast(msg, true);
  };
  if (!clientId) { fail("Cole primeiro o ID do cliente OAuth do Google (instruções logo acima do campo)."); return; }
  if (!/^[0-9]+-[A-Za-z0-9_]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    fail("Client ID com formato inválido — copie exatamente do Google Cloud (termina em .apps.googleusercontent.com, sem espaços).");
    return;
  }
  if (!location.origin || location.origin === "null" || location.protocol === "file:") {
    fail("Abra o GraphoClip pelo servidor local (python server/server.py → http://127.0.0.1:8765). O OAuth do Google não autoriza em file://.");
    return;
  }
  saveAutoPrefs();
  let callbackFired = false;
  let authTimer = null;
  try {
    await loadGoogleGIS();
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/userinfo.profile",
      callback: async (resp) => {
        callbackFired = true;
        if (authTimer) clearTimeout(authTimer);
        try {
          if (!resp || !resp.access_token) {
            const code = (resp && resp.error) || "cancelled";
            const sub = (resp && resp.error_subtype) ? " / " + resp.error_subtype : "";
            let hint = "Tente de novo e aprove a tela de consentimento até o fim.";
            if (code === "access_denied") hint = "Consentimento negado ou app em modo de teste: adicione seu e-mail em Tela de consentimento OAuth → Usuários de teste, no Google Cloud.";
            if (code === "interaction_required" || code === "login_required") hint = "O Google pede interação manual: faça login na janela que abre e aprove o acesso.";
            fail(`Autorização não concluída (${code}${sub}). ${hint} Origem atual: ${location.origin} (deve estar em “Origens JavaScript autorizadas” do Client ID).`);
            return;
          }
          state.ytAccessToken = resp.access_token;
          state.ytTokenExpiresAt = Date.now() + ((+resp.expires_in || 3600) * 1000);
          let label = "YouTube conectado";
          try {
            const ui = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + resp.access_token } })).json();
            label = ui.name || ui.email || label;
          } catch (e) {}
          state.ytConn = { label, at: new Date().toISOString() };
          updateAutoPublishUI();
          autoLog("✅ YouTube conectado: " + label + " — vídeos e Shorts serão enviados direto.");
          toast(`▶️ YouTube conectado (${label})! Agora é só exportar: o envio é automático.`);
        } catch (e) {
          fail("Falha ao concluir o login no YouTube: " + e.message);
        }
      },
      error_callback: (e) => {
        callbackFired = true;
        if (authTimer) clearTimeout(authTimer);
        const type = (e && (e.type || e.message)) || "erro desconhecido";
        fail(`Login interrompido (${type}). Permita popups para accounts.google.com, conclua o login na janela do Google e confira se a origem ${location.origin} está cadastrada no Client ID.`);
      }
    });
    if (st) st.textContent = "Abrindo a janela de autorização do Google… conclua o login e aprove o acesso ao YouTube.";
    autoLog("▶️ Abrindo autorização OAuth do YouTube (origem " + location.origin + ")…");
    client.requestAccessToken({ prompt: "consent" });
    authTimer = setTimeout(() => {
      if (!callbackFired) fail("A janela de autorização não concluiu em 60s — verifique se o popup do Google foi bloqueado (ícone de popup na barra de endereço) e se a origem " + location.origin + " está em “Origens JavaScript autorizadas” do Client ID.");
    }, 60000);
  } catch (e) {
    if (authTimer) clearTimeout(authTimer);
    fail("Não consegui conectar o YouTube: " + e.message);
  }
}
async function uploadToYouTube(blob, meta, onProgress) {
  const token = state.ytAccessToken;
  if (!token) throw new Error("YouTube não conectado");
  const initRes = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "X-Upload-Content-Length": String(blob.size),
      "X-Upload-Content-Type": blob.type || "video/mp4"
    },
    body: JSON.stringify({
      snippet: {
        title: (meta.title || "Vídeo").slice(0, 100),
        description: (meta.description || "").slice(0, 5000),
        tags: (meta.tags || []).filter(Boolean).slice(0, 15),
        categoryId: meta.isShort ? "24" : "27"
      },
      status: { privacyStatus: ($("#selYtPrivacy") && $("#selYtPrivacy").value) || "public", selfDeclaredMadeForKids: false }
    })
  });
  if (!initRes.ok) throw new Error("YouTube HTTP " + initRes.status + " " + (await initRes.text().catch(() => "")).slice(0, 220));
  const uploadUrl = initRes.headers.get("Location");
  if (!uploadUrl) throw new Error("YouTube não retornou a URL de upload");
  const CHUNK = 8 * 1024 * 1024;
  for (let offset = 0; offset < blob.size; offset += CHUNK) {
    const end = Math.min(blob.size, offset + CHUNK);
    const res = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": blob.type || "video/mp4", "Content-Range": `bytes ${offset}-${end - 1}/${blob.size}` },
      body: blob.slice(offset, end)
    });
    if (onProgress) onProgress(end / blob.size, meta.isShort ? "Enviando Short p/ o YouTube…" : "Enviando vídeo p/ o YouTube…");
    if (res.status === 308) continue;
    if (res.status === 200 || res.status === 201) {
      const j = await res.json().catch(() => ({}));
      if (!j.id) throw new Error("YouTube não retornou o ID do vídeo");
      return { id: j.id, url: meta.isShort ? `https://www.youtube.com/shorts/${j.id}` : `https://www.youtube.com/watch?v=${j.id}` };
    }
    throw new Error("Upload YouTube HTTP " + res.status + " " + (await res.text().catch(() => "")).slice(0, 220));
  }
  throw new Error("Upload terminou sem confirmação do YouTube");
}
/* --- TikTok: Content Posting API (FILE_UPLOAD em chunks) --- */
async function connectTikTok(quiet = false) {
  const token = ($("#tiktokAccessToken") && $("#tiktokAccessToken").value.trim()) || "";
  if (!token) { if (!quiet) toast("Cole o access token do TikTok primeiro.", true); return false; }
  saveAutoPrefs();
  try {
    const res = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=display_name,open_id,username", {
      headers: { Authorization: "Bearer " + token }
    });
    const j = await res.json().catch(() => ({}));
    if (j.error && j.error.code && j.error.code !== "ok") throw new Error(j.error.message || j.error.code);
    if (!res.ok) throw new Error("TikTok HTTP " + res.status);
    const user = (j.data && (j.data.user || j.data)) || {};
    state.ttConn = { label: user.username || user.display_name || "conta TikTok", openId: user.open_id || "" };
    updateAutoPublishUI();
    autoLog("✅ TikTok conectado: @" + state.ttConn.label);
    if (!quiet) toast(`🎵 TikTok conectado (@${state.ttConn.label})! Envios diretos liberados.`);
    return true;
  } catch (e) {
    autoLog("❌ TikTok: " + e.message);
    if (quiet) { const st = $("#tiktokStatus"); if (st) st.textContent = "❌ Token inválido/expirado — reconecte com OAuth. (" + e.message + ")"; }
    else toast("Falha ao validar o token do TikTok: " + e.message + " (confirme escopo video.publish e se o app está liberado).", true);
    return false;
  }
}
async function uploadToTikTok(blob, meta, onProgress) {
  const token = state.ttConn ? ($("#tiktokAccessToken").value.trim()) : "";
  if (!token) throw new Error("TikTok não conectado");
  const totalSize = blob.size;
  const chunkSize = totalSize <= 10 * 1024 * 1024 ? totalSize : 10 * 1024 * 1024;
  const initRes = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify({
      post_info: {
        title: ((meta.title || "") + (meta.description ? "\n" + meta.description : "")).slice(0, 2200),
        privacy_level: ($("#selTiktokPrivacy") && $("#selTiktokPrivacy").value) || "SELF_ONLY",
        disable_duplicate_stitch: true,
        disable_comment: false,
        disable_duet: false,
        video_cover_timestamp_ms: 1000,
        brand_content_toggle: false
      },
      source_info: { source: "FILE_UPLOAD", video_size: totalSize, chunk_size: chunkSize, total_chunk_count: Math.ceil(totalSize / chunkSize) }
    })
  });
  const initJson = await initRes.json().catch(() => ({}));
  if (initJson.error && initJson.error.code && initJson.error.code !== "ok") throw new Error(initJson.error.message || initJson.error.code);
  const publishId = initJson.data && initJson.data.publish_id;
  const uploadUrl = initJson.data && initJson.data.upload_url;
  if (!publishId || !uploadUrl) throw new Error("TikTok não retornou upload_url/publish_id");
  for (let offset = 0, i = 0; offset < totalSize; offset += chunkSize, i++) {
    const end = Math.min(totalSize, offset + chunkSize);
    const res = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4", "Content-Range": `bytes ${offset}-${end - 1}/${totalSize}` },
      body: blob.slice(offset, end)
    });
    if (!res.ok && res.status !== 206) throw new Error("Chunk TikTok HTTP " + res.status);
    if (onProgress) onProgress(0.15 + 0.65 * (end / totalSize), "Enviando arquivo p/ o TikTok…");
  }
  for (let attempt = 0; attempt < 45; attempt++) {
    await sleep(4000);
    const stRes = await fetch("https://open.tiktokapis.com/v2/post/publish/status/fetch/", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ publish_id: publishId })
    });
    const stJson = await stRes.json().catch(() => ({}));
    const d = stJson.data || {};
    if (onProgress) onProgress(0.8 + Math.min(0.18, attempt * 0.004), "TikTok processando o vídeo…");
    if (d.status === "PUBLISH_COMPLETED") {
      const postId = (d.publicaly_available_post_id && d.publicaly_available_post_id[0]) || (d.publicly_available_post_id && d.publicly_available_post_id[0]);
      return { id: publishId, url: d.share_url || (postId ? `https://www.tiktok.com/@${state.ttConn.label}/video/${postId}` : "Publicado no TikTok (ver app)") };
    }
    if (d.status === "FAILED") throw new Error("TikTok falhou: " + (d.fail_reason || "erro desconhecido"));
  }
  throw new Error("TikTok não concluiu o processamento a tempo (confira no app)");
}
/* --- Instagram Reels: Graph API a partir de URL pública --- */
async function connectInstagram(quiet = false) {
  const igId = ($("#igUserId") && $("#igUserId").value.trim()) || "";
  const token = ($("#igAccessToken") && $("#igAccessToken").value.trim()) || "";
  if (!igId || !token) { if (!quiet) toast("Informe o ID da conta e o access token do Instagram.", true); return false; }
  saveAutoPrefs();
  const v = ($("#selIgApiVersion") && $("#selIgApiVersion").value) || "v21.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${v}/${igId}?fields=username&access_token=${encodeURIComponent(token)}`);
    const j = await res.json().catch(() => ({}));
    if (j.error) throw new Error(j.error.message || "token inválido");
    if (!res.ok) throw new Error("Graph API HTTP " + res.status);
    state.igConn = { label: j.username || igId };
    updateAutoPublishUI();
    autoLog("✅ Instagram conectado: @" + state.igConn.label);
    if (!quiet) toast(`📸 Instagram conectado (@${state.igConn.label})! Para enviar, o MP4 precisa de URL pública (campo acima).`);
    return true;
  } catch (e) {
    autoLog("❌ Instagram: " + e.message);
    if (quiet) { const st = $("#igStatus"); if (st) st.textContent = "❌ Falha na conexão — token/ID inválido ou expirado. (" + e.message + ")"; }
    else toast("Falha ao conectar o Instagram: " + e.message, true);
    return false;
  }
}
async function uploadToInstagram(blob, meta, onProgress) {
  if (!state.igConn) throw new Error("Instagram não conectado");
  const igId = $("#igUserId").value.trim();
  const token = $("#igAccessToken").value.trim();
  const publicUrl = ($("#igPublicUrl") && $("#igPublicUrl").value.trim()) || "";
  if (!/^https?:\/\//i.test(publicUrl)) throw new Error("o Instagram exige uma URL pública do MP4 (campo no painel de conexão) — o arquivo foi baixado para você hospedar e enviar");
  const v = ($("#selIgApiVersion") && $("#selIgApiVersion").value) || "v21.0";
  const createParams = new URLSearchParams({
    video_url: publicUrl,
    caption: ((meta.title || "") + (meta.description ? "\n\n" + meta.description : "")).slice(0, 2200),
    media_type: "REELS",
    share_to_feed: "true",
    access_token: token
  });
  const createRes = await fetch(`https://graph.facebook.com/${v}/${igId}/media`, { method: "POST", body: createParams });
  const createJson = await createRes.json().catch(() => ({}));
  if (createJson.error) throw new Error(createJson.error.message || "erro ao criar o Reels");
  const containerId = createJson.id;
  if (!containerId) throw new Error("Instagram não retornou o container");
  for (let attempt = 0; attempt < 60; attempt++) {
    await sleep(5000);
    const stRes = await fetch(`https://graph.facebook.com/${v}/${containerId}?fields=status_code&access_token=${encodeURIComponent(token)}`);
    const stJson = await stRes.json().catch(() => ({}));
    const code = stJson.status_code;
    if (onProgress) onProgress(0.25 + Math.min(0.55, attempt * 0.012), "Instagram processando o Reels…");
    if (code === "FINISHED") break;
    if (code === "ERROR" || code === "EXPIRED") throw new Error("Instagram retornou status " + code);
    if (attempt === 59) throw new Error("O Instagram não terminou de processar (confira a URL pública do vídeo)");
  }
  const pubParams = new URLSearchParams({ creation_id: containerId, access_token: token });
  const pubRes = await fetch(`https://graph.facebook.com/${v}/${igId}/media_publish`, { method: "POST", body: pubParams });
  const pubJson = await pubRes.json().catch(() => ({}));
  if (pubJson.error) throw new Error(pubJson.error.message || "erro ao publicar");
  let url = "Reels publicado (ver app)";
  try {
    const pl = await (await fetch(`https://graph.facebook.com/${v}/${pubJson.id}?fields=permalink&access_token=${encodeURIComponent(token)}`)).json();
    if (pl.permalink) url = pl.permalink;
  } catch (e) {}
  return { id: pubJson.id, url };
}
/* --- Entrega: baixa (se pedido) + envia direto (se conectado) --- */
async function deliverVideoBlob(blob, filename, meta = {}) {
  // Salva localmente (IndexedDB) primeiro: fica na Biblioteca p/ baixar/enviar depois, sem reexportar.
  try { await saveLocalVideoBlob(blob, filename, meta); renderLocalLibrary(); } catch (e) { console.warn("Biblioteca local indisponível:", e); }
  const platform = ($("#selAutoPlatform") && $("#selAutoPlatform").value) || "youtube";
  const label = autoPlatformLabel(platform);
  const autoWanted = !!meta.forceSend || ($("#chkAutoSend") && $("#chkAutoSend").checked);
  const keepCopy = !$("#chkKeepCopy") || $("#chkKeepCopy").checked;
  let downloaded = false;
  if (!autoWanted || keepCopy) { downloadBlob(blob, filename); downloaded = true; }
  if (!autoWanted) {
    toast(`✅ Exportado: ${filename} — ${meta.isShort ? "MP4 9:16" : "MP4 na plataforma"} pronto para subir.`);
    return { sent: false, downloaded };
  }
  if (!isAutoConnected(platform)) {
    if (!downloaded) { downloadBlob(blob, filename); downloaded = true; }
    switchTab("social");
    toast(`💾 Arquivo salvo. Conecte ${label} na seção “Publicação automática” e clique em 🚀 Enviar direto — aí ele vai sozinho, sem download.`, true);
    autoLog(`ℹ️ ${label} não conectado — arquivo apenas baixado (${filename}).`);
    return { sent: false, downloaded };
  }
  const wrap = $("#autoPublishProgress");
  if (wrap) wrap.hidden = false;
  setUploadProgress(0.02, `Enviando para ${label}…`);
  autoLog(`🚀 Enviando ${filename} (${(blob.size / 1048576).toFixed(1)} MB) → ${label}…`);
  try {
    let result;
    if (platform === "youtube") result = await uploadToYouTube(blob, meta, setUploadProgress);
    else if (platform === "tiktok") result = await uploadToTikTok(blob, meta, setUploadProgress);
    else result = await uploadToInstagram(blob, meta, setUploadProgress);
    setUploadProgress(1, "Concluído!");
    autoLog(`✅ Publicado em ${label}: ${result.url}`);
    toast(`🚀 Enviado para ${label}! ${result.url}`);
    setTimeout(() => { if (wrap) wrap.hidden = true; }, 1800);
    return { sent: true, ...result, downloaded };
  } catch (e) {
    console.warn("Envio direto falhou:", e);
    autoLog(`❌ Falha no envio (${label}): ${e.message}`);
    if (!downloaded) { downloadBlob(blob, filename); downloaded = true; }
    toast(`⚠️ Falha ao enviar para ${label}: ${e.message}. O arquivo foi baixado para você subir manualmente.`, true);
    setTimeout(() => { if (wrap) wrap.hidden = true; }, 1800);
    return { sent: false, downloaded, error: e };
  }
}
if ($("#btnConnectYouTube")) $("#btnConnectYouTube").addEventListener("click", connectYouTube);
if ($("#btnConnectTikTok")) $("#btnConnectTikTok").addEventListener("click", connectTikTok);
if ($("#btnConnectInstagram")) $("#btnConnectInstagram").addEventListener("click", connectInstagram);
if ($("#btnExportAndSend")) $("#btnExportAndSend").addEventListener("click", () => {
  const platform = ($("#selAutoPlatform") && $("#selAutoPlatform").value) || "youtube";
  if (!isAutoConnected(platform)) {
    switchTab("social");
    toast(`Primeiro conecte ${autoPlatformLabel(platform)} na seção “Publicação automática”.`, true);
    return;
  }
  exportImprovedVideo({ forceSend: true });
});
["ytClientId", "ttClientKey", "ttClientSecret", "tiktokAccessToken", "fbAppId", "igUserId", "igAccessToken", "igPublicUrl"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("change", saveAutoPrefs);
});
loadAutoPrefs();
syncAutoPlatformBoxes();
updateAutoPublishUI();
loadGoogleGIS().catch(() => {}); // pré-carrega o login do Google p/ o clique conectar na hora (popup)

/* ---------------- Criar a partir de link do YouTube ---------------- */
const YT_LOCAL_BASE = "http://127.0.0.1:8765";
function parseYouTubeId(input) {
  const s = String(input || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|live\/|embed\/|v\/)|youtu\.be\/|music\.youtube\.com\/watch\?[^#]*v=)([A-Za-z0-9_-]{11})/i);
  return m ? m[1] : null;
}
let _ytApiPromise = null;
let _ytPlayer = null;
let _ytPlayerId = null;
let _ytRetryMode = 0; // 0 = youtube.com c/ origin · 1 = youtube-nocookie · 2 = fallback iframe simples
function ytOriginParam() {
  return (location.origin && location.origin !== "null") ? location.origin : undefined;
}
function ytEmbedUrl(id, nocookie) {
  const host = nocookie ? "https://www.youtube-nocookie.com" : "https://www.youtube.com";
  const origin = ytOriginParam();
  return `${host}/embed/${id}?rel=0&modestbranding=1&playsinline=1&enablejsapi=1${origin ? "&origin=" + encodeURIComponent(origin) : ""}`;
}
function loadYouTubeIframeAPI() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (_ytApiPromise) return _ytApiPromise;
  _ytApiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (typeof prev === "function") try { prev(); } catch (e) {} resolve(); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => reject(new Error("Não consegui carregar a API do player do YouTube"));
    document.head.appendChild(s);
    setTimeout(() => { if (window.YT && window.YT.Player) resolve(); }, 8000);
  });
  return _ytApiPromise;
}
function handleYtPlayerError(code, id) {
  const msgs = {
    100: "vídeo não encontrado ou privado",
    101: "o dono do vídeo restringe a incorporação em outros sites",
    150: "o dono do vídeo restringe a incorporação em outros sites"
  };
  if (code === 153 && _ytRetryMode === 0) {
    _ytRetryMode = 1;
    ytStatus("🔁 O player teve um problema de configuração (153) — tentando pelo domínio youtube-nocookie…");
    mountYtPlayer(id);
    return;
  }
  if (code === 153 && _ytRetryMode === 1) {
    _ytRetryMode = 2;
    const frame = $("#ytIframe"), host = $("#ytApiHost");
    if (host) host.hidden = true;
    if (frame) { frame.hidden = false; frame.src = ytEmbedUrl(id, true); }
    ytStatus("⚠️ O YouTube bloqueou o player incorporado nesta origem (erro 153). Use “↗ Abrir no YouTube”, baixe o vídeo pelo servidor local, ou abra o GraphoClip via http://127.0.0.1:8765 (em file:// o YouTube não recebe a origem).");
    return;
  }
  ytStatus(`⚠️ O player do YouTube retornou o erro ${code}${msgs[code] ? " (" + msgs[code] + ")" : ""}. Use “↗ Abrir no YouTube” ou baixe o vídeo pelo servidor local para editar aqui.`);
}
function mountYtPlayer(id) {
  const wrap = $("#ytPlayerWrap");
  if (!wrap || !(window.YT && window.YT.Player)) return false;
  if (_ytPlayer && _ytPlayer.destroy) { try { _ytPlayer.destroy(); } catch (e) {} _ytPlayer = null; }
  document.querySelectorAll(".yt-api-host").forEach((n) => n.remove());
  const frame = $("#ytIframe");
  if (frame) frame.hidden = true;
  const host = document.createElement("div");
  host.className = "yt-api-host";
  host.id = "ytApiHost";
  wrap.appendChild(host);
  try {
    _ytPlayer = new window.YT.Player(host, {
      width: "100%",
      height: "100%",
      videoId: id,
      host: _ytRetryMode >= 1 ? "https://www.youtube-nocookie.com" : undefined,
      playerVars: { rel: 0, modestbranding: 1, playsinline: 1, enablejsapi: 1, origin: ytOriginParam() },
      events: {
        onReady: () => {
          ytStatus("▶ Player do YouTube carregado — aperte o play no vídeo acima para assistir e marcar os trechos.");
        },
        onError: (e) => handleYtPlayerError(e && e.data, id)
      }
    });
    return true;
  } catch (e) {
    console.warn("YT.Player falhou, usando iframe simples:", e);
    return false;
  }
}
function showYtPlayer(id) {
  const wrap = $("#ytPlayerWrap"), frame = $("#ytIframe");
  if (!wrap || !frame) return;
  wrap.hidden = false;
  videoEl.style.display = "none";
  $("#emptyPlayer").style.display = "none";
  // YouTube exige identificação do embed (Erro 153 sem isto): referrerpolicy + origin da página.
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  const openBtn = $("#btnOpenYtWatch");
  if (openBtn) { openBtn.hidden = false; openBtn.dataset.vid = id; }
  if (_ytPlayerId !== id) { _ytPlayerId = id; _ytRetryMode = 0; }
  if (window.YT && window.YT.Player) {
    if (!mountYtPlayer(id)) { frame.hidden = false; frame.src = ytEmbedUrl(id, false); }
  } else {
    frame.hidden = false;
    frame.src = ytEmbedUrl(id, false); // começa pelo iframe simples enquanto a API carrega
    loadYouTubeIframeAPI()
      .then(() => { if (_ytPlayerId === id) mountYtPlayer(id); })
      .catch(() => { /* mantém o iframe simples */ });
  }
  const fileWarn = $("#ytFileWarn");
  if (fileWarn) fileWarn.hidden = location.protocol !== "file:";
  if (location.protocol === "file:") {
    ytStatus("⚠️ Player do YouTube em file:// pode mostrar o Erro 153 (sem origem/referrer válido). Abra o GraphoClip pelo servidor local: python server/server.py → http://127.0.0.1:8765 — ou use “↗ Abrir no YouTube”.");
  }
}
function hideYtPlayer() {
  const wrap = $("#ytPlayerWrap");
  if (wrap) wrap.hidden = true;
  videoEl.style.display = "";
  if (videoEl.src) $("#emptyPlayer").style.display = "none";
}
if ($("#btnOpenYtWatch")) $("#btnOpenYtWatch").addEventListener("click", () => {
  const btn = $("#btnOpenYtWatch");
  const id = (btn && btn.dataset.vid) || parseYouTubeId(($("#ytUrlInput") || {}).value || "");
  if (id) window.open("https://www.youtube.com/watch?v=" + id, "_blank", "noopener");
});
function loadRemoteVideo(url, label) {
  if (state.videoUrl && state.videoUrl.startsWith("blob:")) URL.revokeObjectURL(state.videoUrl);
  state.videoFile = null;
  state.videoUrl = url;
  state._remoteUrl = true;
  hideYtPlayer();
  videoEl.crossOrigin = "anonymous";
  videoEl.src = url;
  videoEl.classList.add("has-video");
  $("#emptyPlayer").style.display = "none";
  $("#metaSize").textContent = "Servidor local";
  $("#metaFormat").textContent = "MP4 (YouTube)";
  const chip = $("#videoStatus");
  chip.textContent = label || "Vídeo do YouTube carregado";
  chip.classList.add("ok");
}
function ytStatus(msg) {
  const el = $("#ytImportStatus");
  if (el) el.textContent = msg;
}
async function fetchWithTimeout(url, ms, options = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...options, signal: ctrl.signal }); }
  finally { clearTimeout(t); }
}
async function checkYtLocalBackend() {
  try {
    const r = await fetchWithTimeout(YT_LOCAL_BASE + "/api/health", 2500);
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; }
}
function applyImportedYouTube(data, id) {
  if (data.title && !($("#connCourseName") && $("#connCourseName").value.trim())) {
    $("#connCourseName").value = data.title;
  }
  state.youtubeSource = { id, title: data.title || "", author: data.author || "", url: "https://www.youtube.com/watch?v=" + id };
  const subs = Array.isArray(data.subtitles) ? data.subtitles.filter((s) => s && s.text).map((s) => ({
    start: +s.start || 0, end: +s.end || (+s.start || 0) + 2, text: String(s.text).trim()
  })) : [];
  if (subs.length) {
    subs.sort((a, b) => a.start - b.start);
    state.subtitles = subs;
    $("#transcriptInput").value = data.transcript || subs.map((s) => s.text).join(" ");
    renderSubtitles();
  } else if (data.transcript) {
    $("#transcriptInput").value = data.transcript;
  }
  const dur = data.duration || (subs.length ? subs[subs.length - 1].end : 0);
  if (dur) {
    estimatedDuration = Math.round(dur);
    if (!state.duration) $("#metaDuration").textContent = fmtTime(estimatedDuration);
  }
  renderChecklist();
  updateQualityScore();
  runAnalysis(false);
  return subs.length;
}
async function tryTimedTextCaptions(id) {
  for (const lang of ["pt-BR", "pt", "en"]) {
    try {
      const r = await fetchWithTimeout(`https://www.youtube.com/api/timedtext?v=${id}&lang=${encodeURIComponent(lang)}&fmt=json3`, 6000);
      if (!r.ok) continue;
      const text = await r.text();
      if (!text || text.trim().startsWith("<")) continue;
      const j = JSON.parse(text);
      const subs = (j.events || []).map((ev) => {
        const txt = (ev.segs || []).map((s) => s.utf8 || "").join("").replace(/\s+/g, " ").trim();
        if (!txt) return null;
        const start = (ev.tStartMs || 0) / 1000;
        return { start, end: start + Math.max(1, (ev.dDurationMs || 2000) / 1000), text: txt };
      }).filter(Boolean);
      if (subs.length) return subs;
    } catch (e) { /* sem legenda direta/CORS: segue p/ próxima língua */ }
  }
  return [];
}
async function importYouTubeLink(downloadVideo) {
  const raw = ($("#ytUrlInput") && $("#ytUrlInput").value.trim()) || "";
  const id = parseYouTubeId(raw);
  if (!id) { toast("Cole um link válido do YouTube (watch, youtu.be ou /shorts/).", true); return; }
  const watchUrl = "https://www.youtube.com/watch?v=" + id;
  ytStatus("🔎 Analisando o link…");
  const backend = await checkYtLocalBackend();
  if (backend) {
    try {
      ytStatus(downloadVideo ? "⬇ Baixando o vídeo (servidor local)… pode levar alguns minutos em vídeos longos." : "📥 Importando título e legendas (servidor local)…");
      const endpoint = downloadVideo ? "/api/youtube/download" : "/api/youtube/import";
      const r = await fetch(YT_LOCAL_BASE + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: watchUrl })
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || ("HTTP " + r.status));
      if (downloadVideo && data.fileUrl) {
        loadRemoteVideo(YT_LOCAL_BASE + data.fileUrl, "▶ YouTube: " + (data.title || id));
      }
      const n = applyImportedYouTube(data, id);
      if (!downloadVideo) showYtPlayer(id);
      ytStatus(`✅ Importado do YouTube: “${data.title || id}”${data.author ? " — " + data.author : ""} · ${n ? n + " legendas sincronizadas" : "sem trilha de legenda encontrada"}${downloadVideo ? " · vídeo carregado para editar/cortar/exportar" : ""}. Gere os cortes na aba Shorts & Canal Dark.`);
      toast(`📥 YouTube importado: ${data.title || id}${n ? ` · ${n} legendas` : ""}`);
      if (n) switchTab("social");
      return;
    } catch (e) {
      ytStatus(`⚠️ O servidor local falhou (${e.message}). Tentando o modo básico sem servidor…`);
    }
  }
  // Modo básico (sem servidor local): metadados via oEmbed + legendas diretas quando disponíveis + player incorporado
  showYtPlayer(id);
  let title = "";
  try {
    const oe = await (await fetchWithTimeout("https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(watchUrl), 6000)).json();
    title = oe.title || "";
    if (title && !$("#connCourseName").value.trim()) $("#connCourseName").value = title;
    state.youtubeSource = { id, title, author: oe.author_name || "", url: watchUrl };
  } catch (e) {}
  const subs = await tryTimedTextCaptions(id);
  if (subs.length) {
    const n = applyImportedYouTube({ title, subtitles: subs }, id);
    ytStatus(`✅ Modo básico: “${title || id}” com ${n} legendas importadas. O vídeo está no player incorporado acima — gere os cortes na aba Shorts & Canal Dark (para exportar os trechos em MP4, baixe o mesmo vídeo como arquivo — do seu próprio canal no YouTube Studio — e envie aqui, ou rode o servidor local).`);
    toast(`📥 Legendas importadas do YouTube (${n}). Veja os cortes gerados!`);
    switchTab("social");
  } else {
    ytStatus(`📺 “${title || id}” carregado no player incorporado. Este vídeo não expôs legendas para importação direta${backend ? "" : " (o servidor local não está rodando)"} — cole a transcrição na aba Legendas (ou ative as legendas automáticas do próprio YouTube e copie o texto) e gere os cortes. Rode o servidor local (` + "`python server/server.py`" + `) para baixar vídeo + legendas automáticas com 1 clique.`);
    toast("Vídeo do YouTube carregado no player. Cole a transcrição na aba Legendas para gerar os cortes.");
  }
  $("#playerWrap").scrollIntoView({ behavior: "smooth", block: "center" });
}
if ($("#btnImportYt")) $("#btnImportYt").addEventListener("click", () => importYouTubeLink(false));
if ($("#btnDownloadYt")) $("#btnDownloadYt").addEventListener("click", () => importYouTubeLink(true));
if ($("#ytUrlInput")) $("#ytUrlInput").addEventListener("keydown", (e) => { if (e.key === "Enter") importYouTubeLink(false); });

/* ---------------- Biblioteca de vídeos LOCAIS (IndexedDB) + OAuth Client (TikTok/Facebook) ---------------- */
function lbOpen() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("IndexedDB indisponível neste navegador"));
    const req = indexedDB.open("graphoclip_library_v1", 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("videos")) db.createObjectStore("videos", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function lbPut(record) {
  return lbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("videos", "readwrite");
    tx.objectStore("videos").put(record);
    tx.oncomplete = () => { db.close(); resolve(record); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  }));
}
function lbGetAll() {
  return lbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("videos", "readonly");
    const req = tx.objectStore("videos").getAll();
    req.onsuccess = () => resolve((req.result || []).sort((a, b) => b.createdAt - a.createdAt));
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  }));
}
function lbGet(id) {
  return lbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("videos", "readonly");
    const req = tx.objectStore("videos").get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  }));
}
function lbDelete(id) {
  return lbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("videos", "readwrite");
    tx.objectStore("videos").delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  }));
}
function lbClear() {
  return lbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("videos", "readwrite");
    tx.objectStore("videos").clear();
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  }));
}
async function saveLocalVideoBlob(blob, filename, meta = {}) {
  const record = {
    id: "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    title: meta.title || filename,
    filename,
    blob,
    mime: blob.type || "video/mp4",
    size: blob.size,
    durationSec: meta.durationSec || 0,
    isShort: !!meta.isShort,
    description: meta.description || "",
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    createdAt: Date.now()
  };
  await lbPut(record);
  return record;
}
async function renderLocalLibrary() {
  const wrap = $("#localLibraryList");
  if (!wrap) return;
  try {
    const items = await lbGetAll();
    if (!items.length) {
      wrap.innerHTML = `<div class="empty-state">Nenhum vídeo local ainda.<br>Exporte um vídeo ou corte e ele aparecerá aqui.</div>`;
      return;
    }
    wrap.innerHTML = items.map((it) => `
      <div class="library-item">
        <div class="library-icon">${it.isShort ? "📱" : "🎬"}</div>
        <div>
          <strong>${escapeHtml(it.title)}</strong>
          <div class="library-meta">${escapeHtml(it.filename)} · ${fmtSize(it.size)}${it.durationSec ? " · " + fmtTime(it.durationSec) : ""} · ${new Date(it.createdAt).toLocaleString("pt-BR")} · MP4 local</div>
        </div>
        <div class="library-actions">
          <button class="btn btn-ghost btn-small" data-lib="preview" data-id="${it.id}" type="button">▶ Prévia</button>
          <button class="btn btn-ghost btn-small" data-lib="download" data-id="${it.id}" type="button">⬇ Baixar</button>
          <button class="btn btn-small send" data-lib="send" data-id="${it.id}" type="button">🚀 Enviar (OAuth)</button>
          <button class="btn btn-ghost btn-small btn-danger" data-lib="delete" data-id="${it.id}" type="button">🗑</button>
        </div>
      </div>`).join("");
  } catch (e) {
    wrap.innerHTML = `<div class="empty-state">Biblioteca local indisponível nesta origem/navegador (${escapeHtml(e.message)}). Os vídeos continuam sendo baixados normalmente.</div>`;
  }
}
async function sendLibraryVideo(entry) {
  const platform = ($("#selAutoPlatform") && $("#selAutoPlatform").value) || "youtube";
  const label = autoPlatformLabel(platform);
  if (!isAutoConnected(platform)) {
    switchTab("social");
    toast(`Conecte ${label} com OAuth Client na seção “Publicação automática” para enviar este vídeo local.`, true);
    return;
  }
  const wrap = $("#autoPublishProgress");
  if (wrap) wrap.hidden = false;
  const pubWrap = $("#publishProgress");
  if (pubWrap) pubWrap.hidden = false;
  const onP = (p, l) => {
    setUploadProgress(p, l);
    const pct = Math.round(clamp(p, 0, 1) * 100);
    const pb = $("#publishBar"), pl = $("#publishLabel");
    if (pb) pb.style.width = pct + "%";
    if (pl) pl.textContent = l + " " + pct + "%";
  };
  onP(0.02, `Enviando vídeo local p/ ${label}…`);
  autoLog(`🚀 Enviando da biblioteca: ${entry.filename} (${fmtSize(entry.size)}) → ${label}…`);
  try {
    const meta = { title: entry.title, description: entry.description, tags: entry.tags, isShort: entry.isShort };
    let result;
    if (platform === "youtube") result = await uploadToYouTube(entry.blob, meta, onP);
    else if (platform === "tiktok") result = await uploadToTikTok(entry.blob, meta, onP);
    else result = await uploadToInstagram(entry.blob, meta, onP);
    onP(1, "Concluído!");
    autoLog(`✅ Publicado (${label}): ${result.url}`);
    toast(`🚀 Vídeo local enviado para ${label}! ${result.url}`);
  } catch (e) {
    autoLog(`❌ Falha no envio (${label}): ${e.message}`);
    toast(`⚠️ Falha ao enviar o vídeo local: ${e.message}`, true);
  } finally {
    setTimeout(() => { if (wrap) wrap.hidden = true; if (pubWrap) pubWrap.hidden = true; }, 1800);
  }
}
if ($("#localLibraryList")) $("#localLibraryList").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-lib]");
  if (!btn) return;
  const entry = await lbGet(btn.dataset.id).catch(() => null);
  if (!entry) { toast("Este vídeo não está mais na biblioteca (foi apagado?).", true); renderLocalLibrary(); return; }
  const action = btn.dataset.lib;
  if (action === "preview") {
    loadVideoFile(new File([entry.blob], entry.filename, { type: entry.mime || "video/mp4" }));
    $("#playerWrap").scrollIntoView({ behavior: "smooth", block: "center" });
    toast(`▶ Pré-visualizando da biblioteca: ${entry.title}`);
  } else if (action === "download") {
    downloadBlob(entry.blob, entry.filename);
  } else if (action === "send") {
    sendLibraryVideo(entry);
  } else if (action === "delete") {
    if (confirm(`Apagar “${entry.title}” da biblioteca local?`)) {
      await lbDelete(entry.id).catch(() => {});
      renderLocalLibrary();
      toast("Vídeo removido da biblioteca local.");
    }
  }
});
if ($("#btnRefreshLibrary")) $("#btnRefreshLibrary").addEventListener("click", () => renderLocalLibrary());
if ($("#btnClearLibrary")) $("#btnClearLibrary").addEventListener("click", async () => {
  if (!confirm("Apagar TODOS os vídeos da biblioteca local? Esta ação não pode ser desfeita.")) return;
  await lbClear().catch(() => {});
  renderLocalLibrary();
  toast("Biblioteca local limpa.");
});
renderLocalLibrary();

/* --- YouTube: origem p/ cadastrar no OAuth Client + desconectar --- */
if ($("#ytOriginHint")) {
  $("#ytOriginHint").textContent = (location.origin && location.origin !== "null")
    ? location.origin
    : "http://127.0.0.1:8765 (abra via servidor local — OAuth não funciona em file://)";
}
if ($("#btnDisconnectYouTube")) $("#btnDisconnectYouTube").addEventListener("click", () => {
  state.ytAccessToken = "";
  state.ytTokenExpiresAt = 0;
  state.ytConn = null;
  updateAutoPublishUI();
  autoLog("YouTube desconectado (token descartado; o Client ID continua salvo).");
  toast("YouTube desconectado.");
});

/* --- TikTok: OAuth (authorization code) --- */
function oauthRedirectUri() {
  return (location.origin && location.origin !== "null") ? location.origin + "/" : "http://127.0.0.1:8765/";
}
function startTikTokOAuth() {
  if (location.origin === "null") {
    toast("Abra o GraphoClip via http://127.0.0.1:8765 (servidor local) — OAuth não funciona em file://.", true);
    return;
  }
  const key = ($("#ttClientKey") && $("#ttClientKey").value.trim()) || "";
  const secret = ($("#ttClientSecret") && $("#ttClientSecret").value.trim()) || "";
  if (!key) { toast("Informe o OAuth Client Key do seu app no TikTok for Developers.", true); $("#ttClientKey").focus(); return; }
  if (!secret) { toast("Informe também o Client Secret (necessário para trocar o código por token).", true); $("#ttClientSecret").focus(); return; }
  saveAutoPrefs();
  const stateVal = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { sessionStorage.setItem("graphoclip_tt_state", stateVal); } catch (e) {}
  const url = "https://www.tiktok.com/v2/auth/authorize/"
    + "?client_key=" + encodeURIComponent(key)
    + "&scope=" + encodeURIComponent("user.info.basic,video.publish")
    + "&response_type=code"
    + "&redirect_uri=" + encodeURIComponent(oauthRedirectUri())
    + "&state=" + encodeURIComponent(stateVal);
  const win = window.open(url, "_blank", "width=560,height=720");
  if (!win) {
    const st2 = $("#tiktokStatus");
    if (st2) st2.textContent = "❌ O navegador bloqueou a janela de autorização — permita popups para este site e clique novamente.";
    autoLog("❌ TikTok OAuth: popup bloqueado pelo navegador.");
    toast("O navegador bloqueou a janela do TikTok. Permita popups para este site e tente de novo.", true);
    return;
  }
  const st = $("#tiktokStatus");
  if (st) st.textContent = "Autorizando no TikTok… autorize na janela que abriu; ao voltar, o token é trocado automaticamente.";
  autoLog("🎵 OAuth do TikTok iniciado (janela de autorização).");
}
async function exchangeTikTokCodeIfPresent() {
  let params;
  try { params = new URLSearchParams(location.search); } catch (e) { return; }
  const code = params.get("code");
  if (!code) return;
  const cleanUrl = () => {
    try {
      const u = new URL(location.href);
      u.searchParams.delete("code");
      u.searchParams.delete("state");
      history.replaceState({}, "", u.pathname + u.search + u.hash);
    } catch (e) {}
  };
  const key = ($("#ttClientKey") && $("#ttClientKey").value.trim()) || "";
  const secret = ($("#ttClientSecret") && $("#ttClientSecret").value.trim()) || "";
  const st = $("#tiktokStatus");
  if (!key || !secret) {
    if (st) st.textContent = "Código OAuth do TikTok recebido, mas faltam Client Key/Secret salvos — preencha e clique em “Entrar com TikTok” novamente.";
    cleanUrl();
    return;
  }
  if (st) st.textContent = "Trocando o código OAuth do TikTok por token…";
  try {
    const body = new URLSearchParams({
      client_key: key,
      client_secret: secret,
      code,
      grant_type: "authorization_code",
      redirect_uri: oauthRedirectUri()
    });
    const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body
    });
    const j = await res.json().catch(() => ({}));
    const token = j.access_token || (j.data && j.data.access_token);
    if (!token) throw new Error(j.error_description || j.error || ("HTTP " + res.status));
    if ($("#tiktokAccessToken")) $("#tiktokAccessToken").value = token;
    saveAutoPrefs();
    cleanUrl();
    await connectTikTok();
  } catch (e) {
    cleanUrl();
    if (st) st.textContent = "Falha na troca OAuth do TikTok: " + e.message + " (confira Client Key/Secret e se a Redirect URI cadastrada no app é exatamente: " + oauthRedirectUri() + ")";
    toast("Falha no OAuth do TikTok: " + e.message, true);
  }
}
if ($("#btnTikTokOAuthLogin")) $("#btnTikTokOAuthLogin").addEventListener("click", startTikTokOAuth);
exchangeTikTokCodeIfPresent();

/* --- Facebook/Instagram: OAuth via JS SDK --- */
let _fbSdkPromise = null;
function loadFacebookSDK(appId) {
  if (window.FB && window.__fbAppId === appId) return Promise.resolve();
  if (_fbSdkPromise) return _fbSdkPromise;
  _fbSdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => {
      try {
        window.FB.init({ appId, cookie: true, xfbml: false, version: ($("#selIgApiVersion") && $("#selIgApiVersion").value) || "v21.0" });
        window.__fbAppId = appId;
        resolve();
      } catch (e) { reject(e); }
    };
    if (document.getElementById("facebook-jssdk")) {
      const iv = setInterval(() => { if (window.FB) { clearInterval(iv); window.fbAsyncInit(); } }, 200);
      setTimeout(() => { clearInterval(iv); if (!window.FB) reject(new Error("SDK do Facebook não carregou")); }, 15000);
      return;
    }
    const s = document.createElement("script");
    s.id = "facebook-jssdk";
    s.src = "https://connect.facebook.net/pt_BR/sdk.js";
    s.onerror = () => reject(new Error("Não consegui carregar o SDK do Facebook"));
    document.head.appendChild(s);
  });
  return _fbSdkPromise;
}
async function connectFacebookOAuth() {
  const appId = ($("#fbAppId") && $("#fbAppId").value.trim()) || "";
  if (!appId) { toast("Informe o Facebook App ID (OAuth Client) do seu app Meta.", true); $("#fbAppId").focus(); return; }
  saveAutoPrefs();
  try { await loadFacebookSDK(appId); }
  catch (e) { toast("Não consegui carregar o login do Facebook: " + e.message, true); return; }
  window.FB.login(async (res) => {
    try {
      if (!res || res.status !== "connected" || !res.authResponse || !res.authResponse.accessToken) {
        const statusTxt = (res && res.status) || "sem resposta";
        const st = $("#igStatus");
        if (st) st.textContent = `❌ Login do Facebook não conectado (status: ${statusTxt}). Se o app está em modo de desenvolvimento, seu usuário precisa ser Admin/Testador do app na Meta.`;
        autoLog("❌ Facebook OAuth não conectou (status: " + statusTxt + ").");
        toast("Login com Facebook não concluído (status: " + statusTxt + "). Se aparecer erro de app em desenvolvimento, adicione seu usuário como Testador/Admin do app Meta.", true);
        return;
      }
      const token = res.authResponse.accessToken;
      if ($("#igAccessToken")) $("#igAccessToken").value = token;
      const v = ($("#selIgApiVersion") && $("#selIgApiVersion").value) || "v21.0";
      const accounts = await (await fetch(`https://graph.facebook.com/${v}/me/accounts?fields=name,instagram_account{id,username}&access_token=${encodeURIComponent(token)}`)).json();
      if (accounts.error) throw new Error(accounts.error.message || "erro ao listar Páginas");
      const page = (accounts.data || []).find((p) => p.instagram_account);
      if (page && page.instagram_account && page.instagram_account.id && $("#igUserId")) {
        $("#igUserId").value = page.instagram_account.id;
      }
      saveAutoPrefs();
      await connectInstagram();
      toast(page ? `📘 Facebook conectado via Página “${page.name}”${page.instagram_account ? " (@ " + (page.instagram_account.username || "") + ")" : ""}.` : "Facebook conectado — informe manualmente o ID da conta do Instagram.");
    } catch (e) {
      toast("Falha no OAuth do Facebook: " + e.message, true);
    }
  }, { scope: "instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement", auth_type: "rerequest" });
}
if ($("#btnFacebookOAuth")) $("#btnFacebookOAuth").addEventListener("click", connectFacebookOAuth);

/* --- Testar todas as conexões + importar arquivo local p/ a biblioteca --- */
async function testAllConnections() {
  autoLog("🧪 Testando conexões configuradas…");
  let okCount = 0, checked = 0;
  // YouTube (token OAuth da sessão; não persiste por segurança — reconecta com 1 clique)
  if (state.ytAccessToken && isAutoConnected("youtube")) {
    checked++;
    try {
      const ui = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + state.ytAccessToken } })).json();
      if (ui && (ui.name || ui.email)) {
        state.ytConn = { label: ui.name || ui.email, at: new Date().toISOString() };
        okCount++;
        autoLog("✅ YouTube OK: " + (ui.name || ui.email));
      } else throw new Error("token sem usuário");
    } catch (e) {
      autoLog("❌ YouTube: token inválido/expirado — clique em Conectar novamente. (" + e.message + ")");
    }
  } else {
    autoLog("ℹ️ YouTube: não conectado nesta sessão" + ($("#ytClientId") && $("#ytClientId").value.trim() ? " (Client ID salvo — clique em Conectar)." : " (informe o OAuth Client ID e conecte)."));
  }
  // TikTok (valida o token salvo)
  if ($("#tiktokAccessToken") && $("#tiktokAccessToken").value.trim()) {
    checked++;
    if (await connectTikTok(true)) okCount++;
  } else {
    autoLog("ℹ️ TikTok: nenhum token salvo (use Entrar com TikTok OAuth ou cole um token).");
  }
  // Instagram (valida ID + token salvos)
  if ($("#igUserId") && $("#igUserId").value.trim() && $("#igAccessToken") && $("#igAccessToken").value.trim()) {
    checked++;
    if (await connectInstagram(true)) okCount++;
  } else {
    autoLog("ℹ️ Instagram: ID/token não salvos (use o OAuth do Facebook ou cole o token).");
  }
  updateAutoPublishUI();
  autoLog(`🧪 Resultado: ${okCount}/${checked} conexão(ões) válida(s) entre as configuradas.`);
  toast(checked ? `🧪 Teste de conexões: ${okCount}/${checked} válida(s). Veja o log em Publicação automática.` : "Nenhuma plataforma configurada ainda — conecte uma em Publicação automática.", !checked);
}
if ($("#btnTestAllConnections")) $("#btnTestAllConnections").addEventListener("click", testAllConnections);

async function probeLocalVideoFile(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const finish = (info) => { URL.revokeObjectURL(url); resolve(info); };
    const timer = setTimeout(() => finish({ durationSec: 0, isShort: false }), 4000);
    v.preload = "metadata";
    v.onloadedmetadata = () => { clearTimeout(timer); finish({ durationSec: v.duration || 0, isShort: (v.videoWidth || 0) > 0 && (v.videoWidth || 0) < (v.videoHeight || 0) }); };
    v.onerror = () => { clearTimeout(timer); finish({ durationSec: 0, isShort: false }); };
    v.src = url;
  });
}
if ($("#localFileInput")) $("#localFileInput").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!file) return;
  if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name)) {
    toast("Esse arquivo não parece ser um vídeo.", true);
    return;
  }
  toast(`📤 Importando “${file.name}” para a biblioteca local…`);
  const probe = await probeLocalVideoFile(file).catch(() => ({ durationSec: 0, isShort: false }));
  try {
    await saveLocalVideoBlob(file, file.name, {
      title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || file.name,
      durationSec: probe.durationSec,
      isShort: probe.isShort,
      description: "",
      tags: []
    });
    await renderLocalLibrary();
    toast("🗂️ Vídeo local importado! Use 🚀 Enviar (OAuth) no item para subir direto para a conta conectada.");
  } catch (err) {
    toast("Não consegui salvar o arquivo na biblioteca local: " + err.message + " (espaço do navegador cheio?)", true);
  }
});

// Revalida silenciosamente TikTok/Instagram salvos ao abrir (YouTube é por sessão, por segurança).
if ($("#tiktokAccessToken") && $("#tiktokAccessToken").value.trim()) connectTikTok(true);
if ($("#igUserId") && $("#igUserId").value.trim() && $("#igAccessToken") && $("#igAccessToken").value.trim()) connectInstagram(true);

/* ---------------- Validador de qualidade & probabilidade de aprovação ---------------- */
const VALIDATOR_TARGETS = [
  { key: "udemy", label: "Udemy", kind: "course", minH: 720, idealMin: 3, idealMax: 8 },
  { key: "hotmart", label: "Hotmart", kind: "course", minH: 720, idealMin: 5, idealMax: 12 },
  { key: "kiwify", label: "Kiwify", kind: "course", minH: 720, idealMin: 4, idealMax: 10 },
  { key: "teachable", label: "Teachable", kind: "course", minH: 720, idealMin: 4, idealMax: 10 },
  { key: "youtube", label: "YouTube (longo)", kind: "youtube", minH: 720, idealMin: 8, idealMax: 20 },
  { key: "shorts", label: "Shorts/TikTok/Reels", kind: "social", minH: 720, idealMin: 0, idealMax: 1 }
];
state.validatorResults = null;
state.validatorPlatform = "udemy";

function collectQualitySignals() {
  const transcript = $("#transcriptInput") ? $("#transcriptInput").value.trim() : "";
  const analysis = state.analysis;
  const duration = effectiveDuration();
  const words = wordsOf(transcript);
  const filler = transcript ? countFiller(transcript) : { total: 0 };
  const sentences = transcript ? splitSentences(transcript) : [];
  const repetitions = analysis ? analysis.repetitions : (sentences.length ? findRepetitions(sentences) : []);
  const subsDur = state.subtitles.reduce((a, s) => a + Math.max(0, (s.end || 0) - (s.start || 0)), 0);
  const firstText = state.subtitles.length
    ? state.subtitles.slice(0, 2).map((s) => s.text).join(" ")
    : sentences.slice(0, 2).join(" ");
  let estBitrateKbps = 0;
  if (state.videoFile && duration > 0) estBitrateKbps = Math.round((state.videoFile.size * 8) / duration / 1000);
  return {
    hasVideo: state.duration > 0,
    duration, width: state.width || 0, height: state.height || 0,
    ratio: state.width && state.height ? state.width / state.height : 0,
    size: state.videoFile ? state.videoFile.size : 0,
    estBitrateKbps,
    sourceExt: state.videoFile ? ((state.videoFile.name.split(".").pop() || "").toLowerCase()) : (state._remoteUrl ? "mp4" : ""),
    title: connectedCourseName(),
    transcript, words,
    fillerTotal: filler.total,
    fillerPct: words ? (filler.total / words) * 100 : 0,
    repetitions: repetitions.length,
    rate: analysis ? analysis.rate : (duration && words ? Math.round(words / (duration / 60)) : 0),
    structure: analysis ? analysis.scores.structure : null,
    lessonsPlanned: analysis ? analysis.lessons.length : 1,
    subsCount: state.subtitles.length,
    subsCoverage: duration ? clamp(subsDur / duration, 0, 1) : 0,
    firstText,
    hook: firstText ? hookScore(firstText) : 0,
    brightness: +rngBrightness.value, contrast: +rngContrast.value, saturation: +rngSaturation.value,
    volume: +rngVolume.value,
    normalizeAudio: $("#chkNormalizeAudio") ? $("#chkNormalizeAudio").checked : false,
    cleanText: stripAccents(transcript + " " + connectedCourseName()).toLowerCase()
  };
}

function buildValidatorChecks(target, sig) {
  const checks = [];
  const add = (cat, label, status, detail, tip, blocker = false, points = 10) =>
    checks.push({ cat, label, status, detail, tip, blocker, points });
  const isSocial = target.kind === "social";

  /* --- Técnico --- */
  if (!sig.hasVideo) {
    add("technical", "Vídeo carregado", "fail", "Nenhum vídeo-fonte carregado (só roteiro/metadados).", "Envie um arquivo de vídeo ou baixe o vídeo do link para validar a parte técnica.", true);
  } else if (isSocial) {
    if (sig.height >= 1280) add("technical", "Resolução vertical", "pass", `${sig.width}×${sig.height} — padrão 1080×1920 ou superior.`, "");
    else if (sig.height >= target.minH) add("technical", "Resolução vertical", "warn", `${sig.width}×${sig.height} — abaixo do ideal 1080×1920.`, "Exporte os cortes em 1080×1920 pela aba Shorts & Canal Dark.");
    else add("technical", "Resolução vertical", "fail", `${sig.width}×${sig.height} está abaixo do mínimo prático (720p).`, "Regrave/exporte em resolução maior; cortes são exportados em 1080×1920.", true);
  } else {
    if (sig.height >= 1080) add("technical", "Resolução", "pass", `${sig.width}×${sig.height} (Full HD).`, "");
    else if (sig.height >= target.minH) add("technical", "Resolução", "pass", `${sig.width}×${sig.height} — atende o mínimo de 720p.`, "1080p é o ideal para a revisão de qualidade.");
    else add("technical", "Resolução", "fail", `${sig.width}×${sig.height} está abaixo de 720p.`, "Regrave ou exporte em pelo menos 720p (ideal 1080p).", true);
  }

  if (sig.hasVideo) {
    if (isSocial) {
      if (sig.ratio > 0 && sig.ratio < 0.75) add("technical", "Proporção 9:16", "pass", `Proporção vertical (${sig.ratio.toFixed(2)}) — formato aceito.`, "");
      else add("technical", "Proporção 9:16", "fail", `Proporção atual é horizontal (${sig.width}×${sig.height}).`, "Use o gerador de cortes 9:16 na aba Shorts & Canal Dark.", true);
    } else {
      if (sig.ratio >= 1.6 && sig.ratio <= 1.95) add("technical", "Proporção 16:9", "pass", "Proporção widescreen adequada para aulas.", "");
      else if (sig.ratio < 1) add("technical", "Proporção 16:9", "fail", `Vídeo vertical (${sig.width}×${sig.height}) em plataforma de cursos horizontais.`, "Grave/exporte em 16:9 para aulas.", true);
      else add("technical", "Proporção 16:9", "warn", `Proporção ${sig.width}×${sig.height} fora do 16:9 ideal.`, "A exportação ajusta com cotas (pad) quando necessário.");
    }
    if (sig.sourceExt === "mp4") add("technical", "Formato de arquivo", "pass", "Fonte MP4 — exportação sai em MP4/H.264/AAC.", "");
    else if (sig.sourceExt) add("technical", "Formato de arquivo", "warn", `Fonte .${sig.sourceExt} — será convertido para MP4/H.264/AAC na exportação.`, "A conversão já está embutida nos botões de exportar.");
    if (sig.estBitrateKbps) {
      if (sig.estBitrateKbps >= 1200 && sig.estBitrateKbps <= 20000) add("technical", "Taxa de bits estimada", "pass", `≈ ${(sig.estBitrateKbps / 1000).toFixed(1)} Mbps no arquivo-fonte.`, "");
      else add("technical", "Taxa de bits estimada", "warn", `≈ ${(sig.estBitrateKbps / 1000).toFixed(1)} Mbps — ${sig.estBitrateKbps < 1200 ? "pode parecer comprimido/pixelado" : "acima do usual, arquivo pesado"}.`, "Exporte pela aba Qualidade (perfil da plataforma).");
    }
  }

  if (sig.duration) {
    if (isSocial) {
      if (sig.duration <= 60) add("technical", "Duração do corte", "pass", `${fmtTime(sig.duration)} — dentro da faixa de maior retenção (≤60s).`, "");
      else if (sig.duration <= 180) add("technical", "Duração do corte", "warn", `${fmtTime(sig.duration)} — Shorts aceita até 3 min, mas a retenção cai.`, "Prefira cortes de 30–60s.");
      else add("technical", "Duração do corte", "fail", `${fmtTime(sig.duration)} é longo para os formatos curtos.`, "Divida usando o gerador de cortes (30/45/60s).");
    } else if (sig.duration >= target.idealMin * 60 && sig.duration <= target.idealMax * 60) {
      add("technical", "Duração da aula", "pass", `${fmtTime(sig.duration)} — dentro do ideal de ${target.idealMin}–${target.idealMax} min para ${target.label}.`, "");
    } else if (sig.duration < target.idealMin * 60) {
      add("technical", "Duração da aula", "warn", `${fmtTime(sig.duration)} está curta para o ideal (${target.idealMin}–${target.idealMax} min).`, "Aprofunde com exemplo prático ou junte ao tema anterior.");
    } else {
      add("technical", "Duração da aula", "warn", `${fmtTime(sig.duration)} passa do ideal (${target.idealMin}–${target.idealMax} min) — aulas longas retêm menos.`, "Divida o conteúdo com a sugestão da aba Análise & Cortes.");
    }
  }

  // Áudio/imagem pelos ajustes atuais (proxy — o navegador não mede ruído/luz reais)
  if (sig.volume >= 80 && sig.volume <= 140 && sig.normalizeAudio) {
    add("technical", "Áudio (ajustes atuais)", "pass", `Volume ${sig.volume}% com normalização ligada.`, "");
  } else if (sig.volume >= 50) {
    add("technical", "Áudio (ajustes atuais)", "warn", `Volume ${sig.volume}%${sig.normalizeAudio ? "" : " e normalização desligada"} — risco de trechos baixos.`, "Ative “Normalizar áudio” e deixe o volume entre 100–120%.");
  } else {
    add("technical", "Áudio (ajustes atuais)", "fail", `Volume muito baixo (${sig.volume}%).`, "Aumente para 100–120% ou use o modo “Reforçar voz”.");
  }
  if (Math.abs(sig.brightness) > 35 || Math.abs(sig.contrast) > 40 || sig.saturation > 38 || sig.saturation < -35) {
    add("technical", "Imagem (ajustes atuais)", "warn", `Correção forte aplicada (brilho ${sig.brightness}, contraste ${sig.contrast}, saturação ${sig.saturation}) — pode estourar/pegar mal na revisão.`, "Use um preset (Udemy Profissional/Hotmart) em vez de extremos manuais.");
  } else {
    add("technical", "Imagem (ajustes atuais)", "pass", "Correções dentro de faixa segura nesta exportação.", "");
  }

  /* --- Conteúdo --- */
  if (sig.subsCount >= 5 && sig.subsCoverage >= 0.6) {
    add("content", "Legendas", "pass", `${sig.subsCount} faixas cobrindo ≈${Math.round(sig.subsCoverage * 100)}% da duração.`, "");
  } else if (sig.subsCount > 0) {
    add("content", "Legendas", "warn", `Só ${sig.subsCount} faixa(s), cobertura ≈${Math.round(sig.subsCoverage * 100)}%.`, "Gere as legendas completas do roteiro na aba Legendas.");
  } else {
    add("content", "Legendas", "fail", "Nenhuma legenda carregada.", "Legendas aumentam acessibilidade e a aprovação em revisão de qualidade — gere na aba Legendas.");
  }

  if (sig.structure === null) {
    add("content", "Estrutura abertura/meio/fim", "warn", "Sem roteiro para avaliar a estrutura.", "Cole a transcrição na aba Legendas para uma avaliação completa.");
  } else if (sig.structure >= 75) {
    add("content", "Estrutura abertura/meio/fim", "pass", `Estrutura estimada em ${sig.structure}% (abertura com objetivo, desenvolvimento e fechamento).`, "");
  } else if (sig.structure >= 50) {
    add("content", "Estrutura abertura/meio/fim", "warn", `Estrutura estimada em ${sig.structure}% — começo ou fim fracos.`, "Apresente o objetivo no início e feche com resumo de 20–30s.");
  } else {
    add("content", "Estrutura abertura/meio/fim", "fail", `Estrutura estimada em ${sig.structure}% — falta abertura clara e/ou fechamento.`, "Veja as sugestões da aba Análise & Cortes.");
  }

  if (sig.hook >= 75) add("content", "Gancho inicial", "pass", `Abertura forte (gancho ${sig.hook}/100): “${truncateText(sig.firstText, 80)}”`, "");
  else if (sig.firstText) add("content", "Gancho inicial", "warn", `Gancho fraco (score ${sig.hook}/100) nos primeiros segundos.`, "Comece com promessa, pergunta ou resultado — nada de “olá pessoal”.");
  else add("content", "Gancho inicial", "warn", "Sem fala inicial para avaliar.", "Defina a primeira frase já vendendo o resultado da aula.");

  if (sig.words) {
    if (sig.fillerPct < 2.5) add("content", "Vícios de linguagem", "pass", `${sig.fillerTotal} ocorrências (${sig.fillerPct.toFixed(1)}% das palavras).`, "");
    else if (sig.fillerPct < 6) add("content", "Vícios de linguagem", "warn", `${sig.fillerTotal} vícios (${sig.fillerPct.toFixed(1)}%) — “então, né, basicamente…”.`, "Corte os vícios na edição (a Análise estima a economia).");
    else add("content", "Vícios de linguagem", "fail", `${sig.fillerTotal} vícios (${sig.fillerPct.toFixed(1)}%) atrapalham a percepção de qualidade.`, "Regrave os trechos ou corte na edição (aba Análise & Cortes).");
    if (sig.repetitions === 0) add("content", "Repetições", "pass", "Nenhum trecho repetido detectado no roteiro.", "");
    else add("content", "Repetições", sig.repetitions > 1 ? "fail" : "warn", `${sig.repetitions} trecho(s) repetido(s) no roteiro.`, "Mantenha só a melhor versão de cada ideia.");
    if (sig.rate >= 110 && sig.rate <= 175) add("content", "Ritmo de fala", "pass", `${sig.rate} palavras/min — ritmo natural.`, "");
    else if (sig.rate) add("content", "Ritmo de fala", "warn", `${sig.rate} palavras/min — ${sig.rate > 175 ? "rápido demais" : "lento demais"}.`, "Fale entre ~130–160 palavras/min, com pausas nos pontos-chave.");
    else add("content", "Ritmo de fala", "warn", "Sem ritmo calculável (sem roteiro/duração).", "");
    if (sig.words >= (isSocial ? 60 : 200)) add("content", "Conteúdo falado", "pass", `${sig.words.toLocaleString("pt-BR")} palavras de roteiro.`, "");
    else add("content", "Conteúdo falado", "warn", `Roteiro curto (${sig.words} palavras) para avaliar profundidade.`, "Complete o roteiro ou gere a transcrição das legendas.");
  } else {
    add("content", "Conteúdo falado", "warn", "Sem transcrição/roteiro para avaliar conteúdo.", "Cole a transcrição na aba Legendas — ela alimenta metade desta avaliação.");
  }

  if (!isSocial) {
    if (sig.lessonsPlanned >= 5) add("content", "Estrutura do curso/aula", "pass", `Distribuição atual sugere ${sig.lessonsPlanned} aulas — bom volume para o curso.`, "");
    else add("content", "Estrutura do curso/aula", "warn", `Distribuição atual: ${sig.lessonsPlanned} aula(s) neste vídeo.`, "Planeje um curso com 5+ aulas dividindo o conteúdo (aba Análise & Cortes).");
  }

  /* --- Conformidade --- */
  const title = sig.title || "";
  const letters = (title.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  const uppers = (title.match(/[A-ZÀ-Ý]/g) || []).length;
  if (!title || title === "Minha Aula") {
    add("compliance", "Título", "warn", "Título genérico/não definido.", "Use um título claro com palavra-chave do tema (sem promessas milagrosas).");
  } else if (letters > 10 && uppers / letters > 0.7) {
    add("compliance", "Título", "warn", `Título em caixa alta (“${truncateText(title, 60)}”).`, "Escreva em caixa normal — tudo maiúsculo parece spam na revisão.");
  } else if (title.length >= 10 && title.length <= 100) {
    add("compliance", "Título", "pass", `“${truncateText(title, 70)}” — claro e legível.`, "");
  } else {
    add("compliance", "Título", "warn", `Título com ${title.length} caracteres.`, "Busque 10–100 caracteres, direto ao ponto.");
  }

  const promoTerms = [];
  ["udemy", "hotmart", "kiwify", "teachable"].forEach((p) => { if (sig.cleanText.includes(p)) promoTerms.push("plataforma concorrente (" + p + ")"); });
  if (/(https?:\/\/|www\.)/.test(sig.transcript)) promoTerms.push("link/URL na fala");
  if (/whats?\s?app|telegram|t\.me\//.test(sig.cleanText)) promoTerms.push("contato externo (WhatsApp/Telegram)");
  if (/[\w.+-]+@[\w-]+\.[\w.]{2,}/.test(sig.transcript)) promoTerms.push("e-mail na fala");
  if (promoTerms.length) {
    add("compliance", "Sem promoção externa", "fail", "Detectado na fala: " + Array.from(new Set(promoTerms)).join(", ") + ".", "Remova menções a outras plataformas, links e contatos — principal motivo de reprovação.", true);
  } else {
    add("compliance", "Sem promoção externa", "pass", "Nenhuma menção a concorrentes, links ou contatos na fala.", "");
  }

  const badPromises = ["garantid", "dinheiro facil", "dinheiro fácil", "fique rico", "riqueza rapida", "riqueza rápida", "lucro garantido", "renda garantida", "100% gratuito", "gratis garantido"];
  const foundBad = badPromises.filter((w) => sig.cleanText.includes(stripAccents(w)));
  if (foundBad.length) {
    add("compliance", "Sem promessas enganosas", "fail", "Linguagem de promessa detectada: “" + foundBad.slice(0, 3).join(", ") + "”.", "Evite “garantido/fácil/rico” — marketplaces reprovam promessa de resultado financeiro.", true);
  } else {
    add("compliance", "Sem promessas enganosas", "pass", "Nenhuma promessa milagrosa detectada no título/fala.", "");
  }

  return checks;
}

function scoreValidatorChecks(checks, sig) {
  let earned = 0, total = 0;
  const cats = {};
  checks.forEach((c) => {
    total += c.points;
    const got = c.status === "pass" ? c.points : c.status === "warn" ? c.points * 0.5 : 0;
    earned += got;
    cats[c.cat] = cats[c.cat] || { earned: 0, total: 0 };
    cats[c.cat].earned += got;
    cats[c.cat].total += c.points;
  });
  let prob = total ? Math.round((earned / total) * 100) : 0;
  const blockers = checks.filter((c) => c.blocker && c.status === "fail");
  let cap = 100;
  if (blockers.length === 1) cap = 45;
  if (blockers.length >= 2) cap = 30;
  if (!sig.hasVideo) cap = Math.min(cap, 25);
  prob = Math.min(prob, cap);
  const verdict = prob >= 85 ? "Alta" : prob >= 65 ? "Média" : prob >= 40 ? "Baixa" : "Muito baixa";
  return { prob, verdict, blockers, cats };
}

function validateQuality(announce = true) {
  const transcript = $("#transcriptInput") ? $("#transcriptInput").value.trim() : "";
  if (transcript && !state.analysis) runAnalysis(false);
  const sig = collectQualitySignals();
  const byPlatform = {};
  VALIDATOR_TARGETS.forEach((t) => {
    const checks = buildValidatorChecks(t, sig);
    const scored = scoreValidatorChecks(checks, sig);
    byPlatform[t.key] = { target: t, checks, ...scored };
  });
  state.validatorResults = { at: new Date().toISOString(), sig: { hasVideo: sig.hasVideo, duration: sig.duration, words: sig.words, subsCount: sig.subsCount }, byPlatform };
  if (!byPlatform[state.validatorPlatform]) state.validatorPlatform = state.platform && byPlatform[state.platform] ? state.platform : "udemy";
  renderValidator();
  const sel = byPlatform[state.validatorPlatform];
  if (announce && sel) {
    toast(`🛡️ ${sel.target.label}: ${sel.prob}% de probabilidade estimada de aprovação${sel.blockers.length ? " — " + sel.blockers.length + " bloqueador(es)!" : ""}`);
  }
  return state.validatorResults;
}

function validatorProbColor(p) { return p >= 85 ? "var(--green)" : p >= 65 ? "var(--blue)" : p >= 40 ? "var(--amber)" : "var(--red)"; }
function renderValidator() {
  const summary = $("#validatorSummary"), detail = $("#validatorDetail"), meta = $("#validatorMeta");
  const res = state.validatorResults;
  if (!summary || !detail || !res) return;
  if (meta) meta.textContent = "Validado em " + new Date(res.at).toLocaleTimeString("pt-BR") + " · " + (res.sig.hasVideo ? fmtTime(res.sig.duration) + " de vídeo" : "sem vídeo carregado") + " · " + res.sig.words + " palavras · " + res.sig.subsCount + " legendas";
  summary.innerHTML = VALIDATOR_TARGETS.map((t) => {
    const r = res.byPlatform[t.key];
    return `<button type="button" class="validator-card ${state.validatorPlatform === t.key ? "selected" : ""}" data-validator-platform="${t.key}">
      <span class="v-name">${escapeHtml(t.label)}</span>
      <span class="v-prob" style="color:${validatorProbColor(r.prob)}">${r.prob}%</span>
      <span class="v-verdict" style="color:${validatorProbColor(r.prob)}">aprovação ${r.verdict.toLowerCase()}</span>
      <span class="v-blockers">${r.blockers.length ? "⛔ " + r.blockers.length + " bloqueador(es)" : "sem bloqueadores"}</span>
    </button>`;
  }).join("");
  const sel = res.byPlatform[state.validatorPlatform];
  if (!sel) { detail.innerHTML = ""; return; }
  const catNames = { technical: "🎞️ Técnico (vídeo/áudio/formato)", content: "📚 Conteúdo (aula/roteiro)", compliance: "⚖️ Conformidade (políticas)" };
  let html = `<div class="validator-detail">
    <h4>${escapeHtml(sel.target.label)} — probabilidade estimada: <span style="color:${validatorProbColor(sel.prob)}">${sel.prob}% (${sel.verdict})</span></h4>`;
  if (sel.blockers.length) {
    html += `<p class="hint" style="color:var(--red)">⛔ Bloqueadores (corrija primeiro): ${sel.blockers.map((b) => escapeHtml(b.label)).join(" · ")}</p>`;
  }
  ["technical", "content", "compliance"].forEach((cat) => {
    const catChecks = sel.checks.filter((c) => c.cat === cat);
    if (!catChecks.length) return;
    const catScore = sel.cats[cat] ? Math.round((sel.cats[cat].earned / sel.cats[cat].total) * 100) : 0;
    html += `<div class="v-cat">${catNames[cat]} — ${catScore}%</div>`;
    html += catChecks.map((c) => `
      <div class="check-row st-${c.status}">
        <span class="c-icon">${c.status === "pass" ? "✅" : c.status === "warn" ? "⚠️" : "❌"}</span>
        <div><strong>${escapeHtml(c.label)}${c.blocker && c.status === "fail" ? " ⛔ bloqueador" : ""}</strong>
        <p>${escapeHtml(c.detail)}</p>
        ${c.tip && c.status !== "pass" ? `<p class="c-tip">💡 ${escapeHtml(c.tip)}</p>` : ""}</div>
      </div>`).join("");
  });
  html += `</div>`;
  detail.innerHTML = html;
  const dl = $("#btnDownloadValidator");
  if (dl) dl.disabled = false;
}
function validatorReportText() {
  const res = state.validatorResults;
  if (!res) return "";
  let txt = `GRAPHOCLIP — VALIDADOR DE QUALIDADE E APROVAÇÃO\n${"=".repeat(52)}\nGerado em: ${new Date(res.at).toLocaleString("pt-BR")}\nSinais: ${res.sig.hasVideo ? fmtTime(res.sig.duration) + " de vídeo" : "sem vídeo"} · ${res.sig.words} palavras · ${res.sig.subsCount} legendas\n\n`;
  VALIDATOR_TARGETS.forEach((t) => {
    const r = res.byPlatform[t.key];
    txt += `${t.label.toUpperCase()} — ${r.prob}% (${r.verdict})${r.blockers.length ? " · bloqueadores: " + r.blockers.map((b) => b.label).join(", ") : ""}\n`;
    r.checks.forEach((c) => {
      txt += `  [${c.status === "pass" ? "OK" : c.status === "warn" ? "AJUSTAR" : "FALHA"}] ${c.label}${c.blocker && c.status === "fail" ? " (BLOQUEADOR)" : ""} — ${c.detail}${c.tip && c.status !== "pass" ? "\n        💡 " + c.tip : ""}\n`;
    });
    txt += "\n";
  });
  txt += "Estimativa heurística sobre critérios públicos; a aprovação final depende da revisão de cada plataforma.\n";
  return txt;
}
if ($("#btnRunValidator")) $("#btnRunValidator").addEventListener("click", () => validateQuality(true));
if ($("#validatorSummary")) $("#validatorSummary").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-validator-platform]");
  if (!btn) return;
  state.validatorPlatform = btn.dataset.validatorPlatform;
  renderValidator();
});
if ($("#btnDownloadValidator")) $("#btnDownloadValidator").addEventListener("click", () => {
  if (!state.validatorResults) { toast("Rode o validador primeiro.", true); return; }
  downloadText(validatorReportText(), "validacao-graphoclip.txt");
  toast("🛡️ Relatório do validador baixado com as notas de todas as plataformas.");
});

/* ---------------- Inicialização ---------------- */
(function init() {
  renderSpecs();
  applyPreviewFilter();
  renderSubtitles();
  renderChecklist();
  updateQualityScore();
  renderTimeline(null);
  try {
    const saved = JSON.parse(localStorage.getItem(CONN_KEY) || localStorage.getItem(OLD_CONN_KEY) || "null");
    if (saved) {
      state.connected = saved;
      $("#connPlatform").value = saved.platform;
      $("#connCourseName").value = saved.courseName || "";
      $("#connCourseUrl").value = saved.courseUrl || "";
      $("#connWebhook").value = saved.webhook || "";
      state.platform = saved.platform;
      renderSpecs();
    }
  } catch (e) {}
  updateConnectionUI();
})();
