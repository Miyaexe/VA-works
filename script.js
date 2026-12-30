// VA-works アプリ本体

const configured =
  CONFIG.SUPABASE_URL && !CONFIG.SUPABASE_URL.includes("YOUR_") &&
  CONFIG.SUPABASE_ANON_KEY && !CONFIG.SUPABASE_ANON_KEY.includes("YOUR_");
const sb = configured ? supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY) : null;

const $ = (s) => document.querySelector(s);
const svg = $("#artboard");

// ---------- 状態 ----------
let user = null;
let equipmentList = [];
let equipmentLoaded = false;
let project = newProject();
let selectedCardId = null;
let zoom = 0.7;
let printMode = false; // 印刷中は、出力と同じ(A3の枠で切り抜いた)絵にする
let dirty = false;
let saving = false;

function newProject() {
  return { source: null, fileHandle: null, fileName: "", eventName: "", venue: "", author: "", version: 0, cards: [], connections: [] };
}

// ---------- 小さな道具 ----------
function h(tag, props, ...children) {
  const e = document.createElement(tag);
  let pendingValue;
  Object.entries(props || {}).forEach(([k, v]) => {
    if (k === "class") e.className = v;
    else if (k === "value") pendingValue = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  });
  children.flat().forEach((c) => {
    if (c == null || c === false) return;
    e.append(c.nodeType ? c : document.createTextNode(c));
  });
  if (pendingValue !== undefined) e.value = pendingValue;
  return e;
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3800);
}

function fmtDate(s) {
  return new Date(s).toLocaleString("ja-JP");
}

function markDirty() {
  dirty = true;
  $("#dirty").hidden = false;
}

const getCard = (id) => project.cards.find((c) => c.id === id);
const portOf = (card, portId) => expandPorts(card.equipment.ports).find((p) => p.id === portId);
const isPortUsed = (cardId, portId) =>
  project.connections.some(
    (cn) => (cn.from.card === cardId && cn.from.port === portId) || (cn.to.card === cardId && cn.to.port === portId)
  );

// ---------- 描画 ----------
// ドラッグ中は1フレームに1回だけ描き直す(ルート計算があるため)
let drawQueued = false;
function scheduleDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    draw();
  });
}

function draw() {
  project.cards.forEach(fitCardInSheet); // カードは常にシートの中に収める
  renderDiagram(svg, project, { selectedId: printMode ? null : selectedCardId, zoom: printMode ? 1 : zoom, forExport: printMode });
  const total = project.cards.reduce((s, c) => s + (Number(c.equipment.power_w) || 0), 0);
  $("#total-power").textContent = "合計消費電力: " + Math.round(total * 100) / 100 + " W";
  const ft = $("#sheet-footer");
  if (ft) {
    ft.textContent = "";
    const add = (txt, bold) => { const e = document.createElement(bold ? "b" : "span"); e.textContent = txt; ft.appendChild(e); };
    add("イベント名: " + (project.eventName || "(未設定)"), true);
    if (project.venue) add("会場: " + project.venue);
    add("作成者: " + (project.author || "(未設定)"));
    add("Ver. " + (project.version || "—"), true);
    add("合計消費電力: " + Math.round(total * 100) / 100 + " W");
    add(new Date().toLocaleDateString("ja-JP"));
  }
  $("#version-badge").textContent = project.version ? "Ver. " + project.version : "Ver. —(未保存)";
  $("#dirty").hidden = !dirty;
}

function render() {
  draw();
  renderInspector();
}

function fitZoom() {
  const wrap = $("#canvas-scroll");
  zoom = clamp((wrap.clientWidth - 40) / ART_W, 0.3, 1.5);
  draw();
  scrollToSheet();
}

// シート(A3の枠)の左上が見える位置までスクロールする
function scrollToSheet() {
  const sc = $("#canvas-scroll");
  sc.scrollLeft = (0 - CANVAS_BOUNDS.x0) * zoom - 20 + 20; // 左端の余白ぶん進める(+20 は内側の余白)
  sc.scrollTop = (0 - CANVAS_BOUNDS.y0) * zoom;
}

// ---------- 機材ライブラリ ----------
let libGroup = ""; // 大枠の絞り込み(""=すべて / "Visual" / "Audio")

// カテゴリの絞り込み欄を、選んだ大枠に合わせて作り直す
function rebuildCategoryFilter() {
  const sel = $("#eq-category");
  const prev = sel.value;
  sel.innerHTML = "";
  sel.append(h("option", { value: "" }, libGroup ? libGroup + " のすべてのカテゴリ" : "すべてのカテゴリ"));
  CATEGORY_GROUPS.filter((g) => !libGroup || g.name === libGroup).forEach((g) => {
    if (libGroup) g.categories.forEach((c) => sel.append(h("option", { value: c }, c)));
    else sel.append(h("optgroup", { label: g.name }, g.categories.map((c) => h("option", { value: c }, c))));
  });
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : "";
}

function buildGroupTabs() {
  const box = $("#eq-groups");
  box.innerHTML = "";
  [{ name: "", label: "すべて" }].concat(CATEGORY_GROUPS.map((g) => ({ name: g.name, label: g.name }))).forEach((g) => {
    box.append(
      h(
        "button",
        {
          type: "button",
          class: g.name === libGroup ? "active" : "",
          onClick: () => {
            libGroup = g.name;
            buildGroupTabs();
            rebuildCategoryFilter();
            renderLibrary();
          },
        },
        g.label
      )
    );
  });
}

async function loadEquipment() {
  if (!sb) return;
  const { data, error } = await sb.from("equipment").select("*");
  if (error) {
    toast("機材の読み込みに失敗しました: " + error.message);
    return;
  }
  // カテゴリの並び順(CATEGORIES の順)→ 製品名の順。一覧にないカテゴリは最後
  const catIndex = (c) => (CATEGORIES.indexOf(c) === -1 ? 999 : CATEGORIES.indexOf(c));
  equipmentLoaded = true;
  equipmentList = (data || []).sort((a, b) => catIndex(a.category) - catIndex(b.category) || a.name.localeCompare(b.name, "ja"));
  const acc = $("#acc-list");
  acc.innerHTML = "";
  equipmentList
    .filter((e) => /Accessories/.test(e.category))
    .forEach((e) => acc.append(h("option", { value: e.name })));
  pruneFavorites();
  renderLibrary();
}

// 削除された機材のお気に入りを整理する(機材一覧の読み込みに成功しているときだけ)
function pruneFavorites() {
  if (!equipmentLoaded || !user) return;
  const ids = new Set(equipmentList.map((e) => e.id));
  const kept = settings.favorites.filter((id) => ids.has(id));
  if (kept.length !== settings.favorites.length) {
    settings.favorites = kept;
    storeSettings();
  }
}

function renderLibrary() {
  const q = $("#eq-search").value.trim().toLowerCase();
  const cat = $("#eq-category").value;
  const favOnly = $("#eq-fav-only").getAttribute("aria-pressed") === "true";
  $("#eq-fav-only").textContent = favOnly ? "♥" : "♡";
  const favs = new Set(settings.favorites);
  const ul = $("#eq-list");
  ul.innerHTML = "";
  const items = equipmentList.filter(
    (e) =>
      (!libGroup || groupOf(e.category) === libGroup) &&
      (!cat || e.category === cat) &&
      (!favOnly || favs.has(e.id)) &&
      (!q || (e.name + " " + (e.maker || "")).toLowerCase().includes(q))
  );
  if (!items.length) {
    ul.append(h("li", { class: "empty" }, equipmentList.length ? (favOnly ? "お気に入りの機材はありません(♡で追加できます)" : "該当する機材はありません") : "機材はまだ登録されていません"));
    return;
  }
  let lastGroup = null;
  let lastCategory = null;
  items.forEach((eq) => {
    const own = user && eq.created_by === user.id;
    const grp = groupOf(eq.category);
    if (!libGroup && grp !== lastGroup) {
      lastGroup = grp;
      ul.append(h("li", { class: "group-head" + (grp === "Audio" ? " audio" : "") }, grp || "その他"));
    }
    if (eq.category !== lastCategory) {
      lastCategory = eq.category;
      ul.append(h("li", { class: "cat-head" }, eq.category));
    }
    ul.append(
      h(
        "li",
        { class: "eq-item" },
        h("button", { class: "fav" + (favs.has(eq.id) ? " on" : ""), title: "お気に入り", "aria-pressed": favs.has(eq.id) ? "true" : "false", onClick: () => toggleFavorite(eq) }, favs.has(eq.id) ? "♥" : "♡"),
        h("div", { class: "name" }, eq.name),
        h("div", { class: "sub" }, [eq.maker, eq.category, eq.power_w ? eq.power_w + " W" : null].filter(Boolean).join(" ・ ")),
        h(
          "div",
          { class: "btns" },
          h("button", { class: "primary mini", onClick: () => addCard(eq) }, "＋ シートに追加"),
          own ? h("button", { class: "mini", onClick: () => openEquipmentDialog(eq) }, "編集") : null,
          own ? h("button", { class: "mini danger", onClick: () => deleteEquipment(eq) }, "削除") : null
        )
      )
    );
  });
}

function toggleFavorite(eq) {
  if (!requireLogin()) return; // お気に入りはアカウントごとに保存される
  const i = settings.favorites.indexOf(eq.id);
  if (i >= 0) settings.favorites.splice(i, 1);
  else settings.favorites.push(eq.id);
  storeSettings();
  renderLibrary();
}

async function deleteEquipment(eq) {
  if (!(await askConfirm("「" + eq.name + "」をライブラリから削除してもよろしいですか?(シート上のカードは残ります)"))) return;
  const { error } = await sb.from("equipment").delete().eq("id", eq.id);
  if (error) return toast("削除に失敗しました: " + error.message);
  await loadEquipment();
}

// ---------- シート操作 ----------
function addCard(eq) {
  const card = {
    id: uid(),
    name: eq.name,
    equipment: {
      id: eq.id,
      category: eq.category,
      name: eq.name,
      maker: eq.maker || "",
      power_w: eq.power_w == null ? null : Number(eq.power_w),
      ports: JSON.parse(JSON.stringify(eq.ports || [])),
    },
    x: 30,
    y: 30,
    resolution: "",
    scan: "", // "" 未選択 / "progressive" / "interlaced"
    fps: "",
    accessories: [],
  };
  placeNewCard(card);
  project.cards.push(card);
  selectedCardId = card.id;
  markDirty();
  render();
}

// 新しいカードは、ほかのカードと重ならない最初の空き場所(左上から、右へ・下へ)に置く
function placeNewCard(card) {
  const L = layoutCard(card);
  const GAP = 24;
  const rects = project.cards.map((c) => { const l = layoutCard(c); return { x0: c.x - GAP, y0: c.y - GAP, x1: c.x + l.w + GAP, y1: c.y + l.h + GAP }; });
  for (let y = 30; y <= 3000; y += 30) {
    for (let k = 0; k < 5; k++) {
      const x = 30 + k * (L.w + 30);
      if (!rects.some((r) => x < r.x1 && x + L.w > r.x0 && y < r.y1 && y + L.h > r.y0)) { card.x = x; card.y = y; return; }
    }
  }
  card.x = 30; card.y = 30 + project.cards.length * 30;
}

function removeCard(id) {
  project.cards = project.cards.filter((c) => c.id !== id);
  project.connections = project.connections.filter((cn) => cn.from.card !== id && cn.to.card !== id);
  selectedCardId = null;
  markDirty();
  render();
}

function addConnection(cardA, portIdA, cardB, portIdB) {
  const pa = portOf(cardA, portIdA);
  const pb = portOf(cardB, portIdB);
  if (!pa || !pb) return false;
  if (isPortUsed(cardA.id, portIdA) || isPortUsed(cardB.id, portIdB)) {
    toast("このポートはすでに接続されています");
    return false;
  }
  const o = orientPorts(pa, pb);
  if (!o) {
    toast("接続できません(コネクターの種類、または入力/出力の組み合わせが合いません)");
    return false;
  }
  const a = { card: cardA.id, port: pa.id };
  const b = { card: cardB.id, port: pb.id };
  const [from, to] = o[0] === pa ? [a, b] : [b, a];
  project.connections.push({ id: uid(), from: from, to: to });
  markDirty();
  render();
  return true;
}

// Quad は4本1組なので、どれか1本を消すと組ごと削除する
function removeConnection(id) {
  const target = project.connections.find((cn) => cn.id === id);
  if (!target) return;
  project.connections = project.connections.filter((cn) => (target.group ? cn.group !== target.group : cn.id !== id));
  markDirty();
  render();
}

// Quad: この機材の出力ポート4つ → 接続先機材の入力ポート4つ(1番目同士、2番目同士…で4本1組)
function addQuad(cardA, outIds, cardB, inIds) {
  if (outIds.some((id) => { const p = portOf(cardA, id); return !p || p.type !== "BNC"; })) {
    toast("Quad は BNC コネクターのみ対応しています");
    return false;
  }
  if (outIds.length !== 4 || new Set(outIds).size !== 4) {
    toast("Quad は、この機材の出力ポートを、重複しないように4つ選択してください");
    return false;
  }
  if (inIds.length !== 4 || new Set(inIds).size !== 4) {
    toast("Quad は接続先のポートを、重複しないように4つ選択してください");
    return false;
  }
  for (let i = 0; i < 4; i++) {
    const pa = portOf(cardA, outIds[i]);
    const pb = portOf(cardB, inIds[i]);
    if (!pa || !isOutputPort(pa) || isPortUsed(cardA.id, outIds[i])) {
      toast("この機材のポートは選択できません");
      return false;
    }
    if (!pb || isPortUsed(cardB.id, inIds[i]) || !canConnect(pa, pb)) {
      toast("接続できない組み合わせがあります(同じ種類のコネクター同士を選択してください)");
      return false;
    }
  }
  const group = uid();
  for (let i = 0; i < 4; i++)
    project.connections.push({
      id: uid(),
      mode: "quad",
      group: group,
      from: { card: cardA.id, port: outIds[i] },
      to: { card: cardB.id, port: inIds[i] },
    });
  markDirty();
  render();
  return true;
}

// 付け替えで一緒に動く線。旧形式の Quad(1つの出力ポートを4本で共有)は4本まとめて、通常は1本だけ
function movingSet(cn, isFrom) {
  if (!cn.group || !isFrom) return [cn];
  return project.connections.filter((x) => x.group === cn.group && x.from.card === cn.from.card && x.from.port === cn.from.port);
}

// ---------- 右パネル(インスペクター) ----------
function renderInspector() {
  const box = $("#inspector");
  box.innerHTML = "";
  const card = getCard(selectedCardId);

  if (!card) {
    const total = project.cards.reduce((s, c) => s + (Number(c.equipment.power_w) || 0), 0);
    box.append(h("h2", {}, "シート上の機材 (" + project.cards.length + "台)"));
    if (project.cards.length) {
      const ul = h("ul", { class: "sheet-list" });
      project.cards.forEach((c) =>
        ul.append(
          h(
            "li",
            {},
            h("span", {}, cardName(c)),
            h("button", { class: "mini", onClick: () => { selectedCardId = c.id; render(); } }, "選択")
          )
        )
      );
      box.append(ul, h("p", {}, "合計消費電力: " + Math.round(total * 100) / 100 + " W"));
    }
    return;
  }

  box.append(
    h("h2", {}, cardName(card)),
    h("p", { class: "muted" }, [card.equipment.name, card.equipment.maker, card.equipment.category, card.equipment.power_w ? card.equipment.power_w + " W" : null].filter(Boolean).join(" ・ ")),
    h(
      "div",
      { class: "add-row" },
      h("button", { onClick: () => { selectedCardId = null; render(); } }, "選択解除"),
      h("button", { class: "danger", onClick: async () => { if (await askConfirm("このカードをシートから外してもよろしいですか?(接続も削除されます)", "外す")) removeCard(card.id); } }, "シートから外す")
    )
  );

  // 名前(シート上だけで変更。ライブラリの機材は変わらない)
  box.append(
    h("h3", {}, "名前"),
    h(
      "div",
      { class: "insp-sec" },
      h(
        "label",
        {},
        "シート上の名前",
        h("input", {
          value: card.name != null ? card.name : card.equipment.name,
          placeholder: card.equipment.name,
          onInput: (e) => { card.name = e.target.value; markDirty(); draw(); },
        })
      )
    )
  );

  // 解像度(Visual の機材だけ)
  if (hasResolution(card)) box.append(
    h("h3", {}, "解像度"),
    h(
      "div",
      { class: "insp-sec" },
      h(
        "div",
        { class: "row2" },
        h("label", {}, "解像度", h("input", { list: "res-list", placeholder: "1920x1080", value: card.resolution, onInput: (e) => { card.resolution = e.target.value.trim(); markDirty(); draw(); } })),
        h("label", {}, "フレームレート", h("input", { list: "fps-list", placeholder: "59.94", value: card.fps, onInput: (e) => { card.fps = e.target.value.trim(); markDirty(); draw(); } }))
      ),
      h(
        "label",
        {},
        "走査方式",
        h(
          "select",
          { onChange: (e) => { card.scan = e.target.value; markDirty(); draw(); } },
          h("option", { value: "", selected: !card.scan }, "未選択"),
          h("option", { value: "progressive", selected: card.scan === "progressive" }, "プログレッシブ"),
          h("option", { value: "interlaced", selected: card.scan === "interlaced" }, "インターレース")
        )
      )
    )
  );

  box.append(accessorySection(card), connectionSection(card));
}

