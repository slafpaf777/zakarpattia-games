// Screenshot DETERRENTS (true prevention is impossible on the web / in Telegram's in-app browser):
//  - blur + pause when the page loses visibility/focus (app switcher, Control Center, notification shade)
//  - no long-press callout, text selection, context menu, drag
//  - nickname watermark over the canvas so leaked screenshots are attributable
export function initAntiShot({ onHide }) {
  const hide = () => { document.body.classList.add('privacy'); onHide && onHide(); };
  const show = () => document.body.classList.remove('privacy');
  document.addEventListener('visibilitychange', () => (document.hidden ? hide() : show()));
  window.addEventListener('blur', hide); window.addEventListener('focus', show);
  window.addEventListener('pagehide', hide);
  for (const ev of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'copy']) document.addEventListener(ev, e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });
  // desktop: PrintScreen key -> momentary blur (cannot block OS screenshots)
  window.addEventListener('keyup', e => { if (e.key === 'PrintScreen') { hide(); setTimeout(show, 1500); try { navigator.clipboard.writeText(''); } catch {} } });
}
export function setWatermark(text) {
  const el = document.getElementById('watermark');
  const line = (text + '     ').repeat(14);
  el.textContent = Array.from({ length: 40 }, (_, i) => (i % 2 ? '        ' : '') + line).join('\n');
}
