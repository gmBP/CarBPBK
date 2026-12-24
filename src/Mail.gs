// อีเมลทั้งหมดส่งด้วย MailApp จากบัญชีที่ deploy ระบบ

const SITE_URL = 'https://gmbp.github.io/CarBPBK/';
const SENDER = 'ระบบขอใช้รถโรงเรียน';

function esc_(s) {
  return String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
}

function thaiDate_(iso) {
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + months[m - 1] + ' ' + (y + 543);
}

/** คืนค่า true ถ้าส่งได้ ข้อมูลถูกบันทึกไปแล้วก่อนส่ง ดังนั้นอีเมลพลาดต้องไม่ทำให้การบันทึกล้ม */
function send_(to, subject, heading, r, detail, note, link) {
  const rows = [
    ['เลขที่', r.no], ['สถานะ', r.status], ['ไปราชการที่', r.destination],
    ['ออกเดินทาง', thaiDate_(r.startDate) + ' ' + r.startTime + ' น.'],
    ['กลับถึง', thaiDate_(r.endDate) + ' ' + r.endTime + ' น.'],
  ];
  if (r.vehicle) rows.push(['รถ', r.vehicle]);
  if (r.driver) rows.push(['พนักงานขับรถ', r.driver]);
  if (r.staffNote) rows.push(['หมายเหตุ', r.staffNote]);
  const text = [heading, ''].concat(rows.map((x) => x[0] + ': ' + x[1]), detail ? ['', detail] : [], link ? ['', 'เปิดเอกสาร บท.04: ' + link] : [], ['', note]);
  const html = '<div style="font-family:Sarabun,Tahoma,sans-serif;font-size:16px;color:#17191e;max-width:560px">'
    + '<h2 style="font-size:20px">' + esc_(heading) + '</h2><table cellpadding="4">'
    + rows.map((x) => '<tr><td style="color:#5b6270;vertical-align:top;white-space:nowrap">' + esc_(x[0]) + '</td><td>' + esc_(x[1]) + '</td></tr>').join('')
    + '</table>'
    + (detail ? '<p style="white-space:pre-line">' + esc_(detail) + '</p>' : '')
    + (link ? '<p><a href="' + esc_(link) + '">เปิดเอกสาร บท.04 (พิมพ์หรือบันทึกเป็น PDF ได้)</a></p>' : '')
    + '<p style="color:#5b6270;font-size:14px">' + esc_(note) + '</p>'
    + '</div>';
  try {
    MailApp.sendEmail({ to: to, subject: subject, body: text.join('\n'), htmlBody: html, name: SENDER });
    return true;
  } catch (e) {
    console.error('ส่งอีเมลไม่สำเร็จ ' + r.no + ': ' + e.message);
    return false;
  }
}

/** อีเมลถึงผู้ขอเป็นการแจ้งเตือนเท่านั้น เมื่ออนุมัติครบมีลิงก์เปิดดูเอกสาร แต่แก้ไขข้อมูลต้องผ่านเจ้าหน้าที่ */
function mailRequester_(r, subject, heading, detail) {
  return send_(r.email, subject + ' เลขที่ ' + r.no, heading, r, detail,
    'หากข้อมูลไม่ถูกต้องหรือต้องการยกเลิก กรุณาติดต่อเจ้าหน้าที่งานยานพาหนะ ดูสถานะได้ที่ ' + SITE_URL,
    STEPS_DONE[r.status] >= 4 ? pageLink_('doc.html', r, docKey_(r)) : '');
}

function mailStaff_(r, subject, heading) {
  const to = editors_().join(',');
  return to ? send_(to, subject + ' เลขที่ ' + r.no, heading, r, '', 'จัดการคำขอได้ที่ ' + SITE_URL + 'staff.html') : false;
}
