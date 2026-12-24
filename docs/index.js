const DOMAIN = 'bp-school.ac.th';
const KEY = 'carbooking-user';
let user = null; // { email, name, position, department, phone }

// บางเบราว์เซอร์ปิด localStorage (เช่น โหมดส่วนตัว) ระบบยังต้องใช้ได้ แค่จำไม่ได้
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(user)); } catch (e) { /* ใช้ต่อได้โดยไม่จำ */ } };
const forget = () => { try { localStorage.removeItem(KEY); } catch (e) { /* ไม่มีอะไรให้ลบ */ } };

let page = 'mine';
let month = today().slice(0, 7);

// ตารางรถเปิดดูได้เลย ส่วนหน้าอื่นต้องกรอกอีเมลและชื่อก่อน
function tab(name) {
  page = name;
  $('#cal').hidden = name !== 'cal';
  $('#enter').hidden = !!user || name === 'cal';
  $('#app').hidden = !user || name === 'cal';
  for (const s of ['mine', 'new']) $('#' + s).hidden = s !== name;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'cal') calendar();
}

function render() {
  $('#switch').hidden = !user;
  $('#who').textContent = user ? user.name + ' · ' + user.email : '';
  tab(user ? 'mine' : page);
  if (!user) return;
  fillForm($('#request'), { controller: user.name, ...user });
  refresh();
}

async function calendar() {
  const wanted = month;
  $('#month').textContent = thaiMonth(month);
  $('#calendar').innerHTML = '<p class="mut">กำลังโหลด…</p>';
  try {
    const rows = await call('getCalendar', wanted);
    if (wanted !== month) return; // เปลี่ยนเดือนระหว่างโหลด
    $('#calendar').innerHTML = calendarHtml(month, rows.map((r) => ({ ...r, label: hours(r) + ' ' + r.vehicle })));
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
      <span class="pill">${esc(r.status)}</span> <span class="mut">เลขที่ ${esc(r.no)}</span>
      <div><b>${esc(r.destination)}</b></div>
      <div class="mut">${esc(when(r))}<br>${esc(r.vehicle || 'ขอ' + r.vehicleType)}${r.driver ? ' · ' + esc(r.driver) : ''}</div>
      ${timeline(r.steps)}
      ${r.steps[3].state === 'done' ? `<div class="row"><button data-doc="${esc(r.no)}">ส่งเอกสาร บท.04 เข้าอีเมลของฉัน</button></div>` : ''}
      ${r.staffNote ? '<div>หมายเหตุ: ' + esc(r.staffNote) + '</div>' : ''}
    </div>`).join('') || '<p>ยังไม่มีคำขอ กด "ขอใช้รถ" เพื่อเริ่ม</p>';
  } catch (e) {
    $('#list').innerHTML = '';
    message(e.message, true);
  }
}

$('#fields').innerHTML = tripFields();
$('nav').onclick = (e) => { if (e.target.dataset.tab) { message(''); tab(e.target.dataset.tab); } };
$('.month').onclick = (e) => { if (e.target.dataset.by) { month = moveMonth(month, Number(e.target.dataset.by)); calendar(); } };
$('#list').onclick = (e) => {
  const no = e.target.dataset.doc;
  if (no) busy(e.target, async () => { await call('mailMyDocument', user.email, no); message('ส่งเอกสารเลขที่ ' + no + ' ไปที่ ' + user.email + ' แล้ว'); });
};
$('#switch').onclick = () => { forget(); user = null; $('#enter').reset(); $('#request').reset(); clearPad(); $('#list').innerHTML = ''; message(''); render(); };

$('#enter').onsubmit = (e) => {
  e.preventDefault();
  const f = readForm(e.target);
  const email = f.email.trim().toLowerCase();
  if (!email.endsWith('@' + DOMAIN)) return message('กรุณาใช้อีเมลโรงเรียนที่ลงท้ายด้วย @' + DOMAIN, true);
  if (!f.name.trim()) return message('กรุณากรอกชื่อ-สกุล', true);
  user = { email, name: f.name.trim() };
  remember();
  message('');
  render();
};

// ---------- ลายเซ็นและไฟล์แนบ ----------

const pad = $('#pad');
const ink = pad.getContext('2d');
Object.assign(ink, { lineWidth: 4, lineCap: 'round', lineJoin: 'round', strokeStyle: '#1a2f8a' });
let signed = false;
let drawing = false;
const point = (e) => { const b = pad.getBoundingClientRect(); return [(e.clientX - b.left) * pad.width / b.width, (e.clientY - b.top) * pad.height / b.height]; };
pad.onpointerdown = (e) => { drawing = true; pad.setPointerCapture(e.pointerId); ink.beginPath(); ink.moveTo(...point(e)); };
pad.onpointermove = (e) => { if (drawing) { ink.lineTo(...point(e)); ink.stroke(); signed = true; } };
pad.onpointerup = pad.onpointercancel = () => { drawing = false; };
function clearPad() { ink.clearRect(0, 0, pad.width, pad.height); signed = false; }
$('#clear').onclick = clearPad;

const MB = 1024 * 1024;
async function attachments() {
  const files = [...$('#files').files];
  if (files.length > 3) throw new Error('แนบไฟล์ได้ไม่เกิน 3 ไฟล์');
  return Promise.all(files.map(async (f) => {
    // รูปจากมือถือมักใหญ่ ย่อให้พออ่านได้เพื่อส่งเร็วขึ้น
    const url = f.type.startsWith('image/') && f.size > MB ? (await shrink(f, 2000, 2000)).toDataURL('image/jpeg', 0.85) : await readAsDataUrl(f);
    const data = url.split(',')[1] || '';
    if (data.length > 5 * MB * 4 / 3) throw new Error('ไฟล์ ' + f.name + ' ใหญ่เกิน 5 MB');
    return { name: f.name, data };
  }));
}

$('#request').onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    const f = readForm(e.target);
    const res = await call('submitRequest', { ...f, email: user.email, name: user.name, policy: $('#policy').checked,
      signature: signed ? pad.toDataURL('image/png') : '', files: await attachments() });
    user = { ...user, position: f.position, department: f.department, phone: f.phone };
    remember();
    e.target.reset();
    clearPad();
    render();
    message('ส่งคำขอแล้ว เลขที่ ' + res.no + (res.mailed ? '\nส่งอีเมลยืนยันไปที่ ' + user.email + ' แล้ว' : MAIL_FAILED), !res.mailed);
  });
};

user = load();
render();
