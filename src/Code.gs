// ระบบหลังบ้าน: หน้าเว็บอยู่บน GitHub Pages (โฟลเดอร์ docs/) และเรียกเข้ามาทาง doPost
//
// ลิงก์นี้เปิดสาธารณะ ใครก็เรียกได้ ทุกคำสั่งจึงต้องตรวจข้อมูลและสิทธิ์เอง
// ผู้ขอไม่มีคำสั่งแก้ไขหรือยกเลิก คำสั่ง staff* ที่อ่านหรือแก้ข้อมูลต้องมี token ของเจ้าหน้าที่

const ACTIONS = {
  submitRequest: submitRequest_,
  getMyRequests: getMyRequests_,
  staffRequestCode: staffRequestCode_,
  staffVerifyCode: staffVerifyCode_,
  staffLoad: staffLoad_,
  staffSave: staffSave_,
};

function doGet() { return ContentService.createTextOutput('ระบบขอใช้รถโรงเรียน: ' + SITE_URL); }

function doPost(e) {
  let out;
  try {
    const call = JSON.parse(e.postData.contents);
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, call.action)) throw userError_('ไม่รู้จักคำสั่งนี้');
    out = { data: ACTIONS[call.action].apply(null, call.args) };
  } catch (err) {
    if (!err.forUser) console.error(err.stack || err);
    out = { error: err.forUser ? err.message : 'ระบบขัดข้อง กรุณาลองใหม่หรือติดต่อเจ้าหน้าที่', signIn: !!err.signIn };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** ข้อผิดพลาดที่แสดงให้ผู้ใช้เห็นได้ ส่วนข้อผิดพลาดอื่นเก็บไว้ใน log เท่านั้น */
function userError_(message) { return Object.assign(new Error(message), { forUser: true }); }

// ---------- ผู้ขอ ----------

function submitRequest_(input) {
  const r = Object.assign(validateIdentity_(input), validateTrip_(input));
  if (r.startDate < now_().slice(0, 10)) throw userError_('วันที่ออกต้องไม่ใช่วันที่ผ่านมาแล้ว');
  if (input.policy !== true) throw userError_('กรุณายอมรับระเบียบการใช้รถโรงเรียน');
  withLock_(() => {
    r.no = nextNumber_();
    r.createdAt = r.updatedAt = now_();
    r.status = STATUS.HEAD;
    saveRequest_(r);
    logHistory_(r.no, r.email, 'ส่งคำขอ', 'ยอมรับระเบียบการใช้รถแล้ว');
  });
  const mailed = mailRequester_(r, 'ได้รับคำขอใช้รถ', 'ได้รับคำขอใช้รถของท่านแล้ว');
  mailStaff_(r, 'คำขอใช้รถใหม่', 'มีคำขอใหม่จาก ' + r.name);
  return { no: r.no, mailed: mailed };
}

/** อีเมลที่พิมพ์ไม่ใช่การยืนยันตัวตน จึงส่งกลับเฉพาะข้อมูลที่จำเป็น ไม่มีเบอร์โทร */
function getMyRequests_(email) {
  const mine = checkEmail_(email);
  const history = readRows_('history');
  return allRequests_().filter((r) => r.email === mine).reverse().map((r) => {
    const o = {};
    ['no', 'status', 'destination', 'startDate', 'startTime', 'endDate', 'endTime', 'vehicleType', 'vehicle', 'driver', 'staffNote']
      .forEach((k) => { o[k] = r[k]; });
    o.steps = steps_(r, history.filter((h) => h[1] === r.no));
    return o;
  });
}

const STEPS = ['ส่งคำขอ', 'หัวหน้างาน', 'รอง ผอ.', 'ผอ.', 'เดินทาง', 'ปิดงาน'];
// จำนวนขั้นที่ผ่านแล้วของแต่ละสถานะ
const STEPS_DONE = {
  [STATUS.HEAD]: 1, [STATUS.DEPUTY]: 2, [STATUS.DIRECTOR]: 3, [STATUS.APPROVED]: 4, [STATUS.TRAVELLING]: 4, [STATUS.DONE]: 6,
};

/** ไทม์ไลน์ของคำขอ วันที่ผ่านแต่ละขั้นและขั้นที่ไม่อนุมัติ/ยกเลิก อ่านจากชีตประวัติ */
function steps_(r, history) {
  const dates = [r.createdAt.slice(0, 10)];
  let done = 1;
  let stoppedOn = '';
  const move = (status, date) => {
    if (!STEPS_DONE[status]) { stoppedOn = date; return; }
    const next = STEPS_DONE[status];
    for (let i = done; i < next; i++) dates[i] = date;
    dates.length = done = next; // ถ้าเจ้าหน้าที่ย้อนสถานะ วันที่ของขั้นหลังต้องหายไปด้วย
  };
  const prefix = LABEL.status + ': ';
  history.forEach((h) => {
    const line = h[4].split('\n').find((x) => x.startsWith(prefix));
    if (line) move(line.split(' → ').pop(), h[0].slice(0, 10));
  });
  const stopped = !STEPS_DONE[r.status];
  if (!stopped && STEPS_DONE[r.status] !== done) move(r.status, ''); // มีคนแก้สถานะในชีตโดยตรง จึงไม่รู้วันที่
  // การไม่อนุมัติเกิดได้ถึงขั้นผู้อำนวยการเท่านั้น
  if (r.status === STATUS.REJECTED) done = Math.min(done, 3);
  const waiting = { [STATUS.APPROVED]: 'รอเดินทาง', [STATUS.TRAVELLING]: 'กำลังเดินทาง' }[r.status] || 'กำลังรอ';
  return STEPS.map((name, i) => {
    if (i < done) return { name, state: 'done', text: ['ส่งแล้ว', 'ผ่านแล้ว', 'ผ่านแล้ว', 'อนุมัติแล้ว', 'เดินทางแล้ว', 'เสร็จสิ้น'][i], date: dates[i] || '' };
    if (i > done) return { name, state: 'todo', text: stopped ? '-' : 'ยังไม่ถึง', date: '' };
    return stopped ? { name, state: 'stop', text: r.status, date: stoppedOn } : { name, state: 'now', text: waiting, date: '' };
  });
}

// ---------- เข้าส่วนเจ้าหน้าที่ด้วยรหัสทางอีเมล ----------

const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const SESSION_HOURS = 12;

function staff_() { return readRows_('staff').map((x) => x[0].toLowerCase()).filter(String); }

/** ตอบเหมือนกันไม่ว่าอีเมลจะอยู่ในรายชื่อหรือไม่ เพื่อไม่ให้ใช้ค้นหาว่าใครเป็นเจ้าหน้าที่ */
function staffRequestCode_(value) {
  const email = checkEmail_(value);
  const challenge = Utilities.getUuid();
  const cache = CacheService.getScriptCache();
  if (staff_().indexOf(email) < 0 || cache.get('wait-' + email)) return challenge;
  cache.put('wait-' + email, '1', 60);
  const code = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 100000000).padStart(8, '0');
  cache.put('code-' + challenge, JSON.stringify({ email: email, code: code, tries: CODE_TRIES }), CODE_MINUTES * 60);
  MailApp.sendEmail({
    to: email, name: SENDER, subject: 'รหัสเข้าส่วนเจ้าหน้าที่ ระบบขอใช้รถ',
    body: 'รหัสของท่านคือ ' + code + '\n\nใช้ได้ ' + CODE_MINUTES + ' นาที ห้ามบอกรหัสนี้กับผู้อื่น\nหากท่านไม่ได้ขอรหัส ไม่ต้องทำอะไร',
  });
  return challenge;
}

