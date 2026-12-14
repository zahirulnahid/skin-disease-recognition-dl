// Logged-in area. Every route checks a permission from the user's role (RBAC).
const express = require('express');
const db = require('../db');
const auth = require('../auth');
const { text, email, id, asyncRoute, slugify, HttpError } = require('./util');

const router = express.Router();
router.use(db.requireDb, auth.sameOrigin, auth.loadUser(db), auth.requireAuth);

const ANY_POST_PERM = ['posts.create', 'posts.edit_own', 'posts.edit_any'];

async function uniqueSlug(base, exceptId = 0) {
  let slug = base;
  for (let i = 2; ; i++) {
    const [[row]] = await db.query('SELECT id FROM posts WHERE slug = ? AND id <> ?', [slug, exceptId]);
    if (!row) return slug;
    slug = `${base}-${i}`;
  }
}

function excerptFrom(body) {
  const plain = body.replace(/^#+\s*/gm, '').replace(/\s+/g, ' ').trim();
  return plain.length > 200 ? `${plain.slice(0, 197)}...` : plain;
}

async function loadPost(postId) {
  const [[post]] = await db.query(
    `SELECT p.id, p.slug, p.title, p.excerpt, p.body, p.status, p.author_id, u.name AS author,
            p.published_at, p.created_at, p.updated_at
       FROM posts p JOIN users u ON u.id = p.author_id WHERE p.id = ?`,
    [postId]
  );
  if (!post) throw new HttpError(404, 'Post not found');
  return post;
}

function assertCanEdit(user, post) {
  if (auth.can(user, 'posts.edit_any')) return;
  if (auth.can(user, 'posts.edit_own') && post.author_id === user.id) return;
  throw new HttpError(403, 'You can only edit your own posts');
}

// ---------------------------------------------------------------- posts
router.get(
  '/posts',
  auth.requirePermission(...ANY_POST_PERM),
  asyncRoute(async (req, res) => {
    const seeAll = auth.can(req.user, 'posts.edit_any');
    const [posts] = await db.query(
      `SELECT p.id, p.slug, p.title, p.status, p.author_id, u.name AS author, p.published_at, p.updated_at
         FROM posts p JOIN users u ON u.id = p.author_id
        ${seeAll ? '' : 'WHERE p.author_id = ?'}
        ORDER BY p.updated_at DESC`,
      seeAll ? [] : [req.user.id]
    );
    res.json({ posts });
  })
);

router.get(
  '/posts/:id',
  auth.requirePermission(...ANY_POST_PERM),
  asyncRoute(async (req, res) => {
    const post = await loadPost(id(req.params.id));
    assertCanEdit(req.user, post);
    res.json({ post });
  })
);

router.post(
  '/posts',
  auth.requirePermission('posts.create'),
  asyncRoute(async (req, res) => {
    const b = req.body || {};
    const title = text(b.title, 'Title', { min: 3, max: 200 });
    const body = text(b.body, 'Body', { min: 10, max: 100000 });
    const excerpt = text(b.excerpt, 'Excerpt', { max: 300, optional: true }) || excerptFrom(body);
    const publish = b.status === 'published';
    if (publish && !auth.can(req.user, 'posts.publish')) throw new HttpError(403, 'Your role cannot publish. Save as draft and ask an editor.');
    const slug = await uniqueSlug(slugify(title));
    const [r] = await db.query(
      `INSERT INTO posts (slug, title, excerpt, body, status, author_id, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ${publish ? 'UTC_TIMESTAMP()' : 'NULL'})`,
      [slug, title, excerpt, body, publish ? 'published' : 'draft', req.user.id]
    );
    res.status(201).json({ post: await loadPost(r.insertId) });
  })
);

router.put(
  '/posts/:id',
  auth.requirePermission('posts.edit_own', 'posts.edit_any'),
  asyncRoute(async (req, res) => {
    const post = await loadPost(id(req.params.id));
    assertCanEdit(req.user, post);
    const b = req.body || {};
    const title = text(b.title, 'Title', { min: 3, max: 200 });
    const body = text(b.body, 'Body', { min: 10, max: 100000 });
    const excerpt = text(b.excerpt, 'Excerpt', { max: 300, optional: true }) || excerptFrom(body);
    const status = b.status === 'published' ? 'published' : 'draft';
    if (status !== post.status && !auth.can(req.user, 'posts.publish')) {
      throw new HttpError(403, 'Your role cannot publish or unpublish posts');
    }
    const slug = title === post.title ? post.slug : await uniqueSlug(slugify(title), post.id);
    await db.query(
      `UPDATE posts SET slug = ?, title = ?, excerpt = ?, body = ?, status = ?,
              published_at = CASE WHEN ? = 'published' THEN COALESCE(published_at, UTC_TIMESTAMP()) ELSE NULL END
        WHERE id = ?`,
      [slug, title, excerpt, body, status, status, post.id]
    );
    res.json({ post: await loadPost(post.id) });
  })
);

router.delete(
  '/posts/:id',
  auth.requirePermission('posts.delete_own', 'posts.delete_any'),
  asyncRoute(async (req, res) => {
    const post = await loadPost(id(req.params.id));
    const own = post.author_id === req.user.id;
    if (!auth.can(req.user, 'posts.delete_any') && !(own && auth.can(req.user, 'posts.delete_own'))) {
      throw new HttpError(403, 'You can only delete your own posts');
    }
    await db.query('DELETE FROM posts WHERE id = ?', [post.id]);
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------- contact messages
router.get(
  '/messages',
  auth.requirePermission('messages.read'),
  asyncRoute(async (_req, res) => {
    const [messages] = await db.query('SELECT id, name, email, subject, message, is_read, created_at FROM contact_messages ORDER BY created_at DESC LIMIT 200');
    res.json({ messages });
  })
);

router.patch(
  '/messages/:id',
  auth.requirePermission('messages.read'),
  asyncRoute(async (req, res) => {
    await db.query('UPDATE contact_messages SET is_read = ? WHERE id = ?', [req.body?.is_read ? 1 : 0, id(req.params.id)]);
    res.json({ ok: true });
  })
);

router.delete(
  '/messages/:id',
  auth.requirePermission('messages.delete'),
  asyncRoute(async (req, res) => {
    await db.query('DELETE FROM contact_messages WHERE id = ?', [id(req.params.id)]);
    res.json({ ok: true });
  })
);

// ---------------------------------------------------------------- users & roles (admin)
router.get(
  '/roles',
  auth.requirePermission('users.manage'),
  asyncRoute(async (_req, res) => {
    const [rows] = await db.query(
      `SELECT r.name, r.description, p.code
         FROM roles r
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
        ORDER BY r.id, p.code`
    );
    const roles = [];
    for (const r of rows) {
      let role = roles.find((x) => x.name === r.name);
      if (!role) roles.push((role = { name: r.name, description: r.description, permissions: [] }));
      if (r.code) role.permissions.push(r.code);
    }
    const [permissions] = await db.query('SELECT code, description FROM permissions ORDER BY code');
    res.json({ roles, permissions });
  })
);

router.get(
  '/users',
  auth.requirePermission('users.manage'),
  asyncRoute(async (_req, res) => {
    const [users] = await db.query(
      `SELECT u.id, u.name, u.email, r.name AS role, u.is_active, u.created_at, u.last_login_at
         FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.created_at`
    );
    res.json({ users });
  })
);

async function roleId(name) {
  const [[row]] = await db.query('SELECT id FROM roles WHERE name = ?', [String(name || '')]);
  if (!row) throw new HttpError(400, 'Unknown role');
  return row.id;
}

router.post(
  '/users',
  auth.requirePermission('users.manage'),
  asyncRoute(async (req, res) => {
    const b = req.body || {};
    const name = text(b.name, 'Name', { max: 100 });
    const mail = email(b.email);
    const password = text(b.password, 'Password', { min: 8, max: 200 });
    const rid = await roleId(b.role);
    try {
      await db.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', [name, mail, await auth.hashPassword(password), rid]);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'A user with this email already exists');
      throw err;
    }
    res.status(201).json({ ok: true });
  })
);

// PATCH /users/:id {role?, is_active?, password?}
router.patch(
  '/users/:id',
  auth.requirePermission('users.manage'),
  asyncRoute(async (req, res) => {
    const uid = id(req.params.id);
    const b = req.body || {};
    const [[target]] = await db.query('SELECT u.id, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [uid]);
    if (!target) throw new HttpError(404, 'User not found');

    if (uid === req.user.id && ((b.role && b.role !== target.role) || b.is_active === false)) {
      throw new HttpError(400, 'You cannot change your own role or deactivate yourself');
    }
    const removingAdmin = target.role === 'admin' && ((b.role && b.role !== 'admin') || b.is_active === false);
    if (removingAdmin) {
      const [[{ n }]] = await db.query("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' AND u.is_active = 1");
      if (n <= 1) throw new HttpError(400, 'There must always be at least one active admin');
    }

    if (b.role) await db.query('UPDATE users SET role_id = ? WHERE id = ?', [await roleId(b.role), uid]);
    if (typeof b.is_active === 'boolean') {
      await db.query('UPDATE users SET is_active = ? WHERE id = ?', [b.is_active ? 1 : 0, uid]);
      if (!b.is_active) await db.query('DELETE FROM sessions WHERE user_id = ?', [uid]);
    }
    if (b.password) {
      const pw = text(b.password, 'Password', { min: 8, max: 200 });
      await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [await auth.hashPassword(pw), uid]);
      await db.query('DELETE FROM sessions WHERE user_id = ?', [uid]);
    }
    res.json({ ok: true });
  })
);

// Dashboard counters
router.get(
  '/stats',
  asyncRoute(async (req, res) => {
    const [[posts]] = await db.query("SELECT SUM(status = 'published') AS published, SUM(status = 'draft') AS drafts FROM posts");
    const out = { published: Number(posts.published) || 0, drafts: Number(posts.drafts) || 0 };
    if (auth.can(req.user, 'messages.read')) {
      const [[m]] = await db.query('SELECT COUNT(*) AS total, SUM(is_read = 0) AS unread FROM contact_messages');
      out.messages = Number(m.total) || 0;
      out.unread = Number(m.unread) || 0;
    }
    if (auth.can(req.user, 'users.manage')) {
      const [[u]] = await db.query('SELECT COUNT(*) AS n FROM users WHERE is_active = 1');
      out.users = u.n;
    }
    res.json(out);
  })
);

module.exports = router;
