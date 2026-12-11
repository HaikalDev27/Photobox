// server.js
const express = require("express");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { google } = require("googleapis");
const QRCode = require("qrcode");

const app = express();
app.use(express.json({ limit: "100mb" }));
app.use(express.static("public"));

// ── Google Drive OAuth2 setup ──────────────────────────────────────────────
// Isi CLIENT_ID, CLIENT_SECRET, dan REDIRECT_URI sesuai Google Cloud Console kamu
const CLIENT_ID     = "682257308252-kb7gkpu6e2u1cihpe7pt302d364oa1nt.apps.googleusercontent.com";
const CLIENT_SECRET = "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";
const REDIRECT_URI  = "http://localhost:3000/oauth2callback";

// Token disimpan di file lokal supaya tidak perlu login ulang tiap restart
const TOKEN_PATH = path.join(__dirname, "gdrive_token.json");

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

function loadToken() {
  try {
    if (fs.existsSync(TOKEN_PATH)) {
      const token = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8"));
      oauth2Client.setCredentials(token);
      return true;
    }
  } catch (e) {
    console.warn("Gagal membaca token:", e.message);
  }
  return false;
}
loadToken();

// Simpan token setelah refresh otomatis
oauth2Client.on("tokens", (tokens) => {
  if (tokens.refresh_token || tokens.access_token) {
    const current = fs.existsSync(TOKEN_PATH)
      ? JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8"))
      : {};
    const merged = { ...current, ...tokens };
    fs.writeFileSync(TOKEN_PATH, JSON.stringify(merged, null, 2));
  }
});

// ── Local file storage ─────────────────────────────────────────────────────
const picturesDir = path.join(os.homedir(), "Pictures");
const baseOutput  = path.join(picturesDir, "Photobox");
if (!fs.existsSync(baseOutput)) fs.mkdirSync(baseOutput, { recursive: true });
app.use("/saved", express.static(baseOutput));

// ── SSE ───────────────────────────────────────────────────────────────────
let sseClients = [];
app.get("/events", (req, res) => {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  res.flushHeaders();
  const clientId = Date.now();
  sseClients.push({ id: clientId, res });
  const keepAlive = setInterval(() => res.write(`: keep-alive\n\n`), 20000);
  req.on("close", () => {
    clearInterval(keepAlive);
    sseClients = sseClients.filter(c => c.id !== clientId);
  });
});

function pushEvent(eventName, data) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach(c => c.res.write(payload));
}

// ── Simpan foto lokal ─────────────────────────────────────────────────────
app.post("/save", (req, res) => {
  try {
    const { imageBase64, sessionId } = req.body;
    if (!imageBase64) return res.status(400).json({ error: "no image" });

    const today = new Date();
    const folderName =
      today.getFullYear() + "-" +
      String(today.getMonth() + 1).padStart(2, "0") + "-" +
      String(today.getDate()).padStart(2, "0");

    // Struktur: baseOutput/<tanggal>/<sessionId>/
    const sessionFolder = path.join(baseOutput, folderName, sessionId || "session_default");
    if (!fs.existsSync(sessionFolder)) fs.mkdirSync(sessionFolder, { recursive: true });

    const filename = "photobox_" + Date.now() + ".png";
    const filepath = path.join(sessionFolder, filename);
    const base64Data = imageBase64.replace(/^data:image\/png;base64,/, "");
    fs.writeFileSync(filepath, base64Data, "base64");

    const publicUrl = `/saved/${folderName}/${sessionId || "session_default"}/${filename}`;
    pushEvent("saved", { path: publicUrl, filename, date: folderName, sessionId });
    res.json({ status: "ok", path: publicUrl, filepath });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ── Hapus foto lokal ──────────────────────────────────────────────────────
app.post("/delete-image", async (req, res) => {
  try {
    let publicPath = req.body.path || req.body.publicPath || "";
    if (!publicPath) return res.status(400).json({ error: "Missing path" });
    try {
      if (publicPath.startsWith("http://") || publicPath.startsWith("https://")) {
        publicPath = new URL(publicPath).pathname;
      }
    } catch (e) {}
    if (!publicPath.startsWith("/")) publicPath = "/" + publicPath;
    if (!publicPath.startsWith("/saved/")) return res.status(400).json({ error: "Invalid public path" });

    const relPathPosix = publicPath.replace(/^\/saved\//, "");
    const segments    = relPathPosix.split("/").map(s => decodeURIComponent(s));
    const target      = path.resolve(baseOutput, path.join(...segments));
    const rel         = path.relative(path.resolve(baseOutput), target);
    if (rel.startsWith("..") || path.isAbsolute(rel))
      return res.status(400).json({ error: "Invalid path (outside baseOutput)" });

    const exists = await fs.promises.access(target, fs.constants.F_OK).then(() => true).catch(() => false);
    if (!exists) return res.status(404).json({ error: "not found", target });

    await fs.promises.unlink(target);
    pushEvent("deleted", { path: publicPath });
    return res.json({ success: true, deleted: true, path: publicPath });
  } catch (err) {
    console.error("delete-image error", err);
    return res.status(500).json({ error: err.message });
  }
});

// ── Google Drive: cek status auth ────────────────────────────────────────
app.get("/gdrive/status", (req, res) => {
  const creds = oauth2Client.credentials;
  const authed = !!(creds && (creds.access_token || creds.refresh_token));
  res.json({ authed });
});

// ── Google Drive: mulai OAuth flow ───────────────────────────────────────
app.get("/gdrive/auth", (req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/drive.file"],
  });
  res.redirect(url);
});

// ── Google Drive: OAuth callback ─────────────────────────────────────────
app.get("/oauth2callback", async (req, res) => {
  try {
    const { code } = req.query;
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);
    fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));
    res.send(`
      <html><body style="font-family:sans-serif;background:#0b0f12;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
        <div style="text-align:center">
          <h2 style="color:#00eaff">✅ Google Drive Terhubung!</h2>
          <p>Silakan tutup tab ini dan kembali ke aplikasi.</p>
          <script>setTimeout(()=>window.close(),2000)</script>
        </div>
      </body></html>
    `);
  } catch (err) {
    console.error("OAuth callback error:", err);
    res.status(500).send("Auth gagal: " + err.message);
  }
});

