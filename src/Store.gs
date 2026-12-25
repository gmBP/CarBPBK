// ฐานข้อมูลใน Google Sheets

const DOMAIN = 'bp-school.ac.th';
const TZ = 'Asia/Bangkok';

const STATUS = {
  HEAD: 'รอหัวหน้างานยานพาหนะ',
  DEPUTY: 'รอรองผู้อำนวยการ',
  DIRECTOR: 'รอผู้อำนวยการ',
  APPROVED: 'อนุมัติแล้ว รอเดินทาง',
  TRAVELLING: 'กำลังเดินทาง',
  DONE: 'เสร็จสิ้น',
  REJECTED: 'ไม่อนุมัติ',
  CANCELLED: 'ยกเลิก',
};
// จำนวนขั้นที่ผ่านแล้วของแต่ละสถานะ (จาก 6 ขั้นในไทม์ไลน์)
const STEPS_DONE = {
  [STATUS.HEAD]: 1, [STATUS.DEPUTY]: 2, [STATUS.DIRECTOR]: 3, [STATUS.APPROVED]: 4, [STATUS.TRAVELLING]: 4, [STATUS.DONE]: 6,
};
const STATUSES = Object.keys(STATUS).map((k) => STATUS[k]);
// คำขอที่เจ้าหน้าที่ลบ แถวยังอยู่ในชีตเพื่อกู้คืนได้ แต่ทุกหน้าจะมองไม่เห็น
const DELETED = 'ลบแล้ว';
const TRIPS = ['ไป-กลับ', 'พักค้าง'];
const VEHICLE_TYPES = ['รถตู้', 'Mu-7', 'รถ 6 ล้อ', 'รถกระบะ'];

// ลำดับในนี้คือลำดับคอลัมน์ในชีต
const REQUEST_COLUMNS = [
  ['no', 'เลขที่'],
  ['createdAt', 'วันที่ส่ง'],
  ['updatedAt', 'แก้ไขล่าสุด'],
  ['status', 'สถานะ'],
  ['email', 'อีเมล'],
  ['name', 'ชื่อ-สกุล'],
  ['position', 'ตำแหน่ง'],
  ['department', 'สังกัด'],
  ['phone', 'เบอร์ติดต่อ'],
  ['destination', 'ไปราชการที่'],
  ['purpose', 'เพื่อ'],
  ['startDate', 'วันที่ออก'],
  ['startTime', 'เวลาออก'],
  ['endDate', 'วันที่กลับถึง'],
  ['endTime', 'เวลากลับถึง'],
  ['trip', 'รูปแบบการเดินทาง'],
  ['teachers', 'จำนวนครู'],
  ['students', 'จำนวนนักเรียน'],
  ['controller', 'ผู้ควบคุมรถ'],
  ['vehicleType', 'ประเภทรถที่ขอ'],
  ['needDriver', 'ต้องการคนขับ'],
  ['vehicle', 'ทะเบียนรถที่จัด'],
  ['driver', 'พนักงานขับรถ'],
  ['staffNote', 'หมายเหตุเจ้าหน้าที่'],
  ['opinion', 'ความเห็นหัวหน้างาน'],
  ['signers', 'ผู้พิจารณา'], // ชื่อผู้พิจารณาแต่ละขั้น ณ วันที่บันทึก (JSON)
  ['acceptedAt', 'คนขับรับงานเมื่อ'],
  ['mileageOut', 'เลขไมล์ออก'],
  ['mileageIn', 'เลขไมล์กลับ'],
  ['driverNote', 'หมายเหตุคนขับ'],
  ['files', 'ไฟล์แนบ'], // JSON [{ id, name }] ของไฟล์ใน Drive
];
const LABEL = REQUEST_COLUMNS.reduce((o, c) => { o[c[0]] = c[1]; return o; }, {});

const SHEETS = {
  requests: ['คำขอ', REQUEST_COLUMNS.map((c) => c[1])],
  history: ['ประวัติ', ['เวลา', 'เลขที่', 'ผู้ทำรายการ', 'รายการ', 'รายละเอียด']],
  staff: ['เจ้าหน้าที่', ['อีเมล', 'ชื่อ', 'สิทธิ์']],
  vehicles: ['รถ', ['ทะเบียน', 'ประเภท', 'รุ่น', 'ที่นั่ง', 'ใช้งาน']],
  drivers: ['คนขับ', ['ชื่อ-สกุล', 'ใช้งาน']],
  approvers: ['ผู้อนุมัติ', ['ขั้น', 'ชื่อ-สกุล', 'ตำแหน่ง', 'ใช้งาน', 'ลายเซ็น']],
  repairs: ['ซ่อมบำรุง', ['รหัส', 'ทะเบียน', 'วันที่เข้าซ่อม', 'เลขระยะทางเมื่อเข้าซ่อม', 'รายการซ่อม', 'จำนวนเงิน (บาท)', 'สถานที่ซ่อม', 'วันตรวจรับ', 'ประเภทงบประมาณ']],
  signatures: ['ลายเซ็นผู้ขอ', ['เลขที่', 'ลายเซ็น']], // แยกชีต เพราะข้อความยาว ไม่ให้หน้ารายการช้า
};
const EDITOR = 'แก้ไข';
const VIEWER = 'ดูอย่างเดียว';
const ACTIVE = 'ใช้';
const INACTIVE = 'ปิด';

