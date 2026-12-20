// "מדד הקליניקה שלי" (pilot, 20/12/2026): the shared module must be the original questionnaire, unchanged.
// The original page (fixtures/clinic-index-source/app.js) is run in a sandbox, and its own functions are compared with
// ours: the content field by field, and the scoring and report logic on thousands of random answer sets. Then the
// acceptance cases of INTEGRATION.md. No network.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const SRC = path.join(__dirname, 'fixtures/clinic-index-source');
const load = async () => ({
  content: await import('../src/clinic-index/content.js'),
  scoring: await import('../src/clinic-index/scoring.js'),
  flow: await import('../src/clinic-index/flow.js'),
  report: await import('../src/clinic-index/report.js'),
});

// the original page, with a fake document: it only builds strings
function original() {
  const el = { innerHTML: '', addEventListener() {}, classList: { toggle() {} } };
  const ctx = {
    document: { getElementById: () => el, querySelectorAll: () => [], createElement: () => el, body: { appendChild() {} } },
    window: { scrollTo() {}, print() {}, location: {} }, navigator: {}, confirm: () => false, console,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'), ctx);
  vm.runInContext(`globalThis.__o = { D, Q, styles, explanation, calculate, observation, tailored, tier, visible, has,
    use(a) { answers = a; result = calculate(a); return result; } };`, ctx);
  return ctx.__o;
}

// a random but well-formed set of answers, the way the page builds them (N/A options included)
function randomAnswers(Q, rnd) {
  const a = {};
  for (const q of Q) {
    if (q.when && !q.when(a)) continue;
    if (q.multi) {
      let v = [];
      const n = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const i = Math.floor(rnd() * q.options.length);
        if (v.includes(i)) continue;
        if (q.exclusive === i) v = [i];
        else {
          v = v.filter(x => x !== q.exclusive);
          if (q.exclusiveGroup?.includes(i)) v = v.filter(x => !q.exclusiveGroup.includes(x));
          v.push(i);
        }
      }
      a[q.id] = v;
    } else a[q.id] = Math.floor(rnd() * q.options.length);
  }
  return a;
}
const seeded = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const shape = (r) => ({
  scores: r.scores.map(s => [s.key, s.score, s.confidence, s.available, s.valid.map(v => [v.q.id, v.v])]),
  overall: r.overall, counts: r.counts, dominant: r.dominant,
  priorities: r.priorities.map(s => s.key), strengths: r.strengths.map(s => s.key),
});

test('the content is the original, field by field (52 questions, ids, texts, order, options, values, conditions)', async () => {
  const { content } = await load();
  const o = original();
  assert.strictEqual(content.Q.length, 52);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(content.D)), JSON.parse(JSON.stringify(o.D)));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(content.styles)), JSON.parse(JSON.stringify(o.styles)));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(content.explanation)), JSON.parse(JSON.stringify(o.explanation)));
  content.Q.forEach((q, i) => {
    const oq = o.Q[i];
    const { when, ...rest } = q; const { when: owhen, ...orest } = oq;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(rest)), JSON.parse(JSON.stringify(orest)), q.id);
    assert.strictEqual(String(when), String(owhen), q.id);
  });
  // and the exported data file of the package agrees too
  const data = JSON.parse(fs.readFileSync(path.join(SRC, 'questionnaire-data.json'), 'utf8'));
  assert.deepStrictEqual(content.Q.map(q => q.id), data.questions.map(q => q.id));
  content.Q.forEach((q, i) => {
    assert.strictEqual(q.title, data.questions[i].title, q.id);
    assert.deepStrictEqual(q.options, data.questions[i].options, q.id);
  });
  assert.deepStrictEqual(content.D.map(d => d.key), data.domains.map(d => d.key));
});

test('scoring, observation and tailored give exactly what the original gives, on 3000 random answer sets', async () => {
  const { content, scoring } = await load();
  const o = original();
  const rnd = seeded(20261220);
  for (let n = 0; n < 3000; n++) {
    const a = randomAnswers(content.Q, rnd);
    const theirs = o.use(JSON.parse(JSON.stringify(a)));
    const ours = scoring.calculate(a);
    assert.deepStrictEqual(shape(ours), JSON.parse(JSON.stringify(shape(theirs))));
    ours.scores.forEach((s, d) => assert.strictEqual(scoring.observation(s), o.observation(theirs.scores[d])));
    ours.priorities.forEach((s, i) => assert.strictEqual(scoring.tailored(s, a, ours), o.tailored(theirs.priorities[i])));
    assert.deepStrictEqual(scoring.visible(a).map(q => q.id), [...o.visible().map(q => q.id)]);
    [0, 12.5, 25, 25.01, 50, 62.5, 75, 75.5, 100].forEach(v => assert.strictEqual(scoring.tier(v), o.tier(v)));
  }
});