function accessorySection(card) {
  const sec = h("section", { class: "insp-sec" }, h("h3", {}, "アクセサリー"));
  const ul = h("ul", { class: "acc-list" });
  (card.accessories || []).forEach((a, i) =>
    ul.append(
      h(
        "li",
        {},
        h("span", {}, a),
        h("button", { class: "mini danger", onClick: () => { card.accessories.splice(i, 1); markDirty(); render(); } }, "✕")
      )
    )
  );
  if (!ul.children.length) ul.append(h("li", { class: "muted" }, "アクセサリーはありません"));
  const input = h("input", { list: "acc-list", placeholder: "例: Flight case / 吊りフレーム" });
  const add = () => {
    const v = input.value.trim();
    if (!v) return;
    card.accessories = card.accessories || [];
    card.accessories.push(v);
    markDirty();
    render();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  sec.append(ul, h("div", { class: "add-row" }, input, h("button", { onClick: add }, "追加")));
  return sec;
}

function connectionSection(card) {
  const sec = h("section", { class: "insp-sec" }, h("h3", {}, "接続先の登録"));

  // --- 登録済みの接続一覧(Quad は4本まとめて1行) ---
  const ul = h("ul", { class: "conn-list" });
  const seen = new Set();
  project.connections.forEach((cn) => {
    const isFrom = cn.from.card === card.id;
    if (!isFrom && cn.to.card !== card.id) return;
    if (cn.group) {
      if (seen.has(cn.group)) return;
      seen.add(cn.group);
    }
    const members = cn.group ? project.connections.filter((x) => x.group === cn.group) : [cn];
    const fromCard = getCard(cn.from.card);
    const toCard = getCard(cn.to.card);
    if (!fromCard || !toCard) return;
    const fps = [...new Set(members.map((m) => m.from.port))].map((id) => portOf(fromCard, id)).filter(Boolean);
    const tps = members.map((m) => portOf(toCard, m.to.port)).filter(Boolean);
    const fromText = fps.length ? fps.map(portText).join(", ") : "?";
    const toText = tps.map(portText).join(", ");
    const kind = cn.group ? "Quad " : "";
    const text = isFrom
      ? fromText + " → " + kind + cardName(toCard) + " / " + toText
      : toText + " ← " + kind + cardName(fromCard) + " / " + fromText;
    ul.append(
      h("li", {}, h("span", {}, text), h("button", { class: "mini danger", onClick: () => removeConnection(cn.id) }, "✕"))
    );
  });
  if (!ul.children.length) ul.append(h("li", { class: "muted" }, "接続はまだありません"));
  sec.append(ul);

  // --- 新しい接続 ---
  const others = project.cards.filter((c) => c.id !== card.id);
  if (!others.length) {
    return sec;
  }
  // この機材側は出力できる空きポートだけ(接続先は INPUT を持つ機材だけ)
  const outPorts = expandPorts(card.equipment.ports).filter((p) => !isPortUsed(card.id, p.id) && isOutputPort(p));
  if (!outPorts.length) {
    sec.append(h("p", { class: "muted" }, "出力に使用できる空きポートがありません。"));
    return sec;
  }

  const selMode = h(
    "select",
    {},
    h("option", { value: "single" }, "Single(1本)"),
    h("option", { value: "quad" }, "Quad(4本・BNCのみ)")
  );
  const mySels = h("div", { class: "conn-form" });
  const selCard = h("select", {});
  const targets = h("div", { class: "conn-form" });
  const note = h("p", { class: "muted" });
  const addBtn = h("button", { class: "primary" }, "接続を追加");

  const need = () => (selMode.value === "quad" ? 4 : 1);
  // Quad は BNC だけ
  const pool = () => (need() === 4 ? outPorts.filter((p) => p.type === "BNC") : outPorts);
  const portOpts = (list) => list.map((p) => h("option", { value: p.id }, portText(p)));
  const myPorts = () => [...mySels.querySelectorAll("select")].map((s) => outPorts.find((p) => p.id === s.value));
  // 接続先として選べるポート = 選んだ出力と同じコネクターの、空いている INPUT(IN/OUT 含む)
  const candidates = (oc, my) =>
    expandPorts(oc.equipment.ports).filter((p) => !isPortUsed(oc.id, p.id) && canConnect(my, p));
  // 出力ポートごとに、重複しない接続先を割り当てる(できなければ null)
  const assign = (oc) => {
    const mine = myPorts();
    if (mine.length !== need() || mine.some((p) => !p)) return null;
    if (new Set(mine.map((p) => p.id)).size !== mine.length) return null;
    const used = new Set();
    const out = [];
    for (const my of mine) {
      const c = candidates(oc, my).find((p) => !used.has(p.id));
      if (!c) return null;
      used.add(c.id);
      out.push(c.id);
    }
    return out;
  };

  // ポート1で選んだポートから順に、2〜4番目を自動で選ぶ(最後まで行ったら先頭に戻る)
  const autoMy = () => {
    const sels = [...mySels.querySelectorAll("select")];
    let pos = pool().findIndex((p) => p.id === sels[0].value);
    const taken = new Set([sels[0].value]);
    for (let i = 1; i < sels.length; i++) {
      for (let k = 1; k <= pool().length; k++) {
        const p = pool()[(pos + k) % pool().length];
        if (!taken.has(p.id)) { sels[i].value = p.id; taken.add(p.id); pos = pool().indexOf(p); break; }
      }
    }
  };
  // 接続先も同様に、ポート1の次から順に(出力ポートと同じコネクター種類のものだけ)
  const autoTargets = (oc, tsels) => {
    const order = expandPorts(oc.equipment.ports);
    const mine = myPorts();
    let pos = order.findIndex((p) => p.id === tsels[0].value);
    const taken = new Set([tsels[0].value]);
    for (let i = 1; i < tsels.length; i++) {
      const okIds = new Set(candidates(oc, mine[i]).map((p) => p.id));
      for (let k = 1; k <= order.length; k++) {
        const p = order[(pos + k) % order.length];
        if (okIds.has(p.id) && !taken.has(p.id)) { tsels[i].value = p.id; taken.add(p.id); pos = order.indexOf(p); break; }
      }
    }
  };

  const buildMy = () => {
    mySels.innerHTML = "";
    for (let i = 0; i < need(); i++) {
      const sel = h("select", {}, portOpts(pool()));
      sel.value = pool()[Math.min(i, pool().length - 1)].id;
      sel.addEventListener("change", () => {
        if (i === 0 && need() === 4) autoMy();
        refreshCards();
      });
      mySels.append(h("label", {}, need() === 4 ? "この機材のポート(出力) " + (i + 1) : "この機材のポート(出力)", sel));
    }
  };

  const refreshTargets = () => {
    targets.innerHTML = "";
    const oc = getCard(selCard.value);
    const asg = oc && assign(oc);
    if (!oc || !asg) {
      note.textContent =
        need() === 4 && new Set(myPorts().map((p) => p && p.id)).size !== 4
          ? "出力ポートは、重複しないように4つ選択してください。"
          : "選択した出力と同じコネクターの空き INPUT を備えた機材が、シート上にありません。";
      addBtn.disabled = true;
      return;
    }
    note.textContent = "";
    addBtn.disabled = false;
    myPorts().forEach((my, i) => {
      const sel = h("select", {}, portOpts(candidates(oc, my)));
      sel.value = asg[i];
      if (i === 0 && need() === 4) sel.addEventListener("change", () => autoTargets(oc, [...targets.querySelectorAll("select")]));
      targets.append(h("label", {}, need() === 4 ? "接続先のポート " + (i + 1) : "接続先のポート", sel));
    });
    if (need() === 4) autoTargets(oc, [...targets.querySelectorAll("select")]);
  };

  const refreshCards = () => {
    const prev = selCard.value;
    selCard.innerHTML = "";
    others.filter((oc) => assign(oc)).forEach((oc) => selCard.append(h("option", { value: oc.id }, cardName(oc))));
    if ([...selCard.options].some((o) => o.value === prev)) selCard.value = prev;
    refreshTargets();
  };

  selMode.addEventListener("change", () => {
    if (need() === 4 && pool().length < 4) {
      toast("Quad には、空いている BNC 出力ポートが4つ必要です");
      selMode.value = "single";
    }
    buildMy();
    refreshCards();
  });
  selCard.addEventListener("change", refreshTargets);
  addBtn.addEventListener("click", () => {
    const oc = getCard(selCard.value);
    if (!oc) return;
    const mine = myPorts().map((p) => p && p.id);
    const ids = [...targets.querySelectorAll("select")].map((s) => s.value);
    if (mine.length !== need() || mine.some((v) => !v)) return toast("この機材の出力ポートを選択してください");
    if (new Set(mine).size !== mine.length) return toast("この機材の出力ポートは、重複しないように選択してください");
    if (ids.length !== need() || ids.some((v) => !v)) return toast("接続先のポートを選択してください");
    if (new Set(ids).size !== ids.length) return toast("接続先のポートは、重複しないように選択してください");
    if (selMode.value === "quad") addQuad(card, mine, oc, ids);
    else addConnection(card, mine[0], oc, ids[0]);
  });
  buildMy();
  refreshCards();

  sec.append(
    h(
      "div",
      { class: "conn-form" },
      h("label", {}, "接続方法", selMode),
      mySels,
      h("label", {}, "接続先の機材", selCard),
      targets,
      note,
      addBtn
    )
  );
  return sec;
}

// ---------- 線をドラッグで動かす ----------
// つかんだ線分を、縦線なら左右・横線なら上下にずらす。ポートに接するところは短い線を残して折り曲げる。
function prepareWireDrag(connId, pt) {
  const src = WIRE_PTS[connId];
  if (!src || src.length < 2) return null;
  // いちばん近い線分を探す
  let k = -1, best = Infinity;
  for (let i = 0; i < src.length - 1; i++) {
    const p = src[i], q = src[i + 1];
    const t = clamp(((pt.x - p.x) * (q.x - p.x) + (pt.y - p.y) * (q.y - p.y)) / (Math.pow(q.x - p.x, 2) + Math.pow(q.y - p.y, 2) || 1), 0, 1);
    const dist = Math.hypot(pt.x - (p.x + (q.x - p.x) * t), pt.y - (p.y + (q.y - p.y) * t));
    if (dist < best) { best = dist; k = i; }
  }
  const P = src.map((p) => ({ x: p.x, y: p.y }));
  const S = ROUTE_STUB;
  const len = (u, v) => Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
  const unit = (u, v) => ({ x: Math.sign(v.x - u.x), y: Math.sign(v.y - u.y) });
  if (k === 0) {
    if (len(P[0], P[1]) < 3 * S) return null;
    const dir = unit(P[0], P[1]);
    const s = { x: P[0].x + dir.x * S, y: P[0].y + dir.y * S };
    P.splice(1, 0, s, { x: s.x, y: s.y });
    k = 2;
  }
  if (k === P.length - 2) {
    const u = P[k], v = P[k + 1];
    if (len(u, v) < 2 * S) return null;
    const dir = unit(u, v);
    const e = { x: v.x - dir.x * S, y: v.y - dir.y * S };
    P.splice(k + 1, 0, { x: e.x, y: e.y }, e);
  }
  const horiz = Math.abs(P[k].y - P[k + 1].y) < 0.01;
  return { pts: P, k: k, horiz: horiz };
}

// ずらした結果の折れ線(おかしければ null)
function shiftedWire(d, p) {
  const delta = d.horiz ? p.y - d.start.y : p.x - d.start.x;
  const P = d.pts.map((q) => ({ x: q.x, y: q.y }));
  const key = d.horiz ? "y" : "x";
  const v = snapTo(P[d.k][key] + delta);
  P[d.k][key] = v;
  P[d.k + 1][key] = v;
  const out = simplifyPoints(P);
  const rects = project.cards.map((c) => { const L = layoutCard(c); return { x0: c.x, y0: c.y, x1: c.x + L.w, y1: c.y + L.h }; });
  if (!ptsInBounds(out) || ptsHitCards(out, rects)) return null;
  return out;
}

// ---------- キャンバス操作(ドラッグ / 接続) ----------
let drag = null;
let dropTargetId = null; // カードをほかのカードの上に重ねて離すと、アクセサリーとして登録する(判定はマウスカーソルの位置)

// カーソル位置(シート上の座標 p)にある、exceptId 以外のカード(いちばん手前のもの)
function cardUnderPoint(p, exceptId) {
  for (let i = project.cards.length - 1; i >= 0; i--) {
    const c = project.cards[i];
    if (c.id === exceptId) continue;
    const L = layoutCard(c);
    if (p.x >= c.x && p.x <= c.x + L.w && p.y >= c.y && p.y <= c.y + L.h) return c;
  }
  return null;
}

async function registerAsAccessory(dragged, target, origin) {
  const hasConn = project.connections.some((cn) => cn.from.card === dragged.id || cn.to.card === dragged.id);
  const name = cardName(dragged);
  const tname = cardName(target);
  if (hasConn && !(await askConfirm("「" + name + "」を「" + tname + "」のアクセサリーにします。\n接続中の配線は解除され、カードはシートから削除されます。よろしいですか?", "登録する"))) {
    dragged.x = origin.x; dragged.y = origin.y; // やめたときは元の場所に戻す
    draw();
    return;
  }
  target.accessories = target.accessories || [];
  target.accessories.push(name);
  removeCard(dragged.id);
  selectedCardId = target.id;
  render();
  toast("「" + name + "」を「" + tname + "」のアクセサリーに登録しました");
}

function svgPoint(e) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

// 接続済みの丸をつかんで別のポートへドロップすると、つかんだ側の端だけが移る(相手側は動かない)
//   INPUT の丸 → ほかの INPUT の丸 / OUTPUT の丸 → ほかの OUTPUT の丸
// Quad: 入力側の丸は1本だけ移り、共有している出力側の丸は4本まとめて移る
function moveConnectionEnd(connId, cardA, portIdA, cardC, portIdC) {
  const cn = project.connections.find((x) => x.id === connId);
  const pa = portOf(cardA, portIdA);
  const pc = portOf(cardC, portIdC);
  if (!cn || !pa || !pc) return false;
  const isFrom = cn.from.card === cardA.id && cn.from.port === portIdA;

  if (isPortUsed(cardC.id, portIdC)) {
    toast("このポートはすでに接続されています");
    return false;
  }
  if (isFrom ? !isOutputPort(pc) : !isInputPort(pc)) {
    toast(isFrom ? "OUTPUT の接続点は、別の OUTPUT の接続点にのみ付け替えできます" : "INPUT の接続点は、別の INPUT の接続点にのみ付け替えできます");
    return false;
  }
  if (pc.type !== pa.type) {
    toast("コネクターの種類が違います(" + pa.type + " → " + pc.type + ")");
    return false;
  }
  const members = movingSet(cn, isFrom);
  if (members.some((m) => (isFrom ? m.to.card : m.from.card) === cardC.id)) {
    toast("接続相手と同じ機材には付け替えできません");
    return false;
  }
  members.forEach((m) => {
    if (isFrom) m.from = { card: cardC.id, port: pc.id };
    else m.to = { card: cardC.id, port: pc.id };
  });
  markDirty();
  render();
  toast("接続を付け替えました");
  return true;
}

svg.addEventListener("pointerdown", (e) => {
  if (e.button !== undefined && e.button !== 0) return;

  const connEl = e.target.closest("[data-conn]");
  if (connEl) {
    // 線: ドラッグで動かす(クリックだけでは何もしない。削除は右パネルの✕)
    const id = connEl.getAttribute("data-conn");
    const pt = svgPoint(e);
    const w = prepareWireDrag(id, pt);
    drag = { type: "wire", connId: id, pts: w ? w.pts : null, k: w ? w.k : 0, horiz: w ? w.horiz : false, start: pt, moved: false, last: null };
    e.preventDefault();
    return;
  }

  // カード右下のつまみ: サイズ変更
  const resEl = e.target.closest("[data-resize]");
  if (resEl) {
    const id = resEl.getAttribute("data-resize");
    const c = getCard(id);
    if (!c) return;
    const L = layoutCard(c);
    const p = svgPoint(e);
    drag = { type: "resize", id: id, dx: p.x - (c.x + L.w), dy: p.y - (c.y + L.h), moved: false };
    e.preventDefault();
    return;
  }

  const portEl = e.target.closest(".port-hit");
  if (portEl) {
    const cardId = portEl.getAttribute("data-card");
    const portId = portEl.getAttribute("data-port");
    const c = getCard(cardId);
    const start = portPoint(c, portId);
    let type = "conn";
    let connId = null;
    // プレビュー線の出発点。通常は押した丸から、付け替え時は「つかんでいない側の端」から伸ばす
    let starts = [{ pt: start, endSide: start.side === "R" ? "L" : "R" }];

    if (isPortUsed(cardId, portId)) {
      // 接続済み → 付け替えモード(つかんだ丸が移る)
      const cn = project.connections.find(
        (x) => (x.from.card === cardId && x.from.port === portId) || (x.to.card === cardId && x.to.port === portId)
      );
      if (!cn) return;
      type = "reconnect";
      connId = cn.id;
      // 動かす線をうすくして、つかんでいることを分かりやすくする(Quad の出力側は4本とも)
      const isFrom = cn.from.card === cardId && cn.from.port === portId;
      const moving = movingSet(cn, isFrom);
      moving.forEach((m) => {
        const hit = svg.querySelector('[data-conn="' + m.id + '"]');
        if (hit && hit.previousSibling) hit.previousSibling.setAttribute("opacity", "0.25");
      });
      // つかんだ丸が動くので、動かない相手側の端から線を伸ばす(Quad の出力側は4つの接続先から)
      starts = moving
        .map((m) => {
          const other = isFrom ? m.to : m.from;
          const oc = getCard(other.card);
          return { pt: oc ? portPoint(oc, other.port) : null, endSide: start.side };
        })
        .filter((x) => x.pt);
    }

    const paths = starts.map((st) => {
      const path = svgEl("path", {
        d: "M" + st.pt.x + "," + st.pt.y,
        fill: "none",
        stroke: connColor(start.port.type),
        "stroke-width": 2.5,
        "pointer-events": "none",
      });
      svg.appendChild(path);
      return path;
    });
    drag = { type: type, connId: connId, cardId: cardId, portId: portId, paths: paths, starts: starts };
    e.preventDefault();
    return;
  }

  const cardEl = e.target.closest("[data-card-id]");
  if (cardEl) {
    const id = cardEl.getAttribute("data-card-id");
    const c = getCard(id);
    const p = svgPoint(e);
    drag = { type: "card", id: id, dx: p.x - c.x, dy: p.y - c.y, ox: c.x, oy: c.y, moved: false };
    if (selectedCardId !== id) {
      selectedCardId = id;
      render();
    }
    e.preventDefault();
    return;
  }

  if (selectedCardId) {
    selectedCardId = null;
    render();
  }
});

window.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const p = svgPoint(e);
  if (drag.type === "wire") {
    if (!drag.pts) return;
    if (!drag.moved && Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < 4) return;
    drag.moved = true;
    const out = shiftedWire(drag, p);
    const cn = project.connections.find((x) => x.id === drag.connId);
    if (out && cn) {
      cn.manual = { pts: out };
      drag.last = out;
      scheduleDraw();
    }
    return;
  }
  if (drag.type === "card") {
    const c = getCard(drag.id);
    if (!c) return;
    const L = layoutCard(c);
    c.x = clamp(p.x - drag.dx, -CANVAS_LIMIT, CANVAS_LIMIT);
    c.y = clamp(p.y - drag.dy, -CANVAS_LIMIT, CANVAS_LIMIT);
    drag.moved = true;
    const over = cardUnderPoint(p, drag.id);
    dropTargetId = over ? over.id : null;
    scheduleDraw();
  } else if (drag.type === "resize") {
    const c = getCard(drag.id);
    if (!c) return;
    const L = layoutCard(c);
    c.w = Math.max(MIN_CARD_W, p.x - drag.dx - c.x);
    c.h = Math.max(L.minH, p.y - drag.dy - c.y);
    drag.moved = true;
    scheduleDraw();
  } else {
    drag.paths.forEach((path, i) => {
      const st = drag.starts[i];
      // プレビュー線もシートの外へ出さない
      const q = { x: clamp(p.x, ROUTE_BOUNDS.x0, ROUTE_BOUNDS.x1), y: clamp(p.y, ROUTE_BOUNDS.y0, ROUTE_BOUNDS.y1), side: st.endSide };
      path.setAttribute("d", connGeom(st.pt, q).d);
    });
  }
});

