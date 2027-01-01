// VA-works デスクトップ版(Electron)。Web 版の画面を同梱して開き、Windows のダイアログ・.vawk の関連付けに対応する。
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, net } = require("electron");
const fs = require("fs");
const path = require("path");

const isVawk = (p) => typeof p === "string" && p.toLowerCase().endsWith(".vawk");
const vawkFromArgs = (args) => args.slice(1).find((a) => isVawk(a) && fs.existsSync(a));

// 開発用アプリ(VA-works Dev)かどうか。名前・アイコンを分ける
const IS_DEV = app.getName() === "VA-works Dev";
const APP_ID = IS_DEV ? "com.vaworks.desktop.dev" : "com.vaworks.desktop";
const ICON = path.join(__dirname, "build", IS_DEV ? "icon-dev.png" : "icon.png");

let win = null;
let pendingOpen = vawkFromArgs(process.argv) || null; // 起動時に渡された .vawk(まだ画面の準備ができていない)
let rendererReady = false;
let installing = false; // 更新のための終了中は、「未保存」の確認を出さない

// 画面から書き込み・読み込みできるのは、ダイアログで選んだ/OS が渡したファイルと、選んだフォルダの中だけ
const allowedFiles = new Set();
const allowedDirs = new Set();
const norm = (p) => path.resolve(p).toLowerCase();
const inAllowedDir = (p) => [...allowedDirs].some((d) => norm(p).startsWith(d + path.sep));
const canTouch = (p) => typeof p === "string" && (allowedFiles.has(norm(p)) || inAllowedDir(p));

// ---- 設定(選んだ出力フォルダなど)の保存 ----
const configPath = () => path.join(app.getPath("userData"), "desktop-config.json");
function readConfig() { try { return JSON.parse(fs.readFileSync(configPath(), "utf8")); } catch (e) { return {}; } }
function writeConfig(c) { try { fs.writeFileSync(configPath(), JSON.stringify(c)); } catch (e) { /* 保存できなくても動く */ } }

function sendOpen(p) {
  if (!win || !rendererReady) { pendingOpen = p; return; }
  allowedFiles.add(norm(p));
  win.webContents.send("vawk:open-file", p);
  if (win.isMinimized()) win.restore();
  win.focus();
}

// 2つ目の起動は、すでに開いているアプリに .vawk を渡して終わる
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    const p = vawkFromArgs(argv);
    if (p) sendOpen(p);
    else if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId(APP_ID);
    Menu.setApplicationMenu(null);
    createWindow();
    startupCheck = checkUpdate(); // 画面の読み込みを待たずに、起動と同時に更新を確認しはじめる
  });
  app.on("window-all-closed", () => app.quit());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 960,
    minHeight: 600,
    title: IS_DEV ? "VA-works Dev" : "VA-works",
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    icon: ICON,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, "app", "index.html"));
  if (IS_DEV) win.on("page-title-updated", (e) => e.preventDefault()); // タイトルを「VA-works Dev」のままにする

  // 外のサイトへのリンクは、アプリの中ではなく標準のブラウザで開く
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file://")) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });

  // 未保存の変更があるまま閉じようとしたとき(画面側が beforeunload で止める)に、確認を出す
  win.webContents.on("will-prevent-unload", (e) => {
    if (installing) { e.preventDefault(); return; }
    const choice = dialog.showMessageBoxSync(win, {
      type: "question",
      buttons: ["キャンセル", "破棄して閉じる"],
      defaultId: 0,
      cancelId: 0,
      title: "VA-works",
      message: "未保存の変更があります。破棄して閉じますか?",
    });
    if (choice === 1) e.preventDefault(); // 閉じる(unload を許可)
  });
  win.on("closed", () => { win = null; rendererReady = false; });
}

// ---- 画面からの依頼 ----
ipcMain.on("vawk:ready", () => {
  rendererReady = true;
  if (pendingOpen) { const p = pendingOpen; pendingOpen = null; sendOpen(p); }
});

ipcMain.handle("vawk:open-dialog", async () => {
  const r = await dialog.showOpenDialog(win, { title: "VA-works ファイルを開く", properties: ["openFile"], filters: [{ name: "VA-works ファイル", extensions: ["vawk"] }] });
  if (r.canceled || !r.filePaths.length) return null;
  allowedFiles.add(norm(r.filePaths[0]));
  return r.filePaths[0];
});

