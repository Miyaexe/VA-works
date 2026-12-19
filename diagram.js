// A3 アートボード(SVG)への配線図の描画

const ART_W = 1587; // A3横 420mm を 96dpi で換算
const ART_H = 1122; // A3横 297mm
const FOOTER_H = 56;
const CARD_W = 240;
const MIN_CARD_W = 180;
// 出力するときの、カードを収める範囲(枠の内側。左右・上は CARD_PAD、下はフッターの手前まで)
const CARD_PAD = 30;
const CARD_BOTTOM = ART_H - FOOTER_H - 20;
// 画面上のシートには大きさの制限はない。シートのまわりに CANVAS_MARGIN の余白を持つ作業領域を表示する
const CANVAS_MARGIN = 500;
const CANVAS_LIMIT = 6000; // カードを置ける範囲の限界(シートの原点から上下左右)
// 配線ルート
const ROUTE_STUB = 14;      // ポートからまっすぐ出す長さ
const ROUTE_MARGIN = 6;     // カードと線のあいだの最小すきま
const ROUTE_LANES = [0, 7, 14, 21, 28, 35]; // カードの外側に用意する通り道(線が重ならないよう複数)
const ROUTE_BEND = 24;      // 1回曲がるごとのコスト(曲がりの少ないルートを優先)
const ROUTE_TOUCH = 60;     // 別の線の角や途中に触れる場合の追加コスト(重なりは禁止、接触はなるべく避ける)
const ROUTE_MIN_GAP = 5;    // 通り道どうしの最小間隔(これより近い候補は作らない)
const ROUTE_SHARE = 3;      // 重なりを避けきれない場合だけ、他の線と同じ道を通るときの追加コスト
let ROUTE_BOUNDS = { x0: -CANVAS_MARGIN + 12, y0: -CANVAS_MARGIN + 12, x1: ART_W + CANVAS_MARGIN - 12, y1: ART_H + CANVAS_MARGIN - 12 };
const PORT_ROW = 18;
const HEADER_H = 56;
const INFO_LINE = 14;
const FONT = "'Hiragino Sans','Yu Gothic',Meiryo,sans-serif";
const SVGNS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs, text) {
  const e = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
}

function svgText(parent, str, x, y, o) {
  o = o || {};
  parent.appendChild(
    svgEl(
      "text",
      {
        x: x,
        y: y,
        "font-family": FONT,
        "font-size": o.size || 12,
        "font-weight": o.weight || "normal",
        "text-anchor": o.anchor || "start",
        fill: o.fill || "#111",
      },
      str
    )
  );
}

function cardInfoLines(card) {
  const lines = [];
  if (hasResolution(card) && (card.resolution || card.scan)) {
    const sc = card.scan === "progressive" ? "p" : card.scan === "interlaced" ? "i" : "";
    const label = card.resolution ? card.resolution + sc : card.scan === "progressive" ? "プログレッシブ" : "インターレース";
    lines.push("解像度: " + label + (card.fps ? "@" + card.fps : ""));
  }
  if (card.equipment.power_w) lines.push("消費電力: " + card.equipment.power_w + " W");
  (card.accessories || []).forEach((a) => lines.push("＋ " + a));
  return lines;
}

// カードの大きさとポート位置(カード左上からの相対座標)
function layoutCard(card) {
  const ports = expandPorts(card.equipment.ports);
  const leftPorts = ports.filter((p) => ioDir(p.io) === "in");
  const rightPorts = ports.filter((p) => ioDir(p.io) !== "in");
  const rows = Math.max(leftPorts.length, rightPorts.length);
  const portsH = rows ? rows * PORT_ROW + 10 : 0;
  const maxH = 100000; // カードの高さに制限はない
  let info = cardInfoLines(card);
  const room = Math.floor((maxH - HEADER_H - portsH - 6 - 12) / INFO_LINE);
  if (info.length > room) {
    const keep = Math.max(room - 1, 0);
    info = info.slice(0, keep).concat(["…ほか" + (info.length - keep) + "件"]);
  }
  const infoH = info.length ? info.length * INFO_LINE + 12 : 0;
  // 幅・高さは card.w / card.h(マウスで変更)。高さは内容が収まる最小値より小さくならない
  const w = Math.max(MIN_CARD_W, card.w || CARD_W);
  const minH = HEADER_H + portsH + infoH + 6;
  const h = Math.min(maxH, Math.max(minH, card.h || 0));
  const pos = {};
  leftPorts.forEach((p, i) => {
    pos[p.id] = { x: 0, y: HEADER_H + 5 + i * PORT_ROW + PORT_ROW / 2, side: "L", port: p };
  });
  rightPorts.forEach((p, i) => {
    pos[p.id] = { x: w, y: HEADER_H + 5 + i * PORT_ROW + PORT_ROW / 2, side: "R", port: p };
  });
  return { w: w, h: h, minH: minH, pos: pos, info: info, portsH: portsH };
}

