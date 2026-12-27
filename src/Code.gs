// ระบบหลังบ้าน: หน้าเว็บอยู่บน GitHub Pages (โฟลเดอร์ docs/) และเรียกเข้ามาทาง doPost
//
// ลิงก์นี้เปิดสาธารณะ ใครก็เรียกได้ ทุกคำสั่งจึงต้องตรวจข้อมูลและสิทธิ์เอง
// ผู้ขอไม่มีคำสั่งแก้ไขหรือยกเลิก และต้องมี token จากการยืนยันอีเมล คำสั่ง getDocument/getJob/reportJob ต้องมีรหัสจากลิงก์ คำสั่ง staff* ที่อ่านหรือแก้ข้อมูลต้องมี token ของเจ้าหน้าที่

// เป็นฟังก์ชันเพราะ Apps Script โหลดไฟล์ทีละไฟล์ ค่าที่อ้างถึงไฟล์อื่นจึงต้องอ่านตอนใช้งาน
function actions_() {
  return {
    // ทุกคน
    getBoard: getBoard_, userRequestCode: userRequestCode_, userVerifyCode: userVerifyCode_,
    // ผู้ขอที่ยืนยันอีเมลแล้ว
    submitRequest: submitRequest_, getMyRequests: getMyRequests_, mailMyDocument: mailMyDocument_,
    // ผู้ที่มีลิงก์ลับของเอกสารหรือใบสั่งงาน
    getDocument: getDocument_, getJob: getJob_, reportJob: reportJob_,
    // เจ้าหน้าที่
    staffSignIn: staffSignIn_, staffChangePassword: staffChangePassword_, staffSetPassword: staffSetPassword_,
    staffRequestCode: staffRequestCode_, staffVerifyCode: staffVerifyCode_,
    staffLoad: staffLoad_, staffBook: staffBook_, staffSave: staffSave_, staffDelete: staffDelete_, staffRestore: staffRestore_, staffFile: staffFile_, staffSaveTable: staffSaveTable_, staffSaveRepair: staffSaveRepair_,
  };
}

function doGet() { return ContentService.createTextOutput('ระบบขอใช้รถโรงเรียน: ' + SITE_URL); }

