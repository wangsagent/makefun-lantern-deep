// main.js — Lantern Deep game state, input and the frame loop.
// You are the keeper: carry a lantern through a seeded maze that only exists
// where its light has been. Find the brass key (the mint gate stays locked
// without it), gather embers to feed the flame, dodge wraiths that hunt by
// your light, and escape. Every run is timed and step-counted; the map on
// the right fills in as you explore. Levels grow: bigger mazes, more
// wraiths, thinner light.

import { buildLevel, cellAt, cellKey, dirByName, findPath, openNeighbours } from './maze.js';
import { drawGame, layoutFor } from './render.js';
import { LanternAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new LanternAudio();
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261212;
const shot = params.get('shot');
const startLevel = Math.max(1, Number(params.get('level')) || 1);

const KEY_DIRS = {
  ArrowUp: 'north', KeyW: 'north',
  ArrowRight: 'east', KeyD: 'east',
  ArrowDown: 'south', KeyS: 'south',
  ArrowLeft: 'west', KeyA: 'west',
};

let state = null;
const held = new Set();
let bumpSoundAt = 0;

function freshState(level) {
  const data = buildLevel(level, seed);
  return {
    mode: 'title',
    data,
    player: {
      x: data.start.x, y: data.start.y,
      px: data.start.x + 0.5, py: data.start.y + 0.5,
      fromX: data.start.x, fromY: data.start.y,
      toX: data.start.x, toY: data.start.y,
      moveT: 1, moving: false, faceX: 1, faceY: 0,
    },
    camera: { x: data.start.x + 0.5, y: data.start.y + 0.5 },
    explored: new Set(),
    wraiths: data.spawns.map((s, i) => ({
      x: s.x, y: s.y, px: s.x + 0.5, py: s.y + 0.5,
      fromX: s.x, fromY: s.y, toX: s.x, toY: s.y,
      moveT: 1, wait: 0.6 + i * 0.5, phase: i * 1.7, lastX: s.x, lastY: s.y,
    })),
    elapsed: 0,
    steps: 0,
    touches: 0,
    embersTaken: 0,
    hasKey: false,
    gateOpen: false,
    fuel: 100,
    lanternRadius: 4.6,
    score: 0,
    totalScore: state ? state.totalScore : 0,
    lastStars: 0,
    hintPath: null,
    hintUntil: 0,
    hintReadyAt: 0,
    invulnUntil: 0,
    message: '',
    messageUntil: 0,
    particles: [],
    trail: [],
    pathQueue: [],
    view: null,
    muted: audio.muted,
  };
}

function say(text, seconds, now) {
  state.message = text;
  state.messageUntil = now + (seconds || 2.6);
}

function revealAround(cx, cy, radius) {
  const { maze } = state.data;
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!cellAt(maze, x, y)) continue;
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= radius * radius) state.explored.add(cellKey(x, y));
    }
  }
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 1.6;
    state.particles.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.5,
      life: 0.7 + Math.random() * 0.5, size: 2 + Math.random() * 3, color,
    });
  }
}

function updateScore() {
  const par = state.data.solutionLength * 2.2;
  const timeBonus = Math.max(0, Math.round((par - state.elapsed) * 4));
  state.score = Math.max(0,
    state.embersTaken * 150 + state.explored.size * 2 + timeBonus
    - state.steps - state.touches * 120);
}

function startRun(level, now) {
  const keepTotal = state ? state.totalScore : 0;
  state = freshState(level);
  state.totalScore = keepTotal;
  state.mode = 'play';
  revealAround(state.player.x, state.player.y, 3.4);
  say('Find the brass key — the mint gate is locked.', 3.4, now);
  statusEl.textContent = 'Level ' + level + '. Find the brass key, then reach the exit.';
}

