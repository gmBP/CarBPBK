// หน้าคนขับ เปิดจาก QR บนใบสั่งงาน ใครมีใบสั่งงานถือว่าเป็นคนขับของงานนั้น

function getJob_(no, key) {
  const r = requestByKey_(no, key, jobKey_);
  const o = {};
  ['no', 'status', 'destination', 'purpose', 'startDate', 'startTime', 'endDate', 'endTime', 'trip', 'teachers', 'students',
    'controller', 'name', 'phone', 'vehicle', 'driver', 'opinion', 'acceptedAt', 'mileageOut', 'mileageIn', 'driverNote']
    .forEach((k) => { o[k] = r[k]; });
  o.stage = r.status === STATUS.APPROVED ? (r.acceptedAt ? 'start' : 'accept')
    : r.status === STATUS.TRAVELLING ? 'finish' : r.status === STATUS.DONE ? 'done' : 'closed';
  return o;
}

function reportJob_(no, key, stage, input) {
  const next = {};
  let heading, r;
  withLock_(() => {
    r = requestByKey_(no, key, jobKey_);
    // กันกดซ้ำหรือเปิดหน้าค้างไว้: ขั้นที่ส่งมาต้องตรงกับขั้นปัจจุบัน
    if (['accept', 'start', 'finish'].indexOf(stage) < 0 || getJob_(no, key).stage !== stage) {
      throw userError_('สถานะงานเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่');
    }
    if (stage === 'accept') {
      next.acceptedAt = now_();
      heading = 'คนขับรับงานแล้ว';
    } else if (stage === 'start') {
      next.mileageOut = mileage_(input.mileage, LABEL.mileageOut);
      if (!next.mileageOut) throw userError_('กรุณากรอก' + LABEL.mileageOut);
      next.status = STATUS.TRAVELLING;
      heading = 'รถออกเดินทางแล้ว';
    } else {
      next.mileageIn = mileage_(input.mileage, LABEL.mileageIn);
      if (!next.mileageIn) throw userError_('กรุณากรอก' + LABEL.mileageIn);
      checkMileage_({ mileageOut: r.mileageOut, mileageIn: next.mileageIn });
      next.driverNote = text_(input.note, LABEL.driverNote, 500);
      next.status = STATUS.DONE;
      heading = 'คนขับปิดงานแล้ว';
    }
    applyChanges_(r, next, r.updatedAt, 'คนขับ: ' + r.driver);
  });
  mailRequester_(r, heading, heading);
  if (stage === 'finish') {
    mailStaff_(r, heading, heading + ' ระยะทาง ' + (Number(r.mileageIn) - Number(r.mileageOut)) + ' กม.' + (r.driverNote ? ' หมายเหตุ: ' + r.driverNote : ''));
  }
  return getJob_(no, key);
}
