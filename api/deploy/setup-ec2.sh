#!/usr/bin/env bash
# One-shot setup for an AWS free-tier EC2 instance. No Docker.
# Works on: Amazon Linux 2023 (default AMI) and Ubuntu 22.04 / 24.04 — x86_64 or arm64 (t2/t3/t4g.micro).
#
#   git clone https://github.com/zahirulnahid/skin-disease-recognition-dl.git skin-cancer && cd skin-cancer/api && bash deploy/setup-ec2.sh
#
# Safe to re-run after `git pull` - updates deps and restarts the service.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_USER="$(whoami)"
SERVICE=skin-api
NODE_MAJOR=22

say() { echo -e "\n==> $*"; }

if ! ls "$APP_DIR"/models/*.onnx >/dev/null 2>&1; then
  echo "ERROR: no .onnx files in $APP_DIR/models - convert on your PC (convert/convert_to_onnx.py) and commit them."
  exit 1
fi

# --- detect distro ------------------------------------------------------------------------
if command -v dnf >/dev/null; then PM=dnf; elif command -v apt-get >/dev/null; then PM=apt; else
  echo "Unsupported OS (need dnf or apt)"; exit 1; fi
say "App: $APP_DIR  user: $APP_USER  package manager: $PM"

# --- 1. swap (1 GB RAM instances need headroom for npm + model load) ----------------------
if ! swapon --show 2>/dev/null | grep -q /swapfile; then
  say "Creating 1 GB swap"
  sudo dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none
  sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

# --- 2. Node.js + nginx -------------------------------------------------------------------
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt "$NODE_MAJOR" ]; then
  say "Installing Node.js $NODE_MAJOR"
  if [ "$PM" = dnf ]; then
    curl -fsSL "https://rpm.nodesource.com/setup_${NODE_MAJOR}.x" | sudo bash -
    sudo dnf install -y nodejs
  else
    curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | sudo -E bash -
    sudo apt-get install -y nodejs
  fi
fi
# Web server on port 80: reuse Apache if it is already installed (common on EC2 tutorials),
# otherwise install nginx. Both only forward requests to the Node app on 127.0.0.1:$PORT.
if command -v httpd >/dev/null || command -v apache2 >/dev/null; then
  WEB=apache
  say "Apache is already installed - using it as the reverse proxy (no nginx needed)"
else
  WEB=nginx
  if ! command -v nginx >/dev/null; then
    say "Installing nginx"
    if [ "$PM" = dnf ]; then sudo dnf install -y nginx; else sudo apt-get update -y && sudo apt-get install -y nginx; fi
  fi
fi

# --- 3. app deps (production only) --------------------------------------------------------
say "Installing npm dependencies"
cd "$APP_DIR"
ONNXRUNTIME_NODE_INSTALL=skip npm ci --omit=dev --no-audit --no-fund   # CPU only, no CUDA download

if [ ! -f .env ]; then
  cp .env.example .env
  # API_KEY stays empty: the classifier is public on the website (rate-limited per IP).
  # Put a value in .env if you want the API to be private.
  sed -i "s/^ADMIN_PASSWORD=.*/ADMIN_PASSWORD=$(openssl rand -base64 18 | tr -d '/+=')/" .env
  sed -i "s/^DB_SSL=.*/DB_SSL=true/" .env
  say "Created .env with a random first-admin password"
else
  # Older .env from a previous version: add any new settings with their defaults.
  while IFS= read -r line; do
    case "$line" in ''|'#'*) continue ;; esac
    key="${line%%=*}"
    grep -q "^${key}=" .env || { echo "$line" >> .env; echo "    added missing setting ${key}"; }
  done < .env.example
  if grep -q '^ADMIN_PASSWORD=$' .env; then
    sed -i "s/^ADMIN_PASSWORD=.*/ADMIN_PASSWORD=$(openssl rand -base64 18 | tr -d '/+=')/" .env
  fi
fi
PORT="$(grep -E '^PORT=' .env | cut -d= -f2)"; PORT="${PORT:-3000}"
if ! grep -qE '^DB_HOST=.+' .env; then
  echo "    NOTE: DB_HOST is empty - blog, contact form and admin are disabled until you connect"
  echo "    the RDS database (see docs/aws-free-tier-guide.md, section 'Add the database')."
