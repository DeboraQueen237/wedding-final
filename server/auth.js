const bcrypt = require('bcryptjs');
const { getDB, saveDB } = require('../db/database');
const { v4: uuidv4 } = require('uuid');

async function requireAuth(req, res, next) {
  if (req.session && req.session.adminId) {
    return next();
  }
  res.redirect('/admin/login');
}

async function setupDefaultAdmin() {
  const db = await getDB();
  const existing = db.exec("SELECT id FROM admins LIMIT 1");
  if (!existing.length || !existing[0].values.length) {
    const hash = await bcrypt.hash('Admin2026!', 10);
    db.run(`INSERT INTO admins (username, password_hash, role, couple_id) VALUES (?, ?, 'superadmin', 1)`,
      ['admin', hash]);
    saveDB();
    console.log('✅ Admin par défaut créé: admin / Admin2026!');
  }
}

async function login(username, password) {
  const db = await getDB();
  const result = db.exec(`SELECT * FROM admins WHERE username = ?`, [username]);
  if (!result.length || !result[0].values.length) return null;

  const cols = result[0].columns;
  const row = result[0].values[0];
  const admin = {};
  cols.forEach((c, i) => admin[c] = row[i]);

  const valid = await bcrypt.compare(password, admin.password_hash);
  if (!valid) return null;

  db.run(`UPDATE admins SET last_login = datetime('now') WHERE id = ?`, [admin.id]);
  saveDB();
  return admin;
}

module.exports = { requireAuth, setupDefaultAdmin, login };
