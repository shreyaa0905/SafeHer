const { test } = require('node:test');
const assert = require('node:assert/strict');
const { citationCheck, NOT_FOUND_MARK } = require('../services/citationCheck');

const SOURCES = [
  { title: 'Women Helpline 181', url: 'https://missionshakti.wcd.gov.in/', section: 'What the 181 helpline does', publisher: 'MWCD' },
  { title: 'NCW complaints', url: 'https://ncwapps.nic.in/onlinecomplaintsv2/frmFAQs.aspx', section: 'How to file', publisher: 'NCW' }
];

test('valid citations are kept and listed once, in order', () => {
  const r = citationCheck('Call 181 [S1]. You can complain to NCW [S2]. Again [S1].', SOURCES);
  assert.equal(r.ok, true);
  assert.equal(r.text, 'Call 181 [S1]. You can complain to NCW [S2]. Again [S1].');
  assert.deepEqual(r.citations.map((c) => [c.id, c.url]), [['S1', SOURCES[0].url], ['S2', SOURCES[1].url]]);
});

test('grouped forms like [S1, S2] and [S2][S1] are understood', () => {
  const r = citationCheck('Both apply [S1, S2]. And [s2; 1].', SOURCES);
  assert.equal(r.ok, true);
  assert.equal(r.text, 'Both apply [S1][S2]. And [S2][S1].');
  assert.equal(r.citations.length, 2);
});

test('citations to sources that were not retrieved are removed', () => {
  const r = citationCheck('Call 181 [S1]. Made up [S7]. Mixed [S2, S9].', SOURCES);
  assert.equal(r.ok, true);
  assert.equal(r.text, 'Call 181 [S1]. Made up. Mixed [S2].');
  assert.equal(r.invalid, 2);
  assert.deepEqual(r.citations.map((c) => c.id), ['S1', 'S2']);
});

test('an answer with no valid citation left is refused', () => {
  for (const answer of ['Call 181.', 'Call 181 [S3].', 'See [S0].', '', null, undefined]) {
    const r = citationCheck(answer, SOURCES);
    assert.equal(r.ok, false, String(answer));
    assert.deepEqual(r.citations, []);
  }
});

test(`${NOT_FOUND_MARK} is always a refusal, even with citations`, () => {
  assert.equal(citationCheck(NOT_FOUND_MARK, SOURCES).ok, false);
  assert.equal(citationCheck(`Maybe [S1]. ${NOT_FOUND_MARK}`, SOURCES).ok, false);
});

test('ordinary brackets are not mistaken for citations', () => {
  const r = citationCheck('Dial 112 [24x7] or see section 78 [S1].', SOURCES);
  assert.equal(r.text, 'Dial 112 [24x7] or see section 78 [S1].');
});