// 線を右クリックで削除(確認あり)
svg.addEventListener("contextmenu", async (e) => {
  const el = e.target.closest("[data-conn]");
  if (!el) return;
  e.preventDefault();
  if (await askConfirm("この接続を削除してもよろしいですか?", "削除")) removeConnection(el.getAttribute("data-conn"));
});

// 手で動かした線は、ダブルクリックで自動ルートに戻す
svg.addEventListener("dblclick", (e) => {
  const el = e.target.closest("[data-conn]");
  if (!el) return;
  const cn = project.connections.find((x) => x.id === el.getAttribute("data-conn"));
  if (cn && cn.manual) {
    delete cn.manual;
    markDirty();
    render();
    toast("配線を自動ルートに戻しました");
  }
});

window.addEventListener("pointerup", (e) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.type === "wire") {
    if (d.moved) {
      markDirty();
      draw();
    }
    return;
  }
  if (d.type === "card" && d.moved) {
    const target = dropTargetId && getCard(dropTargetId);
    const dragged = getCard(d.id);
    dropTargetId = null;
    if (target && dragged && target.id !== dragged.id) {
      const over = cardUnderPoint(svgPoint(e), dragged.id); // 離した位置でもう一度判定する
      if (over && over.id === target.id) { registerAsAccessory(dragged, target, { x: d.ox, y: d.oy }); return; }
    }
    markDirty();
    draw();
    return;
  }
  if (d.type === "card" || d.type === "resize") {
    if (d.moved) {
      markDirty();
      draw();
    }
    return;
  }

  d.paths.forEach((x) => x.remove());
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const t = el && el.closest ? el.closest(".port-hit") : null;
  const from = getCard(d.cardId);
  const tc = t ? getCard(t.getAttribute("data-card")) : null;
  const tp = t ? t.getAttribute("data-port") : null;

  if (d.type === "reconnect") {
    // 何もない場所(カードにも丸にも重ならない配線図の上)で離したら、その接続を解除する
    const onEmpty = el && svg.contains(el) && !t && !(el.closest && el.closest("[data-card-id], [data-conn]"));
    if (onEmpty) {
      const cn = project.connections.find((x) => x.id === d.connId);
      const grouped = cn && cn.group;
      removeConnection(d.connId);
      toast(grouped ? "接続を解除しました(Quad は4本とも)" : "接続を解除しました");
      return;
    }
    // どこにも落とさなかった、またはつかんだ丸自身に戻した場合は何も変えない(うすくした線を戻す)
    if (!tc || !from || (tc.id === d.cardId && tp === d.portId)) {
      draw();
      return;
    }
    if (!moveConnectionEnd(d.connId, from, d.portId, tc, tp)) draw();
    return;
  }

  if (tc && from && tc.id !== from.id) addConnection(from, d.portId, tc, tp);
});

// ---------- 機材の登録・編集ダイアログ ----------
let editingEq = null;
let formPorts = [];

function requireLogin() {
  if (!sb) {
    toast("config.js に Supabase の接続情報を設定してください");
    return false;
  }
  if (!user) {
    openAuth();
    toast("この操作にはログインが必要です");
    return false;
  }
  return true;
}

// ---------- 選択肢の追加(保存して今後も使える) ----------
const NEW_VAL = "__new__";

// 名前(と必要なら向き・大枠)を聞く。キャンセルなら null
function promptOption(title, extra) {
  return new Promise((resolve) => {
    const dlg = $("#opt-dialog");
    $("#opt-title").textContent = title;
    $("#opt-name").value = "";
    $("#opt-msg").textContent = "";
    $("#opt-extra-wrap").hidden = !extra;
    if (extra) {
      $("#opt-extra-label").textContent = extra.label;
      const sel = $("#opt-extra");
      sel.innerHTML = "";
      extra.options.forEach((o) => sel.append(h("option", { value: o.value }, o.label)));
    }
    let done = false;
    const finish = (v) => { if (done) return; done = true; dlg.close(); resolve(v); };
    $("#opt-form").onsubmit = (e) => {
      e.preventDefault();
      const name = $("#opt-name").value.trim();
      if (!name) { $("#opt-msg").textContent = "名前を入力してください"; return; }
      finish({ name, extra: extra ? $("#opt-extra").value : null });
    };
    $("#opt-cancel").onclick = () => finish(null);
    dlg.oncancel = () => finish(null);
    dlg.showModal();
    $("#opt-name").focus();
  });
}

// field: io / kind / type / category。保存できたら追加した値を返す(失敗・中止は null)
async function addOption(field, title, existing, extra) {
  if (!requireLogin()) return null;
  const r = await promptOption(title, extra);
  if (!r) return null;
  const value = r.name;
  const dup = existing.find((x) => x.toLowerCase() === value.toLowerCase());
  if (dup) { toast("「" + dup + "」はすでにあります"); return dup; }
  const { error } = field === "category"
    ? await sb.from("categories").insert({ name: value, grp: r.extra === "Audio" ? "Audio" : "Visual", sort: CATEGORIES.length + 1 })
    : await sb.from("custom_options").insert({ field, value, dir: r.extra });
  if (error) { toast("追加できませんでした: " + error.message); return null; }
  applyCustomOptions([{ field, value, dir: r.extra }]);
  toast("「" + value + "」を追加しました");
  return value;
}

async function loadCustomOptions() {
  if (!sb) return;
  const { data } = await sb.from("custom_options").select("*");
  applyCustomOptions(data || []);
  const cats = await sb.from("categories").select("*");
  if (cats.data && cats.data.length) setCategories(cats.data, (data || []).filter((r) => r.field === "category"));
  buildCategorySelect();
  rebuildCategoryFilter();
}

function buildCategorySelect(selected) {
  const sel = $("#f-category");
  const cur = selected || sel.value;
  sel.innerHTML = "";
  CATEGORY_GROUPS.forEach((g) => sel.append(h("optgroup", { label: g.name }, g.categories.map((c) => h("option", { value: c }, c)))));
  if (window.IS_DEV_SITE) sel.append(h("option", { value: NEW_VAL }, "＋ NewCategory")); // 公開用サイトでは出さない
  sel.value = CATEGORIES.includes(cur) ? cur : CATEGORIES[0];
  sel.dataset.prev = sel.value;
  updateDanteBar();
}

// Audio のカテゴリのときだけ、コネクター欄の上に「Dante」ボタンを出す
// 押すと「Dante」が有効になり、コネクター欄には出さずにカードへ Dante Primary / Secondary を付ける(もう一度押すと外す)
let danteOn = false;
const isDantePort = (p) => p.type === "LAN" && DANTE_KINDS.includes(p.kind);
function updateDanteBar() {
  $("#dante-bar").hidden = groupOf($("#f-category").value) !== "Audio";
  const b = $("#btn-dante");
  b.classList.toggle("on", danteOn);
  b.setAttribute("aria-pressed", danteOn ? "true" : "false");
  b.textContent = danteOn ? "Dante ✓" : "Dante";
  $("#dante-note").textContent = danteOn
    ? "カードに Dante Primary / Dante Secondary が追加されます(LAN として接続できます)"
    : "選択すると、カードに Dante Primary / Dante Secondary が追加されます";
}

$("#f-category").addEventListener("change", async (e) => {
  const sel = e.target;
  if (sel.value !== NEW_VAL) { sel.dataset.prev = sel.value; updateDanteBar(); return; }
  const v = await addOption("category", "新しいカテゴリー", CATEGORIES, {
    label: "大枠", options: CATEGORY_GROUPS.map((g) => ({ value: g.name, label: g.name })),
  });
  buildCategorySelect(v || sel.dataset.prev);
  if (v) rebuildCategoryFilter();
});

function openEquipmentDialog(eq) {
  if (!requireLogin()) return;
  editingEq = eq || null;
  $("#eq-dialog-title").textContent = eq ? "機材を編集" : "機材を登録";
  if (eq && eq.category && !CATEGORIES.includes(eq.category)) applyCustomOptions([{ field: "category", value: eq.category, dir: "Visual" }]);
  buildCategorySelect(eq ? eq.category : CATEGORIES[0]);
  $("#f-name").value = eq ? eq.name : "";
  $("#f-maker").value = eq && eq.maker ? eq.maker : "";
  $("#f-voltage").value = eq && eq.rated_voltage != null ? eq.rated_voltage : "";
  $("#f-current").value = eq && eq.rated_current != null ? eq.rated_current : "";
  $("#f-power").value = eq && eq.power_w != null ? eq.power_w : "";
  formPorts = eq
    ? (eq.ports || []).filter((p) => !isDantePort(p)).map((p) => ({ io: p.io, kind: p.kind || "", type: p.type, qty: p.qty || 1 }))
    : [{ io: "INPUT", kind: "", type: "HDMI", qty: 1 }];
  danteOn = !!(eq && (eq.ports || []).some(isDantePort));
  updateDanteBar();
  $("#eq-msg").textContent = "";
  renderPortRows();
  $("#btn-sheet-eq").hidden = !!eq; // 表で登録は、新しい機材の登録のときだけ
  $("#eq-dialog").showModal();
}

function renderPortRows() {
  const box = $("#f-ports");
  box.innerHTML = "";
  formPorts.forEach((p, i) => {
    const mkSel = (key, list, blank, title, extra) => {
      const sel = h("select", { title });
      const fill = () => {
        sel.innerHTML = "";
        if (blank) sel.append(h("option", { value: "" }, blank));
        list().forEach((o) => sel.append(h("option", { value: o }, o)));
        sel.append(h("option", { value: NEW_VAL }, "＋ 追加"));
        sel.value = p[key];
      };
      sel.addEventListener("change", async () => {
        if (sel.value !== NEW_VAL) { p[key] = sel.value; return; }
        const v = await addOption(key, "新しい" + title, list().concat(), extra);
        if (v) p[key] = v;
        renderPortRows();
      });
      fill();
      return sel;
    };
    const ioSel = mkSel("io", () => IO_OPTIONS, null, "INPUT/OUTPUT", {
      label: "向き", options: [{ value: "in", label: "入力として扱う" }, { value: "out", label: "出力として扱う" }, { value: "both", label: "入出力どちらも" }],
    });
    const kindSel = mkSel("kind", () => KIND_OPTIONS, "種別なし", "種別(Loop/AUX/Mix)", null);
    const typeSel = mkSel("type", () => CONNECTOR_TYPES, null, "コネクター種類", null);
    const qty = h("input", { type: "number", min: 1, max: 99, value: p.qty || 1, onInput: (e) => { p.qty = parseInt(e.target.value, 10) || 1; } });
    const del = h("button", { type: "button", class: "mini danger", onClick: () => { formPorts.splice(i, 1); renderPortRows(); } }, "✕");
    box.append(h("div", { class: "port-row" }, kindSel, ioSel, typeSel, h("span", {}, "×"), qty, del));
  });
  if (!formPorts.length) box.append(h("p", { class: "muted" }, "コネクターが未登録です"));
}