function portPoint(card, portId) {
  const l = layoutCard(card);
  const p = l.pos[portId];
  if (!p) return null;
  return { x: card.x + p.x, y: card.y + p.y, side: p.side, port: p.port };
}

// 2点を結ぶ曲線(ポートの向きに合わせて膨らませる)
function connGeom(a, b) {
  const dx = Math.max(50, Math.abs(b.x - a.x) / 2);
  const c1x = a.x + (a.side === "R" ? dx : -dx);
  const c2x = b.x + (b.side === "R" ? dx : -dx);
  return {
    d: "M" + a.x + "," + a.y + " C" + c1x + "," + a.y + " " + c2x + "," + b.y + " " + b.x + "," + b.y,
    mx: (a.x + 3 * c1x + 3 * c2x + b.x) / 8,
    my: (a.y + b.y) / 2,
  };
}

// ---------- シートからはみ出さない配置 ----------
// カードの位置・大きさは SNAP px の格子に合わせる。ほかのカードとポートの高さが「ほぼ同じだけど少しずれる」状態になると、
// 平行な線が数pxしか離れず重なって見えるため、ずれるなら必ず SNAP px 以上離れるようにしている。
const SNAP = 6;
const snapTo = (v) => Math.round(v / SNAP) * SNAP;

// カードの位置・大きさを格子に合わせる(シートの外に置いてもよい。極端に遠くだけ止める)
function fitCardInSheet(card) {
  if (!Number.isFinite(card.x)) card.x = 30;
  if (!Number.isFinite(card.y)) card.y = 30;
  if (card.w) card.w = Math.max(MIN_CARD_W, snapTo(card.w));
  if (card.h) card.h = snapTo(card.h);
  const L = layoutCard(card);
  card.x = clamp(snapTo(card.x), -CANVAS_LIMIT, CANVAS_LIMIT);
  card.y = clamp(snapTo(card.y), -CANVAS_LIMIT, CANVAS_LIMIT);
  if (card.h && card.h > L.h) card.h = L.h;
}

// 画面に出す作業領域(シート+まわりの余白。カードがはみ出していれば広げる)
function canvasBounds(project, layouts) {
  let x0 = -CANVAS_MARGIN, y0 = -CANVAS_MARGIN, x1 = ART_W + CANVAS_MARGIN, y1 = ART_H + CANVAS_MARGIN;
  project.cards.forEach((c) => {
    const L = layouts[c.id];
    x0 = Math.min(x0, c.x - 300); y0 = Math.min(y0, c.y - 300);
    x1 = Math.max(x1, c.x + L.w + 300); y1 = Math.max(y1, c.y + L.h + 300);
  });
  return { x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.ceil(x1), y1: Math.ceil(y1) };
}

// 出力するときの配置。カードがすべて枠の内側に入っていればそのまま、はみ出していれば全部が入るように縮小・移動する
function exportView(project, layouts) {
  if (!project.cards.length) return { s: 1, tx: 0, ty: 0, fits: true };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  project.cards.forEach((c) => {
    const L = layouts[c.id];
    x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y);
    x1 = Math.max(x1, c.x + L.w); y1 = Math.max(y1, c.y + L.h);
  });
  if (x0 >= CARD_PAD && y0 >= CARD_PAD && x1 <= ART_W - CARD_PAD && y1 <= CARD_BOTTOM) return { s: 1, tx: 0, ty: 0, fits: true };
  // 線がカードの外側を回るぶんの余白(約40)を足して、枠の内側(CARD_PAD〜)に収める
  const m = 40;
  x0 -= m; y0 -= m; x1 += m; y1 += m;
  const areaW = ART_W - CARD_PAD * 2, areaH = CARD_BOTTOM - CARD_PAD;
  const s = Math.min(1, areaW / (x1 - x0), areaH / (y1 - y0));
  const tx = CARD_PAD + (areaW - (x1 - x0) * s) / 2 - x0 * s;
  const ty = CARD_PAD + (areaH - (y1 - y0) * s) / 2 - y0 * s;
  return { s: s, tx: tx, ty: ty, fits: false };
}

// ---------- 配線ルート(カードを避けて、いちばん短いルートを探す) ----------
// 直角に曲がる線で、カードの外側だけを通る。曲がる回数が少なく、ほかの線と重ならないルートを優先する。
// ルートが見つからない場合だけ null を返し、呼び出し側が曲線で代用する。

