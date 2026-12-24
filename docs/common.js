const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

// เรียก Apps Script แบบ text/plain เพื่อไม่ให้เบราว์เซอร์ส่ง preflight ซึ่ง Apps Script ตอบไม่ได้
async function call(action, ...args) {
  if (!API_URL) throw new Error('ยังไม่ได้ตั้งค่า API_URL ใน config.js');
  let out;
  try {
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, args }), credentials: 'omit' });
    out = await res.json();
  } catch (e) {
    throw new Error('ติดต่อระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง');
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

// ช่องกรอกชุดเดียวกันทั้งหน้าขอใช้รถและหน้าเจ้าหน้าที่
const TRIPS = ['ไป-กลับ', 'พักค้าง'];
const VEHICLE_TYPES = ['รถตู้', 'Mu-7', 'รถ 6 ล้อ', 'รถกระบะ'];
const tripFields = () => `
  <div class="grid">
    <label>ตำแหน่ง<input name="position" maxlength="100" required></label>
    <label>สังกัด<input name="department" maxlength="100" required></label>
    <label>เบอร์ติดต่อ<input name="phone" type="tel" maxlength="30" required></label>
  </div>
  <h2>การเดินทาง</h2>
  <label>ไปราชการที่<input name="destination" maxlength="200" required></label>
  <label>เพื่อ<textarea name="purpose" maxlength="500" required></textarea></label>
  <div class="grid">
    <label>วันที่ออก<input name="startDate" type="date" required></label>
    <label>เวลาออก<input name="startTime" type="time" required></label>
    <label>วันที่กลับถึง<input name="endDate" type="date" required></label>
    <label>เวลากลับถึง<input name="endTime" type="time" required></label>
    <label>รูปแบบการเดินทาง<select name="trip">${options(TRIPS)}</select></label>
    <label>ประเภทรถที่ต้องการ<select name="vehicleType">${options(VEHICLE_TYPES)}</select></label>
    <label>ครูร่วมเดินทาง (คน)<input name="teachers" type="number" min="0" max="999" value="0" required></label>
    <label>นักเรียน (คน)<input name="students" type="number" min="0" max="999" value="0" required></label>
  </div>
  <label>ผู้ควบคุมรถ<input name="controller" maxlength="100" required></label>`;

const readForm = (form) => Object.fromEntries(new FormData(form));
function fillForm(form, values) {
  for (const el of form.elements) if (el.name && values[el.name] !== undefined) el.value = values[el.name];
}

// ลิงก์เอกสารและใบสั่งงานเก็บเลขที่กับรหัสไว้หลัง # ซึ่งเบราว์เซอร์ไม่ส่งไปที่เซิร์ฟเวอร์ของเว็บ
const linkParams = () => new URLSearchParams(location.hash.slice(1));
const pageLink = (page, no, key) => new URL(page + '#no=' + encodeURIComponent(no) + '&k=' + key, location.href).href;

function moveMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** ปฏิทินรายเดือน events: { startDate, endDate, startTime, approved, label, no? } จอเล็กจะแสดงเฉพาะวันที่มีรายการ */
function calendarHtml(month, events) {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let html = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'].map((d) => `<b class="dow">${d}</b>`).join('') + '<i></i>'.repeat(first);
  for (let d = 1; d <= days; d++) {
    const date = month + '-' + String(d).padStart(2, '0');
    const list = events.filter((e) => e.startDate <= date && e.endDate >= date).sort((a, b) => (a.startTime < b.startTime ? -1 : 1));
    html += `<div class="day${list.length ? '' : ' empty'}${date === today() ? ' today' : ''}"><span class="date">${d}<span> ${MONTHS_SHORT[m - 1]}</span></span>`
      + list.map((e) => `<${e.no ? 'button data-no="' + esc(e.no) + '"' : 'div'} class="chip${e.approved ? '' : ' wait'}">${esc(e.label)}</${e.no ? 'button' : 'div'}>`).join('') + '</div>';
  }
  return `<div class="cal">${html}</div>${events.length ? '' : '<p class="mut">ไม่มีรายการในเดือนนี้</p>'}
    <p class="legend"><span class="chip">อนุมัติแล้ว</span> <span class="chip wait">รออนุมัติ</span></p>`;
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
