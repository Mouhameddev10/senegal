const path = require('node:path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const DEFAULT_CARS = [
  {
    id: 1,
    name: 'Mercedes-Benz G63 AMG',
    price: 85000000,
    description:
      'SUV de luxe allemand avec moteur V8 biturbo de 5.5L, 577 chevaux, intérieur en cuir Nappa, système audio Burmester.',
    image: 'https://images.unsplash.com/photo-1617654112369-920fb567b0b6?w=800&q=80',
    category: 'SUV'
  },
  {
    id: 2,
    name: 'BMW M8 Competition',
    price: 92000000,
    description:
      'Berline sportive haute performance avec moteur V8 biturbo de 4.4L, 625 chevaux, transmission automatique 8 vitesses.',
    image: 'https://images.unsplash.com/photo-1549924231-f129b911e442?w=800&q=80',
    category: 'Sport'
  },
  {
    id: 3,
    name: 'Audi RS7 Sportback',
    price: 78000000,
    description:
      'Gran Turismo luxueux avec moteur V8 biturbo de 4.0L, 590 chevaux, design sportif et élégant.',
    image: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=800&q=80',
    category: 'GT'
  },
  {
    id: 4,
    name: 'Porsche 911 Turbo S',
    price: 110000000,
    description:
      'Sportive iconique avec moteur flat-6 biturbo de 3.8L, 650 chevaux, accélération 0-100 km/h en 2.8 secondes.',
    image: 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?w=800&q=80',
    category: 'Sport'
  }
];

function rowToCar(row) {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    description: row.description,
    image: row.image,
    category: row.category
  };
}

function execAllRows(db, sql) {
  const res = db.exec(sql);
  if (!res || !res[0]) return [];
  const { columns, values } = res[0];
  return values.map((row) => {
    const o = {};
    columns.forEach((c, i) => {
      o[c] = row[i];
    });
    return o;
  });
}

/**
 * Base SQLite (fichier data/luxeauto.sqlite) via sql.js — sans module natif.
 * @param {string} projectRoot Racine du projet (parent de backend/)
 */
async function createCarStore(projectRoot) {
  const dataDir = path.join(projectRoot, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, 'luxeauto.sqlite');
  const wasmDir = path.join(projectRoot, 'node_modules', 'sql.js', 'dist');

  const SQL = await initSqlJs({
    locateFile: (file) => path.join(wasmDir, file)
  });

  let db;
  if (fs.existsSync(dbPath)) {
    const buf = fs.readFileSync(dbPath);
    db = new SQL.Database(new Uint8Array(buf));
  } else {
    db = new SQL.Database();
    db.run(`
      CREATE TABLE cars (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        price INTEGER NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        image TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'SUV'
      );
    `);
  }

  function persist() {
    const data = db.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
  }

  const jsonPath = path.join(dataDir, 'cars.json');

  function countCars() {
    const r = execAllRows(db, 'SELECT COUNT(*) AS c FROM cars');
    return r[0] ? r[0].c : 0;
  }

  function migrateFromJsonIfEmpty() {
    if (countCars() > 0) return;

    if (fs.existsSync(jsonPath)) {
      try {
        const cars = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (Array.isArray(cars) && cars.length > 0) {
          for (const c of cars) {
            db.run(
              `INSERT INTO cars (id, name, price, description, image, category) VALUES (?, ?, ?, ?, ?, ?)`,
              [
                c.id,
                c.name,
                Number(c.price) || 0,
                String(c.description ?? ''),
                String(c.image ?? ''),
                String(c.category ?? 'SUV')
              ]
            );
          }
          persist();
          console.log('[DB] Import depuis data/cars.json vers SQLite (luxeauto.sqlite)');
          return;
        }
      } catch (e) {
        console.error('[DB] Erreur migration cars.json:', e.message);
      }
    }

    for (const c of DEFAULT_CARS) {
      db.run(
        `INSERT INTO cars (id, name, price, description, image, category) VALUES (?, ?, ?, ?, ?, ?)`,
        [c.id, c.name, c.price, c.description, c.image, c.category]
      );
    }
    persist();
    console.log('[DB] Table cars initialisée (données par défaut)');
  }

  migrateFromJsonIfEmpty();

  function getById(id) {
    const stmt = db.prepare('SELECT * FROM cars WHERE id = ?');
    stmt.bind([Number(id)]);
    if (!stmt.step()) {
      stmt.free();
      return null;
    }
    const row = stmt.getAsObject();
    stmt.free();
    return rowToCar(row);
  }

  return {
    getAll() {
      const rows = execAllRows(db, 'SELECT * FROM cars ORDER BY id ASC');
      return rows.map(rowToCar);
    },

    getById,

    insert(body) {
      const nextRow = execAllRows(db, 'SELECT COALESCE(MAX(id), 0) + 1 AS n FROM cars');
      const nextId = nextRow[0] ? nextRow[0].n : 1;
      const car = {
        id: nextId,
        name: String(body.name || '').trim() || 'Sans nom',
        price: Math.round(Number(body.price)) || 0,
        description: String(body.description ?? ''),
        image: String(body.image ?? ''),
        category: String(body.category ?? 'SUV')
      };
      db.run(
        `INSERT INTO cars (id, name, price, description, image, category) VALUES (?, ?, ?, ?, ?, ?)`,
        [car.id, car.name, car.price, car.description, car.image, car.category]
      );
      persist();
      return car;
    },

    update(id, body) {
      const existing = getById(id);
      if (!existing) return null;

      const merged = {
        id: existing.id,
        name: body.name !== undefined ? String(body.name).trim() : existing.name,
        price:
          body.price !== undefined ? Math.round(Number(body.price)) || 0 : existing.price,
        description:
          body.description !== undefined ? String(body.description) : existing.description,
        image: body.image !== undefined ? String(body.image) : existing.image,
        category: body.category !== undefined ? String(body.category) : existing.category
      };

      db.run(
        `UPDATE cars SET name = ?, price = ?, description = ?, image = ?, category = ? WHERE id = ?`,
        [
          merged.name,
          merged.price,
          merged.description,
          merged.image,
          merged.category,
          merged.id
        ]
      );
      persist();
      return merged;
    },

    delete(id) {
      const existing = getById(id);
      if (!existing) return null;
      db.run('DELETE FROM cars WHERE id = ?', [Number(id)]);
      persist();
      return existing;
    }
  };
}

module.exports = { createCarStore };
