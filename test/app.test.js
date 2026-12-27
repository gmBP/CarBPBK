const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp, booking, Book } = require('./gas');

const ME = 'teacher@bp-school.ac.th';
const OWNER = 'owner@bp-school.ac.th';
const ASSIGNED = { opinion: 'ทั้งรับและส่ง', vehicle: 'รถตู้ กก 1', driver: 'คนขับ ก' };
const mine = (app) => app.run('getMyRequests', app.user());
function submitted(opts) {
  const app = createApp(opts);
  app.submit(booking());
  return app;
}

test('เลขที่เริ่ม 001 ใหม่วันที่ 1 ต.ค. ตามเวลาไทย', () => {
  const app = createApp({ now: '2026-09-30T16:59:59Z' });
  assert.equal(app.submit(booking()).no, 'บท.04/001/2569');
  app.now += 1000;
  assert.equal(app.submit(booking()).no, 'บท.04/001/2570');
});

test('เลขที่นับต่อจากเลขแบบเดิมที่ไม่มี บท.04', () => {
  const app = submitted();
  app.sheet('คำขอ').rows[1][0] = '007/2570';
  assert.equal(app.submit(booking()).no, 'บท.04/008/2570');
  assert.equal(app.submit(booking()).no, 'บท.04/009/2570');
});

test('รับเฉพาะอีเมลโรงเรียน', () => {
  const app = createApp();
  for (const email of ['a@gmail.com', 'a@bp-school.ac.th.evil.com', 'a@evil.com@bp-school.ac.th', 'x,b@bp-school.ac.th', '@bp-school.ac.th', '']) {
    assert.throws(() => app.run('userRequestCode', email), /อีเมลโรงเรียน/, email);
  }
  assert.equal(app.mail.length, 0);
});

test('ข้อมูลไม่ถูกต้องถูกปฏิเสธ', () => {
  const app = createApp();
  for (const bad of [{ endTime: '07:00' }, { startDate: '2026-12-23' }, { startDate: '2026-02-30' }, { destination: ' ' },
    { students: '-1' }, { vehicleType: 'เครื่องบิน' }, { policy: false }]) {
    assert.throws(() => app.submit(booking(bad)), /กรุณา|ต้อง/, JSON.stringify(bad));
  }
  assert.equal(app.mail.length, 0);
});

test('รายการของฉันมีเฉพาะอีเมลนั้น และไม่มีเบอร์โทร', () => {
  const app = submitted();
  app.submit(booking({ email: 'other@bp-school.ac.th', destination: 'ที่อื่น' }));
  const rows = mine(app);
  assert.deepEqual(rows.map((r) => r.no), ['บท.04/001/2570']);
  assert.equal('phone' in rows[0] || 'email' in rows[0], false);
});

test('ข้อความที่ขึ้นต้นด้วย = ไม่กลายเป็นสูตร และอ่านกลับได้เหมือนเดิม', () => {
  const app = createApp();
  app.submit(booking({ destination: '=IMPORTXML("x")' }));
  assert.equal(mine(app)[0].destination, '=IMPORTXML("x")');
});

test('ข้อความในอีเมล HTML ถูก escape', () => {
  const app = createApp();
  app.submit(booking({ destination: '<img src=x>' }));
  assert.doesNotMatch(app.mail[0].htmlBody, /<img/);
});

test('อีเมลส่งไม่ได้ คำขอยังถูกบันทึกและแจ้งผู้ใช้', () => {
  const app = createApp();
  app.mailDown = true;
  assert.equal(app.submit(booking()).mailed, false);
  assert.equal(mine(app).length, 1);
});

test('หัวคอลัมน์ถูกสลับ ระบบหยุดแทนที่จะเขียนผิดช่อง', () => {
  const app = submitted();
  app.sheet('คำขอ').rows[0].reverse();
  assert.throws(() => app.submit(booking()), /หัวคอลัมน์/);
});

test('ใช้ชีตที่โรงเรียนเตรียมไว้: เพิ่มแท็บโดยไม่แตะแท็บเดิมและไม่สร้างไฟล์ใหม่', () => {
  const existing = new Book();
  existing.insertSheet('ชีต1').rows.push(['ของเดิม']);
  const app = createApp({ existing });
  assert.equal(app.submit(booking()).no, 'บท.04/001/2570');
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
  assert.match(app.post(JSON.stringify({ action: 'submitRequest', args: [app.user()] })).error, /ระบบขัดข้อง/);
});

test('ส่งคำขอ: ได้เลขที่ และอีเมลเป็นการแจ้งเตือน ไม่มีลิงก์แก้ไข', () => {
  const app = createApp();
  const sent = app.submit(booking());
  assert.equal(sent.no, 'บท.04/001/2570');
  assert.equal(sent.mailed, true);
  assert.equal('docKey' in mine(app)[0], false, 'ยังเปิดเอกสารไม่ได้จนกว่าจะอนุมัติครบ');
  assert.deepEqual(app.mail.map((m) => m.to), [ME, OWNER]);
  assert.match(app.mail[0].body, /ติดต่อเจ้าหน้าที่/);
  assert.doesNotMatch(app.mail[0].body + app.mail[0].htmlBody, /edit=|href=/);
  assert.equal(app.submit(booking()).no, 'บท.04/002/2570');
});

