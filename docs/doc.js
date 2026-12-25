// เอกสาร บท.04 (doc.html) และใบสั่งงานคนขับ (job.html) ขนาด A4
const no = linkParams().get('no');
const key = linkParams().get('k');
// ลิงก์จากหน้าเจ้าหน้าที่มี by=staff ลิงก์ของครู (หน้าเว็บและอีเมล) ไม่มี
const byStaff = linkParams().get('by') === 'staff';
const isJob = location.pathname.endsWith('job.html');

const long = (iso) => (iso ? thaiDate(iso, MONTHS) : '');
const time = (t) => t.replace(':', '.') + ' น.';
const u = (text, cls = '') => `<span class="u ${cls}">${esc(text)}</span>`;
const line = (...parts) => '<div class="ln">' + parts.map((p) => (p.startsWith('<') ? p : `<span class="w">${p}</span>`)).join('') + '</div>';
const k = (text) => `<b class="w">${text}</b>`;

function qr(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
}

function sign(image, name, title, date, after = '') {
  return `<div class="sg"><div class="ln"><span class="w">ลงชื่อ</span><span class="s">${image ? `<img src="${esc(image)}" alt="ลายเซ็น">` : ''}</span><span class="w">${after}</span></div>
    <div>(${name ? esc(name) : '.'.repeat(46)})</div><div>${esc(title)}</div>${date ? `<div class="sm">${esc(long(date))}</div>` : ''}</div>`;
}

const box = (on, text) => `<span class="choice${on ? ' x' : ''}"></span>${text}`;
function verdict(d, note) {
  if (d.result === 'yes') return box(true, 'อนุญาต');
  return box(false, 'อนุญาต') + ' &nbsp; ' + box(d.result === 'no', 'ไม่อนุญาต') + '<br>เพราะ ' + (d.result === 'no' ? '<u>' + esc(note) + '</u>' : '.'.repeat(48));
}

function documentHtml(r) {
  const [head, deputy, director] = r.decisions;
  const headText = head.result === 'no' ? box(true, 'ไม่เห็นควร เพราะ ' + esc(r.staffNote))
    : head.result ? box(true, esc(r.opinion)) + (r.vehicle ? `<br>รถทะเบียน <u>${esc(r.vehicle)}</u>${r.driver ? ` พนักงานขับรถ <u>${esc(r.driver)}</u>` : ''}` : '') : '.'.repeat(60);
  const opinion = (title, body, d) => `<div class="opg"><div><b>${title}</b><div class="in">${body}</div></div>${sign(d.signature, d.name, d.title, d.date)}</div>`;
  return `
    <div class="hd"><img src="garuda.png" alt="ตราครุฑ"><h1>บันทึกข้อความ</h1><div class="code">บท.04</div></div>
    ${line(k('ส่วนราชการ'), u('กลุ่มบริหารทั่วไป โรงเรียนบางพลีราษฎร์บำรุง'))}
    ${line(k('ที่'), u(r.no), k('วันที่'), u(long(r.createdAt.slice(0, 10))))}
    ${line(k('เรื่อง'), u('ขอใช้รถโรงเรียน'))}
    <hr>
    ${line(k('เรียน'), 'ผู้อำนวยการโรงเรียนบางพลีราษฎร์บำรุง')}
    <div class="first">${line('ข้าพเจ้า', u(r.name), 'ตำแหน่ง', u(r.position))}</div>
    ${line('สังกัด', u(r.department, 'wide'), 'ติดต่อ', u(r.phone))}
    ${line('ขออนุญาตใช้รถยนต์ของโรงเรียนไปราชการที่', u(r.destination, 'wrap'))}
    ${line('เพื่อ', u(r.purpose, 'wrap'))}
    ${line('โดยเดินทางออกจากโรงเรียนในวันที่', u(long(r.startDate), 'c'), 'เวลา', u(time(r.startTime), 'c'))}
    ${line('และเดินทางกลับถึงโรงเรียนในวันที่', u(long(r.endDate), 'c'), 'เวลา', u(time(r.endTime), 'c'))}
    ${line('รูปแบบการเดินทาง คือ', u(r.trip, 'c'), 'และมีผู้ร่วมเดินทางไปราชการครั้งนี้ จำนวน', u(String(Number(r.teachers) + Number(r.students)), 'c'), 'คน รายละเอียด ดังนี้')}
    ${line('ครู จำนวน', u(r.teachers, 'c'), 'คน นักเรียนจำนวน', u(r.students, 'c'), 'คน ผู้ควบคุมรถ คือ', u(r.controller, 'wide'))}
    ${line('มีความประสงค์ใช้ยานพาหนะประเภท', u(r.vehicleType))}
    <p>ข้าพเจ้าฯ ได้รับอนุญาตไปราชการจากผู้อำนวยการโรงเรียนและแนบสำเนาบันทึกข้อความขออนุญาตไปราชการ และจะปฏิบัติตามระเบียบโรงเรียนบางพลีราษฎร์บำรุงว่าด้วยการควบคุมดูแลการใช้รถโรงเรียน พ.ศ. ๒๕๖๗</p>
    <p>จึงเรียนมาเพื่อโปรดพิจารณา</p>
    ${sign(r.signature, r.name, '', '', 'ผู้ขออนุญาต')}
    ${opinion('ความเห็นหัวหน้างานยานพาหนะ', 'เห็นควรพิจารณา<br>' + headText, head)}
    ${opinion('ความเห็นรองผู้อำนวยการกลุ่มการบริหารทั่วไป', 'เห็นควรพิจารณา<br>' + verdict(deputy, r.staffNote), deputy)}
    ${opinion('ความเห็นชอบของผู้อำนวยการโรงเรียน', verdict(director, r.staffNote), director)}
    <div class="foot">${r.approved ? '' : `<div class="draft">พิมพ์ก่อนอนุมัติครบ (สถานะ: ${esc(r.status)})</div>`}
      ${byStaff ? '' : '<div>หมายเหตุ หากต้องการเอกสารฉบับจริงให้ติดต่องานยานพาหนะ กลุ่มบริหารทั่วไป</div>'}</div>
    <div class="corner"><div class="qr">${qr(staffLink(r.no))}</div><b>${esc(r.no)}</b><span>เจ้าหน้าที่สแกนอัปเดตสถานะ</span></div>`;
}

