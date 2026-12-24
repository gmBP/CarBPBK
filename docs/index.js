const DOMAIN = 'bp-school.ac.th';
const KEY = 'carbooking-user';
let user = null; // { email, name, title, position, department, phone, docs } docs = รหัสเปิดเอกสารของคำขอที่ส่งจากเครื่องนี้ { เลขที่: รหัส }

// บางเบราว์เซอร์ปิด localStorage (เช่น โหมดส่วนตัว) ระบบยังต้องใช้ได้ แค่จำไม่ได้
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(user)); } catch (e) { /* ใช้ต่อได้โดยไม่จำ */ } };
const forget = () => { try { localStorage.removeItem(KEY); } catch (e) { /* ไม่มีอะไรให้ลบ */ } };

let page = 'home';
let month = today().slice(0, 7);
let day = today();

function tab(name) {
  page = name;
  document.body.dataset.view = name;
  document.querySelectorAll('[data-in]').forEach((el) => { el.hidden = !el.dataset.in.split(' ').includes(name); });
  $('#mine').hidden = name !== 'mine';
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'cal') calendar();
  if (name === 'mine') refresh();
  if (name === 'home' || name === 'new') board();
  scrollTo(0, 0);
}

/** ยังไม่รู้ว่าใครใช้ ให้ถามอีเมลและชื่อก่อนแสดงหน้าอื่น */
function ask() {
  page = 'enter';
  document.querySelectorAll('[data-in], #mine, nav').forEach((el) => { el.hidden = true; });
  $('#enter').hidden = false;
  scrollTo(0, 0);
}

function enter() {
  $('#enter').hidden = true;
  $('nav').hidden = false;
  render();
  tab('home');
}

function render() {
  $('#switch').hidden = !user;
  $('#staffLink').hidden = !!user;
  $('#who').textContent = user ? user.name : '';
  $('#who').title = user ? user.email : '';
  step(1);
  if (user) fillForm($('#request'), { controller: user.name, ...user });
}

// ---------- ข้อมูลรถและการจอง เก็บไว้ตามเดือน ----------

let boards = {};
let updated = '';
function getBoard(m) {
  if (!boards[m]) {
    boards[m] = call('getBoard', m).then((b) => { updated = nowText().slice(11); return b; });
    boards[m].catch(() => { delete boards[m]; });
  }
  return boards[m];
}
async function getBookings(...months) {
  const list = await Promise.all([...new Set(months)].map(getBoard));
  // การเดินทางข้ามเดือนอยู่ในทั้งสองเดือน ต้องนับครั้งเดียว
  const bookings = list.length > 1 ? [...new Map(list.flatMap((b) => b.bookings).map((b) => [JSON.stringify(b), b])).values()] : list[0].bookings;
  return { fleet: list[0].fleet, bookings };
}

let drawing = 0;
async function board() {
  const turn = ++drawing;
  const range = formRange($('#request'));
  $('#when').textContent = rangeText(range);
  $('#dayDate').value = day;
  $('#dayName').textContent = thaiDate(day);
  if (!updated) $('#fleet').innerHTML = $('#lanes').innerHTML = '<p class="mut">กำลังโหลด…</p>';
  try {
    const now = await getBookings(today().slice(0, 7));
    const asked = range ? await getBookings(range.from.slice(0, 7), range.to.slice(0, 7)) : now;
    const shown = await getBookings(day.slice(0, 7));
    if (turn !== drawing) return; // มีการเปลี่ยนวันหรือฟอร์มระหว่างโหลด
    const states = now.fleet.map((v) => vehicleState(v.name, now.bookings).kind);
    $('#kpis').innerHTML = kpis([[now.fleet.length, 'รถทั้งหมด'], [states.filter((x) => x !== 'busy').length, 'ว่างตอนนี้', 'free'],
      [states.filter((x) => x === 'busy').length, 'กำลังใช้งาน', 'busy'], [now.bookings.filter((b) => b.state === 'wait').length, 'รออนุมัติเดือนนี้']]);
    $('#fleet').innerHTML = vehicleCards(now.fleet, asked.bookings, range);
    drawDay($('#lanes'), day, shown.fleet, shown.bookings);
    $('#updated').textContent = 'อัปเดต ' + updated + ' น. ระบบดึงข้อมูลใหม่ทุก 2 นาที';
  } catch (e) {
    if (turn !== drawing) return;
    $('#fleet').innerHTML = $('#lanes').innerHTML = '<p class="mut">โหลดข้อมูลรถไม่ได้</p>';
    $('#kpis').innerHTML = '';
    message(e.message, true);
  }
}
setInterval(() => { if (!document.hidden && (page === 'home' || page === 'new')) { boards = {}; board(); } }, 120000);

