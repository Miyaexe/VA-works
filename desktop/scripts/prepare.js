// Web 版のファイルを desktop/app/ にコピーして、アプリに同梱する。
// ・Supabase の部品は、CDN ではなく同梱のファイルを使う(画面そのものはオフラインでも開く)
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "..");
const out = path.join(__dirname, "..", "app");
const DEV = process.argv.includes("--dev"); // 開発用アプリ(公開ボタンあり)
const FILES = ["index.html", "style.css", "config.js", "constants.js", "i18n.js", "desktop.js", "diagram.js", "xlsx.js", "script.js"];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
if (DEV) FILES.push("release.js");
for (const f of FILES) fs.copyFileSync(path.join(root, f), path.join(out, f));
// 開発用アプリの目印と、同梱したコードの版(公開画面で、最新の開発版かを確かめる)
if (DEV) fs.appendFileSync(path.join(out, "config.js"), `\nwindow.IS_DEV_APP = true;\nwindow.DEV_BUILD_SHA = ${JSON.stringify(String(process.env.GITHUB_SHA || "").slice(0, 7))};\n`);

const sbSrc = path.join(__dirname, "..", "node_modules", "@supabase", "supabase-js", "dist", "umd", "supabase.js");
if (!fs.existsSync(sbSrc)) throw new Error("supabase.js が見つかりません。先に npm install を実行してください");
fs.copyFileSync(sbSrc, path.join(out, "supabase.js"));

// index.html: CDN の Supabase を同梱版に、公開(release.js)は開発用アプリだけで読み込む
let html = fs.readFileSync(path.join(out, "index.html"), "utf8");
html = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"><\/script>/, '<script src="supabase.js"></script>');
if (!DEV) html = html.replace(/\s*<script src="release\.js"><\/script>/, "");
if (html.includes("cdn.jsdelivr.net")) throw new Error("index.html に CDN の読み込みが残っています");
fs.writeFileSync(path.join(out, "index.html"), html);
console.log("desktop/app を作りました(" + (FILES.length + 1) + " ファイル)");
