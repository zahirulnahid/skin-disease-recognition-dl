const fs = require('fs');
const path = require('path');
const ort = require('onnxruntime-node');
const sharp = require('sharp');

const IMG_SIZE = 224;

// Same maths as TensorFlow ResizeBilinear with half_pixel_centers=True, antialias=False.
function tfBilinearResize(src, inW, inH, outW, outH) {
  const out = new Float32Array(outW * outH * 3);
  const sy = inH / outH;
  const sx = inW / outW;
  const xs = new Array(outW);
  for (let x = 0; x < outW; x++) {
    const fx = Math.max(0, (x + 0.5) * sx - 0.5);
    const x0 = Math.min(Math.floor(fx), inW - 1);
    xs[x] = [x0 * 3, Math.min(x0 + 1, inW - 1) * 3, fx - x0];
  }
  let o = 0;
  for (let y = 0; y < outH; y++) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5);
    const y0 = Math.min(Math.floor(fy), inH - 1);
    const dy = fy - y0;
    const r0 = y0 * inW * 3;
    const r1 = Math.min(y0 + 1, inH - 1) * inW * 3;
    for (let x = 0; x < outW; x++) {
      const [c0, c1, dx] = xs[x];
      for (let c = 0; c < 3; c++) {
        const top = src[r0 + c0 + c] + (src[r0 + c1 + c] - src[r0 + c0 + c]) * dx;
        const bot = src[r1 + c0 + c] + (src[r1 + c1 + c] - src[r1 + c0 + c]) * dx;
        out[o++] = top + (bot - top) * dy;
      }
    }
  }
  return out;
}

class ModelRegistry {
  constructor(modelsDir) {
    this.modelsDir = modelsDir;
    this.sessions = new Map(); // name -> InferenceSession
    this.classNames = JSON.parse(fs.readFileSync(path.join(modelsDir, 'class_names.json'), 'utf8'));
    const metricsPath = path.join(modelsDir, 'metrics.json');
    this.metrics = fs.existsSync(metricsPath) ? JSON.parse(fs.readFileSync(metricsPath, 'utf8')) : {};
  }

  available() {
    return fs
      .readdirSync(this.modelsDir)
      .filter((f) => f.endsWith('.onnx'))
      .map((f) => f.replace(/\.onnx$/, ''));
  }

  async load(names) {
    for (const name of names) {
      const file = path.join(this.modelsDir, `${name}.onnx`);
      if (!fs.existsSync(file)) throw new Error(`Model file not found: ${file}`);
      const t0 = Date.now();
      const session = await ort.InferenceSession.create(file, {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
        intraOpNumThreads: Number(process.env.ORT_THREADS) || 0, // 0 = use all cores
      });
      this.sessions.set(name, session);
      console.log(`[model] loaded ${name} in ${Date.now() - t0} ms`);
    }
  }

  list() {
    return [...this.sessions.keys()].map((name) => ({ name, metrics: this.metrics[name] || null }));
  }

  has(name) {
    return this.sessions.has(name);
  }

  // Image buffer -> Float32 NHWC tensor [1,224,224,3] with raw 0-255 RGB values.
  // Model-specific normalisation is baked into each ONNX graph, exactly like training.
  // sharp only decodes; the resize is done in JS to reproduce tf.image.resize(..., 'bilinear')
  // (half-pixel centres, no antialias) used by the training tf.data pipeline. sharp's own
  // resize antialiases, which shifts predictions noticeably on large inputs.
  static async toTensor(buffer) {
    const { data, info } = await sharp(buffer, { limitInputPixels: 50e6 })
      .rotate() // honour EXIF orientation (phone photos)
      .removeAlpha()
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== 3) throw new Error(`Expected 3 channels, got ${info.channels}`);
    const out = tfBilinearResize(data, info.width, info.height, IMG_SIZE, IMG_SIZE);
    return new ort.Tensor('float32', out, [1, IMG_SIZE, IMG_SIZE, 3]);
  }

  async runOne(name, tensor) {
    const session = this.sessions.get(name);
    const out = await session.run({ [session.inputNames[0]]: tensor });
    return Array.from(out[session.outputNames[0]].data);
  }

  // models: array of loaded model names. More than one = average the probabilities (ensemble).
  async predict(buffer, models, topK = 5) {
    const tensor = await ModelRegistry.toTensor(buffer);
    const t0 = Date.now();
    const all = [];
    for (const m of models) all.push(await this.runOne(m, tensor));
    const probs = this.classNames.map((_, i) => all.reduce((s, p) => s + p[i], 0) / all.length);

    const ranked = probs
      .map((p, i) => ({ label: this.classNames[i], class_id: i, probability: Number(p.toFixed(6)) }))
      .sort((a, b) => b.probability - a.probability);

    return {
      models,
      prediction: ranked[0],
      top: ranked.slice(0, Math.max(1, Math.min(topK, ranked.length))),
      inference_ms: Date.now() - t0,
    };
  }
}

module.exports = { ModelRegistry };
