const $ = (s) => document.querySelector(s);
// เมนูมือถือมีได้ 4 ปุ่ม ถ้ามีมากกว่านั้น ปุ่มที่ 4 เป็น "เพิ่มเติม" ที่เปิดรายการที่เหลือ จอคอมแสดงครบตามปกติ
const NAV_MAX = 4;
let moreButton, moreList;
function closeMore() {
  if (!moreButton) return;
  moreList.hidden = true;
  moreButton.setAttribute('aria-expanded', 'false');
}
/** เลือกเมนูที่เปิดอยู่ และจัดปุ่มใหม่ตามเมนูที่ผู้ใช้คนนี้มีสิทธิ์เห็น */
function selectTab(name) {
  const nav = $('nav');
  if (!moreButton) {
    nav.insertAdjacentHTML('beforeend', '<div class="more-list" id="moreList" hidden></div><button type="button" class="more" aria-expanded="false" aria-controls="moreList"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg><span></span></button>');
    moreButton = nav.lastElementChild;
    moreList = moreButton.previousElementSibling;
    moreButton.onclick = () => {
      moreList.hidden = !moreList.hidden;
      moreButton.setAttribute('aria-expanded', String(!moreList.hidden));
    };
    document.addEventListener('click', (e) => { if (!moreButton.contains(e.target)) closeMore(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMore(); });
  }
  const tabs = [...nav.querySelectorAll(':scope > [data-tab]')];
  const shown = tabs.filter((b) => !b.hidden);
  const extra = shown.length > NAV_MAX ? shown.slice(NAV_MAX - 1) : [];
  tabs.forEach((b) => { b.classList.toggle('on', b.dataset.tab === name); b.classList.toggle('extra', extra.includes(b)); });
  const open = extra.find((b) => b.dataset.tab === name);
  moreButton.hidden = !extra.length;
  moreButton.classList.toggle('on', !!open);
  moreButton.lastElementChild.textContent = open ? open.textContent : 'เพิ่มเติม';
  moreButton.setAttribute('aria-label', open ? 'เพิ่มเติม ตอนนี้เปิด' + open.textContent : 'เพิ่มเติม');
  moreList.innerHTML = extra.map((b) => `<button type="button" data-tab="${b.dataset.tab}"${b === open ? ' class="on"' : ''}>${b.innerHTML}</button>`).join('');
  closeMore();
}

// แถบบนโปร่งใสเมื่ออยู่บนแบนเนอร์ และทึบเมื่อเลื่อนลง
const onScroll = () => document.documentElement.classList.toggle('scrolled', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

// เรียก Apps Script แบบ text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight ซึ่ง Apps Script ตอบไม่ได้
async function call(action, ...args) {
  if (!API_URL) throw new Error('ระบบกำลังติดตั้ง ยังส่งคำขอไม่ได้ในขณะนี้') /* ใส่ลิงก์ /exec ใน config.js */;
  let out;
  try {
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, args }), credentials: 'omit' });
    out = await res.json();
  } catch (e) {
    throw Object.assign(new Error('ติดต่อระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'), { offline: true });
  }
  if (out.error) throw Object.assign(new Error(out.error), { signIn: out.signIn });
  return out.data;
}

function message(text, bad) {
  const m = $('#msg');
  m.hidden = !text;
  m.textContent = text || '';
  m.className = bad ? 'bad' : '';
  if (text) m.scrollIntoView({ block: 'center' });
}

// กันกดซ้ำระหว่างรอ และแสดงข้อผิดพลาดที่เดียวกันทุกหน้า
async function busy(button, work) {
  button.disabled = true;
  message('');
  try { await work(); } catch (e) { message(e.message, true); } finally { button.disabled = false; }
}

