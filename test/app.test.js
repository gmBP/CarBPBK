const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp, booking, Book } = require('./gas');

const ME = 'teacher@bp-school.ac.th';
const OWNER = 'owner@bp-school.ac.th';
const mine = (app) => app.run('getMyRequests', ME);
function submitted(opts) {
  const app = createApp(opts);
  app.run('submitRequest', booking());
  app.requesterToken = app.token(app.mail[0]);
  return app;
}

test('หน้าเว็บเรียกได้เฉพาะฟังก์ชันที่ตั้งใจเปิด', () => {
  assert.deepEqual(createApp().publicFunctions().sort(), ['cancelFromLink', 'doGet', 'getMyRequests', 'openEditLink',
    'saveFromLink', 'sendEditLink', 'setup', 'staffLoad', 'staffSave', 'submitRequest']);
});

test('setup เรียกจากหน้าเว็บสาธารณะไม่ได้', () => {
  assert.throws(() => createApp().run('setup'), /เจ้าของระบบ/);
});

test('ส่งคำขอ: ได้เลขที่ อีเมลถึงผู้ขอพร้อมลิงก์ และเจ้าหน้าที่ไม่ได้ลิงก์', () => {
  const app = createApp();
  assert.deepEqual(app.run('submitRequest', booking({ email: 'Teacher@BP-school.ac.th ' })), { no: '001/2570', mailed: true });
  assert.equal(app.mail[0].to, ME);
  assert.match(app.mail[0].body, /\?edit=/);
  assert.equal(app.mail[1].to, OWNER);
  assert.doesNotMatch(app.mail[1].body + app.mail[1].htmlBody, /\?edit=/);
  assert.equal(app.run('submitRequest', booking()).no, '002/2570');
});

test('เลขที่เริ่ม 001 ใหม่วันที่ 1 ต.ค. ตามเวลาไทย', () => {
  const app = createApp({ now: '2026-09-30T16:59:59Z' });
  assert.equal(app.run('submitRequest', booking()).no, '001/2569');
  app.now += 1000;
  assert.equal(app.run('submitRequest', booking()).no, '001/2570');
});

test('รับเฉพาะอีเมลโรงเรียน', () => {
  const app = createApp();
  for (const email of ['a@gmail.com', 'a@bp-school.ac.th.evil.com', 'a@evil.com@bp-school.ac.th', 'x,b@bp-school.ac.th', '@bp-school.ac.th', '']) {
    assert.throws(() => app.run('submitRequest', booking({ email })), /อีเมลโรงเรียน/, email);
    assert.throws(() => app.run('getMyRequests', email), /อีเมลโรงเรียน/, email);
  }
});

test('ข้อมูลไม่ถูกต้องถูกปฏิเสธ', () => {
  const app = createApp();
  for (const bad of [{ endTime: '07:00' }, { startDate: '2026-12-23' }, { startDate: '2026-02-30' }, { destination: ' ' },
    { students: '-1' }, { vehicleType: 'เครื่องบิน' }, { policy: false }]) {
    assert.throws(() => app.run('submitRequest', booking(bad)), /กรุณา|ต้อง/, JSON.stringify(bad));
  }
  assert.equal(app.mail.length, 0);
});

test('รายการของฉันมีเฉพาะอีเมลนั้น และไม่มีเบอร์โทรหรือรหัสลิงก์', () => {
  const app = submitted();
  app.run('submitRequest', booking({ email: 'other@bp-school.ac.th', destination: 'ที่อื่น' }));
  const rows = mine(app);
  assert.deepEqual(rows.map((r) => r.no), ['001/2570']);
  assert.equal('phone' in rows[0] || 'email' in rows[0], false);
  assert.equal(JSON.stringify(rows).includes(app.requesterToken), false);
});

test('ข้อความที่ขึ้นต้นด้วย = ไม่กลายเป็นสูตร และอ่านกลับได้เหมือนเดิม', () => {
  const app = createApp();
  app.run('submitRequest', booking({ destination: '=IMPORTXML("x")' }));
  assert.equal(mine(app)[0].destination, '=IMPORTXML("x")');
});

test('ข้อความในอีเมล HTML ถูก escape', () => {
  const app = createApp();
  app.run('submitRequest', booking({ destination: '<img src=x>' }));
  assert.doesNotMatch(app.mail[0].htmlBody, /<img/);
});

test('ขอลิงก์: ส่งไปที่อีเมลในคำขอเท่านั้น และกันกดซ้ำ', () => {
  const app = submitted();
  assert.throws(() => app.run('sendEditLink', '001/2570', 'other@bp-school.ac.th'), /ไม่พบ/);
  app.mail.length = 0;
  assert.equal(app.run('sendEditLink', '001/2570', ME), null);
  assert.deepEqual(app.mail.map((m) => m.to), [ME]);
  assert.throws(() => app.run('sendEditLink', '001/2570', ME), /เพิ่งส่ง/);
  app.now += 301000;
  app.run('sendEditLink', '001/2570', ME);
  assert.equal(app.mail.length, 2);
});

test('ลิงก์แก้ไข: บันทึก แจ้งเจ้าหน้าที่ และเปลี่ยนอีเมล/สถานะผ่านลิงก์ไม่ได้', () => {
  const app = submitted();
  const { request } = app.run('openEditLink', app.requesterToken);
  app.mail.length = 0;
  app.now += 60000;
  app.run('saveFromLink', app.requesterToken, { ...request, destination: 'สนามกีฬา', email: 'x@bp-school.ac.th', status: 'อนุมัติแล้ว รอเดินทาง' });
  const after = app.run('openEditLink', app.requesterToken).request;
  assert.equal(after.destination, 'สนามกีฬา');
  assert.equal(after.email, ME);
  assert.equal(after.status, 'รอหัวหน้างานยานพาหนะ');
  assert.deepEqual(app.mail.map((m) => m.to), [ME, OWNER]);
  assert.match(app.sheet('ประวัติ').rows.at(-1)[4], /ศูนย์ประชุม → สนามกีฬา/);
  assert.throws(() => app.run('saveFromLink', app.requesterToken, { ...request, destination: 'ทับ' }), /ระหว่างที่ท่านเปิด/);
});

