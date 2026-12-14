// MySQL (AWS RDS) connection, schema, RBAC seed data and first-admin bootstrap.
// The image classifier works without the database; blog/contact/admin need it.
const mysql = require('mysql2/promise');
const { hashPassword } = require('./auth');

const DB_NAME = process.env.DB_NAME || 'skin_app';
let pool = null;
let ready = false;
let lastError = null;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS roles (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(32) NOT NULL UNIQUE,
    description VARCHAR(255) NOT NULL DEFAULT ''
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS permissions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(64) NOT NULL UNIQUE,
    description VARCHAR(255) NOT NULL DEFAULT ''
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS role_permissions (
    role_id INT NOT NULL,
    permission_id INT NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(190) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role_id INT NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login_at DATETIME NULL,
    FOREIGN KEY (role_id) REFERENCES roles(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id CHAR(64) PRIMARY KEY,
    user_id INT NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS posts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(190) NOT NULL UNIQUE,
    title VARCHAR(200) NOT NULL,
    excerpt VARCHAR(300) NOT NULL DEFAULT '',
    body MEDIUMTEXT NOT NULL,
    status ENUM('draft','published') NOT NULL DEFAULT 'draft',
    author_id INT NOT NULL,
    published_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX (status, published_at),
    FOREIGN KEY (author_id) REFERENCES users(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS contact_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(190) NOT NULL,
    subject VARCHAR(150) NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX (is_read, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

// ---- RBAC: roles -> permissions ---------------------------------------------------------
const PERMISSIONS = {
  'posts.create': 'Write new blog posts (as drafts)',
  'posts.edit_own': 'Edit own blog posts',
  'posts.delete_own': 'Delete own blog posts',
  'posts.edit_any': "Edit anyone's blog posts",
  'posts.delete_any': "Delete anyone's blog posts",
  'posts.publish': 'Publish and unpublish blog posts',
  'messages.read': 'Read contact-form messages',
  'messages.delete': 'Delete contact-form messages',
  'users.manage': 'Create users, change roles, deactivate accounts',
};
const ROLES = {
  admin: { description: 'Full access, including user and role management', permissions: Object.keys(PERMISSIONS) },
  editor: {
    description: 'Manages all blog content and reads messages',
    permissions: ['posts.create', 'posts.edit_own', 'posts.delete_own', 'posts.edit_any', 'posts.delete_any', 'posts.publish', 'messages.read'],
  },
  author: {
    description: 'Writes and edits own drafts; an editor publishes them',
    permissions: ['posts.create', 'posts.edit_own', 'posts.delete_own'],
  },
};

const SEED_POSTS = [
  {
    slug: 'welcome-about-this-project',
    title: 'Welcome: about this project',
    excerpt: 'What this skin condition classifier is, who built it, and what it can and cannot do.',
    body: `This website is a course project by group GRP-A3 (Project 9): "A Comprehensive Multiclass Skin Disease Recognition from Dermatological Images Using Deep Learning".

## What it does
You upload a photo of skin, and a deep-learning model ranks 16 possible conditions, from acne and eczema to vitiligo and skin cancer, together with "normal skin".

## How it was built
We trained and compared six convolutional neural networks (InceptionV3, DenseNet121, NASNetMobile, Xception, ResNet50 and VGG16) on about 17,000 images, using the same stratified 80:10:10 train/validation/test split for each. DenseNet121 reached 89.5% accuracy on a balanced test set and is the model this site uses.

## What it cannot do
This is a research prototype, not a medical device. It can be wrong, especially on photos that look different from its training images. It must never replace a dermatologist.`,
  },
  {
    slug: 'how-the-classifier-works',
    title: 'How the classifier works',
    excerpt: 'From your photo to a ranked list of conditions: the steps behind every prediction.',
    body: `Each prediction goes through four steps on our server.

## 1. Reading the photo
The photo is decoded, rotated upright using its camera orientation data, and converted to RGB colour.

## 2. Resizing
It is resized to 224 x 224 pixels, the input size the network was trained on.

## 3. Running the network
The DenseNet121 network turns the pixels into 16 probabilities that add up to 100%. It runs on an ordinary CPU in about 30 milliseconds.

## 4. Showing the result
The page shows the most likely condition and the top five. A low top probability means the model is unsure.

Your photo is processed in memory and is never saved: see our privacy policy.`,
  },
];

function configured() {
  return Boolean(process.env.DB_HOST);
}

function connectionOptions(withDatabase) {
  const opts = {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    charset: 'utf8mb4',
    timezone: 'Z',
    connectTimeout: 10000,
  };
  if (withDatabase) opts.database = DB_NAME;
  // RDS: encrypt the connection and verify the AWS certificate.
  if (String(process.env.DB_SSL).toLowerCase() === 'true') opts.ssl = require('aws-ssl-profiles');
  return opts;
}

async function seed(conn) {
  for (const [code, description] of Object.entries(PERMISSIONS)) {
    await conn.query('INSERT INTO permissions (code, description) VALUES (?, ?) ON DUPLICATE KEY UPDATE description = VALUES(description)', [code, description]);
  }
  for (const [name, role] of Object.entries(ROLES)) {
    await conn.query('INSERT INTO roles (name, description) VALUES (?, ?) ON DUPLICATE KEY UPDATE description = VALUES(description)', [name, role.description]);
    const [[{ id: roleId }]] = await conn.query('SELECT id FROM roles WHERE name = ?', [name]);
    await conn.query('DELETE FROM role_permissions WHERE role_id = ?', [roleId]);
    await conn.query(
      `INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE code IN (?)`,
      [roleId, role.permissions]
    );
  }
}

// First start: create the admin from ADMIN_EMAIL / ADMIN_PASSWORD and a couple of example posts.
async function bootstrapAdmin(conn) {
  const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM users');
  if (n > 0) return;
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 8) {
    console.warn('[db] no users yet: set ADMIN_EMAIL and ADMIN_PASSWORD (8+ chars) in .env and restart to create the admin');
    return;
  }
  const [[{ id: roleId }]] = await conn.query("SELECT id FROM roles WHERE name = 'admin'");
  const [res] = await conn.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', [
    'Administrator',
    email,
    await hashPassword(password),
    roleId,
  ]);
  console.log(`[db] created admin user ${email}`);
  const [[{ p }]] = await conn.query('SELECT COUNT(*) AS p FROM posts');
  if (p === 0) {
    for (const post of SEED_POSTS) {
      await conn.query(
        "INSERT INTO posts (slug, title, excerpt, body, status, author_id, published_at) VALUES (?, ?, ?, ?, 'published', ?, UTC_TIMESTAMP())",
        [post.slug, post.title, post.excerpt, post.body, res.insertId]
      );
    }
  }
}

async function init() {
  if (!configured()) {
    lastError = 'DB_HOST is not set';
    console.warn('[db] DB_HOST not set: blog, contact and admin are disabled (the classifier still works)');
    return;
  }
  try {
    const admin = await mysql.createConnection(connectionOptions(false));
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await admin.end();

    pool = mysql.createPool({ ...connectionOptions(true), connectionLimit: 5, waitForConnections: true });
    // Store and compare every timestamp in UTC, whatever the database server's own time zone is.
    pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
    const conn = await pool.getConnection();
    try {
      for (const sql of SCHEMA) await conn.query(sql);
      await seed(conn);
      await bootstrapAdmin(conn);
    } finally {
      conn.release();
    }
    ready = true;
    lastError = null;
    console.log(`[db] connected to ${process.env.DB_HOST}/${DB_NAME}`);
  } catch (err) {
    lastError = err.code || err.message;
    console.error(`[db] connection failed (${lastError}); retrying in 30 s`);
    if (pool) await pool.end().catch(() => {});
    pool = null;
    setTimeout(init, 30_000).unref();
  }
}

function requireDb(_req, res, next) {
  if (ready) return next();
  res.status(503).json({ error: 'Database is not available. Check the DB_* settings and the server logs.' });
}

module.exports = {
  init,
  requireDb,
  query: (...args) => pool.query(...args),
  status: () => ({ configured: configured(), connected: ready, error: lastError }),
  ROLES,
  PERMISSIONS,
};