/**
 * หน้าต่างกลางจอระหว่างส่งหรือบันทึกข้อมูล กดอย่างอื่นไม่ได้จนกว่าจะเสร็จ
 * work(step) คืนข้อความสำเร็จ หรือ { text, bad, stay } (stay = ค้างไว้จนกดตกลง) ถ้าไม่คืนอะไร หน้าต่างจะปิดทันที
 * step(ข้อความ, ถึงกี่เปอร์เซ็นต์) แจ้งขั้นที่กำลังทำ
 *
 * Apps Script ไม่บอกความคืบหน้าระหว่างทำงาน วงแหวนจึงค่อย ๆ เต็มตามค่าประมาณแต่ไม่ถึงปลายขั้น
 * จะเต็มวงและขึ้นเครื่องหมายถูกเมื่อระบบตอบกลับว่าสำเร็จแล้วเท่านั้น
 */
let popup;
async function saving(label, work, { retrySafe } = {}) {
  if (!popup) {
    popup = document.createElement('dialog');
    popup.id = 'saving';
    popup.setAttribute('aria-labelledby', 'savingText');
    popup.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44"/><circle class="ring" cx="50" cy="50" r="44" pathLength="100"/><path class="tick" pathLength="100" d="M31 52l13 13 26-28"/><path class="cross" pathLength="100" d="M36 36l28 28M64 36L36 64"/></svg><h2 id="savingText" role="status"></h2><p id="savingNote"></p><button type="button" class="primary">ตกลง</button>';
    document.body.append(popup);
    popup.querySelector('button').onclick = () => popup.close();
  }
  const [ring, ok] = ['.ring', 'button'].map((s) => popup.querySelector(s));
  let at = 0, to = 0, from = 0, started = 0;
  const draw = () => { ring.style.strokeDashoffset = 100 - at; };
  const step = (text, until) => { $('#savingText').textContent = text; from = at; to = until; started = Date.now(); };
  const timer = setInterval(() => { at = from + (to - from) * 0.97 * (1 - Math.exp((started - Date.now()) / 2500)); draw(); }, 100);
  const stay = (e) => { if (e.type !== 'keydown' || e.key === 'Escape') e.preventDefault(); }; // ปุ่ม Esc และการปิดหน้าเว็บ
  const again = () => { if (!popup.open) popup.showModal(); }; // เบราว์เซอร์ยอมให้ปิดได้ถ้ากดย้อนกลับซ้ำ จึงเปิดคืน
  const finish = (kind, title, note) => {
    at = 100;
    draw();
    popup.className = kind;
    $('#savingText').textContent = title;
    $('#savingNote').textContent = note;
    ok.hidden = false;
    ok.focus();
  };
  clearTimeout(saving.closing);
  message('');
  popup.className = '';
  ok.hidden = true;
  $('#savingNote').textContent = 'กรุณารอสักครู่ อย่าปิดหน้านี้';
  step(label, 95);
  draw();
  for (const type of ['cancel', 'keydown']) popup.addEventListener(type, stay);
  popup.addEventListener('close', again);
  addEventListener('beforeunload', stay);
  if (!popup.open) popup.showModal();
  let result, error;
  try { result = await work(step); } catch (e) { error = e; }
  clearInterval(timer);
  for (const type of ['cancel', 'keydown']) popup.removeEventListener(type, stay);
  popup.removeEventListener('close', again);
  removeEventListener('beforeunload', stay);
  if (error) {
    const text = error.message + (error.offline && !retrySafe ? '\nรายการนี้อาจบันทึกไปแล้ว กรุณาตรวจรายการก่อนกดซ้ำ' : '');
    message(text, true);
    return finish('failed', 'ไม่สำเร็จ', text);
  }
  if (!result) return popup.close();
  const { text, bad, stay: keep } = typeof result === 'string' ? { text: result } : result;
  message(text, bad);
  finish('done', 'สำเร็จ', text);
  if (!bad && !keep) saving.closing = setTimeout(() => popup.close(), 2500);
}

const MAIL_FAILED = '\nแต่ส่งอีเมลแจ้งไม่สำเร็จ กรุณาติดต่อเจ้าหน้าที่';

const MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const MONTHS_SHORT = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
function thaiDate(iso, months = MONTHS_SHORT) {
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + months[m - 1] + ' ' + (y + 543);
}
const thaiMonth = (month) => MONTHS[month.slice(5) - 1] + ' ' + (Number(month.slice(0, 4)) + 543);
// วันที่ตามเวลาไทยเสมอ ไม่ขึ้นกับการตั้งค่าเครื่อง
const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const when = (r) => thaiDate(r.startDate) + ' ' + r.startTime + ' น. ถึง ' + thaiDate(r.endDate) + ' ' + r.endTime + ' น.';
const options = (list) => list.map((x) => '<option>' + esc(x) + '</option>').join('');

