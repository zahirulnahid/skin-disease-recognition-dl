require('dotenv').config();
const path = require('path');
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { ModelRegistry } = require('./model');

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
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*' }));
app.use(express.json());
app.use(
  '/api/',
  rateLimit({ windowMs: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MIN) || 30, standardHeaders: true, legacyHeaders: false })
);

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

// Web UI (public/index.html) served from the same origin as the API.
app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', models_loaded: [...registry.sessions.keys()], uptime_s: Math.round(process.uptime()) });
});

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
app.post('/api/predict', requireKey, upload.single('image'), async (req, res, next) => {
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

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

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
  app.listen(PORT, HOST, () => console.log(`[server] listening on http://${HOST}:${PORT}  models=${MODELS.join(',')}`));
})();
