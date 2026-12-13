import { appendFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MARKER_PATH = 'deployment-revision.json';
const MARKER_URL = 'https://mitiki0720-oss.github.io/boatrace-datalavo/' + MARKER_PATH;
export const jstDate = (now = Date.now()) => new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const validSha = sha => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha);
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);

export function createRevision(sha, date) {
  if (!validSha(sha) || !validDate(date)) throw new Error('Invalid Pages revision or JST date');
  return { schema: 1, sourceSha: sha, jstDate: date };
}

export async function checkPublishedRevision({ sha, date, event, fetchImpl = fetch, now = Date.now() }) {
  const expected = createRevision(sha, date);
  if (event === 'workflow_dispatch') return { needed: true, reason: 'manual-force' };
  try {
    const url = new URL(MARKER_URL);
    url.searchParams.set('revision', sha);
    url.searchParams.set('check', String(now));
    const response = await fetchImpl(url, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache', Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { needed: true, reason: 'marker-unavailable' };
    const marker = await response.json();
    if (marker?.schema === expected.schema && marker.sourceSha === expected.sourceSha &&
        marker.jstDate === expected.jstDate) {
      return { needed: false, reason: 'same-published-revision' };
    }
    return { needed: true, reason: 'revision-or-date-changed' };
  } catch {
    // Unknown publication state must never suppress an update.
    return { needed: true, reason: 'marker-check-failed' };
  }
}

async function main() {
  const mode = process.argv[2];
  const sha = process.env.PAGES_SOURCE_SHA;
  const date = jstDate();
  if (mode === 'check') {
    const result = await checkPublishedRevision({ sha, date, event: process.env.GITHUB_EVENT_NAME });
    console.log('[pages-revision]', JSON.stringify({ sha, date, ...result }));
    appendFileSync(process.env.GITHUB_OUTPUT, 'needed=' + String(result.needed) + '\n');
  } else if (mode === 'write') {
    writeFileSync('dist/' + MARKER_PATH, JSON.stringify(createRevision(sha, date)) + '\n');
  } else {
    throw new Error('Expected check or write');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
