# Skin Disease Classification API (Node.js + ONNX)

> **The main, up-to-date documentation is the [project README](../README.md).** It covers the website (blog,
> policy pages, contact form, staff area with RBAC), the MySQL / AWS RDS database, the full API reference and
> configuration. AWS setup: [docs/aws-free-tier-guide.md](../docs/aws-free-tier-guide.md). This file covers
> only the model conversion and the classifier API.

REST API that serves the trained models (ResNet50, DenseNet121, Xception, InceptionV3,
NASNetMobile, VGG16) for the 16 skin classes in `models/class_names.json`.

The models are converted from Keras to ONNX once, on your PC, and served with
`onnxruntime-node`. This avoids running TensorFlow on the 1 GB RAM AWS free-tier instance.

| Model        | Balanced test acc. | Macro F1 |
|--------------|-------------------:|---------:|
| ResNet50     | 89.9 %             | 0.898    |
| DenseNet121  | 89.5 %             | 0.895    |
| Xception     | 88.0 %             | 0.880    |
| InceptionV3  | 84.2 %             | 0.839    |
| NASNetMobile | 84.2 %             | 0.840    |
| VGG16        | (no report)        |          |

> Research prototype. Not a medical device.

---

## 1. Convert models (once, on your PC)

```bash
cd api
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/mac: source .venv/bin/activate)
pip install -r convert/requirements.txt
python convert/convert_to_onnx.py              # DenseNet121 only (default: ~30 MB, lightest)
python convert/convert_to_onnx.py --models DenseNet121 ResNet50   # or --models all
```

This reads `../training/keras_models/<Model>_best.keras` and writes `models/<Model>.onnx` plus `models/metrics.json`.
It also checks that ONNX and Keras outputs match.

Commit the `.onnx` files. The original `.keras` files are git-ignored because GitHub
rejects files over 100 MB.

## 2. Run locally

```bash
cd api
npm install
cp .env.example .env            # edit MODELS=ResNet50,DenseNet121 etc.
npm start
```

## 3. Deploy to AWS EC2 (free tier, no Docker)

1. **Launch an instance.** EC2 → Launch instance → **Amazon Linux 2023** (default) or **Ubuntu 24.04**, type **t3.micro**
   (or t2.micro / t4g.micro, whichever is marked "Free tier eligible"), with 20–30 GB of gp3 storage.
2. **Security group.** Allow inbound **SSH (22)** from *My IP* and **HTTP (80)** from anywhere.
3. **SSH in and run:**

```bash
ssh -i your-key.pem ec2-user@<EC2_PUBLIC_IP>     # Ubuntu: ubuntu@...
sudo dnf install -y git                          # Ubuntu: sudo apt install -y git
git clone https://github.com/zahirulnahid/skin-disease-recognition-dl.git skin-cancer
cd skin-cancer/api
bash deploy/setup-ec2.sh
```

The script:
- adds 1 GB of swap,
- installs Node 22 and nginx,
- runs `npm ci`,
- creates `.env` with a random `API_KEY`,
- registers a `systemd` service (`skin-api`) and puts nginx in front on port 80.

**Update after new commits:**
```bash
cd ~/skin-cancer && git pull && cd api && bash deploy/setup-ec2.sh
```

**Useful commands:**
```bash
sudo systemctl status skin-api
sudo journalctl -u skin-api -f
nano ~/skin-cancer/api/.env && sudo systemctl restart skin-api
```

**Free-tier tips:**
- DenseNet121 alone needs about 150–250 MB of RAM. Add `ResNet50` to `MODELS` only if you want the extra 0.4 % accuracy.
- Stop the instance when you aren't using it.
- Set a billing alarm under Billing → Budgets.

## 4. Web page

Open `http://localhost:3000/` locally, or `http://<EC2_PUBLIC_IP>/` on AWS. Pick or drag in a photo and press **Analyse image**. If the server has an `API_KEY`, enter it once; the browser remembers it. The page is plain HTML/CSS/JS in `public/`, served by the same Node server.

## 5. API

All `/api/*` routes need the header `x-api-key: <API_KEY>`. If `API_KEY` is empty in
`.env`, no key is needed.

| Method | Path            | Description |
|--------|-----------------|-------------|
| GET    | `/health`       | Liveness check and loaded models |
| GET    | `/api/models`   | Loaded models with test metrics |
| GET    | `/api/classes`  | The 16 class labels |
| POST   | `/api/predict`  | Classify an image (multipart field `image`) |

`/api/predict` query parameters:
- `model`: `DenseNet121` (default is `DEFAULT_MODEL`), `ensemble` (average of all loaded models), or `ResNet50,DenseNet121`
- `top`: number of ranked classes to return (default 5)

```bash
curl -X POST "http://<EC2_PUBLIC_IP>/api/predict?top=3" \
  -H "x-api-key: <API_KEY>" \
  -F "image=@lesion.jpg"
```

```json
{
  "models": ["DenseNet121"],
  "prediction": { "label": "acne", "class_id": 9, "probability": 0.93 },
  "top": [ ... ],
  "inference_ms": 410,
  "disclaimer": "Research prototype. Not a medical diagnosis - consult a dermatologist."
}
```

**Calling it from PHP** (for example, a PHP website using this API):
```php
$ch = curl_init("http://<EC2_PUBLIC_IP>/api/predict");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => ["x-api-key: <API_KEY>"],
  CURLOPT_POSTFIELDS => ["image" => new CURLFile($_FILES["image"]["tmp_name"], $_FILES["image"]["type"])],
]);
$result = json_decode(curl_exec($ch), true);
```

## Notes
- Preprocessing: the image is EXIF-rotated and converted to RGB, then resized to 224×224 in JS with the same
  bilinear maths as `tf.image.resize` (no crop, no antialias). Raw 0–255 pixels are fed to the model, and each
  model's own normalisation is part of the ONNX graph, as it was in training. PNG inputs match Keras exactly.
  JPEG results can differ by about 0.01 because the JPEG decoders differ.
- For HTTPS, point a domain at the instance and run
  `sudo apt install certbot python3-certbot-nginx && sudo certbot --nginx`.
