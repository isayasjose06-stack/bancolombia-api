const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Debug
const recentReqs = [];
app.use((req, res, next) => {
  recentReqs.push({ time: new Date().toISOString(), method: req.method, url: req.url });
  if (recentReqs.length > 100) recentReqs.shift();
  next();
});

const PORT = process.env.PORT || 3000;

// API Router
const api = express.Router();

const db = { users: {}, devices: {}, llaves: {}, qrs: {}, movements: {} };
function ok(data) { return { success: true, ...data }; }
function auth(req, res, next) { req.userId = (req.body && req.body.userId) || req.headers['x-user-id'] || 'anon'; next(); }

// USERS
api.post('/users/check_device_status', auth, (req, res) => {
  const dev = db.devices[req.body.device_id];
  res.json(ok({ status: dev ? 'active' : 'inactive', registered: !!dev }));
});
api.post('/users/register_device', auth, (req, res) => {
  db.devices[req.body.device_id || ''] = { user_id: req.userId, fcm: req.body.fcm_token, created: new Date().toISOString() };
  res.json(ok({ message: 'Device registered' }));
});
api.post('/users/username_exists', auth, (req, res) => {
  res.json(ok({ exists: Object.values(db.users).some(u => u.username === req.body.username) }));
});
api.post('/users/user_data', auth, (req, res) => {
  const u = db.users[req.userId] || {};
  res.json(ok({ user_id: req.userId, username: u.username || 'Usuario', numero_cel: u.numero_cel || '', numero_cuenta: u.numero_cuenta || '', tipo_cuenta: u.tipo_cuenta || 'Ahorros', saldo: u.saldo || 1000000, saldo_reserva: u.reserva || 0, is_vip: !!u.is_vip, is_personal: true, email: u.email || '', photo_url: u.photo_url || '' }));
});
api.post('/users/update_username', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].username = req.body.new_username || req.body.username;
  res.json(ok({}));
});
api.post('/users/update_phone_number', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].numero_cel = req.body.phone_number;
  res.json(ok({}));
});
api.post('/users/update_account_number', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].numero_cuenta = req.body.account_number;
  res.json(ok({}));
});
api.post('/users/update_fcm_token', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].fcm_token = req.body.fcm_token;
  res.json(ok({}));
});
api.post('/users/update_notifications', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = {};
  db.users[req.userId].notifications = req.body.enabled;
  res.json(ok({}));
});
api.post('/users/delete_phone_number', auth, (req, res) => {
  if (db.users[req.userId]) db.users[req.userId].numero_cel = '';
  res.json(ok({}));
});
api.post('/users/clear_device', auth, (req, res) => {
  delete db.devices[req.body.device_id];
  res.json(ok({}));
});
api.post('/users/premium', auth, (req, res) => {
  const u = db.users[req.userId] || {};
  res.json(ok({ is_vip: !!u.is_vip, premium: !!u.premium }));
});
api.post('/users/create_income_movement', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].saldo = (db.users[req.userId].saldo || 0) + (req.body.amount || 0);
  const m = { id: Date.now().toString(), type: 'income', amount: req.body.amount, description: req.body.description || 'Ingreso', date: new Date().toISOString(), status: 'completed' };
  if (!db.movements[req.userId]) db.movements[req.userId] = [];
  db.movements[req.userId].unshift(m);
  res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo }));
});

