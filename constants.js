// 定数と共通ヘルパー

// カテゴリは大枠(Visual / Audio)に分けて管理する
const CATEGORY_GROUPS = [
  {
    name: "Visual",
    categories: [
      "LED Screen", "LED Processor", "Projector", "Projector Lens", "Display", "Display Stand",
      "Media Server", "Recorder / Player", "Camera", "Camera Lens", "Tripod", "View Finder",
      "CCU", "Remote Controller", "Multi view", "Multi Screen Processor", "Switcher",
      "Matrix Switcher", "Distributor", "Converter", "Visual Accessories",
    ],
  },
  {
    name: "Audio",
    categories: ["Console", "Speaker", "Power Amplifier", "Stage Box", "L2 Switch", "Microphone", "Audio Accessories"],
  },
];
const CATEGORIES = CATEGORY_GROUPS.flatMap((g) => g.categories);

// データベースの「categories」(管理者が編集できる)から、カテゴリーの一覧を作り直す
// rows: [{ name, grp, sort, aliases }] / extra: custom_options にあった(まだ表に移っていない)カテゴリー
const CATEGORY_ALIAS = {}; // 変更前の名前 → いまの名前
function setCategories(rows, extra) {
  CATEGORY_GROUPS.forEach((g) => { g.categories.length = 0; });
  Object.keys(CATEGORY_ALIAS).forEach((k) => delete CATEGORY_ALIAS[k]);
  [...rows].sort((a, b) => (a.sort || 0) - (b.sort || 0) || String(a.name).localeCompare(String(b.name))).forEach((r) => {
    const g = CATEGORY_GROUPS.find((x) => x.name === r.grp) || CATEGORY_GROUPS[0];
    if (!CATEGORY_GROUPS.some((x) => x.categories.includes(r.name))) g.categories.push(r.name);
    (r.aliases || []).forEach((a) => { CATEGORY_ALIAS[a] = r.name; });
  });
  (extra || []).forEach((r) => {
    if (CATEGORY_GROUPS.some((x) => x.categories.includes(r.value))) return;
    (CATEGORY_GROUPS.find((x) => x.name === r.dir) || CATEGORY_GROUPS[0]).categories.push(r.value);
  });
  CATEGORIES.length = 0;
  CATEGORY_GROUPS.forEach((g) => CATEGORIES.push(...g.categories));
}
// 名前が変わったカテゴリーを、いまの名前にそろえる(古い配線図のカード用)
function canonCategory(c) { return CATEGORY_ALIAS[c] || c; }

// カテゴリが属する大枠の名前(どちらにも属さなければ空文字)
function groupOf(category) {
  const g = CATEGORY_GROUPS.find((x) => x.categories.includes(category));
  return g ? g.name : "";
}
// 解像度・フレームレート・走査方式を扱うのは Visual の機材だけ
function hasResolution(card) {
  return groupOf(card && card.equipment && card.equipment.category) === "Visual";
}
// 音声系は配線図のカード見出しを緑にする
function isAudioCategory(c) {
  return groupOf(c) === "Audio";
}

// コネクターの種類(詳細規格は選ばない)
const CONNECTOR_TYPES = ["BNC", "HDMI", "XLR", "NL4", "LAN"];
// 機材登録の「Dante」ボタンで追加する(コネクター種類は LAN、種別が Dante Primary / Secondary)
const DANTE_KINDS = ["Dante Primary", "Dante Secondary"];
const IO_OPTIONS = ["INPUT", "OUTPUT", "IN/OUT"];
const KIND_OPTIONS = ["Loop", "AUX", "Mix"]; // 種別(未選択も可)
// 向き(in=入力側 / out=出力側 / both=どちらも)。追加した選択肢は追加時に向きを決める
const IO_DIRS = { INPUT: "in", OUTPUT: "out", "IN/OUT": "both" };
function ioDir(io) { return IO_DIRS[io] || "out"; }

