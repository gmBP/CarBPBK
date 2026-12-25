const KEY = 'carbooking-staff';
let db, current;
// เลขที่จาก QR บนเอกสาร เก็บไว้จนเปิดคำขอนั้นได้ แม้ต้องเข้าใช้งานก่อน
let scanned = linkParams().get('no');
// ปกติเก็บใน sessionStorage: ปิดแท็บแล้วต้องเข้าใหม่ ถ้าเลือกจำเครื่องนี้จะเก็บใน localStorage
let session = JSON.parse(sessionStorage.getItem(KEY) || localStorage.getItem(KEY)); // { token, email, remember }

function setSession(s) {
  session = s;
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
  if (s) (s.remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(s));
}

function signedOut() {
  setSession(null);
  db = current = undefined;
  $('#list').innerHTML = '';
  $('#who').textContent = '';
  for (const s of [...SECTIONS, 'verify', 'signout', 'changePassword']) $('#' + s).hidden = true;
  $('nav').hidden = $('#hero').hidden = true;
  editing = null;
  for (const s of ['calendar', 'report', 'editors', 'papers', 'timeline', 'waiting', 'going', 'fleet', 'lanes', 'kpis', 'bookFleet', 'repairTotals', 'repairSheets']) $('#' + s).innerHTML = ''; // ไม่ทิ้งข้อมูลไว้บนหน้า
  $('#booking').reset();
  $('#ask').elements.password.value = '';
  $('#passwordBox').close();
  $('#repairBox').close();
  $('#ask').hidden = false;
  askForScan();
}

/** หน้าเข้าใช้งานหลังสแกน บอกว่าเป็นเอกสารใด และเลือกจำเครื่องไว้ให้ เพราะมักเป็นมือถือส่วนตัวที่ต้องสแกนบ่อย */
function askForScan() {
  $('#scanned').hidden = !scanned;
  if (!scanned) return;
  $('#scanned').textContent = 'เอกสารเลขที่ ' + scanned + ' เข้าใช้งานเพื่ออัปเดตสถานะ เฉพาะเจ้าหน้าที่เท่านั้น';
  $('#ask').elements.remember.checked = true;
}

/** เปิดคำขอที่สแกน คืน false ถ้าไม่ได้มาจากการสแกน */
function openScanned() {
  if (!scanned) return false;
  const no = scanned;
  scanned = null;
  history.replaceState(null, '', location.pathname);
  if (db.requests.some((r) => r.no === no)) { open(no); return true; }
  $('#search').value = '';
  view('queue');
  message('ไม่พบคำขอเลขที่ ' + no + ' อาจถูกลบแล้ว', true);
  return true;
}

// ทุกคำสั่งของเจ้าหน้าที่แนบ token ไปด้วย ถ้าหมดอายุให้กลับไปหน้าเข้าใช้งาน
async function staffCall(action, ...args) {
  try { return await call(action, session.token, ...args); } catch (e) { if (e.signIn) signedOut(); throw e; }
}

$('#fields').innerHTML = $('#bookFields').innerHTML = tripFields();
$('#bookName').innerHTML = nameFields();

// ---------- หน้าต่าง ๆ ----------

// ข้อมูลหลักแก้ได้ครั้งละหนึ่งรายการ { key, i } โดย i เท่ากับจำนวนแถวเดิมคือรายการใหม่
let editing = null;
let page = 'home';
let day = today();
let month = today().slice(0, 7);
const SECTIONS = ['home', 'book', 'queue', 'detail', 'cal', 'reports', 'tables'];

function view(name) {
  if (editing && name !== 'tables') edit(null); // ออกจากหน้าโดยไม่บันทึก คือยกเลิกการแก้
  page = name;
  for (const s of SECTIONS) $('#' + s).hidden = s !== name;
  $('#hero').hidden = name !== 'home';
  selectTab(name === 'detail' ? 'queue' : name);
}

async function load() {
  const status = $('#filter').value;
  db = await staffCall('staffLoad');
  $('#filter').innerHTML = '<option value="">ทุกสถานะ</option>' + options(db.canDelete ? [...db.statuses, DELETED] : db.statuses);
  $('#filter').value = status;
  $('nav [data-tab=tables]').hidden = !db.canEdit;
  $('nav [data-tab=book]').hidden = !db.canBook;
  overview();
  list();
  calendar();
  report();
  repairReport();
  if (db.canEdit) tables();
}

/** โหลดข้อมูลใหม่หลังบันทึก ถ้าโหลดไม่ได้ต้องไม่ทำให้เข้าใจว่าบันทึกไม่สำเร็จ */
async function reload(step) {
  step('บันทึกแล้ว กำลังโหลดข้อมูลล่าสุด', 95);
  try { await load(); } catch (e) { throw new Error('บันทึกเรียบร้อยแล้ว แต่โหลดข้อมูลล่าสุดไม่ได้ กรุณาโหลดหน้านี้ใหม่'); }
}

// คำขอในรูปแบบที่การ์ดรถและตารางเวลาใช้
const stateOf = (status) => ({ [READY]: 'ok', [TRAVELLING]: 'out', [DONE]: 'done' }[status] || 'wait');
const bookings = () => db.requests.filter((r) => !STOPPED.includes(r.status)).map((r) => ({ ...r, state: stateOf(r.status) }));

