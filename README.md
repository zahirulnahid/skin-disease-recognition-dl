# A Comprehensive Multiclass Skin Disease Recognition from Dermatological Images Using Deep Learning

**GRP-A3 · Project 9** · **Live demo:** http://13.192.184.153/ (AWS free tier, EC2 in Tokyo; the address changes if the server is stopped)

| Team member | ID | GitHub | Role | Contribution |
|-------------|----|--------|------|--------------|
| Md. Ataur Rahman | 2511936 | [@ataur28](https://github.com/ataur28) | Cloud Researcher | Research, and AI model development: training and evaluating the six CNN models |
| Md. Zahirul Islam Nahid | 2511925 | [@zahirulnahid](https://github.com/zahirulnahid) | Cloud Engineer | Web app, REST API and AWS cloud deployment |
| Md. Saifur Rahman | 2221902 | [@saifur-rahman999](https://github.com/saifur-rahman999) | Cloud Engineer | Cloud engineering |

## Project details
- **Dataset:** about 17,000 dermatological images in **16 classes**. The split files hold 17,856 images.
- **Protocol:** an identical **stratified 80 : 10 : 10** train / validation / test split for every model
  (14,284 / 1,786 / 1,786 images), using the original images **without data augmentation**.
- **Models compared:** InceptionV3, DenseNet121, NASNetMobile, Xception, ResNet50 and VGG16.

### Main contributions
1. **Comparative evaluation.** InceptionV3, DenseNet121, NASNetMobile, Xception, ResNet50 and VGG16 are evaluated
   under the identical stratified 80:10:10 train–validation–test protocol, on original images without data augmentation.
2. **Weighted soft-voting ensemble.** The ensemble weights come only from validation predictions, so no information
   from the untouched test set influences how the ensemble is optimised.
3. **Comprehensive evaluation.** Accuracy, macro- and weighted precision, recall and F1-score, AUC, confusion
   matrices and class-wise performance measures.
4. **Interpretability.** Applied to the best-performing individual CNN, giving visual evidence of the image regions
   that influence disease predictions.

### Where to find it in this repository
| Item | Location |
|------|----------|
| Train / validation / test splits | [`training/data_splits/`](training/data_splits/) |
| Per-model class-wise reports, confusion matrices, training curves | [`training/results/<Model>/`](training/results/) |
| Summary of model performance | [Model performance](#model-performance) below |
| Deployed best-trade-off model (DenseNet121) as a web app and REST API | [`api/`](api/) |
| Ensemble prediction at inference time | `POST /api/predict?model=ensemble` (soft voting over the loaded models) |
| Website: blog, policy pages, contact form, staff area with RBAC, MySQL / AWS RDS | [`api/src/`](api/src/), [`api/public/`](api/public/), see [Website: blog, contact and staff area](#website-blog-contact-and-staff-area) |

---

## Skin Disease Classification — Web App & REST API

A web application that classifies a skin photo into one of **16 skin conditions** with a deep-learning model
(DenseNet121, trained with transfer learning). Around the classifier it is a complete small website: a **blog**,
**privacy / terms / medical-disclaimer pages**, a **contact form**, and a **staff area with role-based access
control (RBAC)**. Its data is stored in **MySQL on AWS RDS**. The model runs on CPU through ONNX Runtime in Node.js,
so you don't need Python, TensorFlow or a GPU to run it.

> ⚠️ **Research prototype — not a medical device.** Predictions are not a diagnosis. Anyone with a skin concern
> should see a dermatologist.

<p align="center">
  <img src="docs/screenshots/03-result.png" alt="Web app showing a prediction result" width="560">
  &nbsp;
  <img src="docs/screenshots/04-mobile-dark.png" alt="Mobile view in dark mode" width="200">
</p>
<p align="center">
  <img src="docs/screenshots/05-blog.png" alt="Blog" width="380">
  &nbsp;
  <img src="docs/screenshots/10-admin-roles.png" alt="Staff dashboard: roles and permissions" width="380">
</p>

---

## Table of contents
1. [Features](#features)
2. [Supported conditions](#supported-conditions)
3. [Model performance](#model-performance)
4. [Project structure](#project-structure)
5. [Requirements](#requirements)
6. [Install and run locally](#install-and-run-locally)
7. [Using the web app](#using-the-web-app)
8. [Website: blog, contact and staff area](#website-blog-contact-and-staff-area)
9. [Database (MySQL / AWS RDS)](#database-mysql--aws-rds)
10. [Using the REST API](#using-the-rest-api)
11. [Configuration](#configuration)
12. [How it works](#how-it-works)
13. [Optional: convert and serve other models](#optional-convert-and-serve-other-models)
14. [Optional: deploy to AWS (free tier)](#optional-deploy-to-aws-free-tier)
15. [Troubleshooting](#troubleshooting)

---

## Features
- **Web UI.** Upload, drag-and-drop or paste a photo to see the most likely condition and the top 5 probabilities.
  Works on mobile, with light and dark themes.
- **REST API.** `POST /api/predict` takes an image and returns JSON. Usable from any language (curl, Python, PHP, JavaScript…).
- **Lightweight.** About 29 MB model, about 170 MB RAM, about 30 ms per image on a normal laptop CPU.
- **Multiple models.** Six architectures were trained. Any of them can be served, or several averaged as an ensemble.
- **Website.** Public **blog**, **privacy policy**, **terms of use**, **medical disclaimer**, **contact form** and a 404 page.
- **Staff area with RBAC.** Login, and three roles (**admin**, **editor**, **author**) built from 9 permissions. Authors
  write drafts, editors publish them and read messages, and admins also manage users and roles.
- **Database.** MySQL, run as **AWS RDS** in the cloud. Tables are created automatically on first start.
- **Privacy by design.** Uploaded photos are never stored, and no tracking or analytics cookies are used.
- **Security.** scrypt password hashing, HttpOnly session cookies, CSRF protection, rate limits on login, contact
  and predictions, security headers (CSP), input validation and parameterised SQL.
- **One-command deployment** to an AWS EC2 free-tier instance (no Docker).

## Supported conditions
| # | Class | # | Class |
|---|-------|---|-------|
| 0 | Eczema | 8 | Vitiligo |
| 1 | Herpes | 9 | Acne |
| 2 | Impetigo | 10 | Cellulitis |
| 3 | Psoriasis | 11 | Dark spots / Hyperpigmentation |
| 4 | Rashes | 12 | Normal skin |
| 5 | Ringworm | 13 | Skin cancer |
| 6 | Rosacea | 14 | Urticaria (hives) |
| 7 | Scabies | 15 | Wrinkle |

## Model performance
All models were evaluated on a **balanced test set: 80 images per class, 1,280 images in total**.

| Model | Test accuracy | Macro precision | Macro recall | Macro F1 | Served file size |
|-------|--------------:|----------------:|-------------:|---------:|-----------------:|
| ResNet50 | **89.9 %** | 0.899 | 0.899 | 0.898 | ~100 MB (est.) |
| **DenseNet121** (default) | 89.5 % | 0.896 | 0.895 | 0.895 | **~29 MB** |
| Xception | 88.0 % | 0.882 | 0.880 | 0.880 | ~90 MB (est.) |
| InceptionV3 | 84.2 % | 0.840 | 0.842 | 0.839 | ~90 MB (est.) |
| NASNetMobile | 84.2 % | 0.841 | 0.842 | 0.840 | ~20 MB (est.) |
| VGG16 | — (no report) | | | | |

DenseNet121 is the default. It is within 0.4 % of the best model at about a third of the size.
Per-class reports, confusion matrices and training curves are in [`training/results/`](training/results/).

## Project structure
```
.
├── README.md                     ← you are here
├── api/                          Node.js application (this is what you run)
│   ├── src/
│   │   ├── server.js             Express server: wiring, classifier API, upload handling, rate limits
│   │   ├── model.js              ONNX model loading, image preprocessing, inference
│   │   ├── db.js                 MySQL / RDS connection, table schema, RBAC roles & permissions, first admin
│   │   ├── auth.js               password hashing, sessions, RBAC middleware, CSRF check
│   │   └── routes/               public.js (blog, contact) · auth.js (login) · admin.js (staff API)
│   ├── public/                   Website. Plain HTML/CSS/JS, no build step
│   │   ├── index.html, app.js    classifier
│   │   ├── blog.html, post.html  blog list and article pages
│   │   ├── contact.html          contact form
│   │   ├── privacy/terms/disclaimer.html   policy pages
│   │   ├── admin/                staff login, dashboard, post editor
│   │   └── site.js, style.css    shared header/footer, helpers and styles
│   ├── models/
│   │   ├── DenseNet121.onnx      model served by default
│   │   ├── class_names.json      16 class labels (order = model output order)
│   │   └── metrics.json          test metrics shown in the UI and API
│   ├── convert/                  Keras → ONNX conversion script (only needed for other models)
│   ├── deploy/setup-ec2.sh       AWS EC2 setup script
│   ├── scripts/screenshots.js    regenerates the README screenshots (dev only)
│   ├── .env.example              configuration template
│   └── package.json
├── training/
│   ├── keras_models/             original Keras checkpoints (*.keras). NOT in the repo, see note below
│   ├── data_splits/              train / validation / test split CSVs, class_names.json
│   └── results/<Model>/          classification report, confusion matrix, training curves
├── docs/
│   ├── aws-free-tier-guide.md    step-by-step AWS free-tier deployment guide
│   └── screenshots/              web app screenshots used in this README
└── samples/                      example image for testing
```

> **Note:** the original `.keras` checkpoints (50–255 MB each) are git-ignored because GitHub rejects files over
> 100 MB. The app doesn't need them. It uses the converted `api/models/DenseNet121.onnx`, which is in the repo.

## Requirements
| Tool | Version | Check with |
|------|---------|------------|
| [Node.js](https://nodejs.org/) | **20 or newer** (22 LTS recommended) | `node -v` |
| npm | comes with Node.js | `npm -v` |
| [Git](https://git-scm.com/) | any recent version | `git --version` |
| MySQL **8** or MariaDB **10.4+** (for the blog, contact and staff area) | e.g. [XAMPP](https://www.apachefriends.org/) or [MySQL Community Server](https://dev.mysql.com/downloads/mysql/). On AWS: **RDS** | `mysql --version` |

Works on **Windows 10/11, macOS and Linux**, on x64 or ARM64 (including Apple Silicon).
Python is **not** needed to run the app. It is only needed for the optional model conversion.
Without MySQL the classifier still works, but the blog, contact form and staff area are switched off.

## Install and run locally

### 1. Clone the repository
```bash
git clone https://github.com/zahirulnahid/skin-disease-recognition-dl.git
cd skin-disease-recognition-dl/api
```

### 2. Install dependencies
```bash
npm install
```
This downloads the Express server, ONNX Runtime and the image library (`sharp`). Prebuilt binaries are fetched
for your OS automatically, so no compiler is needed. It takes about 1 minute.

### 3. Start MySQL
- **XAMPP (Windows, easiest):** open the *XAMPP Control Panel* and click **Start** next to **MySQL**.
  The default user is `root` with an empty password.
- **MySQL Community Server:** make sure the MySQL service is running, and remember the root password you chose.

You don't need to create the database or any tables: the app creates the database `skin_app` and all its
tables on first start.

### 4. Create the config file
```bash
# macOS / Linux
cp .env.example .env
# Windows (PowerShell or cmd)
copy .env.example .env
```
Open `api/.env` in a text editor and set at least:
```ini
DB_HOST=127.0.0.1
DB_USER=root
DB_PASSWORD=            # empty for XAMPP, otherwise your MySQL root password
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=ChooseAStrongPassword1
```
`ADMIN_EMAIL` and `ADMIN_PASSWORD` create the **first admin account** on first start. Change the password after
logging in. See [Configuration](#configuration) for all options.

### 5. Start the server
```bash
npm start
```
You should see:
```
[model] loaded DenseNet121 in 400 ms
[server] listening on http://127.0.0.1:3000  models=DenseNet121
[db] created admin user admin@example.com
[db] connected to 127.0.0.1/skin_app
```

### 6. Open the website
| Page | URL |
|------|-----|
| Classifier | http://localhost:3000/ |
| Blog | http://localhost:3000/blog |
| Contact form | http://localhost:3000/contact |
| Privacy policy / terms / disclaimer | http://localhost:3000/privacy, `/terms`, `/disclaimer` |
| **Staff login** | http://localhost:3000/admin/ (use `ADMIN_EMAIL` / `ADMIN_PASSWORD`) |

To stop the server, press `Ctrl + C` in the terminal.
For development with auto-restart on file changes, use `npm run dev`.

## Using the web app
Start the server (`npm start` in the `api/` folder), then open **http://localhost:3000/**.

### Step 1: Open the app
The home page shows an upload box on the left and the result panel on the right, followed by *How it works* and the
list of the 16 conditions the model knows. The **Analyse image** button stays disabled until you add a photo.
An **API key** field appears only if the server has `API_KEY` set.

<img src="docs/screenshots/01-home.png" alt="Home screen with empty upload box" width="640">

### Step 2: Add a photo
Use any of these three ways:
- **Click** *Choose a photo* and pick an image file (JPG, PNG, WebP, up to 8 MB). On a phone you can also take a photo
  with the camera.
- **Drag** an image file from your computer onto the dashed box.
- **Paste** an image with **Ctrl+V** (Windows/Linux) or **⌘V** (Mac). For example, right-click a photo on a
  website, choose *Copy image*, then paste it on the page.

A preview appears, the button turns blue, and a **Clear** button lets you start again.

<img src="docs/screenshots/02-image-selected.png" alt="Photo selected and shown as a preview" width="640">

**Tips for a better result:** use a clear, well-lit, in-focus **close-up** of the affected area, and avoid filters.
The model was trained on close-up dermatological images, so whole-body photos are less reliable.

### Step 3: Choose the model (optional)
- **Model:** the default is DenseNet121. If the server loads more than one model (see
  [Configuration](#configuration)), you can choose another one, or **Ensemble** to average all loaded models.
- **API key:** only shown when the server has `API_KEY` set. Paste the key once; the browser remembers it.

### Step 4: Press "Analyse image" and read the result
After about a second, a result card appears with:
- **Most likely:** the top predicted condition and the model's confidence.
- A **low-confidence notice** when the top probability is under 50%, suggesting a clearer close-up.
- **Top 5 conditions** with probability bars.
- The model used and the inference time.

<img src="docs/screenshots/03-result.png" alt="Result card with top prediction and probability bars" width="640">

**How to read the confidence:** a high top probability (for example above 70 %) means the model is fairly sure. A
low top probability with several close runners-up, as in the screenshot above, means the model is **unsure** and the
result should not be relied on. The screenshot uses [`samples/psoriasis.jpg`](samples/psoriasis.jpg), a whole-back
photo of psoriasis that the model gets **wrong**. It ranks Eczema first and Psoriasis fourth, with low confidence.
Psoriasis and Eczema are the model's most-confused pair (see [Model performance](#model-performance)).

To analyse another photo, add a new one and press **Analyse image** again.

### On a phone
The page works on mobile browsers and follows the phone's light or dark theme. To use it from a phone on the same
Wi-Fi network, open `http://<your-computer's-IP>:3000/`. The server must listen on `HOST=0.0.0.0`, which is the
default when there is no `api/.env` (`.env.example` sets `127.0.0.1`). Windows may ask you to allow Node.js through the firewall.
When deployed to AWS, use `http://<EC2_PUBLIC_IP>/`.

<img src="docs/screenshots/04-mobile-dark.png" alt="Mobile view in dark mode" width="300">

### About page
`/about` describes the project, the team, the dataset and method, and the results of all models, with the DenseNet121
confusion matrix and training curves.

<img src="docs/screenshots/11-about.png" alt="About page with team, results table and confusion matrix" width="640">

### Updating the screenshots
The screenshots are generated with your installed Chrome or Edge. With the server running:
```bash
cd api
npm run screenshots -- path/to/photo.jpg      # saves to docs/screenshots/
```

## Website: blog, contact and staff area

### Blog
Visitors read published articles at `/blog`. On first start the site creates nine general skin-health articles
(eczema, psoriasis, acne, vitiligo, ringworm, hives, rosacea, scabies and impetigo, and the ABCDE signs of an unusual
mole). They describe what each condition is and how it commonly looks; they give no treatment or medical advice, and
every article page carries a "not medical advice" notice. The posts are in
[`api/src/seed-posts.js`](api/src/seed-posts.js).

Staff write posts in the dashboard with simple formatting: an empty line starts a new paragraph, `## ` starts a
heading, `### ` a sub-heading, `- ` a bullet point and `**text**` bold. Formatting is applied with safe DOM methods, so post text can never inject HTML
or scripts.

<img src="docs/screenshots/05-blog.png" alt="Blog list" width="640">

<img src="docs/screenshots/06-blog-post.png" alt="Blog article" width="640">

### Policy pages
The footer of every page links to the **privacy policy** (`/privacy`), **terms of use** (`/terms`) and **medical
disclaimer** (`/disclaimer`). The privacy policy describes what the code actually does:
- photos are analysed in memory and never stored;
- the database keeps contact messages and staff accounts only;
- the only cookie is the staff login cookie.

If you change what the app stores, update `api/public/privacy.html` too.

### Contact form
Visitors send a message at `/contact`. Messages are validated, rate-limited (5 per 10 minutes per IP), protected by
a hidden spam field, stored in MySQL, and shown to staff whose role allows it.

<img src="docs/screenshots/07-contact.png" alt="Contact form" width="640">

### Staff area and role-based access control (RBAC)
Staff log in at **`/admin/`**. Each user has **one role**, and each role is a set of **permissions**. The server
checks the permission on **every request**, and the dashboard also hides what the role can't use.

| Permission | admin | editor | author |
|------------|:-----:|:------:|:------:|
| `posts.create`: write new posts (drafts) | ✓ | ✓ | ✓ |
| `posts.edit_own` / `posts.delete_own`: own posts | ✓ | ✓ | ✓ |
| `posts.edit_any` / `posts.delete_any`: anyone's posts | ✓ | ✓ | |
| `posts.publish`: publish / unpublish | ✓ | ✓ | |
| `messages.read`: read contact messages | ✓ | ✓ | |
| `messages.delete`: delete contact messages | ✓ | | |
| `users.manage`: create users, change roles, deactivate | ✓ | | |

Typical workflow: an **author** writes a draft, an **editor** reviews and publishes it, and the **admin** manages
the team. Safety rules: admins can't remove their own admin role or deactivate themselves, and there must always be
at least one active admin. Deactivating a user or resetting their password signs them out everywhere.

| Dashboard tab | Who sees it | What it does |
|---------------|-------------|--------------|
| Posts | everyone with a post permission | list, create, edit, publish, delete posts |
| Messages | `messages.read` | read, mark read/unread, reply by email, delete (`messages.delete`) |
| Users | `users.manage` | add users, change roles, reset passwords, activate/deactivate |
| Roles & permissions | `users.manage` | the RBAC matrix above, read from the database |
| My account | everyone | change your own password |

<img src="docs/screenshots/08-admin-dashboard.png" alt="Staff dashboard with posts" width="640">

<img src="docs/screenshots/09-admin-messages.png" alt="Contact messages in the dashboard" width="640">

<img src="docs/screenshots/10-admin-roles.png" alt="Roles and permissions matrix" width="640">

## Database (MySQL / AWS RDS)
The app connects with the settings `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` and `DB_SSL`. On start it creates
the database (if allowed) and these tables:

| Table | Holds |
|-------|-------|
| `roles` | admin, editor, author |
| `permissions` | the 9 permission codes |
| `role_permissions` | which role has which permission (RBAC mapping) |
| `users` | staff accounts: name, email, scrypt password hash, role, active flag, last login |
| `sessions` | login sessions (only a SHA-256 hash of the session token is stored) |
| `posts` | blog posts: slug, title, excerpt, body, draft/published, author |
| `contact_messages` | messages from the contact form |

- **Locally:** XAMPP / MySQL on `127.0.0.1` (see [Install and run locally](#install-and-run-locally)).
- **On AWS:** an **RDS for MySQL** instance (free-tier eligible) in the same VPC as the EC2 server. Set `DB_SSL=true`
  so the connection is encrypted and the AWS certificate is verified. Step-by-step instructions:
  [docs/aws-free-tier-guide.md](docs/aws-free-tier-guide.md#7b-add-the-database-aws-rds).
- **If the database is down**, the classifier keeps working. The blog, contact form and staff area answer *"Database is
  not available"*, and the app retries the connection every 30 seconds. `GET /health` shows the database status.

## Using the REST API
Base URL locally: `http://localhost:3000`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET`  | `/health` | Server status and loaded models |
| `GET`  | `/api/config` | Public settings for the web page: whether an API key is needed, upload size limit, database status |
| `GET`  | `/api/models` | Loaded models with their test metrics |
| `GET`  | `/api/classes` | The 16 class labels |
| `POST` | `/api/predict` | Classify an image |

**Website endpoints** (JSON; need the database):

| Method | Endpoint | Access | Description |
|--------|----------|--------|-------------|
| `GET` | `/api/posts?page=1` | public | Published posts, 10 per page |
| `GET` | `/api/posts/:slug` | public | One published post |
| `POST` | `/api/contact` | public | `{name, email, subject?, message}` |
| `POST` | `/api/auth/login` | public | `{email, password}`. Sets the `sid` session cookie |
| `POST` | `/api/auth/logout` | logged in | Ends the session |
| `GET` | `/api/auth/me` | logged in | Current user, role and permissions |
| `POST` | `/api/auth/password` | logged in | `{current_password, new_password}` |
| `GET/POST` | `/api/admin/posts` | post permissions | List / create posts |
| `GET/PUT/DELETE` | `/api/admin/posts/:id` | own or any (by permission) | Read / update / delete a post |
| `GET` | `/api/admin/messages` | `messages.read` | Contact messages |
| `PATCH/DELETE` | `/api/admin/messages/:id` | `messages.read` / `messages.delete` | Mark read / delete |
| `GET/POST` | `/api/admin/users` | `users.manage` | List / create users |
| `PATCH` | `/api/admin/users/:id` | `users.manage` | `{role?, is_active?, password?}` |
| `GET` | `/api/admin/roles` | `users.manage` | Roles with their permissions |
| `GET` | `/api/admin/stats` | logged in | Dashboard counters |

Without the right permission the API answers `401` (not logged in) or `403` (role not allowed).

### `POST /api/predict`
- **Body:** `multipart/form-data` with the image in a field named **`image`** (JPG, PNG, WebP, BMP, GIF, TIFF; max 8 MB)
- **Query parameters (optional):**
  - `model`: `DenseNet121` (default), a comma-separated list such as `DenseNet121,ResNet50`, or `ensemble` for all loaded models
  - `top`: number of ranked classes to return (default `5`)
- **Header:** `x-api-key: <key>`, required only if `API_KEY` is set

**curl (macOS / Linux / Git Bash):**
```bash
curl -X POST "http://localhost:3000/api/predict?top=3" -F "image=@samples/psoriasis.jpg"
```
**Windows PowerShell / cmd** (use `curl.exe`, not the `curl` alias):
```powershell
curl.exe -X POST "http://localhost:3000/api/predict?top=3" -F "image=@samples\psoriasis.jpg"
```
> `-F image=@...` must point to a **file on your computer**. To test an image from the web, download it first
> (`curl.exe -L -o photo.jpg "<image-url>"`), or paste it into the web app.

**Python:**
```python
import requests
with open("samples/psoriasis.jpg", "rb") as f:
    r = requests.post("http://localhost:3000/api/predict", files={"image": f}, params={"top": 3})
print(r.json())
```

**JavaScript (browser):**
```js
const body = new FormData();
body.append('image', fileInput.files[0]);
const res = await fetch('http://localhost:3000/api/predict?top=3', { method: 'POST', body });
console.log(await res.json());
```

**PHP:**
```php
$ch = curl_init("http://localhost:3000/api/predict?top=3");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_POSTFIELDS => ["image" => new CURLFile("samples/psoriasis.jpg")],
]);
print_r(json_decode(curl_exec($ch), true));
```

**Example response** (real output for `samples/psoriasis.jpg`):
```json
{
  "models": ["DenseNet121"],
  "prediction": { "label": "Eczema", "class_id": 0, "probability": 0.285873 },
  "top": [
    { "label": "Eczema",   "class_id": 0, "probability": 0.285873 },
    { "label": "Vitiligo", "class_id": 8, "probability": 0.235205 },
    { "label": "Impetigo", "class_id": 2, "probability": 0.205923 }
  ],
  "inference_ms": 71,
  "disclaimer": "Research prototype. Not a medical diagnosis - consult a dermatologist."
}
```
This sample is a **misclassification**, and it is shown on purpose. The photo shows psoriasis, but the model spreads
its confidence over several classes and ranks Eczema first. Psoriasis and Eczema are the model's weakest classes
(F1 ≈ 0.72 each, see the per-class reports) and are often confused with each other. This sample is also a small
(250 px) whole-back photo rather than a close-up. A low top probability like 0.29 is a sign that the model is unsure.

**Errors** are returned as `{ "error": "message" }`:

| Status | When |
|--------|------|
| 400 | No `image` field, or an unknown `model` |
| 401 | `API_KEY` is set and the `x-api-key` header is missing or wrong |
| 413 | Image larger than `MAX_UPLOAD_MB` |
| 415 | File is not an image, or cannot be decoded |
| 429 | More than `RATE_LIMIT_PER_MIN` requests per minute |

## Configuration
Settings come from `api/.env` (copy `api/.env.example`) or from environment variables.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Port the server listens on |
| `HOST` | `0.0.0.0` (`127.0.0.1` in `.env.example`) | Network interface. `127.0.0.1` = this computer only |
| `MODELS` | `DenseNet121` | Comma-separated models to load; each must exist as `api/models/<Name>.onnx` |
| `DEFAULT_MODEL` | first of `MODELS` | Model used when the request does not specify one |
| `API_KEY` | *(empty)* | If set, the classifier endpoints (`/api/predict`, `/api/models`, `/api/classes`) need the header `x-api-key` |
| `CORS_ORIGIN` | *(empty = any)* | Comma-separated origins allowed to call the API from a browser |
| `MAX_UPLOAD_MB` | `8` | Maximum upload size |
| `RATE_LIMIT_PER_MIN` | `30` | Predictions per minute per IP |
| `ORT_THREADS` | `0` | CPU threads for inference (`0` = all cores) |
| `DB_HOST` | *(empty)* | MySQL host: `127.0.0.1` locally, the RDS endpoint on AWS. Empty = classifier only |
| `DB_PORT` | `3306` | MySQL port |
| `DB_USER` / `DB_PASSWORD` | `root` / *(empty)* | MySQL login (RDS: the master user) |
| `DB_NAME` | `skin_app` | Database name. Created automatically if the user may |
| `DB_SSL` | `false` | `true` on AWS RDS: encrypted connection with certificate check |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@example.com` / *(empty)* | Creates the first admin **only when there are no users yet**. Password must be 8+ characters |
| `SESSION_HOURS` | `12` | How long a staff login lasts |
| `COOKIE_SECURE` | `false` | `true` when the site is served over HTTPS |

Restart the server after changing `.env`.

## How it works
```
photo ─► sharp: decode, fix EXIF rotation, RGB
      ─► resize to 224×224 (bilinear, same maths as tf.image.resize used in training)
      ─► ONNX Runtime: DenseNet121 (ImageNet normalisation is inside the model)
      ─► softmax over 16 classes ─► JSON / web UI
```
- **Training** (done in Google Colab with Keras 3 / TensorFlow): transfer learning on Keras Applications backbones with a
  `GlobalAveragePooling → Dropout(0.3) → Dense(256, ReLU) → Dropout(0.25) → Dense(16, softmax)` head, Adam optimiser,
  categorical cross-entropy with label smoothing 0.05. The data splits are in `training/data_splits/`.
- **Serving:** the Keras model was converted to ONNX. The converted model's outputs match Keras to within 1e-6.
  ONNX Runtime runs it in Node.js with no TensorFlow dependency, which keeps the app small and portable.

## Optional: convert and serve other models
Only needed to serve a model other than DenseNet121. You need the original `.keras` files in
`training/keras_models/` (not in the repo) and **Python 3.10 or 3.11**.

```bash
cd api
python -m venv .venv
# Windows:            .venv\Scripts\activate
# macOS / Linux:      source .venv/bin/activate
pip install -r convert/requirements.txt          # TensorFlow etc. (~600 MB download)
python convert/convert_to_onnx.py --models ResNet50 Xception    # or: --models all
```
Then set `MODELS=DenseNet121,ResNet50` in `api/.env` and restart. The web UI will offer the new models and an
*Ensemble* option.

## Optional: deploy to AWS (free tier)
> 📘 **New to AWS?** Follow the full click-by-click guide, which covers the free tier, a spending alert,
> launching, connecting, the **RDS database**, updating and cleanup: **[docs/aws-free-tier-guide.md](docs/aws-free-tier-guide.md)**

Quick version:

1. Launch an EC2 instance: **Amazon Linux 2023** or **Ubuntu 24.04**, type **t3.micro** (free-tier eligible).
2. Security group: allow **SSH (22)** from your IP and **HTTP (80)** from anywhere.
3. SSH in and run:
   ```bash
   sudo dnf install -y git        # Ubuntu: sudo apt install -y git
   git clone https://github.com/zahirulnahid/skin-disease-recognition-dl.git app
   cd app/api && bash deploy/setup-ec2.sh
   ```
   The script installs Node.js, adds swap, creates `.env` with a random first-admin password, and runs the app as a
   `systemd` service behind a web server on port 80. If **Apache** (`httpd`) is already installed it is reused as the
   reverse proxy; otherwise nginx is installed. The classifier is public (no API key) unless you set `API_KEY`.
   It prints the public URL when it finishes.
4. Database, either way:
   - **Free and quickest:** MySQL (MariaDB) on the same server: `bash deploy/setup-local-mysql.sh`.
     It prints the staff login when it finishes.
   - **Or** create an **RDS for MySQL** database (Free tier template, Single-AZ, `db.t4g.micro`, 20 GiB, *Connect to an EC2
     compute resource* = your instance). Put its endpoint and master password in `~/app/api/.env` (`DB_HOST`,
     `DB_USER`, `DB_PASSWORD`, `DB_SSL=true`) and run `sudo systemctl restart skin-api`.
     See [guide step 7b](docs/aws-free-tier-guide.md#7b-add-the-database-aws-rds).

## Troubleshooting
| Problem | Fix |
|---------|-----|
| `npm install` fails on `sharp` or `onnxruntime-node` | Use Node.js 20+ (`node -v`). Delete `node_modules` and run `npm install` again. Behind a proxy, set `npm config set proxy …` |
| `Error: listen EADDRINUSE :::3000` | Port 3000 is in use. Stop the other program, or set `PORT=3001` in `api/.env` |
| `Model file not found: …/DenseNet121.onnx` | Run the server from the `api/` folder of a full clone. Check the `.onnx` file exists and is about 29 MB |
| `curl: (26) Failed to open/read local data` | `-F image=@…` needs a local file path, not a URL. Download the image first |
| In PowerShell, `curl -F` gives a parameter error | Use `curl.exe` instead of `curl` |
| `401 Invalid or missing x-api-key` | `API_KEY` is set in `.env`. Send that key, or leave it empty for local use |
| Web page says *Cannot reach the API server* | Check the terminal running `npm start` is still running without errors |
| `[db] connection failed (ECONNREFUSED)` | MySQL isn't running (start it in XAMPP), or `DB_HOST` / `DB_PORT` is wrong |
| `[db] connection failed (ER_ACCESS_DENIED_ERROR)` | Wrong `DB_USER` / `DB_PASSWORD` |
| `[db] connection failed (ETIMEDOUT)` on AWS | The RDS security group doesn't allow port 3306 from the EC2 instance. See the AWS guide |
| Blog says *temporarily unavailable* / staff area says *unavailable* | The database isn't connected. Check `GET /health` and the server log |
| `no users yet: set ADMIN_EMAIL and ADMIN_PASSWORD` | Set both in `api/.env` (password 8+ characters) and restart |
| Forgot the admin password | Another admin can reset it under **Users**. Otherwise, on the server, run `cd api && npm run reset-admin -- you@example.com 'NewPassword123'`. It resets the password and makes the account an active admin |

## Disclaimer
This project is for education and research. The model was trained on a limited public dataset and can be wrong,
especially on photos unlike its training data (lighting, skin tones, body sites, image quality). It must not be used
to diagnose, treat or rule out any condition. Please see a qualified dermatologist.