function doPost(e) {
  let out;
  try {
    const call = JSON.parse(e.postData.contents);
    const actions = actions_();
    if (!Object.prototype.hasOwnProperty.call(actions, call.action)) throw userError_('ไม่รู้จักคำสั่งนี้');
    out = { data: actions[call.action].apply(null, call.args) };
  } catch (err) {
    if (!err.forUser) console.error(err.stack || err);
    out = { error: err.forUser ? err.message : 'ระบบขัดข้อง กรุณาลองใหม่หรือติดต่อเจ้าหน้าที่', signIn: !!err.signIn };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** ข้อผิดพลาดที่แสดงให้ผู้ใช้เห็นได้ ส่วนข้อผิดพลาดอื่นเก็บไว้ใน log เท่านั้น */
function userError_(message) { return Object.assign(new Error(message), { forUser: true }); }

// ---------- ผู้ขอ ----------

const DAILY_LIMIT = 10;

function submitRequest_(token, input) {
  // อีเมลมาจากการยืนยัน ไม่ใช่จากที่หน้าเว็บส่งมา
  const r = Object.assign(validateIdentity_({ email: requireUser_(token), name: input.name }), validateTrip_(input));
  checkNotPast_(r);
  if (input.policy !== true) throw userError_('กรุณายอมรับระเบียบการใช้รถโรงเรียน');
  const signature = checkSignature_(input.signature);
  const files = storeFiles_(input.files);
  try {
    withLock_(() => {
      const today = now_().slice(0, 10);
      if (allRequests_().filter((x) => x.email === r.email && x.createdAt.slice(0, 10) === today).length >= DAILY_LIMIT) {
        throw userError_('อีเมลนี้ส่งคำขอครบ ' + DAILY_LIMIT + ' รายการของวันนี้แล้ว กรุณาติดต่อเจ้าหน้าที่');
      }
      r.files = files.length ? JSON.stringify(files.map((f) => ({ id: f.file.getId(), name: f.name }))) : '';
      createRequest_(r, r.email, 'ส่งคำขอ', 'ยอมรับระเบียบการใช้รถแล้ว');
      if (signature) appendRow_('signatures', [r.no, signature]);
    });
  } catch (e) {
    files.forEach((f) => f.file.setTrashed(true));
    throw e;
  }
  const mailed = mailRequester_(r, 'ได้รับคำขอใช้รถ', 'ได้รับคำขอใช้รถของท่านแล้ว');
  mailStaff_(r, 'คำขอใช้รถใหม่', 'มีคำขอใหม่จาก ' + r.name);
  return { no: r.no, mailed: mailed };
}

/** ออกเลขที่ บันทึกคำขอใหม่ และเก็บประวัติว่าใครสร้าง ต้องเรียกภายใน withLock_ */
function createRequest_(r, who, action, detail) {
  r.no = nextNumber_();
  r.createdAt = r.updatedAt = now_();
  r.status = STATUS.HEAD;
  saveRequest_(r);
  logHistory_(r.no, who, action, detail);
}

/** คำขอของผู้ที่ยืนยันอีเมลแล้ว ส่งเฉพาะข้อมูลที่หน้าเว็บใช้ และรหัสเปิดเอกสารเมื่ออนุมัติครบ */
function getMyRequests_(token) {
  const mine = requireUser_(token);
  const history = readRows_('history');
  return allRequests_().filter((r) => r.email === mine).reverse().map((r) => {
    const o = {};
    ['no', 'status', 'destination', 'startDate', 'startTime', 'endDate', 'endTime', 'vehicleType', 'vehicle', 'driver', 'staffNote']
      .forEach((k) => { o[k] = r[k]; });
    o.steps = steps_(r, history.filter((h) => h[1] === r.no));
    if (STEPS_DONE[r.status] >= 4) o.docKey = docKey_(r);
    return o;
  });
}

const STEPS = ['ส่งคำขอ', 'หัวหน้างาน', 'รอง ผอ.', 'ผอ.', 'เดินทาง', 'ปิดงาน'];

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

/** ส่งลิงก์เอกสารไปที่อีเมลของผู้ขอ */
function mailMyDocument_(token, no) {
  const mine = requireUser_(token);
  const r = findRequest_(String(no));
  if (r.email !== mine || STEPS_DONE[r.status] < 4 || !STEPS_DONE[r.status]) throw userError_('เอกสารจะพร้อมเมื่อคำขออนุมัติครบแล้ว');
  const cache = CacheService.getScriptCache();
  if (cache.get('doc-' + r.no)) throw userError_('เพิ่งส่งเอกสารไปแล้ว กรุณารอ 10 นาทีก่อนขออีกครั้ง');
  if (!mailRequester_(r, 'เอกสาร บท.04', 'เอกสารขอใช้รถของท่าน')) throw userError_('ส่งอีเมลไม่สำเร็จ กรุณาติดต่อเจ้าหน้าที่');
  cache.put('doc-' + r.no, '1', 600);
}

/** รถและตารางของเดือนที่ใครก็เปิดได้ จึงมีแค่รถและเวลา ไม่มีชื่อผู้ขอ สถานที่ หรือคนขับ */
function getBoard_(month) {
  if (!/^\d{4}-\d\d$/.test(month)) throw userError_('กรุณาระบุเดือน');
  const bookings = allRequests_()
    .filter((r) => STEPS_DONE[r.status] && r.startDate.slice(0, 7) <= month && r.endDate.slice(0, 7) >= month)
    .map((r) => ({
      startDate: r.startDate, startTime: r.startTime, endDate: r.endDate, endTime: r.endTime, vehicle: r.vehicle, vehicleType: r.vehicleType,
      state: r.status === STATUS.TRAVELLING ? 'out' : r.status === STATUS.DONE ? 'done' : r.status === STATUS.APPROVED ? 'ok' : 'wait',
    }));
  return { fleet: fleet_(), bookings: bookings };
}

// ---------- เข้าส่วนเจ้าหน้าที่ด้วยรหัสผ่าน (รหัสทางอีเมลใช้ตั้งครั้งแรกหรือเมื่อลืม) ----------
//
// หน้าเว็บแปลงรหัสผ่านเป็น key ด้วย PBKDF2 ก่อนส่ง ที่นี่จึงไม่เคยเห็นรหัสผ่านจริง
// เก็บเฉพาะ HMAC ของ key กับ salt สุ่มรายคน ใน Script Properties ไม่เก็บในชีต เพราะมีคนเปิดชีตได้มากกว่า

const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const CODES_PER_HOUR = 5;
const SESSION_HOURS = 12;
const REMEMBER_HOURS = 30 * 24;
const PASSWORD_TRIES = 5;
const LOCK_MINUTES = 15;

function staff_() { return readRows_('staff').map((x) => x[0].toLowerCase()).filter(String); }
function editors_() { return readRows_('staff').filter((x) => x[0] && x[2] !== VIEWER).map((x) => x[0].toLowerCase()); }

/** ผู้ดูแลระบบคือเจ้าของ Apps Script คนเดียวที่ตั้งรหัสผ่านให้ผู้อื่นได้ */
function isOwner_(email) { return email === Session.getEffectiveUser().getEmail().toLowerCase(); }

/** อีเมลนอกรายชื่อเจ้าหน้าที่ แจ้งทันทีว่าเข้าไม่ได้ */
function checkStaffEmail_(value) {
  const email = checkEmail_(value);
  if (staff_().indexOf(email) < 0) throw userError_('อีเมลนี้ไม่มีสิทธิ์เข้าส่วนเจ้าหน้าที่ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  return email;
}

/** { salt, hash, given } given = ผู้ดูแลตั้งให้ เจ้าตัวยังไม่ได้เปลี่ยน ถ้ายังไม่มีรหัสผ่านคืน null */
function password_(email) { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PASSWORD ' + email)); }
function passwordHash_(email, salt, key) { return sign_(['password', email, salt, key].join('|')); }

function savePassword_(email, key, given) {
  if (!/^[0-9a-f]{64}$/.test(key)) throw userError_('รหัสผ่านไม่ถูกต้อง กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
  const salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('PASSWORD ' + email, JSON.stringify({ salt: salt, hash: passwordHash_(email, salt, key), given: !!given }));
  CacheService.getScriptCache().remove('tries-' + email);
}

/** ตรวจรหัสผ่าน ผิดครบ 5 ครั้งต้องรอ 15 นาที */
function checkPassword_(email, key) {
  const cache = CacheService.getScriptCache();
  // ล็อกเพื่อให้นับจำนวนครั้งที่ลองได้ถูกต้องแม้ยิงเข้ามาพร้อมกัน
  withLock_(() => {
    const saved = password_(email);
    if (!saved) throw userError_('ยังไม่ได้ตั้งรหัสผ่านสำหรับอีเมลนี้ กรุณากด "ตั้งรหัสผ่านครั้งแรก หรือลืมรหัสผ่าน"');
    const tries = Number(cache.get('tries-' + email)) || 0;
    if (tries >= PASSWORD_TRIES) throw userError_('ใส่รหัสผ่านผิดหลายครั้ง กรุณารอ ' + LOCK_MINUTES + ' นาที หรือกด "ลืมรหัสผ่าน"');
    if (passwordHash_(email, saved.salt, String(key)) !== saved.hash) {
      cache.put('tries-' + email, String(tries + 1), LOCK_MINUTES * 60);
      throw userError_('รหัสผ่านไม่ถูกต้อง');
    }
    cache.remove('tries-' + email);
  });
}

// ผูกกับ salt ของรหัสผ่าน เมื่อรหัสผ่านเปลี่ยน เครื่องที่เคยเข้าไว้จะใช้ต่อไม่ได้
function sessionSign_(email, expires) { return sign_(['session', email, expires, (password_(email) || { salt: '' }).salt].join('|')); }
function newSession_(email, remember) {
  const expires = Date.now() + (remember ? REMEMBER_HOURS : SESSION_HOURS) * 3600000;
  return { email: email, token: [email, expires, sessionSign_(email, expires)].join('|') };
}

function staffSignIn_(value, key, remember) {
  const email = checkStaffEmail_(value);
  checkPassword_(email, key);
  return newSession_(email, remember === true);
}

function staffChangePassword_(token, key, newKey, remember) {
  const email = requireStaff_(token);
  checkPassword_(email, key);
  savePassword_(email, newKey);
  return newSession_(email, remember === true);
}

function staffSetPassword_(token, value, newKey) {
  const who = requireStaff_(token);
  if (!isOwner_(who)) throw userError_('เฉพาะผู้ดูแลระบบที่ตั้งรหัสผ่านให้ผู้อื่นได้');
  const email = checkStaffEmail_(value);
  if (email === who) throw userError_('กรุณาเปลี่ยนรหัสผ่านของตัวเองที่ปุ่ม "เปลี่ยนรหัสผ่าน"');
  savePassword_(email, newKey, true);
  withLock_(() => logHistory_('-', who, 'ตั้งรหัสผ่านเจ้าหน้าที่', email));
}

function staffRequestCode_(value) {
  return sendCode_(checkStaffEmail_(value), 'code-', 'รหัสเข้าส่วนเจ้าหน้าที่ ระบบขอใช้รถ');
}

/** newKey คือรหัสผ่านใหม่ที่ตั้งพร้อมกับการยืนยันอีเมล */
function staffVerifyCode_(challenge, code, newKey, remember) {
  const email = takeCode_('code-' + String(challenge), code);
  checkStaffEmail_(email); // อาจถูกลบออกจากรายชื่อหลังขอรหัส
  if (newKey) savePassword_(email, newKey);
  return Object.assign(newSession_(email, remember === true), { passwordSaved: !!newKey });
}

// ---------- รหัส 8 หลักทางอีเมล ใช้ทั้งเจ้าหน้าที่และผู้ขอ ----------

/** ส่งรหัสทางอีเมล คืนเลขอ้างอิงที่ต้องส่งกลับมาพร้อมรหัส prefix แยกรหัสของผู้ขอกับเจ้าหน้าที่ ใช้ข้ามกันไม่ได้ */
function sendCode_(email, prefix, subject) {
  const cache = CacheService.getScriptCache();
  // กันผู้อื่นพิมพ์อีเมลแล้วกดส่งรหัสรัวๆ
  withLock_(() => {
    const recent = (key) => (JSON.parse(cache.get(key)) || []).filter((at) => at > Date.now() - 3600000);
    const sent = recent('sent-' + email);
    if (sent.length && sent[sent.length - 1] > Date.now() - 60000) throw userError_('เพิ่งส่งรหัสไปที่อีเมลนี้ กรุณารอ 1 นาทีก่อนขอรหัสใหม่');
    if (sent.length >= CODES_PER_HOUR) throw userError_('อีเมลนี้ขอรหัสครบ ' + CODES_PER_HOUR + ' ครั้งใน 1 ชั่วโมงแล้ว กรุณารอ หรือติดต่อผู้ดูแลระบบ');
    // ใครก็ขอรหัสผู้ขอได้ จึงจำกัดรวมทั้งระบบ ไม่ให้โควตาอีเมลแจ้งเตือนหมด รหัสของเจ้าหน้าที่ไม่นับรวม
    if (prefix === USER_CODE) {
      const all = recent('sent-all');
      if (all.length >= USER_CODES_PER_HOUR) throw userError_('ขณะนี้มีผู้ขอรหัสจำนวนมาก กรุณาลองใหม่ภายหลัง');
      cache.put('sent-all', JSON.stringify(all.concat(Date.now())), 3600);
    }
    cache.put('sent-' + email, JSON.stringify(sent.concat(Date.now())), 3600);
  });
  const challenge = Utilities.getUuid();
  const code = String(parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 12), 16) % 100000000).padStart(8, '0');
  cache.put(prefix + challenge, JSON.stringify({ email: email, code: code, tries: CODE_TRIES }), CODE_MINUTES * 60);
  MailApp.sendEmail({
    to: email, name: SENDER, subject: subject,
    body: 'รหัสของท่านคือ ' + code + '\n\nกลับไปกรอกรหัสนี้ในหน้าเว็บที่เปิดค้างไว้\nใช้ได้ ' + CODE_MINUTES + ' นาที ห้ามบอกรหัสนี้กับผู้อื่น\nหากท่านไม่ได้ขอรหัส ไม่ต้องทำอะไร',
  });
  return challenge;
}

/** รหัสถูกต้องคืนอีเมลและใช้ซ้ำไม่ได้ ผิดครบจำนวนครั้งต้องขอใหม่ */
function takeCode_(key, code) {
  const cache = CacheService.getScriptCache();
  // ล็อกเพื่อให้นับจำนวนครั้งที่ลองได้ถูกต้องแม้ยิงเข้ามาพร้อมกัน
  const email = withLock_(() => {
    const saved = JSON.parse(cache.get(key));
    if (!saved) return '';
    if (saved.code === String(code).trim()) { cache.remove(key); return saved.email; }
    saved.tries -= 1;
    if (saved.tries > 0) cache.put(key, JSON.stringify(saved), CODE_MINUTES * 60); else cache.remove(key);
    return '';
  });
  if (!email) throw userError_('รหัสไม่ถูกต้องหรือหมดอายุ ถ้าลองหลายครั้งแล้ว กรุณาขอรหัสใหม่');
  return email;
}

// ---------- ผู้ขอ: ยืนยันอีเมลครั้งแรก แล้วเครื่องจำไว้ (แบบเดียวกับ School Care) ----------

const USER_DAYS = 180;
const USER_CODE = 'ucode-';
const USER_CODES_PER_HOUR = 60;

// คำนำหน้า 'user' ทำให้ token ผู้ขอใช้เข้าส่วนเจ้าหน้าที่ไม่ได้
function userSign_(email, expires) { return sign_(['user', email, expires].join('|')); }
function newUserSession_(email) {
  const expires = Date.now() + USER_DAYS * 86400000;
  return { email: email, token: [email, expires, userSign_(email, expires)].join('|') };
}

function userRequestCode_(value) { return sendCode_(checkEmail_(value), USER_CODE, 'รหัสยืนยันอีเมล ระบบขอใช้รถ'); }
function userVerifyCode_(challenge, code) { return newUserSession_(takeCode_(USER_CODE + String(challenge), code)); }

/** คืนอีเมลของผู้ขอที่ยืนยันแล้ว */
function requireUser_(token) {
  const [email, expires, signature] = String(token).split('|');
  if (!signature || !(Number(expires) > Date.now()) || userSign_(email, expires) !== signature) {
    throw Object.assign(userError_('กรุณายืนยันอีเมลอีกครั้ง'), { signIn: true });
  }
  return email;
}

function sign_(text) {
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret) throw userError_('ยังไม่ได้ตั้งค่าระบบ ให้เจ้าของระบบรันฟังก์ชัน setup ก่อน');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret));
}

