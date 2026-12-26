// รายงานการซ่อมบำรุงประจำรถ (บท.05) ในเมนูรายงาน: แผ่นที่เห็นบนจอคือแผ่นที่พิมพ์

const REPAIR_FIELDS = ['id', 'plate', 'dateIn', 'mileage', 'item', 'amount', 'place', 'dateChecked', 'budget']; // ลำดับคอลัมน์ในชีต
const REPAIR_HEADS = ['ที่', 'วันที่เข้าซ่อม', 'เลขระยะทางเมื่อเข้าซ่อม', 'รายการซ่อม', 'จำนวนเงิน (บาท)', 'สถานที่ซ่อม', 'วันตรวจรับ', 'ประเภทงบประมาณ'];
LISTS.budget = ['เงินอุดหนุน', 'เงินรายได้']; // pick() เติม "อื่นๆ โปรดระบุ" ให้
const SPLIT = 'split'; // ทุกประเภทงบ แต่แยกแผ่นตามประเภท
const baht = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const byThai = (a, b) => a.localeCompare(b, 'th');

let repairList = [];
let budgets = LISTS.budget; // รวมประเภทที่พิมพ์เองในช่องอื่นๆ ใช้กรองและแยกแผ่น

/** เปลี่ยนตัวเลือกโดยคงค่าที่เลือกไว้ถ้ายังมีอยู่ items: [[value, ข้อความ]] */
function refill(select, items) {
  const keep = select.value;
  select.innerHTML = items.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join('');
  select.value = items.some(([value]) => value === keep) ? keep : items[0][0];
}

/** รถในข้อมูลหลัก และรถที่ถูกลบไปแล้วแต่ยังมีประวัติซ่อม */
function repairVehicles() {
  const known = db.repairs.vehicles;
  const gone = [...new Set(repairList.map((r) => r.plate))].filter((p) => !known.some((v) => v.plate === p));
  return [...known, ...gone.map((plate) => ({ plate, type: '', model: '' }))];
}
const vehicleName = (v) => (v.type + ' ' + v.plate).trim();

function repairReport() {
  // ระบบหลังบ้านรุ่นก่อนไม่ส่งข้อมูลนี้มา
  $('#repairsOld').hidden = !!db.repairs;
  $('#repairsReady').hidden = !db.repairs;
  if (!db.repairs) return;
  repairList = db.repairs.rows.map((row) => ({ row, ...Object.fromEntries(REPAIR_FIELDS.map((k, i) => [k, row[i]])) }))
    .sort((a, b) => (a.dateIn < b.dateIn ? -1 : a.dateIn > b.dateIn ? 1 : 0));
  budgets = [...new Set([...LISTS.budget, ...repairList.map((r) => r.budget).sort(byThai)])];
  const years = [...new Set([today(), ...repairList.map((r) => r.dateIn)].map(fiscalYear))].sort().reverse();
  refill($('#repairPlate'), [['', 'ทุกคัน'], ...repairVehicles().map((v) => [v.plate, vehicleName(v)])]);
  refill($('#repairBudget'), [['', 'ทุกประเภท รวมในแผ่นเดียว'], [SPLIT, 'ทุกประเภท แยกแผ่นตามประเภทงบ'], ...budgets.map((b) => ['=' + b, 'เฉพาะ ' + b])]);
  refill($('#repairYear'), [['', 'ทั้งหมด'], ...years.map((y) => [String(y), 'ปีงบประมาณ ' + y])]);
  $('#repairAdd').hidden = !db.canEdit;
  $('#repairAdd').disabled = !db.repairs.vehicles.length;
  drawRepairs();
}

/** แผ่นรายงานตามตัวเลือก: [{ vehicle, rows }] หนึ่งแผ่นต่อรถหนึ่งคัน หรือต่อประเภทงบและรถ */
function repairPages() {
  const [plate, budget, year] = ['#repairPlate', '#repairBudget', '#repairYear'].map((s) => $(s).value);
  const rows = repairList.filter((r) => (!plate || r.plate === plate) && (!year || String(fiscalYear(r.dateIn)) === year)
    && (!budget.startsWith('=') || r.budget === budget.slice(1)));
  const groups = budget === SPLIT ? budgets.map((b) => rows.filter((r) => r.budget === b)) : [rows];
  const pages = groups.flatMap((list) => repairVehicles().map((vehicle) => ({ vehicle, rows: list.filter((r) => r.plate === vehicle.plate) }))).filter((p) => p.rows.length);
  // เลือกรถที่ไม่มีรายการ ยังได้แบบฟอร์มเปล่าของรถคันนั้น
  if (!pages.length && plate) pages.push({ vehicle: repairVehicles().find((v) => v.plate === plate), rows: [] });
  return pages;
}

