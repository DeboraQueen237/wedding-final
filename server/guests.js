const QRCode = require('qrcode');
const { v4: uuidv4 } = require('uuid');
const { getDB, saveDB } = require('../db/database');

// Génère un QR code dont le contenu est du TEXTE LISIBLE directement après scan
async function generateGuestQR(guestUUID, siteUrl, guestData) {
  let qrText;

  if (guestData) {
    const prenom  = (guestData.prenom || '').toUpperCase();
    const nom     = (guestData.nom    || '').toUpperCase();
    const table   = guestData.numero_table || '?';
    const places  = guestData.nombre_places || 1;
    const rsvp    = guestData.rsvp_status || 'en_attente';
    const statut  = guestData.statut || 'invite';
    const code    = guestUUID.substring(0, 8).toUpperCase();
    const regime  = guestData.regime_alimentaire ? `|REGIME:${guestData.regime_alimentaire}` : '';

    const rsvpLabel = {
      'confirme'   : 'CONFIRME',
      'decline'    : 'ABSENT',
      'en_attente' : 'EN ATTENTE',
      'arrive'     : 'ARRIVE'
    }[rsvp] || rsvp.toUpperCase();

    const statutLabel = {
      'invite'        : 'Invite',
      'invite_honneur': 'Invite d\'honneur',
      'famille'       : 'Famille',
      'temoins'       : 'Temoin'
    }[statut] || statut;

    qrText = [
      `MARIAGE AF | 11.07.2026`,
      `NOM: ${nom}`,
      `PRENOM: ${prenom}`,
      `TABLE: ${table}`,
      `PLACES: ${places}`,
      `STATUT: ${statutLabel}`,
      `RSVP: ${rsvpLabel}`,
      `CODE: ${code}${regime}`
    ].join('\n');
  } else {
    const code = guestUUID.substring(0, 8).toUpperCase();
    qrText = `MARIAGE AF | CODE: ${code}`;
  }

  const dataUrl = await QRCode.toDataURL(qrText, {
    width: 300,
    margin: 2,
    color: { dark: '#1a0a00', light: '#FFFFFF' },
    errorCorrectionLevel: 'M'
  });
  return dataUrl;
}

// Fonction helper pour exécuter des requêtes SELECT avec sql.js
function execSelect(db, sql, params = []) {
  try {
    const stmt = db.prepare(sql);
    if (params.length > 0) {
      stmt.bind(params);
    }
    const result = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      result.push(row);
    }
    stmt.free();
    return result;
  } catch (err) {
    console.error('❌ Erreur SQL:', err.message);
    return [];
  }
}

// Fonction helper pour exécuter des requêtes INSERT/UPDATE
function execRun(db, sql, params = []) {
  try {
    const stmt = db.prepare(sql);
    if (params.length > 0) {
      stmt.bind(params);
    }
    stmt.step();
    stmt.free();
    saveDB();
    return true;
  } catch (err) {
    console.error('❌ Erreur SQL:', err.message);
    return false;
  }
}

