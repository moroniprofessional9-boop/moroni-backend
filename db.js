const Database = require('better-sqlite3');
const db = new Database('store.db');

db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT,
  description TEXT,
  price REAL,
  stock INTEGER,
  image TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT,
  email TEXT UNIQUE,
  password TEXT,
  points INTEGER DEFAULT 0,
  user_type TEXT DEFAULT 'private',
  vat_number TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  items_json TEXT,
  subtotal REAL,
  discount REAL,
  total REAL,
  status TEXT,
  created_at TEXT
);
`);

try { db.prepare("ALTER TABLE users ADD COLUMN user_type TEXT DEFAULT 'private'").run(); } catch(e){}
try { db.prepare("ALTER TABLE users ADD COLUMN vat_number TEXT DEFAULT ''").run(); } catch(e){}
try { db.prepare("ALTER TABLE orders ADD COLUMN subtotal REAL DEFAULT 0").run(); } catch(e){}
try { db.prepare("ALTER TABLE orders ADD COLUMN discount REAL DEFAULT 0").run(); } catch(e){}

const count = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
if (count === 0) {
  const insert = db.prepare('INSERT INTO products (id, name, description, price, stock, image) VALUES (?, ?, ?, ?, ?, ?)');
  const sample = [
    ['p01','Cemento Portland 25kg','Cemento Portland per strutture - sacco da 25kg',7.50,120,'https://via.placeholder.com/400x300?text=Cemento+25kg'],
    ['p02','Sabbia da costruzione 1m³','Sabbia lavata per calcestruzzo - 1 metro cubo',30.00,50,'https://via.placeholder.com/400x300?text=Sabbia+1m3'],
    ['p03','Mattoni pieni 24x12x6','Mattoni pieni standard 24x12x6 cm',0.80,2000,'https://via.placeholder.com/400x300?text=Mattoni']
  ];
  sample.forEach(r => insert.run(...r));
}

module.exports = db;
