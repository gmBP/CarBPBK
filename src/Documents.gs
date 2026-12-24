// เอกสาร บท.04 ผู้พิจารณา ลายเซ็น และไฟล์แนบ

const OPINIONS = [
  'ทั้งรับและส่ง',
  'ไปส่งเที่ยวเดียว',
  'ไม่มีพนักงานขับรถ',
  'รถโรงเรียนไม่ว่าง ให้ใช้รถยนต์ส่วนตัวและเบิกค่าน้ำมันตามระเบียบ',
  'รถโรงเรียนไม่ว่าง ให้ไปรถรับจ้างตามระเบียบ',
];
const APPROVER_STEPS = ['หัวหน้างานยานพาหนะ', 'รองผู้อำนวยการ', 'ผู้อำนวยการ'];
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_SIGNATURE = 45000; // ช่องในชีตเก็บได้ 50,000 ตัวอักษร

function linkKey_(text) { return sign_(text).replace(/=+$/, ''); }
function docKey_(r) { return linkKey_('doc|' + r.no); }
/** ผูกกับชื่อคนขับ เมื่อเปลี่ยนคนขับ QR ใบเดิมจะใช้ไม่ได้ */
function jobKey_(r) { return linkKey_('job|' + r.no + '|' + r.driver); }
function pageLink_(page, r, key) { return SITE_URL + page + '#no=' + encodeURIComponent(r.no) + '&k=' + key; }

function requestByKey_(no, key, makeKey) {
  const r = allRequests_().find((x) => x.no === String(no));
  if (!r || makeKey(r) !== String(key)) throw userError_('ลิงก์นี้ใช้ไม่ได้แล้ว กรุณาขอลิงก์ใหม่จากเจ้าหน้าที่');
  return r;
}

function getDocument_(no, key) {
  const r = requestByKey_(no, key, docKey_);
  const o = {};
  ['no', 'status', 'createdAt', 'name', 'position', 'department', 'phone', 'destination', 'purpose', 'startDate', 'startTime',
    'endDate', 'endTime', 'trip', 'teachers', 'students', 'controller', 'vehicleType', 'vehicle', 'driver', 'opinion', 'staffNote']
    .forEach((k) => { o[k] = r[k]; });
  const own = readRows_('signatures').find((x) => x[0] === r.no);
  o.signature = own ? own[1] : '';
  o.approved = STEPS_DONE[r.status] >= 4;
  const steps = steps_(r, readRows_('history').filter((h) => h[1] === r.no));
  const names = signerNames_(r);
  const table = readRows_('approvers');
  o.decisions = APPROVER_STEPS.map((step, i) => {
    const s = steps[i + 1];
    const decided = i < names.length && (s.state === 'done' || (s.state === 'stop' && r.status === STATUS.REJECTED));
    const name = decided ? names[i] : (approver_(table, step) || [])[1] || '';
    const row = table.find((x) => x[0] === step && x[1] === name) || [];
    return {
      name: name, title: row[2] || step, date: decided ? s.date : '', signature: decided ? row[4] || '' : '',
      result: !decided ? '' : s.state === 'done' ? 'yes' : 'no',
    };
  });
  return o;
}

function approver_(table, step) { return table.filter((x) => x[0] === step && x[1] && x[3] !== INACTIVE).pop(); }
function signerNames_(r) { return r.signers ? JSON.parse(r.signers) : []; }

/** จำชื่อผู้พิจารณาของแต่ละขั้นไว้กับคำขอ เปลี่ยนผู้บริหารภายหลังเอกสารเก่าต้องไม่เปลี่ยนตาม */
function signers_(r, nextStatus) {
  if (r.status === nextStatus || nextStatus === STATUS.CANCELLED) return r.signers;
  const count = Math.min(3, nextStatus === STATUS.REJECTED ? STEPS_DONE[r.status] || 0 : STEPS_DONE[nextStatus] - 1);
  const table = readRows_('approvers');
  const before = signerNames_(r);
  // ขั้นที่เคยไม่อนุมัติแล้วกลับมาพิจารณาใหม่ ให้ใช้ผู้พิจารณาคนปัจจุบัน
  if (r.status === STATUS.REJECTED) before.pop();
  const names = [];
  for (let i = 0; i < count; i++) names.push(before[i] || (approver_(table, APPROVER_STEPS[i]) || [])[1] || '');
  return names.length ? JSON.stringify(names) : '';
}

function checkSignature_(value) {
  if (!value) return '';
  if (typeof value !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value)) throw userError_('ลายเซ็นไม่ถูกต้อง กรุณาเซ็นใหม่');
  if (value.length > MAX_SIGNATURE) throw userError_('ไฟล์ลายเซ็นใหญ่เกินไป');
  return value;
}

/** รับเฉพาะ PDF/JPG/PNG โดยดูจากเนื้อไฟล์ ไม่เชื่อนามสกุล */
function storeFiles_(list) {
  if (!list) return [];
  if (!Array.isArray(list) || list.length > MAX_FILES) throw userError_('แนบไฟล์ได้ไม่เกิน ' + MAX_FILES + ' ไฟล์');
  const blobs = list.map((f) => {
    const data = String(f.data);
    if (data.length > MAX_FILE_BYTES * 4 / 3 + 4) throw userError_('ไฟล์แนบต้องไม่เกิน 5 MB ต่อไฟล์');
    const type = data.startsWith('JVBERi0') ? ['application/pdf', '.pdf'] : data.startsWith('/9j/') ? ['image/jpeg', '.jpg']
      : data.startsWith('iVBORw0KGgo') ? ['image/png', '.png'] : null;
    if (!type) throw userError_('แนบได้เฉพาะไฟล์ PDF, JPG หรือ PNG');
    const name = (text_(f.name, 'ชื่อไฟล์', 200).replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'ไฟล์แนบ') + type[1];
    return Utilities.newBlob(Utilities.base64Decode(data), type[0], name);
  });
  const id = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
  if (blobs.length && !id) throw userError_('ยังไม่ได้ตั้งค่าโฟลเดอร์ไฟล์แนบ ให้เจ้าของระบบรันฟังก์ชัน setup ก่อน');
  return blobs.map((b) => ({ name: b.getName(), file: DriveApp.getFolderById(id).createFile(b) }));
}

function files_(r) { return r.files ? JSON.parse(r.files) : []; }

function staffFile_(token, no, index) {
  requireStaff_(token);
  const f = files_(findRequest_(String(no)))[Number(index)];
  if (!f) throw userError_('ไม่พบไฟล์แนบ');
  const blob = DriveApp.getFileById(f.id).getBlob();
  return { name: f.name, type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}