// a full answer set: every profile and style question at option 0, every action question at `action`, confidence at `conf`
function filled(content, { action = 0, conf = 0, style = 0, over = {} } = {}) {
  const a = {};
  for (const q of content.Q) {
    if (q.when && !q.when(a)) continue;
    if (q.section === 'core') a[q.id] = q.kind === 'action' ? action : conf;
    else if (q.section === 'style') a[q.id] = style;
    else a[q.id] = q.multi ? [0] : 0;
  }
  return Object.assign(a, over);
}

test('acceptance: 0 → 0, 4 → 100, 2 → 50, two 3s → 75, and confidence never moves the practice score', async () => {
  const { content, scoring } = await load();
  assert.strictEqual(scoring.calculate(filled(content, { action: 0 })).overall, 0);
  assert.strictEqual(scoring.calculate(filled(content, { action: 4 })).overall, 100);
  assert.strictEqual(scoring.calculate(filled(content, { action: 2 })).overall, 50);
  const three = scoring.calculate(filled(content, { action: 3 }));
  assert.strictEqual(three.overall, 75);
  three.scores.forEach(s => assert.strictEqual(s.score, 75));
  for (const conf of [0, 1, 2, 3, 4]) {
    const r = scoring.calculate(filled(content, { action: 2, conf }));
    assert.strictEqual(r.overall, 50);
    r.scores.forEach(s => assert.strictEqual(s.confidence, conf * 25));
  }
  // the known boundary: at 75 a domain is both a strength and a development direction (left as in the original)
  assert.strictEqual(three.strengths.length, 3);
  assert.strictEqual(three.priorities.length, 3);
});

test('acceptance: one N/A answer leaves that domain and the overall score empty, never zero', async () => {
  const { content, scoring } = await load();
  const r = scoring.calculate(filled(content, { action: 3, over: { q11: 5 } }));   // q11: "עדיין לא הצגתי את השירותים שלי"
  const diff = r.scores.find(s => s.key === 'difference');
  assert.strictEqual(diff.score, null);
  assert.strictEqual(diff.available, 1);
  assert.strictEqual(r.overall, null);
  assert.strictEqual(r.assessed.length, 7);
  assert.ok(!r.priorities.concat(r.strengths).some(s => s.key === 'difference'));
});

test('acceptance: ties among development directions go first to the challenges the person marked, then to domain order', async () => {
  const { content, scoring } = await load();
  const none = scoring.calculate(filled(content, { action: 1, over: { challenges: [8] } }));          // "אחר"
  assert.deepStrictEqual(none.priorities.map(s => s.key), ['clarity', 'difference', 'audience']);
  const marked = scoring.calculate(filled(content, { action: 1, over: { challenges: [6, 2] } }));     // self-promotion, marketing
  assert.deepStrictEqual(marked.priorities.map(s => s.key), ['marketing', 'confidence', 'clarity']);
  const clarity = scoring.calculate(filled(content, { action: 1, over: { challenges: [7] } }));       // "חוסר בהירות" → clarity
  assert.strictEqual(clarity.priorities[0].key, 'clarity');
  const sales = scoring.calculate(filled(content, { action: 1, over: { challenges: [3] } }));          // "הפיכת פניות" → sales
  assert.strictEqual(sales.priorities[0].key, 'sales');
});