function overview() {
  const all = bookings();
  const waiting = db.requests.filter((r) => [HEAD, DEPUTY, DIRECTOR].includes(r.status)).sort((a, b) => (from(a) < from(b) ? -1 : 1));
  const busy = db.fleet.filter((v) => vehicleState(v.name, all).kind === 'busy').length;
  const going = all.filter((r) => r.state !== 'wait' && r.startDate <= today() && r.endDate >= today());
  $('#todayName').textContent = thaiDate(today(), MONTHS);
  $('#kpis').innerHTML = kpis([[waiting.length, 'รอดำเนินการ'], [going.length, 'เดินทางวันนี้'],
    [db.fleet.length - busy, 'รถว่างตอนนี้', 'free'], [busy, 'กำลังใช้งาน', 'busy']]);
  $('#waitCount').textContent = waiting.length + ' รายการ';
  const items = (rows, empty) => rows.map((r) => `<button class="item" data-no="${esc(r.no)}">${pill(r.status)}<b>${esc(r.destination)}</b>
    <span>${esc(r.name)} · ${esc(hours(r))}${r.startDate === r.endDate ? ' · ' + esc(thaiDate(r.startDate)) : ''}${r.vehicle ? ' · ' + esc(r.vehicle) : ''}</span></button>`).join('') || `<p class="mut">${empty}</p>`;
  $('#waiting').innerHTML = items(waiting.slice(0, 6), 'ไม่มีคำขอค้าง');
  $('#going').innerHTML = items(going, 'ไม่มีรถออกเดินทางวันนี้');
  $('#fleet').innerHTML = vehicleCards(db.fleet, all);
  showDay();
}
function showDay() {
  $('#dayDate').value = day;
  $('#dayName').textContent = thaiDate(day);
  drawDay($('#lanes'), day, db.fleet, bookings());
}

// เครื่องสแกน QR จะพิมพ์ลิงก์ทั้งบรรทัดลงช่องค้นหา ให้ดึงเฉพาะเลขที่ออกมา
function searchText() {
  const q = $('#search').value.trim();
  const at = q.indexOf('#no=');
  return (at < 0 ? q : new URLSearchParams(q.slice(at + 1)).get('no')).toLowerCase();
}

// พิมพ์ได้ทุกสถานะ เพื่อนำไปเสนอลงนาม
const printLink = (r) => `<a class="button" target="_blank" rel="noopener" href="${esc(pageLink('doc.html', r.no, r.docKey) + '&by=staff')}">พิมพ์ บท.04</a>`;

function list() {
  const q = searchText();
  const s = $('#filter').value;
  const deleted = s === DELETED;
  const rows = (deleted ? db.deleted : db.requests).filter((r) => (!s || r.status === s) && [r.no, r.name, r.destination].join(' ').toLowerCase().includes(q));
  $('#list').innerHTML = rows.map((r) => `<div class="card">
    <div class="title"><h2>${esc(r.destination)}</h2>${pill(r.status)}</div>
    <div class="mut">เลขที่ ${esc(r.no)}<br>${esc(r.name)} · ${esc(r.department)}<br>${esc(when(r))}<br>${esc(r.vehicle || 'ขอ' + r.vehicleType)}${r.driver ? ' · ' + esc(r.driver) : ''}</div>
    <div class="row">${deleted ? `<button data-restore="${esc(r.no)}">กู้คืน</button><span class="mut">ลบโดย ${esc(r.deletedBy)} เมื่อ ${esc(r.deletedAt && thaiDate(r.deletedAt.slice(0, 10)) + r.deletedAt.slice(10, 16))} น.</span>` : `<button data-no="${esc(r.no)}">${db.canEdit ? 'เปิดและดำเนินการ' : 'เปิดดู'}</button>${printLink(r)}`}</div>
  </div>`).join('') || '<p>ไม่มีคำขอ</p>';
}

function calendar() {
  $('#month').textContent = thaiMonth(month);
  const rows = bookings().filter((r) => r.startDate.slice(0, 7) <= month && r.endDate.slice(0, 7) >= month);
  $('#calendar').innerHTML = calendarHtml(month, rows.map((r) => ({
    ...r, label: [hours(r), r.vehicle || 'ขอ' + r.vehicleType, r.driver, r.destination].filter(Boolean).join(' · '),
  })));
}

// ---------- รายละเอียดคำขอ ----------

const HEAD = 'รอหัวหน้างานยานพาหนะ', DEPUTY = 'รอรองผู้อำนวยการ', DIRECTOR = 'รอผู้อำนวยการ';
const READY = 'อนุมัติแล้ว รอเดินทาง', TRAVELLING = 'กำลังเดินทาง', DONE = 'เสร็จสิ้น', REJECTED = 'ไม่อนุมัติ', CANCELLED = 'ยกเลิก';
const DELETED = 'ลบแล้ว';
const STOPPED = [REJECTED, CANCELLED];
const APPROVED = [READY, TRAVELLING, DONE];
const OTHER = 'อื่น ๆ (ระบุ)';

