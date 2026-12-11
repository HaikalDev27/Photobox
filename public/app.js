// ── Konstanta & state ───────────────────────────────────────────────────────
const templates = [
  "template (1).png","template (2).png","template (3).png",
  "template (4).png","template (5).png","template (6).png",
  "template (7).png","template (8).png","template (9).png",
  "template (10).png"
];
const example = [...templates];
const templateTitles = [
  "Zootopia","Shaun The Sheep","Cool Kids",
  "Miraculous","Super Mario","Rock Star",
  "Sweet Moment","Black & White Pattern","Ancient Royal", "Toy Story"
];

let currentIndex     = 0;
let selectedTemplate = "templates/" + templates[0];

// ── AudioContext tunggal — dibuat sekali, reused selamanya ──────────────────
// Membuat AudioContext baru tiap shutter/countdown = memory leak
let _audioCtx = null;
function getAudioCtx() {
  if (!_audioCtx || _audioCtx.state === "closed") {
    _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  // Resume jika suspended (browser autoplay policy)
  if (_audioCtx.state === "suspended") _audioCtx.resume();
  return _audioCtx;
}

// ── Stream kamera — satu referensi global ────────────────────────────────────
let _cameraStream = null;

// ID sesi unik dibuat saat halaman dimuat — format: Sesi_YYYYMMDD_HHMMSS
function makeSessionId() {
  const now = new Date();
  return "Sesi_" +
    now.getFullYear() +
    String(now.getMonth()+1).padStart(2,"0") +
    String(now.getDate()).padStart(2,"0") + "_" +
    String(now.getHours()).padStart(2,"0") +
    String(now.getMinutes()).padStart(2,"0") +
    String(now.getSeconds()).padStart(2,"0");
}

const SESSION_ID = makeSessionId();

// Tanggal folder untuk sesi ini (sama dengan yang dipakai server)
function getTodayFolderName() {
  const now = new Date();
  return now.getFullYear() + "-" +
    String(now.getMonth()+1).padStart(2,"0") + "-" +
    String(now.getDate()).padStart(2,"0");
}
const DATE_FOLDER = getTodayFolderName();

// Jumlah foto tersimpan di sesi ini
let savedPhotoCount = 0;

// ── DOM refs ────────────────────────────────────────────────────────────────
const mainMenu          = document.getElementById("mainMenu");
const stageTemplate     = document.getElementById("stage-template");
const stageCamera       = document.getElementById("stage-camera");
const stageQR           = document.getElementById("stage-qr");
const carouselImg       = document.getElementById("carouselImg");
const prevBtn           = document.getElementById("prevBtn");
const nextBtn           = document.getElementById("nextBtn");
const useTemplateBtn    = document.getElementById("useTemplateBtn");
const exampleStack      = document.getElementById("exampleStack");
const backBtn           = document.getElementById("backBtn");
const startBtn          = document.getElementById("startBtn");
const Timer             = document.getElementById("fiveMinTimer");
const previous          = document.getElementById("prev");
const next              = document.getElementById("next");

const cameraVideo       = document.getElementById("camera");
const currentTemplateName = document.getElementById("currentTemplateName");
const captureBtn        = document.getElementById("captureBtn");
const countdownEl       = document.getElementById("countdown");
const endSessionBtn     = document.getElementById("endSessionBtn");
const savedCountEl      = document.getElementById("savedCount");

const previewPopup      = document.getElementById("previewPopup");
const previewFinal      = document.getElementById("previewFinal");
const saveBtn           = document.getElementById("saveBtn");
const retakeBtn         = document.getElementById("retakeBtn");
const savedList         = document.getElementById("savedList");

// QR screen elements
const qrUploading       = document.getElementById("qrUploading");
const qrSuccess         = document.getElementById("qrSuccess");
const qrError           = document.getElementById("qrError");
const qrCodeImg         = document.getElementById("qrCodeImg");
const qrFolderLink      = document.getElementById("qrFolderLink");
const qrFileCount       = document.getElementById("qrFileCount");
const qrDoneBtn         = document.getElementById("qrDoneBtn");
const qrRetryBtn        = document.getElementById("qrRetryBtn");
const qrSkipBtn         = document.getElementById("qrSkipBtn");
const qrCountdownEl     = document.getElementById("qrCountdown");
const qrErrorMsg        = document.getElementById("qrErrorMsg");

// Google Drive status
const gdriveStatusDot   = document.getElementById("gdriveStatusDot");
const gdriveStatusText  = document.getElementById("gdriveStatusText");
const gdriveAuthLink    = document.getElementById("gdriveAuthLink");

// ── Google Drive status check ────────────────────────────────────────────────
async function checkGdriveStatus() {
  try {
    const res  = await fetch("/gdrive/status");
    const data = await res.json();
    if (data.authed) {
      gdriveStatusDot.className  = "status-dot connected";
      gdriveStatusText.textContent = "Google Drive terhubung ✅";
      gdriveAuthLink.classList.add("hidden");
    } else {
      gdriveStatusDot.className  = "status-dot disconnected";
      gdriveStatusText.textContent = "Google Drive belum terhubung";
      gdriveAuthLink.classList.remove("hidden");
    }
  } catch (e) {
    gdriveStatusDot.className  = "status-dot disconnected";
    gdriveStatusText.textContent = "Tidak dapat memeriksa Google Drive";
    gdriveAuthLink.classList.remove("hidden");
  }
}
checkGdriveStatus();

// ── Main menu ───────────────────────────────────────────────────────────────
startBtn.onclick = () => {
  mainMenu.classList.add("hidden");
  stageTemplate.classList.remove("hidden");
  Timer.classList.remove("hidden");
  startTimer(330, true);
};

// ── Carousel ─────────────────────────────────────────────────────────────────
function showCarousel(i) {
  currentIndex     = (i + templates.length) % templates.length;
  carouselImg.src  = "example/" + example[currentIndex];
  previous.src     = "example/" + templates[(currentIndex - 1 + templates.length) % templates.length];
  next.src         = "example/" + templates[(currentIndex + 1) % templates.length];
  selectedTemplate = "templates/" + templates[currentIndex];
  renderExampleUsage(selectedTemplate);
}
prevBtn.onclick  = () => showCarousel(currentIndex - 1);
previous.onclick = () => showCarousel(currentIndex - 1);
nextBtn.onclick  = () => showCarousel(currentIndex + 1);
next.onclick     = () => showCarousel(currentIndex + 1);

function renderExampleUsage(templatePath) {
  exampleStack.innerHTML = "";
  for (let k = 0; k < 3; k++) {
    const box = document.createElement("div");
    box.style.cssText = "width:133px;height:225px;position:relative;border-radius:8px;overflow:hidden;background:#222;";
    const bg  = document.createElement("div");
    bg.style.cssText = `width:100%;height:100%;background:linear-gradient(180deg,#444,#111);`;
    box.appendChild(bg);
    const overlay    = document.createElement("img");
    overlay.src      = templatePath;
    overlay.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;";
    box.appendChild(overlay);
    exampleStack.appendChild(box);
  }
}
showCarousel(0);

// ── Pindah ke kamera ─────────────────────────────────────────────────────────
// Flag agar keydown listener hanya didaftarkan sekali
let _keydownRegistered = false;

useTemplateBtn.onclick = async () => {
  stageTemplate.classList.add("hidden");
  stageCamera.classList.remove("hidden");
  currentTemplateName.innerText = templateTitles[currentIndex];

  // Reuse stream jika sudah ada — hindari getUserMedia berulang
  // yang berat di HDMI capture card
  if (_cameraStream && cameraVideo.srcObject === _cameraStream) {
    await cameraVideo.play().catch(console.warn);
  } else {
    await startCamera();
  }
  startSSE();

  // Daftarkan keydown SEKALI SAJA — mencegah listener menumpuk tiap kali
  // user bolak-balik template ↔ kamera
  if (!_keydownRegistered) {
    _keydownRegistered = true;
    document.addEventListener("keydown", (e) => {
      const isSpace = e.code === "Space" || e.key === " " || e.key === "Spacebar";
      if (!isSpace) return;
      const tag = e.target?.tagName?.toLowerCase() ?? "";
      if (e.target?.isContentEditable || tag === "input" || tag === "textarea") return;
      e.preventDefault();
      if (captureBtn && !captureBtn.disabled) captureBtn.click();
    });
  }
};

backBtn.onclick = () => {
  // Pause video tapi JANGAN stop stream — menghindari getUserMedia ulang
  cameraVideo.pause();
  stageCamera.classList.add("hidden");
  stageTemplate.classList.remove("hidden");
};

// ── Kamera ───────────────────────────────────────────────────────────────────
async function startCamera() {
  // Kalau stream sudah aktif, tidak perlu request ulang
  if (_cameraStream && _cameraStream.active) {
    cameraVideo.srcObject = _cameraStream;
    await cameraVideo.play().catch(console.warn);
    startAntiSleep();
    return;
  }
  try {
    // Minta resolusi lebih rendah dari native supaya capture card tidak terlalu berat
    // Canvas capture tetap 1280×720 tapi stream diminta 720p
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width:  { ideal: 1280, max: 1920 },
        height: { ideal: 720,  max: 1080 },
        frameRate: { ideal: 24, max: 30 },  // 24fps cukup untuk photobooth, lebih ringan
      },
      audio: false,
    });
    _cameraStream         = stream;
    cameraVideo.srcObject = stream;
    await cameraVideo.play();
    startAntiSleep();
  } catch (err) {
    alert("Gagal mengakses kamera: " + err.message);
    console.error(err);
  }
}