async function calendar() {
  const wanted = month;
  $('#month').textContent = thaiMonth(month);
  $('#calendar').innerHTML = '<p class="mut">กำลังโหลด…</p>';
  try {
    const { bookings } = await getBookings(wanted);
    if (wanted !== month) return; // เปลี่ยนเดือนระหว่างโหลด
    $('#calendar').innerHTML = calendarHtml(month, bookings.map((r) => ({ ...r, label: hours(r) + ' ' + (r.vehicle || 'ขอ' + r.vehicleType) })));
  } catch (e) {
    $('#calendar').innerHTML = '';
    message(e.message, true);
  }
}

// ตัวเลขขั้นตอน พร้อมชื่อขั้น สถานะ และวันที่ใต้ตัวเลข
const timeline = (steps) => '<ol class="steps">' + steps.map((s, i) => `<li class="${esc(s.state)}"${s.state === 'now' ? ' aria-current="step"' : ''}>
  <span class="num">${i + 1}</span><b>${esc(s.name)}</b><span class="state">${esc(s.text)}</span>${s.date ? '<span>' + esc(thaiDate(s.date).replace(/ \d+$/, '')) + '</span>' : ''}</li>`).join('') + '</ol>';

async function refresh() {
  const email = user.email;
  $('#list').innerHTML = '<p class="mut">กำลังโหลด…</p>';
  try {
    const rows = await call('getMyRequests', email);
    if (!user || user.email !== email) return; // เปลี่ยนผู้ใช้ระหว่างโหลด
    $('#list').innerHTML = rows.map((r) => `<div class="card">
      <div class="title"><h2>${esc(r.destination)}</h2>${pill(r.status)}</div>
      <div class="mut">เลขที่ ${esc(r.no)}</div>
      <div class="mut">${esc(when(r))}<br>${esc(r.vehicle || 'ขอ' + r.vehicleType)}${r.driver ? ' · ' + esc(r.driver) : ''}</div>
      ${timeline(r.steps)}
      ${r.steps[3].state === 'done' ? `<div class="row">${(user.docs || {})[r.no] ? `<a class="button primary" target="_blank" rel="noopener" href="${esc(pageLink('doc.html', r.no, user.docs[r.no]))}">ดาวน์โหลด บท.04 (PDF)</a>` : ''}<button data-doc="${esc(r.no)}">ส่ง บท.04 เข้าอีเมลของฉัน</button></div>` : ''}
      ${r.staffNote ? '<div>หมายเหตุ: ' + esc(r.staffNote) + '</div>' : ''}
    </div>`).join('') || '<p>ยังไม่มีคำขอ กด "ขอใช้รถ" เพื่อเริ่ม</p>';
  } catch (e) {
    $('#list').innerHTML = '';
    message(e.message, true);
  }
}

$('#fields').innerHTML = tripFields();
$('#nameFields').innerHTML = nameFields();
$('nav').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { message(''); tab(b.dataset.tab); } };
$('#start').onclick = () => tab('new');
$('#day').onclick = (e) => { if (e.target.dataset.day) { day = moveDay(day, Number(e.target.dataset.day)); board(); } };
$('#dayDate').onchange = (e) => { if (e.target.value) { day = e.target.value; board(); } };
$('.month').onclick = (e) => { if (e.target.dataset.by) { month = moveMonth(month, Number(e.target.dataset.by)); calendar(); } };
$('#list').onclick = (e) => {
  const no = e.target.dataset.doc;
  if (no) saving('กำลังส่งเอกสารเข้าอีเมล', async () => { await call('mailMyDocument', user.email, no); return 'ส่งเอกสารเลขที่ ' + no + ' ไปที่ ' + user.email + ' แล้ว'; });
};
$('#switch').onclick = () => { forget(); user = null; $('#enter').reset(); $('#request').reset(); clearPad(); $('#list').innerHTML = ''; message(''); render(); ask(); };

function setUser(f) {
  const email = f.email.trim().toLowerCase();
  const error = !email.endsWith('@' + DOMAIN) ? 'กรุณาใช้อีเมลโรงเรียนที่ลงท้ายด้วย @' + DOMAIN : '';
  if (error) { message(error, true); return false; }
  // คนเดิมที่กลับมาเพิ่มคำนำหน้า ต้องไม่เสียข้อมูลที่จำไว้
  user = { ...(user && user.email === email && user), email, name: f.name, title: f.title };
  remember();
  return true;
}