ipcMain.handle("vawk:save-dialog", async (_e, suggestedName) => {
  const last = readConfig().lastDir;
  const safe = path.basename(suggestedName || "").replace(/[\\/:*?"<>|]/g, "_") || "va-works.vawk";
  const r = await dialog.showSaveDialog(win, { title: "保存", defaultPath: path.join(last && fs.existsSync(last) ? last : app.getPath("documents"), safe), filters: [{ name: "VA-works ファイル", extensions: ["vawk"] }] });
  if (r.canceled || !r.filePath) return null;
  allowedFiles.add(norm(r.filePath));
  writeConfig(Object.assign(readConfig(), { lastDir: path.dirname(r.filePath) }));
  return r.filePath;
});

ipcMain.handle("vawk:pick-folder", async () => {
  const r = await dialog.showOpenDialog(win, { title: "出力先のフォルダを選ぶ", properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths.length) return null;
  const dir = r.filePaths[0];
  allowedDirs.add(norm(dir));
  writeConfig(Object.assign(readConfig(), { folder: dir }));
  return dir;
});

ipcMain.handle("vawk:saved-folder", async () => {
  const dir = readConfig().folder;
  if (!dir || !fs.existsSync(dir)) return null;
  allowedDirs.add(norm(dir));
  return dir;
});

ipcMain.handle("vawk:path-in-folder", async (_e, dir, name) => {
  if (!allowedDirs.has(norm(String(dir)))) throw new Error("このフォルダには保存できません");
  const base = path.basename(String(name));
  if (!base || base !== String(name) || base.startsWith(".")) throw new Error("ファイル名が正しくありません");
  return path.join(dir, base);
});

ipcMain.handle("vawk:read", async (_e, p) => {
  if (!canTouch(p)) throw new Error("このファイルは開けません");
  return fs.promises.readFile(p);
});

ipcMain.handle("vawk:write", async (_e, p, bytes) => {
  if (!canTouch(p)) throw new Error("このファイルには保存できません");
  await fs.promises.writeFile(p, Buffer.from(bytes));
  return true;
});

// ---- 更新(GitHub の Releases にある新しいインストーラーを確認・ダウンロードして入れ替える) ----
function updater() {
  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  return autoUpdater;
}

ipcMain.handle("vawk:app-version", () => app.getVersion());

// アップデート内容(公開のときに書いたメモ)。GitHub の Releases の説明文から読む
function plainNotes(n) {
  if (!n) return "";
  if (Array.isArray(n)) n = n.map((x) => (x && x.note) || x).join("\n");
  return String(n).replace(/<li[^>]*>/gi, "・").replace(/<br\s*\/?>\n?/gi, "\n").replace(/<\/(p|li|h\d)>\n?/gi, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}
// ふつうは更新の確認と一緒に取れた説明文(fallback)を使う。空のときだけ GitHub に取りに行く(通信を1回減らして早く出す)
const isDefaultNote = (t) => /^Windows 用インストーラーです/.test(t);
async function releaseNotes(version, fallback) {
  const fromFeed = plainNotes(fallback);
  if (fromFeed) return isDefaultNote(fromFeed) ? "" : fromFeed;
  try {
    const res = await net.fetch("https://api.github.com/repos/Miyaexe/VA-works/releases/tags/desktop-v" + version, { headers: { Accept: "application/vnd.github+json", "User-Agent": "VA-works" }, signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const b = String((await res.json()).body || "").trim();
      if (!isDefaultNote(b)) return b;
    }
  } catch (_) { /* 取れなければ説明文なしで出す */ }
  return "";
}

async function checkUpdate() {
  const current = app.getVersion();
  if (!app.isPackaged) return { current, available: false, dev: true }; // 開発中(npm start)は更新しない
  try {
    const r = await updater().checkForUpdates();
    const version = r && r.updateInfo && r.updateInfo.version;
    const available = !!(r && (r.isUpdateAvailable !== undefined ? r.isUpdateAvailable : version && version !== current));
    const notes = available && !IS_DEV ? await releaseNotes(version, r.updateInfo.releaseNotes) : "";
    return { current, available, version, notes };
  } catch (e) {
    return { current, error: String((e && e.message) || e) };
  }
}

// 起動時に始めておいた確認の結果は、画面からの最初の依頼に渡す。2回目からは毎回あらためて確認する
let startupCheck = null;
ipcMain.handle("vawk:check-update", async () => {
  const early = startupCheck;
  startupCheck = null;
  const r = early && (await early);
  return r && !r.error ? r : checkUpdate();
});

ipcMain.handle("vawk:download-update", async () => {
  const u = updater();
  u.removeAllListeners("download-progress");
  u.on("download-progress", (p) => { if (win) win.webContents.send("vawk:update-progress", Math.round(p.percent || 0)); });
  await u.downloadUpdate();
  return true;
});

ipcMain.handle("vawk:quit-and-install", async () => {
  installing = true;
  setImmediate(() => updater().quitAndInstall(true, true)); // 静かに入れ替えて、終わったら自動で起動する
  return true;
});
