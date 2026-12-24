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

function thaiDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][m - 1] + ' ' + (y + 543);
}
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