$('#enter').onsubmit = (e) => {
  e.preventDefault();
  const f = readForm(e.target);
  if (!setUser(f)) return;
  message('');
  enter();
};

// ---------- ลายเซ็นและไฟล์แนบ ----------

const pad = $('#pad');
const ink = pad.getContext('2d');
Object.assign(ink, { lineWidth: 4, lineCap: 'round', lineJoin: 'round', strokeStyle: '#1a2f8a' });
let signed = false;
let inking = false;
const point = (e) => { const b = pad.getBoundingClientRect(); return [(e.clientX - b.left) * pad.width / b.width, (e.clientY - b.top) * pad.height / b.height]; };
pad.onpointerdown = (e) => { inking = true; pad.setPointerCapture(e.pointerId); ink.beginPath(); ink.moveTo(...point(e)); };
pad.onpointermove = (e) => { if (inking) { ink.lineTo(...point(e)); ink.stroke(); signed = true; } };
pad.onpointerup = pad.onpointercancel = () => { inking = false; };
function clearPad() { ink.clearRect(0, 0, pad.width, pad.height); signed = false; }
$('#clear').onclick = clearPad;

const MB = 1024 * 1024;
async function attachments(step) {
  const files = [...$('#files').files];
  if (files.length > 3) throw new Error('แนบไฟล์ได้ไม่เกิน 3 ไฟล์');
  const ready = [];
  for (const [i, f] of files.entries()) {
    step('กำลังเตรียมไฟล์แนบ ' + (i + 1) + ' จาก ' + files.length, 25 * (i + 1) / files.length);
    // รูปจากมือถือมักใหญ่ ย่อให้พออ่านได้เพื่อส่งเร็วขึ้น
    const url = f.type.startsWith('image/') && f.size > MB ? (await shrink(f, 2000, 2000)).toDataURL('image/jpeg', 0.85) : await readAsDataUrl(f);
    const data = url.split(',')[1] || '';
    if (data.length > 5 * MB * 4 / 3) throw new Error('ไฟล์ ' + f.name + ' ใหญ่เกิน 5 MB');
    ready.push({ name: f.name, data });
  }
  return ready;
}

// ฟอร์มมี 2 ตอน: ข้อมูลการเดินทาง แล้วเอกสารกับลายเซ็น
let current = 1;
function step(n) {
  current = n;
  $('#step1').hidden = n !== 1;
  $('#step2').hidden = $('#step2').disabled = n !== 2;
  $('#stepName').textContent = 'ตอนที่ ' + n + ' จาก 2';
}
$('#prev').onclick = () => step(1);
$('#request').onchange = (e) => {
  if (!e.target.closest('.when')) return;
  const f = $('#request').elements;
  if (e.target.name === 'startDate' && f.startDate.value) {
    day = f.startDate.value;
    if (!f.endDate.value || f.endDate.value < day) f.endDate.value = day;
  }
  board();
};

$('#request').onsubmit = (e) => {
  e.preventDefault();
  const f = readForm(e.target);
  if (current === 1) {
    if (!formRange($('#request'))) return message('เวลากลับต้องอยู่หลังเวลาออก', true);
    message('');
    step(2);
    $('#request').scrollIntoView({ block: 'start' });
    return;
  }
  saving('กำลังเตรียมคำขอ', async (step) => {
    const files = await attachments(step);
    step(files.length ? 'กำลังส่งคำขอและไฟล์แนบ' : 'กำลังส่งคำขอ', 95);
    const res = await call('submitRequest', { ...f, email: user.email, name: user.name, policy: $('#policy').checked,
      signature: signed ? pad.toDataURL('image/png') : '', files });
    user = { ...user, position: f.position, department: f.department, phone: f.phone, docs: { ...user.docs, ...(res.docKey && { [res.no]: res.docKey }) } };
    remember();
    boards = {};
    e.target.reset();
    clearPad();
    render();
    tab('mine');
    return { text: 'ส่งคำขอแล้ว เลขที่ ' + res.no + (res.mailed ? '\nส่งอีเมลยืนยันไปที่ ' + user.email + ' แล้ว' : MAIL_FAILED), bad: !res.mailed, stay: true };
  });
};

user = load();
if (user && !user.title) user.title = splitName(user.name).title;
if (user && user.title) enter();
else {
  if (user) fillForm($('#enter'), { email: user.email, ...splitName(user.name) }); // จำไว้ก่อนมีช่องคำนำหน้า
  render();
  ask();
  if (user) message('กรุณาเลือกคำนำหน้าชื่อ เพื่อให้เอกสาร บท.04 ถูกต้อง');
}