test('ลิงก์ปลอม ลิงก์ของคำขออื่น และลิงก์หมดอายุใช้ไม่ได้', () => {
  const app = submitted();
  app.run('submitRequest', booking());
  const [, exp, sig] = app.requesterToken.split('.');
  for (const t of ['', 'x', `002-2570.${exp}.${sig}`, `001-2570.${Number(exp) + 1}.${sig}`, `001-2570.${exp}.${sig}x`, `001-2570.${exp}`]) {
    assert.throws(() => app.run('openEditLink', t), /ใช้ไม่ได้/, t);
    assert.throws(() => app.run('cancelFromLink', t), /ใช้ไม่ได้/, t);
  }
  app.now += 7 * 86400000;
  assert.throws(() => app.run('openEditLink', app.requesterToken), /หมดอายุ/);
});

test('ยกเลิกผ่านลิงก์ได้ครั้งเดียว การเปิดหน้าลิงก์อย่างเดียวไม่เปลี่ยนข้อมูล', () => {
  const app = submitted();
  app.page({ edit: app.requesterToken });
  assert.equal(mine(app)[0].status, 'รอหัวหน้างานยานพาหนะ');
  app.run('cancelFromLink', app.requesterToken);
  assert.equal(mine(app)[0].status, 'ยกเลิก');
  assert.equal(mine(app)[0].linkable, false);
  assert.throws(() => app.run('cancelFromLink', app.requesterToken), /ยกเลิกไม่ได้แล้ว/);
});

test('เฉพาะอีเมลในชีตเจ้าหน้าที่เท่านั้นที่ใช้ส่วนเจ้าหน้าที่ได้', () => {
  const app = submitted();
  for (const v of ['', ME]) {
    app.visitor = v;
    assert.throws(() => app.run('staffLoad'), /เจ้าหน้าที่เท่านั้น/);
    assert.throws(() => app.run('staffSave', '001/2570', {}), /เจ้าหน้าที่เท่านั้น/);
    assert.match(app.page({ page: 'staff' }), /"allowed":false/);
  }
});

test('เจ้าหน้าที่แก้ไขและเปลี่ยนสถานะ แล้วผู้ขอแก้ข้อมูลไม่ได้แต่ยังยกเลิกได้', () => {
  const app = submitted();
  app.visitor = OWNER;
  const r = app.run('staffLoad').requests[0];
  app.mail.length = 0;
  app.now += 60000;
  app.run('staffSave', r.no, { ...r, status: 'รอรองผู้อำนวยการ', vehicle: 'รถตู้ กก 1', driver: 'คนขับ', endTime: '17:00' });
  assert.deepEqual(app.mail.map((m) => m.to), [ME]);
  assert.match(app.mail[0].subject, /รอรองผู้อำนวยการ/);
  assert.equal(app.sheet('ประวัติ').rows.at(-1)[2], OWNER);
  assert.throws(() => app.run('staffSave', r.no, { ...r, status: 'ไม่อนุมัติ' }), /ระหว่างที่ท่านเปิด/);
  app.visitor = '';
  const opened = app.run('openEditLink', app.requesterToken);
  assert.deepEqual(opened.can, { edit: false, cancel: true });
  assert.throws(() => app.run('saveFromLink', app.requesterToken, opened.request), /แก้ไขไม่ได้แล้ว/);
});

test('เจ้าหน้าที่เปลี่ยนอีเมลผู้ขอ ลิงก์เดิมใช้ไม่ได้ทันที', () => {
  const app = submitted();
  app.visitor = OWNER;
  const r = app.run('staffLoad').requests[0];
  app.run('staffSave', r.no, { ...r, email: 'correct@bp-school.ac.th' });
  assert.throws(() => app.run('openEditLink', app.requesterToken), /ใช้ไม่ได้/);
  assert.equal(app.run('openEditLink', app.token(app.mail.at(-1))).request.no, r.no);
});

test('อีเมลส่งไม่ได้ คำขอยังถูกบันทึกและแจ้งผู้ใช้', () => {
  const app = createApp();
  app.mailDown = true;
  assert.deepEqual(app.run('submitRequest', booking()), { no: '001/2570', mailed: false });
  assert.equal(mine(app).length, 1);
});

test('หัวคอลัมน์ถูกสลับ ระบบหยุดแทนที่จะเขียนผิดช่อง', () => {
  const app = submitted();
  app.sheet('คำขอ').rows[0].reverse();
  assert.throws(() => app.run('submitRequest', booking()), /หัวคอลัมน์/);
});

test('ใช้ชีตที่โรงเรียนเตรียมไว้: เพิ่มแท็บโดยไม่แตะแท็บเดิมและไม่สร้างไฟล์ใหม่', () => {
  const existing = new Book();
  existing.insertSheet('ชีต1').rows.push(['ของเดิม']);
  const app = createApp({ existing });
  assert.equal(app.run('submitRequest', booking()).no, '001/2570');
  assert.deepEqual(existing.getSheetByName('ชีต1').rows, [['ของเดิม']]);
  assert.equal(existing.getSheetByName('คำขอ').rows.length, 2);
  assert.equal(app.books.book, undefined);
});
