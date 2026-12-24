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
  getLastRow() { return this.rows.length; }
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
      getDisplayValues: () => Array.from({ length: height }, (_, i) =>
        Array.from({ length: width }, (_, j) => (this.rows[row - 1 + i] || [])[j] || '')),
    };
    return range;
  }
}

function createApp({ existing, now = '2026-12-24T03:00:00Z', owner = 'owner@bp-school.ac.th' } = {}) {
  const app = { now: new Date(now).getTime(), visitor: owner, mail: [], mailDown: false, books: {}, props: {}, cache: {} };
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(app.now); }
    static now() { return app.now; }
  }
  if (existing) { app.books.mine = existing; app.props.SHEET_ID = 'mine'; }
  const user = (email) => ({ getEmail: () => email });
  const context = vm.createContext({
    Date: FakeDate,
    console: { log() {}, error() {} },
    Session: { getActiveUser: () => user(app.visitor), getEffectiveUser: () => user(owner) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => app.props[k] || null, setProperty: (k, v) => { app.props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (app.cache[k] && app.cache[k].until > app.now ? app.cache[k].v : null),
      put: (k, v, s) => { app.cache[k] = { v, until: app.now + s * 1000 }; },
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { sendEmail: (m) => { if (app.mailDown) throw new Error('quota'); app.mail.push(m); } },
    SpreadsheetApp: {
      flush() {},
      openById: (id) => app.books[id],
      create: () => (app.books.book = new Book()),
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      computeHmacSha256Signature: (t, k) => crypto.createHmac('sha256', k).update(t).digest(),
      base64EncodeWebSafe: (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      formatDate: (d, tz, f) => {
        const s = new Date(d.getTime() + 7 * 3600000).toISOString();
        if (tz !== 'Asia/Bangkok' || f !== 'yyyy-MM-dd HH:mm:ss') throw new Error('unexpected format');
        return s.slice(0, 10) + ' ' + s.slice(11, 19);
      },
    },
    HtmlService: {
      createHtmlOutputFromFile: (f) => ({ getContent: () => read(f + '.html') }),
      createTemplateFromFile: (f) => {
        const t = {};
        t.evaluate = () => {
          const html = read(f + '.html').replace(/<\?!=(.*?)\?>/g, (_, code) => vm.runInContext('(data) => (' + code + ')', context)(t.data));
          const out = { html, setTitle: () => out, addMetaTag: () => out };
          return out;
        };
        return t;
      },
    },
  });
  for (const f of ['Store.gs', 'Mail.gs', 'Code.gs']) vm.runInContext(read(f), context, { filename: f });

  // เรียกเหมือน google.script.run: ฟังก์ชันที่ลงท้ายด้วย _ เรียกไม่ได้ และข้อมูลผ่าน JSON
  app.run = (name, ...args) => {
    if (name.endsWith('_') || typeof context[name] !== 'function') throw new Error('not callable: ' + name);
    const out = context[name](...JSON.parse(JSON.stringify(args)));
    return out === undefined ? null : JSON.parse(JSON.stringify(out));
  };
  app.page = (parameter) => context.doGet({ parameter }).html;
  app.sheet = (name) => app.books.book.getSheetByName(name);
  app.publicFunctions = () => Object.keys(context).filter((k) => typeof context[k] === 'function' && k !== 'Date' && !k.endsWith('_'));
  app.token = (m) => decodeURIComponent(m.body.match(/\?edit=(\S+)/)[1]);

  app.run('setup');
  app.props.PUBLIC_URL = 'https://script.google.com/macros/s/TEST/exec';
  app.visitor = '';
  return app;
}

const booking = (extra) => ({
  email: 'teacher@bp-school.ac.th', name: 'ครู ทดสอบ', position: 'ครู', department: 'ภาษาไทย', phone: '081 000 0000',
  destination: 'ศูนย์ประชุม', purpose: 'ประชุม', startDate: '2026-12-28', startTime: '08:00', endDate: '2026-12-28', endTime: '16:00',
  trip: 'ไป-กลับ', teachers: '2', students: '10', controller: 'ครู ทดสอบ', vehicleType: 'รถตู้', policy: true, ...extra,
});

module.exports = { createApp, booking, Book };