function numOrNull(v) {
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

function updatePowerFromVA() {
  const p = calcPower($("#f-voltage").value, $("#f-current").value);
  if (p !== null) $("#f-power").value = p;
}

$("#f-voltage").addEventListener("input", updatePowerFromVA);
$("#f-current").addEventListener("input", updatePowerFromVA);
$("#btn-add-port").addEventListener("click", () => {
  formPorts.push({ io: "INPUT", kind: "", type: "HDMI", qty: 1 });
  renderPortRows();
});
$("#btn-dante").addEventListener("click", () => {
  danteOn = !danteOn;
  updateDanteBar();
});
$("#eq-cancel").addEventListener("click", () => $("#eq-dialog").close());

// フォームの内容から登録するデータを作る
function readEqForm() {
  return {
    category: $("#f-category").value,
    name: $("#f-name").value.trim(),
    maker: $("#f-maker").value.trim(),
    rated_voltage: numOrNull($("#f-voltage").value),
    rated_current: numOrNull($("#f-current").value),
    power_w: numOrNull($("#f-power").value),
    ports: formPorts
      .map((p) => ({
        io: p.io,
        kind: p.kind || "",
        type: p.type,
        qty: Math.max(1, parseInt(p.qty, 10) || 1),
      }))
      // Dante は登録欄には出さず、保存時に Primary / Secondary をカード用のポートとして付ける(Audio のときだけ)
      .concat(danteOn && groupOf($("#f-category").value) === "Audio" ? DANTE_KINDS.map((k) => ({ io: "IN/OUT", kind: k, type: "LAN", qty: 1 })) : []),
  };
}

$("#eq-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = readEqForm();
  if (!payload.name) {
    $("#eq-msg").textContent = "製品名を入力してください";
    return;
  }
  // 同じ名前の機材がすでにあるときは、どう登録するか選んでもらう
  let targetId = editingEq ? editingEq.id : null;
  const dups = findDuplicateEquipment(payload.name, editingEq && editingEq.id);
  if (dups.length) {
    const choice = await askDuplicate(payload, dups, !!editingEq);
    if (!choice) return; // キャンセル(入力画面に戻る)
    if (choice !== "new" && choice !== "keep") targetId = choice; // 既存の機材を上書き
    else if (choice === "new") targetId = null;
  }
  const q = targetId ? sb.from("equipment").update(payload).eq("id", targetId) : sb.from("equipment").insert(payload);
  const { error } = await q;
  if (error) {
    $("#eq-msg").textContent = "保存に失敗しました: " + error.message;
    return;
  }
  $("#eq-dialog").close();
  toast(targetId ? "機材を更新しました" : "機材を登録しました");
  await loadEquipment();
});

// 複数を一度に登録する。同じ名前の機材がある分は、先に1件ずつ選んでもらい、そのあとでまとめて書き込む
async function saveBatch(items, ui) {
  ui = ui || { msg: (t) => { $("#eq-msg").textContent = t; }, btn: $("#eq-save"), close: () => $("#eq-dialog").close() };
  const names = new Map();
  for (const it of items) {
    const k = normName(it.name);
    if (names.has(k)) { ui.msg("「" + it.name + "」が2回入力されています。1件にまとめてください"); return; }
    names.set(k, 1);
  }
  const inserts = [], updates = [];
  for (const it of items) {
    const dups = findDuplicateEquipment(it.name, null);
    if (!dups.length) { inserts.push(it); continue; }
    const choice = await askDuplicate(it, dups, false);
    if (!choice) return; // 1つでもキャンセルしたら、何も登録せず入力画面に戻る
    if (choice === "new") inserts.push(it); else updates.push({ id: choice, data: it });
  }
  ui.btn.disabled = true;
  try {
    if (inserts.length) {
      const { error } = await sb.from("equipment").insert(inserts);
      if (error) { ui.msg("保存に失敗しました: " + error.message); return; }
    }
    for (const u of updates) {
      const { error } = await sb.from("equipment").update(u.data).eq("id", u.id);
      if (error) { ui.msg("保存に失敗しました: " + error.message); return; }
    }
  } finally {
    ui.btn.disabled = false;
  }
  ui.close();
  toast(items.length + "件の機材を登録しました" + (updates.length ? "(うち" + updates.length + "件は上書き)" : ""));
  await loadEquipment();
}

// ---------- 同じ名前の機材(重複)の確認 ----------
const normName = (n) => String(n || "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
function findDuplicateEquipment(name, exceptId) {
  const k = normName(name);
  return (equipmentList || []).filter((e) => e.id !== exceptId && normName(e.name) === k);
}
// 機材の登録情報(カテゴリー・メーカー・定格・コネクター)を、開閉できる表で見せる
function equipmentDetails(e, label) {
  const val = (v, u) => (v == null || v === "" ? "—" : v + (u || ""));
  const ports = (e.ports || []).map((p) => (p.io || "") + " " + (p.kind ? p.kind + " " : "") + (p.type || "") + " × " + (p.qty || 1));
  const row = (k, v) => h("tr", {}, h("th", {}, k), h("td", {}, v));
  return h("details", { class: "dup-detail" }, h("summary", {}, label),
    h("table", {}, row("製品名", e.name || "—"), row("メーカー", e.maker || "—"), row("カテゴリー", e.category || "—"),
      row("定格電圧", val(e.rated_voltage, " V")), row("定格電流", val(e.rated_current, " A")), row("消費電力", val(e.power_w, " W")),
      row("コネクター", ports.length ? h("div", {}, ports.map((t) => h("div", {}, t))) : "—")));
}
// 選択肢: 既存の機材のid(それを上書き) / "new"(別の機材として登録) / "keep"(編集中の機材をそのまま保存) / null(キャンセル)
function askDuplicate(payload, dups, editing) {
  return new Promise((resolve) => {
    const dlg = $("#dup-dialog");
    const list = $("#dup-options");
    list.innerHTML = "";
    const opt = (value, title, sub, checked, detail) => h("div", { class: "dup-item" },
      h("label", { class: "dup-opt" },
        h("input", { type: "radio", name: "dup-choice", value, checked }),
        h("span", {}, h("b", {}, title), sub ? h("small", {}, sub) : null)),
      detail ? equipmentDetails(detail, "登録済みの内容を確認する") : null);
    const desc = (e) => [e.maker, e.category, e.power_w != null ? e.power_w + " W" : ""].filter(Boolean).join(" / ");
    dups.forEach((e, i) => list.append(opt(e.id, "「" + e.name + "」を上書きする", desc(e) + (editing ? "(機材は削除されず、登録内容のみ置き換わります)" : ""), !editing && i === 0, e)));
    list.append(opt("new", "別の機材として新しく登録する", "同じ名前の機材が複数登録されます", false, null));
    if (editing) list.append(opt("keep", "この機材をそのまま保存する", "名前を変更せず、現在の機材を更新します", true, null));
    list.append(h("div", { class: "dup-item dup-new" }, equipmentDetails(payload, "今回の入力内容を確認する")));
    $("#dup-message").textContent = tr("同じ名前の機材がすでに登録されています。処理方法を選択してください。");
    const ok = $("#dup-ok"), cancel = $("#dup-cancel");
    const done = (v) => { ok.onclick = null; cancel.onclick = null; dlg.oncancel = null; if (dlg.open) dlg.close(); resolve(v); };
    ok.onclick = () => { const r = list.querySelector("input:checked"); done(r ? r.value : null); };
    cancel.onclick = () => done(null);
    dlg.oncancel = (e) => { e.preventDefault(); done(null); };
    dlg.showModal();
  });
}

// ---------- ログイン / 登録 ----------
let authMode = "login";

function toEmail(name) {
  return name.toLowerCase() + "@" + CONFIG.USERNAME_EMAIL_DOMAIN;
}

async function findUsername(name) {
  const { data } = await sb.from("usernames").select("*").eq("username", name.toLowerCase());
  return data && data[0] ? data[0] : null;
}

function displayName() {
  if (!user) return "";
  return (user.user_metadata && user.user_metadata.username) || (user.email || "").split("@")[0];
}

function setAuthMode(mode) {
  authMode = mode;
  $("#tab-login").classList.toggle("active", mode === "login");
  $("#tab-register").classList.toggle("active", mode === "register");
  $("#auth-submit").textContent = mode === "login" ? "ログイン" : "登録してログイン";
  $("#auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("#auth-msg").textContent = "";
}

function openAuth() {
  if (!sb) return toast("config.js に Supabase の接続情報を設定してください");
  setAuthMode("login");
  $("#auth-dialog").showModal();
}

$("#tab-login").addEventListener("click", () => setAuthMode("login"));
$("#tab-register").addEventListener("click", () => setAuthMode("register"));
$("#auth-cancel").addEventListener("click", () => $("#auth-dialog").close());

$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = (t) => { $("#auth-msg").textContent = t; };
  const name = $("#auth-username").value.trim();
  const pw = $("#auth-password").value;
  msg("");
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) return msg("ユーザー名は半角英数字・_・- の3〜20文字で入力してください(大文字と小文字は区別されません)");
  if (pw.length < 6) return msg("パスワードは6文字以上で設定してください");

  const row = await findUsername(name);
  if (authMode === "register") {
    if (row) return msg("このユーザー名はすでに使用されています"); // 変更前の古い名前も予約されたまま
    const { data, error } = await sb.auth.signUp({ email: toEmail(name), password: pw, options: { data: { username: name } } });
    if (error) return msg(/registered|already|exists/i.test(error.message) ? "このユーザー名はすでに使用されています" : error.message);
    if (!data.session) return msg("登録は完了しましたが、Supabase の「Confirm email」が有効なためログインできません。README の手順2をご確認ください");
    await sb.from("usernames").insert({ username: name.toLowerCase(), display: name, email: toEmail(name), user_id: data.session.user.id });
  } else {
    // 変更後のユーザー名は usernames の表から内部メールを引く。表にない古いアカウントは従来どおり
    if (row && !row.active) return msg("ユーザー名またはパスワードが正しくありません");
    const { error } = await sb.auth.signInWithPassword({ email: row ? row.email : toEmail(name), password: pw });
    if (error) return msg("ユーザー名またはパスワードが正しくありません");
  }
  $("#auth-dialog").close();
  $("#auth-password").value = "";
  if (!project.author) {
    project.author = name;
    $("#author").value = name;
    draw();
  }
  toast("ログインしました");
});

function updateUserUI() {
  const area = $("#user-area");
  area.innerHTML = "";
  if (user) {
    area.append(
      h("span", { class: "user-name" }, "👤 " + displayName()),
      h("button", { onClick: signOut }, "ログアウト")
    );
  } else {
    area.append(h("button", { onClick: openAuth }, "ログイン / 新規登録"));
  }
  refreshAdmin();
}

async function signOut() {
  await sb.auth.signOut();
  draw();
  toast("ログアウトしました");
}

// ---------- プロジェクトの保存・読み込み(.vawk ファイルだけ) ----------
// 保存ボタン: .vawk ファイルに保存する。開いたファイル・いちど保存したファイルは、同じファイルに上書き
// Ver.1(最初の保存)は、イベント名が必須
function needsEventName() {
  return project.source !== "file" && !String(project.eventName || "").trim();
}
function askEventName() {
  toast("Ver.1 を保存するには、イベント名を入力してください");
  const el = $("#event-name");
  el.classList.add("need");
  el.focus();
}

// 自動保存: いちどファイルに保存したあと(保存先が決まっているとき)だけ、同じファイルに黙って上書きする
async function autoSaveFile() {
  if (!dirty || saving || !project.fileHandle) return;
  await saveProjectFile({ auto: true });
}

function canonCard(c) {
  if (c && c.equipment && c.equipment.category) c.equipment.category = canonCategory(c.equipment.category);
  return c;
}

// ---------- 出力 ----------
// 配線図を画像(canvas)にする。出力用に、カードの選択表示は外す
// 出力サイズ(横向き・mm)。配線図の縦横比はどれも同じ(A判)なので、大きさだけが変わる
const EXPORT_SIZES = { A2: [594, 420], A3: [420, 297], A4: [297, 210] };
function exportSizeMm() { return EXPORT_SIZES[settings.exportSize] || EXPORT_SIZES.A3; }
function applyPrintSize() {
  let st = document.getElementById("print-size");
  if (!st) { st = document.createElement("style"); st.id = "print-size"; document.head.appendChild(st); }
  const [w, h] = exportSizeMm();
  st.textContent = "@page { size: " + w + "mm " + h + "mm; margin: 0; } @media print { #artboard { width: " + w + "mm !important; height: " + h + "mm !important; } }";
}

function renderCanvas() {
  const SC = 2 * (exportSizeMm()[0] / 420); // A3 で 2倍(3174px)、サイズに応じて拡大縮小
  // 出力用に、画面とは別の絵を作る: カードがはみ出していれば全部が入るように切り抜き、枠は上からかぶせる
  const tmp = document.createElementNS(SVGNS, "svg");
  tmp.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden";
  document.body.appendChild(tmp);
  renderDiagram(tmp, project, { forExport: true, zoom: 2 });
  draw(); // 出力用の描画で書き換わった内部の状態を、画面の状態に戻す
  return Promise.resolve().then(
    () =>
      new Promise((resolve, reject) => {
        const clone = tmp.cloneNode(true); // 表示言語の置き換えが済んだ内容を使う
        tmp.remove();
        clone.removeAttribute("style");
        clone.setAttribute("xmlns", SVGNS);
        clone.setAttribute("width", Math.round(ART_W * SC));
        clone.setAttribute("height", Math.round(ART_H * SC));
        const xml = new XMLSerializer().serializeToString(clone);
        const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(ART_W * SC);
          canvas.height = Math.round(ART_H * SC);
          canvas.getContext("2d").drawImage(img, 0, 0);
          URL.revokeObjectURL(url);
          resolve(canvas);
        };
        img.onerror = () => reject(new Error("画像の生成に失敗しました"));
        img.src = url;
      })
  );
}
const canvasBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

// 選んだサイズ(横向き)の1ページに、配線図(JPEG)を貼ったPDFを作る(ライブラリ不要の最小構成)
async function buildPdf(canvas) {
  const jpg = new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.92)).arrayBuffer());
  const W = Math.round((exportSizeMm()[0] * 72 / 25.4) * 100) / 100, H = Math.round((exportSizeMm()[1] * 72 / 25.4) * 100) / 100;
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let pos = 0;
  const put = (x) => {
    const u = typeof x === "string" ? enc.encode(x) : x;
    chunks.push(u);
    pos += u.length;
  };
  put("%PDF-1.4\n");
  const obj = (n, body) => { offsets[n] = pos; put(n + " 0 obj\n" + body + "\nendobj\n"); };
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>");
  const content = "q " + W + " 0 0 " + H + " 0 0 cm /Im0 Do Q";
  obj(4, "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
  offsets[5] = pos;
  put("5 0 obj\n<< /Type /XObject /Subtype /Image /Width " + canvas.width + " /Height " + canvas.height +
    " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n");
  put(jpg);
  put("\nendstream\nendobj\n");
  const xref = pos;
  let x = "xref\n0 6\n0000000000 65535 f \n";
  for (let i = 1; i <= 5; i++) x += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  put(x + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF");
  return new Blob(chunks, { type: "application/pdf" });
}

function eventBaseName() {
  // 改行などの制御文字・使えない記号を除き、前後の空白と末尾のドットを取り、長すぎる名前は切る
  let base = String(project.eventName || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/, "");
  return base || "va-works";
}
function outputFileName(ext) {
  return eventBaseName() + "_Ver" + (project.version || 0) + "." + ext;
}
// プロジェクトファイル(.vawk)の名前: イベント名_配線図_Ver.〇.vawk
function vawkFileName() {
  return eventBaseName() + "_配線図_Ver." + (project.version || 0) + ".vawk";
}

async function makeOutputBlob(format) {
  const canvas = await renderCanvas();
  return format === "pdf" ? buildPdf(canvas) : canvasBlob(canvas, "image/png");
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 10000);
}

