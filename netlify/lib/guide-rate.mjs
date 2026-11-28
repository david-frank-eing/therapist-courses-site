// Calls per hour to the paid functions of the gift guide: 20 for one account, 200 for one network address
// (David, 28/11/2026). Kept in Netlify Blobs, not in the database. One small entry per call, holding nothing but a
// key; the address is kept only as a one-way code.
import { createHash, randomUUID } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const PER_HOUR = { user: 20, ip: 200 };
const HOUR = 3600 * 1000;

const netlifyStore = () => getStore({ name: 'guide-rate', consistency: 'strong' });
let storeFactory = netlifyStore;
export const setRateStore = (factory) => { storeFactory = factory || netlifyStore; };      // for the tests

// true when the call may go on. The entry is written before counting, so calls that run together see each other.
// When the store cannot be reached the call goes on: the database quotas still hold.
export async function allowCall({ userId, ip, salt, now = Date.now() }) {
  const hour = String(Math.floor(now / HOUR));
  const subjects = [['user', userId]];
  if (ip) subjects.push(['ip', createHash('sha256').update(String(salt) + ip).digest('hex').slice(0, 32)]);
  try {
    const store = storeFactory();
    const mine = [];
    let allowed = true;
    for (const [kind, id] of subjects) {
      const prefix = `${kind}/${id}/`;
      const key = `${prefix}${hour}/${randomUUID()}`;
      await store.set(key, '1');
      mine.push(key);
      const { blobs } = await store.list({ prefix });
      const current = blobs.filter((b) => b.key.startsWith(`${prefix}${hour}/`));
      // earlier hours are not needed any more
      await Promise.all(blobs.filter((b) => !b.key.startsWith(`${prefix}${hour}/`)).map((b) => store.delete(b.key)));
      if (current.length > PER_HOUR[kind]) { allowed = false; break; }
    }
    if (!allowed) await Promise.all(mine.map((k) => store.delete(k)));       // a refused call does not count
    return allowed;
  } catch (e) {
    console.error('[guide] hourly limit unavailable:', e && e.name);
    return true;
  }
}