test('คำสั่งเจ้าหน้าที่ใช้ไม่ได้ถ้าไม่มี token ปลอม หรือหมดอายุ', () => {
  const app = submitted();
  const token = app.signIn();
  const [email, exp, sig] = token.split('|');
  const bad = [undefined, '', 'x', `${email}|${exp}`, `${email}|${Number(exp) + 1}|${sig}`, `${ME}|${exp}|${sig}`];
  for (const t of bad) {
    assert.throws(() => app.run('staffLoad', t), { signIn: true }, String(t));
    assert.throws(() => app.run('staffSave', t, 'บท.04/001/2570', booking()), { signIn: true }, String(t));
    for (const a of ['staffBook', 'staffDelete', 'staffRestore']) assert.throws(() => app.run(a, t, 'บท.04/001/2570', ''), { signIn: true }, a);
  }
  assert.equal(app.run('staffLoad', token).requests.length, 1);
  app.now += 12 * 3600000;
  assert.throws(() => app.run('staffLoad', token), { signIn: true });
});

test('ลบชื่อออกจากชีตเจ้าหน้าที่ แล้วใช้ต่อไม่ได้ทันที', () => {
  const app = createApp();
  const token = app.signIn();
  app.sheet('เจ้าหน้าที่').rows[1] = ['new@bp-school.ac.th', '', ''];
  assert.throws(() => app.run('staffLoad', token), { signIn: true });
});

