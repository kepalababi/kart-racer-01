// Lantern Drift — Ember Bay Grand Prix.
// Hand-in program for the make.fun kart-racer bounty (Node 22, standard
// library only). The game itself is the static site under game/: plain
// HTML, CSS and ES modules that play offline in a desktop browser with
// no build step and no network request. This program copies game/ and
// screenshots/ beside this file into the output folder and writes the
// dossier the judge reads, using the kit's vendored builder unchanged.
//
// In the grader the output folder is /output, a mount this program may
// write into but must never remove. For a local rehearsal point
// MAKEFUN_OUTPUT_DIR at a scratch folder:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import {
  chmodSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync,
  statSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing — nothing to hand in.');
  process.exit(1);
}

// A rerun must start from an empty output folder, but the folder itself
// is a mount owned by root in the grader and this program runs as an
// unprivileged user: removing /output would fail with EACCES and sink
// the entry. Clear only the entries inside it. Copied trees keep their
// source modes, so chmod each tree writable before removing it, or the
// delete of a read-only directory fails the same way.
function makeWritable(path) {
  const stat = statSync(path);
  chmodSync(path, stat.isDirectory() ? 0o755 : 0o644);
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) makeWritable(join(path, entry));
  }
}

mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  const target = join(out, entry);
  makeWritable(target);
  rmSync(target, { recursive: true, force: true });
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps, passed in so the dossier builder can refuse
// anything over them rather than hand in an entry that fails at
// grading: dossier text, at most four screenshots of 256 KiB each,
// and the game tree's file-count, total-size and path-length limits.
// Four screenshots ride along (grid countdown cover, a mid-pack drift,
// an item run through the ? boxes, and the results board), each a real
// render of game/index.html staged with ?shot= poses at 1280x720.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('main.ts: game/, screenshots/ and dossier.json are in the output folder.');
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
