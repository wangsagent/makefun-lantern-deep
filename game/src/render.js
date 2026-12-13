// render.js — all drawing for Lantern Deep: the stone maze under lantern
// light, fog of war, the explored minimap, HUD chips, and the title / pause /
// win panels. Pure canvas 2D, no images: every wall, flame and wraith is
// drawn from shapes, so the game ships as code alone.

import { cellAt, cellKey } from './maze.js';

export const PALETTE = {
  abyss: '#07131c',
  deep: '#0b2233',
  floorA: '#16344a',
  floorB: '#132e42',
  wall: '#2e5a74',
  wallTop: '#4a87a3',
  wallEdge: '#0a1c29',
  amber: '#ffb84d',
  flame: '#ffd98a',
  mint: '#5ff2c0',
  coral: '#ff7a6b',
  parchment: '#f4e8cf',
  muted: '#9fc3d4',
};

export function layoutFor(width, height) {
  const hudH = 62;
  const footH = 38;
  const mapW = width >= 980 ? 248 : 168;
  const play = { x: 0, y: hudH, w: width - mapW, h: height - hudH - footH };
  const map = { x: width - mapW + 14, y: hudH + 26, w: mapW - 28, h: Math.min(mapW - 28, height - hudH - footH - 140) };
  return {
    width, height, hudH, footH, play, map,
    startBtn: { x: 64, y: height - 168, w: 252, h: 56 },
    nextBtn: { x: width / 2 - 140, y: height / 2 + 136, w: 280, h: 56 },
    soundBtn: { x: width - 118, y: 13, w: 46, h: 36 },
    pauseBtn: { x: width - 62, y: 13, w: 46, h: 36 },
  };
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hash2(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// How brightly a cell is lit: full inside the lantern radius, a dim memory
// once explored, near-black before that. Title mode lifts the fog so the
// maze itself is the cover art.
function cellLight(state, x, y) {
  const dx = x + 0.5 - state.player.px;
  const dy = y + 0.5 - state.player.py;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const radius = state.mode === 'title' ? 7.5 : state.lanternRadius;
  if (dist <= radius) return 1 - 0.45 * Math.max(0, (dist - radius * 0.55) / (radius * 0.45));
  if (state.explored.has(cellKey(x, y))) return state.mode === 'title' ? 0.62 : 0.34;
  return state.mode === 'title' ? 0.30 : 0.055;
}

function drawFloorAndWalls(ctx, state, view) {
  const { maze } = state.data;
  const t = view.tile;
  const x0 = Math.max(0, Math.floor(view.camX - view.halfW / t) - 1);
  const x1 = Math.min(maze.cols - 1, Math.ceil(view.camX + view.halfW / t) + 1);
  const y0 = Math.max(0, Math.floor(view.camY - view.halfH / t) - 1);
  const y1 = Math.min(maze.rows - 1, Math.ceil(view.camY + view.halfH / t) + 1);
  const sx = (cx) => view.cx + (cx - view.camX) * t;
  const sy = (cy) => view.cy + (cy - view.camY) * t;

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const light = cellLight(state, x, y);
      ctx.globalAlpha = 1;
      ctx.fillStyle = (x + y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
      ctx.fillRect(sx(x), sy(y), t + 1, t + 1);
      // Deterministic stone speckle and the odd crack.
      const h = hash2(x, y);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(sx(x) + h * t * 0.7, sy(y) + hash2(y, x) * t * 0.7, 3, 3);
      if (h > 0.82) {
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx(x) + t * 0.2, sy(y) + t * 0.75);
        ctx.lineTo(sx(x) + t * 0.45, sy(y) + t * 0.5);
        ctx.lineTo(sx(x) + t * 0.7, sy(y) + t * 0.62);
        ctx.stroke();
      }
      if (light < 1) {
        ctx.fillStyle = 'rgba(2,8,14,' + (1 - light).toFixed(3) + ')';
        ctx.fillRect(sx(x), sy(y), t + 1, t + 1);
      }
    }
  }

  // Walls as chunky stone bars with a lit top edge.
  const thick = Math.max(7, t * 0.20);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cell = cellAt(maze, x, y);
      const light = cellLight(state, x, y);
      const px = sx(x);
      const py = sy(y);
      const bars = [];
      if (cell.walls.n) bars.push([px - thick / 2, py - thick / 2, t + thick, thick]);
      if (cell.walls.s) bars.push([px - thick / 2, py + t - thick / 2, t + thick, thick]);
      if (cell.walls.w) bars.push([px - thick / 2, py - thick / 2, thick, t + thick]);
      if (cell.walls.e) bars.push([px + t - thick / 2, py - thick / 2, thick, t + thick]);
      for (const [bx, by, bw, bh] of bars) {
        ctx.fillStyle = PALETTE.wallEdge;
        rounded(ctx, bx, by + 3, bw, bh, thick * 0.42);
        ctx.fill();
        ctx.fillStyle = PALETTE.wall;
        rounded(ctx, bx, by, bw, bh, thick * 0.42);
        ctx.fill();
        ctx.fillStyle = PALETTE.wallTop;
        if (bw > bh) rounded(ctx, bx + 2, by + 1.5, bw - 4, Math.max(2.5, bh * 0.30), 3);
        else rounded(ctx, bx + 1.5, by + 2, Math.max(2.5, bw * 0.30), bh - 4, 3);
        ctx.fill();
      }
      if (light < 1 && bars.length > 0) {
        ctx.fillStyle = 'rgba(2,8,14,' + ((1 - light) * 0.92).toFixed(3) + ')';
        for (const [bx, by, bw, bh] of bars) {
          rounded(ctx, bx, by, bw, bh + 3, thick * 0.42);
          ctx.fill();
        }
      }
    }
  }
  return { sx, sy };
}

