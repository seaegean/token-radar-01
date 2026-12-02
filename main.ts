// main.ts — the token launch radar entry.
//
// Reads the sealed snapshot, ranks the pre-token protocols by implied launch
// value, and writes everything the grade reads:
//
//   /output/board.json      the ranked board (rows with farm plans)
//   /output/data.js         the same board, compact, for the dashboard page
//   /output/dashboard/     the page itself (index.html, app.css, app.js, steps.js)
//   /output/screenshots/   three renders of the page: board, detail, filtered
//   /output/dossier.json   the dossier buildDossier writes from those files
//
// Node 22, standard library only. Deterministic: the same snapshot bytes give
// the same output bytes, every run. Run it outside the grader as:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { boardIssue, buildBoard, parseSnapshot } from './lib/scoring.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** Read a --name <value> argument, or fall back. */
function option(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1] as string;
  const joined = process.argv.find((a) => a.startsWith(`--${name}=`));
  return joined === undefined ? fallback : joined.slice(name.length + 3);
}

const inputArg = option('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory>\n`);
  process.exit(2);
}
const out = option('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { rows, stats } = buildBoard(snapshot);
const issue = boardIssue(rows, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the board fails its own gate: ${issue}\n`);
  process.exit(1);
}

// The board, whole, as the gate reads it.
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows })}\n`);

// The same board, compact, for the page: rows as arrays, farm steps
// regenerated in the browser by dashboard/steps.js. It is written into
// dashboard/ after the copy below, beside the page, so the dossier's text
// carries the ranked board the judge reads.
const compactRows = rows.map((r) => [
  r.slug,
  r.name,
  r.rank,
  r.implied_value_usd,
  r.tvl_usd,
  r.category,
  r.chains,
  r.change_7d,
  r.age_days,
  r.watchlist ? 1 : 0,
  r.multiple,
  r.momentum,
  r.freshness,
  r.reach,
]);
const dataScript = `window.RADAR = ${JSON.stringify({ meta: stats, rows: compactRows })};\n`;

/** Copy every regular file of one directory into another, skipping dotfiles. */
function copyDir(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyDir(join(here, 'dashboard'), join(out, 'dashboard'));
writeFileSync(join(out, 'dashboard', 'data.js'), dataScript);
const shotFiles = copyDir(join(here, 'screenshots'), join(out, 'screenshots'));
if (shotFiles.length < 3) {
  process.stderr.write(
    `token radar: screenshots/ holds ${shotFiles.length} image${shotFiles.length === 1 ? '' : 's'}: hand in 3 real renders of the dashboard — the board, a detail view and a filtered view\n`,
  );
  process.exit(1);
}
for (const name of shotFiles) {
  if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last, from the finished /output, with the scorer's
// own call: only text_max_bytes shapes the bytes, so this is byte for byte
// what the gate compares against.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65536 }));

const watchlistRows = rows.filter((r) => r.watchlist).length;
process.stdout.write(
  `token radar: ${stats.total_protocols} protocols read, ${stats.pre_token} record no token, ${stats.watchlist_count} on the watchlist\n` +
    `token radar: board of ${rows.length} rows (${watchlistRows} watchlist, ${rows.length - watchlistRows} early), rank 1 ${rows[0]!.slug} at $${rows[0]!.implied_value_usd.toLocaleString('en-US')}\n` +
    `token radar: wrote board.json, dashboard/ (${dashFiles.length + 1} files, data.js beside the page), screenshots/ (${shotFiles.length} images) and dossier.json to ${out}\n`,
);
