#!/usr/bin/env node
/**
 * Invenio CLI: search, details, streams, play, doctor, providers.
 *
 * Usage (after `npm run build`):
 *   node dist/cli/index.js search "Inception" --language en
 *   node dist/cli/index.js providers --json
 *
 * Hand-rolled arg parsing (no runtime CLI dependency, edge-safe).
 */
import { Invenio } from '../core/Invenio.js';
import { SCRAPER_REGISTRY } from '../scrapers/index.js';
import { probeStream, runChainDoctor, runDoctor } from '../debug/index.js';
import type { StreamResult } from '../types/index.js';

export interface ParsedArgs {
  command: string;
  positional: string[];
  flags: Record<string, string | boolean>;
}

const BOOLEAN_FLAGS = new Set(['json', 'debug', 'help', 'chain']);

/** Parse `process.argv.slice(2)` into command + positionals + `--flag value` pairs. */
export function parseArgs(argv: string[]): ParsedArgs {
  // A leading `--flag` means no command (e.g. `invenio --help`).
  const [first = '', ...rest] =
    argv.length > 0 && !(argv[0] as string).startsWith('--') ? argv : ['', ...argv];
  const command = first;
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  let i = 0;
  while (i < rest.length) {
    const token = rest[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
        i += 1;
      } else {
        flags[key] = rest[i + 1] ?? '';
        i += 2;
      }
    } else {
      positional.push(token);
      i += 1;
    }
  }
  return { command, positional, flags };
}

