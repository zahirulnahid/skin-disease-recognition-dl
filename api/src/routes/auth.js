// Login / logout / current user / change own password.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const auth = require('../auth');
const { text, email, asyncRoute, HttpError } = require('./util');

const router = express.Router();
router.use(db.requireDb, auth.sameOrigin, auth.loadUser(db));

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
});

router.post(
  '/login',
  loginLimiter,
  asyncRoute(async (req, res) => {
    const mail = email(req.body?.email);
    const password = text(req.body?.password, 'Password', { max: 200 });
    const [[user]] = await db.query('SELECT id, password_hash, is_active FROM users WHERE email = ?', [mail]);
    if (!user) {
      await auth.burnPasswordCheck(password);
      throw new HttpError(401, 'Wrong email or password');
    }
    if (!(await auth.verifyPassword(password, user.password_hash)) || !user.is_active) {
      throw new HttpError(401, 'Wrong email or password');
    }
    await auth.createSession(db, res, user.id);
    await db.query('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
    res.json({ ok: true });
  })
);

router.post(
  '/logout',
  asyncRoute(async (req, res) => {
    await auth.destroySession(db, req, res);
    res.json({ ok: true });
  })
);

router.get('/me', auth.requireAuth, (req, res) => {
  const { id, name, email: mail, role, permissions } = req.user;
  res.json({ user: { id, name, email: mail, role, permissions: [...permissions].sort() } });
});

router.post(
  '/password',
  auth.requireAuth,
  asyncRoute(async (req, res) => {
    const current = text(req.body?.current_password, 'Current password', { max: 200 });
    const next = text(req.body?.new_password, 'New password', { min: 8, max: 200 });
    const [[row]] = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (!(await auth.verifyPassword(current, row.password_hash))) throw new HttpError(400, 'Current password is wrong');
    await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await auth.hashPassword(next), req.user.id]);
    // Sign out every other session of this user.
    await db.query('DELETE FROM sessions WHERE user_id = ?', [req.user.id]);
    await auth.createSession(db, res, req.user.id);
    res.json({ ok: true });
  })
);

module.exports = router;
