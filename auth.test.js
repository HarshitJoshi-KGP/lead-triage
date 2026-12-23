// npm test. Runs the real middleware on a local port; no database or network needed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { createAuth } from './auth.js';

const PASSWORD = 'correct horse battery';
async function serve(t, password, now) {
  const auth = createAuth(password, now), app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post('/api/login', auth.login); app.post('/api/logout', auth.logout); app.get('/api/me', auth.me);
  app.use('/api', auth.requireAdmin);
  app.get('/api/leads', (_, res) => res.json(['secret']));
  const s = app.listen(0); await new Promise(r => s.once('listening', r)); t.after(() => s.close());
  const base = `http://127.0.0.1:${s.address().port}`;
  const call = (path, o = {}) => fetch(base + path, o);
  const login = (pw, headers = {}) => call('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ password: pw }) });
  return { call, login };
}
const session = r => r.headers.get('set-cookie').split(';')[0];

test('auth: leads are closed until the right password is given', async t => {
  const { call, login } = await serve(t, PASSWORD);
  assert.equal((await call('/api/leads')).status, 401);
  assert.equal((await call('/API/Leads')).status, 401);
  assert.equal((await login('wrong')).status, 401);
  assert.equal((await login({ $ne: null })).status, 401);
  const cookie = session(await login(PASSWORD));
  const r = await call('/api/leads', { headers: { cookie } });
  assert.deepEqual([r.status, await r.json()], [200, ['secret']]);
});
test('auth: with no password or a short one, admin stays closed', async t => {
  for (const pw of [undefined, '', 'short']) {
    const { call, login } = await serve(t, pw);
    assert.equal((await call('/api/leads')).status, 503);
    assert.equal((await login(pw ?? '')).status, 503);
  }
});
test('auth: a changed, invented or expired session is refused', async t => {
  let clock = Date.now();
  const { call, login } = await serve(t, PASSWORD, () => clock);
  const cookie = session(await login(PASSWORD)), get = c => call('/api/leads', { headers: { cookie: c } });
  const [exp, sig] = cookie.split('=')[1].split('.');
  assert.equal((await get(`lt_session=${Number(exp) + 1}.${sig}`)).status, 401);
  assert.equal((await get(`lt_session=${exp}`)).status, 401);
  assert.equal((await get('lt_session=.')).status, 401);
  assert.equal((await get(cookie)).status, 200);
  clock += 12 * 3600_000 + 1;
  assert.equal((await get(cookie)).status, 401);
});
test('auth: five wrong passwords lock that visitor out for 15 minutes', async t => {
  let clock = Date.now();
  const { login } = await serve(t, PASSWORD, () => clock);
  for (let i = 0; i < 5; i++) assert.equal((await login('guess')).status, 401);
  assert.equal((await login(PASSWORD)).status, 429);
  clock += 15 * 60_000 + 1;
  assert.equal((await login(PASSWORD)).status, 200);
});
test('auth: the cookie is hidden from scripts, same-site, and secure over https', async t => {
  const { login } = await serve(t, PASSWORD);
  assert.match((await login(PASSWORD)).headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.match((await login(PASSWORD, { 'x-forwarded-proto': 'https' })).headers.get('set-cookie'), /; Secure/);
});
