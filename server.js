require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const { getDB, saveDB } = require('./db/database');
const { requireAuth, setupDefaultAdmin, login } = require('./server/auth');
const { createGuest, getGuestByUUID, getAllGuests, updateGuestRSVP, getStats, generateGuestQR, initDefaultTables } = require('./server/guests');
const { sendInvitationEmail } = require('./server/email');

const app = express();
const PORT = process.env.PORT || 3000;
const ALT_PORT = process.env.ALT_PORT || 3001;

// ── Port réel (mis à jour au démarrage) ──────────────────────
let ACTUAL_PORT = PORT;

// Récupérer l'IP locale pour afficher l'URL LAN (accès téléphone)
function getLocalIP() {
  const { networkInterfaces } = require('os');
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}

// URL de base réelle utilisée pour les QR codes et liens WhatsApp
function getRuntimeSiteUrl() {
  if (process.env.SITE_URL && !process.env.SITE_URL.includes('localhost')) {
    return process.env.SITE_URL; // URL de production (Railway/Render)
  }
  return `http://${getLocalIP()}:${ACTUAL_PORT}`; // URL LAN locale
}

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/guest-site', express.static(path.join(__dirname, 'guest-site')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'abdel-fadila-2026-secret-key-ultra-secure',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 }
}));

// ========================
// AUTH ROUTES
// ========================
app.get('/admin/login', (req, res) => {
  if (req.session.adminId) return res.redirect('/admin/dashboard');
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const admin = await login(username, password);
    if (!admin) return res.json({ success: false, message: 'Identifiants incorrects' });
    req.session.adminId = admin.id;
    req.session.adminRole = admin.role;
    req.session.adminUsername = admin.username;
    res.json({ success: true, redirect: '/admin/dashboard' });
  } catch (e) {
    res.json({ success: false, message: 'Erreur serveur' });
  }
});

app.get('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/admin/login');
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password || password.length < 6) return res.json({ success: false, message: 'Mot de passe trop court (min 6 caractères)' });
    const hash = await bcrypt.hash(password, 10);
    const db = await getDB();
    db.run('UPDATE admins SET password_hash = ? WHERE id = ?', [hash, req.session.adminId]);
    saveDB();
    res.json({ success: true });
  } catch(e) { res.json({ success: false, message: e.message }); }
});

// Register new admin
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, password, confirmPassword, nom_marie, nom_mariee, email_marie, email_mariee, whatsapp_marie, whatsapp_mariee, lieu_mariage } = req.body;
    if (password !== confirmPassword) return res.json({ success: false, message: 'Les mots de passe ne correspondent pas' });

    const db = await getDB();
    const existing = db.exec(`SELECT id FROM admins WHERE username = ?`, [username]);
    if (existing.length && existing[0].values.length) return res.json({ success: false, message: 'Nom d\'utilisateur déjà pris' });

    const hash = await bcrypt.hash(password, 10);
    db.run(`INSERT INTO admins (username, password_hash, role, couple_id) VALUES (?, ?, 'couple', 1)`, [username, hash]);

    // Update couple info
    db.run(`UPDATE couples SET nom_marie=?, nom_mariee=?, email_marie=?, email_mariee=?, whatsapp_marie=?, whatsapp_mariee=?, lieu_mariage=? WHERE id=1`,
      [nom_marie || 'Abdel', nom_mariee || 'Fadila', email_marie || '', email_mariee || '', whatsapp_marie || '', whatsapp_mariee || '', lieu_mariage || '']);

    saveDB();
    res.json({ success: true, message: 'Compte créé avec succès' });
  } catch (e) {
    console.error(e);
    res.json({ success: false, message: 'Erreur: ' + e.message });
  }
});

