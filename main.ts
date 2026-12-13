// Lantern Deep hand-in program (Node 22, standard library only).
// The game itself is the static site under game/ (open game/index.html in a
// desktop browser; it plays offline with keyboard and mouse). This program
// copies game/ and screenshots/ beside this file into /output and writes
// /output/dossier.json with the vendored make.fun library, which is the
// summary the judge reads. Outside the grader, MAKEFUN_OUTPUT_DIR stands in
// for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Both grader runs write the same bytes: nothing here reads a clock, a
// random source or the network.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps the scorer applies to /output: dossier text, screenshot count and
// size, and the game tree's file count, total bytes and path length.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log('Lantern Deep: dossier.json (' + dossier.length + ' bytes) written to ' + out);
} catch (err) {
  console.error('Lantern Deep: no dossier written: ' + (err instanceof Error ? err.message : String(err)));
  process.exitCode = 1;
}