let _antiSleepInterval = null;
const _antiSleepCanvas = document.createElement("canvas");
_antiSleepCanvas.width  = 32;   // kecil saja, tidak butuh banyak memory
_antiSleepCanvas.height = 18;
const _antiSleepCtx = _antiSleepCanvas.getContext("2d");

function startAntiSleep() {
  if (_antiSleepInterval) return;
  _antiSleepInterval = setInterval(() => {
    if (!cameraVideo || cameraVideo.readyState < 2) return;
    // Gambar 1 frame kecil — cukup untuk "sentuh" stream
    _antiSleepCtx.drawImage(cameraVideo, 0, 0, 32, 18);
    // Paksa reflow kecil pada video element agar browser tidak idle-optimize stream
    cameraVideo.style.willChange = "transform";
    requestAnimationFrame(() => { cameraVideo.style.willChange = ""; });
  }, 90_000); // setiap 90 detik (kamera sleep di 3 menit = 180 detik)
}

function stopAntiSleep() {
  if (_antiSleepInterval) { clearInterval(_antiSleepInterval); _antiSleepInterval = null; }
}

// ── Shutter & countdown sounds ────────────────────────────────────────────────
let shutterFlashEl = null;
function flashScreen(duration = 160) {
  if (!shutterFlashEl) {
    shutterFlashEl = document.createElement("div");
    shutterFlashEl.className = "shutter-flash";
    document.body.appendChild(shutterFlashEl);
  }
  shutterFlashEl.style.transition = `opacity ${duration}ms ease-out`;
  shutterFlashEl.style.opacity    = "1";
  void shutterFlashEl.offsetWidth;
  setTimeout(() => {
    shutterFlashEl.style.opacity = "0";
    setTimeout(() => { shutterFlashEl?.remove(); shutterFlashEl = null; }, duration);
  }, 30);
}