test('acceptance: tendencies: scattered, one clear tendency, two tendencies', async () => {
  const { content, scoring } = await load();
  const base = filled(content, { action: 2 });
  const styleQs = content.Q.filter(q => q.section === 'style');
  const pick = (keys) => { const a = { ...base }; styleQs.forEach((q, i) => { a[q.id] = q.keys.indexOf(keys[i]); }); return scoring.calculate(a); };
  assert.deepStrictEqual(pick(['initiative', 'relations', 'research', 'planning', 'initiative', 'relations']).dominant, []);
  assert.deepStrictEqual(pick(['research', 'research', 'research', 'planning', 'initiative', 'relations']).dominant, ['research']);
  assert.deepStrictEqual(pick(['research', 'research', 'research', 'planning', 'planning', 'planning']).dominant.sort(), ['planning', 'research']);
  assert.deepStrictEqual(pick(['research', 'research', 'research', 'planning', 'planning', 'initiative']).dominant, ['research', 'planning']);
});

test('the ads branch: adReasons is asked only after "never" or "stopped", and a hidden answer is dropped, never used', async () => {
  const { content, scoring } = await load();
  const ids = (ads) => scoring.visible({ ads }).map(q => q.id);
  assert.ok(ids(0).includes('adReasons') && ids(1).includes('adReasons'));
  for (const ads of [2, 3, 4]) assert.ok(!ids(ads).includes('adReasons'));
  assert.strictEqual(scoring.visible({ ads: 0 }).length, 52);
  assert.strictEqual(scoring.visible({ ads: 3 }).length, 51);
  const stale = filled(content, { action: 2, over: { ads: 3, adReasons: [1, 2] } });
  const v = scoring.validateAnswers(stale);
  assert.ok(v.ok);
  assert.ok(!('adReasons' in v.answers), 'the hidden branch is not kept');
  const missing = filled(content, { action: 2, over: { ads: 0 } });
  delete missing.adReasons;
  assert.deepStrictEqual(scoring.validateAnswers(missing), { ok: false, error: 'missing:adReasons' });
});

test('exclusive options: the page logic and the server check agree with the original rules', async () => {
  const { content, scoring } = await load();
  const q = id => content.Q.find(x => x.id === id);
  assert.deepStrictEqual(scoring.choose(q('channels'), [0, 1], 10), [10]);          // "איני מקדם" clears the rest
  assert.deepStrictEqual(scoring.choose(q('channels'), [10], 2), [2]);              // and is cleared by any other
  assert.deepStrictEqual(scoring.choose(q('location'), [0, 5], 6), [6]);
  assert.deepStrictEqual(scoring.choose(q('tools'), [9], 0), [0]);
  assert.deepStrictEqual(scoring.choose(q('training'), [0, 3], 2), [3, 2]);         // 0/1/2 replace each other, 3 and 4 stay
  assert.deepStrictEqual(scoring.choose(q('training'), [3, 2], 2), [3]);            // unticking
  assert.strictEqual(scoring.choose(q('stage'), undefined, 3), 3);
  const bad = filled(content, { action: 2, over: { channels: [0, 10] } });
  assert.deepStrictEqual(scoring.validateAnswers(bad), { ok: false, error: 'exclusive:channels' });
  const bad2 = filled(content, { action: 2, over: { training: [0, 1] } });
  assert.deepStrictEqual(scoring.validateAnswers(bad2), { ok: false, error: 'exclusive:training' });
  assert.deepStrictEqual(scoring.validateAnswers(filled(content, { over: { q7: 5 } })), { ok: false, error: 'range:q7' });
  assert.deepStrictEqual(scoring.validateAnswers(filled(content, { over: { q7: 1.5 } })), { ok: false, error: 'missing:q7' });
  assert.deepStrictEqual(scoring.validateAnswers({ ...filled(content), evil: 1 }), { ok: false, error: 'unknown:evil' });
  assert.deepStrictEqual(scoring.validateAnswers(filled(content, { over: { age: undefined } })), { ok: false, error: 'missing:age' });
});

test('the stages walk every question once, in the original order; every new text sits in flow.js', async () => {
  const { content, flow } = await load();
  assert.strictEqual(flow.STAGES.length, 7);
  assert.deepStrictEqual(flow.STAGES.flatMap(s => s.ids), content.Q.map(q => q.id));
  assert.strictEqual(flow.BETWEEN_STAGES.length, flow.STAGES.length - 1);
  assert.deepStrictEqual(Object.keys(flow.FIRST_STEP), content.D.map(d => d.key));
  assert.strictEqual(flow.ENDING_TITLE, flow.ENDING_TITLE_OPTIONS[2]);   // David's choice, 20/12/2026
  assert.strictEqual(flow.ENDING_TITLE('נועה'), 'תודה שעצרת להסתכל פנימה, נועה. הדוח שלך מוכן');
  assert.strictEqual(flow.ENDING_TITLE(''), 'תודה שעצרת להסתכל פנימה. הדוח שלך מוכן');
});

