const slides = [...document.querySelectorAll('.slide')];
const bar = document.querySelector('#bar');
const [count, prev, next, print] = ['count', 'prev', 'next', 'print'].map((id) => document.getElementById(id));
let at = 0;

// ที่อยู่ของแต่ละหน้าคือ #id จึงส่งลิงก์ไปหน้าที่ต้องการได้ เช่น manual/#s-assign
function show() {
  at = Math.max(0, slides.findIndex((s) => '#' + s.id === location.hash));
  slides.forEach((s, i) => s.classList.toggle('on', i === at));
  slides[at].scrollTop = 0;
  scrollTo(0, 0);
  count.textContent = (at + 1) + ' / ' + slides.length;
  prev.disabled = at === 0;
  next.disabled = at === slides.length - 1;
  bar.querySelectorAll('[data-go]').forEach((a) => a.classList.toggle('on', a.dataset.go === slides[at].dataset.part));
}
const go = (by) => { const s = slides[at + by]; if (s) location.hash = s.id; };

prev.onclick = () => go(-1);
next.onclick = () => go(1);
print.onclick = async () => {
  // รูปโหลดเมื่อใกล้เห็นเท่านั้น ต้องโหลดให้ครบก่อนพิมพ์
  await Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}); }));
  window.print();
};
addEventListener('hashchange', show);
addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
  if (e.key === 'Home') location.hash = slides[0].id;
  if (e.key === 'End') location.hash = slides.at(-1).id;
});
let touch = null;
addEventListener('touchstart', (e) => { touch = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
addEventListener('touchend', (e) => {
  if (!touch) return;
  const dx = e.changedTouches[0].clientX - touch.clientX;
  const dy = e.changedTouches[0].clientY - touch.clientY;
  if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
}, { passive: true });

document.documentElement.classList.add('js');
bar.hidden = false;
show();
