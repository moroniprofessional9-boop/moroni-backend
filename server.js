const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const db = require('./db');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const JWT_SECRET = process.env.JWT_SECRET || 'cambia_questa_chiave_in_produzione';
const app = express();
app.use(cors());
app.use(bodyParser.json());

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).send({ error: 'No token' });
  const token = auth.split(' ')[1];
  try {
    const data = jwt.verify(token, JWT_SECRET);
    req.user = data;
    next();
  } catch (e) {
    res.status(401).send({ error: 'Invalid token' });
  }
}

function adminMiddleware(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.admin_token;
  const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'admin_secret_changeit';
  if (token === ADMIN_TOKEN) return next();
  return res.status(401).send({ error: 'No admin token or invalid' });
}

app.get('/api/products', (req, res) => {
  const products = db.prepare('SELECT * FROM products').all();
  res.send(products);
});

app.get('/api/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!p) return res.status(404).send({ error: 'Not found' });
  res.send(p);
});

app.get('/api/contacts', (req, res) => {
  res.send({
    phone: '+39 0123 456789',
    email: 'info@moroniapp.it',
    address: 'Via Esempio 1, Città'
  });
});

app.post('/api/register', async (req, res) => {
  const { name, email, password, user_type, vat_number } = req.body;
  if (!email || !password) return res.status(400).send({ error: 'Missing fields' });
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(400).send({ error: 'User exists' });
  const hash = await bcrypt.hash(password, 10);
  const id = uuidv4();
  const ut = user_type === 'company' ? 'company' : 'private';
  db.prepare('INSERT INTO users (id, name, email, password, points, user_type, vat_number) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, name||'', email, hash, 0, ut, vat_number || '');
  const token = jwt.sign({ id, email }, JWT_SECRET, { expiresIn: '30d' });
  res.send({ token, user: { id, name: name||'', email, points: 0, user_type: ut, vat_number: vat_number||'' } });
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT id, name, email, password, points, user_type, vat_number FROM users WHERE email = ?').get(email);
  if (!user) return res.status(400).send({ error: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(400).send({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '30d' });
  res.send({ token, user: { id: user.id, name: user.name, email: user.email, points: user.points, user_type: user.user_type, vat_number: user.vat_number } });
});

app.get('/api/profile', authMiddleware, (req, res) => {
  const u = db.prepare('SELECT id, name, email, points, user_type, vat_number FROM users WHERE id = ?').get(req.user.id);
  res.send(u);
});

app.post('/api/orders', authMiddleware, (req, res) => {
  const { items } = req.body;
  if (!items or !Array.isArray(items) or items.length === 0) return res.status(400).send({ error: 'Empty cart' });
  // fetch fresh product prices from DB
  let subtotal = 0;
  const detailed = [];
  for (const it of items) {
    const p = db.prepare('SELECT id, name, price, stock FROM products WHERE id = ?').get(it.id);
    if (!p) return res.status(400).send({ error: 'Product not found: ' + it.id });
    const qty = parseInt(it.qty || 1, 10);
    const lineTotal = p.price * qty;
    subtotal += lineTotal;
    detailed.push({ id: p.id, name: p.name, price: p.price, qty, lineTotal });
  }
  // determine user type
  const user = db.prepare('SELECT id, user_type FROM users WHERE id = ?').get(req.user.id);
  let discountRate = 0;
  if (user && user.user_type === 'company') {
    discountRate = subtotal > 1500 ? 0.05 : 0.03;
  }
  const discount = parseFloat((subtotal * discountRate).toFixed(2));
  const total = parseFloat((subtotal - discount).toFixed(2));
  const pointsEarned = Math.floor(total / 100);
  const orderId = uuidv4();
  const stmt = db.prepare('INSERT INTO orders (id, user_id, items_json, subtotal, discount, total, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  stmt.run(orderId, req.user.id, JSON.stringify(detailed), subtotal, discount, total, 'pending', new Date().toISOString());
  db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(pointsEarned, req.user.id);
  res.send({ ok: true, orderId, subtotal, discount, total, pointsEarned });
});

// Admin routes
app.post('/api/admin/products', adminMiddleware, (req, res) => {
  const { id, name, description, price, stock, image } = req.body;
  const pid = id || ('p' + Date.now());
  try {
    db.prepare('INSERT INTO products (id, name, description, price, stock, image) VALUES (?, ?, ?, ?, ?, ?)').run(pid, name, description, price, stock, image);
    res.send({ ok: true, id: pid });
  } catch (e) {
    res.status(500).send({ error: e.message });
  }
});

app.put('/api/admin/products/:id', adminMiddleware, (req, res) => {
  const { name, description, price, stock, image } = req.body;
  try {
    db.prepare('UPDATE products SET name = ?, description = ?, price = ?, stock = ?, image = ? WHERE id = ?')
      .run(name, description, price, stock, image, req.params.id);
    res.send({ ok: true });
  } catch (e) {
    res.status(500).send({ error: e.message });
  }
});

app.delete('/api/admin/products/:id', adminMiddleware, (req, res) => {
  try {
    db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
    res.send({ ok: true });
  } catch (e) {
    res.status(500).send({ error: e.message });
  }
});

app.get('/api/admin/orders', adminMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
  rows.forEach(r => { r.items = JSON.parse(r.items_json); delete r.items_json; });
  res.send(rows);
});

app.put('/api/admin/orders/:id/status', adminMiddleware, (req, res) => {
  const { status } = req.body;
  try {
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
    res.send({ ok: true });
  } catch (e) {
    res.status(500).send({ error: e.message });
  }
});

const PORT = process.env.PORT || 3333;
app.listen(PORT, () => console.log('Backend listening on', PORT));