fi

# --- 4. systemd service -------------------------------------------------------------------
say "Installing systemd service '$SERVICE'"
sudo tee /etc/systemd/system/${SERVICE}.service >/dev/null <<EOF
[Unit]
Description=Skin disease classification API
After=network.target

[Service]
Type=simple
User=${APP_USER}
WorkingDirectory=${APP_DIR}
ExecStart=$(command -v node) src/server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
EnvironmentFile=${APP_DIR}/.env
MemoryMax=800M

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable ${SERVICE} >/dev/null 2>&1
sudo systemctl restart ${SERVICE}

# --- 5. web server on :80 -> node --------------------------------------------------------
if [ "$WEB" = apache ]; then
  say "Configuring Apache"
  if [ "$PM" = dnf ]; then
    APACHE_CONF=/etc/httpd/conf.d/${SERVICE}.conf; APACHE_SVC=httpd
  else
    APACHE_CONF=/etc/apache2/sites-available/${SERVICE}.conf; APACHE_SVC=apache2
    sudo a2enmod proxy proxy_http >/dev/null
    sudo a2dissite 000-default >/dev/null 2>&1 || true
  fi
  # The first <VirtualHost *:80> answers every request, so the app replaces the default page.
  sudo tee "$APACHE_CONF" >/dev/null <<EOF
<VirtualHost *:80>
    ServerName localhost
    LimitRequestBody 10485760
    ProxyRequests Off
    ProxyPreserveHost On
    ProxyTimeout 60
    ProxyPass / http://127.0.0.1:${PORT}/
    ProxyPassReverse / http://127.0.0.1:${PORT}/
</VirtualHost>
EOF
  if [ "$PM" = apt ]; then sudo a2ensite ${SERVICE} >/dev/null; fi
  sudo apachectl configtest
  sudo systemctl enable ${APACHE_SVC} >/dev/null 2>&1
  sudo systemctl restart ${APACHE_SVC}
else
  say "Configuring nginx"
NGINX_CONF=/etc/nginx/conf.d/${SERVICE}.conf
sudo rm -f /etc/nginx/sites-enabled/default   # Ubuntu default site
sudo tee "$NGINX_CONF" >/dev/null <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
EOF
# Amazon Linux's stock nginx.conf also has a default_server on :80 - drop that flag there.
if grep -q 'listen.*80 default_server' /etc/nginx/nginx.conf 2>/dev/null; then
  sudo sed -i 's/listen\(.*\)80 default_server;/listen\180;/' /etc/nginx/nginx.conf
fi
sudo nginx -t
sudo systemctl enable nginx >/dev/null 2>&1
sudo systemctl restart nginx
fi

# --- 6. health check ----------------------------------------------------------------------
say "Waiting for API to load the model"
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1/health" >/dev/null 2>&1; then
    curl -fsS "http://127.0.0.1/health"; echo
    TOKEN="$(curl -fsS -m 2 -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' || true)"
    IP="$(curl -fsS -m 2 -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4 || echo '<EC2_PUBLIC_IP>')"
    sleep 3 # give the database connection a moment
    say "Done.  Website: http://${IP}/    Health: http://${IP}/health"
    KEYV="$(grep -E '^API_KEY=' .env | cut -d= -f2)"
    echo "    API key     : ${KEYV:-none (classifier is public)}"
    if curl -fsS "http://127.0.0.1/health" | grep -q '"connected":true'; then
      echo "    Database    : connected"
      echo "    Staff login : http://${IP}/admin/"
      echo "      email     : $(grep -E '^ADMIN_EMAIL=' .env | cut -d= -f2)"
      echo "      password  : $(grep -E '^ADMIN_PASSWORD=' .env | cut -d= -f2)   (only valid if this created the first admin; change it after login)"
    else
      echo "    Database    : NOT connected - blog/contact/admin disabled. Set DB_* in .env, then: sudo systemctl restart ${SERVICE}"
    fi
    echo "    Logs        : sudo journalctl -u ${SERVICE} -f"
    exit 0
  fi
  sleep 2
done
echo "API did not become healthy. Check: sudo journalctl -u ${SERVICE} -n 50"
exit 1