function roundedPath(pts, r) {
  let d = "M" + pts[0].x + "," + pts[0].y;
  for (let k = 1; k < pts.length - 1; k++) {
    const p0 = pts[k - 1], v = pts[k], p1 = pts[k + 1];
    const l1 = Math.hypot(p0.x - v.x, p0.y - v.y);
    const l2 = Math.hypot(p1.x - v.x, p1.y - v.y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const sx = v.x + ((p0.x - v.x) / l1) * rr, sy = v.y + ((p0.y - v.y) / l1) * rr;
    const ex = v.x + ((p1.x - v.x) / l2) * rr, ey = v.y + ((p1.y - v.y) / l2) * rr;
    d += " L" + sx + "," + sy + " Q" + v.x + "," + v.y + " " + ex + "," + ey;
  }
  const last = pts[pts.length - 1];
  return d + " L" + last.x + "," + last.y;
}

function simplifyPoints(pts) {
  const out = [];
  pts.forEach((p) => {
    const q = out[out.length - 1];
    if (q && Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) < 0.01) return;
    out.push({ x: p.x, y: p.y });
  });
  for (let k = out.length - 2; k >= 1; k--) {
    const a = out[k - 1], b = out[k], c = out[k + 1];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 0.01) out.splice(k, 1);
  }
  return out;
}

// 直近に描いた配線の折れ線(点の並び)。ドラッグで線を動かすときに使う
let WIRE_PTS = {};
let CANVAS_BOUNDS = { x0: 0, y0: 0, x1: ART_W, y1: ART_H };
let lastRoutePts = {};
// 前回引いた線の経路。つなぎ先の位置が変わっておらず、カードにも当たっていなければ、そのまま使い続ける
// (カードの大きさを変えたときなどに、関係のない線まで引き直されて動いてしまうのを防ぐ)
let ROUTE_CACHE = {};

// 折れ線がカードの内側を通るか(カードの縁に沿う・ポートから出るだけなら通らない扱い)
function ptsHitCards(pts, rects) {
  const E = 1;
  for (let k = 0; k < pts.length - 1; k++) {
    const p = pts[k], q = pts[k + 1];
    const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
    for (const r of rects) if (x1 > r.x0 + E && x0 < r.x1 - E && y1 > r.y0 + E && y0 < r.y1 - E) return true;
  }
  return false;
}

function ptsInBounds(pts) {
  const B = ROUTE_BOUNDS;
  return pts.every((p) => p.x >= B.x0 && p.x <= B.x1 && p.y >= B.y0 && p.y <= B.y1);
}

