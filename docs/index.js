const DOMAIN = 'bp-school.ac.th';
const KEY = 'carbooking-user';
let user = null; // { email, name, position, department, phone }

// บางเบราว์เซอร์ปิด localStorage (เช่น โหมดส่วนตัว) ระบบยังต้องใช้ได้ แค่จำไม่ได้
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(user)); } catch (e) { /* ใช้ต่อได้โดยไม่จำ */ } };
const forget = () => { try { localStorage.removeItem(KEY); } catch (e) { /* ไม่มีอะไรให้ลบ */ } };

function tab(name) {
  for (const s of ['mine', 'new']) $('#' + s).hidden = s !== name;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
}

function render() {
  $('#enter').hidden = !!user;
  $('#app').hidden = !user;
  $('#switch').hidden = !user;
  $('#who').textContent = user ? user.name + ' · ' + user.email : '';
  if (!user) return;
  fillForm($('#request'), { controller: user.name, ...user });
  tab('mine');
  refresh();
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
      ${r.staffNote ? '<div>หมายเหตุ: ' + esc(r.staffNote) + '</div>' : ''}
    </div>`).join('') || '<p>ยังไม่มีคำขอ กด "ขอใช้รถ" เพื่อเริ่ม</p>';
  } catch (e) {
    $('#list').innerHTML = '';
    message(e.message, true);
  }
}

$('#fields').innerHTML = tripFields();
$('nav').onclick = (e) => { if (e.target.dataset.tab) { message(''); tab(e.target.dataset.tab); } };
$('#switch').onclick = () => { forget(); user = null; $('#enter').reset(); $('#request').reset(); $('#list').innerHTML = ''; message(''); render(); };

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

$('#request').onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    const f = readForm(e.target);
    const res = await call('submitRequest', { ...f, email: user.email, name: user.name, policy: $('#policy').checked });
    user = { ...user, position: f.position, department: f.department, phone: f.phone };
    remember();
    e.target.reset();
    render();
    message('ส่งคำขอแล้ว เลขที่ ' + res.no + (res.mailed ? '\nส่งอีเมลยืนยันไปที่ ' + user.email + ' แล้ว' : MAIL_FAILED), !res.mailed);
  });
};

user = load();
render();
