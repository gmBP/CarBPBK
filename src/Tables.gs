// ข้อมูลหลักที่เจ้าหน้าที่แก้ผ่านหน้าเว็บ: รถ คนขับ ผู้อนุมัติ และเจ้าหน้าที่

const TABLES = ['vehicles', 'drivers', 'approvers', 'staff'];

function tables_() {
  return TABLES.reduce((o, key) => { o[key] = readRows_(key); return o; }, {});
}

/** รถที่ใช้งานอยู่ name คือข้อความที่บันทึกในคำขอ */
function fleet_() {
  return readRows_('vehicles').filter((x) => x[0] && x[4] !== INACTIVE)
    .map((x) => ({ name: (x[1] + ' ' + x[0]).trim(), plate: x[0], type: x[1], model: x[2], seats: x[3] }));
}

const inUse_ = (v) => (v === INACTIVE ? INACTIVE : ACTIVE);

function checkRow_(key, row) {
  if (key === 'vehicles') return [text_(row[0], 'ทะเบียนรถ', 40, true), oneOf_(row[1], VEHICLE_TYPES, 'ประเภทรถ'), text_(row[2], 'รุ่น', 60), text_(row[3], 'ที่นั่ง', 3), inUse_(row[4])];
  if (key === 'drivers') return [text_(row[0], 'ชื่อคนขับ', 100, true), inUse_(row[1])];
  if (key === 'approvers') {
    return [oneOf_(row[0], APPROVER_STEPS, 'ขั้น'), text_(row[1], 'ชื่อผู้อนุมัติ', 100, true), text_(row[2], 'ตำแหน่ง', 150, true), inUse_(row[3]), checkSignature_(row[4])];
  }
  return [checkEmail_(row[0]), text_(row[1], 'ชื่อ', 100), row[2] === VIEWER ? VIEWER : EDITOR];
}

/** บันทึกทั้งตาราง seen คือตารางที่ผู้ใช้เห็นก่อนแก้ กันเขียนทับการแก้ไขของคนอื่น */
function staffSaveTable_(token, key, seen, rows) {
  const who = requireStaff_(token, true);
  if (TABLES.indexOf(key) < 0 || !Array.isArray(rows) || rows.length > 200) throw userError_('ข้อมูลไม่ถูกต้อง');
  const clean = rows.map((row) => checkRow_(key, row));
  const id = (row) => (key === 'approvers' ? row[0] + '|' + row[1] : row[0]);
  const ids = clean.map(id);
  if (new Set(ids).size !== ids.length) throw userError_('มีรายการซ้ำกัน');
  if (key === 'staff' && !clean.some((x) => x[0] === who && x[2] === EDITOR)) throw userError_('ลบหรือลดสิทธิ์ของตัวเองไม่ได้ ให้เจ้าหน้าที่คนอื่นทำแทน');
  withLock_(() => {
    const before = readRows_(key);
    if (JSON.stringify(before) !== JSON.stringify(seen)) throw userError_('ข้อมูลนี้ถูกแก้ระหว่างที่ท่านเปิดอยู่ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
    const sheet = sheet_(key);
    clean.forEach((row, i) => writeRow_(sheet, i + 2, row));
    const extra = before.length - clean.length;
    if (extra > 0) sheet.getRange(clean.length + 2, 1, extra, SHEETS[key][1].length).clearContent();
    if (key === 'vehicles') renamePlates_(before, clean);
    // คนที่ถูกนำออก ถ้าเพิ่มกลับมาภายหลังต้องตั้งรหัสผ่านใหม่
    if (key === 'staff') before.map(id).filter((x) => ids.indexOf(x.toLowerCase()) < 0).forEach((x) => PropertiesService.getScriptProperties().deleteProperty('PASSWORD ' + x.toLowerCase()));
    // ไม่เก็บข้อความลายเซ็นลงประวัติ
    const show = (list) => list.map((x) => x.slice(0, 4).join(' ')).join(', ');
    logHistory_('-', who, 'แก้ไขชีต ' + SHEETS[key][0], (show(before) + ' → ' + show(clean)).slice(0, 5000));
  });
  return tables_();
}