// Ctrl+P などで直接印刷した場合も、出力と同じ絵にする
window.addEventListener("beforeprint", () => { printMode = true; draw(); });
window.addEventListener("afterprint", () => { printMode = false; draw(); });

// 「出力」ボタン: 設定で選んだ形式で書き出す
// ---------- 出力先(ダウンロード / フォルダ(エクスプローラー) / Google ドライブ) ----------
let HAS_FOLDER_API = typeof window.showDirectoryPicker === "function";

// 選んだフォルダの記憶(IndexedDB。保存できない環境では毎回選び直し)
function handleDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("va-works", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("handles");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function saveFolderHandle(handle) {
  if (window.vawkDesktop) { folderHandleCache = handle; return; } // デスクトップアプリは、選んだフォルダをアプリ側(main)が覚える
  try {
    const db = await handleDb();
    await new Promise((res, rej) => {
      const tx = db.transaction("handles", "readwrite");
      tx.objectStore("handles").put(handle, "dir");
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch (e) { /* 記憶できなくても今回は使える */ }
  folderHandleCache = handle;
}
let folderHandleCache = null;
async function loadFolderHandle() {
  if (folderHandleCache) return folderHandleCache;
  if (window.vawkDesktop) {
    const p = await window.vawkDesktop.savedFolder();
    folderHandleCache = p ? window.__desktopDirHandle(p) : null;
    return folderHandleCache;
  }
  try {
    const db = await handleDb();
    folderHandleCache = await new Promise((res, rej) => {
      const q = db.transaction("handles").objectStore("handles").get("dir");
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => rej(q.error);
    });
  } catch (e) { folderHandleCache = null; }
  return folderHandleCache;
}

async function pickFolder() {
  if (!HAS_FOLDER_API) return toast("このブラウザではフォルダを指定できません(Chrome / Edge をご利用ください)");
  try {
    const handle = await window.showDirectoryPicker({ mode: "readwrite" });
    await saveFolderHandle(handle);
    settings.folderName = handle.name;
    storeSettings();
    updateDestUI();
    toast("出力先のフォルダ「" + handle.name + "」を設定しました");
  } catch (e) {
    if (e && e.name !== "AbortError") toast("フォルダを設定できませんでした");
  }
}

async function exportToFolder(format) {
  return saveBlobToFolder(await makeOutputBlob(format), outputFileName(format));
}
async function saveBlobToFolder(blob, name) {
  if (!HAS_FOLDER_API) {
    toast("このブラウザではフォルダに保存できません(Chrome / Edge をご利用ください)");
    return false;
  }
  const handle = await loadFolderHandle();
  if (!handle) {
    toast("出力先フォルダが未設定です。出力画面の「フォルダを選ぶ」から指定してください");
    return false;
  }
  // 前回のフォルダへの書き込み許可が切れていたら、ここで確認する
  let perm = handle.queryPermission ? await handle.queryPermission({ mode: "readwrite" }) : "granted";
  if (perm !== "granted" && handle.requestPermission) perm = await handle.requestPermission({ mode: "readwrite" });
  if (perm !== "granted") {
    toast("フォルダへの書き込みが許可されませんでした");
    return false;
  }
  const fh = await handle.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
  toast("「" + handle.name + "」に保存しました: " + name);
  return true;
}

// Google ドライブへの出力は準備中(true にすると設定画面で選べるようになる)
const DRIVE_READY = false;
// Google ドライブ(Google のログインで、このアプリが作ったファイルだけに触れる権限)
let driveToken = null;
function loadGsi() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client";
    sc.onload = resolve;
    sc.onerror = () => reject(new Error("Google ログインの読み込みに失敗しました"));
    document.head.append(sc);
  });
}
async function driveAuth() {
  if (driveToken && driveToken.exp > Date.now() + 30000) return driveToken.value;
  await loadGsi();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      scope: "https://www.googleapis.com/auth/drive.file",
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error || "Google ドライブへのアクセスが許可されませんでした"));
        driveToken = { value: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3000) * 1000 };
        resolve(driveToken.value);
      },
      error_callback: (e) => reject(new Error((e && e.type) || "Google ドライブへのアクセスが許可されませんでした")),
    });
    client.requestAccessToken();
  });
}
async function driveFolderId(token) {
  const name = "VA-works";
  const auth = { Authorization: "Bearer " + token };
  const q = encodeURIComponent("name='" + name + "' and mimeType='application/vnd.google-apps.folder' and trashed=false");
  const r = await fetch("https://www.googleapis.com/drive/v3/files?q=" + q + "&fields=files(id)", { headers: auth });
  if (!r.ok) throw new Error("ドライブのフォルダを確認できませんでした");
  const j = await r.json();
  if (j.files && j.files.length) return j.files[0].id;
  const c = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: Object.assign({ "Content-Type": "application/json" }, auth),
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }),
  });
  if (!c.ok) throw new Error("ドライブにフォルダを作成できませんでした");
  return (await c.json()).id;
}
async function exportToDrive(format) {
  return saveBlobToDrive(await makeOutputBlob(format), outputFileName(format));
}
async function saveBlobToDrive(blob, name) {
  if (!CONFIG.GOOGLE_CLIENT_ID) {
    toast("Google ドライブのご利用には、config.js に GOOGLE_CLIENT_ID の設定が必要です(README をご参照ください)");
    return false;
  }
  const token = await driveAuth();
  const parent = await driveFolderId(token);
  const boundary = "vaworks" + uid();
  const meta = JSON.stringify({ name, parents: [parent] });
  const body = new Blob([
    "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta + "\r\n",
    "--" + boundary + "\r\nContent-Type: " + blob.type + "\r\n\r\n",
    blob,
    "\r\n--" + boundary + "--",
  ]);
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "multipart/related; boundary=" + boundary },
    body,
  });
  if (!r.ok) throw new Error("アップロードに失敗しました(" + r.status + ")");
  toast("Google ドライブの「VA-works」フォルダに保存しました: " + name);
  return true;
}

// ---------- 出力(出力ボタン → 出力ダイアログ) ----------
// 出力できるもの: 配線図(PNG/PDF)・機材リスト(Excel)。2つ以上選ぶと ZIP にまとめる
const EXPORT_ITEMS = ["diagram", "equipment"];

function openExportDialog() {
  document.querySelectorAll('input[name="export-item"]').forEach((c) => { c.checked = settings.exportItems.includes(c.value); });
  updateExportDialog();
  openSettingsFields();
  $("#export-dialog").showModal();
}

// 配線図にチェックがあるときだけ、配線図の出力設定を出す。何も選んでいないときは出力できない
function updateExportDialog() {
  const on = new Set([...document.querySelectorAll('input[name="export-item"]:checked')].map((c) => c.value));
  $("#export-diagram-opts").hidden = !on.has("diagram");
  $("#export-run").disabled = on.size === 0;
  $("#export-run").textContent = on.size >= 2 ? "ZIPで出力" : "出力";
}

function exportBaseName() {
  return outputFileName("x").replace(/\.x$/, "");
}

async function buildExportFile(item) {
  if (item === "equipment") return { name: exportBaseName().replace(/_Ver\d+$/, "") + "_機材リスト.xlsx", blob: buildEquipmentXlsx() };
  const format = settings.exportFormat;
  return { name: outputFileName(format), blob: await makeOutputBlob(format) };
}

async function exportOutput() {
  const items = EXPORT_ITEMS.filter((k) => settings.exportItems.includes(k));
  if (!items.length) return;
  if (items.includes("equipment") && !project.cards.length) return toast("シート上に機材がありません");
  try {
    // 出力先のフォルダが決まっていなければ、重い処理(配線図の作成)の前に知らせる
    if (settings.exportDest !== "drive") {
      if (!HAS_FOLDER_API) return toast("このブラウザではフォルダに保存できません(Chrome / Edge をご利用ください)");
      if (!(await loadFolderHandle())) return toast("出力先フォルダが未設定です。出力画面の「フォルダを選ぶ」から指定してください");
    }
    const files = [];
    for (const it of items) files.push(await buildExportFile(it));
    const out = files.length >= 2 ? [{ name: outputFileName("zip"), blob: await XLSX_LIB.zipFiles(files) }] : files;
    for (const f of out) {
      if (settings.exportDest === "drive") { if (!(await saveBlobToDrive(f.blob, f.name))) return; }
      else if (!(await saveBlobToFolder(f.blob, f.name))) return;
    }
  } catch (e) {
    toast("出力に失敗しました: " + (e && e.message ? e.message : e));
  }
}


// ---------- 設定(アカウントごとに保存) ----------
const SETTINGS_KEY = "va-works-settings";
const SAVE_MODES = { manual: 0, auto10: 10, auto30: 30 }; // 値 = 自動保存の間隔(分)
let settings = { exportItems: ["diagram"], saveMode: "manual", exportFormat: "png", exportSize: "A3", exportDest: "folder", folderName: "", lang: "ja", theme: "light", favorites: [] };
let autoTimer = null;

const ACCOUNT_KEYS = ["exportItems", "saveMode", "exportFormat", "exportSize", "exportDest", "lang", "theme", "favorites"]; // アカウントごとに保存する項目
const DEFAULT_SETTINGS = { exportItems: ["diagram"], saveMode: "manual", exportFormat: "png", exportSize: "A3", exportDest: "folder", lang: "ja", theme: "light", favorites: [] };

function readSettingsObj(o) {
  if (!o || typeof o !== "object") return;
  if (o.saveMode in SAVE_MODES) settings.saveMode = o.saveMode;
  if (Array.isArray(o.exportItems)) { settings.exportItems = EXPORT_ITEMS.filter((k) => o.exportItems.includes(k)); if (!settings.exportItems.length) settings.exportItems = ["diagram"]; }
  if (o.exportFormat === "png" || o.exportFormat === "pdf") settings.exportFormat = o.exportFormat;
  if (o.exportDest === "folder" || o.exportDest === "drive") settings.exportDest = o.exportDest;
  else if (o.exportDest === "download") settings.exportDest = "folder"; // 「ダウンロード」の選択肢はなくなった
  if (o.exportSize in EXPORT_SIZES) settings.exportSize = o.exportSize;
  if (Array.isArray(o.favorites)) settings.favorites = o.favorites.filter((x) => typeof x === "string");
  if (o.lang === "ja" || o.lang === "en") settings.lang = o.lang;
  if (["light", "dark", "system"].includes(o.theme)) settings.theme = o.theme;
}

// このブラウザには「選んだフォルダの名前」と、表示のちらつき防止の言語だけを覚える(設定の本体はアカウントに保存)
function loadSettings() {
  try {
    const o = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (o && typeof o.folderName === "string") settings.folderName = o.folderName;
    if (o && (o.lang === "ja" || o.lang === "en")) settings.lang = o.lang;
    if (o && ["light", "dark", "system"].includes(o.theme)) settings.theme = o.theme;
  } catch (e) {
    /* 保存できない環境では初期値のまま */
  }
}

function storeSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ folderName: settings.folderName, lang: settings.lang, theme: settings.theme }));
  } catch (e) {
    /* 保存できなくても、このページを開いている間は有効 */
  }
  pushAccountSettings();
}

async function pushAccountSettings() {
  if (!sb || !user) return;
  const d = {};
  ACCOUNT_KEYS.forEach((k) => { d[k] = settings[k]; });
  const { error } = await sb.from("user_settings").upsert({ user_id: user.id, data: d, updated_at: new Date().toISOString() });
  if (error) toast("設定をアカウントに保存できませんでした: " + error.message);
}

// 配線図のシート以外の画面を、ライト/ダークに切り替える(system=端末の設定に合わせる)
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
function applyTheme() {
  const dark = settings.theme === "dark" || (settings.theme === "system" && darkQuery && darkQuery.matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", () => { if (settings.theme === "system") applyTheme(); });

function refreshSettingsUI() {
  applyTheme();
  applyPrintSize();
  setLanguage(settings.lang);
  applyAutoSave();
  updateExportLabel();
  if (typeof updateDestUI === "function") updateDestUI();
  if ($("#settings-dialog").open) openSettingsFields();
  render();
  renderLibrary();
  updateUserUI();
}

let settingsUserId = null;
// ログインしたアカウントの設定を読み込む(まだなければ、いまの設定をそのアカウントの初期値にする)
async function syncAccountSettings() {
  const uid = user ? user.id : null;
  if (uid === settingsUserId) return;
  settingsUserId = uid;
  if (!uid) {
    Object.assign(settings, DEFAULT_SETTINGS, { lang: settings.lang, theme: settings.theme, favorites: [] });
    refreshSettingsUI();
    return;
  }
  const { data, error } = await sb.from("user_settings").select("data").eq("user_id", uid).maybeSingle();
  if (error) { settingsUserId = null; return; }
  if (data && data.data) {
    readSettingsObj(data.data);
    pruneFavorites();
    storeSettingsLocalOnly();
    refreshSettingsUI();
  } else {
    await pushAccountSettings();
  }
}

function storeSettingsLocalOnly() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ folderName: settings.folderName, lang: settings.lang, theme: settings.theme })); } catch (e) { /* 無視 */ }
}

function applyAutoSave() {
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = null;
  const min = SAVE_MODES[settings.saveMode];
  if (min) autoTimer = setInterval(autoSaveFile, min * 60 * 1000);
  const badge = $("#autosave-badge");
  badge.hidden = !min;
  badge.textContent = min ? "自動保存: " + min + "分ごと" : "";
}

function updateExportLabel() {
  $("#btn-export").textContent = "出力";
}

function updateDestUI() {
  document.querySelectorAll('input[name="export-dest"]').forEach((r) => { r.checked = r.value === settings.exportDest; });
  $("#folder-name").textContent = settings.folderName ? "選択中: " + settings.folderName : "フォルダは未選択です";
  $("#btn-pick-folder").disabled = !HAS_FOLDER_API;
  document.querySelector('input[name="export-dest"][value="drive"]').disabled = !DRIVE_READY;
}

// ---------- アカウント(ユーザー名・パスワード・言語) ----------
function updateAccountUI() {
  $("#acct-in").hidden = !user;
  $("#acct-cur").textContent = displayName();
  document.querySelectorAll('input[name="lang"]').forEach((r) => { r.checked = r.value === settings.lang; });
  document.querySelectorAll('input[name="theme"]').forEach((r) => { r.checked = r.value === settings.theme; });
}
const acctMsg = (id, text, ok) => {
  const el = $(id);
  el.textContent = text || "";
  el.classList.toggle("ok", !!ok);
};

$("#acct-name-btn").addEventListener("click", async () => {
  acctMsg("#acct-name-msg", "");
  const name = $("#acct-newname").value.trim();
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) return acctMsg("#acct-name-msg", "ユーザー名は半角英数字・_・- の3〜20文字で入力してください(大文字と小文字は区別されません)");
  if (name === displayName()) return acctMsg("#acct-name-msg", "現在のユーザー名と同じです");
  const mine = await sb.from("usernames").select("*").eq("user_id", user.id);
  const rows = mine.data || [];
  // 大文字小文字だけの変更は、同じ名前の表示だけ更新する
  const same = rows.find((r) => r.username === name.toLowerCase());
  if (!same) {
    const taken = await findUsername(name);
    if (taken) return acctMsg("#acct-name-msg", "このユーザー名はすでに使用されています");
    const ins = await sb.from("usernames").insert({ username: name.toLowerCase(), display: name, email: user.email, user_id: user.id });
    if (ins.error) return acctMsg("#acct-name-msg", /duplicate|unique|already/i.test(ins.error.message) ? "このユーザー名はすでに使用されています" : "ユーザー名を変更できませんでした");
    // 古い名前ではログインできなくなる(名前は予約されたまま)。表にない古いアカウントは、いまの名前を無効な行として残す
    const old = displayName().toLowerCase();
    const oldRow = rows.find((r) => r.username === old);
    if (oldRow) await sb.from("usernames").update({ active: false }).eq("username", old);
    else await sb.from("usernames").insert({ username: old, display: displayName(), email: user.email, user_id: user.id, active: false });
  } else if (same.display !== name) {
    await sb.from("usernames").update({ display: name }).eq("username", same.username);
  }
  const up = await sb.auth.updateUser({ data: { username: name } });
  if (up.error) return acctMsg("#acct-name-msg", "ユーザー名を変更できませんでした");
  if (up.data && up.data.user) user = up.data.user;
  else user = Object.assign({}, user, { user_metadata: Object.assign({}, user.user_metadata, { username: name }) });
  $("#acct-newname").value = "";
  updateUserUI();
  updateAccountUI();
  acctMsg("#acct-name-msg", "ユーザー名を変更しました", true);
  toast("ユーザー名を変更しました");
});