// ปุ่มของแต่ละขั้น: [ข้อความ, สถานะถัดไป, แบบปุ่ม]
const CANCEL = ['ยกเลิกคำขอ', CANCELLED, 'danger'];
const NEXT = {
  [HEAD]: ['1. ความเห็นหัวหน้างานยานพาหนะ', [['บันทึกและส่งต่อรองผู้อำนวยการ', DEPUTY, 'primary'], ['ไม่เห็นควร', REJECTED, 'danger'], CANCEL]],
  [DEPUTY]: ['2. รองผู้อำนวยการ', [['อนุญาต', DIRECTOR, 'primary'], ['ไม่อนุญาต', REJECTED, 'danger'], CANCEL]],
  [DIRECTOR]: ['3. ผู้อำนวยการ', [['อนุญาต', READY, 'primary'], ['ไม่อนุญาต', REJECTED, 'danger'], CANCEL]],
  [READY]: ['อนุมัติครบแล้ว รอเดินทาง', [['เริ่มเดินทางแทนคนขับ', TRAVELLING, 'primary'], CANCEL]],
  [TRAVELLING]: ['กำลังเดินทาง', [['ปิดงานแทนคนขับ', DONE, 'primary']]],
};

// คงค่าเดิมไว้ในตัวเลือก แม้รถหรือคนขับถูกปิดใช้งานแล้ว
const choices = (items, now) => '<option value="">ยังไม่จัด</option>' + options(now && !items.includes(now) ? [now, ...items] : items);

let armed = null; // ปุ่มที่กดครั้งแรกแล้ว รอกดยืนยัน
function open(no) {
  current = db.requests.find((r) => r.no === no);
  const form = $('#form');
  const f = form.elements;
  form.reset();
  f.status.innerHTML = options(db.statuses);
  f.vehicle.innerHTML = choices(db.fleet.map((v) => v.name), current.vehicle);
  f.driver.innerHTML = choices(db.drivers, current.driver);
  f.opinionChoice.innerHTML = '<option value="">เลือกความเห็น</option>' + options([...db.opinions, OTHER]);
  fillForm(form, current);
  const listed = !current.opinion || db.opinions.includes(current.opinion);
  f.opinionChoice.value = listed ? current.opinion : OTHER;
  f.opinionOther.value = listed ? '' : current.opinion;
  const [title, buttons] = NEXT[current.status] || [current.status, []];
  $('#title').textContent = 'คำขอเลขที่ ' + current.no;
  $('#stepTitle').textContent = title;
  $('#timeline').innerHTML = `<p>${esc(current.name)} · ${esc(current.department)} · ${esc(current.phone)}<br>ขอ${esc(current.vehicleType)}ไป ${esc(current.destination)}<br>${esc(when(current))}${current.bookedBy ? '<br>จองโดยเจ้าหน้าที่ ' + esc(current.bookedBy) : ''}${current.vehicle ? `<br><b>${esc([current.vehicle, current.driver].filter(Boolean).join(' · '))}</b>` : ''}<br>ครู ${esc(current.teachers)} นักเรียน ${esc(current.students)} · ${esc(current.trip)} · ${esc(current.needDriver)}พนักงานขับรถ</p>`;
  $('[data-for=trip]').hidden = !APPROVED.includes(current.status);
  for (const x of [f.mileageIn, f.driverNote]) x.parentNode.hidden = current.status === READY; // กรอกเมื่อกลับมาแล้ว
  // ขั้นแรกต้องจัดรถก่อน ช่องจึงอยู่เหนือปุ่ม ขั้นถัดไปแค่บันทึกผล ปุ่มจึงอยู่บนสุดให้กดได้ทันทีหลังสแกน
  const arranging = current.status === HEAD;
  $('#arrange').classList.toggle('plain', arranging);
  $('#arrange').open = arranging || !db.canEdit;
  if (arranging) $('#arrange').after($('#actions')); else $('#arrange').before($('#actions'));
  $('#saveArrange').hidden = arranging || !db.canEdit;
  $('#actions').innerHTML = db.canEdit ? buttons.map(([label, status, kind]) => `<button type="button" class="${kind}" data-status="${esc(status)}">${esc(label)}</button>`).join('') : '';
  $('#papers').innerHTML = printLink(current)
    + (current.jobKey ? `<a class="button" target="_blank" rel="noopener" href="${esc(pageLink('job.html', current.no, current.jobKey))}">ใบสั่งงานคนขับ + QR</a>` : '');
  $('#evidence').hidden = !current.files.length;
  $('#files').innerHTML = current.files.map((name, i) => `<button type="button" data-file="${i}">ดู ${esc(name)}</button>`).join('');
  $('#edit').open = false;
  $('#edit').hidden = !db.canEdit;
  $('#removal').hidden = !db.canDelete || current.status === TRAVELLING;
  $('#delete').textContent = 'ลบคำขอนี้';
  armed = null;
  for (const el of f) if (el.type !== 'button') el.disabled = !db.canEdit;
  showOthers(form);
  changed();
  if (!$('#overlap').hidden) $('#arrange').open = true;
  message('');
  view('detail');
  scrollTo(0, 0);
}

// แสดงช่องที่เกี่ยวข้อง และเตือนเมื่อรถหรือคนขับซ้อนเวลา (ระบบหลังบ้านตรวจซ้ำอีกครั้งตอนบันทึก)
function changed() {
  const f = readForm($('#form'));
  $('#otherBox').hidden = f.opinionChoice !== OTHER;
  warnOverlap($('#overlap'), db.canEdit ? f : {}, current.no);
}

