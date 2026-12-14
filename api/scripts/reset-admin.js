// Emergency access: make <email> an active admin with <new-password> (creates the user if needed).
//
//   npm run reset-admin -- admin@example.com 'NewStrongPassword1'
//
// Uses the DB_* settings from api/.env. Run it on the server itself.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mysql = require('mysql2/promise');
const { hashPassword } = require('../src/auth');

(async () => {
  const [email, password] = process.argv.slice(2);
  if (!email || !password || password.length < 8) {
    console.error('Usage: npm run reset-admin -- <email> <new-password (8+ characters)>');
    process.exit(1);
  }
  if (!process.env.DB_HOST) throw new Error('DB_HOST is not set in api/.env');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'skin_app',
    ...(String(process.env.DB_SSL).toLowerCase() === 'true' ? { ssl: require('aws-ssl-profiles') } : {}),
  });
  try {
    const [[role]] = await conn.query("SELECT id FROM roles WHERE name = 'admin'");
    if (!role) throw new Error('Tables not found - start the server once so it creates them');
    const hash = await hashPassword(password);
    const mail = email.trim().toLowerCase();
    const [res] = await conn.query('UPDATE users SET password_hash = ?, role_id = ?, is_active = 1 WHERE email = ?', [hash, role.id, mail]);
    if (res.affectedRows === 0) {
      await conn.query('INSERT INTO users (name, email, password_hash, role_id) VALUES (?, ?, ?, ?)', ['Administrator', mail, hash, role.id]);
      console.log(`Created admin ${mail}`);
    } else {
      await conn.query('DELETE s FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = ?', [mail]);
      console.log(`Reset password for ${mail} and made sure the account is an active admin`);
    }
  } finally {
    await conn.end();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
