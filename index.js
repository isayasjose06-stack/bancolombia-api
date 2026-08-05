const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const PORT = process.env.PORT || 3000;

// ============================================
// IN-MEMORY STORE (usa Firestore en producción)
// ============================================
const db = {
  users: {},
  devices: {},
  llaves: {},
  qrs: {},
  movements: {},
  news: {},
  victims: {},
  app_config: { version: '2.0.1', force_update: false, banner_info: '' }
};

// ============================================
// AUTH MIDDLEWARE (opcional - verifica Firebase ID token)
// ============================================
function authMiddleware(req, res, next) {
  const idToken = req.headers.authorization?.split('Bearer ')[1];
  if (!idToken) {
    return res.status(401).json({ error: 'No token provided' });
  }
  // En producción: verificar con firebase-admin
  // Por ahora, aceptamos cualquier token
  req.userId = req.body.userId || req.headers['x-user-id'] || 'anonymous';
  next();
}

// ============================================
// USERS ENDPOINTS
// ============================================

// Check device status
app.post('/api/v1/users/check_device_status', authMiddleware, (req, res) => {
  const { device_id } = req.body;
  const device = db.devices[device_id];
  if (device) {
    return res.json({ status: 'active', device_id, registered: true });
  }
  return res.json({ status: 'inactive', device_id, registered: false });
});

// Register device
app.post('/api/v1/users/register_device', authMiddleware, (req, res) => {
  const { device_id, user_id, fcm_token } = req.body;
  db.devices[device_id] = { user_id, fcm_token, created_at: new Date().toISOString() };
  return res.json({ success: true, message: 'Device registered' });
});

// Username exists
app.post('/api/v1/users/username_exists', authMiddleware, (req, res) => {
  const { username } = req.body;
  const exists = Object.values(db.users).some(u => u.username === username);
  return res.json({ exists });
});

// User data
app.post('/api/v1/users/user_data', authMiddleware, (req, res) => {
  const { user_id } = req.body;
  const user = db.users[user_id] || {
    user_id,
    username: 'Usuario',
    numero_cel: '',
    numero_cuenta: '',
    tipo_cuenta: 'Ahorros',
    saldo: 0,
    is_vip: false,
    is_personal: true,
    email: '',
    photo_url: ''
  };
  return res.json(user);
});

// Update username
app.post('/api/v1/users/update_username', authMiddleware, (req, res) => {
  const { user_id, new_username } = req.body;
  if (!db.users[user_id]) db.users[user_id] = {};
  db.users[user_id].username = new_username;
  return res.json({ success: true });
});

// Update phone number
app.post('/api/v1/users/update_phone_number', authMiddleware, (req, res) => {
  const { user_id, phone_number } = req.body;
  if (!db.users[user_id]) db.users[user_id] = {};
  db.users[user_id].numero_cel = phone_number;
  return res.json({ success: true });
});

// Update account number
app.post('/api/v1/users/update_account_number', authMiddleware, (req, res) => {
  const { user_id, account_number } = req.body;
  if (!db.users[user_id]) db.users[user_id] = {};
  db.users[user_id].numero_cuenta = account_number;
  return res.json({ success: true });
});

// Update FCM token
app.post('/api/v1/users/update_fcm_token', authMiddleware, (req, res) => {
  const { user_id, fcm_token } = req.body;
  if (!db.users[user_id]) db.users[user_id] = {};
  db.users[user_id].fcm_token = fcm_token;
  return res.json({ success: true });
});

// Update notifications
app.post('/api/v1/users/update_notifications', authMiddleware, (req, res) => {
  const { user_id, enabled } = req.body;
  if (!db.users[user_id]) db.users[user_id] = {};
  db.users[user_id].notifications = enabled;
  return res.json({ success: true });
});

// Delete phone number
app.post('/api/v1/users/delete_phone_number', authMiddleware, (req, res) => {
  const { user_id } = req.body;
  if (db.users[user_id]) db.users[user_id].numero_cel = '';
  return res.json({ success: true });
});

// Clear device
app.post('/api/v1/users/clear_device', authMiddleware, (req, res) => {
  const { device_id } = req.body;
  delete db.devices[device_id];
  return res.json({ success: true });
});

