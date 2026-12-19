// デスクトップアプリ(Windows)専用の部品。ふつうのブラウザでは何もしません。
// アプリ本体が使っているブラウザの「ファイルを開く/保存/フォルダを選ぶ」の部品を、Windows 標準のダイアログに置き換えます。
// (これで script.js は、Chrome でもデスクトップアプリでも同じ作りのまま、ファイルへの上書き保存などが使えます)
(function () {
  const api = window.vawkDesktop;
  if (!api) return;
  window.IS_DESKTOP_APP = true;
  document.documentElement.classList.add("desktop-app");

  const abort = () => new DOMException("The user aborted a request.", "AbortError");
  const baseName = (p) => String(p).split(/[\\/]/).filter(Boolean).pop() || String(p);
  const asBytes = async (data) => {
    if (typeof data === "string") return new TextEncoder().encode(data);
    if (data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
    if (data && data.buffer) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return new Uint8Array(data);
  };

  // 保存先のファイル(パス)を、ブラウザの FileSystemFileHandle と同じ形で扱う
  function fileHandle(path) {
    return {
      kind: "file",
      name: baseName(path),
      path,
      async getFile() {
        const bytes = await api.readFile(path);
        return new File([bytes], baseName(path));
      },
      async createWritable() {
        const parts = [];
        return {
          async write(data) { parts.push(data); },
          async close() { await api.writeFile(path, await asBytes(new Blob(parts))); },
        };
      },
    };
  }

  function dirHandle(path) {
    return {
      kind: "directory",
      name: baseName(path),
      path,
      async queryPermission() { return "granted"; },
      async requestPermission() { return "granted"; },
      async getFileHandle(name) { return fileHandle(await api.pathInFolder(path, name)); },
    };
  }
  window.__desktopDirHandle = dirHandle;

  window.showOpenFilePicker = async () => {
    const p = await api.openFileDialog();
    if (!p) throw abort();
    return [fileHandle(p)];
  };
  window.showSaveFilePicker = async (opts) => {
    const p = await api.saveFileDialog((opts && opts.suggestedName) || "");
    if (!p) throw abort();
    return fileHandle(p);
  };
  window.showDirectoryPicker = async () => {
    const p = await api.pickFolder();
    if (!p) throw abort();
    return dirHandle(p);
  };

  // エクスプローラーで .vawk をダブルクリックして起動された / すでに起動中のアプリに渡されたとき
  async function openByPath(p) {
    try {
      const fh = fileHandle(p);
      await openVawkFile(await fh.getFile(), fh);
    } catch (e) {
      toast("ファイルを開けませんでした: " + (e && e.message ? e.message : e));
    }
  }
  api.onOpenFile(openByPath);
  window.addEventListener("load", () => api.ready());
})();
