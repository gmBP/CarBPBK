// หน้าต่างดูไฟล์แนบ รูปและ PDF วาดในหน้าเว็บ ไม่บันทึกลงเครื่องและไม่เปิดสิทธิ์ไฟล์ใน Drive
const viewer = $('#viewer');
const sheet = $('#sheet');
const ZOOMS = 4; // ระดับขยาย ขนาดอยู่ใน app.css (.z0 ถึง .z3)
const showing = { names: [], load: null, at: 0, zoom: 0, turn: 0, file: null, pdf: null };
const fileBytes = (f) => Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));

/** names = ชื่อไฟล์ทั้งหมด, load(i) คืน { name, type, data (base64) } */
function openViewer(names, load, at) {
  Object.assign(showing, { names, load });
  viewer.showModal();
  showFile(at);
}

function clearSheet() {
  showing.turn++;
  showing.file = null;
  if (showing.pdf) showing.pdf.destroy();
  showing.pdf = null;
  sheet.innerHTML = '';
}

function zoom(to) {
  showing.zoom = to;
  sheet.className = 'z' + to;
  $('#zoomOut').disabled = to === 0;
  $('#zoomIn').disabled = to === ZOOMS - 1;
}

async function showFile(at) {
  clearSheet();
  const turn = showing.turn;
  showing.at = at;
  zoom(0);
  $('#fileName').textContent = showing.names[at];
  $('#fileCount').textContent = showing.names.length > 1 ? 'ไฟล์ ' + (at + 1) + ' จาก ' + showing.names.length : '';
  $('#filePrev').hidden = $('#fileNext').hidden = showing.names.length < 2;
  $('#filePrev').disabled = at === 0;
  $('#fileNext').disabled = at === showing.names.length - 1;
  $('#fileSave').disabled = true;
  sheet.innerHTML = '<p>กำลังเปิดไฟล์…</p>';
  let file;
  try { file = await showing.load(at); } catch (e) {
    if (turn === showing.turn) { viewer.close(); message(e.message, true); }
    return;
  }
  if (turn !== showing.turn) return; // ปิดหรือเปลี่ยนไฟล์ระหว่างโหลด
  showing.file = file;
  $('#fileSave').disabled = false;
  try {
    if (file.type === 'application/pdf') await showPdf(file, turn);
    else {
      const image = new Image();
      image.alt = file.name;
      image.src = 'data:' + file.type + ';base64,' + file.data;
      await image.decode();
      if (turn === showing.turn) sheet.replaceChildren(image);
    }
  } catch (e) {
    if (turn === showing.turn) sheet.innerHTML = '<p>แสดงไฟล์นี้ในหน้าเว็บไม่ได้ กรุณากด "ดาวน์โหลด" เพื่อเปิดในเครื่อง</p>';
  }
}

async function showPdf(file, turn) {
  // ไฟล์ใหญ่ โหลดเมื่อเปิด PDF ครั้งแรกเท่านั้น
  const pdfjs = await import('./pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = 'pdfjs/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({ data: fileBytes(file), isEvalSupported: false });
  if (turn !== showing.turn) return task.destroy();
  showing.pdf = task;
  const pdf = await task.promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const canvas = document.createElement('canvas');
    const { width, height } = page.getViewport({ scale: 1 });
    canvas.style.aspectRatio = width + '/' + height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'หน้า ' + n + ' จาก ' + pdf.numPages);
    pages.push([canvas, page]);
  }
  if (turn !== showing.turn) return;
  sheet.replaceChildren(...pages.map(([canvas]) => canvas));
  // วาดเฉพาะหน้าที่เลื่อนมาใกล้ เพื่อไม่ให้มือถือหน่วยความจำเต็ม
  const watch = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const [canvas, page] = pages.find(([c]) => c === e.target);
      if (!e.isIntersecting || turn !== showing.turn) continue;
      watch.unobserve(canvas);
      const viewport = page.getViewport({ scale: 1800 / page.getViewport({ scale: 1 }).width });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise.catch(() => {}); // ปิดหน้าต่างก่อนวาดเสร็จ
    }
  }, { root: sheet, rootMargin: '600px' });
  pages.forEach(([canvas]) => watch.observe(canvas));
}

$('#filePrev').onclick = () => showFile(showing.at - 1);
$('#fileNext').onclick = () => showFile(showing.at + 1);
$('#zoomOut').onclick = () => zoom(showing.zoom - 1);
$('#zoomIn').onclick = () => zoom(showing.zoom + 1);
$('#fileSave').onclick = () => download(showing.file.name, new Blob([fileBytes(showing.file)], { type: showing.file.type }));
$('#fileClose').onclick = () => viewer.close();
viewer.onclose = clearSheet;
