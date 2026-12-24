const KEY = 'carbooking-staff';
let db, current, challenge;
// เก็บใน sessionStorage: ปิดแท็บแล้วต้องขอรหัสใหม่
let session = JSON.parse(sessionStorage.getItem(KEY)); // { token, email }

function setSession(s) {
  session = s;
  if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY);
}

function signedOut() {
  setSession(null);
  db = current = undefined;
  $('#list').innerHTML = '';
  $('#who').textContent = '';
  $('#queue').hidden = $('#detail').hidden = $('#verify').hidden = $('#signout').hidden = true;
  $('#ask').hidden = false;
}

// ทุกคำสั่งของเจ้าหน้าที่แนบ token ไปด้วย ถ้าหมดอายุให้กลับไปขอรหัส
async function staffCall(action, ...args) {
  try { return await call(action, session.token, ...args); } catch (e) { if (e.signIn) signedOut(); throw e; }
}

$('#fields').innerHTML = tripFields();

async function load() {
  const status = $('#filter').value;
  db = await staffCall('staffLoad');
  $('#filter').innerHTML = '<option value="">ทุกสถานะ</option>' + options(db.statuses);
  $('#filter').value = status;
  list();
}

function list() {
  const q = $('#search').value.trim().toLowerCase();
  const s = $('#filter').value;
  const rows = db.requests.filter((r) => (!s || r.status === s) && [r.no, r.name, r.destination].join(' ').toLowerCase().includes(q));
  $('#list').innerHTML = rows.map((r) => `<div class="card">
    <span class="pill">${esc(r.status)}</span> <span class="mut">เลขที่ ${esc(r.no)}</span>
    <div><b>${esc(r.destination)}</b></div>
    <div class="mut">${esc(r.name)} · ${esc(r.department)}<br>${esc(when(r))}<br>${esc(r.vehicle || 'ขอ' + r.vehicleType)}${r.driver ? ' · ' + esc(r.driver) : ''}</div>
    <div class="row"><button data-no="${esc(r.no)}">เปิดและแก้ไข</button></div>
  </div>`).join('') || '<p>ไม่มีคำขอ</p>';
  view(false);
}

function view(detail) { $('#queue').hidden = detail; $('#detail').hidden = !detail; }

// คงค่าเดิมไว้ในตัวเลือก แม้รถหรือคนขับถูกลบออกจากชีตแล้ว
const choices = (items, now) => '<option value="">ยังไม่จัด</option>' + options(now && !items.includes(now) ? [now, ...items] : items);

$('#list').onclick = (e) => {
  if (!e.target.dataset.no) return;
  current = db.requests.find((r) => r.no === e.target.dataset.no);
  const f = $('#form').elements;
  f.status.innerHTML = options(db.statuses);
  f.vehicle.innerHTML = choices(db.vehicles, current.vehicle);
  f.driver.innerHTML = choices(db.drivers, current.driver);
  fillForm($('#form'), current);
  $('#title').textContent = 'คำขอเลขที่ ' + current.no;
  message('');
  view(true);
  scrollTo(0, 0);
};
$('#search').oninput = list;
$('#filter').onchange = list;
$('#back').onclick = () => { message(''); view(false); };
$('#form').onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    const res = await staffCall('staffSave', current.no, { ...readForm(e.target), updatedAt: current.updatedAt });
    await load();
    message(res.unchanged ? 'ไม่มีข้อมูลที่เปลี่ยน' : 'บันทึกเลขที่ ' + current.no + ' แล้ว' + (res.mailed ? ' และแจ้งผู้ขอทางอีเมลแล้ว' : MAIL_FAILED), !res.mailed);
  });
};

$('#ask').onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    const email = readForm(e.target).email;
    challenge = await call('staffRequestCode', email);
    $('#ask').hidden = true;
    $('#verify').reset();
    $('#verify').hidden = false;
    message('ถ้าอีเมลนี้อยู่ในรายชื่อเจ้าหน้าที่ จะได้รับรหัสภายใน 1-2 นาที');
  });
};
$('#again').onclick = () => { message(''); signedOut(); };
$('#verify').onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    setSession(await call('staffVerifyCode', challenge, readForm(e.target).code));
    $('#verify').hidden = true;
    await start();
  });
};
$('#signout').onclick = () => { message(''); signedOut(); };

async function start() {
  $('#who').textContent = session.email;
  $('#signout').hidden = false;
  await load();
}

if (session) start().catch((e) => message(e.message, true)); else signedOut();