// รายการเลือกที่มี "อื่นๆ" ให้พิมพ์เอง ชีตเก็บเป็นข้อความธรรมดา จึงแก้รายการตรงนี้ได้โดยไม่ต้องแก้หลังบ้าน
const FREE = 'อื่นๆ โปรดระบุ';
const LISTS = {
  title: ['นาย', 'นาง', 'นางสาว', 'ดร.', 'ผศ.'],
  position: ['ผู้บริหารสถานศึกษา', 'ครู', 'บุคลากร'],
  department: [...['ภาษาไทย', 'คณิตศาสตร์', 'วิทยาศาสตร์และเทคโนโลยี', 'สังคมศึกษา ศาสนา และวัฒนธรรม', 'สุขศึกษาและพลศึกษา', 'ศิลปะ', 'การงานอาชีพ', 'ภาษาต่างประเทศ'].map((x) => 'กลุ่มสาระการเรียนรู้' + x),
    'กลุ่มงานแนะแนว', 'กลุ่มบริหารงานวิชาการ', 'กลุ่มบริหารงบประมาณ', 'กลุ่มบริหารงานบุคคล', 'กลุ่มบริหารทั่วไป'],
};
const NOT_BLANK = 'pattern=".*\\S.*" required';
const pick = (name, label, max) => `<div><label>${label}<select name="${name}" data-pick required><option value="">เลือก${label}</option>${options([...LISTS[name], FREE])}</select></label>
  <label hidden>ระบุ${label}<input name="${name}Other" maxlength="${max}" ${NOT_BLANK} disabled></label></div>`;
const nameFields = () => `<div class="grid name">${pick('title', 'คำนำหน้า', 28)}
  <label>ชื่อ<input name="firstName" autocomplete="given-name" maxlength="35" ${NOT_BLANK}></label>
  <label>นามสกุล<input name="lastName" autocomplete="family-name" maxlength="35" ${NOT_BLANK}></label></div>`;

/** แสดงช่องพิมพ์เองเฉพาะเมื่อเลือกอื่นๆ */
function showOthers(form) {
  form.querySelectorAll('[data-pick]').forEach((select) => {
    const input = form.elements[select.name + 'Other'];
    input.parentNode.hidden = select.value !== FREE;
    input.disabled = select.disabled || select.value !== FREE;
  });
}
document.addEventListener('change', (e) => { if (e.target.matches('[data-pick]')) showOthers(e.target.form); });
document.addEventListener('reset', (e) => setTimeout(() => showOthers(e.target))); // ค่าในฟอร์มเปลี่ยนหลัง event นี้

/** แยก "นางสาวสมใจ ใจดี" เป็น { title, firstName, lastName } ถ้าไม่มีคำนำหน้าที่รู้จัก title จะว่าง */
function splitName(name) {
  const full = name.trim();
  // คำที่ยาวกว่ามาก่อน (นางสาว ก่อน นาง) และไม่นับชื่อที่บังเอิญขึ้นต้นเหมือนกัน เช่น นางาม
  const title = [...LISTS.title].sort((a, b) => b.length - a.length).find((t) => full.startsWith(t) && !/^[ะ-ฺ็-๎]/.test(full.slice(t.length))) || '';
  const [firstName, ...rest] = full.slice(title.length).trim().split(/\s+/);
  return { title, firstName, lastName: rest.join(' ') };
}