$("#acct-pw-btn").addEventListener("click", async () => {
  acctMsg("#acct-pw-msg", "");
  const cur = $("#acct-pw-cur").value, n1 = $("#acct-pw-new").value, n2 = $("#acct-pw-new2").value;
  if (n1.length < 6) return acctMsg("#acct-pw-msg", "パスワードは6文字以上で設定してください");
  if (n1 !== n2) return acctMsg("#acct-pw-msg", "新しいパスワードが一致しません");
  // 本人確認として、現在のパスワードで入り直してから変更する
  const chk = await sb.auth.signInWithPassword({ email: user.email, password: cur });
  if (chk.error) return acctMsg("#acct-pw-msg", "現在のパスワードが正しくありません");
  const up = await sb.auth.updateUser({ password: n1 });
  if (up.error) return acctMsg("#acct-pw-msg", "パスワードを変更できませんでした");
  ["#acct-pw-cur", "#acct-pw-new", "#acct-pw-new2"].forEach((id) => { $(id).value = ""; });
  acctMsg("#acct-pw-msg", "パスワードを変更しました", true);
  toast("パスワードを変更しました");
});

document.querySelectorAll('input[name="theme"]').forEach((r) =>
  r.addEventListener("change", () => {
    if (!r.checked) return;
    settings.theme = r.value;
    applyTheme();
    storeSettings();
  })
);

document.querySelectorAll('input[name="lang"]').forEach((r) =>
  r.addEventListener("change", () => {
    if (!r.checked) return;
    settings.lang = r.value;
    storeSettings();
    setLanguage(settings.lang);
    render();
    renderLibrary();
    updateUserUI();
  })
);

function showSettingsTab(name) {
  document.querySelectorAll(".set-nav button").forEach((b) => {
    const on = b.dataset.tab === name;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== name; });
}
document.querySelectorAll(".set-nav button").forEach((b) => b.addEventListener("click", () => showSettingsTab(b.dataset.tab)));

function openSettings() {
  showSettingsTab("general");
  acctMsg("#acct-name-msg", "");
  acctMsg("#acct-pw-msg", "");
  acctMsg("#contact-msg", "");
  if (user) $("#contact-name").value = displayName();
  openSettingsFields();
  $("#settings-dialog").showModal();
}

function openSettingsFields() {
  updateAccountUI();
  updateDestUI();
  document.querySelectorAll('input[name="save-mode"]').forEach((r) => { r.checked = r.value === settings.saveMode; });
  document.querySelectorAll('input[name="export-format"]').forEach((r) => { r.checked = r.value === settings.exportFormat; });
  document.querySelectorAll('input[name="export-size"]').forEach((r) => { r.checked = r.value === settings.exportSize; });
}

document.querySelectorAll('input[name="save-mode"]').forEach((r) =>
  r.addEventListener("change", () => {
    if (!r.checked) return;
    settings.saveMode = r.value;
    storeSettings();
    applyAutoSave();
  })
);
document.querySelectorAll('input[name="export-format"]').forEach((r) =>
  r.addEventListener("change", () => {
    if (!r.checked) return;
    settings.exportFormat = r.value;
    storeSettings();
    updateExportLabel();
  })
);
document.querySelectorAll('input[name="export-size"]').forEach((r) =>
  r.addEventListener("change", () => {
    if (!r.checked) return;
    settings.exportSize = r.value;
    storeSettings();
    applyPrintSize();
  })
);
document.querySelectorAll('input[name="export-dest"]').forEach((r) =>
  r.addEventListener("change", () => {
    if (!r.checked) return;
    settings.exportDest = r.value;
    storeSettings();
    updateExportLabel();
  })
);
$("#btn-pick-folder").addEventListener("click", pickFolder);
$("#btn-settings").addEventListener("click", openSettings);
$("#settings-close").addEventListener("click", () => $("#settings-dialog").close());
// マニュアル: 内容は Supabase の manual 表にある(書き換えると、公開しなくても全員に反映される)
// 開くたびに最新を読み込み、読めないとき(オフラインなど)は前回の内容を表示する
const MANUAL_CACHE = "va-works-manual";
const MANUAL_STYLE = "body{font-family:'Yu Gothic UI',Meiryo,sans-serif;line-height:1.8;color:#212529;background:#fff;max-width:800px;margin:0 auto;padding:8px 24px 40px;font-size:14px}h1{font-size:24px;color:#1864ab;border-bottom:3px solid #1c7ed6}h2{font-size:18px;color:#1864ab;border-bottom:1px solid #a5d8ff;margin-top:32px}h3{font-size:15px;margin-top:24px}img{max-width:100%;height:auto;border:1px solid #dee2e6;border-radius:6px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ced4da;padding:5px 9px;text-align:left;vertical-align:top}th{background:#e7f5ff}li p{margin:2px 0}";
function showManual(m) {
  $("#manual-frame").srcdoc = '<!DOCTYPE html><meta charset="UTF-8"><base target="_blank"><style>' + MANUAL_STYLE + "</style>" + m.html;
}
async function openManual() {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(MANUAL_CACHE)); } catch (e) { /* なくても読み込む */ }
  const status = $("#manual-status");
  status.textContent = tr("読み込み中...");
  if (cached) showManual(cached);
  else $("#manual-frame").srcdoc = "";
  $("#manual-dialog").showModal();
  let row = null;
  try {
    if (sb) row = (await sb.from("manual").select("html,updated_at").eq("id", 1).maybeSingle()).data;
  } catch (e) { /* 通信できないとき */ }
  if (!row) {
    status.textContent = tr(cached ? "最新の内容を取得できませんでした(前回の内容を表示しています)" : "マニュアルを読み込めませんでした。インターネット接続をご確認ください");
    return;
  }
  status.textContent = tr("最終更新: " + new Date(row.updated_at).toLocaleDateString("ja-JP"));
  if (!cached || cached.updated_at !== row.updated_at) showManual(row);
  try { localStorage.setItem(MANUAL_CACHE, JSON.stringify(row)); } catch (e) { /* 保存できなくても表示はできる */ }
}
$("#btn-manual").addEventListener("click", openManual);
$("#manual-close").addEventListener("click", () => $("#manual-dialog").close());

// お問い合わせ: contact_messages に追加すると、データベース側から Discord に通知される
$("#contact-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("#contact-name").value.trim();
  const message = $("#contact-message").value.trim();
  if (!username || !message) return acctMsg("#contact-msg", "ユーザー名とお問い合わせ内容を入力してください");
  if (!sb) return acctMsg("#contact-msg", "送信できませんでした。時間をおいて再度お試しください。");
  const btn = $("#contact-send");
  btn.disabled = true;
  acctMsg("#contact-msg", "");
  let failed = true;
  try {
    // 送るだけ(内容の読み出しは許可していないので .select() は付けない)
    failed = !!(await sb.from("contact_messages").insert({ username, message })).error;
  } catch (err) { /* 通信できないとき */ }
  btn.disabled = false;
  if (failed) return acctMsg("#contact-msg", "送信できませんでした。時間をおいて再度お試しください。");
  $("#contact-message").value = "";
  acctMsg("#contact-msg", "お問い合わせを送信しました。ご連絡ありがとうございます。", true);
});

// ---------- イベント登録 ----------
$("#event-name").addEventListener("input", (e) => { e.target.classList.remove("need"); project.eventName = e.target.value; markDirty(); draw(); });
$("#venue").addEventListener("input", (e) => { project.venue = e.target.value; markDirty(); draw(); });
$("#author").addEventListener("input", (e) => { project.author = e.target.value; markDirty(); draw(); });
$("#eq-search").addEventListener("input", renderLibrary);
$("#eq-category").addEventListener("change", renderLibrary);
$("#eq-fav-only").addEventListener("click", (e) => {
  const b = e.currentTarget;
  b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true");
  renderLibrary();
});
$("#btn-new-equipment").addEventListener("click", () => openEquipmentDialog(null));
// 保存ボタン: .vawk ファイルに保存(開いたファイルは上書き)
$("#btn-save").addEventListener("click", () => {
  if (needsEventName()) return askEventName();
  saveProjectFile();
});
// 開くボタン: .vawk ファイルを選んで開く
$("#btn-projects").addEventListener("click", openVawkPicker);
$("#btn-export").addEventListener("click", openExportDialog);
$("#export-close").addEventListener("click", () => $("#export-dialog").close());
$("#export-cancel").addEventListener("click", () => $("#export-dialog").close());
document.querySelectorAll('input[name="export-item"]').forEach((c) =>
  c.addEventListener("change", () => {
    settings.exportItems = EXPORT_ITEMS.filter((k) => document.querySelector('input[name="export-item"][value="' + k + '"]').checked);
    storeSettings();
    updateExportDialog();
  })
);
$("#export-run").addEventListener("click", () => {
  $("#export-dialog").close();
  exportOutput();
});
$("#btn-new").addEventListener("click", async () => {
  if (dirty && !(await askConfirm("未保存の変更があります。破棄して新規作成してもよろしいですか?", "破棄して続ける"))) return;
  project = newProject();
  if (user) project.author = displayName();
  selectedCardId = null;
  dirty = false;
  $("#event-name").value = "";
  $("#venue").value = "";
  $("#author").value = project.author;
  render();
});
// ホイール押し込みのドラッグでシートを動かす / Ctrl+スクロールで拡大縮小(カーソル位置を中心に)
{
  const scroller = $("#canvas-scroll");
  let pan = null;
  scroller.addEventListener("pointerdown", (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    pan = { x: e.clientX, y: e.clientY, left: scroller.scrollLeft, top: scroller.scrollTop };
    scroller.setPointerCapture(e.pointerId);
    scroller.classList.add("panning");
  });
  scroller.addEventListener("pointermove", (e) => {
    if (!pan) return;
    scroller.scrollLeft = pan.left - (e.clientX - pan.x);
    scroller.scrollTop = pan.top - (e.clientY - pan.y);
  });
  const endPan = () => { pan = null; scroller.classList.remove("panning"); };
  scroller.addEventListener("pointerup", endPan);
  scroller.addEventListener("pointercancel", endPan);
  scroller.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // 自動スクロールの表示を出さない
  scroller.addEventListener("auxclick", (e) => { if (e.button === 1) e.preventDefault(); });
  scroller.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return; // 普通のスクロールはそのまま
      e.preventDefault();
      const before = svg.getBoundingClientRect();
      const sx = (e.clientX - before.left) / zoom; // カーソルの下にあるシート上の位置
      const sy = (e.clientY - before.top) / zoom;
      zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0015), 0.3, 2);
      draw();
      const after = svg.getBoundingClientRect();
      scroller.scrollLeft += after.left + sx * zoom - e.clientX;
      scroller.scrollTop += after.top + sy * zoom - e.clientY;
    },
    { passive: false }
  );
}

