// 開発用 → 公開用 の反映(公開)・公開履歴・ロールバック。開発用サイトで、管理者だけが使えます。
// 実際の反映は Supabase の Edge Function「publish」が行います(GitHub の鍵はそこにだけ置いてあります)。
(function () {
  if (window.IS_DESKTOP_APP && !window.IS_DEV_APP) return; // デスクトップアプリは、開発用(VA-works Dev)だけで公開できます
  const REPO_URL = "https://github.com/Miyaexe/va-works";
  const prodHosts = (typeof CONFIG !== "undefined" && CONFIG.PROD_HOSTS) || [];

  // 公開用サイトかどうか(公開用: 登録済みのホスト / main ブランチのアドレス / 独自ドメイン)
  function isProdSite() {
    const hn = location.hostname;
    if (window.IS_DEV_APP || location.protocol === "file:" || hn === "localhost" || hn === "127.0.0.1") return false;
    if (prodHosts.includes(hn) || hn.includes("-git-main-")) return true;
    return !hn.endsWith(".vercel.app");
  }
  const DEV = !isProdSite();
  window.IS_DEV_SITE = DEV;
  if (!DEV) return; // 公開用サイトでは何も表示しない

  const $q = (s) => document.querySelector(s);
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === "class") e.className = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    kids.flat().forEach((c) => c != null && e.append(c.nodeType ? c : document.createTextNode(String(c))));
    return e;
  };

  // 開発用だけの見た目は、ここに書く(style.css を変えると、公開のときに公開用アプリの更新通知が出る)
  document.head.append(el("style", {}, ".rel-updates { max-height: 180px; overflow-y: auto; font-size: 13px; } .rel-update { display: flex; align-items: baseline; gap: 8px; padding: 3px 0; } .rel-update span { flex: 1; }"));

  // 開発用サイトの目印
  document.body.insertBefore(
    el("div", { id: "dev-banner", class: "dev-banner" }, window.IS_DEV_APP ? "開発用アプリ(確認用です。公開用アプリではありません)" : "開発用サイト(確認用プレビューです。公開用サイトではありません)"),
    document.body.firstChild
  );

  let isAdmin = false;
  let adminFor = null;
  async function checkAdmin() {
    const uid = typeof user !== "undefined" && user ? user.id : null;
    if (uid === adminFor) return;
    adminFor = uid;
    isAdmin = false;
    if (uid && sb) {
      const { data } = await sb.from("admins").select("user_id").eq("user_id", uid).maybeSingle();
      isAdmin = !!data;
    }
    const btn = $q("#btn-publish");
    if (btn) btn.hidden = !isAdmin;
  }

  // ログイン状態が変わったとき(画面の更新のたび)に管理者かどうかを確かめる
  const baseUpdateUserUI = window.updateUserUI;
  window.updateUserUI = function () {
    baseUpdateUserUI.apply(this, arguments);
    checkAdmin();
  };

  const btn = el("button", { id: "btn-publish", type: "button", class: "publish-btn", hidden: true, onClick: openRelease }, "公開");
  const settings = $q("#btn-settings");
  settings.parentNode.insertBefore(btn, settings);

  const dlg = el("dialog", { id: "release-dialog", class: "wide release" },
    el("h2", {}, "公開用サイトへの反映"),
    el("div", { class: "tabs" },
      el("button", { type: "button", class: "tab active", "data-rtab": "pub", onClick: () => showTab("pub") }, "公開する"),
      el("button", { type: "button", class: "tab", "data-rtab": "hist", onClick: () => showTab("hist") }, "公開履歴 / ロールバック")
    ),
    el("div", { class: "rel-body" },
      el("div", { id: "rel-pub" }),
      el("div", { id: "rel-hist", hidden: true })
    ),
    el("div", { class: "dialog-actions" }, el("button", { type: "button", id: "rel-close", onClick: () => dlg.close() }, "閉じる"))
  );
  document.body.append(dlg);

  function showTab(t) {
    dlg.querySelectorAll("[data-rtab]").forEach((b) => b.classList.toggle("active", b.dataset.rtab === t));
    $q("#rel-pub").hidden = t !== "pub";
    $q("#rel-hist").hidden = t !== "hist";
    if (t === "hist") loadHistory(); else loadStatus();
  }

  async function call(body) {
    const { data } = await sb.auth.getSession();
    const token = data && data.session ? data.session.access_token : "";
    const res = await fetch(CONFIG.SUPABASE_URL + "/functions/v1/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, apikey: CONFIG.SUPABASE_ANON_KEY },
      body: JSON.stringify(body),
    });
    let j = null;
    try { j = await res.json(); } catch (e) { /* 本文なし */ }
    if (!res.ok || !j || j.ok === false) {
      const msg = j && j.error ? j.error : "サーバーに接続できませんでした(" + res.status + ")";
      const err = new Error(msg);
      err.code = j && j.code;
      throw err;
    }
    return j;
  }

  async function openRelease() {
    if (!isAdmin) return;
    dlg.showModal();
    showTab("pub");
  }

  const fmtDate = (s) => new Date(s).toLocaleString("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  function changesView(ch) {
    if (ch && ch.rollbackTo) return el("p", { class: "muted" }, "「" + ch.rollbackTo + "」の内容に戻しました。");
    const commits = (ch && ch.commits) || [], files = (ch && ch.files) || [];
    if (!commits.length && !files.length) return el("p", { class: "muted" }, "変更はありません。");
    return el("div", { class: "rel-changes" },
      el("h4", {}, "変更内容(" + commits.length + "件)"),
      el("ul", {}, commits.slice().reverse().map((c) => el("li", {}, el("code", {}, c.sha), " ", c.message))),
      el("h4", {}, "変更したファイル(" + files.length + "件)"),
      el("ul", {}, files.map((f) => el("li", {}, el("code", {}, f.name), " ", el("span", { class: "muted" }, f.status + " +" + f.add + " -" + f.del))))
    );
  }

  // 公開時の「画面」の記録: アプリ全体(操作画面そのもの)を撮る。撮れなかったときは配線図のシートだけを記録する。
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const t = document.createElement("script");
      t.src = src; t.onload = resolve; t.onerror = () => reject(new Error("読み込めません"));
      document.head.append(t);
    });
  }

  function shrink(canvas, w) {
    const h = Math.round((canvas.height / canvas.width) * w);
    const s = document.createElement("canvas");
    s.width = w; s.height = h;
    const g = s.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
    g.drawImage(canvas, 0, 0, w, h);
    return s.toDataURL("image/jpeg", 0.72);
  }

  async function captureScreen() {
    // アプリ全体(UI)
    try {
      if (typeof window.html2canvas !== "function") await loadScript("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
      const wasOpen = dlg.open;
      if (wasOpen) dlg.close(); // 公開画面そのものは写さない
      try {
        const c = await window.html2canvas(document.body, { backgroundColor: "#ffffff", scale: 1, logging: false, useCORS: true, width: window.innerWidth, height: window.innerHeight, windowWidth: window.innerWidth, windowHeight: window.innerHeight });
        return shrink(c, 1100);
      } finally {
        if (wasOpen && !dlg.open) dlg.showModal();
      }
    } catch (e) { /* 配線図だけの記録に切り替える */ }
    try {
      if (typeof renderCanvas !== "function") return null;
      return shrink(await renderCanvas(), 960);
    } catch (e) {
      return null;
    }
  }

  // 未公開のアップデート(前の公開のあとに開発用で行った変更)を一覧にする。
  // チェックを付けたものが「アップデート内容」に1行ずつ並ぶ(手で直した文章はそのまま残る)。
  function updatesPicker(commits, notes, onChange) {
    const items = commits.map((c) => {
      const line = "・" + c.message;
      const box = el("input", { type: "checkbox" });
      box.checked = true;
      box.addEventListener("change", () => {
        const lines = notes.value.split("\n").filter((l) => l !== line);
        if (box.checked) lines.push(line);
        notes.value = lines.join("\n").replace(/^\n+/, "");
        onChange();
      });
      return { line, box, row: el("label", { class: "rel-update" }, box, el("span", {}, c.message), el("code", {}, c.sha)) };
    });
    notes.value = items.map((i) => i.line).join("\n");
    return el("div", {},
      el("h4", {}, "今回まとめて公開するアップデート(" + items.length + "件)"),
      el("p", { class: "muted" }, "チェックを外すと、アップデート内容の文章から外れます(変更そのものは、すべて公開されます)。"),
      el("div", { class: "rel-updates" }, items.map((i) => i.row))
    );
  }

  async function loadStatus() {
    const box = $q("#rel-pub");
    box.textContent = "確認中...";
    let st;
    try {
      st = await call({ action: "status" });
    } catch (e) {
      box.textContent = "";
      box.append(el("p", { class: "msg" }, e.code === "no_token"
        ? "GitHub のアクセストークンが未設定です。Supabase の Edge Functions → Secrets に GITHUB_TOKEN を追加してください。"
        : e.message));
      return;
    }
    box.textContent = "";
    const verIn = el("input", { id: "rel-version", type: "text", maxlength: "40", value: st.nextVersion });
    const notes = el("textarea", { id: "rel-notes", rows: "6", maxlength: "1000", placeholder: "例: 機材リストの重複確認を追加しました" });
    const msg = el("p", { class: "msg", id: "rel-msg" });
    const go = el("button", { type: "button", class: "primary", id: "rel-go", disabled: st.sameAsLive }, "公開用サイトに公開する");
    const NOTES_MAX = 1000; // サーバー側はこれより後ろを切り捨てる
    const count = el("span", { class: "muted" });
    const updateCount = () => {
      const n = notes.value.length;
      count.textContent = n + " / " + NOTES_MAX + "文字" + (n > NOTES_MAX ? "(長すぎます。短くしてください)" : "");
      count.className = n > NOTES_MAX ? "msg" : "muted";
    };
    notes.addEventListener("input", updateCount);
    const commits = (st.changes && st.changes.commits) || [];
    const picker = !st.sameAsLive && commits.length ? updatesPicker(commits, notes, updateCount) : null;
    updateCount();
    go.addEventListener("click", async () => {
      if (notes.value.length > NOTES_MAX) { msg.textContent = "アップデート内容は" + NOTES_MAX + "文字以内にしてください"; notes.focus(); return; }
      if (!notes.value.trim()) { msg.textContent = "アップデート内容を入力してください(PCアプリの更新通知に表示されます)"; notes.focus(); return; }
      msg.textContent = "";
      const ok = await askConfirm("開発用の内容を公開用サイトに反映します。公開用サイトの利用者には直ちに反映されます。\n\nバージョン: " + verIn.value, "公開する");
      if (!ok) return;
      go.disabled = true;
      msg.textContent = "公開処理中です...(画面の記録を作成しています)";
        await new Promise((r) => setTimeout(r, 50));
      try {
        const screenshot = await captureScreen();
        await call({ action: "publish", version: verIn.value, notes: notes.value, screenshot });
        toast("公開しました(" + verIn.value + ")。数十秒で公開用サイトに反映されます");
        showTab("hist");
      } catch (e) {
        msg.textContent = e.message;
        go.disabled = false;
      }
    });
    // 開発用アプリに入っている版が古いと、確認していない変更まで公開してしまうので知らせる
    const stale = window.IS_DEV_APP && window.DEV_BUILD_SHA && window.DEV_BUILD_SHA !== st.devSha;
    box.append(...[
      stale ? el("p", { class: "msg" }, "このアプリ(" + window.DEV_BUILD_SHA + ")は最新の開発版(" + st.devSha + ")と異なります。公開されるのは最新の開発版です。アップデートして確認してから公開してください。") : null,
      el("p", {}, "開発用: ", el("code", {}, st.devSha), " / 公開中: ", el("code", {}, st.mainSha), st.live ? "  (最新の記録: " + st.live.version + ")" : ""),
      st.sameAsLive ? el("p", { class: "muted" }, "開発用と公開用は同一の内容です。公開する変更はありません。") : null,
      picker,
      el("label", { class: "field" }, "バージョン", verIn),
      el("label", { class: "field" }, "アップデート内容(必須・PCアプリの更新通知に表示されます)", notes, count),
      el("div", { class: "rel-scroll" }, changesView(st.changes)),
      msg,
      el("div", { class: "dialog-actions" }, go)
    ].filter(Boolean));
  }

  async function loadHistory() {
    const box = $q("#rel-hist");
    box.textContent = "読み込み中...";
    const { data, error } = await sb.from("releases").select("*").order("created_at", { ascending: false }).limit(50);
    box.textContent = "";
    if (error) { box.append(el("p", { class: "msg" }, error.message)); return; }
    if (!data.length) { box.append(el("p", { class: "muted" }, "まだ公開の履歴はありません。")); return; }
    const list = el("div", { class: "rel-list" });
    data.forEach((r, i) => {
      const detail = el("div", { class: "rel-detail", hidden: true }, changesView(r.changes));
      const row = el("div", { class: "rel-item" },
        el("div", { class: "rel-head" },
          el("b", {}, r.version),
          el("span", { class: "rel-kind " + r.kind }, r.kind === "rollback" ? "ロールバック" : "公開"),
          i === 0 ? el("span", { class: "rel-live" }, "現在公開中") : null,
          el("span", { class: "muted" }, fmtDate(r.created_at))
        ),
        r.notes ? el("div", { class: "hist-note" }, r.notes) : null,
        r.screenshot ? el("img", { class: "rel-shot", src: r.screenshot, alt: "公開時の画面", title: "クリックで拡大", onClick: () => window.open(r.screenshot, "_blank") }) : null,
        el("div", { class: "rel-actions" },
          el("button", { type: "button", onClick: () => { detail.hidden = !detail.hidden; } }, "変更内容"),
          r.preview_url ? el("a", { class: "btnlike", href: r.preview_url, target: "_blank", rel: "noopener" }, "プレビューを開く") : null,
          r.tag ? el("a", { class: "btnlike", href: REPO_URL + "/tree/" + encodeURIComponent(r.tag), target: "_blank", rel: "noopener" }, "コードを見る") : null,
          i === 0 ? null : el("button", { type: "button", class: "danger", onClick: () => rollback(r) }, "この版に戻す")
        ),
        detail
      );
      list.append(row);
    });
    box.append(list);
  }

  async function rollback(r) {
    const ok = await askConfirm("公開用サイトを「" + r.version + "」の内容に戻します。よろしいですか?\n開発用サイトは変更されません。", "この版に戻す");
    if (!ok) return;
    try {
      await call({ action: "rollback", release_id: r.id });
      toast("「" + r.version + "」に戻しました。数十秒で公開用サイトに反映されます");
      loadHistory();
    } catch (e) {
      toast(e.message);
    }
  }

  checkAdmin();
})();
