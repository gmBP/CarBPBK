// อีเมลทั้งหมดส่งด้วย MailApp จากบัญชีที่ deploy ระบบ

const LINK_DAYS = 7;

function publicUrl_() {
  const url = PropertiesService.getScriptProperties().getProperty('PUBLIC_URL');
  if (!url) throw new Error('ยังไม่ได้ตั้งค่า PUBLIC_URL');
  return url;
}

function sign_(text) {
  const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret) throw new Error('ยังไม่ได้ตั้งค่าระบบ ให้เจ้าของระบบรันฟังก์ชัน setup ก่อน');
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret)).replace(/=+$/, '');
}

/** รหัสในลิงก์แก้ไข = เลขที่.วันหมดอายุ.ลายเซ็น  ลายเซ็นผูกกับอีเมลในคำขอ ถ้าเจ้าหน้าที่เปลี่ยนอีเมล ลิงก์เดิมใช้ไม่ได้ทันที */
function makeToken_(r) {
  const expires = Date.now() + LINK_DAYS * 86400000;
  return [r.no.replace('/', '-'), expires, sign_([r.no, r.email, expires].join('|'))].join('.');
}

function requestFromToken_(token) {
  const bad = 'ลิงก์นี้ใช้ไม่ได้หรือหมดอายุแล้ว กรุณาขอลิงก์ใหม่จากหน้าคำขอของฉัน';
  const [id, expires, signature] = String(token || '').split('.');
  if (!signature || !(Number(expires) > Date.now())) throw new Error(bad);
  const no = id.replace('-', '/');
  const r = allRequests_().find((x) => x.no === no);
  if (!r || sign_([r.no, r.email, expires].join('|')) !== signature) throw new Error(bad);
  return r;
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
}

function thaiDate_(iso) {
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const [y, m, d] = iso.split('-').map(Number);
  return d + ' ' + months[m - 1] + ' ' + (y + 543);
}

/** คืนค่า true ถ้าส่งได้ ข้อมูลถูกบันทึกไปแล้วก่อนส่ง ดังนั้นอีเมลพลาดต้องไม่ทำให้การบันทึกล้ม */
function send_(to, subject, heading, r, options) {
  const o = options || {};
  const rows = [
    ['เลขที่', r.no], ['สถานะ', r.status], ['ไปราชการที่', r.destination],
    ['ออกเดินทาง', thaiDate_(r.startDate) + ' ' + r.startTime + ' น.'],
    ['กลับถึง', thaiDate_(r.endDate) + ' ' + r.endTime + ' น.'],
  ];
  if (r.vehicle) rows.push(['รถ', r.vehicle]);
  if (r.driver) rows.push(['พนักงานขับรถ', r.driver]);
  if (r.staffNote) rows.push(['หมายเหตุ', r.staffNote]);
  const text = [heading, ''].concat(rows.map((x) => x[0] + ': ' + x[1]), o.detail ? ['', o.detail] : [], o.url ? ['', o.button + ': ' + o.url] : [], o.note ? ['', o.note] : []);
  const html = '<div style="font-family:Sarabun,Tahoma,sans-serif;font-size:16px;color:#17191e;max-width:560px">'
    + '<h2 style="font-size:20px">' + esc_(heading) + '</h2><table cellpadding="4">'
    + rows.map((x) => '<tr><td style="color:#5b6270;vertical-align:top;white-space:nowrap">' + esc_(x[0]) + '</td><td>' + esc_(x[1]) + '</td></tr>').join('')
    + '</table>'
    + (o.detail ? '<p style="white-space:pre-line">' + esc_(o.detail) + '</p>' : '')
    + (o.url ? '<p><a href="' + esc_(o.url) + '" style="display:inline-block;background:#1f45c9;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">' + esc_(o.button) + '</a></p>' : '')
    + (o.note ? '<p style="color:#5b6270;font-size:14px">' + esc_(o.note) + '</p>' : '')
    + '</div>';
  try {
    MailApp.sendEmail({ to: to, subject: subject, body: text.join('\n'), htmlBody: html, name: 'ระบบขอใช้รถโรงเรียน' });
    return true;
  } catch (e) {
    console.error('ส่งอีเมลไม่สำเร็จ ' + r.no + ': ' + e.message);
    return false;
  }
}

/** อีเมลถึงผู้ขอ แนบลิงก์แก้ไข/ยกเลิกให้เมื่อสถานะยังทำได้ */
function mailRequester_(r, subject, heading, detail) {
  const can = permissions_(r);
  const linked = can.edit || can.cancel;
  return send_(r.email, subject + ' เลขที่ ' + r.no, heading, r, {
    detail: detail,
    url: linked ? publicUrl_() + '?edit=' + encodeURIComponent(makeToken_(r)) : '',
    button: can.edit ? 'แก้ไขหรือยกเลิกคำขอ' : 'ยกเลิกคำขอ',
    note: linked ? 'ลิงก์นี้ใช้ได้ ' + LINK_DAYS + ' วัน ผู้ที่มีลิงก์แก้ไขคำขอนี้ได้ กรุณาอย่าส่งต่ออีเมลนี้' : '',
  });
}

function mailStaff_(r, subject, heading, detail) {
  const to = staff_().map((s) => s.email).join(',');
  return to ? send_(to, subject + ' เลขที่ ' + r.no, heading, r, { detail: detail }) : false;
}