/** รันครั้งเดียวจากหน้าแก้ไข Apps Script: สร้างแท็บฐานข้อมูล โฟลเดอร์ไฟล์แนบ และรหัสลับ รันซ้ำได้ ข้อมูลเดิมไม่หาย */
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRET')) props.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  let book;
  if (props.getProperty('SHEET_ID')) {
    book = SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
  } else {
    book = SpreadsheetApp.create('ฐานข้อมูลระบบขอใช้รถโรงเรียน');
    props.setProperty('SHEET_ID', book.getId());
  }
  Object.keys(SHEETS).forEach((key) => addSheet_(book, key));
  if (!readRows_('staff').length) appendRow_('staff', [Session.getEffectiveUser().getEmail().toLowerCase(), 'ผู้ดูแลระบบ', EDITOR]);
  if (!props.getProperty('FOLDER_ID')) props.setProperty('FOLDER_ID', DriveApp.createFolder('ไฟล์แนบระบบขอใช้รถ').getId());
  console.log('ฐานข้อมูล: ' + book.getUrl());
}

/** สร้างแท็บพร้อมหัวคอลัมน์ ถ้ามีอยู่แล้วไม่ทำอะไร */
function addSheet_(book, key) {
  const [name, headers] = SHEETS[key];
  if (book.getSheetByName(name)) return;
  const sheet = book.insertSheet(name);
  sheet.getRange(1, 1, 1, headers.length).setNumberFormat('@').setValues([headers]).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function book_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw userError_('ยังไม่ได้ตั้งค่าระบบ ให้เจ้าของระบบรันฟังก์ชัน setup ก่อน');
  return SpreadsheetApp.openById(id);
}

function sheet_(key) {
  const [name, headers] = SHEETS[key];
  const sheet = book_().getSheetByName(name);
  if (!sheet) throw userError_('ไม่พบชีต "' + name + '"');
  const actual = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
  // ถ้ามีคนสลับหรือลบคอลัมน์ ให้หยุดทันที ดีกว่าเขียนข้อมูลผิดช่อง
  if (actual.join('|') !== headers.join('|')) throw userError_('หัวคอลัมน์ในชีต "' + name + '" ถูกเปลี่ยน กรุณาแก้กลับ');
  return sheet;
}

function readRows_(key) {
  const sheet = sheet_(key);
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, SHEETS[key][1].length).getDisplayValues().map((r) => r.map((v) => v.trim()));
}

function writeRow_(sheet, rowNumber, values) {
  if (rowNumber > sheet.getMaxRows()) sheet.insertRowAfter(sheet.getMaxRows());
  // '@' กัน Sheets แปลงวันที่/เบอร์โทร ส่วนช่องว่างนำหน้ากันข้อความที่ขึ้นต้นด้วย = กลายเป็นสูตร (ตัดออกตอนอ่าน)
  const safe = values.map((v) => String(v === undefined || v === null ? '' : v)).map((v) => (/^[=+\-@]/.test(v) ? ' ' + v : v));
  sheet.getRange(rowNumber, 1, 1, safe.length).setNumberFormat('@').setValues([safe]);
}

function appendRow_(key, values) {
  const sheet = sheet_(key);
  writeRow_(sheet, sheet.getLastRow() + 1, values);
}

function allRequests_() { return allRows_().filter((r) => r.status !== DELETED); }

/** รวมคำขอที่ลบแล้ว */
function allRows_() {
  return readRows_('requests').map((row, i) => {
    const r = { row: i + 2 };
    REQUEST_COLUMNS.forEach((c, j) => { r[c[0]] = row[j]; });
    r.email = r.email.toLowerCase();
    return r;
  }).filter((r) => r.no);
}

function findRequest_(no) {
  const r = allRequests_().find((x) => x.no === no);
  if (!r) throw userError_('ไม่พบคำขอเลขที่ ' + no);
  return r;
}

function saveRequest_(r) {
  const sheet = sheet_('requests');
  writeRow_(sheet, r.row || sheet.getLastRow() + 1, REQUEST_COLUMNS.map((c) => r[c[0]]));
}

function logHistory_(no, who, action, detail) {
  appendRow_('history', [now_(), no, who, action, detail || '']);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw userError_('มีผู้ใช้งานพร้อมกันหลายคน กรุณาลองอีกครั้ง');
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }

/** เลขที่ บท.04/000/ปีงบประมาณ (พ.ศ.) เริ่มนับใหม่ทุก 1 ต.ค. ต้องเรียกภายใน withLock_ */
function nextNumber_() {
  const [y, m] = now_().split('-').map(Number);
  const suffix = '/' + (y + 543 + (m >= 10 ? 1 : 0));
  // นับคำขอที่ลบแล้ว และเลขแบบเดิมที่ไม่มี บท.04 ด้วย เลขที่ใช้ไปแล้วต้องไม่ถูกใช้ซ้ำ
  const last = allRows_().filter((r) => r.no.endsWith(suffix))
    .reduce((max, r) => Math.max(max, Number(r.no.split('/').slice(-2)[0])), 0);
  return 'บท.04/' + String(last + 1).padStart(3, '0') + suffix;
}