// Reuse AudioContext tunggal — tidak buat ctx baru tiap bunyi
function playShutter() {
  try {
    const ctx = getAudioCtx();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(1000, ctx.currentTime);
    g.gain.setValueAtTime(1, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.5,    ctx.currentTime + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.16);
  } catch(e) { flashScreen(160); }
}

function playCountdown() {
  try {
    const ctx = getAudioCtx();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(1000, ctx.currentTime);
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.5,    ctx.currentTime + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.16);
  } catch(e) {}
}

function showCountdownAnim(n) {
  return new Promise(resolve => {
    playCountdown();
    countdownEl.style.opacity    = 1;
    countdownEl.innerText        = n;
    countdownEl.style.transform  = "scale(1.2)";
    countdownEl.style.transition = "transform 300ms ease, opacity 200ms";
    setTimeout(() => { countdownEl.style.transform = "scale(1.0)"; }, 80);
    setTimeout(() => { countdownEl.style.opacity = 0; resolve(); }, 900);
  });
}

// Dimensi canvas output — disamakan dengan rasio template asli (1176:3544)
const CANVAS_W = 1176;
const CANVAS_H = 3544;

// Koordinat frame hitam yang diukur piksel per piksel dari template
const FRAME_DEFS = [
  { x: 154, y:  539, w: 872, h:  729 },   // Frame 1 (atas)
  { x: 154, y: 1511, w: 872, h:  729 },   // Frame 2 (tengah)
  { x: 154, y: 2490, w: 872, h:  729 },   // Frame 3 (bawah)
];

function captureImage() {
  const canvas = document.createElement("canvas");
  canvas.width = 1280; canvas.height = 720;
  canvas.getContext("2d").drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/png");
  canvas.width = 0; canvas.height = 0;
  return dataUrl;
}

