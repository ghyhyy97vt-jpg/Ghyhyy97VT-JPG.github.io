const express = require('express');
const cors = require('cors');
const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3002;

// 中间件
app.use(cors());
app.use(express.json());

// 日志目录
const logDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

// 日志函数
function log(level, message, data = null) {
  const timestamp = new Date().toISOString();
  const logEntry = { timestamp, level, message, data };
  const logLine = JSON.stringify(logEntry);
  const logFile = path.join(logDir, `app-${new Date().toISOString().split('T')[0]}.log`);
  fs.appendFileSync(logFile, logLine + '\n');
  console.log(`[${level}] ${message}`, data || '');
}

function logError(message, error) {
  const timestamp = new Date().toISOString();
  const logEntry = {
    timestamp,
    level: 'ERROR',
    message,
    error: error?.message || error,
    stack: error?.stack
  };
  const logFile = path.join(logDir, `error-${new Date().toISOString().split('T')[0]}.log`);
  fs.appendFileSync(logFile, JSON.stringify(logEntry) + '\n');
  console.error(`[ERROR] ${message}`, error);
}

// 数据库路径
const dbPath = path.join(__dirname, 'data', 'hospital-system.db');
const dataDir = path.join(__dirname, 'data');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// 秘钥
const SECRET_KEY = 'hospital-system-secret-key-2026';

// 初始化数据库
let db;