// Premium status
app.post('/api/v1/users/premium', authMiddleware, (req, res) => {
  const { user_id } = req.body;
  const user = db.users[user_id] || {};
  return res.json({ is_vip: user.is_vip || false, premium: user.premium || false });
});

// ============================================
// TRANSACTIONS ENDPOINTS
// ============================================

// Bancolombia transfer
app.post('/api/v1/transactions/bancolombia', authMiddleware, (req, res) => {
  const { user_id, amount, account_number, description } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;

  const movement = {
    id: Date.now().toString(),
    type: 'transferencia',
    amount,
    account_number,
    description: description || 'Transferencia',
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// Nequi transfer
app.post('/api/v1/transactions/nequi', authMiddleware, (req, res) => {
  const { user_id, amount, phone_number, description } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;

  const movement = {
    id: Date.now().toString(),
    type: 'nequi',
    amount,
    phone_number,
    description: description || 'Envío Nequi',
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// QR Bancolombia
app.post('/api/v1/transactions/qr_bancolombia', authMiddleware, (req, res) => {
  const { user_id, amount, qr_data } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;

  const movement = {
    id: Date.now().toString(),
    type: 'qr_bancolombia',
    amount,
    qr_data,
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// QR Nequi
app.post('/api/v1/transactions/qr_nequi', authMiddleware, (req, res) => {
  const { user_id, amount, qr_data } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;

  const movement = {
    id: Date.now().toString(),
    type: 'qr_nequi',
    amount,
    qr_data,
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// QR Commerce
app.post('/api/v1/transactions/qr_commerce', authMiddleware, (req, res) => {
  const { user_id, amount, qr_data, commerce_name } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;

  const movement = {
    id: Date.now().toString(),
    type: 'qr_commerce',
    amount,
    commerce_name,
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// Key BREB
app.post('/api/v1/transactions/key_breb', authMiddleware, (req, res) => {
  const { user_id, amount, llave_id } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;

  const movement = {
    id: Date.now().toString(),
    type: 'key_breb',
    amount,
    llave_id,
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// Movements
app.post('/api/v1/transactions/movements', authMiddleware, (req, res) => {
  const { user_id } = req.body;
  const movements = db.movements[user_id] || [];
  return res.json({ movements });
});

// Get name by account number
app.post('/api/v1/transactions/get_name_by_account_number', authMiddleware, (req, res) => {
  const { account_number } = req.body;
  return res.json({ name: 'Cuenta Bancaria', account_number });
});

// Get name by key
app.post('/api/v1/transactions/get_name_by_key', authMiddleware, (req, res) => {
  const { llave_id } = req.body;
  return res.json({ name: 'Llave', llave_id });
});

// Add to reserva
app.post('/api/v1/transactions/add_to_reserva', authMiddleware, (req, res) => {
  const { user_id, amount } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0, reserva: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) - amount;
  db.users[user_id].reserva = (db.users[user_id].reserva || 0) + amount;
  return res.json({ success: true, saldo: db.users[user_id].saldo, reserva: db.users[user_id].reserva });
});

// Withdraw from reserva
app.post('/api/v1/transactions/withdraw_from_reserva', authMiddleware, (req, res) => {
  const { user_id, amount } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0, reserva: 0 };
  db.users[user_id].reserva = (db.users[user_id].reserva || 0) - amount;
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) + amount;
  return res.json({ success: true, saldo: db.users[user_id].saldo, reserva: db.users[user_id].reserva });
});

// Create income movement
app.post('/api/v1/users/create_income_movement', authMiddleware, (req, res) => {
  const { user_id, amount, description } = req.body;
  if (!db.users[user_id]) db.users[user_id] = { saldo: 0 };
  db.users[user_id].saldo = (db.users[user_id].saldo || 0) + amount;

  const movement = {
    id: Date.now().toString(),
    type: 'income',
    amount,
    description: description || 'Ingreso',
    date: new Date().toISOString(),
    status: 'completed'
  };

  if (!db.movements[user_id]) db.movements[user_id] = [];
  db.movements[user_id].unshift(movement);

  return res.json({ success: true, movement_id: movement.id, saldo: db.users[user_id].saldo });
});

// ============================================
// LLAVES ENDPOINTS
// ============================================

// Get llaves
app.post('/api/v1/llaves/get_llaves', authMiddleware, (req, res) => {
  const { user_id } = req.body;
  const llaves = db.llaves[user_id] || [];
  return res.json({ llaves });
});

// Save llave
app.post('/api/v1/llaves/save_llave', authMiddleware, (req, res) => {
  const { user_id, llave_id, llave_name, llave_value } = req.body;
  if (!db.llaves[user_id]) db.llaves[user_id] = [];
  const llave = {
    id: llave_id || Date.now().toString(),
    name: llave_name || 'Mi Llave',
    value: llave_value,
    created_at: new Date().toISOString()
  };
  db.llaves[user_id].push(llave);
  return res.json({ success: true, llave });
});

// Delete llave
app.post('/api/v1/llaves/delete_llave', authMiddleware, (req, res) => {
  const { user_id, llave_id } = req.body;
  if (db.llaves[user_id]) {
    db.llaves[user_id] = db.llaves[user_id].filter(l => l.id !== llave_id);
  }
  return res.json({ success: true });
});

// ============================================
// QR ENDPOINTS
// ============================================

// Get QRs
app.post('/api/v1/qr/get_qrs', authMiddleware, (req, res) => {
  const { user_id } = req.body;
  const qrs = db.qrs[user_id] || [];
  return res.json({ qrs });
});

// Save QR
app.post('/api/v1/qr/save_qr', authMiddleware, (req, res) => {
  const { user_id, qr_id, qr_data, qr_name, qr_type } = req.body;
  if (!db.qrs[user_id]) db.qrs[user_id] = [];
  const qr = {
    id: qr_id || Date.now().toString(),
    data: qr_data,
    name: qr_name || 'Mi QR',
    type: qr_type || 'personal',
    created_at: new Date().toISOString()
  };
  db.qrs[user_id].push(qr);
  return res.json({ success: true, qr });
});

// Check QR exists
app.post('/api/v1/qr/check_qr_exists', authMiddleware, (req, res) => {
  const { user_id, qr_data } = req.body;
  const qrs = db.qrs[user_id] || [];
  const exists = qrs.some(q => q.data === qr_data);
  return res.json({ exists });
});

// Delete QR
app.post('/api/v1/qr/delete_qr', authMiddleware, (req, res) => {
  const { user_id, qr_id } = req.body;
  if (db.qrs[user_id]) {
    db.qrs[user_id] = db.qrs[user_id].filter(q => q.id !== qr_id);
  }
  return res.json({ success: true });
});

// Process QR
app.post('/api/v1/qr/process_qr', authMiddleware, (req, res) => {
  const { user_id, qr_data } = req.body;
  return res.json({ success: true, qr_data, type: 'unknown', amount: 0 });
});

// Process QR Image
app.post('/api/v1/qr/process_qr_image', authMiddleware, (req, res) => {
  return res.json({ success: true, qr_data: '', type: 'unknown', amount: 0 });
});

// ============================================
// VICTIMAS ENDPOINTS
// ============================================

app.get('/api/v1/victimas/', authMiddleware, (req, res) => {
  return res.json({ victims: [] });
});

// ============================================
// NEWS ENDPOINTS
// ============================================

app.get('/api/v1/news/get_news', authMiddleware, (req, res) => {
  const news = [
    {
      id: '1',
      title: 'Bienvenido a Bancolombia Ultra',
      description: 'Tu app bancaria segura y rápida',
      image: '',
      url: '',
      date: new Date().toISOString()
    }
  ];
  return res.json({ news });
});

// ============================================
// APP/CONFIG ENDPOINTS
// ============================================

app.get('/api/v1/app', authMiddleware, (req, res) => {
  return res.json({
    version: '2.0.1',
    force_update: false,
    min_version: '2.0.0',
    banner_info: '',
    welcome_dialog_shown: false
  });
});

app.get('/api/v1/ui', authMiddleware, (req, res) => {
  return res.json({
    primary_color: '#FFD700',
    secondary_color: '#000000',
    app_name: 'Bancolombia Ultra',
    show_news: true,
    show_banner: false
  });
});

// ============================================
// HEALTH CHECK
// ============================================

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Bancolombia UltraV2 API', version: '1.0.0' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// ============================================
// START SERVER
// ============================================

app.listen(PORT, () => {
  console.log(`🚀 Bancolombia API running on port ${PORT}`);
  console.log(`📊 Endpoints: 35+ endpoints loaded`);
  console.log(`🔗 Health: http://localhost:${PORT}/health`);
});