$("#zoom-in").addEventListener("click", () => { zoom = clamp(zoom + 0.1, 0.3, 2); draw(); });
$("#zoom-out").addEventListener("click", () => { zoom = clamp(zoom - 0.1, 0.3, 2); draw(); });
$("#zoom-fit").addEventListener("click", fitZoom);
let skipUnloadWarn = false;
window.addEventListener("beforeunload", (e) => {
  if (dirty && !skipUnloadWarn) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// ---------- 起動 ----------
async function init() {
  buildCategorySelect();
  buildGroupTabs();
  rebuildCategoryFilter();
  loadSettings();
  applyTheme();
  applyPrintSize();
  i18nStart();
  setLanguage(settings.lang);
  applyAutoSave();
  updateExportLabel();
  RESOLUTIONS.forEach((r) => $("#res-list").append(h("option", { value: r })));
  FPS_LIST.forEach((f) => $("#fps-list").append(h("option", { value: f })));

  if (!sb) {
    $("#config-banner").hidden = false;
  } else {
    const { data } = await sb.auth.getSession();
    user = data.session ? data.session.user : null;
    sb.auth.onAuthStateChange((_event, session) => {
      user = session ? session.user : null;
      updateUserUI();
      renderLibrary();
      syncAccountSettings();
    });
    await loadCustomOptions();
    await loadEquipment();
    await syncAccountSettings();
  }
  if (user) {
    project.author = displayName();
    $("#author").value = project.author;
  }
  updateUserUI();
  renderLibrary();
  fitZoom();
  renderInspector();
}

init();

// Delete キーで、選択中のカードをシートから外す(入力欄・ダイアログの操作中は無効)
window.addEventListener("keydown", async (e) => {
  if (e.key !== "Delete" && e.key !== "Backspace") return;
  if (!selectedCardId || drag) return;
  const t = e.target;
  if (t && t.closest && t.closest("input, textarea, select, [contenteditable], dialog[open], .modal")) return;
  if (document.querySelector("dialog[open]")) return;
  e.preventDefault();
  if (await askConfirm("このカードをシートから外してもよろしいですか?(接続も削除されます)", "外す")) removeCard(selectedCardId);
});

// 注意文は画面内のダイアログで表示する(ブラウザ標準のダイアログは使わない)
function askConfirm(message, okLabel) {
  return new Promise((resolve) => {
    const dlg = $("#confirm-dialog");
    $("#confirm-message").textContent = tr(message);
    const ok = $("#confirm-ok");
    ok.textContent = tr(okLabel || "OK");
    const done = (v) => {
      ok.onclick = null; $("#confirm-cancel").onclick = null; dlg.oncancel = null;
      if (dlg.open) dlg.close();
      resolve(v);
    };
    ok.onclick = () => done(true);
    $("#confirm-cancel").onclick = () => done(false);
    dlg.oncancel = (e) => { e.preventDefault(); done(false); };
    dlg.showModal();
    $("#confirm-cancel").focus();
  });
}

// 未保存のままリロード(F5 / Ctrl+R)しようとしたときも、画面内で確認する
window.addEventListener("keydown", async (e) => {
  const reload = e.key === "F5" || ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R"));
  if (!reload || !dirty) return;
  e.preventDefault();
  if (await askConfirm("未保存の変更があります。破棄して再読み込みしてもよろしいですか?", "破棄して再読み込み")) {
    skipUnloadWarn = true;
    location.reload();
  }
});

// ---------- .vawk ファイル(パソコンに保存 / エクスプローラーから開く) ----------
const VAWK_APP = "VA-works";

function projectToVawk() {
  return JSON.stringify({
    app: VAWK_APP,
    format: 1,
    eventName: project.eventName || "",
    venue: project.venue || "",
    author: project.author || "",
    version: project.version || 0,
    savedAt: new Date().toISOString(),
    cards: project.cards,
    connections: project.connections,
  }, null, 1);
}

// .vawk ファイルに保存する。開いた .vawk は同じファイルに上書き、新規は保存先を選ぶ(選べないブラウザではダウンロード)
async function saveProjectFile(opts) {
  const auto = !!(opts && opts.auto);
  if (saving) return;
  saving = true;
  $("#btn-save").disabled = true;
  const prevVersion = project.version || 0;
  try {
    project.version = prevVersion + 1;
    const blob = new Blob([projectToVawk()], { type: "application/octet-stream" });
    let fh = project.fileHandle;
    let overwritten = !!fh;
    if (!fh && typeof window.showSaveFilePicker === "function") {
      try {
        fh = await window.showSaveFilePicker({ suggestedName: project.fileName || vawkFileName(), types: [{ description: "VA-works ファイル", accept: { "application/octet-stream": [".vawk"] } }] });
      } catch (e) {
        if (e && e.name === "AbortError") { project.version = prevVersion; return; } // 保存先の選択をやめた
        fh = null; /* 使えなければ、ダウンロードで保存する */
      }
    }
    if (fh) {
      try {
        const w = await fh.createWritable();
        await w.write(blob);
        await w.close();
        project.fileHandle = fh;
        project.fileName = fh.name;
      } catch (e) {
        project.version = prevVersion;
        project.fileHandle = null; // 書き込めないとき(権限なし・ファイルが消えた等)は、次は保存先を選び直す
        return toast((auto ? "自動保存に失敗しました: " : "ファイルに保存できませんでした: ") + (e && e.message ? e.message : e));
      }
    } else {
      project.fileName = project.fileName || vawkFileName();
      downloadBlob(blob, project.fileName);
    }
    project.source = "file";
    dirty = false;
    draw();
    if (auto) toast("自動保存しました(Ver." + project.version + ")");
    else toast(fh ? "「" + project.fileName + "」に" + (overwritten ? "上書き保存しました" : "保存しました") + "(Ver." + project.version + ")" : "「" + project.fileName + "」をダウンロードしました(Ver." + project.version + ")");
  } finally {
    saving = false;
    $("#btn-save").disabled = false;
  }
}

// 読み込んだデータを点検して、壊れた部分(機材情報のないカード・存在しないカードへの接続など)を取り除く
function sanitizeVawk(o) {
  const num = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const str = (v) => (typeof v === "string" ? v : "");
  const cards = [];
  const seen = new Set();
  (o.cards || []).slice(0, 500).forEach((c) => {
    if (!c || typeof c !== "object" || !c.equipment || typeof c.equipment !== "object") return;
    const ports = (Array.isArray(c.equipment.ports) ? c.equipment.ports : [])
      .filter((p) => p && typeof p === "object")
      .slice(0, 100)
      .map((p) => Object.assign({}, p, { qty: Math.min(64, Math.max(1, parseInt(p.qty, 10) || 1)) }));
    let id = typeof c.id === "string" && c.id && !seen.has(c.id) ? c.id : uid();
    seen.add(id);
    const card = canonCard(Object.assign({}, c, {
      id: id,
      name: str(c.name).slice(0, 200) || str(c.equipment.name).slice(0, 200),
      equipment: Object.assign({}, c.equipment, { name: str(c.equipment.name).slice(0, 200), ports: ports }),
      x: clamp(num(c.x, 30), -CANVAS_LIMIT, CANVAS_LIMIT),
      y: clamp(num(c.y, 30), -CANVAS_LIMIT, CANVAS_LIMIT),
      accessories: Array.isArray(c.accessories) ? c.accessories : [],
      scan: c.scan === "progressive" || c.scan === "interlaced" ? c.scan : "",
    }));
    if (num(c.w, 0) > 0) card.w = c.w; else delete card.w;
    if (num(c.h, 0) > 0) card.h = c.h; else delete card.h;
    cards.push(card);
  });
  const ids = new Set(cards.map((c) => c.id));
  const used = new Set();
  const conns = [];
  (o.connections || []).slice(0, 2000).forEach((cn) => {
    if (!cn || !cn.from || !cn.to || !ids.has(cn.from.card) || !ids.has(cn.to.card)) return;
    const fc = cards.find((c) => c.id === cn.from.card), tc = cards.find((c) => c.id === cn.to.card);
    if (!portOf(fc, cn.from.port) || !portOf(tc, cn.to.port)) return;
    const kt = cn.to.card + ":" + cn.to.port;
    if (used.has(kt)) return; // 同じ入力に2本はつながらない
    used.add(kt);
    conns.push(Object.assign({}, cn, { id: typeof cn.id === "string" && cn.id ? cn.id : uid() }));
  });
  return { cards: cards, connections: conns };
}

async function openVawkFile(file, handle) {
  let o;
  try {
    o = JSON.parse(await file.text());
  } catch (e) {
    return toast("ファイルを読み込めませんでした(.vawk ファイルではありません)");
  }
  if (!o || o.app !== VAWK_APP || !Array.isArray(o.cards) || !Array.isArray(o.connections)) {
    return toast("ファイルを読み込めませんでした(.vawk ファイルではありません)");
  }
  const clean = sanitizeVawk(o);
  if (!clean) return toast("ファイルを読み込めませんでした(配線図のデータが壊れています)");
  if (dirty && !(await askConfirm("未保存の変更があります。破棄してファイルを開いてもよろしいですか?", "破棄して続ける"))) return;
  project = {
    source: "file", // 開いたあとの「保存」は、このファイルへの上書き
    fileHandle: handle || null,
    fileName: file.name,
    eventName: String(o.eventName || "").slice(0, 100),
    venue: String(o.venue || "").slice(0, 100),
    author: String(o.author || "").slice(0, 100),
    version: Math.max(0, Math.floor(Number(o.version) || 0)),
    cards: clean.cards,
    connections: clean.connections,
  };
  selectedCardId = null;
  $("#event-name").value = project.eventName;
  $("#venue").value = project.venue || "";
  $("#author").value = project.author;
  dirty = false;
  render();
  fitZoom();
  toast("「" + file.name + "」を開きました");
}

async function openVawkPicker() {
  if (typeof window.showOpenFilePicker === "function") {
    try {
      const [fh] = await window.showOpenFilePicker({ multiple: false, types: [{ description: "VA-works ファイル", accept: { "application/octet-stream": [".vawk"] } }] });
      return openVawkFile(await fh.getFile(), fh); // ハンドルを持っておくと、あとで同じファイルに上書き保存できる
    } catch (e) {
      if (e && e.name === "AbortError") return;
      /* 使えなければ、ふつうのファイル選択で開く */
    }
  }
  $("#vawk-input").value = "";
  $("#vawk-input").click();
}
$("#vawk-input").addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; if (f) openVawkFile(f); });

// ---------- 機材リスト(Excel) ----------
// シート上のカードを、同じ機材(カテゴリ・名前・メーカー・消費電力が同じもの)ごとにまとめて台数を数える
function equipmentRows() {
  const map = new Map();
  project.cards.forEach((c) => {
    const e = c.equipment || {};
    const item = { group: groupOf(e.category || ""), category: e.category || "", name: c.name || e.name || "", maker: e.maker || "", power: Number(e.power_w) || 0 };
    const key = JSON.stringify([item.category, item.name, item.maker, item.power]);
    const cur = map.get(key);
    if (cur) cur.qty++; else map.set(key, Object.assign(item, { qty: 1 }));
  });
  const order = (g) => { const i = CATEGORY_GROUPS.findIndex((x) => x.name === g); return i < 0 ? 99 : i; };
  return [...map.values()].sort((a, b) => order(a.group) - order(b.group) || CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name, "ja"));
}

function buildEquipmentXlsx() {
  const rows = equipmentRows();
  const T = 2, B = 3, BB = 4, C = 5;
  const head = ["No.", "大枠", "カテゴリ", "製品名", "メーカー", "台数", "消費電力(W/台)", "消費電力(W/合計)"];
  const data = [
    [{ v: "機材リスト", s: 1 }],
    ["イベント名", project.eventName || ""],
    ["会場名", project.venue || ""],
    ["作成者", project.author || ""],
    ["Ver.", project.version ? "Ver." + project.version : ""],
    ["作成日", new Date().toLocaleDateString("ja-JP")],
    [],
    head.map((h) => ({ v: h, s: T })),
  ];
  const first = data.length + 1;
  rows.forEach((r, i) => {
    const n = data.length + 1;
    data.push([{ v: i + 1, s: C }, { v: r.group, s: B }, { v: r.category, s: B }, { v: r.name, s: B }, { v: r.maker, s: B }, { v: r.qty, s: C }, { v: r.power, s: C }, { v: r.qty * r.power, s: C, f: "F" + n + "*G" + n }]);
  });
  const last = data.length;
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const totalPower = Math.round(rows.reduce((s, r) => s + r.qty * r.power, 0) * 100) / 100;
  data.push([{ v: "合計", s: BB }, { v: "", s: BB }, { v: "", s: BB }, { v: "", s: BB }, { v: "", s: BB }, { v: totalQty, s: BB, f: "SUM(F" + first + ":F" + last + ")" }, { v: "", s: BB }, { v: totalPower, s: BB, f: "SUM(H" + first + ":H" + last + ")" }]);
  return XLSX_LIB.build([{ name: "機材リスト", rows: data, widths: [6, 10, 18, 30, 18, 7, 16, 16] }]);
}

// ---------- バージョン情報・アップデート(デスクトップ版) ----------
// ふつうのブラウザ(Web 版)は、開くたびに最新の画面になるので、いつでも最新。
let updating = false;
async function refreshVersionInfo() {
  const cur = $("#ver-current"), st = $("#ver-status"), btn = $("#btn-update"), nt = $("#ver-notes");
  btn.hidden = true; nt.hidden = true;
  const d = window.vawkDesktop;
  if (!d || !d.appVersion) {
    cur.textContent = "Web版";
    st.textContent = "最新のバージョンです";
    return;
  }
  if (updating) return;
  const current = await d.appVersion();
  cur.textContent = "現在のバージョン: " + current;
  st.textContent = "更新を確認しています...";
  const r = await d.checkUpdate();
  if (updating) return;
  if (r && r.error) st.textContent = "更新を確認できませんでした(インターネット接続をご確認ください)";
  else if (r && r.available) {
    st.textContent = "新しいバージョン " + r.version + " があります"; btn.hidden = false;
    if (r.notes) { nt.textContent = "アップデート内容\n" + r.notes; nt.hidden = false; }
  }
  else st.textContent = "最新のバージョンです";
}

// 更新を入れる(設定のボタンと、起動時のお知らせの両方から使う)。setStatus(文字) で進み具合を出す
async function runUpdate(setStatus, onFail) {
  const d = window.vawkDesktop;
  if (!d || updating) return;
  if (dirty && !(await askConfirm("未保存の変更があります。アップデートするとアプリが再起動し、未保存の変更は失われます。\nアップデートしてもよろしいですか?", "更新する"))) return;
  updating = true;
  setStatus("ダウンロードしています... 0%");
  d.onUpdateProgress((pct) => setStatus("ダウンロードしています... " + pct + "%"));
  try {
    await d.downloadUpdate();
    setStatus("アップデートしています。アプリが再起動します...");
    skipUnloadWarn = true; // 再起動のとき「変更が保存されていません」を出さない
    await d.quitAndInstall();
  } catch (e) {
    updating = false;
    skipUnloadWarn = false;
    setStatus("更新に失敗しました: " + (e && e.message ? e.message : e));
    if (onFail) onFail();
  }
}

$("#btn-update").addEventListener("click", () => {
  const btn = $("#btn-update"), st = $("#ver-status");
  btn.disabled = true;
  runUpdate((t) => { st.textContent = t; }, () => { btn.disabled = false; });
});

// PCアプリを起動したとき、新しいバージョンがあればお知らせ(アップデート内容つき)を出す
async function startupUpdateNotice() {
  const d = window.vawkDesktop;
  if (!d || !d.checkUpdate) return;
  const r = await d.checkUpdate().catch(() => null);
  if (!r || !r.available || updating) return;
  await window.splashDone; // 起動画面が終わってから出す
  if (updating) return;
  const dlg = $("#update-dialog");
  $("#update-title").textContent = tr("新しいバージョン " + r.version + " があります(現在のバージョン " + r.current + ")");
  $("#update-notes").textContent = r.notes || tr("(アップデート内容の記載はありません)");
  const prog = $("#update-progress"), now = $("#update-now"), later = $("#update-later");
  prog.hidden = true; now.disabled = false; later.disabled = false;
  later.onclick = () => dlg.close();
  now.onclick = async () => {
    now.disabled = true; later.disabled = true; prog.hidden = false;
    await runUpdate((t) => { prog.textContent = t; }, () => { now.disabled = false; later.disabled = false; });
    if (!updating) { now.disabled = false; later.disabled = false; }
  };
  dlg.oncancel = (e) => { if (updating) e.preventDefault(); };
  dlg.showModal();
}
if (window.vawkDesktop && window.vawkDesktop.checkUpdate) startupUpdateNotice();

// 設定を開くたびに、新しいバージョンがないか確認する
$("#btn-settings").addEventListener("click", () => { refreshVersionInfo(); });

// ---------- カテゴリーの管理(管理者だけ。設定の「カテゴリー」) ----------
// 注意: カテゴリーのデータは、開発用と公開用で同じデータベースを使っています。
let isAdmin = false;
async function refreshAdmin() {
  isAdmin = false;
  // 開発用サイトでだけ使える(公開用サイト・デスクトップ版では、管理者でもタブを出さない)
  if (sb && user && window.IS_DEV_SITE) {
    const { data } = await sb.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
    isAdmin = !!data;
  }
  $("#tab-categories").hidden = !isAdmin;
  if (!isAdmin && !$('[data-pane="categories"]').hidden) showSettingsTab("general");
}

async function reloadCategories() {
  const { data } = await sb.from("categories").select("*");
  if (data && data.length) setCategories(data, []);
  buildCategorySelect();
  rebuildCategoryFilter();
  await loadEquipment();
  render();
  await renderCategoryAdmin();
}

async function renderCategoryAdmin() {
  const box = $("#cat-list");
  if (!isAdmin) { box.textContent = ""; return; }
  const [cats, eqs] = await Promise.all([sb.from("categories").select("*").order("sort"), sb.from("equipment").select("category")]);
  if (cats.error) { box.textContent = "読み込めませんでした: " + cats.error.message; return; }
  const count = {};
  (eqs.data || []).forEach((e) => { count[e.category] = (count[e.category] || 0) + 1; });
  box.innerHTML = "";
  CATEGORY_GROUPS.forEach((g) => {
    box.append(h("h4", { class: "cat-grp" }, g.name));
    const inGrp = cats.data.filter((c) => c.grp === g.name);
    inGrp.forEach((c) => {
      const handle = h("span", { class: "cat-handle", draggable: "true", title: "ドラッグで並び替え" }, "⋮⋮");
      const name = h("input", { type: "text", maxlength: 40, value: c.name, "data-cat": c.name });
      const grp = h("select", {}, CATEGORY_GROUPS.map((x) => h("option", { value: x.name, selected: x.name === c.grp }, x.name)));
      const n = count[c.name] || 0;
      const row = h("div", { class: "cat-row", "data-grp": g.name, "data-row": c.name }, handle, name, grp, h("span", { class: "cat-count" }, n + "件"),
        h("button", { type: "button", onClick: () => saveCategory(c, name.value.trim(), grp.value) }, "保存"),
        h("button", { type: "button", class: "danger", onClick: () => deleteCategory(c, n) }, "削除"));
      handle.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", c.name); e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setDragImage(row, 10, 10); } catch (_) {}
        catDrag = { name: c.name, grp: g.name }; row.classList.add("dragging");
      });
      handle.addEventListener("dragend", () => { catDrag = null; row.classList.remove("dragging"); box.querySelectorAll(".drop-before,.drop-after").forEach((x) => x.classList.remove("drop-before", "drop-after")); });
      row.addEventListener("dragover", (e) => {
        if (!catDrag || catDrag.grp !== g.name || catDrag.name === c.name) return;
        e.preventDefault();
        const after = e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
        row.classList.toggle("drop-after", after); row.classList.toggle("drop-before", !after);
      });
      row.addEventListener("dragleave", () => row.classList.remove("drop-before", "drop-after"));
      row.addEventListener("drop", (e) => {
        if (!catDrag || catDrag.grp !== g.name || catDrag.name === c.name) return;
        e.preventDefault();
        const after = e.clientY > row.getBoundingClientRect().top + row.offsetHeight / 2;
        moveCategory(cats.data, catDrag.name, c.name, after);
      });
      box.append(row);
    });
  });
}