async function initDatabase() {
  const SQL = await initSqlJs();
  
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
    console.log('加载已有数据库');
  } else {
    db = new SQL.Database();
    console.log('创建新数据库');
  }

  // 用户表
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      realname TEXT,
      role TEXT DEFAULT '护士',
      user_type TEXT DEFAULT '其他',
      dept TEXT,
      phone TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 添加用户表缺失的列
  try { db.run(`ALTER TABLE users ADD COLUMN user_type TEXT DEFAULT '其他'`); } catch(e) {}
  try { db.run(`ALTER TABLE users ADD COLUMN phone TEXT`); } catch(e) {}
  try { db.run(`ALTER TABLE users ADD COLUMN dept TEXT`); } catch(e) {}

  // 科室表
  db.run(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      code TEXT,
      description TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 参数维护表
  db.run(`
    CREATE TABLE IF NOT EXISTS parameters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      param_type TEXT NOT NULL,
      param_name TEXT NOT NULL,
      param_value TEXT,
      sort_order INTEGER DEFAULT 0,
      status TEXT DEFAULT 'active',
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 患者表
  db.run(`
    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_no TEXT,
      name TEXT NOT NULL,
      gender TEXT,
      age INTEGER,
      nation TEXT,
      birthday TEXT,
      id_card TEXT,
      marriage TEXT,
      birthplace TEXT,
      address TEXT,
      dept TEXT,
      bed_no TEXT,
      diagnosis TEXT,
      in_date TEXT,
      out_date TEXT,
      status TEXT DEFAULT '在院',
      contact_phone TEXT,
      emergency_contact TEXT,
      emergency_phone TEXT,
      doctor TEXT,
      nurse TEXT,
      caregiver TEXT,
      caregiver_phone TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 添加患者表缺失的列
  const patientColumns = [
    'nation', 'birthday', 'id_card', 'marriage', 'birthplace', 'address',
    'contact_phone', 'emergency_contact', 'emergency_phone',
    'doctor', 'nurse', 'caregiver', 'caregiver_phone'
  ];
  patientColumns.forEach(col => {
    try { db.run(`ALTER TABLE patients ADD COLUMN ${col} TEXT`); } catch(e) {}
  });

  // 医养记录表
  db.run(`
    CREATE TABLE IF NOT EXISTS medical_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      record_type TEXT,
      content TEXT,
      doctor TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 日常照护表
  db.run(`
    CREATE TABLE IF NOT EXISTS daily_care (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      care_date TEXT,
      care_item TEXT,
      times INTEGER,
      executor TEXT,
      result TEXT,
      remark TEXT,
      created_by TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 生命体征记录表
  db.run(`
    CREATE TABLE IF NOT EXISTS vital_signs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      record_time TEXT,
      temperature TEXT,
      pulse TEXT,
      respiration TEXT,
      blood_pressure TEXT,
      spo2 TEXT,
      blood_sugar TEXT,
      executor TEXT,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 医嘱表
  db.run(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      order_no TEXT,
      order_name TEXT,
      dose TEXT,
      unit TEXT,
      frequency TEXT,
      days INTEGER,
      method TEXT,
      exec_dept TEXT,
      quantity INTEGER,
      exam_part TEXT,
      drip_rate TEXT,
      description TEXT,
      start_time TEXT,
      stop_date TEXT,
      doctor TEXT,
      prescriber TEXT,
      executor TEXT,
      stopper TEXT,
      status TEXT DEFAULT '待执行',
      execute_time TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 添加医嘱表缺失的列
  const orderColumns = [
    'order_no', 'dose', 'unit', 'frequency', 'days', 'method', 'exec_dept',
    'quantity', 'exam_part', 'drip_rate', 'description', 'start_time',
    'stop_date', 'prescriber', 'executor', 'stopper'
  ];
  orderColumns.forEach(col => {
    try { db.run(`ALTER TABLE orders ADD COLUMN ${col} TEXT`); } catch(e) {}
  });

  // 床位表
  db.run(`
    CREATE TABLE IF NOT EXISTS beds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bed_no TEXT NOT NULL,
      room_no TEXT,
      bed_type TEXT,
      status TEXT DEFAULT '空闲',
      patient_id INTEGER,
      price REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 房间费用表
  db.run(`
    CREATE TABLE IF NOT EXISTS room_fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      room_no TEXT,
      bed_no TEXT,
      bed_type TEXT,
      price_per_day REAL DEFAULT 0,
      start_date TEXT,
      end_date TEXT,
      days INTEGER DEFAULT 0,
      total_amount REAL DEFAULT 0,
      status TEXT DEFAULT '计费中',
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 知情同意书模板表（存储HTML内容）
  // 重建表（移除旧的 file_path 和 original_name 列）
  db.run(`DROP TABLE IF EXISTS consent_templates_old`);
  db.run(`ALTER TABLE consent_templates RENAME TO consent_templates_old`);
  db.run(`
    CREATE TABLE consent_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      html_content TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    )
  `);
  try {
    db.run(`INSERT INTO consent_templates (id, name, html_content, created_at, updated_at)
      SELECT id, name, '', created_at, updated_at FROM consent_templates_old`);
  } catch(e) {}
  db.run(`DROP TABLE IF EXISTS consent_templates_old`);

  // 角色表
  db.run(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      permissions TEXT DEFAULT '[]',
      description TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  // 创建默认账户
  const adminExists = queryOne("SELECT id FROM users WHERE username = 'admin'");
  if (!adminExists) {
    const hashedPassword = crypto.createHash('sha256').update('admin123' + SECRET_KEY).digest('hex');
    db.run(`INSERT INTO users (username, password, realname, role, status) VALUES (?, ?, ?, ?, ?)`,
      ['admin', hashedPassword, '系统管理员', '管理员', 'active']);
    console.log('创建默认管理员账户: admin / admin123');

    const doctorPassword = crypto.createHash('sha256').update('123456' + SECRET_KEY).digest('hex');
    db.run(`INSERT INTO users (username, password, realname, role, dept, status) VALUES (?, ?, ?, ?, ?, ?)`,
      ['doctor', doctorPassword, '张医生', '医生', '内科', 'active']);
    console.log('创建医生账户: doctor / 123456');

    const nursePassword = crypto.createHash('sha256').update('123456' + SECRET_KEY).digest('hex');
    db.run(`INSERT INTO users (username, password, realname, role, dept, status) VALUES (?, ?, ?, ?, ?, ?)`,
      ['nurse', nursePassword, '李护士', '护士', '内科', 'active']);
    console.log('创建护士账户: nurse / 123456');
  }

  // 创建默认角色
  const adminRole = queryOne("SELECT id FROM roles WHERE name = '管理员'");
  if (!adminRole) {
    const allPermissions = JSON.stringify(['patients', 'records', 'orders', 'beds', 'departments', 'users', 'statistics']);
    db.run(`INSERT INTO roles (name, permissions, description) VALUES (?, ?, ?)`,
      ['管理员', allPermissions, '拥有所有权限']);
    console.log('创建管理员角色');
  }

  const doctorRole = queryOne("SELECT id FROM roles WHERE name = '医生'");
  if (!doctorRole) {
    const doctorPermissions = JSON.stringify(['patients', 'records', 'orders', 'beds']);
    db.run(`INSERT INTO roles (name, permissions, description) VALUES (?, ?, ?)`,
      ['医生', doctorPermissions, '医生权限']);
    console.log('创建医生角色');
  }

  const nurseRole = queryOne("SELECT id FROM roles WHERE name = '护士'");
  if (!nurseRole) {
    const nursePermissions = JSON.stringify(['patients', 'records', 'orders', 'beds']);
    db.run(`INSERT INTO roles (name, permissions, description) VALUES (?, ?, ?)`,
      ['护士', nursePermissions, '护士权限']);
    console.log('创建护士角色');
  }

  // 创建默认科室
  const existingDepts = queryAll('SELECT COUNT(*) as count FROM departments');
  if (existingDepts[0].count === 0) {
    const defaultDepts = [
      { name: '内科', code: 'NK', description: '内科科室' },
      { name: '外科', code: 'WK', description: '外科科室' },
      { name: '养老科', code: 'YLK', description: '养老科' },
      { name: '康复科', code: 'KF', description: '康复科' },
      { name: '儿科', code: 'EK', description: '儿科' }
    ];
    defaultDepts.forEach(dept => {
      db.run('INSERT INTO departments (name, code, description) VALUES (?, ?, ?)', [dept.name, dept.code, dept.description]);
    });
    console.log('创建默认科室数据');
  }

  // 创建默认床位
  const existingBeds = queryAll('SELECT COUNT(*) as count FROM beds');
  if (existingBeds[0].count === 0) {
    const defaultBeds = [
      { bed_no: '101-1', room_no: '101', bed_type: '单间', price: 150 },
      { bed_no: '101-2', room_no: '101', bed_type: '单间', price: 150 },
      { bed_no: '102-1', room_no: '102', bed_type: '双人间', price: 80 },
      { bed_no: '102-2', room_no: '102', bed_type: '双人间', price: 80 },
      { bed_no: '103-1', room_no: '103', bed_type: '双人间', price: 80 },
      { bed_no: '103-2', room_no: '103', bed_type: '双人间', price: 80 },
      { bed_no: '201-1', room_no: '201', bed_type: '双人间', price: 80 },
      { bed_no: '201-2', room_no: '201', bed_type: '双人间', price: 80 },
      { bed_no: '301-1', room_no: '301', bed_type: 'VIP', price: 300 },
      { bed_no: '301-2', room_no: '301', bed_type: 'VIP', price: 300 }
    ];
    defaultBeds.forEach(bed => {
      db.run('INSERT INTO beds (bed_no, room_no, bed_type, price) VALUES (?, ?, ?, ?)',
        [bed.bed_no, bed.room_no, bed.bed_type, bed.price]);
    });
    console.log('创建默认床位数据');
  }

  // 创建示例患者数据
  const existingPatients = queryAll('SELECT COUNT(*) as count FROM patients');
  if (existingPatients[0].count === 0) {
    const samplePatients = [
      { patient_no: 'ZY001', name: '张三', gender: '男', age: 72, dept: '养老科', bed_no: '101-1', diagnosis: '高血压、冠心病', in_date: '2026-03-15', status: '在院' },
      { patient_no: 'ZY002', name: '李四', gender: '女', age: 68, dept: '内科', bed_no: '102-1', diagnosis: '糖尿病', in_date: '2026-03-20', status: '在院' },
      { patient_no: 'ZY003', name: '王五', gender: '男', age: 80, dept: '养老科', bed_no: '103-1', diagnosis: '脑梗死后遗症', in_date: '2026-03-22', status: '在院' },
      { patient_no: 'ZY004', name: '赵六', gender: '女', age: 75, dept: '康复科', bed_no: '201-1', diagnosis: '骨折康复', in_date: '2026-03-25', status: '在院' }
    ];
    samplePatients.forEach(p => {
      db.run('INSERT INTO patients (patient_no, name, gender, age, dept, bed_no, diagnosis, in_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [p.patient_no, p.name, p.gender, p.age, p.dept, p.bed_no, p.diagnosis, p.in_date, p.status]);
    });

    // 创建示例医养记录
    const sampleRecords = [
      { patient_id: 1, record_type: '首次病程', content: '患者因"反复头晕、乏力1周"入院。查体：BP 160/95mmHg，双肺呼吸音粗，未闻及干湿啰音。心率85次/分，律齐。入院诊断：1.高血压病3级 2.冠心病。', doctor: '张医生' },
      { patient_id: 1, record_type: '日常病程', content: '患者今日诉头晕较前减轻，无胸闷、气促。查体：BP 145/90mmHg，心肺未见异常。继续当前治疗。', doctor: '张医生' },
      { patient_id: 2, record_type: '首次病程', content: '患者因"口干、多饮、多尿1个月"入院。查体：FBG 12.5mmol/L，餐后血糖18.2mmol/L。入院诊断：2型糖尿病。', doctor: '张医生' },
      { patient_id: 3, record_type: '首次病程', content: '患者因"右侧肢体无力3天"入院。查体：右侧上肢肌力2级，下肢3级。CT示：左侧基底节区脑梗死。', doctor: '张医生' }
    ];
    sampleRecords.forEach(r => {
      db.run('INSERT INTO medical_records (patient_id, record_type, content, doctor) VALUES (?, ?, ?, ?)',
        [r.patient_id, r.record_type, r.content, r.doctor]);
    });

    // 创建示例医嘱
    const sampleOrders = [
      { patient_id: 1, order_type: '长期医嘱', order_name: '硝苯地平缓释片', order_detail: '20mg口服 每日2次', doctor: '张医生', status: '执行中' },
      { patient_id: 1, order_type: '长期医嘱', order_name: '阿司匹林肠溶片', order_detail: '100mg口服 每日1次', doctor: '张医生', status: '执行中' },
      { patient_id: 1, order_type: '临时医嘱', order_name: '血常规', order_detail: '立即执行', doctor: '张医生', status: '已执行' },
      { patient_id: 2, order_type: '长期医嘱', order_name: '二甲双胍', order_detail: '0.5g口服 每日3次', doctor: '张医生', status: '执行中' },
      { patient_id: 3, order_type: '长期医嘱', order_name: '阿司匹林', order_detail: '100mg口服 每日1次', doctor: '张医生', status: '执行中' }
    ];
    sampleOrders.forEach(o => {
      db.run('INSERT INTO orders (patient_id, order_type, order_name, order_detail, doctor, status) VALUES (?, ?, ?, ?, ?, ?)',
        [o.patient_id, o.order_type, o.order_name, o.order_detail, o.doctor, o.status]);
    });

    // 更新床位状态
    db.run("UPDATE beds SET status = '占用', patient_id = 1 WHERE bed_no = '101-1'");
    db.run("UPDATE beds SET status = '占用', patient_id = 2 WHERE bed_no = '102-1'");
    db.run("UPDATE beds SET status = '占用', patient_id = 3 WHERE bed_no = '103-1'");
    db.run("UPDATE beds SET status = '占用', patient_id = 4 WHERE bed_no = '201-1'");

    console.log('创建示例数据完成');
  }

  saveDatabase();
  console.log('数据库表初始化完成');
}

// 密码加密
function hashPassword(password) {
  return crypto.createHash('sha256').update(password + SECRET_KEY).digest('hex');
}

function verifyPassword(password, hashedPassword) {
  return hashPassword(password) === hashedPassword;
}

function saveDatabase() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const results = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

function queryOne(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  let result = null;
  if (stmt.step()) {
    result = stmt.getAsObject();
  }
  stmt.free();
  return result;
}

function run(sql, params = []) {
  db.run(sql, params);
  saveDatabase();
  return { lastInsertRowid: db.exec("SELECT last_insert_rowid()")[0]?.values[0][0] };
}

// ========== 登录 API ==========

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: '用户名和密码不能为空' });
  }

  const user = queryOne('SELECT * FROM users WHERE username = ? AND status = ?', [username, 'active']);

  if (!user) {
    return res.status(401).json({ error: '用户不存在或已禁用' });
  }

  if (!verifyPassword(password, user.password)) {
    return res.status(401).json({ error: '密码错误' });
  }

  // 获取角色权限
  const role = queryOne('SELECT * FROM roles WHERE name = ?', [user.role]);
  const permissions = role ? JSON.parse(role.permissions || '[]') : [];

  const { password: _, ...userInfo } = user;
  userInfo.permissions = permissions;

  const token = Buffer.from(`${user.id}:${username}`).toString('base64');

  res.json({
    success: true,
    token,
    user: userInfo
  });
});

// ========== 用户管理 API ==========

app.get('/api/users', (req, res) => {
  const users = queryAll('SELECT id, username, realname, role, dept, status, created_at FROM users ORDER BY id');
  res.json(users);
});

app.post('/api/users', (req, res) => {
  const { username, password, realname, role, dept, user_type } = req.body;

  const exists = queryOne('SELECT id FROM users WHERE username = ?', [username]);
  if (exists) {
    return res.status(400).json({ error: '用户名已存在' });
  }

  const hashedPassword = hashPassword(password || '123456');
  const result = run(
    'INSERT INTO users (username, password, realname, role, dept, user_type) VALUES (?, ?, ?, ?, ?, ?)',
    [username, hashedPassword, realname || username, role || '护士', dept || '', user_type || role || '护士']
  );

  res.json({ id: result.lastInsertRowid, username, realname });
});

app.put('/api/users/:id', (req, res) => {
  const { realname, role, dept, status, password, user_type } = req.body;
  const id = parseInt(req.params.id);

  if (password) {
    const hashedPassword = hashPassword(password);
    run('UPDATE users SET realname = ?, role = ?, dept = ?, status = ?, password = ?, user_type = ? WHERE id = ?',
      [realname || null, role, dept || null, status, hashedPassword, user_type || role, id]);
  } else {
    run('UPDATE users SET realname = ?, role = ?, dept = ?, status = ?, user_type = ? WHERE id = ?',
      [realname || null, role, dept || null, status, user_type || role, id]);
  }

  res.json({ id, success: true });
});

app.delete('/api/users/:id', (req, res) => {
  run('DELETE FROM users WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 科室管理 API ==========

app.get('/api/departments', (req, res) => {
  const results = queryAll('SELECT * FROM departments ORDER BY id');
  res.json(results);
});

app.post('/api/departments', (req, res) => {
  const { name, code, description } = req.body;
  const result = run('INSERT INTO departments (name, code, description) VALUES (?, ?, ?)', [name, code, description]);
  res.json({ id: result.lastInsertRowid, name, code, description });
});

app.put('/api/departments/:id', (req, res) => {
  const { name, code, description } = req.body;
  run('UPDATE departments SET name = ?, code = ?, description = ? WHERE id = ?', [name, code, description, parseInt(req.params.id)]);
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/departments/:id', (req, res) => {
  run('DELETE FROM departments WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 参数维护 API ==========
app.get('/api/parameters', (req, res) => {
  const { param_type } = req.query;
  let sql = 'SELECT * FROM parameters';
  const params = [];
  if (param_type) {
    sql += ' WHERE param_type = ?';
    params.push(param_type);
  }
  sql += ' ORDER BY sort_order, id';
  const results = queryAll(sql, params);
  res.json(results);
});

app.get('/api/parameter-types', (req, res) => {
  const results = queryAll('SELECT DISTINCT param_type FROM parameters ORDER BY param_type');
  res.json(results.map(r => r.param_type));
});

app.post('/api/parameters', (req, res) => {
  const { param_type, param_name, param_value, sort_order, status } = req.body;
  const result = run(
    'INSERT INTO parameters (param_type, param_name, param_value, sort_order, status) VALUES (?, ?, ?, ?, ?)',
    [param_type, param_name, param_value || param_name, sort_order || 0, status || 'active']
  );
  res.json({ id: result.lastInsertRowid, param_type, param_name, param_value });
});

app.put('/api/parameters/:id', (req, res) => {
  const { param_type, param_name, param_value, sort_order, status } = req.body;
  run(
    'UPDATE parameters SET param_type = ?, param_name = ?, param_value = ?, sort_order = ?, status = ? WHERE id = ?',
    [param_type, param_name, param_value || param_name, sort_order || 0, status || 'active', parseInt(req.params.id)]
  );
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/parameters/:id', (req, res) => {
  run('DELETE FROM parameters WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 患者管理 API ==========

app.get('/api/patients', (req, res) => {
  const results = queryAll('SELECT * FROM patients ORDER BY id DESC');
  res.json(results);
});

app.get('/api/patients/:id', (req, res) => {
  const result = queryOne('SELECT * FROM patients WHERE id = ?', [parseInt(req.params.id)]);
  res.json(result);
});

app.post('/api/patients', (req, res) => {
  const { 
    patient_no, name, gender, age, nation, birthday, id_card, marriage, 
    birthplace, address, dept, bed_no, diagnosis, in_date, 
    contact_phone, emergency_contact, emergency_phone,
    doctor, nurse, caregiver, caregiver_phone 
  } = req.body;
  
  const columns = [
    'patient_no', 'name', 'gender', 'age', 'nation', 'birthday', 'id_card', 'marriage',
    'birthplace', 'address', 'dept', 'bed_no', 'diagnosis', 'in_date', 'status',
    'contact_phone', 'emergency_contact', 'emergency_phone', 'doctor', 'nurse', 'caregiver', 'caregiver_phone'
  ];
  const values = [
    patient_no || null,
    name.trim(),
    gender || null,
    age || null,
    nation || null,
    birthday || null,
    id_card || null,
    marriage || null,
    birthplace || null,
    address || null,
    dept || null,
    bed_no || null,
    diagnosis || null,
    in_date || new Date().toISOString().split('T')[0],
    '在院',
    contact_phone || null,
    emergency_contact || null,
    emergency_phone || null,
    doctor || null,
    nurse || null,
    caregiver || null,
    caregiver_phone || null
  ];
  
  const result = run(`INSERT INTO patients (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, values);
  res.json({ id: result.lastInsertRowid, ...req.body });
});

app.put('/api/patients/:id', (req, res) => {
  const { 
    patient_no, name, gender, age, nation, birthday, id_card, marriage, 
    birthplace, address, dept, bed_no, diagnosis, in_date, out_date, status, 
    contact_phone, emergency_contact, emergency_phone,
    doctor, nurse, caregiver, caregiver_phone
  } = req.body;
  
  const existingPatient = queryOne('SELECT * FROM patients WHERE id = ?', [parseInt(req.params.id)]);
  if (!existingPatient) {
    return res.status(404).json({ error: '患者不存在' });
  }
  
  const oldBedNo = existingPatient.bed_no;
  
  const patientName = name || existingPatient.name;
  
  run(`
    UPDATE patients SET patient_no = ?, name = ?, gender = ?, age = ?, nation = ?, birthday = ?, 
      id_card = ?, marriage = ?, birthplace = ?, address = ?, dept = ?, bed_no = ?, 
      diagnosis = ?, in_date = ?, out_date = ?, status = ?, contact_phone = ?, 
      emergency_contact = ?, emergency_phone = ?, doctor = ?, nurse = ?, 
      caregiver = ?, caregiver_phone = ?, updated_at = datetime('now')
    WHERE id = ?
  `, [
    patient_no || null,
    patientName,
    gender || null,
    age || null,
    nation || null,
    birthday || null,
    id_card || null,
    marriage || null,
    birthplace || null,
    address || null,
    dept || null,
    bed_no || null,
    diagnosis || null,
    in_date || null,
    out_date || null,
    status || '在院',
    contact_phone || null,
    emergency_contact || null,
    emergency_phone || null,
    doctor || null,
    nurse || null,
    caregiver || null,
    caregiver_phone || null,
    parseInt(req.params.id)
  ]);
  
  // 处理床位变动
  const newBedNo = bed_no || null;
  
  if (status === '出院' && oldBedNo) {
    run("UPDATE beds SET status = '空闲', patient_id = NULL WHERE bed_no = ?", [oldBedNo]);
  } else if (newBedNo !== oldBedNo) {
    if (oldBedNo) {
      run("UPDATE beds SET status = '空闲', patient_id = NULL WHERE bed_no = ?", [oldBedNo]);
    }
    if (newBedNo) {
      run("UPDATE beds SET status = '占用', patient_id = ? WHERE bed_no = ?", [parseInt(req.params.id), newBedNo]);
    }
  }
  
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/patients/:id', (req, res) => {
  run('DELETE FROM patients WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 医养记录 API ==========

app.get('/api/medical-records', (req, res) => {
  const patientId = req.query.patient_id;
  let sql = `
    SELECT mr.*, p.name as patient_name, p.patient_no
    FROM medical_records mr
    LEFT JOIN patients p ON mr.patient_id = p.id
    ORDER BY mr.created_at DESC
  `;
  let params = [];
  if (patientId) {
    sql = `
      SELECT mr.*, p.name as patient_name, p.patient_no
      FROM medical_records mr
      LEFT JOIN patients p ON mr.patient_id = p.id
      WHERE mr.patient_id = ?
      ORDER BY mr.created_at DESC
    `;
    params = [parseInt(patientId)];
  }
  const results = queryAll(sql, params);
  res.json(results);
});

app.post('/api/medical-records', (req, res) => {
  const { patient_id, record_type, content, doctor } = req.body;
  const result = run(
    'INSERT INTO medical_records (patient_id, record_type, content, doctor) VALUES (?, ?, ?, ?)',
    [patient_id || null, record_type || null, content || null, doctor || null]
  );
  res.json({ id: result.lastInsertRowid, ...req.body });
});

app.put('/api/medical-records/:id', (req, res) => {
  const { record_type, content } = req.body;
  const fields = [];
  const values = [];
  
  if (record_type !== undefined) { fields.push('record_type = ?'); values.push(record_type); }
  if (content !== undefined) { fields.push('content = ?'); values.push(content); }
  
  if (fields.length > 0) {
    values.push(parseInt(req.params.id));
    run(`UPDATE medical_records SET ${fields.join(', ')} WHERE id = ?`, values);
  }
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/medical-records/:id', (req, res) => {
  run('DELETE FROM medical_records WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 日常照护 API ==========
app.get('/api/daily-care', (req, res) => {
  const patientId = req.query.patient_id;
  let sql = `
    SELECT dc.*, p.name as patient_name, p.patient_no
    FROM daily_care dc
    LEFT JOIN patients p ON dc.patient_id = p.id
  `;
  const params = [];
  if (patientId) {
    sql += ' WHERE dc.patient_id = ?';
    params.push(patientId);
  }
  sql += ' ORDER BY dc.care_date DESC, dc.id DESC';
  const results = queryAll(sql, params);
  res.json(results);
});

app.post('/api/daily-care', (req, res) => {
  const { patient_id, care_date, care_item, times, executor, result, remark, created_by } = req.body;
  const result2 = run(
    'INSERT INTO daily_care (patient_id, care_date, care_item, times, executor, result, remark, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [patient_id, care_date, care_item, times, executor, result, remark, created_by]
  );
  res.json({ id: result2.lastInsertRowid, patient_id, care_date, care_item });
});

app.put('/api/daily-care/:id', (req, res) => {
  const { care_date, care_item, times, executor, result, remark } = req.body;
  run(
    'UPDATE daily_care SET care_date = ?, care_item = ?, times = ?, executor = ?, result = ?, remark = ? WHERE id = ?',
    [care_date, care_item, times, executor, result, remark, parseInt(req.params.id)]
  );
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/daily-care/:id', (req, res) => {
  run('DELETE FROM daily_care WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 生命体征记录 API ==========
app.get('/api/vital-signs', (req, res) => {
  const patientId = req.query.patient_id;
  let sql = `
    SELECT v.*, p.name as patient_name, p.patient_no
    FROM vital_signs v
    LEFT JOIN patients p ON v.patient_id = p.id
  `;
  const params = [];
  if (patientId) {
    sql += ' WHERE v.patient_id = ?';
    params.push(patientId);
  }
  sql += ' ORDER BY v.record_time DESC, v.id DESC';
  const results = queryAll(sql, params);
  res.json(results);
});

app.post('/api/vital-signs', (req, res) => {
  const { patient_id, record_time, temperature, pulse, respiration, blood_pressure, spo2, blood_sugar, executor, remark } = req.body;
  const result = run(
    'INSERT INTO vital_signs (patient_id, record_time, temperature, pulse, respiration, blood_pressure, spo2, blood_sugar, executor, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [patient_id, record_time, temperature, pulse, respiration, blood_pressure, spo2, blood_sugar, executor, remark]
  );
  res.json({ id: result.lastInsertRowid, patient_id, record_time });
});

app.put('/api/vital-signs/:id', (req, res) => {
  const { record_time, temperature, pulse, respiration, blood_pressure, spo2, blood_sugar, executor, remark } = req.body;
  run(
    'UPDATE vital_signs SET record_time = ?, temperature = ?, pulse = ?, respiration = ?, blood_pressure = ?, spo2 = ?, blood_sugar = ?, executor = ?, remark = ? WHERE id = ?',
    [record_time, temperature, pulse, respiration, blood_pressure, spo2, blood_sugar, executor, remark, parseInt(req.params.id)]
  );
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/vital-signs/:id', (req, res) => {
  run('DELETE FROM vital_signs WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 医嘱管理 API ==========

app.get('/api/orders', (req, res) => {
  const patientId = req.query.patient_id;
  let sql = `
    SELECT o.*, p.name as patient_name, p.patient_no
    FROM orders o
    LEFT JOIN patients p ON o.patient_id = p.id
    ORDER BY o.created_at DESC
  `;
  let params = [];
  if (patientId) {
    sql = `
      SELECT o.*, p.name as patient_name, p.patient_no
      FROM orders o
      LEFT JOIN patients p ON o.patient_id = p.id
      WHERE o.patient_id = ?
      ORDER BY o.created_at DESC
    `;
    params = [parseInt(patientId)];
  }
  const results = queryAll(sql, params);
  res.json(results);
});

app.post('/api/orders', (req, res) => {
  const { 
    patient_id, order_no, order_name, dose, unit, frequency, days, method,
    exec_dept, quantity, exam_part, drip_rate, description, start_time,
    stop_date, doctor, prescriber, executor, stopper
  } = req.body;
  
  const columns = [
    'patient_id', 'order_no', 'order_name', 'dose', 'unit', 'frequency', 'days', 'method',
    'exec_dept', 'quantity', 'exam_part', 'drip_rate', 'description', 'start_time',
    'stop_date', 'doctor', 'prescriber', 'executor', 'stopper', 'status'
  ];
  const values = [
    patient_id || null, order_no || null, order_name || null, dose || null, unit || null,
    frequency || null, days || null, method || null, exec_dept || null, quantity || null,
    exam_part || null, drip_rate || null, description || null, start_time || null,
    stop_date || null, doctor || null, prescriber || null, executor || null, stopper || null, '待执行'
  ];
  
  const result = run(
    `INSERT INTO orders (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    values
  );
  res.json({ id: result.lastInsertRowid, ...req.body });
});

app.put('/api/orders/:id', (req, res) => {
  const { 
    order_no, order_name, dose, unit, frequency, days, method,
    exec_dept, quantity, exam_part, drip_rate, description, start_time,
    stop_date, doctor, prescriber, executor, stopper, status, execute_time
  } = req.body;
  
  const fields = [];
  const values = [];
  
  if (order_no !== undefined) { fields.push('order_no = ?'); values.push(order_no); }
  if (order_name !== undefined) { fields.push('order_name = ?'); values.push(order_name); }
  if (dose !== undefined) { fields.push('dose = ?'); values.push(dose); }
  if (unit !== undefined) { fields.push('unit = ?'); values.push(unit); }
  if (frequency !== undefined) { fields.push('frequency = ?'); values.push(frequency); }
  if (days !== undefined) { fields.push('days = ?'); values.push(days); }
  if (method !== undefined) { fields.push('method = ?'); values.push(method); }
  if (exec_dept !== undefined) { fields.push('exec_dept = ?'); values.push(exec_dept); }
  if (quantity !== undefined) { fields.push('quantity = ?'); values.push(quantity); }
  if (exam_part !== undefined) { fields.push('exam_part = ?'); values.push(exam_part); }
  if (drip_rate !== undefined) { fields.push('drip_rate = ?'); values.push(drip_rate); }
  if (description !== undefined) { fields.push('description = ?'); values.push(description); }
  if (start_time !== undefined) { fields.push('start_time = ?'); values.push(start_time); }
  if (stop_date !== undefined) { fields.push('stop_date = ?'); values.push(stop_date); }
  if (doctor !== undefined) { fields.push('doctor = ?'); values.push(doctor); }
  if (prescriber !== undefined) { fields.push('prescriber = ?'); values.push(prescriber); }
  if (executor !== undefined) { fields.push('executor = ?'); values.push(executor); }
  if (stopper !== undefined) { fields.push('stopper = ?'); values.push(stopper); }
  if (status !== undefined) { fields.push('status = ?'); values.push(status); }
  if (execute_time !== undefined) { fields.push('execute_time = ?'); values.push(execute_time); }
  
  if (fields.length > 0) {
    values.push(parseInt(req.params.id));
    run(`UPDATE orders SET ${fields.join(', ')} WHERE id = ?`, values);
  }
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/orders/:id', (req, res) => {
  run('DELETE FROM orders WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 床位管理 API ==========

app.get('/api/beds', (req, res) => {
  const results = queryAll('SELECT b.*, p.name as patient_name FROM beds b LEFT JOIN patients p ON b.patient_id = p.id ORDER BY b.bed_no');
  res.json(results);
});

app.post('/api/beds', (req, res) => {
  const { bed_no, room_no, bed_type, price } = req.body;
  const result = run(
    'INSERT INTO beds (bed_no, room_no, bed_type, price) VALUES (?, ?, ?, ?)',
    [bed_no || null, room_no || null, bed_type || '双人间', price || 0]
  );
  res.json({ id: result.lastInsertRowid, ...req.body });
});

app.put('/api/beds/:id', (req, res) => {
  const { bed_no, room_no, bed_type, status, patient_id, price } = req.body;
  run('UPDATE beds SET bed_no = ?, room_no = ?, bed_type = ?, status = ?, patient_id = ?, price = ? WHERE id = ?',
    [bed_no || null, room_no || null, bed_type || null, status || '空闲', patient_id || null, price || 0, parseInt(req.params.id)]);
  res.json({ id: req.params.id, success: true });
});

app.delete('/api/beds/:id', (req, res) => {
  run('DELETE FROM beds WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// ========== 统计 API ==========

app.get('/api/statistics', (req, res) => {
  const inHospital = queryOne('SELECT COUNT(*) as count FROM patients WHERE status = ?', ['在院']);
  const today = new Date().toISOString().split('T')[0];
  const inToday = queryOne('SELECT COUNT(*) as count FROM patients WHERE in_date = ?', [today]);
  const outToday = queryOne('SELECT COUNT(*) as count FROM patients WHERE out_date = ? AND status = ?', [today, '出院']);
  const totalBeds = queryOne('SELECT COUNT(*) as count FROM beds');
  const occupiedBeds = queryOne("SELECT COUNT(*) as count FROM beds WHERE status = '占用'");
  const totalOrders = queryOne('SELECT COUNT(*) as count FROM orders');
  const longTermOrders = queryOne("SELECT COUNT(*) as count FROM orders WHERE order_type = '长期医嘱'");
  const tempOrders = queryOne("SELECT COUNT(*) as count FROM orders WHERE order_type = '临时医嘱'");

  res.json({
    inHospital: inHospital?.count || 0,
    inToday: inToday?.count || 0,
    outToday: outToday?.count || 0,
    bedUsage: totalBeds?.count > 0 ? Math.round((occupiedBeds?.count || 0) / totalBeds.count * 100) : 0,
    totalBeds: totalBeds?.count || 0,
    occupiedBeds: occupiedBeds?.count || 0,
    totalOrders: totalOrders?.count || 0,
    longTermOrders: longTermOrders?.count || 0,
    tempOrders: tempOrders?.count || 0
  });
});

app.get('/api/statistics/patients', (req, res) => {
  const startDate = req.query.start_date;
  const endDate = req.query.end_date;
  let sql = 'SELECT * FROM patients WHERE 1=1';
  const params = [];
  if (startDate) {
    sql += ' AND in_date >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND in_date <= ?';
    params.push(endDate);
  }
  sql += ' ORDER BY in_date DESC';
  const results = queryAll(sql, params);
  res.json(results);
});

app.get('/api/statistics/records', (req, res) => {
  const startDate = req.query.start_date;
  const endDate = req.query.end_date;
  let sql = 'SELECT * FROM medical_records WHERE 1=1';
  const params = [];
  if (startDate) {
    sql += ' AND created_at >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND created_at <= ?';
    params.push(endDate);
  }
  sql += ' ORDER BY created_at DESC';
  const results = queryAll(sql, params);
  res.json(results);
});

app.get('/api/statistics/orders', (req, res) => {
  const startDate = req.query.start_date;
  const endDate = req.query.end_date;
  let sql = 'SELECT * FROM orders WHERE 1=1';
  const params = [];
  if (startDate) {
    sql += ' AND created_at >= ?';
    params.push(startDate);
  }
  if (endDate) {
    sql += ' AND created_at <= ?';
    params.push(endDate);
  }
  sql += ' ORDER BY created_at DESC';
  const results = queryAll(sql, params);
  res.json(results);
});

// ========== 角色 API ==========

app.get('/api/roles', (req, res) => {
  const results = queryAll('SELECT * FROM roles ORDER BY id');
  results.forEach(r => r.permissions = JSON.parse(r.permissions || '[]'));
  res.json(results);
});

// ========== 自定义统计查询 API ==========

// 获取所有表名和字段信息
app.get('/api/statistics/tables', (req, res) => {
  const tables = queryAll("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
  const tableInfo = {};
  tables.forEach(t => {
    const tableName = t.name;
    const columns = queryAll(`PRAGMA table_info(${tableName})`);
    tableInfo[tableName] = columns.map(c => ({
      name: c.name,
      type: c.type,
      displayName: getColumnDisplayName(c.name)
    }));
  });
  res.json(tableInfo);
});

// 自定义查询
app.post('/api/statistics/query', (req, res) => {
  try {
    const { table, fields, conditions, startDate, endDate, dateField } = req.body;

    if (!table || !fields || !Array.isArray(fields) || fields.length === 0) {
      return res.status(400).json({ error: '参数不完整' });
    }

    // 验证表名安全性
    const validTables = ['patients', 'medical_records', 'daily_care', 'vital_signs', 'orders', 'beds', 'users', 'departments', 'parameters'];
    if (!validTables.includes(table)) {
      return res.status(400).json({ error: '无效的表名' });
    }

    let sql = `SELECT ${fields.join(', ')} FROM ${table} WHERE 1=1`;
    const params = [];

    if (startDate && dateField) {
      sql += ` AND ${dateField} >= ?`;
      params.push(startDate);
    }
    if (endDate && dateField) {
      sql += ` AND ${dateField} <= ?`;
      params.push(endDate);
    }

    if (conditions && Array.isArray(conditions)) {
      conditions.forEach(cond => {
        if (cond.field && cond.operator && cond.value !== undefined) {
          sql += ` AND ${cond.field} ${cond.operator} ?`;
          params.push(cond.value);
        }
      });
    }

    sql += ' ORDER BY id DESC LIMIT 1000';

    const results = queryAll(sql, params);
    res.json(results);
  } catch (err) {
    logError('自定义查询失败', err);
    res.status(500).json({ error: err.message });
  }
});

// 导出Excel
app.post('/api/statistics/export', (req, res) => {
  try {
    const XLSX = require('xlsx');
    const { data, columns, title } = req.body;

    if (!data || !Array.isArray(data) || data.length === 0) {
      return res.status(400).json({ error: '没有数据可以导出' });
    }

    const worksheetData = [];
    const headers = columns.map(c => c.displayName || c.name);
    worksheetData.push(headers);

    data.forEach(row => {
      const rowData = columns.map(c => {
        let value = row[c.name];
        if (value === null || value === undefined) return '';
        return String(value);
      });
      worksheetData.push(rowData);
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(worksheetData);
    ws['!cols'] = columns.map(c => ({ wch: Math.max((c.displayName || c.name).length * 2, 12) }));
    XLSX.utils.book_append_sheet(wb, ws, '统计数据');

    const excelBuffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(title || '统计数据')}.xlsx"`);
    res.send(excelBuffer);
  } catch (err) {
    logError('导出Excel失败', err);
    res.status(500).json({ error: err.message });
  }
});

// 辅助函数：获取字段显示名称
function getColumnDisplayName(columnName) {
  const nameMap = {
    'id': 'ID',
    'patient_no': '住院号',
    'name': '姓名',
    'gender': '性别',
    'age': '年龄',
    'nation': '民族',
    'birthday': '出生日期',
    'id_card': '身份证号',
    'marriage': '婚姻状况',
    'birthplace': '籍贯',
    'address': '地址',
    'dept': '科室',
    'bed_no': '床位号',
    'diagnosis': '诊断',
    'in_date': '入院日期',
    'out_date': '出院日期',
    'status': '状态',
    'contact_phone': '联系电话',
    'emergency_contact': '紧急联系人',
    'emergency_phone': '紧急联系人电话',
    'doctor': '主治医生',
    'nurse': '护士',
    'caregiver': '护工',
    'caregiver_phone': '护工电话',
    'created_at': '创建时间',
    'updated_at': '更新时间',
    'record_type': '记录类型',
    'content': '内容',
    'care_date': '照护日期',
    'care_item': '照护项目',
    'times': '次数',
    'executor': '执行人',
    'result': '结果',
    'remark': '备注',
    'record_time': '记录时间',
    'temperature': '体温(℃)',
    'pulse': '脉搏(次/分)',
    'respiration': '呼吸(次/分)',
    'blood_pressure': '血压(mmHg)',
    'spo2': '血氧饱和度(%)',
    'blood_sugar': '血糖(mmol/L)',
    'order_no': '医嘱编号',
    'order_name': '医嘱名称',
    'dose': '剂量',
    'unit': '单位',
    'frequency': '频次',
    'days': '天数',
    'method': '给药方法',
    'exec_dept': '执行科室',
    'quantity': '数量',
    'exam_part': '检查部位',
    'drip_rate': '滴速',
    'description': '描述',
    'start_time': '开始时间',
    'prescription_note': '处方备注',
    'stop_date': '停止日期',
    'prescriber': '开方医生',
    'executor': '执行人',
    'stopper': '停止人',
    'room_no': '房间号',
    'bed_type': '床位类型',
    'price_per_day': '单价',
    'start_date': '入住日期',
    'end_date': '退房日期',
    'total_amount': '总费用',
    'html_content': 'HTML内容',
    'permissions': '权限'
  };
  return nameMap[columnName] || columnName;
}

// ========== 房间费用 API ==========

app.get('/api/room-fees', (req, res) => {
  const patientId = req.query.patient_id;
  let sql = 'SELECT * FROM room_fees WHERE 1=1';
  const params = [];
  if (patientId) {
    sql += ' AND patient_id = ?';
    params.push(patientId);
  }
  sql += ' ORDER BY start_date DESC';
  const results = queryAll(sql, params);
  res.json(results);
});

app.get('/api/room-fees/:id', (req, res) => {
  const result = queryOne('SELECT * FROM room_fees WHERE id = ?', [parseInt(req.params.id)]);
  res.json(result);
});

app.post('/api/room-fees', (req, res) => {
  const { patient_id, room_no, bed_no, bed_type, price_per_day, start_date } = req.body;

  if (!patient_id) {
    return res.status(400).json({ error: '患者ID不能为空' });
  }

  const existing = queryOne('SELECT * FROM room_fees WHERE patient_id = ? AND status = ?', [patient_id, '计费中']);
  if (existing) {
    return res.status(400).json({ error: '该患者已有进行中的费用记录' });
  }

  const result = run(`
    INSERT INTO room_fees (patient_id, room_no, bed_no, bed_type, price_per_day, start_date, status)
    VALUES (?, ?, ?, ?, ?, ?, '计费中')
  `, [patient_id, room_no || null, bed_no || null, bed_type || null, price_per_day || 0, start_date || new Date().toISOString().split('T')[0]]);

  res.json({ id: result.lastInsertRowid, success: true });
});

app.put('/api/room-fees/:id', (req, res) => {
  const { room_no, bed_no, bed_type, price_per_day, start_date, end_date, status, remark } = req.body;
  const id = parseInt(req.params.id);

  let days = null;
  let total_amount = null;
  if (end_date) {
    const fee = queryOne('SELECT start_date, price_per_day FROM room_fees WHERE id = ?', [id]);
    if (fee && fee.start_date) {
      const start = new Date(fee.start_date);
      const end = new Date(end_date);
      days = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
      total_amount = (days * (fee.price_per_day || 0)).toFixed(2);
    }
  }

  const fields = [];
  const values = [];

  if (room_no !== undefined) { fields.push('room_no = ?'); values.push(room_no); }
  if (bed_no !== undefined) { fields.push('bed_no = ?'); values.push(bed_no); }
  if (bed_type !== undefined) { fields.push('bed_type = ?'); values.push(bed_type); }
  if (price_per_day !== undefined) { fields.push('price_per_day = ?'); values.push(price_per_day); }
  if (start_date !== undefined) { fields.push('start_date = ?'); values.push(start_date); }
  if (end_date !== undefined) { fields.push('end_date = ?'); values.push(end_date); }
  if (days !== null) { fields.push('days = ?'); values.push(days); }
  if (total_amount !== null) { fields.push('total_amount = ?'); values.push(total_amount); }
  if (status !== undefined) { fields.push('status = ?'); values.push(status); }
  if (remark !== undefined) { fields.push('remark = ?'); values.push(remark); }

  fields.push("updated_at = datetime('now')");

  if (fields.length > 0) {
    values.push(id);
    run(`UPDATE room_fees SET ${fields.join(', ')} WHERE id = ?`, values);
  }

  res.json({ id, success: true });
});

app.delete('/api/room-fees/:id', (req, res) => {
  run('DELETE FROM room_fees WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

app.post('/api/room-fees/settle', (req, res) => {
  const { patient_id, end_date } = req.body;

  if (!patient_id) {
    return res.status(400).json({ error: '患者ID不能为空' });
  }

  const fee = queryOne('SELECT * FROM room_fees WHERE patient_id = ? AND status = ?', [patient_id, '计费中']);
  if (!fee) {
    return res.status(404).json({ error: '未找到进行中的费用记录' });
  }

  const endDate = end_date || new Date().toISOString().split('T')[0];
  const start = new Date(fee.start_date);
  const end = new Date(endDate);
  const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
  const total_amount = (days * (fee.price_per_day || 0)).toFixed(2);

  run(`
    UPDATE room_fees SET end_date = ?, days = ?, total_amount = ?, status = '已结算', updated_at = datetime('now')
    WHERE id = ?
  `, [endDate, days, total_amount, fee.id]);

  res.json({ success: true, days, total_amount });
});

// ========== 知情同意书模板 API ==========

// 获取所有模板
app.get('/api/consent-templates', (req, res) => {
  const results = queryAll('SELECT * FROM consent_templates ORDER BY updated_at DESC');
  res.json(results);
});

// 获取单个模板
app.get('/api/consent-templates/:id', (req, res) => {
  const result = queryOne('SELECT * FROM consent_templates WHERE id = ?', [parseInt(req.params.id)]);
  if (!result) {
    return res.status(404).json({ error: '模板不存在' });
  }
  res.json(result);
});

// 创建模板
app.post('/api/consent-templates', (req, res) => {
  const { name, html_content } = req.body;

  if (!name || !html_content) {
    return res.status(400).json({ error: '模板名称和HTML内容不能为空' });
  }

  const result = run(
    'INSERT INTO consent_templates (name, html_content) VALUES (?, ?)',
    [name, html_content]
  );

  res.json({ id: result.lastInsertRowid, success: true });
});

// 更新模板
app.put('/api/consent-templates/:id', (req, res) => {
  const { name, html_content } = req.body;
  const id = parseInt(req.params.id);

  const fields = [];
  const values = [];

  if (name !== undefined) { fields.push('name = ?'); values.push(name); }
  if (html_content !== undefined) { fields.push('html_content = ?'); values.push(html_content); }

  fields.push("updated_at = datetime('now')");

  if (fields.length > 0) {
    values.push(id);
    run(`UPDATE consent_templates SET ${fields.join(', ')} WHERE id = ?`, values);
  }

  res.json({ id, success: true });
});

// 删除模板
app.delete('/api/consent-templates/:id', (req, res) => {
  run('DELETE FROM consent_templates WHERE id = ?', [parseInt(req.params.id)]);
  res.json({ success: true });
});

// 生成知情同意书
app.post('/api/consent-forms/generate', (req, res) => {
  try {
    const { patient_id, template_id } = req.body;

    if (!patient_id || !template_id) {
      return res.status(400).json({ error: '患者和模板不能为空' });
    }

    // 获取患者信息
    const patient = queryOne('SELECT * FROM patients WHERE id = ?', [patient_id]);
    if (!patient) {
      return res.status(404).json({ error: '患者不存在' });
    }

    // 获取模板
    const template = queryOne('SELECT * FROM consent_templates WHERE id = ?', [template_id]);
    if (!template) {
      return res.status(404).json({ error: '模板不存在' });
    }

    let htmlContent = template.html_content || '';

    // 替换占位符
    const replacements = {
      '{{姓名}}': patient.name || '',
      '{{性别}}': patient.gender || '',
      '{{年龄}}': patient.age ? patient.age + '岁' : '',
      '{{住院号}}': patient.patient_no || '',
      '{{科室}}': patient.dept || '',
      '{{床位}}': patient.bed_no || '',
      '{{诊断}}': patient.diagnosis || '',
      '{{入院日期}}': patient.in_date || '',
      '{{身份证号}}': patient.id_card || '',
      '{{联系电话}}': patient.contact_phone || '',
      '{{地址}}': patient.address || '',
      '{{出生日期}}': patient.birthday || '',
      '{{民族}}': patient.nation || '',
      '{{婚姻状况}}': patient.marriage || '',
      '{{籍贯}}': patient.birthplace || ''
    };

    Object.entries(replacements).forEach(([key, value]) => {
      htmlContent = htmlContent.replace(new RegExp(key.replace(/[{}]/g, '\\$&'), 'g'), value);
    });

    // 返回完整的HTML文件
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>${patient.name}_知情同意书</title>
        <style>
          body { font-family: 'Microsoft YaHei', sans-serif; padding: 40px; line-height: 1.8; max-width: 800px; margin: 0 auto; }
          h1 { text-align: center; }
          @media print {
            body { padding: 20px; }
          }
        </style>
      </head>
      <body>
        ${htmlContent}
        <script>
          window.onload = function() {
            document.title = '${patient.name}_知情同意书';
          };
        </script>
      </body>
      </html>
    `);

  } catch (err) {
    logError('生成知情同意书失败', err);
    res.status(500).json({ error: err.message });
  }
});

// ========== 静态文件服务 ==========

const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(distPath, 'index.html'));
    }
  });
}

// 全局错误处理
app.use((err, req, res, next) => {
  logError('全局错误', err);
  res.status(500).json({ error: err.message });
});

// 启动服务器
initDatabase().then(() => {
  log('INFO', '医院养老管理系统启动', { port: PORT });
  app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`  医院养老管理系统`);
    console.log(`  服务器: http://localhost:${PORT}`);
    console.log(`  数据库: ${dbPath}`);
    console.log(`  默认账户: admin / admin123`);
    console.log(`  医生账户: doctor / 123456`);
    console.log(`  护士账户: nurse / 123456`);
    console.log(`========================================\n`);
  });
}).catch(err => {
  console.error('数据库初始化失败:', err);
  logError('数据库初始化失败', err);
});