function drawExit(ctx, state, sx, sy, t, now) {
  const { exit } = state.data;
  const cx = sx(exit.x) + t / 2;
  const cy = sy(exit.y) + t / 2;
  const light = cellLight(state, exit.x, exit.y);
  const pulse = 0.75 + 0.25 * Math.sin(now * 2.6);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, t * 1.15);
  glow.addColorStop(0, 'rgba(95,242,192,' + (0.50 * pulse * Math.max(light, 0.25)).toFixed(3) + ')');
  glow.addColorStop(1, 'rgba(95,242,192,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - t * 1.2, cy - t * 1.2, t * 2.4, t * 2.4);
  // Arched doorway.
  const w = t * 0.62;
  const h = t * 0.86;
  ctx.fillStyle = state.gateOpen ? '#d8fff0' : '#0e3a34';
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy - h * 0.08);
  ctx.arc(cx, cy - h * 0.08, w / 2, Math.PI, 0);
  ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.mint;
  ctx.lineWidth = 3;
  ctx.stroke();
  if (!state.gateOpen) {
    ctx.strokeStyle = 'rgba(244,232,207,0.85)';
    ctx.lineWidth = Math.max(2.5, t * 0.055);
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * w * 0.26, cy - h * 0.34);
      ctx.lineTo(cx + i * w * 0.26, cy + h / 2);
      ctx.stroke();
    }
    // Padlock.
    ctx.fillStyle = PALETTE.amber;
    rounded(ctx, cx - t * 0.11, cy + t * 0.02, t * 0.22, t * 0.19, 3);
    ctx.fill();
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy + t * 0.02, t * 0.085, Math.PI, 0);
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.mint;
  ctx.font = '700 ' + Math.max(11, t * 0.24) + 'px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT', cx, cy - h / 2 - 7);
}

