const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp, booking, Book } = require('./gas');

const ME = 'teacher@bp-school.ac.th';
const OWNER = 'owner@bp-school.ac.th';
const mine = (app) => app.run('getMyRequests', ME);
function submitted(opts) {
  const app = createApp(opts);
  app.run('submitRequest', booking());
  return app;
}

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

test('รายการของฉันมีเฉพาะอีเมลนั้น และไม่มีเบอร์โทร', () => {
  const app = submitted();
  app.run('submitRequest', booking({ email: 'other@bp-school.ac.th', destination: 'ที่อื่น' }));
  const rows = mine(app);
  assert.deepEqual(rows.map((r) => r.no), ['001/2570']);
  assert.equal('phone' in rows[0] || 'email' in rows[0], false);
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

test('คำสั่งที่เรียกจากอินเทอร์เน็ตได้มีเท่าที่กำหนด', () => {
  const app = createApp();
  for (const a of ['setup', 'saveRequest_', 'constructor', 'toString', '__proto__', 'staffSave_', undefined]) {
    assert.throws(() => app.run(a), /ไม่รู้จักคำสั่ง/, String(a));
  }
});

test('ข้อมูลเสียหรือข้อผิดพลาดภายในไม่เปิดเผยรายละเอียด', () => {
  const app = createApp();
  assert.match(app.post('not json').error, /ระบบขัดข้อง/);
  assert.match(app.post('{"action":"submitRequest"}').error, /ระบบขัดข้อง/);
});

test('ส่งคำขอ: ได้เลขที่ และอีเมลเป็นการแจ้งเตือน ไม่มีลิงก์แก้ไข', () => {
  const app = createApp();
  assert.deepEqual(app.run('submitRequest', booking({ email: 'Teacher@BP-school.ac.th ' })), { no: '001/2570', mailed: true });
  assert.deepEqual(app.mail.map((m) => m.to), [ME, OWNER]);
  assert.match(app.mail[0].body, /ติดต่อเจ้าหน้าที่/);
  assert.doesNotMatch(app.mail[0].body + app.mail[0].htmlBody, /edit=|href=/);
  assert.equal(app.run('submitRequest', booking()).no, '002/2570');
});

test('คำสั่งเจ้าหน้าที่ใช้ไม่ได้ถ้าไม่มี token ปลอม หรือหมดอายุ', () => {
  const app = submitted();
  const token = app.signIn();
  const [email, exp, sig] = token.split('|');
  const bad = [undefined, '', 'x', `${email}|${exp}`, `${email}|${Number(exp) + 1}|${sig}`, `${ME}|${exp}|${sig}`];
  for (const t of bad) {
    assert.throws(() => app.run('staffLoad', t), { signIn: true }, String(t));
    assert.throws(() => app.run('staffSave', t, '001/2570', booking()), { signIn: true }, String(t));
  }
  assert.equal(app.run('staffLoad', token).requests.length, 1);
  app.now += 12 * 3600000;
  assert.throws(() => app.run('staffLoad', token), { signIn: true });
});

test('ลบชื่อออกจากชีตเจ้าหน้าที่ แล้วใช้ต่อไม่ได้ทันที', () => {
  const app = createApp();
  const token = app.signIn();
  app.sheet('เจ้าหน้าที่').rows[1] = ['new@bp-school.ac.th', ''];
  assert.throws(() => app.run('staffLoad', token), { signIn: true });
});

test('รหัสเจ้าหน้าที่: คนนอกรายชื่อไม่ได้อีเมล และคำตอบเหมือนกัน', () => {
  const app = createApp();
  assert.match(app.run('staffRequestCode', ME), /^[0-9a-f-]{36}$/);
  assert.equal(app.mail.length, 0);
  assert.match(app.run('staffRequestCode', OWNER), /^[0-9a-f-]{36}$/);
  assert.equal(app.mail.length, 1);
  app.run('staffRequestCode', OWNER);
  assert.equal(app.mail.length, 1, 'ขอซ้ำภายใน 1 นาทีไม่ส่งอีเมลเพิ่ม');
});

test('รหัสเจ้าหน้าที่: ใช้ได้ครั้งเดียว ลองผิดได้ 5 ครั้ง และหมดอายุ', () => {
  const app = createApp();
  let ch = app.run('staffRequestCode', OWNER);
  const code = app.code();
  const wrong = code === '00000000' ? '1' : '00000000';
  app.run('staffVerifyCode', ch, code);
  assert.throws(() => app.run('staffVerifyCode', ch, code), /รหัสไม่ถูกต้อง/);
  app.now += 61000;
  ch = app.run('staffRequestCode', OWNER);
  for (let i = 0; i < 5; i++) assert.throws(() => app.run('staffVerifyCode', ch, wrong), /รหัสไม่ถูกต้อง/);
  assert.throws(() => app.run('staffVerifyCode', ch, app.code()), /รหัสไม่ถูกต้อง/);
  app.now += 61000;
  ch = app.run('staffRequestCode', OWNER);
  app.now += 601000;
  assert.throws(() => app.run('staffVerifyCode', ch, app.code()), /รหัสไม่ถูกต้อง/);
});

test('เจ้าหน้าที่แก้ไข: บันทึก แจ้งผู้ขอ เก็บประวัติ และกันบันทึกทับกัน', () => {
  const app = submitted();
  const token = app.signIn();
  const r = app.run('staffLoad', token).requests[0];
  app.mail.length = 0;
  app.now += 60000;
  app.run('staffSave', token, r.no, { ...r, status: 'รอรองผู้อำนวยการ', vehicle: 'รถตู้ กก 1', endTime: '17:00' });
  assert.deepEqual(app.mail.map((m) => m.to), [ME]);
  assert.match(app.mail[0].subject, /รอรองผู้อำนวยการ/);
  assert.match(app.mail[0].body, /16:00 → 17:00/);
  assert.equal(app.sheet('ประวัติ').rows.at(-1)[2], OWNER);
  assert.equal(mine(app)[0].endTime, '17:00');
  assert.throws(() => app.run('staffSave', token, r.no, { ...r, status: 'ไม่อนุมัติ' }), /ระหว่างที่ท่านเปิด/);
});

test('ไทม์ไลน์: บอกขั้นที่ผ่าน ขั้นที่รอ และวันที่ของแต่ละขั้น', () => {
  const app = submitted();
  let token = app.signIn();
  const show = () => mine(app)[0].steps.map((s) => s.state + ':' + s.text + (s.date && '@' + s.date.slice(5)));
  const set = (status) => {
    app.now += 86400000;
    token = app.signIn();
    app.run('staffSave', token, '001/2570', { ...app.run('staffLoad', token).requests[0], status });
  };
  const day = (n) => new Date(app.now + 7 * 3600000 - n * 86400000).toISOString().slice(5, 10);

  assert.deepEqual(show(), ['done:ส่งแล้ว@' + day(0), 'now:กำลังรอ', 'todo:ยังไม่ถึง', 'todo:ยังไม่ถึง', 'todo:ยังไม่ถึง', 'todo:ยังไม่ถึง']);
  set('รอรองผู้อำนวยการ');
  assert.deepEqual(show().slice(0, 3), ['done:ส่งแล้ว@' + day(1), 'done:ผ่านแล้ว@' + day(0), 'now:กำลังรอ']);
  set('ไม่อนุมัติ');
  assert.deepEqual(show().slice(1), ['done:ผ่านแล้ว@' + day(1), 'stop:ไม่อนุมัติ@' + day(0), 'todo:-', 'todo:-', 'todo:-']);
  set('รอหัวหน้างานยานพาหนะ');
  assert.deepEqual(show().slice(1, 3), ['now:กำลังรอ', 'todo:ยังไม่ถึง']);
  set('อนุมัติแล้ว รอเดินทาง');
  assert.deepEqual(show().slice(1), ['done:ผ่านแล้ว@' + day(0), 'done:ผ่านแล้ว@' + day(0), 'done:อนุมัติแล้ว@' + day(0), 'now:รอเดินทาง', 'todo:ยังไม่ถึง']);
  set('กำลังเดินทาง');
  assert.equal(show()[4], 'now:กำลังเดินทาง');
  set('ยกเลิก');
  assert.equal(show()[4], 'stop:ยกเลิก@' + day(0));
  set('เสร็จสิ้น');
  assert.deepEqual(show().slice(3), ['done:อนุมัติแล้ว@' + day(3), 'done:เดินทางแล้ว@' + day(0), 'done:เสร็จสิ้น@' + day(0)]);
});