// ช่องกรอกชุดเดียวกันทั้งหน้าขอใช้รถและหน้าเจ้าหน้าที่
const TRIPS = ['ไป-กลับ', 'พักค้าง'];
const VEHICLE_TYPES = ['รถตู้', 'Mu-7', 'รถ 6 ล้อ', 'รถกระบะ'];
const tripFields = () => `
  ${pick('department', 'สังกัด', 100)}
  <div class="grid two">
    ${pick('position', 'ตำแหน่ง', 100)}
    <label>เบอร์ติดต่อ<input name="phone" type="tel" maxlength="30" required></label>
  </div>
  <label>วัตถุประสงค์การเดินทาง<textarea name="purpose" maxlength="500" rows="2" required></textarea></label>
  <label>สถานที่ปลายทาง<input name="destination" maxlength="200" required></label>
  <div class="grid when">
    <div class="leg" role="group" aria-label="ออกเดินทาง"><b>ออกเดินทาง</b>
      <label>วันที่<input name="startDate" type="date" required></label><label>เวลา<input name="startTime" type="time" required></label></div>
    <div class="leg" role="group" aria-label="กลับถึงโรงเรียน"><b>กลับถึงโรงเรียน</b>
      <label>วันที่<input name="endDate" type="date" required></label><label>เวลา<input name="endTime" type="time" required></label></div>
  </div>
  <div class="grid two">
    <label>ประเภทรถ<select name="vehicleType">${options(VEHICLE_TYPES)}</select></label>
    <label>รูปแบบการเดินทาง<select name="trip">${options(TRIPS)}</select></label>
    <label>จำนวนครู (คน)<input name="teachers" type="number" min="0" max="999" value="1" required></label>
    <label>จำนวนนักเรียน (คน)<input name="students" type="number" min="0" max="999" value="0" required></label>
  </div>
  <label>ผู้ควบคุมรถ<input name="controller" maxlength="100" placeholder="คำนำหน้า ชื่อ และนามสกุล" required></label>
  <label class="switch"><span>ต้องการพนักงานขับรถ<small>ปิดถ้ามีผู้ขับอยู่แล้ว</small></span><input name="needDriver" type="checkbox" value="ต้องการ" checked></label>`;

/** ค่าในฟอร์ม ช่องที่เลือกอื่นๆ ได้ข้อความที่พิมพ์ และรวมคำนำหน้า ชื่อ นามสกุล เป็น name */
function readForm(form) {
  const f = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(LISTS)) if (f[key] === FREE) f[key] = f[key + 'Other'].trim();
  if (f.firstName !== undefined) f.name = f.title + f.firstName.trim() + ' ' + f.lastName.trim();
  return f;
}
function fillForm(form, given) {
  const values = { ...given };
  for (const key of Object.keys(LISTS)) if (values[key] && !LISTS[key].includes(values[key])) { values[key + 'Other'] = values[key]; values[key] = FREE; }
  for (const el of form.elements) {
    if (!el.name || values[el.name] === undefined) continue;
    if (el.type === 'checkbox') el.checked = el.value === values[el.name]; else el.value = values[el.name];
  }
  showOthers(form);
}

// ลิงก์เอกสารและใบสั่งงานเก็บเลขที่กับรหัสไว้หลัง # ซึ่งเบราว์เซอร์ไม่ส่งไปที่เซิร์ฟเวอร์ของเว็บ
const linkParams = () => new URLSearchParams(location.hash.slice(1));
// QR บน บท.04 มีแค่เลขที่ ไม่มีรหัส สิทธิ์แก้สถานะมาจากการเข้าใช้งานของเจ้าหน้าที่เท่านั้น
const staffLink = (no) => new URL('staff.html#no=' + encodeURIComponent(no), location.href).href;
const pageLink = (page, no, key) => new URL(page + '#no=' + encodeURIComponent(no) + '&k=' + key, location.href).href;

function moveMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

const pill = (status) => `<span class="pill ${{ 'ไม่อนุมัติ': 'bad', 'ยกเลิก': 'bad', 'ลบแล้ว': 'bad', 'อนุมัติแล้ว รอเดินทาง': 'good', 'กำลังเดินทาง': 'out', 'เสร็จสิ้น': 'good' }[status] || ''}">${esc(status)}</span>`;
const LEGEND = '<p class="legend"><span class="ok">อนุมัติแล้ว</span><span class="out">กำลังเดินทาง</span><span class="wait">รออนุมัติ</span><span class="done">เสร็จสิ้น</span></p>';