function staffVerifyCode_(challenge, code) {
  const key = 'code-' + String(challenge);
  const cache = CacheService.getScriptCache();
  // ล็อกเพื่อให้นับจำนวนครั้งที่ลองได้ถูกต้องแม้ยิงเข้ามาพร้อมกัน
  const email = withLock_(() => {
    const saved = JSON.parse(cache.get(key));
    if (!saved) return '';
    if (saved.code === String(code)) { cache.remove(key); return saved.email; }
    saved.tries -= 1;
    if (saved.tries > 0) cache.put(key, JSON.stringify(saved), CODE_MINUTES * 60); else cache.remove(key);
    return '';
  });
  if (!email) throw userError_('รหัสไม่ถูกต้องหรือหมดอายุ ถ้าลองหลายครั้งแล้ว กรุณาขอรหัสใหม่');
  const expires = Date.now() + SESSION_HOURS * 3600000;
  return { email: email, token: [email, expires, sign_(email + '|' + expires)].join('|') };
}

function sign_(text) {
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret) throw userError_('ยังไม่ได้ตั้งค่าระบบ ให้เจ้าของระบบรันฟังก์ชัน setup ก่อน');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret));
}

/** คืนอีเมลเจ้าหน้าที่ ตรวจรายชื่อทุกครั้ง ลบชื่อออกจากชีตแล้วใช้ต่อไม่ได้ทันที */
function requireStaff_(token) {
  const [email, expires, signature] = String(token).split('|');
  if (!signature || !(Number(expires) > Date.now()) || sign_(email + '|' + expires) !== signature || staff_().indexOf(email) < 0) {
    throw Object.assign(userError_('กรุณาเข้าส่วนเจ้าหน้าที่อีกครั้ง'), { signIn: true });
  }
  return email;
}

// ---------- เจ้าหน้าที่ ----------

