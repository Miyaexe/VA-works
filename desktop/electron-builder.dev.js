// 開発用アプリ(VA-works Dev)のビルド設定。公開用アプリと並べてインストールできるよう、名前・ID・アイコン・更新の配信先を分ける。
const base = require("./package.json").build;

module.exports = {
  ...base,
  appId: "com.vaworks.desktop.dev",
  productName: "VA-works Dev",
  artifactName: "VA-works-Dev-Setup-${version}.${ext}",
  extraMetadata: { name: "va-works-desktop-dev", productName: "VA-works Dev" },
  directories: { output: "dist", buildResources: "build" },
  // アプリのウィンドウのアイコン(main.js が build/icon.png を読む)も赤にする
  files: ["main.js", "preload.js", "app/**/*", "package.json", { from: "build", to: "build", filter: ["icon-dev.png"] }],
  win: { ...base.win, icon: "build/icon-dev.png" },
  nsis: { ...base.nsis, shortcutName: "VA-works Dev" },
  fileAssociations: [], // .vawk のダブルクリックは、公開用アプリのままにする
  // 開発用の更新は、固定の Releases(desktop-dev・プレリリース)から取る。公開用アプリの更新には混ざらない
  publish: [{ provider: "generic", url: "https://github.com/Miyaexe/VA-works/releases/download/desktop-dev/" }],
};
