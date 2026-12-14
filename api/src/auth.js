// Password hashing (scrypt, built into Node), database-backed sessions and RBAC middleware.
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const SESSION_HOURS = Number(process.env.SESSION_HOURS) || 12;
const COOKIE = 'sid';

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const [alg, N, r, p, saltB64, hashB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(actual, expected);
}

// Used when the email does not exist, so a failed login takes the same time either way.
let dummyHash = null;
async function burnPasswordCheck(password) {
  dummyHash = dummyHash || (await hashPassword('not-a-real-password'));
  await verifyPassword(password, dummyHash);
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function setSessionCookie(res, token, maxAgeSec) {
  const secure = String(process.env.COOKIE_SECURE).toLowerCase() === 'true' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secure}`);
}

async function createSession(db, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
  await db.query('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR))', [
    sha256(token),
    userId,
    SESSION_HOURS,
  ]);
  setSessionCookie(res, token, SESSION_HOURS * 3600);
}

async function destroySession(db, req, res) {
  const token = readCookie(req, COOKIE);
  if (token) await db.query('DELETE FROM sessions WHERE id = ?', [sha256(token)]);
  setSessionCookie(res, '', 0);
}

// Attaches req.user = { id, name, email, role, permissions:Set } when the session cookie is valid.
function loadUser(db) {
  return async (req, _res, next) => {
    req.user = null;
    const token = readCookie(req, COOKIE);
    if (!token) return next();
    try {
      const [rows] = await db.query(
        `SELECT u.id, u.name, u.email, r.name AS role, p.code
           FROM sessions s
           JOIN users u ON u.id = s.user_id AND u.is_active = 1
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN role_permissions rp ON rp.role_id = r.id
           LEFT JOIN permissions p ON p.id = rp.permission_id
          WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP()`,
        [sha256(token)]
      );
      if (rows.length) {
        const { id, name, email, role } = rows[0];
        req.user = { id, name, email, role, permissions: new Set(rows.map((r) => r.code).filter(Boolean)) };
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  res.status(401).json({ error: 'Please log in' });
}

// Passes if the user has ANY of the listed permissions.
function requirePermission(...codes) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please log in' });
    if (codes.some((c) => req.user.permissions.has(c))) return next();
    res.status(403).json({ error: `Your role (${req.user.role}) is not allowed to do this` });
  };
}

const can = (user, code) => Boolean(user && user.permissions.has(code));

// Blocks state-changing requests coming from other websites (CSRF), on top of SameSite cookies.
function sameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  try {
    if (new URL(origin).host === req.get('host')) return next();
  } catch {
    /* invalid origin header */
  }
  res.status(403).json({ error: 'Cross-site request blocked' });
}

module.exports = {
  hashPassword,
  verifyPassword,
  burnPasswordCheck,
  createSession,
  destroySession,
  loadUser,
  requireAuth,
  requirePermission,
  can,
  sameOrigin,
};