function enterCell(x, y, now) {
  const p = state.player;
  p.x = x;
  p.y = y;
  state.steps += 1;
  state.trail.push({ x: x + 0.5, y: y + 0.5, a: 1, angle: Math.atan2(p.faceY, p.faceX) });
  if (state.trail.length > 90) state.trail.shift();
  revealAround(x, y, 3.4);

  const data = state.data;
  if (!state.hasKey && x === data.keyCell.x && y === data.keyCell.y) {
    state.hasKey = true;
    audio.key();
    burst(x + 0.5, y + 0.5, '#ffb84d', 22);
    say('Brass key found! The mint gate will open now.', 3.2, now);
  }
  for (const ember of data.embers) {
    if (!ember.taken && ember.x === x && ember.y === y) {
      ember.taken = true;
      state.embersTaken += 1;
      state.fuel = Math.min(100, state.fuel + 38);
      audio.ember();
      burst(x + 0.5, y + 0.5, '#ff8c3c', 18);
      say('Ember gathered — lantern fuel restored.', 2.4, now);
    }
  }
  if (state.hasKey && Math.abs(x - data.exit.x) + Math.abs(y - data.exit.y) <= 2 && !state.gateOpen) {
    state.gateOpen = true;
    audio.gateOpen();
    say('The gate grinds open…', 2.6, now);
  }
  if (x === data.exit.x && y === data.exit.y && state.hasKey) {
    state.gateOpen = true;
    state.mode = 'win';
    updateScore();
    const par = data.solutionLength * 2.2;
    state.lastStars = state.elapsed <= par && state.touches === 0 ? 3
      : state.elapsed <= par * 1.7 ? 2 : 1;
    state.totalScore += state.score;
    audio.win();
    burst(x + 0.5, y + 0.5, '#5ff2c0', 46);
    burst(x + 0.5, y + 0.5, '#ffd98a', 30);
    statusEl.textContent = 'Escaped level ' + data.level + ' in ' + state.elapsed.toFixed(1) + ' seconds.';
  }
  updateScore();
}

function tryMove(dirName, now) {
  const p = state.player;
  const dir = dirByName(dirName);
  if (!dir || p.moving || state.mode !== 'play') return false;
  p.faceX = dir.dx;
  p.faceY = dir.dy;
  const cell = cellAt(state.data.maze, p.x, p.y);
  const nx = p.x + dir.dx;
  const ny = p.y + dir.dy;
  if (cell.walls[dir.wall] || !cellAt(state.data.maze, nx, ny)) {
    if (now - bumpSoundAt > 0.22) {
      audio.bump();
      bumpSoundAt = now;
    }
    return false;
  }
  if (nx === state.data.exit.x && ny === state.data.exit.y && !state.hasKey) {
    audio.gateLocked();
    say('Locked. The brass key is somewhere in the dark.', 2.8, now);
    return false;
  }
  p.fromX = p.x;
  p.fromY = p.y;
  p.toX = nx;
  p.toY = ny;
  p.moveT = 0;
  p.moving = true;
  return true;
}

function updatePlayer(dt, now) {
  const p = state.player;
  if (p.moving) {
    p.moveT += dt * 5.4; // cells per second: brisk, answers at once
    const t = Math.min(1, p.moveT);
    const ease = t * t * (3 - 2 * t);
    p.px = p.fromX + 0.5 + (p.toX - p.fromX) * ease;
    p.py = p.fromY + 0.5 + (p.toY - p.fromY) * ease;
    if (t >= 1) {
      p.moving = false;
      p.px = p.toX + 0.5;
      p.py = p.toY + 0.5;
      audio.step();
      enterCell(p.toX, p.toY, now);
    }
    return;
  }
  if (state.pathQueue.length > 0) {
    const next = state.pathQueue[0];
    const dx = next.x - p.x;
    const dy = next.y - p.y;
    const dirName = dx === 1 ? 'east' : dx === -1 ? 'west' : dy === 1 ? 'south' : 'north';
    if (tryMove(dirName, now)) state.pathQueue.shift();
    else state.pathQueue = [];
    return;
  }
  for (const dirName of held) {
    if (tryMove(dirName, now)) break;
  }
}

