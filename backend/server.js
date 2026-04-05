const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('fs');
const multer = require('multer');
const { createCarStore } = require('./carDb');

const app = express();
const projectRoot = path.join(__dirname, '..');
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Dossier uploads : toujours relatif au fichier server.js (évite les erreurs si cwd ≠ backend/)
const imagesDir = path.join(__dirname, '../images');
if (!fs.existsSync(imagesDir)) {
  fs.mkdirSync(imagesDir, { recursive: true });
}

// Configuration de multer pour l'upload d'images
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, imagesDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safe = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`;
    cb(null, safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }
});

// Middleware (les fichiers statiques sont montés après les routes /api — voir fin de fichier)
app.use(cors());
app.use(express.json({ type: 'application/json' }));

// Middleware pour vérifier l'authentification admin
function checkAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  
  if (!token || token !== 'admin-token-secure') {
    return res.status(401).json({ error: 'Non autorisé' });
  }
  
  next();
}

// Route de connexion
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  
  // Vérification des identifiants
  if (username === 'admin' && password === 'admin123') {
    res.json({ 
      success: true, 
      token: 'admin-token-secure',
      message: 'Connexion réussie'
    });
  } else {
    res.status(401).json({ 
      success: false, 
      message: 'Nom d\'utilisateur ou mot de passe incorrect' 
    });
  }
});

// Route de déconnexion
app.post('/api/logout', (req, res) => {
  res.json({ success: true, message: 'Déconnexion réussie' });
});

/** Catalogue voitures : SQLite (data/luxeauto.sqlite) — branché après createCarStore() */
function registerCarRoutes(app, carsStore) {
  app.get('/api/cars', (req, res) => {
    try {
      res.json(carsStore.getAll());
    } catch (error) {
      console.error('GET /api/cars', error);
      res.status(500).json({ error: 'Erreur lors de la lecture des données' });
    }
  });

  app.post('/api/cars', checkAuth, (req, res) => {
    try {
      console.log('POST /api/cars - enregistrement base');
      if (!req.body || typeof req.body !== 'object' || Object.keys(req.body).length === 0) {
        return res.status(400).json({ error: 'Données invalides' });
      }
      const newCar = carsStore.insert(req.body);
      console.log('Voiture en base:', newCar.id, newCar.name);
      res.json(newCar);
    } catch (error) {
      console.error('Erreur ajout voiture:', error);
      res.status(500).json({ error: 'Erreur lors de l\'ajout de la voiture' });
    }
  });

  app.put('/api/cars/:id', checkAuth, (req, res) => {
    try {
      if (!req.body || typeof req.body !== 'object' || Object.keys(req.body).length === 0) {
        return res.status(400).json({ error: 'Données invalides' });
      }
      const updated = carsStore.update(req.params.id, req.body);
      if (updated) {
        res.json(updated);
      } else {
        res.status(404).json({ error: 'Voiture non trouvée' });
      }
    } catch (error) {
      console.error('Erreur modification voiture:', error);
      res.status(500).json({ error: 'Erreur lors de la modification de la voiture' });
    }
  });

  app.delete('/api/cars/:id', checkAuth, (req, res) => {
    try {
      const deleted = carsStore.delete(req.params.id);
      if (deleted) {
        res.json(deleted);
      } else {
        res.status(404).json({ error: 'Voiture non trouvée' });
      }
    } catch (error) {
      console.error('DELETE /api/cars', error);
      res.status(500).json({ error: 'Erreur lors de la suppression de la voiture' });
    }
  });
}

// Routes pour les paniers des clients
app.get('/api/carts', checkAuth, (req, res) => {
  try {
    console.log('GET /api/carts - Lecture des paniers');
    const cartsFile = path.join(__dirname, '../data/carts.json');
    
    if (!fs.existsSync(cartsFile)) {
      console.log('Fichier paniers inexistant, création');
      fs.writeFileSync(cartsFile, JSON.stringify([], null, 2));
      return res.json([]);
    }
    
    const carts = JSON.parse(fs.readFileSync(cartsFile, 'utf8'));
    console.log('Paniers trouvés:', carts.length);
    res.json(carts);
  } catch (error) {
    console.error('Erreur lecture paniers:', error);
    res.status(500).json({ error: 'Erreur lors de la lecture des paniers' });
  }
});

app.post('/api/carts', (req, res) => {
  try {
    console.log('POST /api/carts - Création / mise à jour panier');
    console.log('Données reçues:', req.body);

    const cartsFile = path.join(__dirname, '../data/carts.json');
    const dataDir = path.dirname(cartsFile);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    let carts = [];
    if (fs.existsSync(cartsFile)) {
      carts = JSON.parse(fs.readFileSync(cartsFile, 'utf8'));
    }

    const clientId = req.body.clientId && String(req.body.clientId).trim() ? String(req.body.clientId).trim() : null;
    const now = new Date().toISOString();
    const payload = {
      customerName: req.body.customerName || 'Client site web',
      customerPhone: req.body.customerPhone || '',
      customerEmail: req.body.customerEmail || '',
      items: Array.isArray(req.body.items) ? req.body.items : [],
      total: typeof req.body.total === 'number' ? req.body.total : parseFloat(req.body.total) || 0,
      status: 'pending',
      updatedAt: now
    };

    let saved;
    if (clientId) {
      const index = carts.findIndex((c) => c.clientId === clientId);
      if (index !== -1) {
        saved = {
          ...carts[index],
          ...payload,
          clientId,
          id: carts[index].id
        };
        carts[index] = saved;
        console.log('Panier mis à jour (clientId):', clientId);
      } else {
        saved = {
          id: Date.now(),
          clientId,
          ...payload,
          createdAt: now
        };
        carts.push(saved);
        console.log('Nouveau panier (clientId):', clientId);
      }
    } else {
      saved = {
        id: Date.now(),
        ...payload,
        createdAt: now
      };
      carts.push(saved);
      console.log('Nouveau panier (sans clientId)');
    }

    fs.writeFileSync(cartsFile, JSON.stringify(carts, null, 2));
    console.log('Panier enregistré sur disque');
    res.json(saved);
  } catch (error) {
    console.error('Erreur sauvegarde panier:', error);
    res.status(500).json({ error: 'Erreur lors de la sauvegarde du panier' });
  }
});

app.put('/api/carts/:id', checkAuth, (req, res) => {
  try {
    const cartsFile = path.join(__dirname, '../data/carts.json');
    let carts = [];
    
    if (fs.existsSync(cartsFile)) {
      carts = JSON.parse(fs.readFileSync(cartsFile, 'utf8'));
    }
    
    const index = carts.findIndex(cart => cart.id === parseInt(req.params.id));
    if (index !== -1) {
      carts[index] = { ...carts[index], ...req.body, updatedAt: new Date().toISOString() };
      fs.writeFileSync(cartsFile, JSON.stringify(carts, null, 2));
      res.json(carts[index]);
    } else {
      res.status(404).json({ error: 'Panier non trouvé' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Erreur lors de la mise à jour du panier' });
  }
});

app.delete('/api/carts/:id', checkAuth, (req, res) => {
  try {
    const cartsFile = path.join(__dirname, '../data/carts.json');
    let carts = [];
    
    if (fs.existsSync(cartsFile)) {
      carts = JSON.parse(fs.readFileSync(cartsFile, 'utf8'));
    }
    
    const index = carts.findIndex(cart => cart.id === parseInt(req.params.id));
    if (index !== -1) {
      const deletedCart = carts.splice(index, 1)[0];
      fs.writeFileSync(cartsFile, JSON.stringify(carts, null, 2));
      res.json(deletedCart);
    } else {
      res.status(404).json({ error: 'Panier non trouvé' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Erreur lors de la suppression du panier' });
  }
});

const ordersFile = path.join(__dirname, 'orders.json');

if (!fs.existsSync(ordersFile)) {
  fs.writeFileSync(ordersFile, JSON.stringify([], null, 2));
}

app.get('/api/orders', (req, res) => {
  try {
    const orders = JSON.parse(fs.readFileSync(ordersFile, 'utf8'));
    res.json(orders);
  } catch (error) {
    res.status(500).json({ error: 'Erreur lors de la lecture des commandes' });
  }
});

app.post('/api/orders', (req, res) => {
  try {
    const orders = JSON.parse(fs.readFileSync(ordersFile, 'utf8'));
    const newOrder = {
      id: orders.length > 0 ? Math.max(...orders.map(o => o.id)) + 1 : 1,
      ...req.body
    };
    orders.push(newOrder);
    fs.writeFileSync(ordersFile, JSON.stringify(orders, null, 2));
    res.json(newOrder);
  } catch (error) {
    res.status(500).json({ error: 'Erreur lors de l\'enregistrement de la commande' });
  }
});

app.post('/api/upload', (req, res) => {
  // any() : accepte le champ "image" ou un autre nom (certains navigateurs / outils varient)
  upload.any()(req, res, (err) => {
    if (err) {
      console.error('Erreur multer / upload:', err);
      return res.status(500).json({ error: 'Impossible d\'enregistrer le fichier', detail: err.message });
    }
    const files = req.files || [];
    const file =
      files.find((f) => f.mimetype && f.mimetype.startsWith('image/')) || files[0];
    if (!file) {
      return res.status(400).json({ error: 'Aucun fichier uploadé' });
    }
    res.json({
      filename: file.filename,
      path: `/images/${file.filename}`
    });
  });
});

// Route de santé pour vérifier que le backend est en ligne
app.get('/test-panier', (req, res) => {
  res.sendFile(path.join(__dirname, '../test-panier.html'));
});

// Servir le frontend
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

app.get('/admin', (req, res) => {
  const adminFile = path.join(__dirname, '../frontend/admin.html');
  console.log('Tentative de servir:', adminFile);
  console.log('Fichier existe:', fs.existsSync(adminFile));
  
  if (fs.existsSync(adminFile)) {
    res.sendFile(adminFile);
  } else {
    res.status(404).send('Page admin non trouvée');
  }
});

async function start() {
  const carsStore = await createCarStore(projectRoot);
  registerCarRoutes(app, carsStore);
  // Statique après les routes /api (y compris /api/cars enregistrées ci-dessus)
  app.use('/images', express.static(path.join(__dirname, '../images')));
  app.use(express.static(path.join(__dirname, '../frontend')));
  app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
    console.log(`Admin: http://localhost:${PORT}/admin`);
    console.log('Voitures : base SQLite (data/luxeauto.sqlite)');
  });
}

start().catch((err) => {
  console.error('Impossible de démarrer (base de données / sql.js) :', err);
  process.exit(1);
});
