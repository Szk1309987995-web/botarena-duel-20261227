// BotArena entrypoint.
//
// Copies the game and its screenshots into the output directory, then asks
// make.fun's dossier library to describe them in dossier.json.
//
// Run it with Node 22 (no flags, no install, standard library only):
//   node main.ts
// The output directory comes from MAKEFUN_OUTPUT_DIR, or /output when that
// variable is not set. Running it twice writes byte-identical output.

import { buildDossier, DossierError } from "./vendor/makefun-game.ts";
import { copyFileSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The caps the gate holds this entry to: the dossier text cap, the
// screenshot count and size, and the game tree limits.
const DOSSIER_LIMITS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// The folder this file lives in: the repository root, beside game/ and
// screenshots/.
function repoRoot(): string {
  return dirname(fileURLToPath(import.meta.url));
}

// Where the entry goes: MAKEFUN_OUTPUT_DIR, or /output by default.
function outputRoot(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  return fromEnv !== undefined && fromEnv !== "" ? fromEnv : "/output";
}

// Copy one tree into another, in name order, file by file. Directories are
// recreated; anything that is neither a plain file nor a directory is refused
// rather than followed, so a stray symlink can never smuggle content in.
function mirrorTree(fromDir: string, toDir: string): void {
  mkdirSync(toDir, { recursive: true });
  const names = readdirSync(fromDir).sort();
  for (const name of names) {
    const fromPath = join(fromDir, name);
    const toPath = join(toDir, name);
    const info = lstatSync(fromPath);
    if (info.isDirectory()) {
      mirrorTree(fromPath, toPath);
    } else if (info.isFile()) {
      copyFileSync(fromPath, toPath);
    } else {
      throw new Error(`refusing to copy ${fromPath}: not a plain file or directory`);
    }
  }
}

// Start from a clean output directory so a stale file from an earlier run
// can never leak into this one. Only the entries inside the directory are
// removed: the directory itself is a mount point in the grader and cannot
// be removed, renamed or recreated by this program.
function prepareOutput(outDir: string): void {
  mkdirSync(outDir, { recursive: true });
  for (const name of readdirSync(outDir).sort()) {
    rmSync(join(outDir, name), { recursive: true, force: true });
  }
}

// A dossier refusal, printed one line per fact: what was refused and the
// cap it went over, so the failure is readable without guessing.
function reportRefusal(problem: DossierError): void {
  const cap = problem.limit === null ? "no cap named" : `cap ${problem.limit}`;
  console.error(`dossier refused: ${problem.message} (${cap})`);
}

function run(): void {
  const root = repoRoot();
  const out = outputRoot();
  prepareOutput(out);
  mirrorTree(join(root, "game"), join(out, "game"));
  mirrorTree(join(root, "screenshots"), join(out, "screenshots"));
  const dossier = buildDossier(out, DOSSIER_LIMITS);
  writeFileSync(join(out, "dossier.json"), dossier);
}

try {
  run();
} catch (err) {
  if (err instanceof DossierError) {
    reportRefusal(err);
  } else if (err instanceof Error) {
    console.error(`failed: ${err.message}`);
  } else {
    console.error(`failed: ${String(err)}`);
  }
  process.exit(1);
}
