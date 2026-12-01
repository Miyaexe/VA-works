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

// カテゴリが属する大枠の名前(どちらにも属さなければ空文字)
function groupOf(category) {
  const g = CATEGORY_GROUPS.find((x) => x.categories.includes(category));
  return g ? g.name : "";
}
// 音声系は配線図のカード見出しを緑にする
function isAudioCategory(c) {
  return groupOf(c) === "Audio";
}

// コネクターの種類(詳細規格は選ばない)
const CONNECTOR_TYPES = ["BNC", "HDMI", "XLR", "NL4", "LAN"];
const IO_OPTIONS = ["INPUT", "OUTPUT", "IN/OUT"];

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
  return io === "INPUT" ? "IN" : io === "OUTPUT" ? "OUT" : "I/O";
}

// 登録されたポート定義(数量つき)を、個別のポートに展開する
function expandPorts(ports) {
  const out = [];
  const counters = {};
  (ports || []).forEach((p, pi) => {
    const qty = Math.max(1, parseInt(p.qty, 10) || 1);
    for (let n = 1; n <= qty; n++) {
      const key = p.io + "-" + p.type;
      counters[key] = (counters[key] || 0) + 1;
      out.push({
        id: pi + "-" + n,
        io: p.io,
        type: p.type,
        label: ioShort(p.io) + " " + p.type + " " + counters[key],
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
  const fromOk = from.io === "OUTPUT" || from.io === "IN/OUT";
  const toOk = to.io === "INPUT" || to.io === "IN/OUT";
  return fromOk && toOk;
}

// 入力側として使えるポートか
function isInputPort(p) {
  return p.io === "INPUT" || p.io === "IN/OUT";
}

// 出力側として使えるポートか
function isOutputPort(p) {
  return p.io === "OUTPUT" || p.io === "IN/OUT";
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
