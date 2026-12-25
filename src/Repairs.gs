// บันทึกการซ่อมบำรุงประจำรถ ใช้ออกรายงาน บท.05

/** แท็บนี้เพิ่มทีหลัง ระบบที่ติดตั้งไว้ก่อนจึงอาจยังไม่มี จะสร้างให้เมื่อบันทึกครั้งแรก */
function repairRows_() { return book_().getSheetByName(SHEETS.repairs[0]) ? readRows_('repairs') : []; }

/** ข้อมูลหน้ารายงาน มีรถที่ปิดใช้งานด้วย เพราะประวัติซ่อมเดิมต้องยังพิมพ์ได้ */
function repairs_() {
  return {
    vehicles: readRows_('vehicles').filter((x) => x[0]).map((x) => ({ plate: x[0], type: x[1], model: x[2] })),
    rows: repairRows_().filter((x) => x[0]),
  };
}

function checkRepair_(input) {
  const amount = String(input.amount || '').replace(/,/g, '').trim();
  if (!/^(\d{1,9}(\.\d{1,2})?)?$/.test(amount)) throw userError_('จำนวนเงินต้องเป็นตัวเลข ทศนิยมไม่เกิน 2 ตำแหน่ง');
  const r = {
    plate: text_(input.plate, 'ทะเบียนรถ', 40, true),
    dateIn: date_(input.dateIn, 'วันที่เข้าซ่อม'),
    mileage: mileage_(input.mileage, 'เลขระยะทางเมื่อเข้าซ่อม'),
    item: text_(input.item, 'รายการซ่อม', 500, true),
    amount: amount && Number(amount).toFixed(2),
    place: text_(input.place, 'สถานที่ซ่อม', 200),
    dateChecked: input.dateChecked ? date_(input.dateChecked, 'วันตรวจรับ') : '',
    budget: text_(input.budget, 'ประเภทงบประมาณ', 100, true),
  };
  if (r.dateChecked && r.dateChecked < r.dateIn) throw userError_('วันตรวจรับต้องไม่ก่อนวันที่เข้าซ่อม');
  return [r.plate, r.dateIn, r.mileage, r.item, r.amount, r.place, r.dateChecked, r.budget];
}

/**
 * เพิ่ม แก้ หรือลบหนึ่งรายการ
 * seen คือแถวที่ผู้ใช้เห็นก่อนแก้ (null = เพิ่มใหม่) กันเขียนทับการแก้ไขของคนอื่น  input เป็น null คือลบ
 */
function staffSaveRepair_(token, seen, input) {
  const who = requireStaff_(token, true);
  const next = input ? checkRepair_(input) : null;
  if (!seen && !next) throw userError_('ข้อมูลไม่ถูกต้อง');
  withLock_(() => {
    addSheet_(book_(), 'repairs');
    const rows = readRows_('repairs');
    const at = seen ? rows.findIndex((x) => x[0] && x[0] === seen[0]) : -1;
    if (seen && (at < 0 || JSON.stringify(rows[at]) !== JSON.stringify(seen))) {
      throw userError_('รายการนี้ถูกแก้หรือลบระหว่างที่ท่านเปิดอยู่ กรุณาโหลดหน้าใหม่แล้วลองอีกครั้ง');
    }
    // เลือกได้เฉพาะรถในข้อมูลหลัก แต่รายการเดิมของรถที่ถูกลบแล้วยังแก้ช่องอื่นได้
    if (next && !(seen && seen[1] === next[0]) && !readRows_('vehicles').some((x) => x[0] === next[0])) throw userError_('ไม่พบรถทะเบียน ' + next[0]);
    const text = (row) => row.map((v) => v || '-').join(' | ');
    if (!seen) {
      appendRow_('repairs', [Utilities.getUuid()].concat(next));
      logHistory_('-', who, 'เพิ่มรายการซ่อม', text(next));
    } else if (next) {
      writeRow_(sheet_('repairs'), at + 2, [seen[0]].concat(next));
      logHistory_('-', who, 'แก้ไขรายการซ่อม', text(seen.slice(1)) + ' → ' + text(next));
    } else {
      sheet_('repairs').getRange(at + 2, 1, 1, SHEETS.repairs[1].length).clearContent();
      logHistory_('-', who, 'ลบรายการซ่อม', text(seen.slice(1)));
    }
  });
}

/** เมื่อแก้ทะเบียนรถในข้อมูลหลัก ประวัติซ่อมต้องตามไปด้วย ต้องเรียกภายใน withLock_ */
function renamePlates_(before, after) {
  if (before.length !== after.length) return;
  const plates = after.map((x) => x[0]);
  before.forEach((old, i) => {
    if (old[0] === plates[i] || plates.indexOf(old[0]) >= 0) return;
    repairRows_().forEach((row, n) => {
      if (row[0] && row[1] === old[0]) writeRow_(sheet_('repairs'), n + 2, [row[0], plates[i]].concat(row.slice(2)));
    });
  });
}
