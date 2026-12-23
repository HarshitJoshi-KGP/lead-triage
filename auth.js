// One admin password, kept in ADMIN_PASSWORD. Without it every admin route stays closed.
import crypto from 'node:crypto';

const COOKIE = 'lt_session', HOURS = 12, MIN_LENGTH = 12;
const MAX_FAILS = 5, WINDOW_MS = 15 * 60_000;

const same = (a, b) => { const h = v => crypto.createHash('sha256').update(String(v)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const readCookie = req => (req.headers.cookie || '').split(';').map(c => c.trim()).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);

export function createAuth(password = '', now = Date.now) {
  const enabled = password.length >= MIN_LENGTH;
  const key = enabled ? crypto.scryptSync(password, 'lead-triage-session', 32) : null; // a new password ends old sessions
  const sign = exp => crypto.createHmac('sha256', key).update(String(exp)).digest('base64url');
  const issue = () => { const exp = now() + HOURS * 3600_000; return `${exp}.${sign(exp)}`; };
  const valid = token => {
    if (!enabled || !token) return false;
    const [exp, sig] = token.split('.');
    return Boolean(sig) && same(sig, sign(exp)) && Number(exp) > now();
  };
  const isAdmin = req => valid(readCookie(req));

  const fails = new Map();
  const recentFails = ip => (fails.get(ip) || []).filter(t => now() - t < WINDOW_MS);
  const cookie = (req, value, seconds) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${req.secure ? '; Secure' : ''}`;

  return {
    enabled, isAdmin,
    requireAdmin(req, res, next) {
      res.set('cache-control', 'no-store');
      if (isAdmin(req)) return next();
      if (!enabled) return res.status(503).json({ error: `Admin access is off. Set ADMIN_PASSWORD (at least ${MIN_LENGTH} characters) on the server.` });
      res.status(401).json({ error: 'Sign in first' });
    },
    login(req, res) {
      if (!enabled) return res.status(503).json({ error: 'Admin access is off on this server' });
      const recent = recentFails(req.ip);
      if (recent.length >= MAX_FAILS) return res.status(429).json({ error: 'Too many wrong passwords. Try again in 15 minutes.' });
      if (typeof req.body?.password !== 'string' || !same(req.body.password, password)) {
        if (fails.size > 10_000) fails.clear();
        fails.set(req.ip, [...recent, now()]);
        return res.status(401).json({ error: 'Wrong password' });
      }
      fails.delete(req.ip);
      res.set('set-cookie', cookie(req, issue(), HOURS * 3600)).json({ admin: true });
    },
    logout(req, res) { res.set('set-cookie', cookie(req, '', 0)).json({ admin: false }); },
    me(req, res) { res.set('cache-control', 'no-store').json({ admin: isAdmin(req) }); },
  };
}
