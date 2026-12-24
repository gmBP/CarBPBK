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
  for (const s of [...SECTIONS, 'verify', 'signout']) $('#' + s).hidden = true;
  $('nav').hidden = $('#hero').hidden = true;
  for (const s of ['calendar', 'report', 'editors', 'papers', 'timeline', 'waiting', 'going', 'fleet', 'lanes', 'kpis', 'bookFleet']) $('#' + s).innerHTML = ''; // ไม่ทิ้งข้อมูลไว้บนหน้า
  $('#booking').reset();
  $('#ask').hidden = false;
}

// ทุกคำสั่งของเจ้าหน้าที่แนบ token ไปด้วย ถ้าหมดอายุให้กลับไปขอรหัส
async function staffCall(action, ...args) {
  try { return await call(action, session.token, ...args); } catch (e) { if (e.signIn) signedOut(); throw e; }
}

$('#fields').innerHTML = $('#bookFields').innerHTML = tripFields();
$('#bookName').innerHTML = nameFields();

// ---------- หน้าต่าง ๆ ----------

let page = 'home';
let day = today();
let month = today().slice(0, 7);
const SECTIONS = ['home', 'book', 'queue', 'detail', 'cal', 'reports', 'tables'];

function view(name) {
  page = name;
  for (const s of SECTIONS) $('#' + s).hidden = s !== name;
  $('#hero').hidden = name !== 'home';
  const tab = name === 'detail' ? 'queue' : name;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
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
  if (db.canEdit) tables();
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
const printLink = (r) => `<a class="button" target="_blank" rel="noopener" href="${esc(pageLink('doc.html', r.no, r.docKey))}">พิมพ์ บท.04</a>`;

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
  $('#timeline').innerHTML = `<p>${esc(current.name)} · ${esc(current.department)} · ${esc(current.phone)}<br>ขอ${esc(current.vehicleType)}ไป ${esc(current.destination)}<br>${esc(when(current))}${current.bookedBy ? '<br>จองโดยเจ้าหน้าที่ ' + esc(current.bookedBy) : ''}<br>ครู ${esc(current.teachers)} นักเรียน ${esc(current.students)} · ${esc(current.trip)} · ${esc(current.needDriver)}พนักงานขับรถ</p>`;
  $('[data-for=trip]').hidden = !APPROVED.includes(current.status);
  $('#actions').innerHTML = db.canEdit ? buttons.map(([label, status, kind]) => `<button type="button" class="${kind}" data-status="${esc(status)}">${esc(label)}</button>`).join('') : '';
  $('#papers').innerHTML = printLink(current)
    + (current.jobKey ? `<a class="button" target="_blank" rel="noopener" href="${esc(pageLink('job.html', current.no, current.jobKey))}">ใบสั่งงานคนขับ + QR</a>` : '')
    + current.files.map((name, i) => `<button type="button" data-file="${i}">ไฟล์แนบ: ${esc(name)}</button>`).join('');
  $('details').open = false;
  $('details').hidden = !db.canEdit;
  $('#removal').hidden = !db.canDelete || current.status === TRAVELLING;
  $('#delete').textContent = 'ลบคำขอนี้';
  armed = null;
  for (const el of f) if (el.type !== 'button') el.disabled = !db.canEdit;
  showOthers(form);
  changed();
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
  busy(e.submitter, async () => {
    if (!formRange(e.target)) throw new Error('เวลากลับต้องอยู่หลังเวลาออก');
    const f = readForm(e.target);
    const res = await staffCall('staffBook', f);
    e.target.reset();
    await load();
    open(res.no);
    message('จองรถแล้ว เลขที่ ' + res.no + (res.mailed ? ' และแจ้ง ' + f.email.trim() + ' ทางอีเมลแล้ว' : MAIL_FAILED), !res.mailed);
  });
};