test('the report: screen and email come from one model; first steps only under development directions; strengths first', async () => {
  const { content, report, flow } = await load();
  const a = filled(content, { action: 1, over: { q7: 4, q8: 4, q10: 4, q11: 4 } });   // clarity and difference strong
  const m = report.buildReport(a, 'נועה');
  assert.deepStrictEqual(m.strengths.map(s => s.key), ['clarity', 'difference']);
  m.priorities.forEach(p => assert.strictEqual(p.firstStep, flow.FIRST_STEP[p.key]));
  const txt = report.textReport(m);
  const html = report.emailHtml(m);
  assert.ok(txt.indexOf('החוזקות שלך') < txt.indexOf('מפת ההתפתחות'));
  assert.ok(html.indexOf('החוזקות שלך') < html.indexOf('מפת ההתפתחות'));
  for (const p of m.priorities) {
    assert.ok(txt.includes(p.direction) && html.includes(p.direction.replace(/'/g, '&#39;')), p.key);
    assert.ok(txt.includes('צעד ראשון אפשרי: ' + p.firstStep));
  }
  const strengthsKeys = new Set(m.strengths.map(s => s.key));
  for (const [key, step] of Object.entries(flow.FIRST_STEP)) {
    if (!m.priorities.some(p => p.key === key)) assert.ok(!txt.includes(step), 'no first step outside the directions: ' + key);
  }
  assert.ok(strengthsKeys.size);
  assert.match(html, /^<!doctype html><html lang="he" dir="rtl">/);
  assert.ok(html.includes('תודה שעצרת להסתכל פנימה, נועה. הדוח שלך מוכן'));
});

test('the name in the email: letters only, so nothing a stranger types can become a link or a message', async () => {
  const { report } = await load();
  assert.strictEqual(report.cleanName('  נועה   כהן '), 'נועה כהן');
  assert.strictEqual(report.cleanName("O'Brien"), "O'Brien");
  for (const bad of ['http://evil.example', 'win $$$ at evil.com', '<b>x</b>', 'a'.repeat(31), 'בדיקה 123']) assert.strictEqual(report.cleanName(bad), '', bad);
});

test('"how to read the score": under the overall score on screen, in the email and in the text; the scores do not move', async () => {
  const { content, report, flow, scoring } = await load();
  const cases = [[0, 0], [1, 0], [2, 1], [3, 2], [4, 3]];          // all answers at v → overall 25v; 25 is still "טרם מבוסס"
  for (const [v, tierIdx] of cases) {
    const a = filled(content, { action: v });
    const m = report.buildReport(a, '');
    assert.strictEqual(m.overall.value, scoring.calculate(a).overall);
    assert.strictEqual(m.scoreGuide.tierLine, flow.SCORE_GUIDE.byTier[tierIdx]);
    const html = report.emailHtml(m), txt = report.textReport(m);
    for (const out of [html, txt]) {
      assert.ok(out.includes(flow.SCORE_GUIDE.title));
      assert.ok(out.indexOf(flow.SCORE_GUIDE.title) < out.indexOf('החוזקות שלך'));
    }
    assert.ok(txt.includes(m.scoreGuide.tierLine) && txt.includes(flow.SCORE_GUIDE.general));
  }
  // 50-55% lands on the "more than half the way" line or the "base" line, never a failing word
  const fifty = report.buildReport(filled(content, { action: 2, over: { q7: 3 } }), '');
  assert.ok(fifty.overall.value > 50 && fifty.overall.value <= 55);
  assert.strictEqual(fifty.scoreGuide.tierLine, flow.SCORE_GUIDE.byTier[2]);
  assert.ok(!/נכשל|כישלון|חלש/.test(flow.SCORE_GUIDE.byTier.join(' ').replace('"נכשל"', '')));
  const partial = report.buildReport(filled(content, { action: 3, over: { q11: 5 } }), '');
  assert.strictEqual(partial.scoreGuide.tierLine, null);
  assert.ok(report.textReport(partial).includes(flow.SCORE_GUIDE.general));
});