let catDrag = null;
// from を to の前(または後ろ)に移して、並び順(sort)を保存する
async function moveCategory(all, from, to, after) {
  const order = [];
  CATEGORY_GROUPS.forEach((g) => {
    let list = all.filter((c) => c.grp === g.name).map((c) => c.name);
    if (list.includes(from) && list.includes(to)) {
      list = list.filter((x) => x !== from);
      list.splice(list.indexOf(to) + (after ? 1 : 0), 0, from);
    }
    order.push(...list);
  });
  const changed = order.map((name, i) => ({ name, sort: i + 1 })).filter((o) => all.find((c) => c.name === o.name).sort !== o.sort);
  const results = await Promise.all(changed.map((o) => sb.from("categories").update({ sort: o.sort }).eq("name", o.name)));
  const bad = results.find((r) => r.error);
  if (bad) toast("並び替えを保存できませんでした: " + bad.error.message);
  await reloadCategories();
}

async function saveCategory(c, newName, newGrp) {
  if (!newName) return toast("名前を入力してください");
  if (newName !== c.name) {
    if (!(await askConfirm("カテゴリー「" + c.name + "」を「" + newName + "」に変更します。\nこのカテゴリーの機材にも、新しい名前が適用されます。\n(この変更は公開用サイトにも直ちに反映されます)", "変更する"))) return;
    const { error } = await sb.rpc("admin_rename_category", { old_name: c.name, new_name: newName });
    if (error) return toast("変更できませんでした: " + error.message);
  }
  if (newGrp !== c.grp) {
    const { error } = await sb.from("categories").update({ grp: newGrp }).eq("name", newName);
    if (error) return toast("大枠を変更できませんでした: " + error.message);
  }
  toast("保存しました");
  await reloadCategories();
}

async function deleteCategory(c, n) {
  if (n > 0) return toast("「" + c.name + "」の機材が" + n + "件登録されているため削除できません。先に機材のカテゴリーを変更してください");
  if (!(await askConfirm("カテゴリー「" + c.name + "」を削除してもよろしいですか?(この変更は公開用サイトにも直ちに反映されます)", "削除する"))) return;
  const { error } = await sb.rpc("admin_delete_category", { cat_name: c.name });
  if (error) return toast("削除できませんでした: " + error.message);
  toast("削除しました");
  await reloadCategories();
}

$("#cat-add").addEventListener("click", async () => {
  const name = $("#cat-new-name").value.trim();
  if (!name) return toast("名前を入力してください");
  if (CATEGORIES.some((x) => x.toLowerCase() === name.toLowerCase())) return toast("「" + name + "」はすでにあります");
  const { error } = await sb.from("categories").insert({ name, grp: $("#cat-new-grp").value, sort: CATEGORIES.length + 1 });
  if (error) return toast("追加できませんでした: " + error.message);
  $("#cat-new-name").value = "";
  toast("「" + name + "」を追加しました");
  await reloadCategories();
});
document.querySelectorAll(".set-nav button").forEach((b) => b.addEventListener("click", () => { if (b.dataset.tab === "categories") renderCategoryAdmin(); }));


// ---------- 表で一括登録(表計算のような一覧に1行ずつ入力) ----------
const SHEET_COLS = [
  { key: "category", label: "カテゴリー", w: 130 }, { key: "name", label: "製品名 *", w: 170 }, { key: "maker", label: "メーカー", w: 120 },
  { key: "volt", label: "電圧(V)", w: 70 }, { key: "amp", label: "電流(A)", w: 70 }, { key: "power", label: "消費電力(W)", w: 90 },
  { key: "ports", label: "コネクター(クリックして選択)", w: 260 },
];
let sheetRows = [];
const emptySheetRow = () => ({ category: CATEGORIES[0] || "", name: "", maker: "", volt: "", amp: "", power: "", ports: [] });
const sheetRowEmpty = (r) => !(r.name || r.maker || r.volt || r.amp || r.power || (r.ports && r.ports.length));

// コネクターの文字("INPUT HDMI×2, OUTPUT BNC×1")を読み取る。読み取れないときは error を返す
function parsePortsText(text) {
  const out = [];
  const parts = String(text || "").split(/[,、\n;]+/).map((x) => x.trim()).filter(Boolean);
  const IO = { INPUT: "INPUT", IN: "INPUT", 入力: "INPUT", OUTPUT: "OUTPUT", OUT: "OUTPUT", 出力: "OUTPUT", "IN/OUT": "IN/OUT", IO: "IN/OUT", 入出力: "IN/OUT" };
  for (const part of parts) {
    const m = part.normalize("NFKC").match(/^(\S+)\s+(.+?)\s*(?:[×xX*]\s*(\d+))?$/);
    if (!m) return { error: "「" + part + "」を読み取れませんでした(例: INPUT HDMI×2)" };
    const io = IO[m[1].toUpperCase()] || IO[m[1]];
    if (!io) return { error: "「" + m[1] + "」は INPUT / OUTPUT / IN/OUT のいずれかを指定してください" };
    const type = CONNECTOR_TYPES.find((t) => t.toLowerCase() === m[2].trim().toLowerCase());
    if (!type) return { error: "コネクター「" + m[2] + "」は未登録です(" + CONNECTOR_TYPES.join(" / ") + ")" };
    out.push({ io, kind: "", type, qty: Math.max(1, Math.min(64, parseInt(m[3], 10) || 1)) });
  }
  return { ports: out };
}

function renderSheet() {
  const body = $("#sheet-body");
  body.innerHTML = "";
  sheetRows.forEach((r, i) => {
    const tr = h("tr", { "data-i": i }, h("td", { class: "sheet-no" }, String(i + 1)));
    SHEET_COLS.forEach((c, ci) => {
      let el;
      if (c.key === "category") {
        el = h("select", { "data-k": c.key, "data-i": i });
        CATEGORIES.forEach((x) => el.append(h("option", { value: x }, x)));
        if (r.category && !CATEGORIES.includes(r.category)) el.append(h("option", { value: r.category }, r.category));
        el.value = r.category;
      } else if (c.key === "ports") {
        el = h("button", { type: "button", class: "sheet-ports", "data-k": "ports", "data-i": i, title: "クリックしてコネクターを選択", onClick: (e) => openPortsPop(e.currentTarget, r) }, portsSummary(r.ports));
        el.addEventListener("paste", (e) => sheetPaste(e, i, ci));
      } else {
        el = h("input", { type: "text", "data-k": c.key, "data-i": i, value: r[c.key] || "", inputmode: ["volt", "amp", "power"].includes(c.key) ? "decimal" : "text" });
      }
      if (c.key !== "ports") el.addEventListener("input", () => { r[c.key] = el.value; if (c.key === "volt" || c.key === "amp") { if (!r.powerManual) { const p = calcPower(r.volt, r.amp); r.power = p == null ? r.power : String(p); const pe = body.querySelector('input[data-k="power"][data-i="' + i + '"]'); if (pe) pe.value = r.power; } } if (c.key === "power") r.powerManual = true; updateSheetCount(); });
      if (c.key !== "ports") el.addEventListener("paste", (e) => sheetPaste(e, i, ci));
      tr.append(h("td", { style: "min-width:" + c.w + "px" }, el));
    });
    tr.append(h("td", { class: "sheet-act" },
      h("button", { type: "button", class: "mini", title: "この行を複製", onClick: () => { sheetRows.splice(i + 1, 0, Object.assign({}, r, { name: "", ports: (r.ports || []).map((p) => Object.assign({}, p)) })); renderSheet(); } }, "複製"),
      h("button", { type: "button", class: "mini", title: "この行を削除", onClick: () => { sheetRows.splice(i, 1); if (!sheetRows.length) sheetRows.push(emptySheetRow()); renderSheet(); } }, "✕")));
    body.append(tr);
  });
  $("#sheet-head").innerHTML = "";
  $("#sheet-head").append(h("tr", {}, h("th", {}, "#"), ...SHEET_COLS.map((c) => h("th", {}, c.label)), h("th", {}, "")));
  updateSheetCount();
}
function updateSheetCount() {
  const n = sheetRows.filter((r) => !sheetRowEmpty(r)).length;
  $("#sheet-ok").textContent = n ? n + "件を登録" : "登録";
}
// Excel などからコピーした表(タブ区切り)を、選んだセルから貼り付ける
function sheetPaste(e, row, col) {
  const t = (e.clipboardData || window.clipboardData).getData("text");
  if (!/[\t\n]/.test(t)) return; // 1つの値は、ふつうの貼り付け
  e.preventDefault();
  const lines = t.replace(/\r/g, "").replace(/\n+$/, "").split("\n").slice(0, 200);
  lines.forEach((line, li) => {
    const ri = row + li;
    while (sheetRows.length <= ri) sheetRows.push(emptySheetRow());
    line.split("\t").forEach((v, ci) => {
      const c = SHEET_COLS[col + ci];
      if (!c) return;
      v = v.trim();
      if (c.key === "category") { const f = CATEGORIES.find((x) => x.toLowerCase() === v.toLowerCase()); if (f) sheetRows[ri].category = f; }
      else if (c.key === "ports") { const pt = parsePortsText(v); if (pt.ports) sheetRows[ri].ports = pt.ports; }
      else sheetRows[ri][c.key] = v;
      if (c.key === "power") sheetRows[ri].powerManual = true;
    });
  });
  renderSheet();
}

function openSheetDialog(prefill) {
  if (!requireLogin()) return;
  sheetRows = (prefill || []).map((p) => ({ category: p.category, name: p.name, maker: p.maker || "", volt: p.rated_voltage == null ? "" : String(p.rated_voltage), amp: p.rated_current == null ? "" : String(p.rated_current), power: p.power_w == null ? "" : String(p.power_w), powerManual: p.power_w != null, ports: (p.ports || []).filter((x) => !isDantePort(x)).map((x) => ({ io: x.io, type: x.type, qty: x.qty || 1 })) }));
  while (sheetRows.length < 5) sheetRows.push(emptySheetRow());
  closePortsPop();
  $("#sheet-msg").textContent = "";
  renderSheet();
  $("#sheet-dialog").showModal();
}
// 機材登録の画面から「表で登録」へ。入力中の内容を表に引き継ぐ
$("#btn-sheet-eq").addEventListener("click", () => {
  const typed = readEqForm();
  const prefill = typed.name ? [typed] : [];
  $("#eq-dialog").close();
  openSheetDialog(prefill);
});
$("#sheet-add-row").addEventListener("click", () => { sheetRows.push(emptySheetRow()); renderSheet(); const l = $("#sheet-body").querySelector("tr:last-child input[data-k=name]"); if (l) l.focus(); });
$("#sheet-dialog").addEventListener("close", closePortsPop);
$("#sheet-cancel").addEventListener("click", () => $("#sheet-dialog").close());
$("#sheet-close").addEventListener("click", () => $("#sheet-dialog").close());
$("#sheet-ok").addEventListener("click", async () => {
  const msg = (t) => { $("#sheet-msg").textContent = t; };
  msg("");
  const items = [];
  for (let i = 0; i < sheetRows.length; i++) {
    const r = sheetRows[i];
    if (sheetRowEmpty(r)) continue;
    const no = (i + 1) + "行目: ";
    if (!String(r.name).trim()) return msg(no + "製品名を入力してください");
    const pt = { ports: (r.ports || []).map((p) => ({ io: p.io, kind: "", type: p.type, qty: Math.max(1, Math.min(64, parseInt(p.qty, 10) || 1)) })) };
    const num = (v, label) => { if (String(v).trim() === "") return null; const n = parseFloat(String(v).normalize("NFKC")); return isNaN(n) || n < 0 ? NaN : n; };
    const volt = num(r.volt), amp = num(r.amp);
    let power = num(r.power);
    if ([volt, amp, power].some((x) => Number.isNaN(x))) return msg(no + "電圧・電流・消費電力は、0 以上の数値で入力してください");
    if (power == null && volt != null && amp != null) power = calcPower(volt, amp);
    items.push({ category: r.category || CATEGORIES[0], name: String(r.name).trim(), maker: String(r.maker).trim(), rated_voltage: volt, rated_current: amp, power_w: power, ports: pt.ports });
  }
  if (!items.length) return msg("登録する機材が入力されていません");
  if (items.length === 1) {
    const it = items[0], dups = findDuplicateEquipment(it.name, null);
    let id = null;
    if (dups.length) { const c = await askDuplicate(it, dups, false); if (!c) return; if (c !== "new") id = c; }
    const { error } = id ? await sb.from("equipment").update(it).eq("id", id) : await sb.from("equipment").insert(it);
    if (error) return msg("保存に失敗しました: " + error.message);
    $("#sheet-dialog").close(); toast(id ? "機材を更新しました" : "機材を登録しました"); await loadEquipment();
    return;
  }
  await saveBatch(items, { msg, btn: $("#sheet-ok"), close: () => $("#sheet-dialog").close() });
});

// コネクターの要約(表のセルに出す短い文字)
function portsSummary(ports) {
  if (!ports || !ports.length) return "＋ コネクターを選ぶ";
  return ports.map((p) => ioShort(p.io) + " " + p.type + (p.qty > 1 ? "×" + p.qty : "")).join(" / ");
}
// 表のコネクター欄を押すと出る、コネクターの選択パネル(入出力・種類・数を選ぶだけ)
function openPortsPop(btn, row) {
  closePortsPop();
  const pop = h("div", { id: "ports-pop", class: "ports-pop" });
  const redraw = () => {
    pop.innerHTML = "";
    pop.append(h("div", { class: "pp-title" }, "コネクター"));
    (row.ports || []).forEach((p, i) => {
      const io = h("select", {}, ...IO_OPTIONS.map((o) => h("option", { value: o }, o)));
      io.value = p.io;
      io.addEventListener("change", () => { p.io = io.value; sync(); });
      const ty = h("select", {}, ...CONNECTOR_TYPES.map((o) => h("option", { value: o }, o)));
      ty.value = p.type;
      ty.addEventListener("change", () => { p.type = ty.value; sync(); });
      const qty = h("input", { type: "number", min: "1", max: "64", value: String(p.qty || 1), title: "数" });
      qty.addEventListener("input", () => { p.qty = Math.max(1, Math.min(64, parseInt(qty.value, 10) || 1)); sync(); });
      pop.append(h("div", { class: "pp-row" }, io, ty, h("span", {}, "×"), qty, h("button", { type: "button", class: "mini", title: "削除", onClick: () => { row.ports.splice(i, 1); sync(); redraw(); } }, "✕")));
    });
    pop.append(h("div", { class: "pp-quick" },
      h("button", { type: "button", class: "mini", onClick: () => { row.ports = row.ports || []; row.ports.push({ io: "INPUT", type: CONNECTOR_TYPES.includes("HDMI") ? "HDMI" : CONNECTOR_TYPES[0], qty: 1 }); sync(); redraw(); } }, "＋ 入力"),
      h("button", { type: "button", class: "mini", onClick: () => { row.ports = row.ports || []; row.ports.push({ io: "OUTPUT", type: CONNECTOR_TYPES.includes("HDMI") ? "HDMI" : CONNECTOR_TYPES[0], qty: 1 }); sync(); redraw(); } }, "＋ 出力"),
      h("button", { type: "button", class: "mini primary", onClick: closePortsPop }, "閉じる")));
  };
  const sync = () => { btn.textContent = portsSummary(row.ports); updateSheetCount(); };
  if (!row.ports || !row.ports.length) { row.ports = [{ io: "INPUT", type: CONNECTOR_TYPES.includes("HDMI") ? "HDMI" : CONNECTOR_TYPES[0], qty: 1 }]; sync(); }
  redraw();
  const dlg = $("#sheet-dialog");
  dlg.append(pop);
  const r = btn.getBoundingClientRect(), d = dlg.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left - d.left, d.width - 340)) + "px";
  pop.style.top = (r.bottom - d.top + 2) + "px";
  setTimeout(() => document.addEventListener("mousedown", portsPopOutside), 0);
}
function portsPopOutside(e) { const pop = $("#ports-pop"); if (pop && !pop.contains(e.target) && !e.target.closest(".sheet-ports")) closePortsPop(); }
function closePortsPop() { const pop = $("#ports-pop"); if (pop) pop.remove(); document.removeEventListener("mousedown", portsPopOutside); }