/** คืนอีเมลเจ้าหน้าที่ ตรวจรายชื่อทุกครั้ง ลบชื่อออกจากชีตแล้วใช้ต่อไม่ได้ทันที */
function requireStaff_(token, toEdit) {
  const [email, expires, signature] = String(token).split('|');
  if (!signature || !(Number(expires) > Date.now()) || sessionSign_(email, expires) !== signature || staff_().indexOf(email) < 0) {
    throw Object.assign(userError_('กรุณาเข้าส่วนเจ้าหน้าที่อีกครั้ง'), { signIn: true });
  }
  if (toEdit && editors_().indexOf(email) < 0) throw userError_('บัญชีนี้ดูได้อย่างเดียว');
  return email;
}

// ---------- เจ้าหน้าที่ ----------

function staffLoad_(token) {
  const who = requireStaff_(token);
  const canEdit = editors_().indexOf(who) >= 0;
  const mine = password_(who);
  const bookedBy = {};
  const deletion = {};
  readRows_('history').forEach((h) => {
    if (h[3] === STAFF_BOOKED) bookedBy[h[1]] = h[2];
    if (h[3] === STAFF_DELETED) deletion[h[1]] = h;
  });
  const rows = allRows_().reverse();
  return {
    canEdit: canEdit,
    canBook: canEdit, // หน้าเว็บซ่อนเมนูจองรถถ้าไม่มีค่านี้ คือยังไม่ได้ deploy โค้ดที่มี staffBook
    canDelete: canEdit,
    password: mine ? (mine.given ? 'given' : 'own') : 'none',
    // ผู้ดูแลเห็นว่าใครมีรหัสผ่านแล้ว คนอื่นไม่ได้ค่านี้และหน้าเว็บจะไม่แสดงปุ่มตั้งรหัสผ่าน
    passwords: isOwner_(who) ? staff_().filter((x) => password_(x)) : null,
    requests: rows.filter((r) => r.status !== DELETED).map((r) => Object.assign({}, r, {
      files: files_(r).map((f) => f.name),
      bookedBy: bookedBy[r.no] || '',
      docKey: docKey_(r),
      // คนที่ดูได้อย่างเดียวต้องไม่ได้ลิงก์คนขับ เพราะลิงก์นั้นเปลี่ยนสถานะได้
      jobKey: canEdit && r.driver && STEPS_DONE[r.status] >= 4 ? jobKey_(r) : '',
    })),
    deleted: canEdit ? rows.filter((r) => r.status === DELETED).map((r) => {
      const [at, , by] = deletion[r.no] || ['', '', ''];
      return Object.assign({}, r, { deletedAt: at, deletedBy: by });
    }) : [],
    statuses: STATUSES,
    opinions: OPINIONS,
    fleet: fleet_(),
    drivers: readRows_('drivers').filter((x) => x[0] && x[1] !== INACTIVE).map((x) => x[0]),
    tables: canEdit ? tables_() : null,
    repairs: repairs_(),
  };
}