async function mergeImages(listOfBase64, overlaySrc) {
  const canvas = document.createElement("canvas");
  canvas.width  = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < FRAME_DEFS.length; i++) {
    const frame = FRAME_DEFS[i];
    const img   = await loadImage(listOfBase64[i]);

    const camW = img.width;
    const camH = img.height;

    const scale     = frame.h / camH;
    const srcScaledW = frame.w / scale;
    const srcX      = Math.round((camW - srcScaledW) / 2);
    const srcW      = Math.round(srcScaledW);

    ctx.drawImage(img, srcX, 0, srcW, camH, frame.x, frame.y, frame.w, frame.h);
    img.src = "";
  }

  const overlay = await loadImage(overlaySrc);
  ctx.drawImage(overlay, 0, 0, CANVAS_W, CANVAS_H);
  overlay.src = "";

  const result = canvas.toDataURL("image/png");
  canvas.width = 0; canvas.height = 0;
  return result;
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload  = () => res(img);
    img.onerror = e  => rej(e);
    img.src = src;
  });
}

captureBtn.onclick = async () => {
  captureBtn.disabled = true;
  const captures = [];
  for (let i = 0; i < 3; i++) {
    for (let n = 5; n >= 1; n--) await showCountdownAnim(n);
    playShutter(); flashScreen(160);
    captures.push(captureImage());
    await new Promise(r => setTimeout(r, 500));
  }
  const finalData = await mergeImages(captures, selectedTemplate);
  // Bersihkan array captures — tiap item adalah string base64 besar
  captures.length = 0;
  previewFinal.src = finalData;
  previewPopup.classList.remove("hidden");
  captureBtn.disabled = false;
};

// ── Simpan foto ──────────────────────────────────────────────────────────────
saveBtn.onclick = async () => {
  try {
    saveBtn.disabled = true;
    const base64 = previewFinal.src;
    const res    = await fetch("/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64, sessionId: SESSION_ID }),
    });
    const data = await res.json();
    if (!data?.path) alert("Gagal menyimpan");
    previewPopup.classList.add("hidden");
    // Lepas base64 besar dari memory setelah berhasil dikirim ke server
    previewFinal.src = "";
  } catch (err) {
    console.error(err); alert("Error saat menyimpan: " + err.message);
  } finally {
    saveBtn.disabled = false;
  }
};

retakeBtn.onclick = () => {
  previewPopup.classList.add("hidden");
  // Lepas base64 dari memory
  previewFinal.src = "";
};

// ── SSE ───────────────────────────────────────────────────────────────────────
let evtSource = null;
function startSSE() {
  if (evtSource) return;
  evtSource = new EventSource("/events");
  evtSource.addEventListener("saved", e => {
    try {
      const d = JSON.parse(e.data);
      // Hanya tampilkan foto dari sesi ini
      if (!d.sessionId || d.sessionId === SESSION_ID) {
        addSavedItem(d.path, d.filename, d.date);
      }
    } catch (err) { console.error(err); }
  });
  evtSource.onopen  = () => console.log("SSE connected");
  evtSource.onerror = e  => console.warn("SSE error", e);
}

function updateSavedCount() {
  savedCountEl.textContent = savedPhotoCount;
  if (savedPhotoCount > 0) {
    endSessionBtn.classList.remove("hidden");
  }
}

function addSavedItem(publicPath, filename, dateFolder) {
  savedPhotoCount++;
  updateSavedCount();

  const item = document.createElement("div");
  item.className = "saved-item";

  const img  = document.createElement("img");
  img.src    = publicPath;
  img.alt    = filename;

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.innerHTML = `<div>${filename}</div><div>${dateFolder}</div>`;

  const del       = document.createElement("button");
  del.textContent = "Hapus";
  del.style.marginLeft = "auto";

  del.onclick = async () => {
    if (!confirm("Hapus file dari disk?")) return;
    del.disabled = true;
    try {
      let sendPath = publicPath;
      try { sendPath = new URL(publicPath, window.location.href).pathname; } catch(e) {}

      const res  = await fetch("/delete-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: sendPath }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data && data.success) {
        item.remove();
        savedPhotoCount = Math.max(0, savedPhotoCount - 1);
        updateSavedCount();
      } else {
        alert("Gagal menghapus: " + (data?.error ?? res.statusText));
      }
    } catch (err) {
      alert("Error saat menghapus: " + err.message);
    } finally {
      del.disabled = false;
    }
  };

  item.appendChild(img);
  item.appendChild(meta);
  item.appendChild(del);
  savedList.prepend(item);
}

