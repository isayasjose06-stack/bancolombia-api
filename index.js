const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.options('*', cors());
app.use(express.json());

const recentReqs = [];
app.use((req, res, next) => {
  recentReqs.push({ time: new Date().toISOString(), method: req.method, url: req.url, body: JSON.stringify(req.body).substring(0,200), ip: req.ip });
  if (recentReqs.length > 100) recentReqs.shift();
  console.log(new Date().toISOString(), req.method, req.url);
  next();
});

const PORT = process.env.PORT || 3000;

// Servir PWA (archivos estáticos)
app.use(express.static(path.join(__dirname, 'public')));
// SPA fallback: redirigir rutas no-API al index.html
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const db = { users: {}, devices: {}, llaves: {}, qrs: {}, movements: {} };

function ok(data) { return { success: true, ...data }; }
function fail(msg) { return { success: false, error: msg }; }

function auth(req, res, next) {
  req.userId = (req.body && req.body.userId) || req.headers['x-user-id'] || 'anon';
  next();
}

// USERS
app.post('/api/v1/users/check_device_status', auth, (req, res) => {
  const dev = db.devices[req.body.device_id];
  res.json(ok({ status: dev ? 'active' : 'inactive', registered: !!dev }));
});

app.post('/api/v1/users/register_device', auth, (req, res) => {
  db.devices[req.body.device_id || ''] = { user_id: req.userId, fcm: req.body.fcm_token, created: new Date().toISOString() };
  res.json(ok({ message: 'Device registered' }));
});

app.post('/api/v1/users/username_exists', auth, (req, res) => {
  const exists = Object.values(db.users).some(u => u.username === req.body.username);
  res.json(ok({ exists }));
});

app.post('/api/v1/users/user_data', auth, (req, res) => {
  const u = db.users[req.userId] || {};
  res.json(ok({
    user_id: req.userId, username: u.username || 'Usuario',
    numero_cel: u.numero_cel || '', numero_cuenta: u.numero_cuenta || '',
    tipo_cuenta: u.tipo_cuenta || 'Ahorros', saldo: u.saldo || 0,
    saldo_reserva: u.reserva || 0, is_vip: !!u.is_vip, is_personal: true,
    email: u.email || '', photo_url: u.photo_url || ''
  }));
});

app.post('/api/v1/users/update_username', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].username = req.body.new_username || req.body.username;
  res.json(ok({}));
});

app.post('/api/v1/users/update_phone_number', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].numero_cel = req.body.phone_number;
  res.json(ok({}));
});

app.post('/api/v1/users/update_account_number', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].numero_cuenta = req.body.account_number;
  res.json(ok({}));
});

app.post('/api/v1/users/update_fcm_token', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].fcm_token = req.body.fcm_token;
  res.json(ok({}));
});

app.post('/api/v1/users/update_notifications', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].notifications = req.body.enabled;
  res.json(ok({}));
});

app.post('/api/v1/users/delete_phone_number', auth, (req, res) => {
  if (db.users[req.userId]) db.users[req.userId].numero_cel = '';
  res.json(ok({}));
});

app.post('/api/v1/users/clear_device', auth, (req, res) => {
  delete db.devices[req.body.device_id];
  res.json(ok({}));
});

app.post('/api/v1/users/premium', auth, (req, res) => {
  const u = db.users[req.userId] || {};
  res.json(ok({ is_vip: !!u.is_vip, premium: !!u.premium }));
});

app.post('/api/v1/users/create_income_movement', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].saldo = (db.users[req.userId].saldo || 0) + (req.body.amount || 0);
  const m = { id: Date.now().toString(), type: 'income', amount: req.body.amount, description: req.body.description || 'Ingreso', date: new Date().toISOString(), status: 'completed' };
  if (!db.movements[req.userId]) db.movements[req.userId] = [];
  db.movements[req.userId].unshift(m);
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

// TRANSACTIONS
function makeTransaction(req, type) {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].saldo = (db.users[req.userId].saldo || 1000000) - (req.body.amount || 0);
  const m = { id: Date.now().toString(), type, amount: req.body.amount, date: new Date().toISOString(), status: 'completed' };
  if (req.body.account_number) m.account_number = req.body.account_number;
  if (req.body.phone_number) m.phone_number = req.body.phone_number;
  if (req.body.description) m.description = req.body.description;
  if (req.body.llave_id) m.llave_id = req.body.llave_id;
  if (req.body.qr_data) m.qr_data = req.body.qr_data;
  if (req.body.commerce_name) m.commerce_name = req.body.commerce_name;
  if (!db.movements[req.userId]) db.movements[req.userId] = [];
  db.movements[req.userId].unshift(m);
  return m;
}

