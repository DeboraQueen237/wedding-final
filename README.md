# 💍 Site de Mariage — Abdel & Fadila (11 Juillet 2026)

## Architecture

```
wedding-final/
├── server.js          → Serveur Express (Node.js)
├── package.json       → Dépendances
├── .env               → Configuration (créez depuis .env.example)
├── .env.example       → Template de configuration
├── db/
│   ├── database.js    → SQLite (sql.js) — base de données
│   └── wedding.db     → Base de données (créée automatiquement)
├── public/            → 🔐 CÔTÉ MARIÉS (admin)
│   ├── login.html     → Page de connexion
│   └── dashboard.html → Tableau de bord complet
├── guest-site/        → 👥 CÔTÉ INVITÉS (public)
│   ├── index.html     → Site invité (design luxe)
│   ├── wedding-audio.mpeg → Musique
│   └── 404.html       → Page d'erreur
└── server/
    ├── auth.js        → Authentification
    ├── guests.js      → Gestion des invités
    └── email.js       → Envoi d'emails

## Routes principales

### Côté Mariés (protégé par mot de passe)
- GET /admin/login       → Connexion
- GET /admin/dashboard   → Tableau de bord
- POST /api/guests       → Créer un invité
- DELETE /api/guests/:id → Supprimer un invité

### Côté Invités (public)
- GET /guest/:uuid       → Page invitation personnalisée
- POST /api/rsvp/search  → Rechercher son nom
- POST /api/guest/:uuid/rsvp → Confirmer présence
- POST /api/voice/save   → Sauvegarder transcription vocale

## Installation locale

```bash
npm install
cp .env.example .env
# Éditez .env avec vos paramètres
node server.js
```

Accès : http://localhost:3000/admin/login
Login : admin / Admin2026!

## Déploiement Railway (recommandé — GRATUIT)

Voir le guide de déploiement dans cette discussion.