// ── Akhiri sesi & upload ke Google Drive ─────────────────────────────────────
endSessionBtn.onclick = () => startEndSessionFlow();

async function startEndSessionFlow() {
  // Konfirmasi
  if (!confirm(`Akhiri sesi dan upload ${savedPhotoCount} foto ke Google Drive?\n\nSesi: ${SESSION_ID}`)) return;

  // Hentikan timer
  stopTimer();

  // Sembunyikan stage kamera, tampilkan QR screen
  stageCamera.classList.add("hidden");
  stageQR.classList.remove("hidden");

  // Tampilkan state uploading
  qrUploading.classList.remove("hidden");
  qrSuccess.classList.add("hidden");
  qrError.classList.add("hidden");

  await doUploadAndShowQR();
}

// Dipanggil juga saat timer habis jika ada foto
async function autoEndSession() {
  stopAntiSleep();
  if (savedPhotoCount === 0) {
    // Tidak ada foto, langsung restart
    window.location.reload();
    return;
  }

  stageCamera.classList.add("hidden");
  stageTemplate.classList.add("hidden");
  stageQR.classList.remove("hidden");

  qrUploading.classList.remove("hidden");
  qrSuccess.classList.add("hidden");
  qrError.classList.add("hidden");

  await doUploadAndShowQR();
}

async function doUploadAndShowQR() {
  try {
    document.getElementById("uploadProgress").textContent =
      `Mengupload ${savedPhotoCount} foto dari sesi ${SESSION_ID}…`;

    const res  = await fetch("/gdrive/upload-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: SESSION_ID, dateFolder: DATE_FOLDER }),
    });
    const data = await res.json();

    if (!res.ok || !data.success) throw new Error(data.error || "Upload gagal");

    // Tampilkan QR sukses
    qrUploading.classList.add("hidden");
    qrSuccess.classList.remove("hidden");

    qrCodeImg.src           = data.qrDataUrl;
    qrFolderLink.innerHTML  = `<a href="${data.folderUrl}" target="_blank" style="color:#00eaff">${data.folderUrl}</a>`;
    qrFileCount.textContent = `${data.fileCount} foto berhasil diupload`;

    // Countdown restart otomatis (60 detik)
    startQRCountdown(60);

  } catch (err) {
    console.error("Upload error:", err);
    qrUploading.classList.add("hidden");
    qrError.classList.remove("hidden");
    qrErrorMsg.textContent = err.message;
  }
}

let qrCountdownInterval = null;
function startQRCountdown(seconds) {
  let remaining = seconds;
  qrCountdownEl.textContent = remaining;
  qrCountdownInterval = setInterval(() => {
    remaining--;
    qrCountdownEl.textContent = remaining;
    if (remaining <= 0) {
      clearInterval(qrCountdownInterval);
      window.location.reload();
    }
  }, 1000);
}

// Tombol "Sudah discan" — restart segera
qrDoneBtn.onclick = () => {
  clearInterval(qrCountdownInterval);
  window.location.reload();
};

// Retry upload
qrRetryBtn.onclick = async () => {
  qrError.classList.add("hidden");
  qrUploading.classList.remove("hidden");
  await doUploadAndShowQR();
};

// Lewati upload, langsung restart
qrSkipBtn.onclick = () => window.location.reload();

// ── Timer 5 menit ─────────────────────────────────────────────────────────────
let TimeInterval  = null;
let TimeRemaining = 300;

function formatTime(seconds) {
  const m = Math.floor(seconds / 60), s = seconds % 60;
  return String(m).padStart(2,"0") + ":" + String(s).padStart(2,"0");
}

function stopTimer() {
  if (TimeInterval) { clearInterval(TimeInterval); TimeInterval = null; }
}

function startTimer(durationSec = 300, showAlert = true) {
  stopTimer();
  TimeRemaining = durationSec;
  const el = document.getElementById("fiveMinTimer");
  if (el) el.textContent = formatTime(TimeRemaining);

  TimeInterval = setInterval(() => {
    TimeRemaining--;
    if (el) el.textContent = formatTime(TimeRemaining);
    if (TimeRemaining <= 0) {
      stopTimer();
      // Jika ada foto, upload & tampilkan QR. Jika tidak, langsung reload.
      autoEndSession();
    } else if (TimeRemaining <= 10) {
      el.classList.add("timer-warning");
    }
  }, 1000);
}