function staffLoad_(token) {
  requireStaff_(token);
  return {
    requests: allRequests_().reverse(),
    statuses: STATUSES,
    vehicles: readRows_('vehicles').filter((x) => x[0]).map((x) => (x[1] + ' ' + x[0]).trim()),
    drivers: readRows_('drivers').map((x) => x[0]).filter(String),
  };
}

function staffSave_(token, no, input) {
  const who = requireStaff_(token);
  const next = Object.assign(validateIdentity_(input), validateTrip_(input), {
    status: oneOf_(input.status, STATUSES, LABEL.status),
    vehicle: text_(input.vehicle, LABEL.vehicle, 100),
    driver: text_(input.driver, LABEL.driver, 100),
    staffNote: text_(input.staffNote, LABEL.staffNote, 500),
  });
  let r, changes, statusChanged;
  withLock_(() => {
    r = findRequest_(String(no));
    statusChanged = r.status !== next.status;
    changes = applyChanges_(r, next, input.updatedAt, who);
  });
  if (!changes) return { mailed: true, unchanged: true };
  const mailed = mailRequester_(r, statusChanged ? 'สถานะคำขอใช้รถ: ' + r.status : 'เจ้าหน้าที่แก้ไขคำขอใช้รถ',
    statusChanged ? 'สถานะล่าสุด: ' + r.status : 'เจ้าหน้าที่แก้ไขข้อมูลคำขอของท่าน', changes);
  return { mailed: mailed };
}

// ---------- ใช้ร่วมกัน ----------

/** แก้ r ให้เป็นค่าใหม่ บันทึกพร้อมประวัติ คืนรายการที่เปลี่ยน ('' ถ้าไม่มี) ต้องเรียกภายใน withLock_ */
function applyChanges_(r, next, seenUpdatedAt, who) {
  if (seenUpdatedAt !== r.updatedAt) throw userError_('มีการแก้ไขคำขอนี้ระหว่างที่ท่านเปิดอยู่ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
  const changes = Object.keys(next).filter((k) => r[k] !== next[k])
    .map((k) => LABEL[k] + ': ' + (r[k] || '-') + ' → ' + (next[k] || '-')).join('\n');
  if (!changes) return '';
  Object.assign(r, next, { updatedAt: now_() });
  saveRequest_(r);
  logHistory_(r.no, who, 'แก้ไข', changes);
  return changes;
}

function text_(value, label, max, required) {
  const s = String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
  if (required && !s) throw userError_('กรุณากรอก' + label);
  if (s.length > max) throw userError_(label + 'ยาวเกิน ' + max + ' ตัวอักษร');
  return s;
}

function oneOf_(value, list, label) {
  if (list.indexOf(value) < 0) throw userError_('กรุณาเลือก' + label);
  return value;
}

function checkEmail_(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+$/.test(email.split('@')[0]) || email.split('@').slice(1).join('@') !== DOMAIN) {
    throw userError_('กรุณาใช้อีเมลโรงเรียนที่ลงท้ายด้วย @' + DOMAIN);
  }
  return email;
}

function validateIdentity_(input) {
  return { email: checkEmail_(input.email), name: text_(input.name, LABEL.name, 100, true) };
}

function validateTrip_(input) {
  const date = (k) => {
    const s = String(input[k] || '');
    const d = new Date(s + 'T00:00:00Z');
    if (!/^\d{4}-\d\d-\d\d$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw userError_('กรุณาระบุ' + LABEL[k]);
    return s;
  };
  const time = (k) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input[k])) throw userError_('กรุณาระบุ' + LABEL[k]);
    return String(input[k]);
  };
  const count = (k) => {
    if (!/^\d{1,3}$/.test(String(input[k]))) throw userError_(LABEL[k] + 'ต้องเป็นตัวเลข 0-999');
    return String(Number(input[k]));
  };
  const t = {
    position: text_(input.position, LABEL.position, 100, true),
    department: text_(input.department, LABEL.department, 100, true),
    phone: text_(input.phone, LABEL.phone, 30, true),
    destination: text_(input.destination, LABEL.destination, 200, true),
    purpose: text_(input.purpose, LABEL.purpose, 500, true),
    startDate: date('startDate'), startTime: time('startTime'),
    endDate: date('endDate'), endTime: time('endTime'),
    trip: oneOf_(input.trip, TRIPS, LABEL.trip),
    teachers: count('teachers'), students: count('students'),
    controller: text_(input.controller, LABEL.controller, 100, true),
    vehicleType: oneOf_(input.vehicleType, VEHICLE_TYPES, LABEL.vehicleType),
  };
  if (t.endDate + t.endTime <= t.startDate + t.startTime) throw userError_('เวลากลับต้องอยู่หลังเวลาออก');
  return t;
}