function updateWraiths(dt, now) {
  const speed = 1.55 + state.data.level * 0.16; // cells per second, slower than you
  for (const w of state.wraiths) {
    if (w.moveT < 1) {
      w.moveT = Math.min(1, w.moveT + dt * speed);
      const t = w.moveT;
      w.px = w.fromX + 0.5 + (w.toX - w.fromX) * t;
      w.py = w.fromY + 0.5 + (w.toY - w.fromY) * t;
      if (t >= 1) { w.x = w.toX; w.y = w.toY; }
      continue;
    }
    w.wait -= dt;
    if (w.wait > 0) continue;
    w.wait = 0.12;
    const cell = cellAt(state.data.maze, w.x, w.y);
    const playerCell = cellAt(state.data.maze, state.player.x, state.player.y);
    const dist = Math.abs(w.x - state.player.x) + Math.abs(w.y - state.player.y);
    let next = null;
    if (dist <= 7) {
      const path = findPath(state.data.maze, cell, playerCell, null);
      if (path && path.length > 0) next = path[0];
    }
    if (!next) {
      const options = openNeighbours(state.data.maze, cell)
        .map((o) => o.cell)
        .filter((c) => !(c.x === w.lastX && c.y === w.lastY));
      const pool = options.length > 0 ? options : openNeighbours(state.data.maze, cell).map((o) => o.cell);
      next = pool[Math.floor(Math.random() * pool.length)];
    }
    if (!next) continue;
    w.lastX = w.x;
    w.lastY = w.y;
    w.fromX = w.x;
    w.fromY = w.y;
    w.toX = next.x;
    w.toY = next.y;
    w.moveT = 0;
  }
  // A touch costs time and fuel and sends you back to the entrance:
  // a wrong turn near a wraith is expensive, never instantly fatal.
  const p = state.player;
  if (now > state.invulnUntil && state.mode === 'play') {
    for (const w of state.wraiths) {
      const dx = w.px - p.px;
      const dy = w.py - p.py;
      if (dx * dx + dy * dy < 0.20) {
        state.touches += 1;
        state.elapsed += 8;
        state.fuel = Math.max(4, state.fuel - 16);
        state.invulnUntil = now + 2.5;
        state.pathQueue = [];
        audio.wraith();
        burst(p.px, p.py, '#bfe6f2', 26);
        p.x = state.data.start.x;
        p.y = state.data.start.y;
        p.px = p.x + 0.5;
        p.py = p.y + 0.5;
        p.moving = false;
        state.camera.x = p.px;
        state.camera.y = p.py;
        say('A wraith brushes you! +8s, back to the entrance.', 3.2, now);
        updateScore();
        break;
      }
    }
  }
}

function useHint(now) {
  if (state.mode !== 'play' || now < state.hintReadyAt) return;
  const from = cellAt(state.data.maze, state.player.x, state.player.y);
  const goal = state.hasKey ? state.data.exit : state.data.keyCell;
  const to = cellAt(state.data.maze, goal.x, goal.y);
  const path = findPath(state.data.maze, from, to, null);
  if (!path || path.length === 0) return;
  state.hintPath = path.slice(0, 14);
  state.hintUntil = now + 4;
  state.hintReadyAt = now + 6;
  state.elapsed += 5;
  audio.hint();
  say(state.hasKey ? 'Hint: follow the mint breadcrumbs (+5s).' : 'Hint: breadcrumbs lead to the key (+5s).', 2.6, now);
}