async function createGuest(data, siteUrl) {
  const db = await getDB();
  const uuid = uuidv4();
  
  // Nettoyer les données
  const nom = data.nom || 'Invité';
  const prenom = data.prenom || '';
  const email = data.email || '';
  const telephone = data.telephone || '';
  const whatsapp = data.whatsapp || data.telephone || '';
  const statut = data.statut || 'invite';
  const numero_table = data.numero_table || null;
  const nombre_places = data.nombre_places || 1;
  const regime_alimentaire = data.regime_alimentaire || '';
  const notes = data.notes || '';
  
  // Générer le QR avec les données
  const guestDataForQR = {
    nom, prenom, numero_table, nombre_places, 
    statut, regime_alimentaire, rsvp_status: 'en_attente'
  };
  const qrCode = await generateGuestQR(uuid, null, guestDataForQR);

  // Construction de la requête d'insertion
  const insertSql = `INSERT INTO guests (uuid, nom, prenom, email, telephone, whatsapp, statut, numero_table, nombre_places, regime_alimentaire, notes, qr_code, couple_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`;
  
  const result = execRun(db, insertSql, [
    uuid, nom, prenom, email, telephone, whatsapp, statut,
    numero_table, nombre_places, regime_alimentaire, notes, qrCode
  ]);
  
  if (!result) return null;

  // Update table places
  if (numero_table) {
    const updateSql = `UPDATE tables_salle SET places_prises = places_prises + ? WHERE numero = ?`;
    execRun(db, updateSql, [nombre_places, numero_table]);
  }

  // Récupérer l'invité créé
  const guests = execSelect(db, `SELECT * FROM guests WHERE uuid = ?`, [uuid]);
  return guests.length > 0 ? guests[0] : null;
}

async function getGuestByUUID(uuid) {
  const db = await getDB();
  const sql = `SELECT g.*, c.nom_marie, c.nom_mariee, c.date_mariage, c.lieu_mariage, c.adresse_mariage, c.message_invitation, c.couleur_theme
    FROM guests g LEFT JOIN couples c ON g.couple_id = c.id WHERE g.uuid = ?`;
  
  const guests = execSelect(db, sql, [uuid]);
  return guests.length > 0 ? guests[0] : null;
}

async function getAllGuests() {
  const db = await getDB();
  const guests = execSelect(db, `SELECT * FROM guests ORDER BY created_at DESC`);
  return guests;
}

async function updateGuestRSVP(uuid, status) {
  const db = await getDB();
  const sql = `UPDATE guests SET rsvp_status = ?, updated_at = datetime('now') WHERE uuid = ?`;
  execRun(db, sql, [status, uuid]);
}

async function getStats() {
  const db = await getDB();
  const stats = {};

  const total = execSelect(db, "SELECT COUNT(*) as count FROM guests");
  stats.total = total.length > 0 ? total[0].count : 0;

  const confirmed = execSelect(db, "SELECT COUNT(*) as count FROM guests WHERE rsvp_status = 'confirme'");
  stats.confirmed = confirmed.length > 0 ? confirmed[0].count : 0;

  const pending = execSelect(db, "SELECT COUNT(*) as count FROM guests WHERE rsvp_status = 'en_attente'");
  stats.pending = pending.length > 0 ? pending[0].count : 0;

  const declined = execSelect(db, "SELECT COUNT(*) as count FROM guests WHERE rsvp_status = 'decline'");
  stats.declined = declined.length > 0 ? declined[0].count : 0;

  const honorGuests = execSelect(db, "SELECT COUNT(*) as count FROM guests WHERE statut = 'invite_honneur'");
  stats.honorGuests = honorGuests.length > 0 ? honorGuests[0].count : 0;

  const inviteSent = execSelect(db, "SELECT COUNT(*) as count FROM guests WHERE invitation_envoyee = 1 OR invitation_email_envoyee = 1");
  stats.inviteSent = inviteSent.length > 0 ? inviteSent[0].count : 0;

  const daysLeft = Math.ceil((new Date('2026-07-11') - new Date()) / (1000 * 60 * 60 * 24));
  stats.daysLeft = daysLeft;

  return stats;
}

async function initDefaultTables() {
  const db = await getDB();
  const existing = execSelect(db, "SELECT COUNT(*) as count FROM tables_salle");
  if (existing[0]?.count === 0) {
    for (let i = 1; i <= 20; i++) {
      execRun(db, `INSERT OR IGNORE INTO tables_salle (numero, nom, capacite) VALUES (?, ?, 8)`, [i, `Table ${i}`]);
    }
    saveDB();
  }
}

module.exports = { generateGuestQR, createGuest, getGuestByUUID, getAllGuests, updateGuestRSVP, getStats, initDefaultTables };