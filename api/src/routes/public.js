// Public, no-login endpoints: read the blog and send a contact message.
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { text, email, asyncRoute, HttpError } = require('./util');

const router = express.Router();
// requireDb is added per route: this router is mounted at /api, so router.use() would also
// block /api/predict whenever the database is down.

const PAGE_SIZE = 10;

// GET /api/posts?page=1  -> published posts, newest first
router.get(
  '/posts',
  db.requireDb,
  asyncRoute(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const [[{ total }]] = await db.query("SELECT COUNT(*) AS total FROM posts WHERE status = 'published'");
    const [posts] = await db.query(
      `SELECT p.slug, p.title, p.excerpt, p.published_at, u.name AS author
         FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.status = 'published'
        ORDER BY p.published_at DESC
        LIMIT ? OFFSET ?`,
      [PAGE_SIZE, (page - 1) * PAGE_SIZE]
    );
    res.json({ posts, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total });
  })
);

// GET /api/posts/:slug -> one published post
router.get(
  '/posts/:slug',
  db.requireDb,
  asyncRoute(async (req, res) => {
    const [[post]] = await db.query(
      `SELECT p.slug, p.title, p.excerpt, p.body, p.published_at, p.updated_at, u.name AS author
         FROM posts p JOIN users u ON u.id = p.author_id
        WHERE p.slug = ? AND p.status = 'published'`,
      [String(req.params.slug)]
    );
    if (!post) throw new HttpError(404, 'Post not found');
    res.json({ post });
  })
);

// POST /api/contact {name, email, subject?, message, website(honeypot)}
router.post(
  '/contact',
  db.requireDb,
  rateLimit({ windowMs: 10 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please try again later.' } }),
  asyncRoute(async (req, res) => {
    const b = req.body || {};
    if (b.website) return res.status(201).json({ ok: true }); // honeypot field filled = bot; pretend success
    const row = [
      text(b.name, 'Name', { max: 100 }),
      email(b.email),
      text(b.subject, 'Subject', { max: 150, optional: true }),
      text(b.message, 'Message', { min: 10, max: 5000 }),
    ];
    await db.query('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)', row);
    res.status(201).json({ ok: true });
  })
);

module.exports = router;