function warnOverlap(box, f, no) {
  const clash = db.requests.filter((x) => x.no !== no && !STOPPED.includes(x.status) && x.status !== DONE
    && ((f.vehicle && x.vehicle === f.vehicle) || (f.driver && x.driver === f.driver))
    && x.startDate + x.startTime < f.endDate + f.endTime && f.startDate + f.startTime < x.endDate + x.endTime);
  box.hidden = !clash.length;
  box.querySelector('p').textContent = 'ซ้อนเวลากับ ' + clash.map((x) => x.no + ' (' + [x.vehicle, x.driver, hours(x)].filter(Boolean).join(' · ') + ')').join(', ');
}

// ---------- เจ้าหน้าที่จองรถเอง ----------

/** เปิดหน้าจอง ข้อมูลที่กรอกค้างไว้ยังอยู่ ช่องผู้ขอที่ว่างจะใส่ชื่อเจ้าหน้าที่ที่เข้าใช้อยู่ */
function openBooking() {
  const f = $('#booking').elements;
  const { vehicle, driver } = readForm($('#booking'));
  f.vehicle.innerHTML = choices(db.fleet.map((v) => v.name));
  f.driver.innerHTML = choices(db.drivers);
  f.vehicle.value = vehicle || '';
  f.driver.value = driver || '';
  if (!f.firstName.value && !f.email.value) {
    const me = db.tables.staff.find((x) => x[0].toLowerCase() === session.email);
    fillForm($('#booking'), { email: session.email, ...(me && splitName(me[1])) });
  }
  bookingChanged();
}

function bookingChanged() {
  const range = formRange($('#booking'));
  warnOverlap($('#bookOverlap'), range ? readForm($('#booking')) : {}, '');
  $('#bookWhen').textContent = rangeText(range);
  $('#bookFleet').innerHTML = vehicleCards(db.fleet, bookings(), range);
}

$('#booking').oninput = bookingChanged;
$('#booking').onchange = (e) => {
  const f = $('#booking').elements;
  if (e.target === f.startDate && (!f.endDate.value || f.endDate.value < f.startDate.value)) f.endDate.value = f.startDate.value;
  bookingChanged();
};
$('#booking').onsubmit = (e) => {
  e.preventDefault();
  if (!formRange(e.target)) return message('เวลากลับต้องอยู่หลังเวลาออก', true);
  saving('กำลังจองรถ', async (step) => {
    step('กำลังจองรถ', 60);
    const f = readForm(e.target);
    const res = await staffCall('staffBook', f);
    e.target.reset();
    await reload(step);
    open(res.no);
    return { text: 'จองรถแล้ว เลขที่ ' + res.no + (res.mailed ? ' และแจ้ง ' + f.email.trim() + ' ทางอีเมลแล้ว' : MAIL_FAILED), bad: !res.mailed, stay: true };
  });
};

function save(status) {
  const f = readForm($('#form'));
  if (status) f.status = status;
  f.opinion = f.opinionChoice === OTHER ? f.opinionOther : f.opinionChoice;
  if (f.opinionChoice === OTHER && !f.opinion.trim()) return message('กรุณาระบุความเห็นอื่น ๆ', true);
  if (f.status === REJECTED && !f.staffNote.trim()) {
    $('#arrange').open = true;
    $('#form').elements.staffNote.focus();
    return message('กรุณากรอกเหตุผลที่ไม่อนุมัติในช่องหมายเหตุ', true);
  }
  const no = current.no;
  saving('กำลังบันทึกคำขอ', async (step) => {
    step('กำลังบันทึกคำขอเลขที่ ' + no, 60);
    const res = await staffCall('staffSave', no, { ...f, updatedAt: current.updatedAt });
    await reload(step);
    open(no);
    return { text: res.unchanged ? 'ไม่มีข้อมูลที่เปลี่ยน' : 'บันทึกเลขที่ ' + no + ' แล้ว' + (res.mailed ? ' และแจ้งผู้ขอทางอีเมลแล้ว' : MAIL_FAILED), bad: !res.mailed };
  });
}

function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