// ── Google Drive: helper cari / buat folder ──────────────────────────────
async function findOrCreateFolder(drive, name, parentId = null) {
  const qParts = [
    `name = '${name.replace(/'/g, "\\'")}'`,
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);

  const resp = await drive.files.list({
    q: qParts.join(" and "),
    fields: "files(id, name)",
    spaces: "drive",
  });

  if (resp.data.files.length > 0) return resp.data.files[0].id;

  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      ...(parentId ? { parents: [parentId] } : {}),
    },
    fields: "id",
  });
  return created.data.id;
}

// ── Google Drive: upload sesi ─────────────────────────────────────────────
// Body: { sessionId, dateFolder }
// Mengupload semua file dalam baseOutput/<dateFolder>/<sessionId>/ ke Drive
app.post("/gdrive/upload-session", async (req, res) => {
  try {
    const creds = oauth2Client.credentials;
    if (!creds || (!creds.access_token && !creds.refresh_token)) {
      return res.status(401).json({ error: "Belum terautentikasi ke Google Drive" });
    }

    const { sessionId, dateFolder } = req.body;
    if (!sessionId || !dateFolder) return res.status(400).json({ error: "sessionId dan dateFolder wajib diisi" });

    const localSessionDir = path.join(baseOutput, dateFolder, sessionId);
    if (!fs.existsSync(localSessionDir)) return res.status(404).json({ error: "Folder sesi tidak ditemukan" });

    const files = fs.readdirSync(localSessionDir).filter(f => f.endsWith(".png"));
    if (files.length === 0) return res.status(400).json({ error: "Tidak ada foto di sesi ini" });

    const drive = google.drive({ version: "v3", auth: oauth2Client });

    // Buat struktur folder: Hasil Photobooth > <tanggal> > <sessionId>
    const rootId   = await findOrCreateFolder(drive, "Hasil Photobooth");
    const dateId   = await findOrCreateFolder(drive, dateFolder, rootId);
    const sessId   = await findOrCreateFolder(drive, sessionId, dateId);

    // Upload tiap file
    for (const fname of files) {
      const fpath = path.join(localSessionDir, fname);
      await drive.files.create({
        requestBody: { name: fname, parents: [sessId] },
        media: { mimeType: "image/png", body: fs.createReadStream(fpath) },
        fields: "id",
      });
    }

    // Set permission publik agar bisa dibuka via link
    await drive.permissions.create({
      fileId: sessId,
      requestBody: { role: "reader", type: "anyone" },
    });

    const folderUrl = `https://drive.google.com/drive/folders/${sessId}`;

    // Generate QR code sebagai data URL
    const qrDataUrl = await QRCode.toDataURL(folderUrl, {
      width: 400,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.json({ success: true, folderUrl, qrDataUrl, fileCount: files.length });
  } catch (err) {
    console.error("gdrive upload error:", err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Saving to: ${baseOutput}`);
  console.log(`GDrive auth status: ${loadToken() ? "Token ditemukan" : "Belum login"}`);
});