function drawRepairs() {
  const pages = repairPages();
  const rows = pages.flatMap((p) => p.rows);
  const sum = (list) => baht(list.reduce((total, r) => total + Math.round(Number(r.amount) * 100), 0) / 100);
  $('#repairTotals').innerHTML = kpis([[rows.length, 'รายการซ่อม'], [sum(rows), 'รวมทุกประเภทงบ (บาท)'],
    ...budgets.filter((b) => rows.some((r) => r.budget === b)).map((b) => [sum(rows.filter((r) => r.budget === b)), esc(b) + ' (บาท)'])]);
  const canEdit = db.canEdit;
  $('#repairSheets').innerHTML = pages.map(({ vehicle, rows: list }) => `<article class="card bt05"><div class="code">บท.05</div><h2>รายละเอียดการซ่อมบำรุง</h2>
    <p class="car"><b>หมายเลขทะเบียน</b><span>${esc(vehicle.plate)}</span><b>ประเภท</b><span>${esc(vehicle.type)}</span><b>รุ่น</b><span>${esc(vehicle.model)}</span></p>
    <div class="scroll"><table class="recs"><thead><tr>${REPAIR_HEADS.map((h) => `<th>${h}</th>`).join('')}${canEdit ? '<td class="noprint"></td>' : ''}</tr></thead>
    <tbody>${list.map((r, i) => `<tr>${repairCells(r, i).map((v, c) => `<td><small>${REPAIR_HEADS[c]}</small>${esc(v)}</td>`).join('')}${canEdit ? `<td class="noprint"><div class="acts"><button type="button" data-repair="${esc(r.id)}" aria-label="แก้ไข ${esc(r.item)}">${PENCIL}แก้ไข</button></div></td>` : ''}</tr>`).join('')
      || `<tr class="none">${'<td>&nbsp;</td>'.repeat(REPAIR_HEADS.length)}${canEdit ? '<td class="noprint"></td>' : ''}</tr>`}</tbody></table></div>
    ${list.length ? '' : '<p class="mut noprint">ยังไม่มีรายการซ่อมตามตัวเลือกนี้</p>'}</article>`).join('')
    || `<p class="mut">${db.repairs.vehicles.length ? 'ยังไม่มีรายการซ่อมตามตัวเลือกนี้' : 'ยังไม่มีรายการรถ เพิ่มได้ในเมนู "ข้อมูลหลัก"'}</p>`;
  $('#repairPrint').disabled = !pages.length;
  $('#repairCsv').disabled = !rows.length;
}
const repairCells = (r, i) => [String(i + 1), thaiDate(r.dateIn), r.mileage && Number(r.mileage).toLocaleString('en-US'), r.item, r.amount && baht(r.amount), r.place, r.dateChecked && thaiDate(r.dateChecked), r.budget];

$('#reportTabs').onclick = (e) => {
  const name = e.target.dataset.report;
  if (!name) return;
  for (const b of e.currentTarget.children) b.setAttribute('aria-pressed', String(b === e.target));
  $('#usage').hidden = name !== 'usage';
  $('#repairs').hidden = name !== 'repairs';
};
for (const id of ['#repairPlate', '#repairBudget', '#repairYear']) $(id).onchange = drawRepairs;

/** ชื่อไฟล์บอกตัวเลือก จะได้ไม่สับสนเมื่อดาวน์โหลดทีละประเภทงบ */
function repairFileName() {
  const budget = $('#repairBudget').value;
  const year = $('#repairYear').value;
  return ['บท.05 ซ่อมบำรุง', $('#repairPlate').value || 'ทุกคัน', budget === SPLIT ? 'แยกประเภทงบ' : budget.slice(1), year && 'ปีงบ ' + year].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '-');
}