for (const id of ['#list', '#calendar', '#waiting', '#going', '#lanes']) $(id).onclick = (e) => { const b = e.target.closest('[data-no]'); if (b) open(b.dataset.no); };
$('#search').oninput = list;
$('#filter').onchange = list;
$('#back').onclick = () => { message(''); view('queue'); };
$('nav').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { message(''); if (b.dataset.tab === 'book') openBooking(); view(b.dataset.tab); scrollTo(0, 0); } };
$('#day').onclick = (e) => { if (e.target.dataset.day) { day = moveDay(day, Number(e.target.dataset.day)); showDay(); } };
$('#dayDate').onchange = (e) => { if (e.target.value) { day = e.target.value; showDay(); } };
// ดึงข้อมูลใหม่เฉพาะหน้าที่ไม่มีข้อมูลค้างกรอก
setInterval(() => { if (session && db && !document.hidden && ['home', 'queue'].includes(page)) load().catch(() => {}); }, 120000);
$('.month').onclick = (e) => { if (e.target.dataset.by) { month = moveMonth(month, Number(e.target.dataset.by)); calendar(); } };
$('#form').oninput = changed;
// ช่องที่กรอกไม่ครบอาจอยู่ในส่วนที่พับไว้ ต้องเปิดให้เห็น
$('#form').addEventListener('invalid', () => { $('#edit').open = true; }, true);
$('#form').onsubmit = (e) => { e.preventDefault(); save(); };
$('#actions').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  // ยกเลิกคำขอต้องกดสองครั้ง
  if (b.dataset.status === CANCELLED && armed !== b) { armed = b; b.textContent = 'กดอีกครั้งเพื่อยืนยันยกเลิก'; return; }
  if ($('#form').reportValidity()) save(b.dataset.status);
};
$('#delete').onclick = (e) => {
  const b = e.target;
  if (armed !== b) { armed = b; b.textContent = 'กดอีกครั้งเพื่อยืนยันลบ'; return; }
  const no = current.no;
  saving('กำลังลบคำขอ', async (step) => {
    step('กำลังลบคำขอเลขที่ ' + no, 60);
    const res = await staffCall('staffDelete', no, current.updatedAt);
    view('queue');
    await reload(step);
    return { text: 'ลบคำขอเลขที่ ' + no + ' แล้ว' + mailNote(res), bad: !res.mailed };
  });
};
const mailNote = (res) => (!res.mailed ? MAIL_FAILED : res.notified ? ' และแจ้งผู้ขอทางอีเมลแล้ว' : '');
$('#list').addEventListener('click', (e) => {
  const no = e.target.dataset.restore;
  if (no) saving('กำลังกู้คืนคำขอ', async (step) => {
    step('กำลังกู้คืนคำขอเลขที่ ' + no, 60);
    const res = await staffCall('staffRestore', no);
    await reload(step);
    return { text: 'กู้คืนคำขอเลขที่ ' + no + ' แล้ว' + mailNote(res), bad: !res.mailed };
  });
});
$('#files').onclick = (e) => {
  const i = e.target.dataset.file;
  if (i === undefined) return;
  message('');
  const no = current.no;
  openViewer(current.files, (at) => staffCall('staffFile', no, at), Number(i));
};

// ---------- รายงาน ----------

const fiscalYear = (date) => Number(date.slice(0, 4)) + 543 + (Number(date.slice(5, 7)) >= 10 ? 1 : 0);
const distance = (r) => (r.mileageOut && r.mileageIn ? r.mileageIn - r.mileageOut : 0);
const reportRows = () => {
  const p = $('#period').value;
  return db.requests.filter((r) => (p.length === 4 ? String(fiscalYear(r.startDate)) === p : r.startDate.startsWith(p)));
};

function report() {
  const keep = $('#period').value || today().slice(0, 7);
  const months = [...new Set([today().slice(0, 7), ...db.requests.map((r) => r.startDate.slice(0, 7))])].sort().reverse();
  const years = [...new Set([today(), ...db.requests.map((r) => r.startDate)].map(fiscalYear))].sort().reverse();
  $('#period').innerHTML = years.map((y) => `<option value="${y}">ปีงบประมาณ ${y}</option>`).join('') + months.map((m) => `<option value="${m}">${thaiMonth(m)}</option>`).join('');
  $('#period').value = keep;
  const rows = reportRows();
  const trips = rows.filter((r) => APPROVED.includes(r.status));
  const count = (list, trip) => list.filter((r) => r.trip === trip).length;
  const km = (list) => list.reduce((sum, r) => sum + distance(r), 0).toLocaleString();
  const table = (title, key, empty) => {
    const names = [...new Set(trips.map((r) => r[key] || empty))].sort((a, b) => a.localeCompare(b, 'th'));
    return `<div class="card"><h2>${title}</h2><div class="scroll"><table><tr><th></th><th>ไป-กลับ</th><th>พักค้าง</th><th>รวม</th><th>กม.</th></tr>`
      + names.map((n) => { const l = trips.filter((r) => (r[key] || empty) === n); return `<tr><td>${esc(n)}</td><td>${count(l, 'ไป-กลับ')}</td><td>${count(l, 'พักค้าง')}</td><td>${l.length}</td><td>${km(l)}</td></tr>`; }).join('')
      + '</table></div></div>';
  };
  $('#report').innerHTML = '<div class="kpis">' + kpis([[trips.length, 'เที่ยวที่อนุมัติ'], [count(trips, 'ไป-กลับ'), 'ไป-กลับ'], [count(trips, 'พักค้าง'), 'พักค้าง'], [km(trips), 'กม. รวม'],
    [rows.filter((r) => [HEAD, DEPUTY, DIRECTOR].includes(r.status)).length, 'รออนุมัติ'], [rows.filter((r) => r.status === REJECTED).length, 'ไม่อนุมัติ']]) + '</div>'
    + table('แยกตามรถ', 'vehicle', 'ไม่ได้ใช้รถโรงเรียน') + table('แยกตามพนักงานขับรถ', 'driver', 'ไม่มีคนขับ') + table('แยกตามสังกัด', 'department', '-');
}
$('#period').onchange = report;
$('#csv').onclick = () => {
  const columns = [['เลขที่', 'no'], ['สถานะ', 'status'], ['ผู้ขอ', 'name'], ['สังกัด', 'department'], ['ไปราชการที่', 'destination'], ['วันที่ออก', 'startDate'], ['เวลาออก', 'startTime'],
    ['วันที่กลับ', 'endDate'], ['เวลากลับ', 'endTime'], ['รูปแบบ', 'trip'], ['ครู', 'teachers'], ['นักเรียน', 'students'], ['รถ', 'vehicle'], ['คนขับ', 'driver'], ['ไมล์ออก', 'mileageOut'], ['ไมล์กลับ', 'mileageIn']];
  downloadCsv('รายงานใช้รถ ' + $('#period').value, [columns.map((c) => c[0]), ...reportRows().map((r) => columns.map((c) => r[c[1]]))]);
};

