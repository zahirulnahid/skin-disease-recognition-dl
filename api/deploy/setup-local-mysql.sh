#!/usr/bin/env bash
# Free alternative to Amazon RDS: run MariaDB (MySQL-compatible) on the same EC2 instance.
# It listens only on 127.0.0.1, so it is never reachable from the internet, and it is tuned for 1 GB of RAM.
#
#   cd ~/app/api && bash deploy/setup-local-mysql.sh       (after deploy/setup-ec2.sh)
#
# Safe to re-run: keeps the existing database password and data.
# To move to RDS later, change DB_* in .env (see docs/aws-free-tier-guide.md, step 7b).
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE=skin-api
DB_NAME=skin_app
DB_USER=skin
say() { echo -e "\n==> $*"; }

cd "$APP_DIR"
[ -f .env ] || { echo "No .env yet - run: bash deploy/setup-ec2.sh"; exit 1; }

# --- 1. install ---------------------------------------------------------------------------
if command -v dnf >/dev/null; then
  CNF=/etc/my.cnf.d/zz-skin-small.cnf
  command -v mariadbd >/dev/null || command -v mysqld >/dev/null || { say "Installing MariaDB"; sudo dnf install -y -q mariadb105-server; }
else
  CNF=/etc/mysql/mariadb.conf.d/99-skin-small.cnf
  command -v mariadbd >/dev/null || command -v mysqld >/dev/null || { say "Installing MariaDB"; sudo apt-get update -y && sudo apt-get install -y mariadb-server; }
fi

# --- 2. small-memory settings, local connections only -------------------------------------
say "Configuring MariaDB for a 1 GB server"
sudo tee "$CNF" >/dev/null <<'EOF'
[mysqld]
bind-address            = 127.0.0.1
innodb_buffer_pool_size = 64M
innodb_log_buffer_size  = 4M
key_buffer_size         = 8M
tmp_table_size          = 16M
max_heap_table_size     = 16M
max_connections         = 30
performance_schema      = OFF
character-set-server    = utf8mb4
collation-server        = utf8mb4_unicode_ci
EOF
sudo systemctl enable mariadb >/dev/null 2>&1
sudo systemctl restart mariadb

# --- 3. database and app user -------------------------------------------------------------
# Reuse the password if .env already points at this local database.
if grep -qE '^DB_HOST=127\.0\.0\.1$' .env && grep -qE "^DB_USER=${DB_USER}$" .env && grep -qE '^DB_PASSWORD=.+' .env; then
  PASS="$(grep -E '^DB_PASSWORD=' .env | cut -d= -f2-)"
else
  PASS="$(openssl rand -hex 16)"
fi
say "Creating database '${DB_NAME}' and user '${DB_USER}'"
sudo mysql <<EOF
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${PASS}';
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${PASS}';
ALTER USER '${DB_USER}'@'127.0.0.1' IDENTIFIED BY '${PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'127.0.0.1';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
EOF

# --- 4. point the app at it ---------------------------------------------------------------
setenv() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
setenv DB_HOST 127.0.0.1
setenv DB_PORT 3306
setenv DB_USER "$DB_USER"
setenv DB_PASSWORD "$PASS"
setenv DB_NAME "$DB_NAME"
setenv DB_SSL false
chmod 600 .env

say "Restarting the app"
sudo systemctl restart ${SERVICE}
for _ in $(seq 1 40); do
  if curl -fsS http://127.0.0.1/health 2>/dev/null | grep -q '"connected":true'; then
    say "Database connected. Blog, contact form and staff login are on."
    echo "    Staff login : /admin/"
    echo "      email     : $(grep -E '^ADMIN_EMAIL=' .env | cut -d= -f2)"
    echo "      password  : $(grep -E '^ADMIN_PASSWORD=' .env | cut -d= -f2)   (first admin only; change it after login)"
    echo "    Backup      : sudo mysqldump ${DB_NAME} > ~/skin_app-backup.sql"
    exit 0
  fi
  sleep 1
done
echo "The app did not connect. Check: sudo journalctl -u ${SERVICE} -n 50   and   sudo systemctl status mariadb"
exit 1