/** ปฏิทินรายเดือน events: { startDate, endDate, startTime, state, label, no? } จอเล็กจะแสดงเฉพาะวันที่มีรายการ */
function calendarHtml(month, events) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let html = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'].map((d) => `<b class="dow">${d}</b>`).join('') + '<i></i>'.repeat(first);
  for (let d = 1; d <= days; d++) {
    const date = month + '-' + String(d).padStart(2, '0');
    const list = events.filter((e) => e.startDate <= date && e.endDate >= date).sort((a, b) => (a.startTime < b.startTime ? -1 : 1));
    html += `<div class="day${list.length ? '' : ' empty'}${date === today() ? ' today' : ''}"><span class="date">${d}<span> ${MONTHS_SHORT[m - 1]}</span></span>`
      + list.map((e) => `<${e.no ? 'button data-no="' + esc(e.no) + '"' : 'div'} class="chip ${esc(e.state)}">${esc(e.label)}</${e.no ? 'button' : 'div'}>`).join('') + '</div>';
  }
  return `<div class="cal">${html}</div>${events.length ? '' : '<p class="mut">ไม่มีรายการในเดือนนี้</p>'}
    ${LEGEND}`;
}
const hours = (e) => (e.startDate === e.endDate ? e.startTime + '-' + e.endTime : thaiDate(e.startDate).slice(0, -5) + ' ' + e.startTime + ' ถึง ' + thaiDate(e.endDate).slice(0, -5) + ' ' + e.endTime);

const readAsDataUrl = (file) => new Promise((ok, fail) => {
  const reader = new FileReader();
  reader.onload = () => ok(reader.result);
  reader.onerror = () => fail(new Error('อ่านไฟล์ไม่ได้ กรุณาเลือกใหม่'));
  reader.readAsDataURL(file);
});

/** ย่อรูปลงในกรอบ width x height คืน canvas */
async function shrink(file, width, height) {
  let image;
  try { image = await createImageBitmap(file); } catch (e) { throw new Error('เปิดรูปนี้ไม่ได้ กรุณาใช้ไฟล์ JPG หรือ PNG'); }
  const k = Math.min(1, width / image.width, height / image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * k));
  canvas.height = Math.max(1, Math.round(image.height * k));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- รถว่าง/ไม่ว่าง และตารางเวลารายวัน ใช้ทั้งหน้าทุกคนและหน้าเจ้าหน้าที่ ----------

const PICTURES = { 'รถตู้': 'van', 'Mu-7': 'suv', 'รถ 6 ล้อ': 'truck', 'รถกระบะ': 'pickup' };
const from = (b) => b.startDate + ' ' + b.startTime;
const to = (b) => b.endDate + ' ' + b.endTime;
const nowText = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const shortTime = (text) => (text.slice(0, 10) === today() ? '' : thaiDate(text.slice(0, 10)).slice(0, -5) + ' ') + text.slice(11) + ' น.';

/** สถานะรถในช่วงเวลา range = { from, to } ถ้าไม่ระบุคือตอนนี้ */
function vehicleState(name, bookings, range) {
  const now = nowText();
  const mine = bookings.filter((b) => b.vehicle === name && b.state !== 'done').sort((a, b) => (from(a) < from(b) ? -1 : 1));
  const hit = (b) => (range ? from(b) < range.to && to(b) > range.from : b.state === 'out' || (from(b) <= now && to(b) > now));
  const busy = mine.find((b) => b.state !== 'wait' && hit(b));
  if (busy) return { kind: 'busy', label: range ? 'ไม่ว่าง' : 'กำลังใช้งาน', note: 'ใช้ถึง ' + shortTime(to(busy)), booking: busy };
  const asked = mine.find((b) => b.state === 'wait' && hit(b));
  if (asked) return { kind: 'asked', label: 'มีผู้ขอแล้ว', note: 'รออนุมัติ ถึง ' + shortTime(to(asked)), booking: asked };
  const next = !range && mine.find((b) => from(b) > now);
  return { kind: 'free', label: 'ว่าง', note: range ? 'ว่างตลอดช่วงที่เลือก' : next ? 'ว่างถึง ' + shortTime(from(next)) : 'ยังไม่มีคิวถัดไป' };
}