const STAFF_BOOKED = 'เจ้าหน้าที่จองรถ';

/** เจ้าหน้าที่จองให้ตัวเองหรือจองแทนผู้อื่น เลือกรถและคนขับไว้ก่อนได้ แต่ยังต้องผ่านการอนุมัติทุกขั้น */
function staffBook_(token, input) {
  const who = requireStaff_(token, true);
  const r = Object.assign(validateIdentity_(input), validateTrip_(input), {
    vehicle: text_(input.vehicle, LABEL.vehicle, 100),
    driver: text_(input.driver, LABEL.driver, 100),
  });
  checkNotPast_(r);
  withLock_(() => {
    checkOverlap_('', Object.assign({ status: STATUS.HEAD }, r), input.allowOverlap);
    createRequest_(r, who, STAFF_BOOKED, 'จองให้ ' + r.name + ' (' + r.email + ')');
  });
  const mailed = mailRequester_(r, 'เจ้าหน้าที่จองรถให้ท่าน', 'เจ้าหน้าที่จองรถให้ท่านแล้ว อยู่ระหว่างรออนุมัติ');
  mailStaff_(r, 'คำขอใช้รถใหม่', 'มีคำขอใหม่ของ ' + r.name + ' จองโดยเจ้าหน้าที่ ' + who);
  return { no: r.no, mailed: mailed };
}