function jobHtml(j) {
  const rows = [['คนขับ', j.driver], ['รถ', j.vehicle], ['งาน', j.opinion], ['ไปที่', j.destination], ['ออก', long(j.startDate) + ' เวลา ' + time(j.startTime)], ['กลับ', long(j.endDate) + ' เวลา ' + time(j.endTime)],
    ['ผู้โดยสาร', 'ครู ' + j.teachers + ' คน นักเรียน ' + j.students + ' คน'], ['ผู้ควบคุมรถ', j.controller], ['ผู้ขอ', j.name + ' โทร. ' + j.phone]];
  return `<div class="job"><div><h1>ใบสั่งงานพนักงานขับรถ</h1><p>อ้างอิงเลขที่ ${esc(j.no)}</p>
    <dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl></div>
    <div class="scan"><div class="qr">${qr(pageLink('driver.html', no, key))}</div><b>${esc(j.no)}</b><br>สแกนเพื่อรับงาน<br>เริ่มเดินทาง และปิดงาน</div></div>`;
}

$('#print').onclick = () => print();
call(isJob ? 'getJob' : 'getDocument', no, key).then((r) => {
  document.title = (isJob ? 'ใบสั่งงาน ' : 'บันทึกข้อความ ') + r.no.replace(/\//g, '-');
  $('#a4').innerHTML = isJob ? jobHtml(r) : documentHtml(r);
  $('#a4').hidden = false;
  // เอกสารรุ่นก่อนมี QR ที่เปิดหน้านี้ เครื่องที่เจ้าหน้าที่เข้าใช้งานไว้จึงมีทางไปหน้าอัปเดตสถานะ
  if (!isJob && localStorage.getItem('carbooking-staff')) $('#print').insertAdjacentHTML('afterend', `<a class="button" href="${esc(staffLink(r.no))}">อัปเดตสถานะ</a>`);
}, (e) => message(e.message, true));