function routeConnections(project, layouts, pointOf) {
  lastRoutePts = {};
  if (!project.connections.length) ROUTE_CACHE = {};
  const out = {};
  const M = ROUTE_MARGIN, B = ROUTE_BOUNDS, EPS = 0.01;

  // 通れない場所 = カード(まわりに少し余白を足した長方形の内側)
  const rects = project.cards.map((c) => {
    const L = layouts[c.id];
    return { x0: c.x - M, y0: c.y - M, x1: c.x + L.w + M, y1: c.y + L.h + M };
  });

  // 同じ出力ポートから出る線(Quad)は1つの信号なので「同じグループ」とし、束ねて通ってよい
  const famIds = new Map();
  const famOf = (cn) => {
    const k = cn.from.card + ":" + cn.from.port;
    if (!famIds.has(k)) famIds.set(k, famIds.size + 1);
    return famIds.get(k);
  };

  // 接続ごとの出入口。ポートからまっすぐ ROUTE_STUB だけ外へ出た点(S, E)の間をつなぐ
  const jobs = [];
  project.connections.forEach((cn) => {
    const a = pointOf(cn.from.card, cn.from.port);
    const b = pointOf(cn.to.card, cn.to.port);
    if (!a || !b) return;
    const da = a.side === "R" ? 1 : -1;
    const db = b.side === "R" ? 1 : -1;
    const S = { x: a.x + da * ROUTE_STUB, y: a.y };
    const E = { x: b.x + db * ROUTE_STUB, y: b.y };
    jobs.push({ id: cn.id, fam: famOf(cn), a: a, b: b, da: da, db: db, S: S, E: E, dist: Math.abs(S.x - E.x) + Math.abs(S.y - E.y) });
  });
  if (!jobs.length) return out;
  jobs.sort((p, q) => p.dist - q.dist); // 近い線から先に通り道を取る

  // 前回の経路が使えるか調べる(両端の位置・向きが同じで、カードや端に当たらない)
  const fresh = {};
  jobs.forEach((j) => {
    j.key = [j.a.x, j.a.y, j.a.side, j.b.x, j.b.y, j.b.side].join(",");
    const c = ROUTE_CACHE[j.id];
    if (!c || c.key !== j.key || c.pts.length < 2) return;
    const chk = c.pts.slice();
    chk[0] = j.S; chk[chk.length - 1] = j.E; // 余白の内側から出るポート直後の部分は調べない
    if (!ptsHitCards(chk, rects) && ptsInBounds(chk)) j.reuse = c.pts;
  });

  // 線を通せる位置の候補(出入口の座標・カードの外側のレーン・シートの端)
  const half = (v) => Math.round(v * 2) / 2;
  // 出入口の座標は必ず入れる。レーンなどの候補は、すでにある線から ROUTE_MIN_GAP 以内なら入れない
  // (数pxしか離れていない線は見た目で重なってしまうため)
  const xs0 = [], ys0 = [];
  const mustX = (v) => { v = half(v); if (v >= B.x0 && v <= B.x1 && !xs0.includes(v)) xs0.push(v); };
  const mustY = (v) => { v = half(v); if (v >= B.y0 && v <= B.y1 && !ys0.includes(v)) ys0.push(v); };
  const maybe = (arr, lo, hi) => (v) => {
    v = half(v);
    if (v < lo || v > hi) return;
    for (let k = 0; k < arr.length; k++) if (Math.abs(arr[k] - v) < ROUTE_MIN_GAP) return;
    arr.push(v);
  };
  const addX = maybe(xs0, B.x0, B.x1), addY = maybe(ys0, B.y0, B.y1);
  jobs.forEach((j) => { mustX(j.S.x); mustX(j.E.x); mustY(j.S.y); mustY(j.E.y); });
  jobs.forEach((j) => { if (j.reuse) j.reuse.forEach((p) => { mustX(p.x); mustY(p.y); }); });
  jobs.forEach((j) => addX((j.S.x + j.E.x) / 2));
  ROUTE_LANES.forEach((l) =>
    rects.forEach((r) => {
      addX(r.x0 - l); addX(r.x1 + l); addY(r.y0 - l); addY(r.y1 + l);
    })
  );
  for (let k = 4; k <= 32; k += 7) { addX(B.x0 + k); addX(B.x1 - k); addY(B.y0 + k); addY(B.y1 - k); }
  const xs = xs0.sort((p, q) => p - q);
  const ys = ys0.sort((p, q) => p - q);
  const nx = xs.length, ny = ys.length;
  if (nx < 2 || ny < 2) return out;
  const xi = new Map(xs.map((v, i) => [v, i]));
  const yi = new Map(ys.map((v, i) => [v, i]));

  // 格子の辺のうち、カードを横切るものを通行止めにする
  const hb = new Uint8Array(ny * (nx - 1)); // 横方向の辺 (i,j)→(i+1,j)
  const vb = new Uint8Array(nx * (ny - 1)); // 縦方向の辺 (i,j)→(i,j+1)
  rects.forEach((r) => {
    for (let j = 0; j < ny; j++) {
      const y = ys[j];
      if (y > r.y0 + EPS && y < r.y1 - EPS)
        for (let i = 0; i < nx - 1; i++) if (xs[i + 1] > r.x0 + EPS && xs[i] < r.x1 - EPS) hb[j * (nx - 1) + i] = 1;
    }
    for (let i = 0; i < nx; i++) {
      const x = xs[i];
      if (x > r.x0 + EPS && x < r.x1 - EPS)
        for (let j = 0; j < ny - 1; j++) if (ys[j + 1] > r.y0 + EPS && ys[j] < r.y1 - EPS) vb[i * (ny - 1) + j] = 1;
    }
  });

  // すでに引いた線の使用状況(どのグループが使っているか)
  const huse = new Int32Array(hb.length); // 辺
  const vuse = new Int32Array(vb.length);
  const nst = new Int32Array(nx * ny);    // 点を「まっすぐ通過」しているグループ
  const ntn = new Int32Array(nx * ny);    // 点で「曲がる・始まる・終わる」グループ

  // ポートからの短い直線部分(a→S, E→b)の上にある格子点・辺を、全部の線の分だけ先に使用済みにする
  // (先に引いた別の線が、あとから決まる直線部分の上に乗ってしまわないように)
  const markStub = (p, q, fam) => {
    const j = yi.get(half(q.y));
    if (j === undefined) return;
    const lo = Math.min(p.x, q.x), hi = Math.max(p.x, q.x);
    for (let i = 0; i < nx; i++) {
      if (xs[i] > lo - EPS && xs[i] < hi + EPS) {
        nst[j * nx + i] = nst[j * nx + i] || fam;
        if (i + 1 < nx && xs[i + 1] < hi + EPS) huse[j * (nx - 1) + i] = huse[j * (nx - 1) + i] || fam;
      }
    }
  };
  jobs.forEach((j) => { markStub(j.a, j.S, j.fam); markStub(j.b, j.E, j.fam); });

  // 前回の経路をそのまま使う線も、通り道として使用済みにする(ほかの線がよける)
  jobs.forEach((j) => {
    if (!j.reuse) return;
    const P = j.reuse, fam = j.fam;
    for (let k = 0; k + 1 < P.length; k++) {
      const p = P[k], q = P[k + 1];
      if (Math.abs(p.y - q.y) < EPS) {
        const jj = yi.get(half(p.y)); if (jj === undefined) continue;
        const lo = Math.min(p.x, q.x), hi = Math.max(p.x, q.x);
        for (let i = 0; i < nx; i++) {
          if (xs[i] > lo - EPS && xs[i] < hi + EPS) {
            if (xs[i] > lo + EPS && xs[i] < hi - EPS) nst[jj * nx + i] = nst[jj * nx + i] || fam;
            if (i + 1 < nx && xs[i + 1] < hi + EPS) huse[jj * (nx - 1) + i] = fam;
          }
        }
      } else if (Math.abs(p.x - q.x) < EPS) {
        const ii = xi.get(half(p.x)); if (ii === undefined) continue;
        const lo = Math.min(p.y, q.y), hi = Math.max(p.y, q.y);
        for (let jj = 0; jj < ny; jj++) {
          if (ys[jj] > lo - EPS && ys[jj] < hi + EPS) {
            if (ys[jj] > lo + EPS && ys[jj] < hi - EPS) nst[jj * nx + ii] = nst[jj * nx + ii] || fam;
            if (jj + 1 < ny && ys[jj + 1] < hi + EPS) vuse[ii * (ny - 1) + jj] = fam;
          }
        }
      }
    }
    for (let k = 1; k + 1 < P.length; k++) {
      const ii = xi.get(half(P[k].x)), jj = yi.get(half(P[k].y));
      if (ii !== undefined && jj !== undefined) ntn[jj * nx + ii] = fam;
    }
  });

  // A* 探索(状態 = 格子の点 × 進んでいる向き。向きを変えるとコスト加算)
  const N = nx * ny * 4;
  const g = new Float64Array(N);
  const stamp = new Int32Array(N);
  const closed = new Int32Array(N);
  const par = new Int32Array(N);
  const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1]; // 0:右 1:左 2:下 3:上
  let gen = 0;

  jobs.forEach((job) => {
    if (job.reuse) {
      lastRoutePts[job.id] = job.reuse;
      out[job.id] = roundedPath(job.reuse, 8);
      fresh[job.id] = { key: job.key, pts: job.reuse };
      return;
    }
    const si = xi.get(half(job.S.x)), sj = yi.get(half(job.S.y));
    const ei = xi.get(half(job.E.x)), ej = yi.get(half(job.E.y));
    if (si === undefined || sj === undefined || ei === undefined || ej === undefined) return;
    const fam = job.fam;
    const toward = job.db > 0 ? 1 : 0; // E に着くときの、ポートへ向かう向き
    const d0 = job.da > 0 ? 0 : 1;     // 最初はポートから外へ向かう向き(戻る向きは禁止)
    const midX = (job.S.x + job.E.x) / 2; // 同じ長さなら、2点の中間あたりで曲がるルートを選ぶ
    const sid = (i, j, d) => (j * nx + i) * 4 + d;
    const hfun = (i, j) => Math.abs(xs[i] - xs[ei]) + Math.abs(ys[j] - ys[ej]);
    // 点 n を、向き d で通過/nd へ曲がるのが他グループとぶつからないか
    const nodeOk = (n, turning) => {
      if (ntn[n] && ntn[n] !== fam) return false;
      if (turning && nst[n] && nst[n] !== fam) return false;
      return true;
    };

    // hard=true: 他の線と同じ辺は使わない(触れるのはコスト) / false: 使えるが割り増しコスト(最後の手段)
    const search = (hard) => {
      gen++;
      const hf = [], hid = [];
      const push = (f, id) => {
        let k = hf.length;
        hf.push(f); hid.push(id);
        while (k > 0) {
          const p = (k - 1) >> 1;
          if (hf[p] <= f) break;
          hf[k] = hf[p]; hid[k] = hid[p]; k = p;
        }
        hf[k] = f; hid[k] = id;
      };
      const pop = () => {
        const f0 = hf[0], id0 = hid[0];
        const f = hf.pop(), id = hid.pop();
        const n = hf.length;
        if (n > 0) {
          let k = 0;
          for (;;) {
            let c = 2 * k + 1;
            if (c >= n) break;
            if (c + 1 < n && hf[c + 1] < hf[c]) c++;
            if (hf[c] >= f) break;
            hf[k] = hf[c]; hid[k] = hid[c]; k = c;
          }
          hf[k] = f; hid[k] = id;
        }
        return [f0, id0];
      };

      const start = sid(si, sj, d0);
      stamp[start] = gen; g[start] = 0; par[start] = -1;
      push(hfun(si, sj), start);
      while (hf.length) {
        const [, id] = pop();
        if (id < 0) return -id - 1;
        if (closed[id] === gen) continue;
        closed[id] = gen;
        const d = id & 3;
        const cell = id >> 2;
        const i = cell % nx, j = (cell - i) / nx;
        if (i === ei && j === ej) {
          const touchE = hard && !nodeOk(cell, d !== toward) ? ROUTE_TOUCH : 0;
          push(g[id] + (d === toward ? 0 : ROUTE_BEND) + touchE, -id - 1); // 終点: 最後の曲がり分を足して確定待ち
          continue;
        }
        for (let nd = 0; nd < 4; nd++) {
          if (nd === (d ^ 1)) continue;
          const ni = i + DX[nd], nj = j + DY[nd];
          if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
          let blocked, owner, len;
          if (nd < 2) {
            const k = j * (nx - 1) + (nd === 0 ? i : ni);
            blocked = hb[k]; owner = huse[k]; len = Math.abs(xs[ni] - xs[i]);
          } else {
            const k = i * (ny - 1) + (nd === 2 ? j : nj);
            blocked = vb[k]; owner = vuse[k]; len = Math.abs(ys[nj] - ys[j]);
            len += len * Math.abs(xs[i] - midX) * 0.0003; // ごくわずかな偏りだけ(経路の長さは変えない)
          }
          if (blocked) continue;
          const foreign = owner !== 0 && owner !== fam;
          if (hard && foreign) continue; // 他の線と同じ辺は使わない(重なり禁止)
          const touch = hard && !nodeOk(cell, nd !== d) ? ROUTE_TOUCH : 0;
          const ng = g[id] + len * (1 + (foreign ? ROUTE_SHARE : 0)) + (nd !== d ? ROUTE_BEND : 0) + touch;
          const t = sid(ni, nj, nd);
          if (stamp[t] !== gen || ng < g[t]) {
            stamp[t] = gen; g[t] = ng; par[t] = id;
            push(ng + hfun(ni, nj), t);
          }
        }
      }
      return -1;
    };

    let found = search(true);
    if (found < 0) found = search(false);
    if (found < 0) return; // ルートなし → 呼び出し側が曲線で代用

    const chain = [];
    for (let s = found; s !== -1; s = par[s]) chain.push(s);
    chain.reverse();

    // この線が使った辺・点を記録(次の線がよける)
    const nodes = [];
    chain.forEach((s, k) => {
      const cell = s >> 2;
      const i = cell % nx, j = (cell - i) / nx;
      nodes.push({ x: xs[i], y: ys[j] });
      if (k > 0) {
        const pc = chain[k - 1] >> 2;
        const pi = pc % nx, pj = (pc - pi) / nx;
        const nd = s & 3;
        if (nd < 2) huse[j * (nx - 1) + (nd === 0 ? pi : i)] = fam;
        else vuse[i * (ny - 1) + (nd === 2 ? pj : j)] = fam;
      }
      const inDir = s & 3;
      const outDir = k + 1 < chain.length ? chain[k + 1] & 3 : toward; // 最後は E→ポートへ向かう向き
      if (inDir === outDir) nst[cell] = nst[cell] || fam;
      else ntn[cell] = fam;
    });
    const pts = simplifyPoints([{ x: job.a.x, y: job.a.y }].concat(nodes, [{ x: job.b.x, y: job.b.y }]));
    lastRoutePts[job.id] = pts;
    out[job.id] = roundedPath(pts, 8);
    fresh[job.id] = { key: job.key, pts: pts };
  });
  ROUTE_CACHE = fresh;
  return out;
}

