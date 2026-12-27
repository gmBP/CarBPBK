// จำลองบริการของ Apps Script เท่าที่ระบบใช้ เพื่อทดสอบโค้ดใน src/ โดยไม่ต้อง deploy
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const SRC = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');

class Book {
  constructor() { this.sheets = {}; }
  getId() { return 'book'; }
  getUrl() { return 'url'; }
  getSheetByName(n) { return this.sheets[n] || null; }
  insertSheet(n) { return (this.sheets[n] = new Sheet()); }
}

class Sheet {
  constructor() { this.rows = []; this.max = 1000; }
  getLastRow() { return this.rows.findLastIndex((r) => r.some(Boolean)) + 1; }
  getMaxRows() { return this.max; }
  insertRowAfter() { this.max += 1; }
  setFrozenRows() {}
  getRange(row, col, height, width) {
    if (row + height - 1 > this.max) throw new Error('range out of bounds');
    let text = false;
    const range = {
      setNumberFormat: (f) => { text = f === '@'; return range; },
      setFontWeight: () => range,
      setValues: (values) => {
        values.forEach((v, i) => {
          if (v.length !== width) throw new Error('width mismatch');
          v.forEach((x) => {
            if (x.startsWith('=')) throw new Error('formula written: ' + x);
            if (!text) throw new Error('value could be auto-converted: ' + x);
          });
          this.rows[row - 1 + i] = v.slice();
        });
        return range;
      },
      clearContent: () => { for (let i = 0; i < height; i++) this.rows[row - 1 + i] = []; return range; },
      getDisplayValues: () => Array.from({ length: height }, (_, i) =>
        Array.from({ length: width }, (_, j) => (this.rows[row - 1 + i] || [])[j] || '')),
    };
    return range;
  }
}

function createApp({ existing, now = '2026-12-24T03:00:00Z', owner = 'owner@bp-school.ac.th', reverse = false } = {}) {
  const app = { now: new Date(now).getTime(), mail: [], mailDown: false, books: {}, props: {}, cache: {}, files: {} };
  const driveFile = (id) => ({ getId: () => id, getBlob: () => app.files[id], setTrashed: () => { delete app.files[id]; } });
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(app.now); }
    static now() { return app.now; }
  }
  if (existing) { app.books.mine = existing; app.props.SHEET_ID = 'mine'; }
  const context = vm.createContext({
    Date: FakeDate,
    console: { log() {}, error() {} },
    Session: { getEffectiveUser: () => ({ getEmail: () => owner }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => app.props[k] || null, setProperty: (k, v) => { app.props[k] = v; }, deleteProperty: (k) => { delete app.props[k]; } }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (app.cache[k] && app.cache[k].until > app.now ? app.cache[k].v : null),
      put: (k, v, s) => { app.cache[k] = { v, until: app.now + s * 1000 }; },
      remove: (k) => { delete app.cache[k]; },
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { sendEmail: (m) => { if (app.mailDown) throw new Error('quota'); app.mail.push(m); } },
    SpreadsheetApp: {
      flush() {},
      openById: (id) => app.books[id],
      create: () => (app.books.book = new Book()),
    },
    DriveApp: {
      createFolder: () => ({ getId: () => 'folder' }),
      getFolderById: (id) => {
        if (id !== 'folder') throw new Error('no folder');
        return { createFile: (blob) => { const f = crypto.randomUUID(); app.files[f] = blob; return driveFile(f); } };
      },
      getFileById: driveFile,
    },
    Utilities: {
      base64Decode: (s) => [...Buffer.from(s, 'base64')],
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (bytes, type, name) => ({ getBytes: () => bytes, getContentType: () => type, getName: () => name }),
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (t, k) => crypto.createHmac('sha256', k).update(t).digest(),
      base64EncodeWebSafe: (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      formatDate: (d, tz, f) => {
        const s = new Date(d.getTime() + 7 * 3600000).toISOString();
        if (tz !== 'Asia/Bangkok' || f !== 'yyyy-MM-dd HH:mm:ss') throw new Error('unexpected format');
        return s.slice(0, 10) + ' ' + s.slice(11, 19);
      },
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => { const out = { text, setMimeType: () => out }; return out; },
    },
  });
  // ลำดับไฟล์ใน Apps Script ขึ้นกับหน้าแก้ไข โค้ดต้องใช้ได้ทุกลำดับ
  const sources = fs.readdirSync(SRC).filter((f) => f.endsWith('.gs')).sort();
  for (const f of reverse ? sources.reverse() : sources) vm.runInContext(read(f), context, { filename: f });

  // เรียกเหมือนหน้าเว็บ: ส่งข้อความ JSON เข้า doPost แล้วอ่าน JSON กลับ
  app.post = (body) => JSON.parse(context.doPost({ postData: { contents: body } }).text);
  app.run = (action, ...args) => {
    const out = app.post(JSON.stringify({ action, args }));
    if (out.error) throw Object.assign(new Error(out.error), { signIn: out.signIn });
    return out.data;
  };
  /** แก้คำขอผ่านคำสั่งเจ้าหน้าที่ เหมือนกดบันทึกในหน้าเว็บ */
  app.save = (token, no, changes) => app.run('staffSave', token, no, { ...app.run('staffLoad', token).requests.find((r) => r.no === no), ...changes });
  app.sheet = (name) => app.books.book.getSheetByName(name);
  app.code = () => app.mail.at(-1).body.match(/\d{8}/)[0];
  /** token ของผู้ขอที่ยืนยันอีเมลแล้ว โดยไม่ผ่านการส่งรหัส */
  app.user = (email = 'teacher@bp-school.ac.th') => context.newUserSession_(email).token;
  app.submit = (input) => app.run('submitRequest', app.user(input.email), input);
  app.signIn = (email = owner) => app.run('staffVerifyCode', app.run('staffRequestCode', email), app.code()).token;

  context.setup();
  return app;
}

const booking = (extra) => ({
  email: 'teacher@bp-school.ac.th', name: 'ครู ทดสอบ', position: 'ครู', department: 'ภาษาไทย', phone: '081 000 0000',
  destination: 'ศูนย์ประชุม', purpose: 'ประชุม', startDate: '2026-12-28', startTime: '08:00', endDate: '2026-12-28', endTime: '16:00',
  trip: 'ไป-กลับ', teachers: '2', students: '10', controller: 'ครู ทดสอบ', vehicleType: 'รถตู้', needDriver: 'ต้องการ', policy: true, ...extra,
});

module.exports = { createApp, booking, Book };