function flagStr(flags: Record<string, string | boolean>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function flagNum(flags: Record<string, string | boolean>, key: string): number | undefined {
  const s = flagStr(flags, key);
  if (s === undefined) return undefined;
  const n = Number(s);
  return Number.isNaN(n) ? undefined : n;
}

/** Build a copy-pasteable mpv command for a reachable stream. */
export function buildMpvCommand(stream: StreamResult): string {
  const headers = Object.entries(stream.headers)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\r\n');
  return headers.length > 0 ? `mpv "${stream.url}" --http-header-fields="${headers}"` : `mpv "${stream.url}"`;
}

function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

const USAGE = `Usage: invenio <command> [args] [flags]

Commands:
  search <query>            Search across providers
  details <url> --provider <id>
  streams <data> --provider <id> [--season N] [--episode N]
  play <data> --provider <id> [--season N] [--episode N]
  doctor <query> [--language <code>] [--type <Movie|TvSeries|...>] [--chain]  Check provider health
  providers                 List registered providers

Flags:
  --provider <id>  --language <code>  --type <Movie|TvSeries|...>
  --page <n>  --season <n>  --episode <n>  --json  --debug  --help
  --chain (doctor: full search → load → streams → probe pipeline, 15s/layer)
  --timeout <ms> (search/doctor/streams per-provider timeout, default 8000)`;

async function cmdSearch(sdk: Invenio, args: ParsedArgs): Promise<void> {
  const query = args.positional.join(' ');
  if (!query) fail('search requires a <query>');
  const results = await sdk.search({
    query,
    type: flagStr(args.flags, 'type'),
    language: flagStr(args.flags, 'language'),
    provider: flagStr(args.flags, 'provider'),
    page: flagNum(args.flags, 'page'),
  });
  if (args.flags['json'] === true) {
    printJson({ query, count: results.length, results });
    return;
  }
  console.log(`Found ${results.length} result(s) for "${query}":`);
  for (const r of results) {
    console.log(`- [${r.provider}] ${r.name} (${r.type}) ${r.url}`);
  }
}

async function cmdDetails(sdk: Invenio, args: ParsedArgs): Promise<void> {
  const url = args.positional[0];
  const provider = flagStr(args.flags, 'provider');
  if (!url) fail('details requires a <url>');
  if (!provider) fail('details requires --provider <id>');
  const details = await sdk.getDetails({ url: url as string, provider: provider as string });
  if (args.flags['json'] === true) {
    printJson(details);
    return;
  }
  console.log(`${details.title} [${details.type}]`);
  if (details.description) console.log(details.description);
  if (details.episodes) console.log(`${details.episodes.length} episode(s)`);
}

async function cmdStreams(sdk: Invenio, args: ParsedArgs): Promise<StreamResult[]> {
  const data = args.positional[0];
  const provider = flagStr(args.flags, 'provider');
  if (!data) fail('streams requires a <data> token');
  if (!provider) fail('streams requires --provider <id>');
  const streams = await sdk.getStreams({
    data: data as string,
    provider: provider as string,
    season: flagNum(args.flags, 'season'),
    episode: flagNum(args.flags, 'episode'),
  });
  if (args.flags['json'] === true) {
    printJson({ count: streams.length, streams });
    return streams;
  }
  console.log(`Found ${streams.length} stream(s):`);
  for (const s of streams) {
    console.log(`- [${s.quality}/${s.type}] ${s.url}`);
  }
  return streams;
}

async function cmdPlay(sdk: Invenio, args: ParsedArgs): Promise<void> {
  const streams = await cmdStreams(sdk, args);
  if (streams.length === 0) return;
  console.log('\nProbing streams...');
  for (const s of streams) {
    const probe = await probeStream(s);
    const verdict = probe.reachable
      ? `reachable (status ${probe.status}, playlist=${probe.isPlaylist === true ? 'yes' : 'no'}, segments=${probe.segmentCount ?? 0})`
      : `unreachable (${probe.error ?? 'unknown error'})`;
    console.log(`- ${s.url} → ${verdict}`);
    if (probe.reachable && probe.isPlaylist === true) {
      console.log(`  ${buildMpvCommand(s)}`);
    }
  }
}

async function cmdDoctor(args: ParsedArgs, timeoutMs?: number): Promise<void> {
  const query = args.positional.join(' ');
  if (!query) fail('doctor requires a <query>');
  const language = flagStr(args.flags, 'language');
  const type = flagStr(args.flags, 'type');
  const scrapers = Object.fromEntries(
    Object.entries(SCRAPER_REGISTRY).filter(
      ([, s]) =>
        (language === undefined || s.language === language) && (type === undefined || s.types.includes(type))
    )
  );
  if (args.flags['chain'] === true) {
    const chain = await runChainDoctor(scrapers, query, 15000);
    if (args.flags['json'] === true) {
      printJson(chain);
      return;
    }
    const full = chain.filter((r) => r.status === 'ok').length;
    const partial = chain.filter((r) => r.status !== 'ok' && (r.detailsOk || r.streamsOk)).length;
    const broken = chain.length - full - partial;
    console.log(
      `doctor --chain("${query}"): ${full} full chains, ${partial} partial, ${broken} broken`,
    );
    for (const r of chain) {
      const layers = [
        r.resultCount > 0 ? 'search:ok' : `search:${r.failureLayer === 'search' ? 'fail' : 'empty'}`,
        r.detailsOk ? 'load:ok' : 'load:--',
        r.streamsOk ? `streams:ok(${r.streamsCount})` : 'streams:--',
        r.probeOk ? `probe:ok${r.probeIsPlaylist ? '(playlist)' : ''}` : 'probe:--',
      ].join(' ');
      const verdict = r.status === 'ok' ? '✅' : '❌';
      console.log(
        `  ${verdict} ${r.providerId} (${r.durationMs}ms) — ${layers}${r.error ? ` — ${r.error}` : ''}`,
      );
    }
    return;
  }
  const reports = await runDoctor(scrapers, query, timeoutMs ?? 8000);
  if (args.flags['json'] === true) {
    printJson(reports);
    return;
  }
  const ok = reports.filter((r) => r.status === 'ok').length;
  console.log(`doctor("${query}"): ${ok}/${reports.length} providers returned results`);
  for (const r of reports) {
    const detail =
      r.status === 'ok'
        ? `${r.resultCount} results`
        : r.status === 'empty'
          ? '0 results'
          : (r.error ?? r.status);
    console.log(
      `  ${r.status === 'ok' ? '✅' : r.status === 'empty' ? '⚪' : '❌'} ${r.providerId} (${r.durationMs}ms) — ${detail}`
    );
  }
}

function cmdProviders(args: ParsedArgs): void {
  const sdk = new Invenio();
  const providers = sdk.getProviders({
    language: flagStr(args.flags, 'language'),
    type: flagStr(args.flags, 'type'),
  });
  if (args.flags['json'] === true) {
    printJson(providers);
    return;
  }
  console.log(`${providers.length} provider(s):`);
  for (const p of providers) {
    console.log(`- ${p.id} (${p.language}, ${p.types.join('/')})`);
  }
}

export async function main(argv: string[]): Promise<void> {
  const args = parseArgs(argv);
  if (args.command === '' || args.flags['help'] === true || args.command === 'help') {
    console.log(USAGE);
    return;
  }
  const timeout = flagNum(args.flags, 'timeout');
  const sdk = new Invenio({
    ...(args.flags['debug'] === true ? { debug: true } : {}),
    ...(timeout !== undefined ? { timeout } : {}),
  });
  switch (args.command) {
    case 'search':
      await cmdSearch(sdk, args);
      break;
    case 'details':
      await cmdDetails(sdk, args);
      break;
    case 'streams':
      await cmdStreams(sdk, args);
      break;
    case 'play':
      await cmdPlay(sdk, args);
      break;
    case 'doctor':
      await cmdDoctor(args, timeout);
      break;
    case 'providers':
      cmdProviders(args);
      break;
    default:
      console.error(`Unknown command: ${args.command}\n\n${USAGE}`);
      process.exit(1);
  }
}

const invokedAsScript =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  (process.argv[1] ?? '').endsWith('cli/index.js');

if (invokedAsScript) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
