// maze.js — seeded maze generation and grid pathfinding for Lantern Deep.
// A maze is a grid of cells; each cell knows which of its four walls stand.
// Generation is a recursive-backtracker walk, then a few walls are knocked
// through ("braiding") so the maze has loops and a wrong turn is a detour,
// not always a dead stop. Everything is driven by one seeded generator, so
// a level number always builds the same maze.

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'east', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'south', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'west', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function dirByName(name) {
  return DIRS.find((d) => d.name === name) || null;
}

// mulberry32: tiny deterministic generator, good enough for level layout.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellKey(x, y) {
  return x + ',' + y;
}

function blankGrid(cols, rows) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  return cells;
}

export function cellAt(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return null;
  return maze.cells[y * maze.cols + x];
}

// Neighbours reachable from a cell without crossing a standing wall.
export function openNeighbours(maze, cell) {
  const out = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const next = cellAt(maze, cell.x + dir.dx, cell.y + dir.dy);
    if (next) out.push({ cell: next, dir });
  }
  return out;
}

function carvePassages(maze, rng) {
  const stack = [maze.cells[0]];
  maze.cells[0].seen = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const next = cellAt(maze, current.x + dir.dx, current.y + dir.dy);
      if (next && !next.seen) options.push({ next, dir });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rng() * options.length)];
    current.walls[pick.dir.wall] = false;
    pick.next.walls[pick.dir.opposite] = false;
    pick.next.seen = true;
    stack.push(pick.next);
  }
}

// Knock through a share of interior walls so routes loop back on themselves.
function braidLoops(maze, rng, share) {
  for (const cell of maze.cells) {
    for (const dir of [DIRS[1], DIRS[2]]) { // east and south only: each wall once
      const next = cellAt(maze, cell.x + dir.dx, cell.y + dir.dy);
      if (!next || !cell.walls[dir.wall]) continue;
      if (rng() < share) {
        cell.walls[dir.wall] = false;
        next.walls[dir.opposite] = false;
      }
    }
  }
}

// Breadth-first distances from one cell over open passages.
export function distancesFrom(maze, start) {
  const dist = new Map([[cellKey(start.x, start.y), 0]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const d = dist.get(cellKey(current.x, current.y));
    for (const { cell } of openNeighbours(maze, current)) {
      const key = cellKey(cell.x, cell.y);
      if (!dist.has(key)) {
        dist.set(key, d + 1);
        queue.push(cell);
      }
    }
  }
  return dist;
}

// Shortest open path between two cells, as a list of cells after `from`.
// Returns null when no route exists (or the only route is blocked).
export function findPath(maze, from, to, blocked) {
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Map([[cellKey(from.x, from.y), null]]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const { cell } of openNeighbours(maze, current)) {
      const key = cellKey(cell.x, cell.y);
      if (prev.has(key)) continue;
      if (blocked && blocked(cell) && !(cell.x === to.x && cell.y === to.y)) continue;
      prev.set(key, current);
      if (cell.x === to.x && cell.y === to.y) {
        const path = [];
        let node = cell;
        while (node && !(node.x === from.x && node.y === from.y)) {
          path.unshift(node);
          node = prev.get(cellKey(node.x, node.y));
        }
        return path;
      }
      queue.push(cell);
    }
  }
  return null;
}

function farthestCell(maze, dist, avoid) {
  let best = null;
  let bestDist = -1;
  for (const cell of maze.cells) {
    if (avoid && avoid.has(cellKey(cell.x, cell.y))) continue;
    const d = dist.get(cellKey(cell.x, cell.y));
    if (d !== undefined && d > bestDist) {
      bestDist = d;
      best = cell;
    }
  }
  return best;
}

function deadEnds(maze) {
  return maze.cells.filter((cell) => openNeighbours(maze, cell).length === 1);
}

// Build one level: maze plus the placements that make a run interesting —
// the exit at the far end of the longest walk, the brass key hidden in a
// dead end off that route, embers scattered in other dead ends, and wraith
// spawn points far from the start.
export function buildLevel(level, seed) {
  const cols = Math.min(15 + level * 2, 31);
  const rows = Math.min(11 + level, 21);
  const rng = makeRng(seed * 2654435761 + level * 40503);
  const maze = { cols, rows, cells: blankGrid(cols, rows) };
  carvePassages(maze, rng);
  braidLoops(maze, rng, 0.09);

  const start = cellAt(maze, 0, rows - 1);
  const fromStart = distancesFrom(maze, start);
  const exit = farthestCell(maze, fromStart, null);
  const solution = findPath(maze, start, exit, null) || [];
  const onSolution = new Set(solution.map((c) => cellKey(c.x, c.y)));
  onSolution.add(cellKey(start.x, start.y));

  const ends = deadEnds(maze)
    .filter((c) => !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y))
    .sort((a, b) => (fromStart.get(cellKey(b.x, b.y)) || 0) - (fromStart.get(cellKey(a.x, a.y)) || 0));

  // The key prefers a dead end away from the solution route, roughly two
  // thirds of the way through the maze: finding the exit first is not
  // enough, and the key hunt should cross the maze, not end beside the gate.
  const maxDist = fromStart.get(cellKey(exit.x, exit.y)) || 1;
  const keyScore = (c) => {
    const ratio = (fromStart.get(cellKey(c.x, c.y)) || 0) / maxDist;
    return Math.abs(ratio - 0.66) + (onSolution.has(cellKey(c.x, c.y)) ? 0.6 : 0);
  };
  const keyCell = [...ends].sort((a, b) => keyScore(a) - keyScore(b))[0] || exit;

  const used = new Set([cellKey(keyCell.x, keyCell.y), cellKey(exit.x, exit.y), cellKey(start.x, start.y)]);
  const embers = [];
  for (const cell of ends) {
    if (embers.length >= 3) break;
    const key = cellKey(cell.x, cell.y);
    if (used.has(key)) continue;
    if (embers.some((e) => Math.abs(e.x - cell.x) + Math.abs(e.y - cell.y) < 5)) continue;
    embers.push({ x: cell.x, y: cell.y, taken: false });
    used.add(key);
  }
  while (embers.length < 3) {
    const cell = maze.cells[Math.floor(rng() * maze.cells.length)];
    const key = cellKey(cell.x, cell.y);
    if (!used.has(key)) {
      embers.push({ x: cell.x, y: cell.y, taken: false });
      used.add(key);
    }
  }

  const wraithCount = Math.min(1 + Math.floor(level / 2), 4);
  const spawns = [];
  const farCells = maze.cells
    .filter((c) => (fromStart.get(cellKey(c.x, c.y)) || 0) > cols * 0.7)
    .sort(() => rng() - 0.5);
  for (const cell of farCells) {
    if (spawns.length >= wraithCount) break;
    if (used.has(cellKey(cell.x, cell.y))) continue;
    if (spawns.some((s) => Math.abs(s.x - cell.x) + Math.abs(s.y - cell.y) < 6)) continue;
    spawns.push({ x: cell.x, y: cell.y });
  }

  return {
    level, seed, maze, start: { x: start.x, y: start.y },
    exit: { x: exit.x, y: exit.y }, keyCell: { x: keyCell.x, y: keyCell.y },
    embers, spawns, solutionLength: solution.length,
  };
}