function downloadCsv(name, rows) {
  // ข้อความที่ขึ้นต้นด้วยเครื่องหมายสูตรต้องไม่ถูก Excel คำนวณ
  const cell = (v) => '"' + (/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
  download(name + '.csv', new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
}

// ---------- ข้อมูลหลัก ----------

const IN_USE = ['ใช้', 'ปิด'];
// คอลัมน์: [หัว, ตัวเลือก | 'signature' | undefined = ช่องพิมพ์]
const EDITORS = {
  vehicles: ['รถ', [['ทะเบียน'], ['ประเภท', VEHICLE_TYPES], ['รุ่น เช่น Commuter'], ['ที่นั่ง'], ['ใช้งาน', IN_USE]]],
  drivers: ['พนักงานขับรถ', [['ชื่อ-สกุล'], ['ใช้งาน', IN_USE]]],
  approvers: ['ผู้อนุมัติ', [['ขั้น', ['หัวหน้างานยานพาหนะ', 'รองผู้อำนวยการ', 'ผู้อำนวยการ']], ['ชื่อ-สกุล'], ['ตำแหน่งในเอกสาร'], ['ใช้งาน', IN_USE], ['ลายเซ็น', 'signature']]],
  staff: ['เจ้าหน้าที่', [['อีเมล'], ['ชื่อ'], ['สิทธิ์', ['แก้ไข', 'ดูอย่างเดียว']]]],
};

// การ์ดหัวข้อ: [หน่วยนับ, เส้นไอคอน]
const CARDS = {
  vehicles: ['คัน', '<path d="M3 16v-4l2.5-6h11l4.5 6v4zM3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>'],
  drivers: ['คน', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M3.3 10.5l6.3.8M20.7 10.5l-6.3.8M12 14.5V21"/>'],
  approvers: ['คน', '<path d="M7 3h7l5 5v13H5V3zM14 3v5h5M8.5 15l2.5 2.5 4.5-5"/>'],
  staff: ['คน', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.7 3.5 5.5"/>'],
};
// จอกว้างวางหัวข้อซ้ายรายละเอียดขวา และเปิดหนึ่งส่วนเสมอ จอเล็กรายละเอียดกางใต้หัวข้อ (ความกว้างเดียวกับใน app.css)
const sideBySide = matchMedia('(min-width:941px)');
let section = sideBySide.matches ? 'vehicles' : '';
sideBySide.onchange = () => { if (sideBySide.matches && !section && db && db.canEdit) { section = 'vehicles'; tables(); } };

const PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3"/></svg>';

const heading = (label) => label.split(' เช่น')[0];

function rowHtml(key, row, i) {
  const values = EDITORS[key][1].map(([label, kind], c) => {
    const v = row[c] || '';
    const value = kind === 'signature' && v ? `<img class="sign" src="${esc(v)}" alt="ลายเซ็น">` : `<span${v === IN_USE[1] ? ' class="off"' : ''}>${esc(v) || '-'}</span>`;
    return `<td><small>${heading(label)}</small>${value}</td>`;
  }).join('');
  // ตั้งรหัสผ่านได้เฉพาะผู้ดูแลระบบ ของตัวเองใช้ปุ่มเปลี่ยนรหัสผ่านด้านบน
  const password = key === 'staff' && db.passwords && row[0].toLowerCase() !== session.email
    ? `<button type="button" data-password="${esc(row[0])}">${db.passwords.includes(row[0].toLowerCase()) ? 'ตั้งรหัสผ่านใหม่' : 'ตั้งรหัสผ่าน (ยังไม่มี)'}</button>` : '';
  return `<tr>${values}<td><div class="acts">${password}<button type="button" data-edit="${i}" aria-label="แก้ไข ${esc(row[key === 'approvers' ? 1 : 0])}">${PENCIL}แก้ไข</button></div></td></tr>`;
}

function editHtml(key, row, isNew) {
  const fields = EDITORS[key][1].map(([label, kind], c) => {
    const v = row[c] || '';
    if (kind === 'signature') return `<div><b>${label}</b><input type="hidden" data-col value="${esc(v)}">${v ? `<img class="sign" src="${esc(v)}" alt="ลายเซ็น">` : ''}<input type="file" accept="image/png,image/jpeg" aria-label="เลือกรูปลายเซ็น"></div>`;
    return `<label>${label}${kind ? `<select data-col>${options(kind)}</select>` : `<input data-col value="${esc(v)}">`}</label>`;
  }).join('');
  return `<form class="row-edit"><b>${isNew ? 'เพิ่มรายการใหม่' : 'กำลังแก้ไข'}</b><div class="grid">${fields}</div>
    <div class="row"><button class="primary">บันทึก</button><button type="button" data-cancel>ยกเลิก</button>${isNew ? '' : '<button type="button" class="danger" data-remove>ลบรายการนี้</button>'}</div></form>`;
}

function panelHtml(key) {
  const list = db.tables[key];
  const columns = EDITORS[key][1];
  const open = editing ? editing.i : -1;
  const rows = list.map((row, i) => (i === open ? `<tr class="open"><td colspan="${columns.length + 1}">${editHtml(key, row)}</td></tr>` : rowHtml(key, row, i))).join('');
  return `<div class="card panel" id="panel" data-table="${key}"><div class="title"><h2>${EDITORS[key][0]}</h2><button type="button" data-add>+ เพิ่ม</button></div>
    ${open === list.length ? editHtml(key, [], true) : ''}
    ${list.length ? `<table class="recs"><thead><tr>${columns.map(([label]) => `<th>${heading(label)}</th>`).join('')}<td></td></tr></thead><tbody>${rows}</tbody></table>` : '<p class="mut">ยังไม่มีรายการ</p>'}</div>`;
}

function tables() {
  if (editing) section = editing.key;
  $('#editors').innerHTML = Object.keys(EDITORS).map((key) => {
    const [unit, icon] = CARDS[key];
    const on = key === section;
    const off = db.tables[key].filter((row) => row.includes(IN_USE[1])).length;
    return `<button type="button" class="sec" data-section="${key}" aria-expanded="${on}"${on ? ' aria-controls="panel"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>
      <span><b>${EDITORS[key][0]}</b><small>${db.tables[key].length} ${unit}${off ? ' (ปิด ' + off + ')' : ''}</small></span><svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>${on ? panelHtml(key) : ''}`;
  }).join('');
  if (!editing) return;
  document.querySelectorAll('#editors [data-section], #editors [data-edit], #editors [data-add], #editors [data-password]').forEach((b) => { b.disabled = true; });
  const row = db.tables[editing.key][editing.i] || [];
  const cols = [...document.querySelectorAll('#editors [data-col]')];
  cols.forEach((x, c) => { if (x.tagName === 'SELECT' && row[c]) x.value = row[c]; });
  cols[0].focus();
}

const edit = (next) => { editing = next; tables(); };

/** ส่งทั้งตารางโดยเปลี่ยนเฉพาะแถวที่กำลังแก้ row เป็น null คือลบ */
function saveRow(row) {
  const { key, i } = editing;
  const rows = db.tables[key].slice();
  if (row) rows[i] = row; else rows.splice(i, 1);
  saving(row ? 'กำลังบันทึก' + EDITORS[key][0] : 'กำลังลบรายการ', async (step) => {
    await staffCall('staffSaveTable', key, db.tables[key], rows);
    editing = null;
    await reload(step);
    return row ? 'บันทึก' + EDITORS[key][0] + 'แล้ว' : 'ลบรายการแล้ว';
  });
}

$('#editors').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.section) {
    const same = b.dataset.section === section;
    if (same && sideBySide.matches) return;
    section = same ? '' : b.dataset.section;
    tables();
    $(`#editors [data-section=${b.dataset.section}]`).focus(); // หัวข้ออาจเลื่อนที่เมื่อส่วนอื่นหุบ ให้อยู่ในจอเสมอ
    return;
  }
  if (b.dataset.password) return openPassword(b.dataset.password);
  const key = b.closest('[data-table]').dataset.table;
  if (b.dataset.edit) return edit({ key, i: Number(b.dataset.edit) });
  if ('add' in b.dataset) return edit({ key, i: db.tables[key].length });
  if ('cancel' in b.dataset) return edit(null);
  if (!('remove' in b.dataset)) return;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'กดอีกครั้งเพื่อยืนยันลบ'; return; }
  saveRow(null);
};
$('#editors').onsubmit = (e) => {
  e.preventDefault();
  saveRow([...e.target.querySelectorAll('[data-col]')].map((x) => x.value.trim()));
};
$('#editors').onchange = (e) => {
  if (e.target.type !== 'file' || !e.target.files[0]) return;
  busy(e.target, async () => {
    const box = e.target.parentNode;
    let width = 400, url;
    // ช่องในชีตเก็บข้อความได้จำกัด ย่อจนพอดี
    do { url = (await shrink(e.target.files[0], width, width / 2)).toDataURL('image/png'); width *= 0.8; } while (url.length > 45000);
    box.querySelector('[data-col]').value = url;
    if (!box.querySelector('img')) box.querySelector('[data-col]').insertAdjacentHTML('afterend', '<img class="sign" alt="ลายเซ็น">');
    box.querySelector('img').src = url;
  });
};

// ---------- เข้าใช้งานและรหัสผ่าน ----------

/** แปลงรหัสผ่านก่อนส่ง เพื่อไม่ให้รหัสผ่านจริงออกจากเครื่อง และเดาย้อนกลับได้ยาก */
async function passwordKey(email, password) {
  const bytes = (s) => new TextEncoder().encode(s);
  const base = await crypto.subtle.importKey('raw', bytes(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes('carbpbk|' + email.trim().toLowerCase()), iterations: 600000 }, base, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** ข้อความผิดพลาดของรหัสผ่านใหม่ หรือค่าว่างถ้าใช้ได้ */
const weak = (f) => (f.password.length < 8 || !/\p{L}/u.test(f.password) || !/\d/.test(f.password) ? 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัว และมีทั้งตัวอักษรกับตัวเลข'
  : f.confirm !== undefined && f.confirm !== f.password ? 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' : '');

$('#ask').onsubmit = (e) => {
  e.preventDefault();
  const f = readForm(e.target);
  const remember = f.remember === 'yes';
  saving('กำลังเข้าใช้งาน', async (step) => {
    const res = await call('staffSignIn', f.email, await passwordKey(f.email, f.password), remember).catch((e) => {
      throw e.message === 'ไม่รู้จักคำสั่งนี้' ? new Error('ระบบรหัสผ่านรอผู้ดูแลอัปเดต Apps Script ระหว่างนี้กด "ตั้งรหัสผ่านครั้งแรก หรือลืมรหัสผ่าน" เพื่อเข้าด้วยรหัสทางอีเมล') : e;
    });
    setSession({ ...res, remember });
    $('#ask').hidden = true;
    step('กำลังโหลดข้อมูล', 95);
    await start();
  }, { retrySafe: true });
};

let challenge, askedBy;
$('#forgot').onclick = () => {
  const input = $('#ask').elements.email;
  if (!input.reportValidity()) return;
  askedBy = input.value.trim();
  saving('กำลังตรวจว่าอีเมลนี้เป็นเจ้าหน้าที่หรือไม่', async () => {
    challenge = await call('staffRequestCode', askedBy);
    $('#ask').hidden = true;
    $('#verify').reset();
    $('#verify').hidden = false;
    return 'ส่งรหัสไปที่ ' + askedBy + ' แล้ว ถ้าไม่พบใน 1-2 นาที ให้ดูในจดหมายขยะ';
  }, { retrySafe: true });
};
$('#again').onclick = () => { message(''); signedOut(); };
$('#verify').onsubmit = (e) => {
  e.preventDefault();
  const f = readForm(e.target);
  if (weak(f)) return message(weak(f), true);
  saving('กำลังตั้งรหัสผ่าน', async (step) => {
    const res = await call('staffVerifyCode', challenge, f.code, await passwordKey(askedBy, f.password));
    setSession({ email: res.email, token: res.token });
    $('#verify').hidden = true;
    step('กำลังโหลดข้อมูล', 95);
    await start();
    return res.passwordSaved ? 'ตั้งรหัสผ่านแล้ว ครั้งต่อไปใช้อีเมลและรหัสผ่านนี้'
      : { text: 'เข้าใช้งานแล้ว แต่ยังไม่ได้บันทึกรหัสผ่าน เพราะ Apps Script ยังเป็นรุ่นเดิม กรุณา Deploy เวอร์ชันใหม่', bad: true };
  }, { retrySafe: true });
};

// หน้าต่างเดียวใช้ทั้งเปลี่ยนของตัวเอง (target ว่าง) และผู้ดูแลตั้งให้ผู้อื่น
let target = '';
function openPassword(email) {
  target = email || '';
  const form = $('#passwordForm');
  const f = form.elements;
  form.reset();
  $('#passwordTitle').textContent = target ? 'ตั้งรหัสผ่านให้เจ้าหน้าที่' : 'เปลี่ยนรหัสผ่าน';
  $('#passwordNote').textContent = target ? target + ' จะใช้รหัสนี้เข้าใช้งาน และเปลี่ยนเองได้ภายหลัง กรุณาแจ้งเจ้าตัวโดยตรง' : 'เครื่องอื่นที่เคยเข้าไว้จะต้องเข้าใช้งานใหม่';
  for (const x of [f.current, f.confirm]) x.disabled = x.parentNode.hidden = !!target;
  f.password.type = target ? 'text' : 'password'; // ผู้ดูแลต้องเห็นเพื่อแจ้งเจ้าตัว
  $('#passwordError').textContent = '';
  $('#passwordBox').showModal();
}
$('#changePassword').onclick = () => openPassword();
$('#passwordCancel').onclick = () => $('#passwordBox').close();
$('#passwordForm').onsubmit = (e) => {
  e.preventDefault();
  const f = readForm(e.target);
  $('#passwordError').textContent = weak(f);
  if (weak(f)) return;
  saving('กำลังบันทึกรหัสผ่าน', async () => {
    const key = await passwordKey(target || session.email, f.password);
    if (target) {
      await staffCall('staffSetPassword', target, key);
      db.passwords.push(target.toLowerCase());
      const button = [...document.querySelectorAll('[data-password]')].find((b) => b.dataset.password === target);
      if (button) button.textContent = 'ตั้งรหัสผ่านใหม่';
    } else {
      const res = await staffCall('staffChangePassword', await passwordKey(session.email, f.current), key, !!session.remember);
      setSession({ ...res, remember: session.remember });
    }
    $('#passwordBox').close();
    e.target.reset();
    return target ? 'ตั้งรหัสผ่านให้ ' + target + ' แล้ว' : 'เปลี่ยนรหัสผ่านแล้ว';
  });
};
$('#signout').onclick = () => { message(''); signedOut(); };

async function start() {
  $('#who').textContent = session.email;
  $('#signout').hidden = false;
  await load();
  $('nav').hidden = false;
  $('#changePassword').hidden = !['own', 'given'].includes(db.password);
  if (db.password === 'given') message('รหัสผ่านนี้ผู้ดูแลระบบตั้งให้ กดปุ่ม "รหัสผ่าน" ด้านบนเพื่อตั้งรหัสของท่านเอง');
  if (!openScanned()) view(page === 'detail' ? 'queue' : page);
}

// สแกนใบถัดไปขณะหน้านี้เปิดอยู่
addEventListener('hashchange', () => {
  scanned = linkParams().get('no');
  if (!scanned) return;
  if (!session || !db) return askForScan();
  load().then(openScanned, (e) => message(e.message, true));
});

// รอให้ repairs.js โหลดก่อน เพราะ load() ใช้ฟังก์ชันในนั้น
addEventListener('DOMContentLoaded', () => { if (session) start().catch((e) => message(e.message, true)); else signedOut(); });