// ========================
// ADMIN DASHBOARD
// ========================
app.get('/admin/dashboard', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/admin', (req, res) => res.redirect('/admin/dashboard'));
app.get('/', (req, res) => res.redirect('/admin/dashboard'));

// ========================
// API - COUPLE INFO
// ========================
app.get('/api/couple', requireAuth, async (req, res) => {
  const db = await getDB();
  const result = db.exec("SELECT * FROM couples WHERE id = 1");
  if (!result.length || !result[0].values.length) return res.json({});
  const cols = result[0].columns;
  const row = result[0].values[0];
  const couple = {};
  cols.forEach((c, i) => couple[c] = row[i]);
  res.json(couple);
});

app.put('/api/couple', requireAuth, async (req, res) => {
  const db = await getDB();
  const { nom_marie, nom_mariee, email_marie, email_mariee, whatsapp_marie, whatsapp_mariee, lieu_mariage, adresse_mariage, message_invitation, couleur_theme } = req.body;
  db.run(`UPDATE couples SET nom_marie=?, nom_mariee=?, email_marie=?, email_mariee=?, whatsapp_marie=?, whatsapp_mariee=?, lieu_mariage=?, adresse_mariage=?, message_invitation=?, couleur_theme=? WHERE id=1`,
    [nom_marie, nom_mariee, email_marie, email_mariee, whatsapp_marie, whatsapp_mariee, lieu_mariage, adresse_mariage, message_invitation, couleur_theme]);
  saveDB();
  res.json({ success: true });
});

// ========================
// API - STATS
// ========================
app.get('/api/stats', requireAuth, async (req, res) => {
  const stats = await getStats();
  res.json(stats);
});

// ========================
// API - GUESTS
// ========================
app.get('/api/guests', requireAuth, async (req, res) => {
  const guests = await getAllGuests();
  res.json(guests);
});

app.post('/api/guests', requireAuth, async (req, res) => {
  try {
    const guest = await createGuest(req.body, getRuntimeSiteUrl());
    if (!guest) return res.json({ success: false, message: 'Erreur création invité' });

    // Auto-send WhatsApp/email
    const db = await getDB();
    const coupleResult = db.exec("SELECT * FROM couples WHERE id = 1");
    const cols = coupleResult[0].columns;
    const row = coupleResult[0].values[0];
    const couple = {};
    cols.forEach((c, i) => couple[c] = row[i]);

    let whatsappSent = false;
    let emailSent = false;

    // WhatsApp via wa.me link (stored as message to send)
    if (guest.whatsapp) {
      const siteUrl = getRuntimeSiteUrl();
      const guestUrl = `${siteUrl}/guest/${guest.uuid}`;
      const msg = encodeURIComponent(
        `✨ *Invitation au Mariage* ✨\n\nCher(e) ${guest.nom}${guest.prenom ? ' ' + guest.prenom : ''},\n\n` +
        `${couple.nom_marie} & ${couple.nom_mariee} ont l'immense plaisir de vous inviter à leur mariage célébré le *11 Juillet 2026* à *${couple.lieu_mariage || 'Yaoundé, Cameroun'}*.\n\n` +
        `🎟️ Votre invitation personnelle : ${guestUrl}\n\n` +
        `_Avec tout notre amour_ 💍`
      );
      guest.whatsapp_link = `https://wa.me/${guest.whatsapp.replace(/[^0-9]/g, '')}?text=${msg}`;
      db.run(`UPDATE guests SET invitation_envoyee = 1 WHERE uuid = ?`, [guest.uuid]);
      saveDB();
      whatsappSent = true;
    }

    // Email
    if (guest.email && process.env.SMTP_USER) {
      try {
        await sendInvitationEmail({
          to: guest.email,
          guestName: `${guest.prenom || ''} ${guest.nom}`.trim(),
          qrCodeDataUrl: guest.qr_code,
          coupleInfo: couple,
          guestUUID: guest.uuid
        });
        db.run(`UPDATE guests SET invitation_email_envoyee = 1 WHERE uuid = ?`, [guest.uuid]);
        saveDB();
        emailSent = true;
      } catch (emailErr) {
        console.log('Email non envoyé (config requise):', emailErr.message);
      }
    }

    res.json({ success: true, guest, whatsapp_link: guest.whatsapp_link, whatsappSent, emailSent });
  } catch (e) {
    console.error(e);
    res.json({ success: false, message: e.message });
  }
});

app.get('/api/guests/:id', requireAuth, async (req, res) => {
  const db = await getDB();
  const result = db.exec(`SELECT * FROM guests WHERE id = ?`, [req.params.id]);
  if (!result.length || !result[0].values.length) return res.json(null);
  const cols = result[0].columns;
  const row = result[0].values[0];
  const guest = {};
  cols.forEach((c, i) => guest[c] = row[i]);
  res.json(guest);
});

// Régénérer les QR codes de tous les invités avec données en texte
app.post('/api/regenerate-qr', requireAuth, async (req, res) => {
  try {
    const db = await getDB();
    // Récupérer toutes les données nécessaires pour chaque invité
    const result = db.exec(`SELECT id, uuid, nom, prenom, numero_table, nombre_places, statut, rsvp_status, regime_alimentaire FROM guests`);
    if (!result.length || !result[0].values.length) return res.json({ success: true, count: 0 });
    const cols = result[0].columns;
    let count = 0;
    for (const row of result[0].values) {
      const g = {};
      cols.forEach((c, i) => g[c] = row[i]);
      const qrCode = await generateGuestQR(g.uuid, null, g);
      db.run(`UPDATE guests SET qr_code = ? WHERE id = ?`, [qrCode, g.id]);
      count++;
    }
    saveDB();
    res.json({ success: true, count, message: `${count} QR codes regeneres avec infos directes` });
  } catch(e) {
    res.json({ success: false, message: e.message });
  }
});

app.put('/api/guests/:id', requireAuth, async (req, res) => {
  const db = await getDB();
  const { nom, prenom, email, telephone, whatsapp, statut, numero_table, nombre_places, rsvp_status, notes } = req.body;
  db.run(`UPDATE guests SET nom=?, prenom=?, email=?, telephone=?, whatsapp=?, statut=?, numero_table=?, nombre_places=?, rsvp_status=?, notes=?, updated_at=datetime('now') WHERE id=?`,
    [nom, prenom, email, telephone, whatsapp, statut, numero_table, nombre_places, rsvp_status, notes, req.params.id]);

  // Régénérer le QR avec les nouvelles données (table, statut, etc. mis à jour)
  try {
    const uuidResult = db.exec(`SELECT uuid FROM guests WHERE id = ?`, [req.params.id]);
    if (uuidResult.length && uuidResult[0].values.length) {
      const uuid = uuidResult[0].values[0][0];
      const guestData = { nom, prenom, numero_table, nombre_places, statut, rsvp_status, regime_alimentaire: req.body.regime_alimentaire || '' };
      const newQR = await generateGuestQR(uuid, null, guestData);
      db.run(`UPDATE guests SET qr_code = ? WHERE id = ?`, [newQR, req.params.id]);
    }
  } catch(e) { console.warn('QR regen error:', e.message); }

  saveDB();
  res.json({ success: true });
});

app.delete('/api/guests/:id', requireAuth, async (req, res) => {
  const db = await getDB();
  db.run(`DELETE FROM guests WHERE id = ?`, [req.params.id]);
  saveDB();
  res.json({ success: true });
});

// Resend invitation
app.post('/api/guests/:id/resend', requireAuth, async (req, res) => {
  const db = await getDB();
  const guestResult = db.exec(`SELECT * FROM guests WHERE id = ?`, [req.params.id]);
  if (!guestResult.length || !guestResult[0].values.length) return res.json({ success: false });

  const cols = guestResult[0].columns;
  const row = guestResult[0].values[0];
  const guest = {};
  cols.forEach((c, i) => guest[c] = row[i]);

  const coupleResult = db.exec("SELECT * FROM couples WHERE id = 1");
  const ccols = coupleResult[0].columns;
  const crow = coupleResult[0].values[0];
  const couple = {};
  ccols.forEach((c, i) => couple[c] = crow[i]);

  const siteUrl = getRuntimeSiteUrl();
  const guestUrl = `${siteUrl}/guest/${guest.uuid}`;
  const msg = encodeURIComponent(
    `✨ *Rappel - Invitation Mariage* ✨\n\nCher(e) ${guest.nom},\n\nNous vous rappelons notre mariage le *11 Juillet 2026*.\n\n🎟️ Votre invitation: ${guestUrl}\n\n_${couple.nom_marie} & ${couple.nom_mariee}_ 💍`
  );
  const whatsappLink = guest.whatsapp ? `https://wa.me/${guest.whatsapp.replace(/[^0-9]/g, '')}?text=${msg}` : null;

  res.json({ success: true, whatsapp_link: whatsappLink });
});

// ========================
// API - QR SCAN (public)
// ========================
app.get('/api/scan/:uuid', async (req, res) => {
  const guest = await getGuestByUUID(req.params.uuid);
  if (!guest) return res.json({ found: false });
  res.json({ found: true, guest: {
    id: guest.id, nom: guest.nom, prenom: guest.prenom,
    statut: guest.statut, numero_table: guest.numero_table,
    rsvp_status: guest.rsvp_status, nombre_places: guest.nombre_places,
    uuid: guest.uuid, qr_code: guest.qr_code
  }});
});

// Mark guest as arrived
// Route publique (pas besoin de login admin pour marquer arrivé à l'entrée)
app.post('/api/scan/:uuid/arrive', async (req, res) => {
  const db = await getDB();
  db.run(`UPDATE guests SET rsvp_status = 'arrive', updated_at = datetime('now') WHERE uuid = ?`, [req.params.uuid]);
  saveDB();
  // Régénérer le QR avec le statut ARRIVE
  try {
    const guest = await getGuestByUUID(req.params.uuid);
    if (guest) {
      const newQR = await generateGuestQR(guest.uuid, null, { ...guest, rsvp_status: 'arrive' });
      db.run(`UPDATE guests SET qr_code = ? WHERE uuid = ?`, [newQR, guest.uuid]);
      saveDB();
    }
  } catch(e) { console.warn('QR regen on arrive:', e.message); }
  res.json({ success: true });
});

// ========================
// GUEST SITE (public RSVP)
// ========================
app.get('/guest/:uuid', async (req, res) => {
  const guest = await getGuestByUUID(req.params.uuid);
  if (!guest) return res.status(404).sendFile(path.join(__dirname, 'guest-site', '404.html'));
  res.sendFile(path.join(__dirname, 'guest-site', 'index.html'));
});

app.get('/api/guest/:uuid', async (req, res) => {
  const guest = await getGuestByUUID(req.params.uuid);
  if (!guest) return res.json({ found: false });
  res.json({ found: true, guest });
});

app.post('/api/guest/:uuid/rsvp', async (req, res) => {
  const { status } = req.body;
  await updateGuestRSVP(req.params.uuid, status);
  // Régénérer le QR avec le nouveau statut RSVP
  try {
    const guest = await getGuestByUUID(req.params.uuid);
    if (guest) {
      const newQR = await generateGuestQR(guest.uuid, null, { ...guest, rsvp_status: status });
      const db = await getDB();
      db.run(`UPDATE guests SET qr_code = ? WHERE uuid = ?`, [newQR, guest.uuid]);
      saveDB();
    }
  } catch(e) { console.warn('QR regen on RSVP:', e.message); }
  res.json({ success: true });
});

// RSVP by name (for guests without direct link)
app.post('/api/rsvp/search', async (req, res) => {
  const { nom } = req.body;
  const db = await getDB();
  const result = db.exec(`SELECT uuid, nom, prenom, statut, numero_table FROM guests WHERE LOWER(nom) LIKE LOWER(?) OR LOWER(prenom || ' ' || nom) LIKE LOWER(?)`,
    [`%${nom}%`, `%${nom}%`]);
  if (!result.length || !result[0].values.length) return res.json({ found: false });
  const cols = result[0].columns;
  const guests = result[0].values.map(row => {
    const g = {}; cols.forEach((c, i) => g[c] = row[i]); return g;
  });
  res.json({ found: true, guests });
});

// ========================
// API - TABLES
// ========================
app.get('/api/tables', requireAuth, async (req, res) => {
  const db = await getDB();
  const result = db.exec(`SELECT t.*, COUNT(g.id) as invites FROM tables_salle t LEFT JOIN guests g ON g.numero_table = t.numero GROUP BY t.id ORDER BY t.numero`);
  if (!result.length || !result[0].values.length) return res.json([]);
  const cols = result[0].columns;
  const tables = result[0].values.map(row => {
    const t = {}; cols.forEach((c, i) => t[c] = row[i]); return t;
  });
  res.json(tables);
});

app.post('/api/tables', requireAuth, async (req, res) => {
  const db = await getDB();
  const { numero, nom, capacite } = req.body;
  db.run(`INSERT OR REPLACE INTO tables_salle (numero, nom, capacite) VALUES (?, ?, ?)`, [numero, nom, capacite]);
  saveDB();
  res.json({ success: true });
});

// ========================
// API - VOICE TRANSCRIPT (public - used by guest site)
// ========================
app.post('/api/voice/save', async (req, res) => {
  const { transcript, parsed } = req.body;
  // Log transcript optionally, save to DB if needed
  console.log('[VOICE] Transcript:', transcript, '| Parsed:', parsed);
  res.json({ success: true, parsed });
});

// ========================
// API - RSVP EMAIL CONFIRM (public - guest confirms via RSVP form with email)
// ========================
app.post('/api/rsvp/email-confirm', async (req, res) => {
  try {
    const { uuid, email } = req.body;
    if (!uuid) return res.json({ success: false, message: 'UUID manquant' });

    const db = await getDB();
    const guestResult = db.exec(`SELECT * FROM guests WHERE uuid = ?`, [uuid]);
    if (!guestResult.length || !guestResult[0].values.length) return res.json({ success: false, message: 'Invité non trouvé' });
    const cols = guestResult[0].columns;
    const row = guestResult[0].values[0];
    const guest = {};
    cols.forEach((c, i) => guest[c] = row[i]);

    const coupleResult = db.exec("SELECT * FROM couples WHERE id = 1");
    const ccols = coupleResult[0].columns;
    const crow = coupleResult[0].values[0];
    const couple = {};
    ccols.forEach((c, i) => couple[c] = crow[i]);

    // Use provided email or guest's email
    const toEmail = email || guest.email;
    if (!toEmail || !process.env.SMTP_USER) {
      return res.json({ success: false, message: 'Email non configuré' });
    }

    await sendInvitationEmail({
      to: toEmail,
      guestName: `${guest.prenom || ''} ${guest.nom}`.trim(),
      qrCodeDataUrl: guest.qr_code,
      coupleInfo: couple,
      guestUUID: guest.uuid
    });

    db.run(`UPDATE guests SET invitation_email_envoyee = 1 WHERE uuid = ?`, [guest.uuid]);
    saveDB();
    res.json({ success: true });
  } catch(e) {
    console.error('[EMAIL CONFIRM ERROR]', e.message);
    res.json({ success: false, message: e.message });
  }
});

// ========================
// PUBLIC COUPLE INFO (for guest site)
// ========================
app.get('/api/public/couple', async (req, res) => {
  const db = await getDB();
  const result = db.exec("SELECT nom_marie, nom_mariee, date_mariage, lieu_mariage, adresse_mariage, message_invitation, couleur_theme FROM couples WHERE id = 1");
  if (!result.length || !result[0].values.length) return res.json({});
  const cols = result[0].columns;
  const row = result[0].values[0];
  const couple = {};
  cols.forEach((c, i) => couple[c] = row[i]);
  res.json(couple);
});

// ========================
// START
// ========================
async function start() {
  await getDB();
  await setupDefaultAdmin();
  await initDefaultTables();

  function tryListen(port) {
    const server = app.listen(port, () => {
      ACTUAL_PORT = port; // ← Met à jour le port réel utilisé
      const localIP = getLocalIP();
      const lanUrl = `http://${localIP}:${port}`;
      console.log(`\n💍 ═══════════════════════════════════════════════════`);
      console.log(`   Mariage Abdel & Fadila — 11 Juillet 2026`);
      console.log(`   ✅ Serveur démarré sur le port ${port}`);
      console.log(`   🖥️  Admin local  : http://localhost:${port}/admin/dashboard`);
      console.log(`   📱  Accès réseau  : ${lanUrl}/admin/dashboard`);
      console.log(`   👥  Site invités  : ${lanUrl}/guest/[UUID]`);
      console.log(`   🔑  Login : admin / Admin2026!`);
      console.log(`══════════════════════════════════════════════════════ 💍\n`);
      if (ACTUAL_PORT !== PORT) {
        console.log(`⚠️  ATTENTION : Port ${PORT} était occupé → serveur sur ${port}`);
        console.log(`   Les nouveaux invités recevront des liens avec le port ${port}`);
        console.log(`   (ou configurez SITE_URL dans .env pour l'URL définitive)\n`);
      }
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`Port ${port} occupé, essai du port ${parseInt(port) + 1}...`);
        tryListen(parseInt(port) + 1);
      } else {
        console.error(err);
      }
    });
  }

  tryListen(PORT);
}

start();