function staffSave_(token, no, input) {
  const who = requireStaff_(token, true);
  const next = Object.assign(validateIdentity_(input), validateTrip_(input), {
    status: oneOf_(input.status, STATUSES, LABEL.status),
    vehicle: text_(input.vehicle, LABEL.vehicle, 100),
    driver: text_(input.driver, LABEL.driver, 100),
    staffNote: text_(input.staffNote, LABEL.staffNote, 500),
    opinion: text_(input.opinion, LABEL.opinion, 300),
    mileageOut: mileage_(input.mileageOut, LABEL.mileageOut),
    mileageIn: mileage_(input.mileageIn, LABEL.mileageIn),
    driverNote: text_(input.driverNote, LABEL.driverNote, 500),
  });
  checkMileage_(next);
  if (next.status === STATUS.REJECTED && !next.staffNote) throw userError_('กรุณากรอกเหตุผลที่ไม่อนุมัติในช่องหมายเหตุ');
  if (STEPS_DONE[next.status] >= 2) {
    if (!next.opinion) throw userError_('กรุณาเลือกความเห็นหัวหน้างานยานพาหนะ');
    const needs = OPINIONS.indexOf(next.opinion); // 0-1 ใช้ทั้งรถและคนขับ, 2 ใช้รถอย่างเดียว
    if (needs >= 0 && needs <= 2 && !next.vehicle) throw userError_('กรุณาเลือกรถ');
    if (needs >= 0 && needs <= 1 && !next.driver) throw userError_('กรุณาเลือกพนักงานขับรถ');
  }
  let r, changes, statusChanged;
  withLock_(() => {
    r = findRequest_(String(no));
    statusChanged = r.status !== next.status;
    const reassigned = ['vehicle', 'driver', 'startDate', 'startTime', 'endDate', 'endTime'].some((k) => r[k] !== next[k])
      || (!STEPS_DONE[r.status] && STEPS_DONE[next.status]);
    if (reassigned) checkOverlap_(r.no, next, input.allowOverlap);
    r.signers = signers_(r, next.status);
    changes = applyChanges_(r, next, input.updatedAt, who);
  });
  if (!changes) return { mailed: true, unchanged: true };
  const mailed = mailRequester_(r, statusChanged ? 'สถานะคำขอใช้รถ: ' + r.status : 'เจ้าหน้าที่แก้ไขคำขอใช้รถ',
    statusChanged ? 'สถานะล่าสุด: ' + r.status : 'เจ้าหน้าที่แก้ไขข้อมูลคำขอของท่าน', changes);
  return { mailed: mailed };
}