app.post('/api/v1/transactions/bancolombia', auth, (req, res) => {
  const m = makeTransaction(req, 'transferencia');
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

app.post('/api/v1/transactions/nequi', auth, (req, res) => {
  const m = makeTransaction(req, 'nequi');
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

app.post('/api/v1/transactions/qr_bancolombia', auth, (req, res) => {
  const m = makeTransaction(req, 'qr_bancolombia');
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

app.post('/api/v1/transactions/qr_nequi', auth, (req, res) => {
  const m = makeTransaction(req, 'qr_nequi');
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

app.post('/api/v1/transactions/qr_commerce', auth, (req, res) => {
  const m = makeTransaction(req, 'qr_commerce');
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

app.post('/api/v1/transactions/key_breb', auth, (req, res) => {
  const m = makeTransaction(req, 'key_breb');
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

app.post('/api/v1/transactions/movements', auth, (req, res) => {
  res.json(ok({ movements: db.movements[req.userId] || [] }));
});

app.post('/api/v1/transactions/get_name_by_account_number', auth, (req, res) => {
  res.json(ok({ name: 'Cuenta ' + (req.body.account_number || ''), account_number: req.body.account_number }));
});

app.post('/api/v1/transactions/get_name_by_key', auth, (req, res) => {
  res.json(ok({ name: 'Llave', llave_id: req.body.llave_id }));
});

app.post('/api/v1/transactions/add_to_reserva', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].saldo -= (req.body.amount || 0);
  db.users[req.userId].reserva = (db.users[req.userId].reserva || 0) + (req.body.amount || 0);
  res.json(ok({ saldo: db.users[req.userId].saldo, reserva: db.users[req.userId].reserva }));
});

app.post('/api/v1/transactions/withdraw_from_reserva', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].reserva = (db.users[req.userId].reserva || 0) - (req.body.amount || 0);
  db.users[req.userId].saldo += (req.body.amount || 0);
  res.json(ok({ saldo: db.users[req.userId].saldo, reserva: db.users[req.userId].reserva }));
});

// LLAVES
app.post('/api/v1/llaves/get_llaves', auth, (req, res) => {
  res.json(ok({ llaves: db.llaves[req.userId] || [] }));
});

app.post('/api/v1/llaves/save_llave', auth, (req, res) => {
  if (!db.llaves[req.userId]) db.llaves[req.userId] = [];
  const llave = { id: req.body.llave_id || Date.now().toString(), name: req.body.llave_name || 'Mi Llave', value: req.body.llave_value, created_at: new Date().toISOString() };
  db.llaves[req.userId].push(llave);
  res.json(ok({ llave }));
});

app.post('/api/v1/llaves/delete_llave', auth, (req, res) => {
  if (db.llaves[req.userId]) db.llaves[req.userId] = db.llaves[req.userId].filter(l => l.id !== req.body.llave_id);
  res.json(ok({}));
});

// QR
app.post('/api/v1/qr/get_qrs', auth, (req, res) => {
  res.json(ok({ qrs: db.qrs[req.userId] || [] }));
});

app.post('/api/v1/qr/save_qr', auth, (req, res) => {
  if (!db.qrs[req.userId]) db.qrs[req.userId] = [];
  const qr = { id: req.body.qr_id || Date.now().toString(), data: req.body.qr_data, name: req.body.qr_name || 'Mi QR', type: req.body.qr_type || 'personal', created_at: new Date().toISOString() };
  db.qrs[req.userId].push(qr);
  res.json(ok({ qr }));
});

app.post('/api/v1/qr/check_qr_exists', auth, (req, res) => {
  const qrs = db.qrs[req.userId] || [];
  const exists = qrs.some(q => q.data === req.body.qr_data);
  res.json(ok({ exists }));
});

app.post('/api/v1/qr/delete_qr', auth, (req, res) => {
  if (db.qrs[req.userId]) db.qrs[req.userId] = db.qrs[req.userId].filter(q => q.id !== req.body.qr_id);
  res.json(ok({}));
});

app.post('/api/v1/qr/process_qr', auth, (req, res) => {
  res.json(ok({ qr_data: req.body.qr_data, type: 'personal', amount: 0 }));
});

app.post('/api/v1/qr/process_qr_image', auth, (req, res) => {
  res.json(ok({ qr_data: '', type: 'personal', amount: 0 }));
});

// VICTIMAS, NEWS, APP
app.get('/api/v1/victimas/', auth, (req, res) => res.json(ok({ victims: [] })));

app.get('/api/v1/news/get_news', auth, (req, res) => {
  res.json(ok({ news: [{ id: '1', title: 'Bienvenido a Bancolombia Ultra', description: 'Tu app bancaria', image: '', url: '', date: new Date().toISOString() }] }));
});

app.get('/api/v1/app', auth, (req, res) => {
  res.json(ok({ version: '2.0.1', force_update: false, min_version: '2.0.0', banner_info: '', welcome_dialog_shown: false }));
});

app.get('/api/v1/ui', auth, (req, res) => {
  res.json(ok({ primary_color: '#FFD700', secondary_color: '#000000', app_name: 'Bancolombia Ultra', show_news: true, show_banner: false }));
});

app.get('/', (req, res) => res.json(ok({ message: 'Bancolombia UltraV2 API' })));
app.get('/health', (req, res) => res.json(ok({ status: 'healthy' })));
app.get('/debug', (req, res) => res.json(ok({ recent: recentReqs })));

app.listen(PORT, () => console.log(`API running on port ${PORT}`));
