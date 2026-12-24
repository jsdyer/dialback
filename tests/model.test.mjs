import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalog, view, toHash, fromHash, percent, delta, quiz, csv } from '../web/model.mjs';

const raw = JSON.parse(readFileSync(new URL('../web/radio.json',import.meta.url),'utf8'));
const db = catalog(raw);

test('all source observations preserve scope, exact coordinates, totals and round trips', () => {
  for (const [mode,table] of Object.entries(db.tables)) {
    assert.equal(table.records.length, mode === 'place' ? 1276 : 1740);
    const sums = new Map();
    table.records.forEach((r, i) => {
      assert.equal(r.line, i+2);
      assert.equal(table.get(fromHash(db,toHash(r))), r);
      assert.equal(r.coordinate.split('.').length, mode === 'place' ? 2 : 3);
      const key = [r.year, r.group].join();
      sums.set(key, (sums.get(key) || 0) + r.value);
    });
    assert.equal(sums.size, table.years.length * Object.keys(table.groups).length);
    for (const v of sums.values()) assert.ok(Math.abs(v-100) < .4);
  }
});

test('Saskatchewan series and source records', () => {
  const result = view(db, fromHash(db,'#place=sk&year=2007&format=country'));
  assert.equal(result.current.line,1243);
  assert.equal(result.current.vector,'v28465543');
  assert.equal(result.current.value,35.9);
  assert.equal(result.trend[0].value,39.7);
  assert.equal(delta(result.trend),'-3.8 percentage points · 1999–2007');
  assert.equal(result.groups.length,10);
  assert.ok(!result.groups.some(r => r.key === 'ca'));
});

test('audience data cannot be spliced into a province, ties share a rank', () => {
  const result = view(db,fromHash(db,'#place=bc&audience=teens&year=2007&format=contemporary'));
  assert.equal(result.current.line,1592);
  assert.equal(result.current.value,27.3);
  assert.equal(result.trend[0].value,42.4);
  assert.equal(result.groups.length,15);
  const tied = view(db, { ...result.current, year:2002 });
  assert.equal(tied.formats[1].rank,1);
  assert.equal(fromHash(db,'#audience=bc&year=2007&format=cbc'),db.presets[0]);
  assert.equal(fromHash(db,'#place=__proto__&year=2007&format=constructor'),db.presets[0]);
});

test('a zero is distinct from an absent row', () => {
  const result = view(db,fromHash(db,'#place=sk&year=1999&format=dance'));
  assert.equal(result.current,undefined);
  assert.equal(result.trend[0].value,null);
  assert.equal(result.formats.at(-1).rank,null);
  assert.equal(result.trend.at(-1).value,0);
  assert.equal(percent(0),'0.0%');
  assert.equal(percent(null),'—');
  assert.match(delta(result.trend),/2000–2007/);
});

test('expanded preset list and longer games are data-driven', () => {
  const extended = catalog({ ...raw, rounds:7, presets:[...raw.presets,['Extra','place','ns',2004,'cbc']] });
  assert.equal(view(extended,extended.presets.at(-1)).current.group,'ns');
  const rounds = quiz(extended, () => .42);
  assert.equal(new Set(rounds.map(x => x.winner.group)).size,7);
  for (const {winner, choices} of rounds) {
    assert.equal(choices.length,3);
    assert.equal(view(extended,winner).formats[0].key,winner.format);
    assert.ok(choices.includes(winner) && winner.group !== 'ca');
    assert.ok(choices.filter(x => x !== winner).every(x => x.value < winner.value));
  }
});

test('CSV includes exact audience names and preserves embedded commas', () => {
  const text = csv(db.tables.audience);
  assert.equal(text.trim().split('\r\n').length,1741);
  assert.match(text,/"Canada","Teens 12 to 17 years","Contemporary music","27.3","v28465623"/);
  assert.match(text,/"Golden-oldies, rock music"/);
});