function drawKeyAndEmbers(ctx, state, sx, sy, t, now) {
  if (!state.hasKey) {
    const k = state.data.keyCell;
    if (cellLight(state, k.x, k.y) > 0.2) {
      const cx = sx(k.x) + t / 2;
      const cy = sy(k.y) + t / 2 + Math.sin(now * 3) * 2.5;
      const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, t * 0.62);
      glow.addColorStop(0, 'rgba(255,184,77,0.55)');
      glow.addColorStop(1, 'rgba(255,184,77,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - t * 0.65, cy - t * 0.65, t * 1.3, t * 1.3);
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = Math.max(3, t * 0.075);
      ctx.beginPath();
      ctx.arc(cx - t * 0.13, cy - t * 0.10, t * 0.13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - t * 0.04, cy - t * 0.01);
      ctx.lineTo(cx + t * 0.24, cy + t * 0.24);
      ctx.moveTo(cx + t * 0.13, cy + t * 0.13);
      ctx.lineTo(cx + t * 0.24, cy + t * 0.07);
      ctx.moveTo(cx + t * 0.20, cy + t * 0.20);
      ctx.lineTo(cx + t * 0.31, cy + t * 0.14);
      ctx.stroke();
    }
  }
  for (const ember of state.data.embers) {
    if (ember.taken || cellLight(state, ember.x, ember.y) <= 0.2) continue;
    const cx = sx(ember.x) + t / 2;
    const cy = sy(ember.y) + t / 2;
    const flicker = 1 + 0.16 * Math.sin(now * 7 + ember.x * 3 + ember.y);
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, t * 0.55);
    glow.addColorStop(0, 'rgba(255,140,60,0.55)');
    glow.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - t * 0.6, cy - t * 0.6, t * 1.2, t * 1.2);
    ctx.fillStyle = '#ff8c3c';
    ctx.beginPath();
    ctx.moveTo(cx, cy - t * 0.24 * flicker);
    ctx.quadraticCurveTo(cx + t * 0.16, cy + t * 0.02, cx + t * 0.10, cy + t * 0.16);
    ctx.quadraticCurveTo(cx, cy + t * 0.24, cx - t * 0.10, cy + t * 0.16);
    ctx.quadraticCurveTo(cx - t * 0.16, cy + t * 0.02, cx, cy - t * 0.24 * flicker);
    ctx.fill();
    ctx.fillStyle = PALETTE.flame;
    ctx.beginPath();
    ctx.ellipse(cx, cy + t * 0.08, t * 0.055, t * 0.10 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWraith(ctx, wraith, sx, sy, t, now) {
  const cx = sx(wraith.px);
  const cy = sy(wraith.py);
  const bob = Math.sin(now * 3.2 + wraith.phase) * t * 0.045;
  const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, t * 0.7);
  glow.addColorStop(0, 'rgba(160,220,255,0.30)');
  glow.addColorStop(1, 'rgba(160,220,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - t * 0.75, cy - t * 0.75, t * 1.5, t * 1.5);
  ctx.fillStyle = 'rgba(205,238,255,0.88)';
  ctx.beginPath();
  ctx.arc(cx, cy - t * 0.08 + bob, t * 0.24, Math.PI, 0);
  ctx.lineTo(cx + t * 0.24, cy + t * 0.26 + bob);
  for (let i = 0; i < 4; i++) {
    const wx = cx + t * 0.24 - (i + 0.5) * t * 0.12;
    ctx.quadraticCurveTo(wx, cy + t * (i % 2 === 0 ? 0.14 : 0.32) + bob, wx - t * 0.06, cy + t * 0.26 + bob);
  }
  ctx.lineTo(cx - t * 0.24, cy - t * 0.08 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#12303f';
  ctx.beginPath();
  ctx.ellipse(cx - t * 0.09, cy - t * 0.10 + bob, t * 0.035, t * 0.06, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + t * 0.09, cy - t * 0.10 + bob, t * 0.035, t * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,48,63,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy + t * 0.06 + bob, t * 0.055, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
}

function drawKeeper(ctx, state, sx, sy, t, now) {
  const p = state.player;
  const cx = sx(p.px);
  const cy = sy(p.py);
  const blink = state.invulnUntil > now && Math.floor(now * 10) % 2 === 0;
  // Lantern light pool.
  const radius = t * state.lanternRadius * (state.mode === 'title' ? 1.5 : 1);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius);
  glow.addColorStop(0, 'rgba(255,190,90,0.34)');
  glow.addColorStop(0.55, 'rgba(255,160,60,0.13)');
  glow.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  if (blink) ctx.globalAlpha = 0.35;
  // Shadow, cloak, hood, face.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + t * 0.30, t * 0.24, t * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  const sway = p.moving ? Math.sin(now * 14) * t * 0.02 : 0;
  ctx.fillStyle = '#7a3b4f';
  ctx.beginPath();
  ctx.moveTo(cx, cy - t * 0.34);
  ctx.quadraticCurveTo(cx + t * 0.30, cy - t * 0.05, cx + t * 0.24 + sway, cy + t * 0.32);
  ctx.quadraticCurveTo(cx, cy + t * 0.22, cx - t * 0.24 + sway, cy + t * 0.32);
  ctx.quadraticCurveTo(cx - t * 0.30, cy - t * 0.05, cx, cy - t * 0.34);
  ctx.fill();
  ctx.fillStyle = '#93506a';
  ctx.beginPath();
  ctx.arc(cx, cy - t * 0.17, t * 0.185, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(cx + p.faceX * t * 0.045, cy - t * 0.15 + p.faceY * t * 0.03, t * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b1c22';
  ctx.beginPath();
  ctx.arc(cx + p.faceX * t * 0.10 - t * 0.045, cy - t * 0.17 + p.faceY * t * 0.05, t * 0.018, 0, Math.PI * 2);
  ctx.arc(cx + p.faceX * t * 0.10 + t * 0.045, cy - t * 0.17 + p.faceY * t * 0.05, t * 0.018, 0, Math.PI * 2);
  ctx.fill();
  // The lantern itself, held toward the facing direction.
  const lx = cx + (p.faceX === 0 ? 0.30 : p.faceX * 0.34) * t;
  const ly = cy + t * 0.05 + p.faceY * t * 0.16;
  ctx.strokeStyle = '#3a2a1c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx + t * 0.16, cy + t * 0.02);
  ctx.lineTo(lx, ly - t * 0.13);
  ctx.stroke();
  ctx.fillStyle = '#3a2a1c';
  rounded(ctx, lx - t * 0.085, ly - t * 0.13, t * 0.17, t * 0.26, 3);
  ctx.fill();
  ctx.fillStyle = PALETTE.flame;
  rounded(ctx, lx - t * 0.055, ly - t * 0.09, t * 0.11, t * 0.18, 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx, state, layout) {
  const { maze } = state.data;
  const panel = { x: layout.map.x - 8, y: layout.map.y - 8, w: layout.map.w + 16, h: layout.map.h + 92 };
  ctx.fillStyle = 'rgba(6,22,33,0.88)';
  rounded(ctx, panel.x, panel.y, panel.w, panel.h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,190,215,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('MAP', layout.map.x, layout.map.y + 4);
  const exploredShare = Math.round((state.explored.size / (maze.cols * maze.rows)) * 100);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(exploredShare + '% explored', layout.map.x + layout.map.w, layout.map.y + 4);
  ctx.textAlign = 'left';

  const scale = Math.min(layout.map.w / maze.cols, layout.map.h / maze.rows);
  const ox = layout.map.x + (layout.map.w - scale * maze.cols) / 2;
  const oy = layout.map.y + 14 + (layout.map.h - scale * maze.rows) / 2;
  ctx.fillStyle = '#04101a';
  ctx.fillRect(ox, oy, scale * maze.cols, scale * maze.rows);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored.has(cellKey(x, y))) continue;
      const cell = cellAt(maze, x, y);
      ctx.fillStyle = '#2b5a73';
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
      ctx.strokeStyle = '#bfe6f2';
      ctx.lineWidth = Math.max(1, scale * 0.16);
      ctx.beginPath();
      if (cell.walls.n) { ctx.moveTo(ox + x * scale, oy + y * scale); ctx.lineTo(ox + (x + 1) * scale, oy + y * scale); }
      if (cell.walls.s) { ctx.moveTo(ox + x * scale, oy + (y + 1) * scale); ctx.lineTo(ox + (x + 1) * scale, oy + (y + 1) * scale); }
      if (cell.walls.w) { ctx.moveTo(ox + x * scale, oy + y * scale); ctx.lineTo(ox + x * scale, oy + (y + 1) * scale); }
      if (cell.walls.e) { ctx.moveTo(ox + (x + 1) * scale, oy + y * scale); ctx.lineTo(ox + (x + 1) * scale, oy + (y + 1) * scale); }
      ctx.stroke();
    }
  }
  const dot = (cx, cy, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * scale, oy + (cy + 0.5) * scale, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const ember of state.data.embers) {
    if (!ember.taken && state.explored.has(cellKey(ember.x, ember.y))) dot(ember.x, ember.y, '#ff8c3c', Math.max(2, scale * 0.22));
  }
  if (!state.hasKey && state.explored.has(cellKey(state.data.keyCell.x, state.data.keyCell.y))) {
    dot(state.data.keyCell.x, state.data.keyCell.y, PALETTE.amber, Math.max(2.5, scale * 0.28));
  }
  if (state.explored.has(cellKey(state.data.exit.x, state.data.exit.y))) {
    dot(state.data.exit.x, state.data.exit.y, PALETTE.mint, Math.max(3, scale * 0.34));
  }
  dot(state.player.x, state.player.y, '#ffffff', Math.max(3, scale * 0.36));
  dot(state.player.x, state.player.y, PALETTE.amber, Math.max(2, scale * 0.24));

  const legendY = layout.map.y + layout.map.h + 34;
  ctx.font = '600 12.5px system-ui, sans-serif';
  const legend = [
    [PALETTE.amber, state.hasKey ? 'key carried' : 'brass key'],
    [PALETTE.mint, state.gateOpen ? 'exit open' : 'locked exit'],
    ['#ff8c3c', 'ember = fuel'],
  ];
  legend.forEach(([color, label], i) => {
    const ly = legendY + i * 19;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(layout.map.x + 6, ly - 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(label, layout.map.x + 18, ly);
  });
}

function chip(ctx, x, y, label, value, accent) {
  ctx.font = '700 10.5px system-ui, sans-serif';
  const labelW = ctx.measureText(label).width;
  ctx.font = '800 17px system-ui, sans-serif';
  const valueW = ctx.measureText(value).width;
  const w = Math.max(labelW, valueW) + 22;
  ctx.fillStyle = 'rgba(10,32,47,0.92)';
  rounded(ctx, x, y, w, 40, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,190,215,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 11, y + 15);
  ctx.fillStyle = accent || PALETTE.parchment;
  ctx.font = '800 17px system-ui, sans-serif';
  ctx.fillText(value, x + 11, y + 34);
  return w;
}

function drawHud(ctx, state, layout) {
  ctx.fillStyle = 'rgba(5,18,27,0.96)';
  ctx.fillRect(0, 0, layout.width, layout.hudH);
  ctx.fillStyle = 'rgba(255,184,77,0.55)';
  ctx.fillRect(0, layout.hudH - 2, layout.width, 2);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 21px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Lantern Deep', 18, 39);
  let x = 178;
  x += chip(ctx, x, 11, 'LEVEL', String(state.data.level)) + 9;
  x += chip(ctx, x, 11, 'TIME', formatTime(state.elapsed), PALETTE.flame) + 9;
  x += chip(ctx, x, 11, 'STEPS', String(state.steps)) + 9;
  x += chip(ctx, x, 11, 'EMBERS', state.embersTaken + ' / 3', '#ffab63') + 9;
  x += chip(ctx, x, 11, 'KEY', state.hasKey ? 'carried' : 'missing', state.hasKey ? PALETTE.amber : PALETTE.coral) + 9;
  // Lantern fuel bar.
  const fuelW = 128;
  ctx.fillStyle = 'rgba(10,32,47,0.92)';
  rounded(ctx, x, 11, fuelW, 40, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,190,215,0.28)';
  ctx.stroke();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillText('LANTERN FUEL', x + 11, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  rounded(ctx, x + 11, 33, fuelW - 22, 9, 4);
  ctx.fill();
  const fuelShare = Math.max(0, Math.min(1, state.fuel / 100));
  ctx.fillStyle = fuelShare < 0.25 ? PALETTE.coral : PALETTE.amber;
  if (fuelShare > 0.02) {
    rounded(ctx, x + 11, 33, (fuelW - 22) * fuelShare, 9, 4);
    ctx.fill();
  }
  x += fuelW + 9;
  chip(ctx, x, 11, 'SCORE', String(state.score + state.totalScore), PALETTE.mint);

  for (const [btn, glyph] of [[layout.soundBtn, state.muted ? 'MUTE' : 'SOUND'], [layout.pauseBtn, 'II']]) {
    ctx.fillStyle = 'rgba(10,32,47,0.92)';
    rounded(ctx, btn.x, btn.y, btn.w, btn.h, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,190,215,0.35)';
    ctx.stroke();
    ctx.fillStyle = PALETTE.parchment;
    ctx.font = '800 ' + (glyph.length > 2 ? 10 : 14) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(glyph, btn.x + btn.w / 2, btn.y + btn.h / 2 + 5);
  }
  ctx.textAlign = 'left';

  ctx.fillStyle = 'rgba(5,18,27,0.96)';
  ctx.fillRect(0, layout.height - layout.footH, layout.width, layout.footH);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 13.5px system-ui, sans-serif';
  ctx.fillText('WASD / arrows move   ·   click a corridor to walk there   ·   H hint (+5s)   ·   R restart   ·   P pause   ·   M mute', 18, layout.height - 14);
}

function drawButton(ctx, btn, label, now) {
  const pulse = 0.5 + 0.5 * Math.sin(now * 3);
  ctx.fillStyle = 'rgba(255,150,50,' + (0.16 + pulse * 0.10).toFixed(3) + ')';
  rounded(ctx, btn.x - 5, btn.y - 5, btn.w + 10, btn.h + 10, 16);
  ctx.fill();
  const grad = ctx.createLinearGradient(btn.x, btn.y, btn.x, btn.y + btn.h);
  grad.addColorStop(0, '#ffc15e');
  grad.addColorStop(1, '#f08c2e');
  ctx.fillStyle = grad;
  rounded(ctx, btn.x, btn.y, btn.w, btn.h, 13);
  ctx.fill();
  ctx.fillStyle = '#3a2005';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 7);
  ctx.textAlign = 'left';
}

function drawTitle(ctx, state, layout, now) {
  const shade = ctx.createLinearGradient(0, 0, layout.width * 0.62, 0);
  shade.addColorStop(0, 'rgba(4,14,22,0.90)');
  shade.addColorStop(1, 'rgba(4,14,22,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, layout.hudH, layout.width * 0.66, layout.height - layout.hudH - layout.footH);
  ctx.fillStyle = PALETTE.amber;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('A  M A Z E  O F  L I G H T  A N D  F O G', 64, 148);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 76px Georgia, serif';
  ctx.fillText('Lantern', 60, 222);
  ctx.fillText('Deep', 60, 296);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '500 18.5px system-ui, sans-serif';
  const lines = [
    'Carry your lantern through a maze that only',
    'exists where its light has been. Find the brass',
    'key, gather embers to keep the flame alive,',
    'dodge the wraiths — and reach the mint gate',
    'before your fuel, and your nerve, run out.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 64, 340 + i * 27));
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.flame;
  ctx.fillText('Every level: bigger maze · more wraiths · thinner light', 64, 340 + lines.length * 27 + 16);
  drawButton(ctx, layout.startBtn, '▶  ENTER THE MAZE', now);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 13.5px system-ui, sans-serif';
  ctx.fillText('or press Enter', layout.startBtn.x + layout.startBtn.w + 16, layout.startBtn.y + 34);
}

function drawWin(ctx, state, layout, now) {
  ctx.fillStyle = 'rgba(3,12,19,0.62)';
  ctx.fillRect(0, layout.hudH, layout.width, layout.height - layout.hudH - layout.footH);
  const w = 560;
  const h = 408;
  const x = layout.width / 2 - w / 2;
  const y = layout.height / 2 - h / 2 - 10;
  ctx.fillStyle = 'rgba(8,28,42,0.97)';
  rounded(ctx, x, y, w, h, 20);
  ctx.fill();
  ctx.strokeStyle = PALETTE.mint;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.mint;
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('T H E   G A T E   O P E N S', layout.width / 2, y + 48);
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 46px Georgia, serif';
  ctx.fillText('Level ' + state.data.level + ' escaped!', layout.width / 2, y + 102);
  const stars = state.lastStars || 1;
  ctx.font = '40px system-ui, sans-serif';
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < stars ? PALETTE.amber : 'rgba(255,255,255,0.18)';
    ctx.fillText('★', layout.width / 2 + (i - 1) * 58, y + 152);
  }
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.muted;
  const rows = [
    ['Time', formatTime(state.elapsed)],
    ['Steps', String(state.steps) + '  (shortest route ' + state.data.solutionLength + ')'],
    ['Embers gathered', state.embersTaken + ' / 3'],
    ['Wraith touches', String(state.touches)],
    ['Level score', String(state.score)],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 192 + i * 27;
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 90, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText(value, x + w - 90, ry);
    ctx.fillStyle = PALETTE.muted;
  });
  ctx.textAlign = 'left';
  drawButton(ctx, layout.nextBtn, 'NEXT LEVEL  →', now);
}

function drawPause(ctx, layout) {
  ctx.fillStyle = 'rgba(3,12,19,0.66)';
  ctx.fillRect(0, layout.hudH, layout.width, layout.height - layout.hudH - layout.footH);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.parchment;
  ctx.font = '700 52px Georgia, serif';
  ctx.fillText('Paused', layout.width / 2, layout.height / 2 - 6);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText('Press P or click II to keep walking', layout.width / 2, layout.height / 2 + 34);
  ctx.textAlign = 'left';
}

export function drawGame(ctx, state, layout, now) {
  const bg = ctx.createLinearGradient(0, 0, 0, layout.height);
  bg.addColorStop(0, PALETTE.deep);
  bg.addColorStop(1, PALETTE.abyss);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, layout.width, layout.height);

  const tile = Math.max(34, Math.min(62, Math.min(layout.play.w, layout.play.h) / 10.5));
  // Clamp the camera so the maze fills the play area instead of sliding
  // into empty dark at the edges; a maze smaller than the view centres.
  const halfCellsX = layout.play.w / 2 / tile;
  const halfCellsY = layout.play.h / 2 / tile;
  const clampCam = (value, cells, half) => (cells <= half * 2
    ? cells / 2
    : Math.max(half, Math.min(cells - half, value)));
  const view = {
    tile,
    cx: layout.play.x + layout.play.w / 2,
    cy: layout.play.y + layout.play.h / 2,
    camX: clampCam(state.camera.x, state.data.maze.cols, halfCellsX),
    camY: clampCam(state.camera.y, state.data.maze.rows, halfCellsY),
    halfW: layout.play.w / 2,
    halfH: layout.play.h / 2,
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(layout.play.x, layout.play.y, layout.play.w, layout.play.h);
  ctx.clip();
  const { sx, sy } = drawFloorAndWalls(ctx, state, view);

  // Fading footprints: the trail of where you have already been.
  for (const print of state.trail) {
    ctx.fillStyle = 'rgba(255,217,138,' + (print.a * 0.35).toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(sx(print.x), sy(print.y), tile * 0.07, tile * 0.045, print.angle, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hint breadcrumbs.
  if (state.hintPath && now < state.hintUntil) {
    state.hintPath.forEach((cell, i) => {
      const a = 0.35 + 0.45 * Math.abs(Math.sin(now * 4 - i * 0.55));
      ctx.fillStyle = 'rgba(95,242,192,' + a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(sx(cell.x) + tile / 2, sy(cell.y) + tile / 2, tile * 0.11, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  drawExit(ctx, state, sx, sy, tile, now);
  drawKeyAndEmbers(ctx, state, sx, sy, tile, now);
  for (const wraith of state.wraiths) {
    if (cellLight(state, Math.round(wraith.px - 0.5), Math.round(wraith.py - 0.5)) > 0.16) {
      drawWraith(ctx, wraith, sx, sy, tile, now);
    }
  }
  drawKeeper(ctx, state, sx, sy, tile, now);
  for (const p of state.particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath();
    ctx.arc(sx(p.x), sy(p.y), p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Vignette to deepen the fog at the edges.
  const vig = ctx.createRadialGradient(view.cx, view.cy, Math.min(layout.play.w, layout.play.h) * 0.34,
    view.cx, view.cy, Math.max(layout.play.w, layout.play.h) * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(1,6,11,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(layout.play.x, layout.play.y, layout.play.w, layout.play.h);
  ctx.restore();

  drawMinimap(ctx, state, layout);
  drawHud(ctx, state, layout);

  if (state.message && now < state.messageUntil) {
    ctx.font = '700 19px system-ui, sans-serif';
    const w = ctx.measureText(state.message).width + 44;
    const x = layout.play.w / 2 - w / 2;
    ctx.fillStyle = 'rgba(6,24,36,0.94)';
    rounded(ctx, x, layout.hudH + 16, w, 42, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,184,77,0.6)';
    ctx.stroke();
    ctx.fillStyle = PALETTE.flame;
    ctx.textAlign = 'center';
    ctx.fillText(state.message, layout.play.w / 2, layout.hudH + 44);
    ctx.textAlign = 'left';
  }
  if (state.mode === 'title') drawTitle(ctx, state, layout, now);
  if (state.mode === 'win') drawWin(ctx, state, layout, now);
  if (state.mode === 'pause') drawPause(ctx, layout);
  state.view = view; // click-to-move converts pixels back through this
}