// TRANSACTIONS
function makeTx(req, type) {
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
api.post('/transactions/bancolombia', auth, (req, res) => { const m = makeTx(req, 'transferencia'); res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo })); });
api.post('/transactions/nequi', auth, (req, res) => { const m = makeTx(req, 'nequi'); res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo })); });
api.post('/transactions/qr_bancolombia', auth, (req, res) => { const m = makeTx(req, 'qr_bancolombia'); res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo })); });
api.post('/transactions/qr_nequi', auth, (req, res) => { const m = makeTx(req, 'qr_nequi'); res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo })); });
api.post('/transactions/qr_commerce', auth, (req, res) => { const m = makeTx(req, 'qr_commerce'); res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo })); });
api.post('/transactions/key_breb', auth, (req, res) => { const m = makeTx(req, 'key_breb'); res.json(ok({ movement_id: m.id, saldo: db.users[req.userId].saldo })); });
api.post('/transactions/movements', auth, (req, res) => { res.json(ok({ movements: db.movements[req.userId] || [] })); });
api.post('/transactions/get_name_by_account_number', auth, (req, res) => { res.json(ok({ name: 'Cuenta ' + (req.body.account_number || ''), account_number: req.body.account_number })); });
api.post('/transactions/get_name_by_key', auth, (req, res) => { res.json(ok({ name: 'Llave', llave_id: req.body.llave_id })); });
api.post('/transactions/add_to_reserva', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].saldo -= (req.body.amount || 0);
  db.users[req.userId].reserva = (db.users[req.userId].reserva || 0) + (req.body.amount || 0);
  res.json(ok({ saldo: db.users[req.userId].saldo, reserva: db.users[req.userId].reserva }));
});
api.post('/transactions/withdraw_from_reserva', auth, (req, res) => {
  if (!db.users[req.userId]) db.users[req.userId] = { saldo: 1000000 };
  db.users[req.userId].reserva = (db.users[req.userId].reserva || 0) - (req.body.amount || 0);
  db.users[req.userId].saldo += (req.body.amount || 0);
  res.json(ok({ saldo: db.users[req.userId].saldo, reserva: db.users[req.userId].reserva }));
});

// LLAVES
api.post('/llaves/get_llaves', auth, (req, res) => { res.json(ok({ llaves: db.llaves[req.userId] || [] })); });
api.post('/llaves/save_llave', auth, (req, res) => {
  if (!db.llaves[req.userId]) db.llaves[req.userId] = [];
  const l = { id: req.body.llave_id || Date.now().toString(), name: req.body.llave_name || 'Mi Llave', value: req.body.llave_value, created_at: new Date().toISOString() };
  db.llaves[req.userId].push(l); res.json(ok({ llave: l }));
});
api.post('/llaves/delete_llave', auth, (req, res) => {
  if (db.llaves[req.userId]) db.llaves[req.userId] = db.llaves[req.userId].filter(l => l.id !== req.body.llave_id);
  res.json(ok({}));
});

// QR
api.post('/qr/get_qrs', auth, (req, res) => { res.json(ok({ qrs: db.qrs[req.userId] || [] })); });
api.post('/qr/save_qr', auth, (req, res) => {
  if (!db.qrs[req.userId]) db.qrs[req.userId] = [];
  const q = { id: req.body.qr_id || Date.now().toString(), data: req.body.qr_data, name: req.body.qr_name || 'Mi QR', type: req.body.qr_type || 'personal', created_at: new Date().toISOString() };
  db.qrs[req.userId].push(q); res.json(ok({ qr: q }));
});
api.post('/qr/check_qr_exists', auth, (req, res) => { res.json(ok({ exists: (db.qrs[req.userId] || []).some(q => q.data === req.body.qr_data) })); });
api.post('/qr/delete_qr', auth, (req, res) => { if (db.qrs[req.userId]) db.qrs[req.userId] = db.qrs[req.userId].filter(q => q.id !== req.body.qr_id); res.json(ok({})); });
api.post('/qr/process_qr', auth, (req, res) => { res.json(ok({ qr_data: req.body.qr_data, type: 'personal', amount: 0 })); });
api.post('/qr/process_qr_image', auth, (req, res) => { res.json(ok({ qr_data: '', type: 'personal', amount: 0 })); });

// OTHER
api.get('/victimas/', auth, (req, res) => res.json(ok({ victims: [] })));
api.get('/news/get_news', auth, (req, res) => res.json(ok({ news: [{ id: '1', title: 'Bienvenido', description: 'Tu app', date: new Date().toISOString() }] })));
api.get('/app', auth, (req, res) => res.json(ok({ version: '2.0.1', force_update: false, min_version: '2.0.0', banner_info: '', welcome_dialog_shown: false })));
api.get('/ui', auth, (req, res) => res.json(ok({ primary_color: '#FFD700', secondary_color: '#000000', app_name: 'Bancolombia Ultra', show_news: true, show_banner: false })));

app.use('/api/v1', api);
app.get('/health', (req, res) => res.json(ok({ status: 'healthy' })));
app.get('/debug', (req, res) => res.json(ok({ 
  recent: recentReqs, 
  __dirname: __dirname,
  publicExists: require('fs').existsSync(path.join(__dirname, 'public')),
  files: require('fs').readdirSync(path.join(__dirname, 'public')).slice(0,20)
})));

// Servir PWA
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => console.log(`Server on port ${PORT}`));
