const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'wedding.db');
let db = null;
let SQL = null;

async function getDB() {
  if (db) return db;
  SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  initSchema();
  saveDB();
  return db;
}

function saveDB() {
  if (db) {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
  }
}

function initSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS couples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nom_marie TEXT NOT NULL,
      nom_mariee TEXT NOT NULL,
      email_marie TEXT,
      email_mariee TEXT,
      whatsapp_marie TEXT,
      whatsapp_mariee TEXT,
      date_mariage TEXT DEFAULT '2026-07-11',
      lieu_mariage TEXT,
      adresse_mariage TEXT,
      photo_couple TEXT,
      message_invitation TEXT,
      couleur_theme TEXT DEFAULT '#c9a96e',
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      couple_id INTEGER,
      otp_secret TEXT,
      last_login TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT UNIQUE NOT NULL,
      nom TEXT NOT NULL,
      prenom TEXT,
      email TEXT,
      telephone TEXT,
      whatsapp TEXT,
      statut TEXT DEFAULT 'invite',
      numero_table INTEGER,
      nombre_places INTEGER DEFAULT 1,
      regime_alimentaire TEXT,
      rsvp_status TEXT DEFAULT 'en_attente',
      qr_code TEXT,
      invitation_envoyee INTEGER DEFAULT 0,
      invitation_email_envoyee INTEGER DEFAULT 0,
      notes TEXT,
      couple_id INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS tables_salle (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      numero INTEGER UNIQUE NOT NULL,
      nom TEXT,
      capacite INTEGER DEFAULT 8,
      places_prises INTEGER DEFAULT 0,
      description TEXT,
      couple_id INTEGER DEFAULT 1
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guest_id INTEGER,
      type TEXT,
      contenu TEXT,
      statut TEXT DEFAULT 'envoye',
      sent_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions_auth (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      token TEXT UNIQUE,
      expires_at TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // Insert default couple if not exists
  const couple = db.exec("SELECT id FROM couples LIMIT 1");
  if (!couple.length || !couple[0].values.length) {
    db.run(`INSERT INTO couples (nom_marie, nom_mariee, date_mariage, lieu_mariage, adresse_mariage, message_invitation) 
            VALUES ('Abdel', 'Fadila', '2026-07-11', 'Yaoundé, Cameroun', 'Salle des fêtes de Yaoundé', 
            'Avec joie et amour, nous vous convions à célébrer notre union sacrée.')`);
  }

  saveDB();
}

module.exports = { getDB, saveDB };
