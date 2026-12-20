// /api/pilot/assessment/stats: aggregate statistics of the "מדד הקליניקה שלי" pilot, for the site's admin only
// (the account whose email is ADMIN_EMAIL, checked here on the server, the same rule as admin-users).
// GET, Header: Authorization: Bearer <supabase jwt>
// Only counts and averages. Nothing in the store can show one participant, and small groups are hidden here too:
// below MIN_TOTAL completions only the totals are shown, and any count of 1-2 is shown as "fewer than 3".
import { D, Q, styles } from '../../src/clinic-index/content.js';
import { tier } from '../../src/clinic-index/scoring.js';
import { json, refuse, statsStore, opsStore, counts, cleanup } from '../lib/pilot-assessment.mjs';

export const config = { path: '/api/pilot/assessment/stats' };

export const MIN_TOTAL = 5;   // fewer completions than this: totals only
export const MIN_CELL = 3;    // a count below this is not shown
export const MIN_MEAN = 5;    // an average needs at least this many

export default async function handler(req, context) {
  if (req.method !== 'GET') return refuse('method');
  const who = await adminEmail(req);
  if (!who) return refuse('unauthorized');
  if (who !== String(process.env.ADMIN_EMAIL || '').toLowerCase() || !process.env.ADMIN_EMAIL) return refuse('not_admin');
  try {
    const c = await counts(statsStore(context));
    cleanup(opsStore(context)).catch(() => {});
    return json(200, { ok: true, ...summarize(c) });
  } catch (e) {
    console.error('[pilot-assessment] stats failed:', e && e.name);
    return refuse('error');
  }
}

async function adminEmail(req) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  const jwt = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!url || !key || !jwt) return null;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: 'Bearer ' + jwt } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id && typeof u.email === 'string' ? u.email.toLowerCase() : null;
  } catch { return null; }
}

const cell = (n) => (n >= MIN_CELL ? n : n > 0 ? null : 0);    // null = "fewer than 3"
const round1 = (x) => Math.round(x * 10) / 10;

export function summarize(c) {
  const n = (k) => c[k] || 0;
  const done = n('done');
  const out = {
    completions: done,
    starts: n('start'),
    mail: { sent: n('mail/sent'), failed: n('mail/failed'), testMode: n('mail/test_mode') },
    minTotal: MIN_TOTAL, minCell: MIN_CELL, minMean: MIN_MEAN,
    detailed: done >= MIN_TOTAL,
  };
  if (!out.detailed) return out;

  // overall: kept as the sum of 16 answers (0-64)
  let on = 0, osum = 0;
  for (let s = 0; s <= 64; s++) { on += n(`overall/${s}`); osum += n(`overall/${s}`) * s * 100 / 64; }
  out.overall = { measured: on, notMeasured: cell(n('overall/na')), mean: on >= MIN_MEAN ? round1(osum / on) : null };
  if (out.overall.mean !== null) out.overall.tier = tier(out.overall.mean);

  out.domains = D.map((d) => {
    let m = 0, sum = 0, cm = 0, csum = 0;
    for (let s = 0; s <= 8; s++) { m += n(`dom/${d.key}/${s}`); sum += n(`dom/${d.key}/${s}`) * s * 100 / 8; }
    for (let s = 0; s <= 4; s++) { cm += n(`conf/${d.key}/${s}`); csum += n(`conf/${d.key}/${s}`) * s * 25; }
    return {
      key: d.key, name: d.name,
      measured: m, notMeasured: cell(n(`dom/${d.key}/na`)),
      mean: m >= MIN_MEAN ? round1(sum / m) : null,
      confidenceMean: cm >= MIN_MEAN ? round1(csum / cm) : null,
      gaps: cell(n(`gap/${d.key}`)),
      strength: cell(n(`strength/${d.key}`)),
      direction: cell(n(`priority/${d.key}`)),
    };
  });

  out.tendencies = {
    none: cell(n('dominant/none')), one: cell(n('dominant/one')), two: cell(n('dominant/two')),
    byStyle: Object.keys(styles).map(k => ({ key: k, name: styles[k].name, count: cell(n(`style/${k}`)) })),
  };

  out.profile = Q.filter(q => q.section === 'profile').map(q => ({
    id: q.id, title: q.title, multi: !!q.multi, answered: cell(n(`p/${q.id}/n`)),
    options: q.options.map((label, i) => ({ label, count: cell(n(`p/${q.id}/${i}`)) })),
  }));
  return out;
}
