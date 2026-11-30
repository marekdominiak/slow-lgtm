'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../extension/src/core/config.js');
const M = require('../extension/src/core/messages.js');

test('renderTemplate interpolates placeholders and leaves unknown keys intact', () => {
  const out = M.renderTemplate('{lines} lines in {seconds}s — really {action}? {unknown}', {
    lines: 500,
    seconds: 10,
    action: 'merge'
  });
  assert.equal(out, '500 lines in 10s — really merge? {unknown}');
});

test('formatDuration formats seconds and minutes cleanly', () => {
  assert.equal(M.formatDuration(0), '0s');
  assert.equal(M.formatDuration(42), '42s');
  assert.equal(M.formatDuration(60), '1m');
  assert.equal(M.formatDuration(135), '2m 15s');
});

test('createMessageRotator exhausts pool before repeating and avoids immediate boundary repeats', () => {
  const pool = ['A', 'B', 'C'];
  const rot = M.createMessageRotator(() => 0.25);
  const firstCycle = [rot.next('k', pool), rot.next('k', pool), rot.next('k', pool)];
  assert.deepEqual(firstCycle.slice().sort(), ['A', 'B', 'C']);

  const nextMsg = rot.next('k', pool);
  assert.notEqual(nextMsg, firstCycle[2]);
});

test('normalizeSettings clamps invalid values and normalizeOriginPattern parses self-hosted URLs', () => {
  const s = C.normalizeSettings({
    secondsPerLine: -5,
    minSeconds: 200,
    maxSeconds: 50,
    snoozedRepos: ['  GitHub.com/Acme/App ', 'github.com/acme/app']
  });
  assert.equal(s.secondsPerLine, 0.05);
  assert.equal(s.minSeconds, 200);
  assert.equal(s.maxSeconds, 200);
  assert.deepEqual(s.snoozedRepos, ['github.com/acme/app']);

  assert.equal(C.normalizeOriginPattern('gitlab.acme.internal'), 'https://gitlab.acme.internal/*');
  assert.equal(C.normalizeOriginPattern('https://git.corp.io:8443/team/repo'), 'https://git.corp.io:8443/*');
  assert.equal(C.normalizeOriginPattern('ftp://nope.example'), null);
});

test('prunePrStatsMap keeps newest entries up to limit', () => {
  const map = {
    old: { updatedAt: 10 },
    mid: { updatedAt: 20 },
    fresh: { updatedAt: 30 }
  };
  const pruned = C.prunePrStatsMap(map, 2);
  assert.deepEqual(Object.keys(pruned).sort(), ['fresh', 'mid']);
});

test('HUMOR_PACKS include playful, sarcastic, antiProxy, speedReader, and architect packs and parseImportedHumorPack validates JSON', () => {
  for (const id of ['playful', 'sarcastic', 'antiProxy', 'speedReader', 'architect']) {
    const msgs = C.getPackMessages(id);
    assert.ok(msgs.approveMerge.length >= 3);
    assert.ok(msgs.scrollFast.length >= 2);
    assert.ok(msgs.unresolvedComments.length >= 2);
    assert.ok(msgs.uncheckedChecklist.length >= 2);
  }

  const valid = C.parseImportedHumorPack(
    JSON.stringify({
      name: 'Backend Team Pack',
      messages: {
        approveMerge: ['Zero tests and {seconds}s? Bold.']
      }
    })
  );
  assert.equal(valid.name, 'Backend Team Pack');
  assert.deepEqual(valid.messages.approveMerge, ['Zero tests and {seconds}s? Bold.']);
  assert.ok(valid.messages.scrollFast.length > 0); // falls back cleanly for omitted categories

  assert.equal(C.parseImportedHumorPack('not json'), null);
  assert.equal(C.parseImportedHumorPack(JSON.stringify({ messages: {} })), null);
});