const STAFF_DELETED = 'ลบคำขอ';

/** ซ่อนคำขอจากทุกหน้า ไม่ลบแถวในชีต สถานะเดิมเก็บในประวัติเพื่อใช้ตอนกู้คืน */
function staffDelete_(token, no, seenUpdatedAt) {
  const who = requireStaff_(token, true);
  let r, before;
  withLock_(() => {
    r = findRequest_(String(no));
    checkFresh_(r, seenUpdatedAt);
    if (r.status === STATUS.TRAVELLING) throw userError_('รถกำลังเดินทางอยู่ กรุณาปิดงานก่อนลบ');
    before = r.status;
    r.status = DELETED;
    r.updatedAt = now_();
    saveRequest_(r);
    logHistory_(r.no, who, STAFF_DELETED, before);
  });
  // คำขอที่ยังดำเนินการอยู่ ผู้ขอต้องรู้ว่าจะไม่ได้ใช้รถ
  const active = STEPS_DONE[before] && before !== STATUS.DONE;
  return { mailed: !active || mailRequester_(r, 'เจ้าหน้าที่ลบคำขอใช้รถ', 'เจ้าหน้าที่ลบคำขอใช้รถของท่านแล้ว'), notified: !!active };
}

function staffRestore_(token, no) {
  const who = requireStaff_(token, true);
  let r;
  withLock_(() => {
    r = allRows_().find((x) => x.no === String(no) && x.status === DELETED);
    const log = readRows_('history').filter((h) => h[1] === String(no) && h[3] === STAFF_DELETED).pop();
    if (!r || !log || STATUSES.indexOf(log[4]) < 0) throw userError_('กู้คืนคำขอเลขที่ ' + no + ' ไม่ได้');
    const clash = overlap_(r.no, Object.assign({}, r, { status: log[4] }));
    if (clash) throw userError_('กู้คืนไม่ได้ เพราะรถหรือคนขับถูกใช้ในคำขอเลขที่ ' + clash.no + ' ในเวลาเดียวกันแล้ว');
    r.status = log[4];
    r.updatedAt = now_();
    saveRequest_(r);
    logHistory_(r.no, who, 'กู้คืนคำขอ', r.status);
  });
  const active = STEPS_DONE[r.status] && r.status !== STATUS.DONE;
  return { mailed: !active || mailRequester_(r, 'เจ้าหน้าที่กู้คืนคำขอใช้รถ', 'เจ้าหน้าที่กู้คืนคำขอใช้รถของท่านแล้ว'), notified: !!active };
}

