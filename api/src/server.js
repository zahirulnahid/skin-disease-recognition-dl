require('dotenv').config();
const path = require('path');
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { ModelRegistry } = require('./model');
const db = require('./db');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const MODELS_DIR = path.resolve(process.env.MODELS_DIR || path.join(__dirname, '..', 'models'));
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 8;
const API_KEY = process.env.API_KEY || ''; // empty = no auth

const registry = new ModelRegistry(MODELS_DIR);
const MODELS = (process.env.MODELS || 'DenseNet121')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const DEFAULT_MODEL = process.env.DEFAULT_MODEL || MODELS[0];

const app = express();
app.set('trust proxy', 1); // behind nginx
// On plain http (e.g. http://<EC2-IP>/) the CSP rule "upgrade-insecure-requests" would make browsers load
// the CSS and JS over https, which does not exist there, so the page breaks. Only send it, and HSTS,
// when the site is served over HTTPS (COOKIE_SECURE=true).
const ON_HTTPS = process.env.COOKIE_SECURE === 'true';
app.use(
  helmet({
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: ON_HTTPS ? [] : null } },
    strictTransportSecurity: ON_HTTPS,
  })
);
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*' }));
app.set('etag', false); // API responses carry no ETag, so browsers never serve stale login state (304)
app.use(express.json({ limit: '200kb' }));
// API answers depend on who is logged in: never let the browser or a proxy cache them.
app.use(['/api', '/health'], (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
// General limit for every API call; predictions get their own, stricter limit below.
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));
const predictLimiter = rateLimit({
  windowMs: 60_000,
  limit: Number(process.env.RATE_LIMIT_PER_MIN) || 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    /^image\/(jpeg|png|webp|bmp|gif|tiff|heic|heif)$/.test(file.mimetype)
      ? cb(null, true)
      : cb(Object.assign(new Error('Only image files are allowed'), { status: 415 })),
});

function requireKey(req, res, next) {
  if (!API_KEY) return next();
  if (req.get('x-api-key') === API_KEY) return next();
  return res.status(401).json({ error: 'Invalid or missing x-api-key header' });
}

// Website: /, /blog, /contact, /privacy, /terms, /disclaimer, /admin ... (public/*.html)
// Pages are re-checked on every visit (a cheap 304 when unchanged), so updates reach visitors at once;
// CSS, JS and images are cached for 10 minutes.
app.use(
  express.static(PUBLIC_DIR, {
    maxAge: '10m',
    extensions: ['html'],
    setHeaders: (res, file) => {
      if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  })
);
app.get('/blog/:slug', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'post.html')));

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    models_loaded: [...registry.sessions.keys()],
    database: db.status(),
    uptime_s: Math.round(process.uptime()),
  });
});

// What the web page needs to know before it shows the upload form
app.get('/api/config', (_req, res) => {
  res.json({ api_key_required: Boolean(API_KEY), max_upload_mb: MAX_UPLOAD_MB, database: db.status().connected });
});

// Blog, contact form, login and admin area (MySQL / RDS)
app.use('/api', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));

app.get('/api/models', requireKey, (_req, res) => {
  res.json({ default: DEFAULT_MODEL, loaded: registry.list(), on_disk: registry.available() });
});

app.get('/api/classes', requireKey, (_req, res) => {
  res.json({ classes: registry.classNames });
});

// POST /api/predict   multipart/form-data, field "image"
//   ?model=ResNet50      one loaded model (default: DEFAULT_MODEL)
//   ?model=ensemble      average all loaded models
//   ?model=ResNet50,DenseNet121
//   ?top=5               number of ranked classes to return
app.post('/api/predict', predictLimiter, requireKey, upload.single('image'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Send the image as multipart field "image"' });

    const requested = String(req.query.model || DEFAULT_MODEL);
    const models = requested === 'ensemble' ? [...registry.sessions.keys()] : requested.split(',').map((s) => s.trim());
    const missing = models.filter((m) => !registry.has(m));
    if (missing.length) {
      return res.status(400).json({ error: `Model(s) not loaded: ${missing.join(', ')}`, loaded: [...registry.sessions.keys()] });
    }

    const result = await registry.predict(req.file.buffer, models, Number(req.query.top) || 5);
    res.json({
      ...result,
      disclaimer: 'Research prototype. Not a medical diagnosis - consult a dermatologist.',
    });
  } catch (err) {
    next(err);
  }
});

app.use((req, res) => {
  if (req.path.startsWith('/api/') || req.path === '/health') return res.status(404).json({ error: 'Not found' });
  res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html'));
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: err.message });
  }
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (/unsupported image format|Input buffer/i.test(err.message)) {
    return res.status(415).json({ error: 'Could not decode image' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

(async () => {
  try {
    await registry.load(MODELS);
  } catch (e) {
    console.error(`[startup] ${e.message}`);
    console.error(`Models on disk: ${registry.available().join(', ') || '(none)'} - run convert/convert_to_onnx.py first.`);
    process.exit(1);
  }
  db.init(); // connects in the background and retries; the classifier works meanwhile
  app.listen(PORT, HOST, () => console.log(`[server] listening on http://${HOST}:${PORT}  models=${MODELS.join(',')}`));
})();