function renderDiagram(svg, project, opts) {
  const selectedId = (opts && opts.selectedId) || null;
  const zoom = (opts && opts.zoom) || 1;

  const forExport = !!(opts && opts.forExport);

  while (svg.firstChild) svg.removeChild(svg.firstChild);

  const layouts = {};
  const cardMap = {};
  project.cards.forEach((c) => {
    layouts[c.id] = layoutCard(c);
    cardMap[c.id] = c;
  });

  // 画面: シートのまわりに余白のある作業領域を出す(カードはシートの外にも置ける)
  // 出力: 枠の大きさ(A3)だけ。カードがはみ出していれば、全部が入るように縮小・移動して切り抜く
  const bounds = canvasBounds(project, layouts);
  CANVAS_BOUNDS = bounds;
  ROUTE_BOUNDS = { x0: bounds.x0 + 12, y0: bounds.y0 + 12, x1: bounds.x1 - 12, y1: bounds.y1 - 12 };
  const view = forExport ? exportView(project, layouts) : { s: 1, tx: 0, ty: 0, fits: true };
  if (forExport) {
    svg.setAttribute("viewBox", "0 0 " + ART_W + " " + ART_H);
    svg.setAttribute("width", ART_W * zoom);
    svg.setAttribute("height", ART_H * zoom);
    svg.appendChild(svgEl("rect", { x: 0, y: 0, width: ART_W, height: ART_H, fill: "#ffffff" }));
  } else {
    svg.setAttribute("viewBox", bounds.x0 + " " + bounds.y0 + " " + (bounds.x1 - bounds.x0) + " " + (bounds.y1 - bounds.y0));
    svg.setAttribute("width", (bounds.x1 - bounds.x0) * zoom);
    svg.setAttribute("height", (bounds.y1 - bounds.y0) * zoom);
    svg.appendChild(svgEl("rect", { x: bounds.x0, y: bounds.y0, width: bounds.x1 - bounds.x0, height: bounds.y1 - bounds.y0, fill: "#ffffff" })); // 制限のない白いシート
  }
  const worldStart = svg.childNodes.length; // ここから先(線とカード)を、あとで1つにまとめて枠の下に置く

  const used = new Set();
  project.connections.forEach((cn) => {
    used.add(cn.from.card + ":" + cn.from.port);
    used.add(cn.to.card + ":" + cn.to.port);
  });

  const pointOf = (cardId, portId) => {
    const c = cardMap[cardId];
    if (!c) return null;
    const p = layouts[cardId].pos[portId];
    if (!p) return null;
    return { x: c.x + p.x, y: c.y + p.y, side: p.side, port: p.port };
  };

  // --- 接続線(カードの下に描く) ---
  const gConn = svgEl("g");
  svg.appendChild(gConn);
  const routes = routeConnections(project, layouts, pointOf);
  const cardRects = project.cards.map((c) => ({ x0: c.x, y0: c.y, x1: c.x + layouts[c.id].w, y1: c.y + layouts[c.id].h }));
  WIRE_PTS = {};
  project.connections.forEach((cn) => {
    const a = pointOf(cn.from.card, cn.from.port);
    const b = pointOf(cn.to.card, cn.to.port);
    if (!a || !b) return;
    const color = connColor(a.port.type);
    let d = routes[cn.id] || connGeom(a, b).d; // ルートが見つからないときだけ曲線
    if (lastRoutePts[cn.id]) WIRE_PTS[cn.id] = lastRoutePts[cn.id];
    // 手で動かした線: 両端の位置が変わっていなくて、カードにもぶつからないときだけ使う(そうでなければ自動ルート)
    const m = cn.manual;
    if (
      m && m.pts && m.pts.length >= 2 &&
      Math.abs(m.pts[0].x - a.x) < 0.5 && Math.abs(m.pts[0].y - a.y) < 0.5 &&
      Math.abs(m.pts[m.pts.length - 1].x - b.x) < 0.5 && Math.abs(m.pts[m.pts.length - 1].y - b.y) < 0.5 &&
      ptsInBounds(m.pts) && !ptsHitCards(m.pts, cardRects)
    ) {
      d = roundedPath(m.pts, 8);
      WIRE_PTS[cn.id] = m.pts;
    }
    // 実線のみ(説明タグは付けない)
    gConn.appendChild(svgEl("path", { d: d, fill: "none", stroke: color, "stroke-width": 2.5 }));
    gConn.appendChild(
      svgEl("path", { d: d, fill: "none", stroke: "transparent", "stroke-width": 14, "data-conn": cn.id, style: "cursor:pointer" })
    );
  });

  // --- 機材カード ---
  const gCards = svgEl("g");
  svg.appendChild(gCards);
  project.cards.forEach((c) => {
    const L = layouts[c.id];
    const sel = c.id === selectedId;
    const g = svgEl("g", { transform: "translate(" + c.x + "," + c.y + ")", "data-card-id": c.id, style: "cursor:move" });
    g.appendChild(
      svgEl("rect", { x: 0, y: 0, width: L.w, height: L.h, rx: 6, fill: "#ffffff", stroke: sel ? "#1c7ed6" : "#495057", "stroke-width": sel ? 3 : 1.2 })
    );
    if (typeof dropTargetId !== "undefined" && dropTargetId === c.id) g.appendChild(svgEl("rect", { x: -4, y: -4, width: L.w + 8, height: L.h + 8, rx: 9, fill: "rgba(47,158,68,0.10)", stroke: "#2f9e44", "stroke-width": 3, "stroke-dasharray": "7 4", "pointer-events": "none" }));
    const headFill = isAudioCategory(c.equipment.category) ? "#e3f6e8" : "#e4edff";
    g.appendChild(svgEl("rect", { x: 1, y: 1, width: L.w - 2, height: HEADER_H - 2, rx: 5, fill: headFill }));
    g.appendChild(svgEl("rect", { x: 1, y: HEADER_H - 8, width: L.w - 2, height: 7, fill: headFill }));
    g.appendChild(svgEl("line", { x1: 0, y1: HEADER_H, x2: L.w, y2: HEADER_H, stroke: "#868e96", "stroke-width": 0.8 }));
    svgText(g, c.equipment.category, 10, 15, { size: 9, fill: "#555" });
    // 幅に合わせて表示できる文字数を変える(全角=2、半角=1で数える)
    svgText(g, clipText(cardName(c), Math.floor((L.w - 20) / 7.2)), 10, 33, { size: 13, weight: "bold" });
    svgText(g, clipText(c.equipment.maker || "", Math.floor((L.w - 20) / 5.2)), 10, 48, { size: 10, fill: "#444" });

    Object.keys(L.pos).forEach((pid) => {
      const p = L.pos[pid];
      const color = connColor(p.port.type);
      const isUsed = used.has(c.id + ":" + pid);
      g.appendChild(svgEl("circle", { cx: p.x, cy: p.y, r: 5, fill: isUsed ? color : "#ffffff", stroke: color, "stroke-width": 2 }));
      svgText(g, clipText(portText(p.port), Math.floor((L.w / 2 - 14) / 5)), p.side === "L" ? 11 : L.w - 11, p.y + 3.5, {
        size: 10,
        anchor: p.side === "L" ? "start" : "end",
      });
      g.appendChild(
        svgEl("circle", { cx: p.x, cy: p.y, r: 10, fill: "transparent", class: "port-hit", "data-card": c.id, "data-port": pid, style: "cursor:crosshair" })
      );
    });

    if (L.info.length) {
      const y0 = HEADER_H + L.portsH;
      g.appendChild(svgEl("line", { x1: 8, y1: y0 + 2, x2: L.w - 8, y2: y0 + 2, stroke: "#ced4da", "stroke-width": 0.8, "stroke-dasharray": "3 3" }));
      L.info.forEach((s, i) => svgText(g, clipText(s, Math.floor((L.w - 20) / 5.6)), 10, y0 + 16 + i * INFO_LINE, { size: 10, fill: "#333" }));
    }
    // 選択中のカードだけ、右下にサイズ変更のつまみを出す(印刷・PNGでは選択解除されるので出ない)
    if (sel) {
      g.appendChild(svgEl("polygon", { points: (L.w - 14) + "," + L.h + " " + L.w + "," + L.h + " " + L.w + "," + (L.h - 14), fill: "#1c7ed6", "pointer-events": "none" }));
      g.appendChild(svgEl("rect", { x: L.w - 18, y: L.h - 18, width: 22, height: 22, fill: "transparent", "data-resize": c.id, style: "cursor:nwse-resize" }));
    }
    gCards.appendChild(g);
  });

  // --- 線とカードをまとめる(出力では、縮小・移動してから枠の範囲で切り抜く) ---
  const world = svgEl("g", forExport ? { transform: "translate(" + view.tx + "," + view.ty + ") scale(" + view.s + ")", "clip-path": "url(#sheet-clip)" } : {});
  [...svg.childNodes].slice(worldStart).forEach((n) => world.appendChild(n));
  if (forExport) {
    const defs = svgEl("defs");
    const cp = svgEl("clipPath", { id: "sheet-clip", clipPathUnits: "userSpaceOnUse" });
    // 切り抜きの範囲(変換前の座標)。枠の内側 = 出力画像の (0,0)〜(ART_W, フッターの上)
    cp.appendChild(svgEl("rect", { x: -view.tx / view.s, y: -view.ty / view.s, width: ART_W / view.s, height: (ART_H - FOOTER_H) / view.s }));
    defs.appendChild(cp);
    svg.insertBefore(defs, svg.childNodes[worldStart] || null);
  }
  svg.appendChild(world);
  if (!forExport) {
    // 出力の範囲の目安: カードがシートからはみ出しているとき、出力される範囲(破線)を出す
    const ev = exportView(project, layouts);
    if (!ev.fits) {
      svg.appendChild(svgEl("rect", {
        x: -ev.tx / ev.s, y: -ev.ty / ev.s, width: ART_W / ev.s, height: (ART_H - FOOTER_H) / ev.s,
        fill: "none", stroke: "#1c7ed6", "stroke-width": 2 / Math.max(ev.s, 0.2), "stroke-dasharray": "10 6", "pointer-events": "none",
      }));
    }
  }

  // --- 枠(切り抜いたあとに上からかぶせる): 外枠とフッター(イベント名・作成者・バージョン) ---
  if (!forExport) return; // 画面には外枠・フッターは出さない(フッターは画面下中央に固定表示)
  const frame = svgEl("g", { "pointer-events": "none" });
  frame.appendChild(svgEl("rect", { x: 8, y: 8, width: ART_W - 16, height: ART_H - 16, fill: "none", stroke: "#222", "stroke-width": 1.5 }));
  const total = project.cards.reduce((s, c) => s + (Number(c.equipment.power_w) || 0), 0);
  const fy = ART_H - FOOTER_H;
  const ty = fy + FOOTER_H / 2 + 6;
  if (forExport) frame.appendChild(svgEl("rect", { x: 8, y: fy, width: ART_W - 16, height: FOOTER_H - 8, fill: "#ffffff" })); // フッターの下地(切り抜きで隠した部分)
  frame.appendChild(svgEl("line", { x1: 8, y1: fy, x2: ART_W - 8, y2: fy, stroke: "#222", "stroke-width": 1.5 }));
  svgText(frame, "イベント名: " + clipText(project.eventName || "(未設定)", project.venue ? 20 : 42), 24, ty, { size: 18, weight: "bold" });
  if (project.venue) svgText(frame, "会場: " + clipText(project.venue, 14), 470, ty, { size: 16 });
  svgText(frame, "作成者: " + clipText(project.author || "(未設定)", 24), 700, ty, { size: 18 });
  svgText(frame, "Ver. " + (project.version || "—"), 1040, ty, { size: 18, weight: "bold" });
  svgText(frame, "合計消費電力: " + Math.round(total * 100) / 100 + " W", 1150, ty, { size: 14 });
  svgText(frame, new Date().toLocaleDateString("ja-JP"), ART_W - 24, ty, { size: 14, anchor: "end" });
  svg.appendChild(frame);
}