$('#repairPrint').onclick = async () => {
  // ฟอนต์นี้ใช้เฉพาะตอนพิมพ์ เบราว์เซอร์จึงยังไม่ได้โหลด ถ้าโหลดไม่ได้ให้พิมพ์ด้วยฟอนต์สำรอง
  await Promise.all(['16pt', 'bold 16pt'].map((f) => document.fonts.load(f + ' "TH Sarabun New"'))).catch(() => {});
  const title = document.title;
  addEventListener('afterprint', () => { document.title = title; document.body.classList.remove('printing'); }, { once: true });
  document.title = repairFileName(); // เบราว์เซอร์ใช้เป็นชื่อไฟล์ PDF
  document.body.classList.add('printing');
  print();
};
$('#repairCsv').onclick = () => downloadCsv(repairFileName(), [
  ['ทะเบียน', 'ประเภท', 'รุ่น', ...REPAIR_HEADS],
  ...repairPages().flatMap(({ vehicle: v, rows }) => rows.map((r, i) => [v.plate, v.type, v.model, String(i + 1), r.dateIn, r.mileage, r.item, r.amount, r.place, r.dateChecked, r.budget])),
]);

// ---------- เพิ่มและแก้ไขรายการ ----------

let repairNow = null; // รายการที่กำลังแก้ null = เพิ่มใหม่
function openRepair(r) {
  repairNow = r;
  const form = $('#repairForm');
  form.reset();
  $('#repairTitle').textContent = r ? 'แก้ไขรายการซ่อม' : 'เพิ่มรายการซ่อม';
  form.elements.plate.innerHTML = '<option value="">เลือกรถ</option>' + repairVehicles().filter((v) => v.type || (r && r.plate === v.plate))
    .map((v) => `<option value="${esc(v.plate)}">${esc(vehicleName(v))}</option>`).join('');
  // แนะนำชื่อที่เคยพิมพ์ จะได้สะกดตรงกันและอยู่แผ่นเดียวกัน
  $('#repairBudgetField').innerHTML = pick('budget', 'ประเภทงบประมาณ', 100) + `<datalist id="budgetNames">${options(budgets.filter((b) => !LISTS.budget.includes(b)))}</datalist>`;
  form.elements.budgetOther.setAttribute('list', 'budgetNames');
  const budget = $('#repairBudget').value;
  fillForm(form, r || { plate: $('#repairPlate').value, budget: budget.startsWith('=') ? budget.slice(1) : '' });
  $('#repairDelete').hidden = !r;
  $('#repairDelete').textContent = 'ลบ';
  delete $('#repairDelete').dataset.armed;
  $('#repairBox').showModal();
}
$('#repairAdd').onclick = () => openRepair(null);
$('#repairCancel').onclick = () => $('#repairBox').close();
$('#repairSheets').onclick = (e) => {
  const b = e.target.closest('[data-repair]');
  if (b) openRepair(repairList.find((r) => r.id === b.dataset.repair));
};

function saveRepair(input) {
  const seen = repairNow && repairNow.row;
  saving(input ? 'กำลังบันทึกรายการซ่อม' : 'กำลังลบรายการซ่อม', async (step) => {
    await staffCall('staffSaveRepair', seen, input);
    $('#repairBox').close();
    await reload(step);
    // รายการที่เพิ่งบันทึกต้องมองเห็นได้ แม้ตัวเลือกเดิมจะไม่ครอบคลุม
    if (input) {
      if ($('#repairPlate').value) $('#repairPlate').value = input.plate;
      if ($('#repairBudget').value.startsWith('=')) $('#repairBudget').value = '=' + input.budget.replace(/\s+/g, ' ');
      if ($('#repairYear').value) $('#repairYear').value = String(fiscalYear(input.dateIn));
      drawRepairs();
    }
    return input ? 'บันทึกรายการซ่อมแล้ว' : 'ลบรายการซ่อมแล้ว';
  });
}
$('#repairForm').onsubmit = (e) => { e.preventDefault(); saveRepair(readForm(e.target)); };
$('#repairDelete').onclick = (e) => {
  if (!e.target.dataset.armed) { e.target.dataset.armed = '1'; e.target.textContent = 'กดอีกครั้งเพื่อยืนยันลบ'; return; }
  saveRepair(null);
};