function update(dt, now) {
  if (shot) return; // screenshot states stay exactly as posed
  audio.updateMusic(dt, state.mode === 'play');
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 1.4 * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const print of state.trail) print.a = Math.max(0.12, print.a - dt * 0.05);
  if (state.mode !== 'play') return;
  state.elapsed += dt;
  state.fuel = Math.max(0, state.fuel - dt * 0.52);
  state.lanternRadius = 2.15 + 2.45 * (state.fuel / 100) + state.embersTaken * 0.14;
  updatePlayer(dt, now);
  updateWraiths(dt, now);
  const camEase = Math.min(1, dt * 7);
  state.camera.x += (state.player.px - state.camera.x) * camEase;
  state.camera.y += (state.player.py - state.camera.y) * camEase;
  if (Math.floor(state.elapsed * 2) !== Math.floor((state.elapsed - dt) * 2)) updateScore();
}

// ---- posed states for screenshots (?shot=start|play|end&seed=N) ----
// Real game states, reached by walking the solution route in code: the same
// explored map, key, embers and wraith a player would have at that moment.
function poseShot(kind, now) {
  state = freshState(startLevel);
  const data = state.data;
  const route = findPath(data.maze, cellAt(data.maze, data.start.x, data.start.y),
    cellAt(data.maze, data.keyCell.x, data.keyCell.y), null) || [];
  const walk = (cells) => {
    for (const cell of cells) {
      revealAround(cell.x, cell.y, 3.4);
      state.trail.push({ x: cell.x + 0.5, y: cell.y + 0.5, a: 0.8, angle: 0 });
    }
    const last = cells[cells.length - 1];
    if (last) {
      state.player.x = last.x;
      state.player.y = last.y;
      state.player.px = last.x + 0.5;
      state.player.py = last.y + 0.5;
      state.camera.x = last.x + 0.5;
      state.camera.y = last.y + 0.5;
    }
  };
  if (kind === 'start') {
    state.mode = 'title';
    walk(route.slice(0, Math.max(6, Math.floor(route.length * 0.55))));
    state.elapsed = 0;
    state.steps = 0;
    state.score = 0;
  } else if (kind === 'play') {
    state.mode = 'play';
    walk(route);
    state.hasKey = true;
    state.gateOpen = true;
    data.embers[0].taken = true;
    data.embers[1].taken = true;
    state.embersTaken = 2;
    state.elapsed = 47.3;
    state.steps = route.length + 17;
    state.fuel = 66;
    state.lanternRadius = 2.15 + 2.45 * 0.66 + 0.28;
    const toExit = findPath(data.maze, cellAt(data.maze, state.player.x, state.player.y),
      cellAt(data.maze, data.exit.x, data.exit.y), null) || [];
    state.hintPath = toExit.slice(0, 14);
    state.hintUntil = now + 9999;
    // Bring one wraith into the light so the danger reads in the shot.
    if (state.wraiths.length > 0 && toExit.length > 4) {
      const spot = toExit[4];
      const w = state.wraiths[0];
      w.x = spot.x; w.y = spot.y; w.px = spot.x + 0.5; w.py = spot.y + 0.5;
      w.fromX = spot.x; w.fromY = spot.y; w.toX = spot.x; w.toY = spot.y;
    }
    say('Key carried — follow the breadcrumbs to the mint gate!', 9999, now);
  } else if (kind === 'end') {
    state.mode = 'win';
    const full = findPath(data.maze, cellAt(data.maze, data.start.x, data.start.y),
      cellAt(data.maze, data.exit.x, data.exit.y), null) || [];
    walk(full);
    state.hasKey = true;
    state.gateOpen = true;
    data.embers.forEach((e) => { e.taken = true; });
    state.embersTaken = 3;
    state.elapsed = 83.6;
    state.steps = data.solutionLength + 21;
    state.fuel = 41;
    state.lanternRadius = 3.5;
    state.lastStars = 3;
  }
  if (state.mode !== 'title') updateScore();
}

// ---- input ----
function inside(btn, x, y) {
  return x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
}

canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  const now = performance.now() / 1000;
  const layout = layoutFor(canvas.clientWidth, canvas.clientHeight);
  const x = event.clientX;
  const y = event.clientY;
  if (inside(layout.soundBtn, x, y)) {
    state.muted = audio.toggleMute();
    return;
  }
  if (inside(layout.pauseBtn, x, y)) {
    if (state.mode === 'play') state.mode = 'pause';
    else if (state.mode === 'pause') state.mode = 'play';
    return;
  }
  if (state.mode === 'title' && inside(layout.startBtn, x, y)) {
    audio.click();
    startRun(startLevel, now);
    return;
  }
  if (state.mode === 'win' && inside(layout.nextBtn, x, y)) {
    audio.click();
    startRun(state.data.level + 1, now);
    return;
  }
  if (state.mode !== 'play' || !state.view) return;
  // Click-to-move: walk the shortest known route to a lit corridor.
  const view = state.view;
  const cellX = Math.floor(view.camX + (x - view.cx) / view.tile);
  const cellY = Math.floor(view.camY + (y - view.cy) / view.tile);
  const target = cellAt(state.data.maze, cellX, cellY);
  if (!target) return;
  if (!state.explored.has(cellKey(cellX, cellY))) {
    say('That corridor is still dark — walk closer first.', 2.2, now);
    return;
  }
  const from = cellAt(state.data.maze, state.player.x, state.player.y);
  const blocked = (c) => !state.hasKey && c.x === state.data.exit.x && c.y === state.data.exit.y;
  const path = findPath(state.data.maze, from, target, blocked);
  if (path && path.length > 0) {
    state.pathQueue = path;
    audio.click();
  }
});

let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
  touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touchStart || state.mode !== 'play') return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  const dirName = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : (dy > 0 ? 'south' : 'north');
  audio.ensureStarted();
  state.pathQueue = [];
  tryMove(dirName, performance.now() / 1000);
}, { passive: true });

window.addEventListener('keydown', (event) => {
  const now = performance.now() / 1000;
  if (KEY_DIRS[event.code]) {
    event.preventDefault();
    audio.ensureStarted();
    if (state.mode === 'play') {
      held.add(KEY_DIRS[event.code]);
      state.pathQueue = [];
      tryMove(KEY_DIRS[event.code], now);
    }
    return;
  }
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    audio.ensureStarted();
    if (state.mode === 'title') startRun(startLevel, now);
    else if (state.mode === 'win') startRun(state.data.level + 1, now);
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.mode === 'play') state.mode = 'pause';
    else if (state.mode === 'pause') state.mode = 'play';
  } else if (event.code === 'KeyR' && state.mode !== 'title') {
    audio.ensureStarted();
    startRun(state.data.level, now);
  } else if (event.code === 'KeyH') {
    audio.ensureStarted();
    useHint(now);
  } else if (event.code === 'KeyM') {
    audio.ensureStarted();
    state.muted = audio.toggleMute();
  }
});
window.addEventListener('keyup', (event) => {
  if (KEY_DIRS[event.code]) held.delete(KEY_DIRS[event.code]);
});

// ---- boot and frame loop ----
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

if (shot) poseShot(shot, performance.now() / 1000);
else {
  state = freshState(startLevel);
  revealAround(state.player.x, state.player.y, 3.4);
  // Title backdrop: reveal a sweep of the maze behind the panel.
  const data = state.data;
  const route = findPath(data.maze, cellAt(data.maze, data.start.x, data.start.y),
    cellAt(data.maze, data.keyCell.x, data.keyCell.y), null) || [];
  for (const cell of route.slice(0, Math.floor(route.length * 0.7))) revealAround(cell.x, cell.y, 3.4);
  const mid = route[Math.floor(route.length * 0.45)];
  if (mid) { state.camera.x = mid.x + 0.5; state.camera.y = mid.y + 0.5; }
}
window.__lanternDeep = () => state;

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  const now = nowMs / 1000;
  update(dt, now);
  drawGame(ctx, state, layoutFor(window.innerWidth, window.innerHeight), now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