/** ช่วงเวลาที่กรอกในฟอร์ม ถ้ายังกรอกไม่ครบคืน null */
function formRange(form) {
  const f = form.elements;
  const r = { from: f.startDate.value + ' ' + f.startTime.value, to: f.endDate.value + ' ' + f.endTime.value };
  return r.from.length === 16 && r.to.length === 16 && r.from < r.to ? r : null;
}
const rangeText = (range) => (range ? 'ช่วง ' + shortTime(range.from) + ' ถึง ' + shortTime(range.to) : 'สถานะตอนนี้');

function vehicleCards(fleet, bookings, range) {
  if (!fleet.length) return '<p class="mut">ยังไม่มีรายการรถ เจ้าหน้าที่เพิ่มได้ในเมนู "ข้อมูลหลัก"</p>';
  return '<div class="fleet">' + fleet.map((v) => {
    const s = vehicleState(v.name, bookings, range);
    return `<article class="veh"><img src="img/${PICTURES[v.type] || 'van'}.svg" alt=""><div><span class="badge ${s.kind}">${s.label}</span>
      <b>${esc(v.plate)}</b><span>${esc([v.model || v.type, v.seats && v.seats + ' ที่นั่ง'].filter(Boolean).join(' · '))}</span>
      ${s.booking && s.booking.driver ? `<span>คนขับ ${esc(s.booking.driver)}</span>` : ''}<small>${esc(s.note)}</small></div></article>`;
  }).join('') + '</div>';
}

const DAY_FROM = 5, DAY_TO = 21; // ช่วงชั่วโมงที่แสดงในตารางรายวัน
/** ตารางเวลาของวัน แยกแถวตามรถ */
function drawDay(box, date, fleet, bookings) {
  const list = bookings.filter((b) => b.startDate <= date && b.endDate >= date);
  const names = [...new Set([...fleet.map((v) => v.name), ...list.map((b) => b.vehicle).filter(Boolean)])];
  const rows = names.map((name) => [name, list.filter((b) => b.vehicle === name)]);
  const open = list.filter((b) => !b.vehicle);
  if (open.length) rows.push(['ยังไม่จัดรถ', open]);
  const at = (time) => { const [h, m] = time.split(':').map(Number); return Math.min(100, Math.max(0, (h + m / 60 - DAY_FROM) / (DAY_TO - DAY_FROM) * 100)); };
  const ticks = [6, 8, 10, 12, 14, 16, 18, 20];
  box.innerHTML = `<div class="lane head"><span></span><div>${ticks.map((h) => `<i data-left="${at(h + ':00')}">${String(h).padStart(2, '0')}</i>`).join('')}</div></div>`
    + rows.map(([name, items]) => `<div class="lane"><b>${esc(name)}</b><div class="track">${ticks.map((h) => `<u data-left="${at(h + ':00')}"></u>`).join('')}
      ${date === today() ? `<s data-left="${at(nowText().slice(11))}"></s>` : ''}${items.map((b) => {
        const left = b.startDate < date ? 0 : at(b.startTime);
        const right = b.endDate > date ? 100 : at(b.endTime);
        const text = esc([hours(b), b.vehicle ? '' : 'ขอ' + b.vehicleType, b.driver, b.destination].filter(Boolean).join(' · '));
        return `<${b.no ? `button data-no="${esc(b.no)}"` : 'div'} class="bar ${esc(b.state)}" title="${text}" data-left="${left}" data-width="${Math.max(2, right - left)}">${text}</${b.no ? 'button' : 'div'}>`;
      }).join('')}</div></div>`).join('') + (list.length ? '' : '<p class="mut">ไม่มีการจองในวันนี้</p>') + LEGEND;
  // ตั้งตำแหน่งผ่าน JS เพราะนโยบายความปลอดภัยของหน้าไม่ยอมให้ใส่ style ใน HTML
  box.querySelectorAll('[data-left]').forEach((el) => { el.style.left = el.dataset.left + '%'; if (el.dataset.width) el.style.width = el.dataset.width + '%'; });
}
function moveDay(date, by) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}
const kpis = (list) => list.map(([n, label, kind]) => `<div class="kpi ${kind || ''}"><b>${n}</b><span>${label}</span></div>`).join('');
