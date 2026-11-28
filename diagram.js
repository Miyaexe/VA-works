// A3 アートボード(SVG)への配線図の描画

const ART_W = 1587; // A3横 420mm を 96dpi で換算
const ART_H = 1122; // A3横 297mm
const FOOTER_H = 56;
const CARD_W = 240;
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
  if (card.resolution) lines.push("解像度: " + card.resolution + (card.fps ? "@" + card.fps : ""));
  if (card.equipment.power_w) lines.push("消費電力: " + card.equipment.power_w + " W");
  (card.accessories || []).forEach((a) => lines.push("＋ " + a));
  return lines;
}

// カードの大きさとポート位置(カード左上からの相対座標)
function layoutCard(card) {
  const ports = expandPorts(card.equipment.ports);
  const leftPorts = ports.filter((p) => p.io === "INPUT");
  const rightPorts = ports.filter((p) => p.io !== "INPUT");
  const rows = Math.max(leftPorts.length, rightPorts.length);
  const portsH = rows ? rows * PORT_ROW + 10 : 0;
  const info = cardInfoLines(card);
  const infoH = info.length ? info.length * INFO_LINE + 12 : 0;
  const h = HEADER_H + portsH + infoH + 6;
  const pos = {};
  leftPorts.forEach((p, i) => {
    pos[p.id] = { x: 0, y: HEADER_H + 5 + i * PORT_ROW + PORT_ROW / 2, side: "L", port: p };
  });
  rightPorts.forEach((p, i) => {
    pos[p.id] = { x: CARD_W, y: HEADER_H + 5 + i * PORT_ROW + PORT_ROW / 2, side: "R", port: p };
  });
  return { w: CARD_W, h: h, pos: pos, info: info, portsH: portsH };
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

function renderDiagram(svg, project, opts) {
  const selectedId = (opts && opts.selectedId) || null;
  const zoom = (opts && opts.zoom) || 1;

  while (svg.firstChild) svg.removeChild(svg.firstChild);
  svg.setAttribute("viewBox", "0 0 " + ART_W + " " + ART_H);
  svg.setAttribute("width", ART_W * zoom);
  svg.setAttribute("height", ART_H * zoom);

  svg.appendChild(svgEl("rect", { x: 0, y: 0, width: ART_W, height: ART_H, fill: "#ffffff" }));
  svg.appendChild(
    svgEl("rect", { x: 8, y: 8, width: ART_W - 16, height: ART_H - 16, fill: "none", stroke: "#222", "stroke-width": 1.5 })
  );

  const layouts = {};
  const cardMap = {};
  project.cards.forEach((c) => {
    layouts[c.id] = layoutCard(c);
    cardMap[c.id] = c;
  });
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
  const labels = [];
  project.connections.forEach((cn) => {
    const a = pointOf(cn.from.card, cn.from.port);
    const b = pointOf(cn.to.card, cn.to.port);
    if (!a || !b) return;
    const color = CONNECTOR_COLORS[a.port.type] || "#555";
    const mismatch = a.port.variant && b.port.variant && a.port.variant !== b.port.variant;
    const g = connGeom(a, b);
    gConn.appendChild(
      svgEl("path", {
        d: g.d,
        fill: "none",
        stroke: color,
        "stroke-width": 2.5,
        "stroke-dasharray": mismatch ? "7 4" : "none",
      })
    );
    gConn.appendChild(
      svgEl("path", { d: g.d, fill: "none", stroke: "transparent", "stroke-width": 14, "data-conn": cn.id, style: "cursor:pointer" })
    );
    let label = a.port.type + (a.port.variant ? " " + a.port.variant : "");
    if (mismatch) label += " → " + b.port.variant + " ⚠";
    const fromCard = cardMap[cn.from.card];
    if (fromCard && fromCard.resolution) label += " | " + fromCard.resolution + (fromCard.fps ? "@" + fromCard.fps : "");
    labels.push({ x: g.mx, y: g.my, text: label, color: color });
  });
  labels.forEach((l) => {
    const w = textUnits(l.text) * 5.4 + 10;
    gConn.appendChild(
      svgEl("rect", { x: l.x - w / 2, y: l.y - 8, width: w, height: 15, rx: 3, fill: "#ffffff", stroke: l.color, "stroke-width": 0.8, "pointer-events": "none" })
    );
    svgText(gConn, l.text, l.x, l.y + 3.5, { size: 10, anchor: "middle", fill: "#222" });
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
    const headFill = isAudioCategory(c.equipment.category) ? "#e3f6e8" : "#e4edff";
    g.appendChild(svgEl("rect", { x: 1, y: 1, width: L.w - 2, height: HEADER_H - 2, rx: 5, fill: headFill }));
    g.appendChild(svgEl("rect", { x: 1, y: HEADER_H - 8, width: L.w - 2, height: 7, fill: headFill }));
    g.appendChild(svgEl("line", { x1: 0, y1: HEADER_H, x2: L.w, y2: HEADER_H, stroke: "#868e96", "stroke-width": 0.8 }));
    svgText(g, c.equipment.category, 10, 15, { size: 9, fill: "#555" });
    svgText(g, clipText(c.equipment.name, 32), 10, 33, { size: 13, weight: "bold" });
    svgText(g, clipText(c.equipment.maker || "", 44), 10, 48, { size: 10, fill: "#444" });

    Object.keys(L.pos).forEach((pid) => {
      const p = L.pos[pid];
      const color = CONNECTOR_COLORS[p.port.type] || "#555";
      const isUsed = used.has(c.id + ":" + pid);
      g.appendChild(svgEl("circle", { cx: p.x, cy: p.y, r: 5, fill: isUsed ? color : "#ffffff", stroke: color, "stroke-width": 2 }));
      svgText(g, clipText(portText(p.port), 21), p.side === "L" ? 11 : L.w - 11, p.y + 3.5, {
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
      L.info.forEach((s, i) => svgText(g, clipText(s, 40), 10, y0 + 16 + i * INFO_LINE, { size: 10, fill: "#333" }));
    }
    gCards.appendChild(g);
  });

  // --- フッター(イベント名・作成者・バージョン) ---
  const total = project.cards.reduce((s, c) => s + (Number(c.equipment.power_w) || 0), 0);
  const fy = ART_H - FOOTER_H;
  const ty = fy + FOOTER_H / 2 + 6;
  svg.appendChild(svgEl("line", { x1: 8, y1: fy, x2: ART_W - 8, y2: fy, stroke: "#222", "stroke-width": 1.5 }));
  svgText(svg, "イベント名: " + clipText(project.eventName || "(未設定)", 42), 24, ty, { size: 18, weight: "bold" });
  svgText(svg, "作成者: " + clipText(project.author || "(未設定)", 24), 700, ty, { size: 18 });
  svgText(svg, "Ver. " + (project.version || "—"), 1040, ty, { size: 18, weight: "bold" });
  svgText(svg, "合計消費電力: " + Math.round(total * 100) / 100 + " W", 1150, ty, { size: 14 });
  svgText(svg, new Date().toLocaleDateString("ja-JP"), ART_W - 24, ty, { size: 14, anchor: "end" });
}