test('รหัสเจ้าหน้าที่: คนนอกรายชื่อถูกปฏิเสธและไม่ได้อีเมล', () => {
  const app = createApp();
  assert.throws(() => app.run('staffRequestCode', ME), /ไม่มีสิทธิ์เข้าส่วนเจ้าหน้าที่/);
  assert.equal(app.mail.length, 0);
  assert.match(app.run('staffRequestCode', OWNER), /^[0-9a-f-]{36}$/);
  assert.equal(app.mail.length, 1);
  assert.throws(() => app.run('staffRequestCode', OWNER), /รอ 1 นาที/);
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

const key = (c) => c.repeat(64);

test('รหัสเจ้าหน้าที่: ขอได้ 5 ครั้งต่อชั่วโมง', () => {
  const app = createApp();
  for (let i = 0; i < 5; i++) { app.run('staffRequestCode', OWNER); app.now += 61000; }
  assert.throws(() => app.run('staffRequestCode', OWNER), /ครบ 5 ครั้ง/);
  assert.equal(app.mail.length, 5);
  app.now += 3600000;
  app.run('staffRequestCode', OWNER);
});

test('รหัสเจ้าหน้าที่: ถูกลบออกจากรายชื่อหลังขอรหัส ตั้งรหัสผ่านไม่ได้', () => {
  const app = createApp();
  const ch = app.run('staffRequestCode', OWNER);
  app.sheet('เจ้าหน้าที่').rows[1] = ['new@bp-school.ac.th', '', ''];
  assert.throws(() => app.run('staffVerifyCode', ch, app.code(), key('a')), /ไม่มีสิทธิ์เข้าส่วนเจ้าหน้าที่/);
  assert.ok(!Object.keys(app.props).some((k) => k.startsWith('PASSWORD')));
});

test('รหัสผ่าน: ตั้งครั้งแรกด้วยรหัสทางอีเมล เข้าใช้ เปลี่ยน และเครื่องเดิมหลุด', () => {
  const app = createApp();
  assert.throws(() => app.run('staffSignIn', OWNER, key('a')), /ยังไม่ได้ตั้งรหัสผ่าน/);
  assert.throws(() => app.run('staffSignIn', ME, key('a')), /ไม่มีสิทธิ์เข้าส่วนเจ้าหน้าที่/);
  const first = app.run('staffVerifyCode', app.run('staffRequestCode', OWNER), app.code(), key('a'));
  assert.equal(first.passwordSaved, true);
  const { token } = app.run('staffSignIn', ' ' + OWNER.toUpperCase(), key('a'));
  assert.equal(app.run('staffLoad', token).password, 'own');
  assert.throws(() => app.run('staffChangePassword', token, key('b'), key('c')), /รหัสผ่านไม่ถูกต้อง/);
  assert.throws(() => app.run('staffChangePassword', token, key('a'), 'short'), /รหัสผ่านไม่ถูกต้อง/);
  const next = app.run('staffChangePassword', token, key('a'), key('c')).token;
  app.run('staffLoad', next);
  for (const old of [token, first.token]) assert.throws(() => app.run('staffLoad', old), (e) => e.signIn);
  assert.throws(() => app.run('staffSignIn', OWNER, key('a')), /รหัสผ่านไม่ถูกต้อง/);
  assert.ok(!JSON.stringify([app.props, app.books.book]).includes(key('c')), 'ไม่เก็บค่าที่ใช้เข้าระบบได้');
});

test('รหัสผ่าน: ผิด 5 ครั้งต้องรอ 15 นาที และรหัสทางอีเมลปลดล็อกได้', () => {
  const app = createApp();
  app.run('staffVerifyCode', app.run('staffRequestCode', OWNER), app.code(), key('a'));
  const fail = () => { for (let i = 0; i < 5; i++) assert.throws(() => app.run('staffSignIn', OWNER, key('b')), /รหัสผ่านไม่ถูกต้อง/); };
  fail();
  assert.throws(() => app.run('staffSignIn', OWNER, key('a')), /รอ 15 นาที/);
  app.now += 15 * 60000 + 1;
  app.run('staffSignIn', OWNER, key('a'));
  fail();
  app.run('staffVerifyCode', app.run('staffRequestCode', OWNER), app.code(), key('d'));
  app.run('staffSignIn', OWNER, key('d'));
});

test('รหัสผ่าน: จำเครื่อง 30 วัน ไม่จำ 12 ชั่วโมง', () => {
  const app = createApp();
  app.run('staffVerifyCode', app.run('staffRequestCode', OWNER), app.code(), key('a'));
  const short = app.run('staffSignIn', OWNER, key('a')).token;
  const long = app.run('staffSignIn', OWNER, key('a'), true).token;
  app.now += 13 * 3600000;
  assert.throws(() => app.run('staffLoad', short), (e) => e.signIn);
  app.run('staffLoad', long);
  assert.throws(() => app.run('staffLoad', long.replace(/\|\d+\|/, '|' + (app.now + 9e10) + '|')), (e) => e.signIn);
  app.now += 30 * 24 * 3600000;
  assert.throws(() => app.run('staffLoad', long), (e) => e.signIn);
});

test('รหัสผ่าน: ผู้ดูแลเท่านั้นที่ตั้งให้ผู้อื่น และคนที่ถูกนำออกต้องตั้งใหม่', () => {
  const app = createApp();
  const HELPER = 'helper@bp-school.ac.th';
  let token = app.signIn();
  const save = (rows) => app.run('staffSaveTable', token, 'staff', app.run('staffLoad', token).tables.staff, rows);
  const me = [OWNER, 'ผู้ดูแลระบบ', 'แก้ไข'];
  save([me, [HELPER, 'ผู้ช่วย', 'แก้ไข']]);
  assert.throws(() => app.run('staffSetPassword', token, ME, key('b')), /ไม่มีสิทธิ์/);
  assert.throws(() => app.run('staffSetPassword', token, OWNER, key('b')), /ของตัวเอง/);
  app.run('staffSetPassword', token, HELPER, key('b'));
  assert.deepEqual(app.run('staffLoad', token).passwords, [HELPER]);
  const helper = app.run('staffSignIn', HELPER, key('b')).token;
  assert.equal(app.run('staffLoad', helper).password, 'given');
  assert.equal(app.run('staffLoad', helper).passwords, null);
  assert.throws(() => app.run('staffSetPassword', helper, OWNER, key('c')), /เฉพาะผู้ดูแลระบบ/);
  const mine = app.run('staffChangePassword', helper, key('b'), key('c')).token;
  assert.equal(app.run('staffLoad', mine).password, 'own');
  app.run('staffSetPassword', token, HELPER, key('d'));
  assert.throws(() => app.run('staffLoad', mine), (e) => e.signIn, 'ผู้ดูแลตั้งใหม่แล้วเครื่องเดิมหลุด');
  save([me]);
  save([me, [HELPER, 'ผู้ช่วย', 'แก้ไข']]);
  assert.throws(() => app.run('staffSignIn', HELPER, key('d')), /ยังไม่ได้ตั้งรหัสผ่าน/);
});

test('เจ้าหน้าที่แก้ไข: บันทึก แจ้งผู้ขอ เก็บประวัติ และกันบันทึกทับกัน', () => {
  const app = submitted();
  const token = app.signIn();
  const r = app.run('staffLoad', token).requests[0];
  app.mail.length = 0;
  app.now += 60000;
  app.run('staffSave', token, r.no, { ...r, ...ASSIGNED, status: 'รอรองผู้อำนวยการ', endTime: '17:00' });
  assert.deepEqual(app.mail.map((m) => m.to), [ME]);
  assert.match(app.mail[0].subject, /รอรองผู้อำนวยการ/);
  assert.match(app.mail[0].body, /16:00 → 17:00/);
  assert.equal(app.sheet('ประวัติ').rows.at(-1)[2], OWNER);
  assert.equal(mine(app)[0].endTime, '17:00');
  assert.throws(() => app.run('staffSave', token, r.no, { ...r, status: 'ไม่อนุมัติ', staffNote: 'x' }), /ระหว่างที่ท่านเปิด/);
});

test('ไทม์ไลน์: บอกขั้นที่ผ่าน ขั้นที่รอ และวันที่ของแต่ละขั้น', () => {
  const app = submitted();
  let token = app.signIn();
  const show = () => mine(app)[0].steps.map((s) => s.state + ':' + s.text + (s.date && '@' + s.date.slice(5)));
  const set = (status) => {
    app.now += 86400000;
    token = app.signIn();
    app.save(token, 'บท.04/001/2570', { ...ASSIGNED, staffNote: 'เหตุผล', status });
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

const PDF = Buffer.from('%PDF-1.7 test').toString('base64');
const SIGN = 'data:image/png;base64,iVBORw0KGgoAAA==';
const link = (text, page) => { const m = text.match(new RegExp(page + '#no=([^&]+)&k=([\\w-]+)')); return [decodeURIComponent(m[1]), m[2]]; };
/** คำขอที่อนุมัติครบ */
function approved(app = submitted()) {
  app.now += 61000; // พ้นช่วงห้ามขอรหัสซ้ำ
  const token = app.signIn();
  app.save(token, 'บท.04/001/2570', { ...ASSIGNED, status: 'อนุมัติแล้ว รอเดินทาง' });
  const r = app.run('staffLoad', token).requests.find((x) => x.no === 'บท.04/001/2570');
  return { app, token, r };
}

test('โหลดไฟล์ .gs ลำดับไหนก็ทำงานได้', () => {
  assert.equal(createApp({ reverse: true }).submit(booking()).no, 'บท.04/001/2570');
});

test('ไฟล์แนบ: เก็บเฉพาะชนิดที่อนุญาต และเจ้าหน้าที่เท่านั้นที่เปิดได้', () => {
  const app = createApp();
  app.submit(booking({ files: [{ name: 'บันทึก.exe', data: PDF }] }));
  const token = app.signIn();
  assert.deepEqual(app.run('staffLoad', token).requests[0].files, ['บันทึก.pdf']);
  assert.deepEqual(app.run('staffFile', token, 'บท.04/001/2570', 0), { name: 'บันทึก.pdf', type: 'application/pdf', data: PDF });
  assert.throws(() => app.run('staffFile', 'x', 'บท.04/001/2570', 0), { signIn: true });
  assert.throws(() => app.run('staffFile', token, 'บท.04/001/2570', 1), /ไม่พบไฟล์/);
  assert.equal(JSON.stringify(mine(app)).includes('บันทึก'), false);
  for (const files of [[{ name: 'a.pdf', data: Buffer.from('<html>').toString('base64') }], Array(4).fill({ name: 'a', data: PDF }),
    [{ name: 'a', data: 'JVBERi0' + 'A'.repeat(7e6) }]]) {
    assert.throws(() => app.submit(booking({ files })), /แนบ/);
  }
});

test('ส่งคำขอได้ไม่เกิน 10 รายการต่อวัน และไฟล์ของคำขอที่ไม่สำเร็จถูกลบ', () => {
  const app = createApp();
  for (let i = 0; i < 10; i++) app.submit(booking());
  assert.throws(() => app.submit(booking({ files: [{ name: 'a', data: PDF }] })), /ครบ 10/);
  assert.deepEqual(app.files, {});
  assert.equal(app.submit(booking({ email: 'other@bp-school.ac.th' })).no, 'บท.04/011/2570');
});

test('ตารางรถสาธารณะมีแค่รถและเวลา', () => {
  const { app } = approved();
  app.submit(booking({ startDate: '2026-12-31', endDate: '2027-01-02' }));
  const dec = app.run('getBoard', '2026-12').bookings;
  assert.deepEqual(dec.map((r) => [r.vehicle, r.state]), [['รถตู้ กก 1', 'ok'], ['', 'wait']]);
  assert.deepEqual(Object.keys(dec[0]).sort(), ['endDate', 'endTime', 'startDate', 'startTime', 'state', 'vehicle', 'vehicleType']);
  assert.equal(app.run('getBoard', '2027-01').bookings.length, 1);
  assert.equal(app.run('getBoard', '2027-02').bookings.length, 0);
});

test('จัดรถ: ต้องมีความเห็น รถ และคนขับ และเตือนเมื่อซ้อนเวลา', () => {
  const app = submitted();
  app.submit(booking({ startTime: '15:00', endTime: '18:00' }));
  app.submit(booking({ startTime: '16:00', endTime: '18:00' }));
  const token = app.signIn();
  const go = { status: 'รอรองผู้อำนวยการ' };
  assert.throws(() => app.save(token, 'บท.04/001/2570', go), /ความเห็น/);
  assert.throws(() => app.save(token, 'บท.04/001/2570', { ...go, opinion: 'ทั้งรับและส่ง' }), /เลือกรถ/);
  assert.throws(() => app.save(token, 'บท.04/001/2570', { ...go, ...ASSIGNED, driver: '' }), /พนักงานขับรถ/);
  app.save(token, 'บท.04/001/2570', { ...go, ...ASSIGNED });
  assert.throws(() => app.save(token, 'บท.04/002/2570', { ...go, ...ASSIGNED, vehicle: 'รถอื่น' }), /ซ้อนเวลากับคำขอเลขที่ บท\.04\/001/);
  app.save(token, 'บท.04/002/2570', { ...go, ...ASSIGNED, allowOverlap: 'yes' });
  app.save(token, 'บท.04/002/2570', { status: 'รอผู้อำนวยการ' }); // ยืนยันแล้ว ขั้นต่อไปไม่ต้องยืนยันซ้ำ
  app.save(token, 'บท.04/003/2570', { ...go, opinion: 'รถโรงเรียนไม่ว่าง ให้ไปรถรับจ้างตามระเบียบ' });
  assert.throws(() => app.save(token, 'บท.04/003/2570', { status: 'ไม่อนุมัติ' }), /เหตุผล/);
});

test('เจ้าหน้าที่จองรถ: เลือกรถได้ บันทึกว่าใครจอง และยังต้องอนุมัติตามขั้น', () => {
  const app = createApp();
  const token = app.signIn();
  app.mail.length = 0;
  const input = booking({ vehicle: ASSIGNED.vehicle, driver: ASSIGNED.driver, status: 'อนุมัติแล้ว รอเดินทาง', no: 'บท.04/999/2570' });
  assert.deepEqual(app.run('staffBook', token, input), { no: 'บท.04/001/2570', mailed: true });
  assert.deepEqual(app.mail.map((m) => m.to), [ME, OWNER]);
  const r = app.run('staffLoad', token).requests[0];
  assert.equal(r.status, 'รอหัวหน้างานยานพาหนะ');
  assert.equal(r.vehicle, ASSIGNED.vehicle);
  assert.equal(r.bookedBy, OWNER);
  assert.equal(app.sheet('ประวัติ').rows.at(-1)[2], OWNER);
  assert.equal(mine(app)[0].no, 'บท.04/001/2570');
  assert.equal('bookedBy' in mine(app)[0], false);
  assert.throws(() => app.run('staffBook', token, input), /ซ้อนเวลากับคำขอเลขที่ บท\.04\/001/);
  assert.equal(app.run('staffBook', token, { ...input, allowOverlap: 'yes' }).no, 'บท.04/002/2570');
  assert.throws(() => app.run('staffBook', token, booking({ startDate: '2026-12-23' })), /ผ่านมาแล้ว/);
  assert.throws(() => app.run('staffBook', token, booking({ email: 'a@gmail.com' })), /อีเมลโรงเรียน/);
  app.save(token, 'บท.04/001/2570', { status: 'รอรองผู้อำนวยการ', opinion: 'ทั้งรับและส่ง' });
  app.submit(booking());
  assert.equal(app.run('staffLoad', token).requests[0].bookedBy, '');
});

test('ลบคำขอ: หายจากทุกหน้า เก็บประวัติ ไม่ใช้เลขที่ซ้ำ และกู้คืนได้', () => {
  const app = createApp();
  const { no } = app.submit(booking());
  const token = app.signIn();
  const { docKey } = app.run('staffLoad', token).requests[0];
  app.save(token, no, { ...ASSIGNED, status: 'รอรองผู้อำนวยการ' });
  const seen = app.run('staffLoad', token).requests[0];
  app.mail.length = 0;
  assert.throws(() => app.run('staffDelete', token, no, 'เก่า'), /ระหว่างที่ท่านเปิด/);
  assert.deepEqual(app.run('staffDelete', token, no, seen.updatedAt), { mailed: true, notified: true });
  assert.deepEqual(app.mail.map((m) => m.to), [ME]);
  const db = app.run('staffLoad', token);
  assert.equal(db.requests.length, 0);
  assert.deepEqual([db.deleted[0].no, db.deleted[0].deletedBy], [no, OWNER]);
  assert.equal(mine(app).length, 0);
  assert.equal(app.run('getBoard', '2026-12').bookings.length, 0);
  assert.throws(() => app.run('getDocument', no, docKey), /ลิงก์นี้ใช้ไม่ได้/);
  assert.throws(() => app.run('staffDelete', token, no, seen.updatedAt), /ไม่พบคำขอ/);
  assert.equal(app.sheet('คำขอ').rows.length, 2, 'แถวในชีตยังอยู่');

  const other = app.run('staffBook', token, booking({ vehicle: ASSIGNED.vehicle }));
  assert.equal(other.no, 'บท.04/002/2570');
  assert.throws(() => app.run('staffRestore', token, no), /เลขที่ บท\.04\/002/);
  app.run('staffDelete', token, other.no, app.run('staffLoad', token).requests[0].updatedAt);
  app.run('staffRestore', token, no);
  const back = mine(app)[0];
  assert.equal(back.status, 'รอรองผู้อำนวยการ');
  assert.equal(back.steps[1].state, 'done');
  assert.throws(() => app.run('staffRestore', token, no), /ไม่ได้/);
});

test('ลบคำขอไม่ได้ระหว่างรถกำลังเดินทาง', () => {
  const { app, token } = approved();
  app.save(token, 'บท.04/001/2570', { status: 'กำลังเดินทาง' });
  assert.throws(() => app.run('staffDelete', token, 'บท.04/001/2570', app.run('staffLoad', token).requests[0].updatedAt), /ปิดงานก่อน/);
});

test('เอกสาร บท.04: เปิดด้วยลิงก์ในอีเมลเท่านั้น และผู้ลงนามไม่เปลี่ยนตามผู้บริหารคนใหม่', () => {
  const app = createApp();
  app.submit(booking({ signature: SIGN }));
  const token = app.signIn();
  const people = (name) => [['หัวหน้างานยานพาหนะ', 'หัวหน้า', 'หัวหน้างาน', 'ใช้', ''], ['รองผู้อำนวยการ', 'รอง', 'รอง ผอ.', 'ใช้', ''], ...name];
  app.run('staffSaveTable', token, 'approvers', [], people([['ผู้อำนวยการ', 'ผอ.เก่า', 'ผู้อำนวยการโรงเรียน', 'ใช้', SIGN]]));
  approved(app);
  const [no, key] = link(app.mail.at(-1).body, 'doc.html');
  assert.throws(() => app.run('getDocument', no, 'x'), /ลิงก์นี้ใช้ไม่ได้/);
  assert.throws(() => app.run('getDocument', 'บท.04/002/2570', key), /ลิงก์นี้ใช้ไม่ได้/);
  const seen = app.run('staffLoad', token).tables.approvers;
  app.run('staffSaveTable', token, 'approvers', seen, people([['ผู้อำนวยการ', 'ผอ.เก่า', 'ผู้อำนวยการโรงเรียน', 'ปิด', SIGN], ['ผู้อำนวยการ', 'ผอ.ใหม่', 'ผู้อำนวยการโรงเรียน', 'ใช้', '']]));
  const doc = app.run('getDocument', no, key);
  assert.equal(doc.signature, SIGN);
  assert.equal(doc.approved, true);
  assert.deepEqual(doc.decisions.map((d) => [d.name, d.result, d.date]), [['หัวหน้า', 'yes', '2026-12-24'], ['รอง', 'yes', '2026-12-24'], ['ผอ.เก่า', 'yes', '2026-12-24']]);
  assert.equal(doc.decisions[2].signature, SIGN);
});

test('เอกสารของคำขอที่ไม่อนุมัติ แสดงขั้นที่ไม่อนุญาต', () => {
  const app = submitted();
  const token = app.signIn();
  app.save(token, 'บท.04/001/2570', { ...ASSIGNED, status: 'รอรองผู้อำนวยการ' });
  app.save(token, 'บท.04/001/2570', { status: 'ไม่อนุมัติ', staffNote: 'ติดกิจกรรม' });
  const r = app.run('staffLoad', token).requests[0];
  assert.deepEqual(app.run('getDocument', r.no, r.docKey).decisions.map((d) => d.result), ['yes', 'no', '']);
});

test('ผู้ขอต้องยืนยันอีเมลก่อน และ token ปลอม หมดอายุ หรือใช้ข้ามส่วนไม่ได้', () => {
  const app = submitted();
  const challenge = app.run('userRequestCode', ' Teacher@BP-school.ac.th');
  assert.equal(app.mail.at(-1).to, ME);
  const { email, token } = app.run('userVerifyCode', challenge, app.code());
  assert.equal(email, ME);
  assert.throws(() => app.run('userVerifyCode', challenge, app.code()), /รหัสไม่ถูกต้อง/, 'รหัสใช้ได้ครั้งเดียว');
  const staff = app.signIn();
  for (const bad of [undefined, '', ME, token + 'x', token.replace('teacher', 'other'), staff]) {
    assert.throws(() => app.run('getMyRequests', bad), { signIn: true }, String(bad));
    assert.throws(() => app.run('submitRequest', bad, booking()), { signIn: true }, String(bad));
    assert.throws(() => app.run('mailMyDocument', bad, 'บท.04/001/2570'), { signIn: true }, String(bad));
  }
  assert.throws(() => app.run('staffLoad', token), { signIn: true });
  // อีเมลที่หน้าเว็บส่งมาไม่มีผล
  app.run('submitRequest', token, booking({ email: 'other@bp-school.ac.th' }));
  assert.equal(app.run('getMyRequests', token).length, 2);
  app.now += 180 * 86400000;
  assert.throws(() => app.run('getMyRequests', token), { signIn: true });
});

test('รหัสผู้ขอใช้ตั้งรหัสผ่านเจ้าหน้าที่ไม่ได้ และการขอรหัสจำนวนมากไม่กระทบเจ้าหน้าที่', () => {
  const app = createApp();
  const challenge = app.run('userRequestCode', OWNER);
  assert.throws(() => app.run('staffVerifyCode', challenge, app.code(), key('a')), /รหัสไม่ถูกต้อง/);
  app.now += 61000;
  for (let i = 0; i < 59; i++) app.run('userRequestCode', 'user' + i + '@bp-school.ac.th');
  assert.throws(() => app.run('userRequestCode', ME), /จำนวนมาก/);
  assert.ok(app.signIn());
});

test('อนุมัติครบแล้ว ผู้ขอเปิดเอกสารได้จากทุกเครื่องที่ยืนยันอีเมล', () => {
  const { app } = approved();
  const [r] = mine(app);
  assert.equal(app.run('getDocument', r.no, r.docKey).no, r.no);
  assert.equal(app.run('getMyRequests', app.user('other@bp-school.ac.th')).length, 0);
});

test('ขอเอกสารซ้ำ: ส่งเข้าอีเมลของคำขอเท่านั้น', () => {
  const app = submitted();
  assert.throws(() => app.run('mailMyDocument', app.user(), 'บท.04/001/2570'), /อนุมัติครบ/);
  approved(app);
  app.mail.length = 0;
  assert.throws(() => app.run('mailMyDocument', app.user('other@bp-school.ac.th'), 'บท.04/001/2570'), /อนุมัติครบ/);
  assert.equal(app.run('mailMyDocument', app.user(), 'บท.04/001/2570'), undefined);
  assert.deepEqual(app.mail.map((m) => m.to), [ME]);
  assert.throws(() => app.run('mailMyDocument', app.user(), 'บท.04/001/2570'), /10 นาที/);
});

test('คนขับ: รับงาน เริ่ม ปิดงาน ตามลำดับ และแจ้งผู้ขอทุกขั้น', () => {
  const { app, r } = approved();
  const report = (stage, input) => app.run('reportJob', r.no, r.jobKey, stage, input);
  app.mail.length = 0;
  assert.throws(() => app.run('reportJob', r.no, r.docKey, 'accept'), /ลิงก์นี้ใช้ไม่ได้/);
  assert.throws(() => report('start', { mileage: '100' }), /สถานะงานเปลี่ยน/);
  assert.equal(report('accept').stage, 'start');
  assert.throws(() => report('start', { mileage: '' }), /เลขไมล์/);
  assert.equal(report('start', { mileage: '1,000' }).stage, 'finish');
  assert.throws(() => report('finish', { mileage: '999' }), /ไม่น้อยกว่า/);
  assert.equal(report('finish', { mileage: '1050', note: 'เติมน้ำมัน' }).stage, 'done');
  assert.deepEqual(app.mail.map((m) => m.to), [ME, ME, ME, OWNER]);
  assert.match(app.mail[3].body, /50 กม/);
  assert.equal(mine(app)[0].status, 'เสร็จสิ้น');
  assert.equal(app.sheet('ประวัติ').rows.at(-1)[2], 'คนขับ: คนขับ ก');
});

test('เปลี่ยนคนขับแล้ว QR ใบเดิมใช้ไม่ได้', () => {
  const { app, token, r } = approved();
  app.save(token, r.no, { driver: 'คนขับ ข' });
  assert.throws(() => app.run('getJob', r.no, r.jobKey), /ลิงก์นี้ใช้ไม่ได้/);
});

test('สิทธิ์ดูอย่างเดียว: ดูได้ แต่แก้ไม่ได้ และไม่ได้ลิงก์คนขับ', () => {
  const { app, token } = approved();
  const seen = app.run('staffLoad', token).tables.staff;
  app.run('staffSaveTable', token, 'staff', seen, [...seen, ['Boss@bp-school.ac.th', 'ผู้บริหาร', 'ดูอย่างเดียว']]);
  const boss = app.signIn('boss@bp-school.ac.th');
  const db = app.run('staffLoad', boss);
  assert.equal(db.canEdit, false);
  assert.equal(db.tables, null);
  assert.equal(db.requests[0].jobKey, '');
  assert.throws(() => app.save(boss, 'บท.04/001/2570', { staffNote: 'x' }), /ดูได้อย่างเดียว/);
  assert.equal(db.canBook, false);
  for (const a of ['staffBook', 'staffDelete', 'staffRestore']) assert.throws(() => app.run(a, boss, 'บท.04/001/2570', ''), /ดูได้อย่างเดียว/, a);
  assert.throws(() => app.run('staffSaveTable', boss, 'staff', [], []), /ดูได้อย่างเดียว/);
  app.mail.length = 0;
  app.submit(booking());
  assert.equal(app.mail[1].to, OWNER);
});

test('แก้ข้อมูลหลัก: ลบแถวได้ กันซ้ำ กันทับ และลดสิทธิ์ตัวเองไม่ได้', () => {
  const app = createApp();
  const token = app.signIn();
  const save = (key, seen, rows) => app.run('staffSaveTable', token, key, seen, rows)[key];
  const two = save('vehicles', [], [['กก 1', 'รถตู้', 'Commuter', '14', 'ใช้'], ['กก 2', 'รถตู้', '', '', 'ปิด']]);
  const fleet = [{ name: 'รถตู้ กก 1', plate: 'กก 1', type: 'รถตู้', model: 'Commuter', seats: '14' }];
  assert.deepEqual(app.run('staffLoad', token).fleet, fleet);
  assert.deepEqual(app.run('getBoard', '2026-12').fleet, fleet);
  assert.throws(() => save('vehicles', [], []), /ถูกแก้ระหว่าง/);
  assert.throws(() => save('vehicles', two, [two[0], two[0]]), /ซ้ำ/);
  assert.deepEqual(save('vehicles', two, [two[1]]), [two[1]]);
  assert.throws(() => save('staff', app.run('staffLoad', token).tables.staff, [[OWNER, '', 'ดูอย่างเดียว']]), /ตัวเอง/);
  assert.throws(() => save('requests', [], []), /ไม่ถูกต้อง/);
});

const REPAIR = { plate: 'กก 1', dateIn: '2026-12-01', mileage: '45,200', item: 'เปลี่ยนน้ำมันเครื่อง', amount: '1,250.5', place: 'ศูนย์บริการ', dateChecked: '2026-12-02', budget: 'เงินอุดหนุน' };
function withVehicle() {
  const app = createApp();
  const token = app.signIn();
  app.run('staffSaveTable', token, 'vehicles', [], [['กก 1', 'รถตู้', 'Commuter', '12', 'ใช้']]);
  return { app, token, repairs: () => app.run('staffLoad', token).repairs };
}

test('ซ่อมบำรุง: เพิ่ม แก้ ลบ และเก็บประวัติ แม้ระบบเดิมยังไม่มีแท็บ', () => {
  const { app, token, repairs } = withVehicle();
  delete app.books.book.sheets['ซ่อมบำรุง'];
  assert.deepEqual(repairs(), { vehicles: [{ plate: 'กก 1', type: 'รถตู้', model: 'Commuter' }], rows: [] });
  app.run('staffSaveRepair', token, null, REPAIR);
  app.run('staffSaveRepair', token, null, { ...REPAIR, item: 'เปลี่ยนยาง', amount: '', mileage: '', dateChecked: '' });
  const [first, second] = repairs().rows;
  assert.deepEqual(first.slice(1), ['กก 1', '2026-12-01', '45200', 'เปลี่ยนน้ำมันเครื่อง', '1250.50', 'ศูนย์บริการ', '2026-12-02', 'เงินอุดหนุน']);
  app.run('staffSaveRepair', token, second, { ...REPAIR, item: 'เปลี่ยนยาง 4 เส้น' });
  assert.throws(() => app.run('staffSaveRepair', token, second, REPAIR), /ถูกแก้หรือลบ/);
  app.run('staffSaveRepair', token, first, null);
  assert.throws(() => app.run('staffSaveRepair', token, first, null), /ถูกแก้หรือลบ/);
  assert.deepEqual(repairs().rows.map((x) => x[4]), ['เปลี่ยนยาง 4 เส้น']);
  assert.deepEqual(app.sheet('ประวัติ').rows.map((x) => x[3]).filter((x) => /ซ่อม/.test(x)), ['เพิ่มรายการซ่อม', 'เพิ่มรายการซ่อม', 'แก้ไขรายการซ่อม', 'ลบรายการซ่อม']);
});

test('ซ่อมบำรุง: ปฏิเสธข้อมูลผิด และผู้ที่ไม่มีสิทธิ์แก้', () => {
  const { app, token, repairs } = withVehicle();
  for (const bad of [{ plate: 'ขข 2' }, { dateIn: '' }, { dateIn: '2026-02-30' }, { dateChecked: '2026-11-30' }, { item: ' ' }, { budget: '' }, { amount: '-5' }, { amount: '1.234' }, { mileage: 'abc' }]) {
    assert.throws(() => app.run('staffSaveRepair', token, null, { ...REPAIR, ...bad }), undefined, JSON.stringify(bad));
  }
  assert.throws(() => app.run('staffSaveRepair', token, null, null), /ไม่ถูกต้อง/);
  assert.throws(() => app.run('staffSaveRepair', 'x', null, REPAIR), /เข้าส่วนเจ้าหน้าที่/);
  app.run('staffSaveTable', token, 'staff', app.run('staffLoad', token).tables.staff, [[OWNER, 'ผู้ดูแลระบบ', 'แก้ไข'], ['boss@bp-school.ac.th', 'ผู้บริหาร', 'ดูอย่างเดียว']]);
  const viewer = app.signIn('boss@bp-school.ac.th');
  assert.throws(() => app.run('staffSaveRepair', viewer, null, REPAIR), /ดูได้อย่างเดียว/);
  assert.equal(app.run('staffLoad', viewer).repairs.vehicles.length, 1);
  assert.equal(repairs().rows.length, 0);
});

test('ซ่อมบำรุง: แก้ทะเบียนรถแล้วประวัติตามไปด้วย ลบรถแล้วประวัติยังอยู่และแก้ได้', () => {
  const { app, token, repairs } = withVehicle();
  app.run('staffSaveRepair', token, null, REPAIR);
  const save = (rows) => app.run('staffSaveTable', token, 'vehicles', app.run('staffLoad', token).tables.vehicles, rows);
  save([['กก 111', 'รถตู้', 'Commuter', '12', 'ปิด']]);
  assert.equal(repairs().rows[0][1], 'กก 111');
  assert.equal(repairs().vehicles[0].plate, 'กก 111');
  save([]);
  app.run('staffSaveRepair', token, repairs().rows[0], { ...REPAIR, plate: 'กก 111', amount: '99' });
  assert.equal(repairs().rows[0][5], '99.00');
});
