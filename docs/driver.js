const no = linkParams().get('no');
const key = linkParams().get('k');

const STAGES = {
  accept: ['รับงานนี้', ''],
  start: ['เริ่มเดินทาง', '<label>เลขไมล์ออก<input name="mileage" inputmode="numeric" maxlength="9" required></label>'],
  finish: ['ปิดงาน', `<label>เลขไมล์กลับ<input name="mileage" inputmode="numeric" maxlength="9" required></label>
    <label>หมายเหตุ เช่น ค่าน้ำมัน หรือสภาพรถ<textarea name="note" maxlength="500"></textarea></label>`],
};

function show(j) {
  const rows = [['ไปที่', j.destination], ['เพื่อ', j.purpose], ['ออก', thaiDate(j.startDate) + ' ' + j.startTime + ' น.'], ['กลับ', thaiDate(j.endDate) + ' ' + j.endTime + ' น.'],
    ['งาน', j.opinion], ['รถ', j.vehicle], ['คนขับ', j.driver], ['ผู้โดยสาร', 'ครู ' + j.teachers + ' นักเรียน ' + j.students], ['ผู้ควบคุมรถ', j.controller], ['ผู้ขอ', j.name + ' ' + j.phone]];
  if (j.mileageOut) rows.push(['เลขไมล์ออก', Number(j.mileageOut).toLocaleString()]);
  if (j.mileageIn) rows.push(['เลขไมล์กลับ', Number(j.mileageIn).toLocaleString() + ' (' + (j.mileageIn - j.mileageOut).toLocaleString() + ' กม.)']);
  const stage = STAGES[j.stage];
  $('#job').innerHTML = `<h1>เลขที่ ${esc(j.no)}</h1><p><span class="pill">${esc(j.stage === 'start' ? 'รับงานแล้ว รอเดินทาง' : j.status)}</span></p>
    <dl class="card">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
    ${stage ? `<form data-stage="${j.stage}">${stage[1]}<button class="primary big">${stage[0]}</button></form>`
      : j.stage === 'done' ? '<p>ปิดงานเรียบร้อยแล้ว ขอบคุณ</p>' : '<p>งานนี้ไม่ได้อยู่ระหว่างดำเนินการ กรุณาติดต่อเจ้าหน้าที่</p>'}`;
}

$('#job').onsubmit = (e) => {
  e.preventDefault();
  saving('กำลังบันทึก: ' + e.submitter.textContent, async () => {
    show(await call('reportJob', no, key, e.target.dataset.stage, readForm(e.target)));
    return 'บันทึกแล้ว';
  });
};
call('getJob', no, key).then(show, (e) => message(e.message, true));