// 追加された選択肢を取り込む(DB の custom_options の行)
function applyCustomOptions(rows) {
  (rows || []).forEach((r) => {
    if (r.field === "io" && !IO_OPTIONS.includes(r.value)) { IO_OPTIONS.push(r.value); IO_DIRS[r.value] = r.dir || "out"; }
    else if (r.field === "kind" && !KIND_OPTIONS.includes(r.value)) KIND_OPTIONS.push(r.value);
    else if (r.field === "type" && !CONNECTOR_TYPES.includes(r.value)) CONNECTOR_TYPES.push(r.value);
    else if (r.field === "category" && !CATEGORIES.includes(r.value)) {
      const g = CATEGORY_GROUPS.find((x) => x.name === r.dir) || CATEGORY_GROUPS[0];
      g.categories.push(r.value);
      CATEGORIES.push(r.value);
    }
  });
}

// コネクター種類の色(未定義の種類は名前から決める)
function connColor(type) {
  if (CONNECTOR_COLORS[type]) return CONNECTOR_COLORS[type];
  let hsh = 0;
  for (const ch of String(type)) hsh = (hsh * 31 + ch.charCodeAt(0)) % 360;
  return "hsl(" + hsh + ",65%,40%)";
}

const CONNECTOR_COLORS = {
  BNC: "#e03131",
  HDMI: "#1971c2",
  XLR: "#2f9e44",
  NL4: "#9c36b5",
  LAN: "#f08c00",
};

const RESOLUTIONS = ["1280x720", "1920x1080", "1920x1200", "2560x1440", "3840x2160", "4096x2160", "7680x4320"];
const FPS_LIST = ["23.98", "24", "25", "29.97", "30", "50", "59.94", "60"];

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function ioShort(io) {
  return io === "INPUT" ? "IN" : io === "OUTPUT" ? "OUT" : io === "IN/OUT" ? "I/O" : io;
}

// 登録されたポート定義(数量つき)を、個別のポートに展開する
function expandPorts(ports) {
  const out = [];
  const counters = {};
  (ports || []).forEach((p, pi) => {
    const qty = Math.max(1, parseInt(p.qty, 10) || 1);
    for (let n = 1; n <= qty; n++) {
      const key = p.io + "-" + (p.kind || "") + "-" + p.type;
      counters[key] = (counters[key] || 0) + 1;
      out.push({
        id: pi + "-" + n,
        io: p.io,
        type: p.type,
        kind: p.kind || "",
        label:
          DANTE_KINDS.includes(p.kind) && p.type === "LAN"
            ? p.kind + (qty > 1 ? " " + n : "") // Dante はカードに「Dante Primary」「Dante Secondary」と表記(コネクターとしては LAN)
            : (p.kind ? p.kind + " " : "") + ioShort(p.io) + " " + p.type + " " + counters[key],
      });
    }
  });
  return out;
}

function portText(p) {
  return p.label;
}

// シート上のカード名(自由に変更可能。空なら機材の製品名)
function cardName(card) {
  return (card.name && card.name.trim()) || card.equipment.name;
}

// from → to に接続できるか(コネクター種類が同じで、出力側→入力側)
function canConnect(from, to) {
  if (from.type !== to.type) return false;
  const fromOk = ioDir(from.io) !== "in";
  const toOk = ioDir(to.io) !== "out";
  return fromOk && toOk;
}

// 入力側として使えるポートか
function isInputPort(p) {
  return ioDir(p.io) !== "out";
}

// 出力側として使えるポートか
function isOutputPort(p) {
  return ioDir(p.io) !== "in";
}

// 2つのポートの向きを決める。接続できなければ null
function orientPorts(a, b) {
  if (canConnect(a, b)) return [a, b];
  if (canConnect(b, a)) return [b, a];
  return null;
}

function calcPower(voltage, current) {
  const n = Number(voltage) * Number(current);
  return n > 0 ? Math.round(n * 100) / 100 : null;
}

// 全角を2、半角を1として数える
function textUnits(s) {
  let u = 0;
  for (const ch of String(s == null ? "" : s)) u += ch.charCodeAt(0) > 255 ? 2 : 1;
  return u;
}

function clipText(s, maxUnits) {
  let u = 0;
  let out = "";
  for (const ch of String(s == null ? "" : s)) {
    const w = ch.charCodeAt(0) > 255 ? 2 : 1;
    if (u + w > maxUnits) return out + "…";
    u += w;
    out += ch;
  }
  return out;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