/** คำขออื่นที่ยังไม่จบ และใช้รถหรือคนขับเดียวกันในเวลาที่ซ้อนกัน */
function overlap_(no, next) {
  const active = (x) => STEPS_DONE[x.status] && x.status !== STATUS.DONE;
  if (!active(next)) return null;
  return allRequests_().find((x) => x.no !== no && active(x)
    && ((next.vehicle && x.vehicle === next.vehicle) || (next.driver && x.driver === next.driver))
    && x.startDate + x.startTime < next.endDate + next.endTime && next.startDate + next.startTime < x.endDate + x.endTime);
}

function checkOverlap_(no, next, allow) {
  const clash = allow === 'yes' ? null : overlap_(no, next);
  if (clash) throw userError_('รถหรือคนขับซ้อนเวลากับคำขอเลขที่ ' + clash.no + ' ถ้าต้องการใช้ซ้อนกัน ให้ติ๊กยืนยันก่อนบันทึก');
}

// ---------- ใช้ร่วมกัน ----------

function checkNotPast_(r) { if (r.startDate < now_().slice(0, 10)) throw userError_('วันที่ออกต้องไม่ใช่วันที่ผ่านมาแล้ว'); }

function checkFresh_(r, seenUpdatedAt) {
  if (seenUpdatedAt !== r.updatedAt) throw userError_('มีการแก้ไขคำขอนี้ระหว่างที่ท่านเปิดอยู่ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
}

/** แก้ r ให้เป็นค่าใหม่ บันทึกพร้อมประวัติ คืนรายการที่เปลี่ยน ('' ถ้าไม่มี) ต้องเรียกภายใน withLock_ */
function applyChanges_(r, next, seenUpdatedAt, who) {
  checkFresh_(r, seenUpdatedAt);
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

function mileage_(value, label) {
  const s = String(value === undefined || value === null ? '' : value).replace(/,/g, '').trim();
  if (!/^\d{0,7}$/.test(s)) throw userError_(label + 'ต้องเป็นตัวเลขไม่เกิน 7 หลัก');
  return s && String(Number(s));
}

function checkMileage_(r) {
  if (r.mileageOut && r.mileageIn && Number(r.mileageIn) < Number(r.mileageOut)) throw userError_('เลขไมล์กลับต้องไม่น้อยกว่าเลขไมล์ออก');
}

function date_(value, label) {
  const s = String(value || '');
  const d = new Date(s + 'T00:00:00Z');
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw userError_('กรุณาระบุ' + label);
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
  const date = (k) => date_(input[k], LABEL[k]);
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
    needDriver: input.needDriver === 'ต้องการ' ? 'ต้องการ' : 'ไม่ต้องการ',
  };
  if (t.endDate + t.endTime <= t.startDate + t.startTime) throw userError_('เวลากลับต้องอยู่หลังเวลาออก');
  return t;
}