async function save(status) {
  const f = readForm($('#form'));
  if (status) f.status = status;
  f.opinion = f.opinionChoice === OTHER ? f.opinionOther : f.opinionChoice;
  if (f.opinionChoice === OTHER && !f.opinion.trim()) throw new Error('กรุณาระบุความเห็นอื่น ๆ');
  if (f.status === REJECTED && !f.staffNote.trim()) throw new Error('กรุณากรอกเหตุผลที่ไม่อนุมัติในช่องหมายเหตุ');
  const no = current.no;
  const res = await staffCall('staffSave', no, { ...f, updatedAt: current.updatedAt });
  await load();
  open(no);
  message(res.unchanged ? 'ไม่มีข้อมูลที่เปลี่ยน' : 'บันทึกเลขที่ ' + no + ' แล้ว' + (res.mailed ? ' และแจ้งผู้ขอทางอีเมลแล้ว' : MAIL_FAILED), !res.mailed);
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
$('#form').addEventListener('invalid', () => { $('details').open = true; }, true);
$('#form').onsubmit = (e) => { e.preventDefault(); busy(e.submitter, () => save()); };
$('#actions').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  // ยกเลิกคำขอต้องกดสองครั้ง
  if (b.dataset.status === CANCELLED && armed !== b) { armed = b; b.textContent = 'กดอีกครั้งเพื่อยืนยันยกเลิก'; return; }
  if ($('#form').reportValidity()) busy(b, () => save(b.dataset.status));
};
$('#delete').onclick = (e) => {
  const b = e.target;
  if (armed !== b) { armed = b; b.textContent = 'กดอีกครั้งเพื่อยืนยันลบ'; return; }
  busy(b, async () => {
    const no = current.no;
    const res = await staffCall('staffDelete', no, current.updatedAt);
    view('queue');
    await load();
    message('ลบคำขอเลขที่ ' + no + ' แล้ว' + mailNote(res), !res.mailed);
  });
};
const mailNote = (res) => (!res.mailed ? MAIL_FAILED : res.notified ? ' และแจ้งผู้ขอทางอีเมลแล้ว' : '');
$('#list').addEventListener('click', (e) => {
  const no = e.target.dataset.restore;
  if (no) busy(e.target, async () => {
    const res = await staffCall('staffRestore', no);
    await load();
    message('กู้คืนคำขอเลขที่ ' + no + ' แล้ว' + mailNote(res), !res.mailed);
  });
});
$('#papers').onclick = (e) => {
  const i = e.target.dataset.file;
  if (i === undefined) return;
  busy(e.target, async () => {
    const f = await staffCall('staffFile', current.no, i);
    download(f.name, new Blob([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], { type: f.type }));
  });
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
  // ข้อความที่ขึ้นต้นด้วยเครื่องหมายสูตรต้องไม่ถูก Excel คำนวณ
  const cell = (v) => '"' + (/^[=+\-@\t]/.test(v) ? "'" + v : v).replace(/"/g, '""') + '"';
  const lines = [columns.map((c) => cell(c[0])), ...reportRows().map((r) => columns.map((c) => cell(r[c[1]])))];
  download('รายงานใช้รถ ' + $('#period').value + '.csv', new Blob(['\ufeff' + lines.map((l) => l.join(',')).join('\r\n')], { type: 'text/csv' }));
};

// ---------- ข้อมูลหลัก ----------

const IN_USE = ['ใช้', 'ปิด'];
// คอลัมน์: [หัว, ตัวเลือก | 'signature' | undefined = ช่องพิมพ์]
const EDITORS = {
  vehicles: ['รถ', [['ทะเบียน'], ['ประเภท', VEHICLE_TYPES], ['รุ่น เช่น Commuter'], ['ที่นั่ง'], ['ใช้งาน', IN_USE]]],
  drivers: ['พนักงานขับรถ', [['ชื่อ-สกุล'], ['ใช้งาน', IN_USE]]],
  approvers: ['ผู้อนุมัติ', [['ขั้น', ['หัวหน้างานยานพาหนะ', 'รองผู้อำนวยการ', 'ผู้อำนวยการ']], ['ชื่อ-สกุล'], ['ตำแหน่งในเอกสาร'], ['ใช้งาน', IN_USE], ['ลายเซ็น', 'signature']]],
  staff: ['เจ้าหน้าที่ที่เข้าหน้านี้ได้', [['อีเมล'], ['ชื่อ'], ['สิทธิ์', ['แก้ไข', 'ดูอย่างเดียว']]]],
};

function rowHtml(columns, row) {
  return '<div class="card grid row-edit">' + columns.map(([label, kind], i) => {
    const v = row[i] || '';
    if (kind === 'signature') return `<div><b>${label}</b><input type="hidden" data-col value="${esc(v)}">${v ? `<img class="sign" src="${esc(v)}" alt="ลายเซ็น">` : ''}<input type="file" accept="image/png,image/jpeg" aria-label="เลือกรูปลายเซ็น"></div>`;
    return `<label>${label}${kind ? `<select data-col>${options(kind)}</select>` : `<input data-col value="${esc(v)}">`}</label>`;
  }).join('') + '<div><button type="button" data-remove>ลบแถว</button></div></div>';
}

function addRow(key, row) {
  const box = $(`[data-table=${key}] .rows`);
  box.insertAdjacentHTML('beforeend', rowHtml(EDITORS[key][1], row));
  box.lastElementChild.querySelectorAll('select[data-col]').forEach((s) => {
    const i = [...s.closest('.row-edit').querySelectorAll('[data-col]')].indexOf(s);
    if (row[i]) s.value = row[i];
  });
}

function tables() {
  $('#editors').innerHTML = Object.keys(EDITORS).map((key) => `<div data-table="${key}"><h2>${EDITORS[key][0]}</h2><div class="rows"></div>
    <div class="row"><button type="button" data-add>+ เพิ่ม</button><button type="button" class="primary" data-save>บันทึก${EDITORS[key][0]}</button></div></div>`).join('');
  for (const key of Object.keys(EDITORS)) db.tables[key].forEach((row) => addRow(key, row));
}

$('#editors').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const key = b.closest('[data-table]').dataset.table;
  if ('add' in b.dataset) return addRow(key, []);
  if ('remove' in b.dataset) return b.closest('.row-edit').remove();
  busy(b, async () => {
    const rows = [...b.closest('[data-table]').querySelectorAll('.row-edit')].map((r) => [...r.querySelectorAll('[data-col]')].map((x) => x.value));
    await staffCall('staffSaveTable', key, db.tables[key], rows);
    await load();
    message('บันทึก' + EDITORS[key][0] + 'แล้ว');
  });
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

$('#ask').onsubmit = (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    const email = readForm(e.target).email;
    challenge = await call('staffRequestCode', email);
    $('#ask').hidden = true;
    $('#verify').reset();
    $('#verify').hidden = false;
    message('กรุณาดูรหัสในอีเมล ' + email.trim() + ' ถ้าไม่พบใน 1-2 นาที ให้ดูในจดหมายขยะ');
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
  $('nav').hidden = false;
  view(page === 'detail' ? 'queue' : page);
}

if (session) start().catch((e) => message(e.message, true)); else signedOut();
