const nodemailer = require('nodemailer');

function getTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: false,
    auth: {
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || ''
    },
    tls: {
      rejectUnauthorized: false
    }
  });
}

async function sendInvitationEmail({ to, guestName, qrCodeDataUrl, coupleInfo, guestUUID }) {
  const transporter = getTransporter();
  const siteUrl = process.env.SITE_URL || 'http://localhost:3000';
  const guestUrl = `${siteUrl}/guest/${guestUUID}`;

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { margin: 0; padding: 0; background: #1a0a00; font-family: Georgia, serif; }
    .container { max-width: 600px; margin: 0 auto; background: linear-gradient(135deg, #1a0a00 0%, #2d1500 50%, #1a0a00 100%); }
    .header { text-align: center; padding: 40px 20px 20px; }
    .names { font-size: 42px; color: #c9a96e; font-style: italic; text-shadow: 0 0 30px rgba(201,169,110,0.5); letter-spacing: 3px; }
    .ampersand { font-size: 56px; color: #e8c07d; }
    .date-badge { background: rgba(201,169,110,0.15); border: 1px solid #c9a96e; border-radius: 50px; padding: 12px 30px; display: inline-block; margin: 20px 0; color: #c9a96e; font-size: 16px; letter-spacing: 4px; text-transform: uppercase; }
    .divider { width: 200px; height: 1px; background: linear-gradient(to right, transparent, #c9a96e, transparent); margin: 20px auto; }
    .content { padding: 20px 40px; text-align: center; color: #d4b896; line-height: 1.8; font-size: 16px; }
    .qr-section { background: rgba(255,255,255,0.05); border: 1px solid rgba(201,169,110,0.3); border-radius: 16px; padding: 30px; margin: 30px 0; text-align: center; }
    .qr-title { color: #c9a96e; font-size: 14px; letter-spacing: 3px; text-transform: uppercase; margin-bottom: 20px; }
    .qr-img { border: 3px solid #c9a96e; border-radius: 8px; padding: 10px; background: white; }
    .cta-btn { display: inline-block; background: linear-gradient(135deg, #c9a96e, #e8c07d); color: #1a0a00; padding: 16px 40px; border-radius: 50px; text-decoration: none; font-size: 16px; font-weight: bold; letter-spacing: 2px; text-transform: uppercase; margin: 20px 0; }
    .footer { text-align: center; padding: 30px; color: #6b5a4e; font-size: 13px; border-top: 1px solid rgba(201,169,110,0.2); }
    .hearts { color: #c9a96e; font-size: 20px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="names">
        ${coupleInfo.nom_marie} <span class="ampersand">&</span> ${coupleInfo.nom_mariee}
      </div>
      <div class="date-badge">11 Juillet 2026</div>
      <div class="divider"></div>
      <p style="color:#d4b896; font-size:18px; font-style:italic;">Vous êtes cordialement invité(e)</p>
    </div>
    
    <div class="content">
      <p>Cher(e) <strong style="color:#c9a96e">${guestName}</strong>,</p>
      <p>${coupleInfo.message_invitation || 'Avec immense joie, nous vous convions à partager ce moment unique et inoubliable de notre vie.'}</p>
      <p><strong style="color:#c9a96e">📍 ${coupleInfo.lieu_mariage || 'Yaoundé, Cameroun'}</strong></p>
      <p><strong style="color:#c9a96e">📅 Samedi 11 Juillet 2026</strong></p>
    </div>

    <div class="qr-section">
      <div class="qr-title">🎟️ Votre Billet d'Entrée Personnel</div>
      <img src="${qrCodeDataUrl}" alt="QR Code" class="qr-img" width="200" height="200" />
      <p style="color:#a09080; font-size:13px; margin-top:15px;">Présentez ce QR code à l'entrée le jour J</p>
    </div>

    <div style="text-align:center; padding: 20px 40px;">
      <a href="${guestUrl}" class="cta-btn">Confirmer ma présence (RSVP)</a>
      <p style="color:#a09080; font-size:13px;">Ou retrouvez toutes les informations sur notre site</p>
    </div>

    <div class="footer">
      <div class="hearts">♥ ♥ ♥</div>
      <p>Avec tout notre amour,<br><em style="color:#c9a96e">${coupleInfo.nom_marie} & ${coupleInfo.nom_mariee}</em></p>
    </div>
  </div>
</body>
</html>`;

  await transporter.sendMail({
    from: `"${coupleInfo.nom_marie} & ${coupleInfo.nom_mariee} 💍" <${process.env.SMTP_USER}>`,
    to: to,
    subject: `💍 Invitation au Mariage de ${coupleInfo.nom_marie} & ${coupleInfo.nom_mariee} - 11 Juillet 2026`,
    html: html
  });
}

module.exports = { sendInvitationEmail };