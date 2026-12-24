// หน้าเว็บและฟังก์ชันที่หน้าเว็บเรียกได้
//
// ผู้ขอ:       submitRequest, getMyRequests, sendEditLink  (ไม่มีฟังก์ชันแก้ไข)
// ลิงก์อีเมล:  openEditLink, saveFromLink, cancelFromLink  (ต้องมีรหัสในลิงก์)
// เจ้าหน้าที่:  staffLoad, staffSave                        (ต้องเป็นอีเมลในชีตเจ้าหน้าที่)

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.edit) return page_('Edit', { token: p.edit });
  if (p.page === 'staff') return page_('Staff', { email: visitor_(), allowed: isStaff_() });
  return page_('Index', { domain: DOMAIN });
}

function page_(file, data) {
  const t = HtmlService.createTemplateFromFile(file);
  t.data = JSON.stringify(Object.assign({ trips: TRIPS, vehicleTypes: VEHICLE_TYPES }, data)).replace(/</g, '\\u003c');
  return t.evaluate().setTitle('ระบบขอใช้รถโรงเรียน').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include_(file) { return HtmlService.createHtmlOutputFromFile(file).getContent(); }

// ---------- ผู้ขอ ----------

function submitRequest(input) {
  const r = Object.assign(validateIdentity_(input), validateTrip_(input));
  if (r.startDate < now_().slice(0, 10)) throw new Error('วันที่ออกต้องไม่ใช่วันที่ผ่านมาแล้ว');
  if (input.policy !== true) throw new Error('กรุณายอมรับระเบียบการใช้รถโรงเรียน');
  publicUrl_();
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

/** อีเมลที่พิมพ์ไม่ใช่การยืนยันตัวตน จึงส่งกลับเฉพาะข้อมูลที่จำเป็น ไม่มีเบอร์โทรและไม่มีลิงก์แก้ไข */
function getMyRequests(email) {
  const mine = checkEmail_(email);
  return allRequests_().filter((r) => r.email === mine).reverse().map((r) => {
    const can = permissions_(r);
    const o = { linkable: can.edit || can.cancel };
    ['no', 'status', 'destination', 'startDate', 'startTime', 'endDate', 'endTime', 'vehicleType', 'vehicle', 'driver', 'staffNote']
      .forEach((k) => { o[k] = r[k]; });
    return o;
  });
}

function sendEditLink(no, email) {
  const r = findRequest_(String(no));
  if (r.email !== checkEmail_(email)) throw new Error('ไม่พบคำขอเลขที่ ' + no);
  const can = permissions_(r);
  if (!can.edit && !can.cancel) throw new Error('คำขอนี้แก้ไขไม่ได้แล้ว กรุณาติดต่อเจ้าหน้าที่');
  const cache = CacheService.getScriptCache();
  const key = 'link-' + r.no;
  if (cache.get(key)) throw new Error('เพิ่งส่งลิงก์ไปแล้ว กรุณาตรวจอีเมล หรือลองใหม่ในอีก 5 นาที');
  if (!mailRequester_(r, 'ลิงก์แก้ไขคำขอใช้รถ', 'ลิงก์แก้ไขคำขอใช้รถของท่าน')) throw new Error('ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่ภายหลัง');
  cache.put(key, '1', 300);
}

// ---------- ลิงก์แก้ไขจากอีเมล ----------

/** ผู้ขอแก้ไขได้จนกว่าหัวหน้างานจะพิจารณา และยกเลิกได้จนกว่าจะออกเดินทาง */
function permissions_(r) {
  return {
    edit: r.status === STATUS.HEAD,
    cancel: [STATUS.HEAD, STATUS.DEPUTY, STATUS.DIRECTOR, STATUS.APPROVED].indexOf(r.status) >= 0,
  };
}

function openEditLink(token) {
  const r = requestFromToken_(token);
  return { request: r, can: permissions_(r) };
}

function saveFromLink(token, input) {
  const trip = validateTrip_(input);
  let r, changes;
  withLock_(() => {
    r = requestFromToken_(token);
    if (!permissions_(r).edit) throw new Error('คำขอนี้แก้ไขไม่ได้แล้ว กรุณาติดต่อเจ้าหน้าที่');
    if (trip.startDate !== r.startDate && trip.startDate < now_().slice(0, 10)) throw new Error('วันที่ออกต้องไม่ใช่วันที่ผ่านมาแล้ว');
    changes = applyChanges_(r, trip, input.updatedAt, r.email);
  });
  if (!changes) return { mailed: true, unchanged: true };
  const mailed = mailRequester_(r, 'แก้ไขคำขอใช้รถแล้ว', 'บันทึกการแก้ไขแล้ว', changes);
  mailStaff_(r, 'ผู้ขอแก้ไขคำขอใช้รถ', r.name + ' แก้ไขคำขอ', changes);
  return { mailed: mailed };
}

function cancelFromLink(token) {
  let r;
  withLock_(() => {
    r = requestFromToken_(token);
    if (!permissions_(r).cancel) throw new Error('คำขอนี้ยกเลิกไม่ได้แล้ว กรุณาติดต่อเจ้าหน้าที่');
    applyChanges_(r, { status: STATUS.CANCELLED }, r.updatedAt, r.email);
  });
  const mailed = mailRequester_(r, 'ยกเลิกคำขอใช้รถแล้ว', 'ยกเลิกคำขอเรียบร้อยแล้ว');
  mailStaff_(r, 'ผู้ขอยกเลิกคำขอใช้รถ', r.name + ' ยกเลิกคำขอ');
  return { mailed: mailed };
}

// ---------- เจ้าหน้าที่ ----------

/** อีเมลที่ Google ยืนยันแล้ว ว่างเมื่อเข้าผ่านลิงก์สาธารณะ ห้ามใช้ getEffectiveUser เพราะคืนค่าเจ้าของระบบเสมอ */
function visitor_() { return Session.getActiveUser().getEmail().toLowerCase(); }

function staff_() {
  return readRows_('staff').filter((x) => x[0]).map((x) => ({ email: x[0].toLowerCase(), name: x[1] }));
}

function isStaff_() {
  const email = visitor_();
  return !!email && staff_().some((s) => s.email === email);
}

function requireStaff_() {
  if (!isStaff_()) throw new Error('หน้านี้สำหรับเจ้าหน้าที่เท่านั้น');
  return visitor_();
}

function staffLoad() {
  requireStaff_();
  return {
    requests: allRequests_().reverse(),
    statuses: STATUSES,
    vehicles: readRows_('vehicles').filter((x) => x[0]).map((x) => (x[1] + ' ' + x[0]).trim()),
    drivers: readRows_('drivers').map((x) => x[0]).filter(String),
  };
}

function staffSave(no, input) {
  const who = requireStaff_();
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
  if (seenUpdatedAt !== r.updatedAt) throw new Error('มีการแก้ไขคำขอนี้ระหว่างที่ท่านเปิดอยู่ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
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
  if (required && !s) throw new Error('กรุณากรอก' + label);
  if (s.length > max) throw new Error(label + 'ยาวเกิน ' + max + ' ตัวอักษร');
  return s;
}

function oneOf_(value, list, label) {
  if (list.indexOf(value) < 0) throw new Error('กรุณาเลือก' + label);
  return value;
}

function checkEmail_(value) {
  const email = String(value || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+$/.test(email.split('@')[0]) || email.split('@').slice(1).join('@') !== DOMAIN) {
    throw new Error('กรุณาใช้อีเมลโรงเรียนที่ลงท้ายด้วย @' + DOMAIN);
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
    if (!/^\d{4}-\d\d-\d\d$/.test(s) || isNaN(d) || d.toISOString().slice(0, 10) !== s) throw new Error('กรุณาระบุ' + LABEL[k]);
    return s;
  };
  const time = (k) => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input[k])) throw new Error('กรุณาระบุ' + LABEL[k]);
    return input[k];
  };
  const count = (k) => {
    if (!/^\d{1,3}$/.test(String(input[k]))) throw new Error(LABEL[k] + 'ต้องเป็นตัวเลข 0-999');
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
  if (t.endDate + t.endTime <= t.startDate + t.startTime) throw new Error('เวลากลับต้องอยู่หลังเวลาออก');
  return t;
}
