import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkPublishedRevision, createRevision, jstDate } from './boatPagesDeploymentRevision.mjs';

const sha = 'a'.repeat(40);
const date = '2026-12-13';
const marker = createRevision(sha, date);
const check = (fetchImpl, options = {}) => checkPublishedRevision({ sha, date, event: 'workflow_run', fetchImpl, ...options });
const reply = value => async () => ({ ok: true, json: async () => value });
test('exact public revision on same JST date skips all expensive work', async () => {
  const result = await check(async (url, options) => {
    assert.equal(url.origin, 'https://mitiki0720-oss.github.io');
    assert.equal(url.pathname, '/boatrace-datalavo/deployment-revision.json');
    assert.equal(url.searchParams.get('revision'), sha);
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    return { ok: true, json: async () => marker };
  });
  assert.deepEqual(result, { needed: false, reason: 'same-published-revision' });
});
test('new source revision always builds', async () => {
  assert.equal((await check(reply({ ...marker, sourceSha: 'b'.repeat(40) }))).needed, true);
});
test('prior JST date never skips publication', async () => {
  assert.equal((await check(reply({ ...marker, jstDate: '2026-12-12' }))).needed, true);
});
test('schema mismatch, malformed or missing metadata fail open', async () => {
  for (const value of [null, {}, [], { ...marker, schema: 2 }, { ...marker, sourceSha: sha.slice(0, 7) }]) {
    assert.equal((await check(reply(value))).needed, true);
  }
});
test('404, HTTP failure, malformed response and network errors fail open', async () => {
  for (const fetchImpl of [
    async () => ({ ok: false, status: 404 }),
    async () => ({ ok: false, status: 503 }),
    async () => ({ ok: true, json: async () => { throw new SyntaxError('bad JSON'); } }),
    async () => { throw new Error('network down'); },
  ]) assert.equal((await check(fetchImpl)).needed, true);
});
test('manual dispatch always forces build without network request', async () => {
  let called = false;
  const result = await check(async () => { called = true; }, { event: 'workflow_dispatch' });
  assert.equal(called, false);
  assert.deepEqual(result, { needed: true, reason: 'manual-force' });
});
test('push also detects identical published revision', async () => {
  assert.equal((await check(reply(marker), { event: 'push' })).needed, false);
});
test('JST midnight boundary is exact', () => {
  assert.equal(jstDate(Date.parse('2026-12-13T14:59:59Z')), '2026-12-13');
  assert.equal(jstDate(Date.parse('2026-12-13T15:00:00Z')), '2026-12-14');
});
test('invalid local source cannot become a valid publication marker', () => {
  assert.throws(() => createRevision('abc', date));
  assert.throws(() => createRevision(sha, 'not-a-date'));
});
test('workflow preserves current-JST and stale-source guards and gates expensive work', () => {
  const workflow = readFileSync('.github/workflows/deploy-pages.yml', 'utf8').replace(/\r\n/g, '\n');
  assert.match(workflow, /workflow_run:\n    branches: \[main\]/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /conclusion != 'success'.*deploy-pages-ignored-/);
  assert.ok(workflow.indexOf('--phase inspect --target-date auto') < workflow.indexOf('boatPagesDeploymentRevision.mjs check'));
  assert.ok(workflow.indexOf('boatPagesDeploymentRevision.mjs check') < workflow.indexOf('run: npm ci'));
  const jobs = workflow.split('\n  deploy:\n');
  const gated = jobs[0].match(/steps\.revision\.outputs\.needed == 'true'/g) ?? [];
  // Retained asset verification and all four static-image preparation/application
  // steps must remain behind the same date/revision gate.
  assert.equal(gated.length, 16);
  const imageSteps = [
    { anchor: '      - uses: actions/setup-python@v5', action: /python-version: '3\.12'/ },
    { anchor: '      - name: Restore verified static image derivatives', action: /uses: actions\/cache@v4/ },
    { anchor: '      - name: Prepare static images', action: /optimizeBoatSpotlights\.py prepare/ },
    { anchor: '      - name: Apply verified static image derivatives', action: /optimizeBoatSpotlights\.py apply/ },
  ];
  for (const { anchor, action } of imageSteps) {
    const step = jobs[0].split(anchor + '\n')[1]?.split('\n      - ')[0];
    assert.ok(step, 'missing image step: ' + anchor);
    assert.match(step, /steps\.publication\.outputs\.status == 'READY'/);
    assert.match(step, /steps\.revision\.outputs\.needed == 'true'/);
    assert.match(step, action);
  }
  assert.ok(jobs[0].indexOf('optimizeBoatSpotlights.py prepare') < jobs[0].indexOf('run: npm run build'));
  assert.ok(jobs[0].indexOf('run: node scripts/checkBoatRetiredPublicAssets.mjs') < jobs[0].indexOf('optimizeBoatSpotlights.py apply'));
  assert.ok(jobs[0].indexOf('optimizeBoatSpotlights.py apply') < jobs[0].indexOf('boatPagesDeploymentRevision.mjs write'));
  const assetStep = jobs[0].split('      - name: Verify retained public assets and retired asset absence\n')[1]?.split('\n      - name:')[0];
  assert.ok(assetStep, 'retained asset verification step must exist');
  assert.match(assetStep, /steps\.publication\.outputs\.status == 'READY'/);
  assert.match(assetStep, /steps\.revision\.outputs\.needed == 'true'/);
  assert.match(assetStep, /run: node scripts\/checkBoatRetiredPublicAssets\.mjs/);
  assert.ok(jobs[0].indexOf('run: npm run build') < jobs[0].indexOf('run: node scripts/checkBoatRetiredPublicAssets.mjs'));
  assert.ok(jobs[0].indexOf('run: node scripts/checkBoatRetiredPublicAssets.mjs') < jobs[0].indexOf('boatPagesDeploymentRevision.mjs write'));
  assert.match(jobs[1], /needs\.build\.outputs\.deployment_needed == 'true'/);
  assert.match(jobs[1], /CURRENT_SHA.*!=.*BUILT_SHA/);
  assert.match(jobs[1], /--phase inspect --target-date auto --remote-ref FETCH_HEAD/);
  assert.ok(jobs[0].indexOf('run: npm run build') < jobs[0].indexOf('boatPagesDeploymentRevision.mjs write'));
  assert.ok(jobs[0].indexOf('boatPagesDeploymentRevision.mjs write') < jobs[0].indexOf('uses: actions/upload-pages-artifact@v3'));
});
