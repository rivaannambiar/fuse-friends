// Fuse Friends — everything on screen that isn't 3D: lobby, HUD, toasts, effects, manual, menus.
import { el, button } from './util.js';
const $ = id => document.getElementById(id);
let layer, toasts, lobbyEl = null, modalEl = null;
export const EMOTES = [['👋', 'wave'], ['🎉', 'cheer'], ['💃', 'dance'], ['😱', 'scared'], ['👍', 'yes'], ['👎', 'no'], ['❓', 'what'], ['😂', 'laugh']];

export const UI = {
  init() {
    layer = el('div', 'layer'); document.body.append(layer);
    toasts = el('div', 'toasts'); document.body.append(toasts);
    this.tl = el('div', 'hud-tl readable'); this.tr = el('div', 'hud-tr'); this.bl = el('div', 'hud-bl');
    this.cross = el('div', 'cross'); this.handEl = el('div', 'hand'); this.hintEl = el('div', 'hint'); this.hintEl.style.display = 'none';
    document.body.append(this.tl, this.tr, this.bl, this.cross, this.handEl, this.hintEl);
    this.fxEl = el('div', 'fx'); document.body.append(this.fxEl);
  },
  toast(text, secs, plain) { const t = el('div', 'toast' + (plain ? '' : ' readable'), text); toasts.append(t); setTimeout(() => t.remove(), (secs || 3) * 1000); while (toasts.children.length > 4) toasts.firstChild.remove(); },
  banner(text, secs) { const b = el('div', 'banner readable', text); document.body.append(b); setTimeout(() => b.remove(), (secs || 2) * 1000); },
  redFlash() { const f = el('div', 'redflash'); document.body.append(f); setTimeout(() => f.remove(), 650); },
  boomFlash() { const f = el('div', 'boomflash'); document.body.append(f); setTimeout(() => f.remove(), 1700); },
  /** screen effects for hazards */
  fx(kind, secs) {
    const f = this.fxEl, looks = { dark: ['#000', 0.9, ''], frost: ['radial-gradient(circle,#ffffff22 15%,#e8f6fff2 72%)', 1, 'blur(12px)'], flash: ['#fff', 1, ''], splash: ['linear-gradient(#2f8fd8ee,#1d5fa8f5)', 1, ''] };
    const [bg, op, bf] = looks[kind] || looks.dark;
    f.style.background = bg; f.style.backdropFilter = bf; f.style.opacity = String(op);
    clearTimeout(this.fxT); clearTimeout(this.fxT2);
    if (kind === 'flash') this.fxT2 = setTimeout(() => { f.style.background = '#000'; f.style.opacity = '0.75'; }, 150);
    this.fxT = setTimeout(() => { f.style.opacity = '0'; }, (secs || 3) * 1000);
  },
  noise(secs) { const b = el('div', 'noise', '📢 It\'s too loud to hear anyone!'); document.body.append(b); setTimeout(() => b.remove(), secs * 1000); },
  countdown(text) {
    if (!text) { if (this.countEl) { this.countEl.remove(); this.countEl = null; } return; }
    if (!this.countEl) { this.countEl = el('div', 'count'); document.body.append(this.countEl); }
    if (this.countEl.textContent !== text) this.countEl.textContent = text;
  },
  hud(o) {
    const key = JSON.stringify(o); if (key === this.hudKey) return; this.hudKey = key;
    this.tl.innerHTML = ''; this.tr.innerHTML = ''; this.bl.innerHTML = '';
    if (o.world) this.tl.append(el('div', 'pill', o.world));
    if (o.bomb) this.tl.append(el('div', 'pill', o.bomb));
    if (o.code) this.tr.append(el('div', 'pill', '🔑 ' + o.code));
    const full = button('⛶', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }, 'small'); full.title = 'Full screen'; this.tr.append(full);
    if (o.role) { const rb = el('div', 'rolebadge', el('i', '', o.role.icon), o.role.name); rb.style.boxShadow = `inset 0 0 0 3px ${o.role.color}`; this.bl.append(rb); }
    if (o.mic) { this.micEl = el('div', 'mic', o.mic === 'muted' ? '🤐' : '🎙️'); this.micEl.title = o.mic === 'muted' ? 'Your role can\'t talk' : o.mic === 'none' ? 'No microphone' : 'Hold V to talk'; if (o.mic === 'muted' || o.mic === 'none') this.micEl.classList.add('off'); this.bl.append(this.micEl); } else this.micEl = null;
  },
  talking(on) { if (this.micEl) this.micEl.classList.toggle('on', !!on); },
  hint(text) { this.hintEl.style.display = text ? '' : 'none'; if (text && this.hintEl.textContent !== text) this.hintEl.textContent = text; },
  hand(sym) { if (this.handEl.textContent !== sym) this.handEl.textContent = sym; },
  showCross(on) { this.cross.style.display = on ? '' : 'none'; if (!on) this.hand(''); },
  /** name tags and emote bubbles that follow players around */
  tag(id) { this.tags = this.tags || new Map(); let t = this.tags.get(id); if (!t) { t = { name: el('div', 'tag readable'), emo: null }; document.body.append(t.name); this.tags.set(id, t); } return t; },
  dropTag(id) { const t = this.tags && this.tags.get(id); if (!t) return; t.name.remove(); if (t.emo) t.emo.remove(); this.tags.delete(id); },
  emote(id, emoji) { const t = this.tag(id); if (t.emo) t.emo.remove(); t.emo = el('div', 'emo', emoji); document.body.append(t.emo); t.emoUntil = performance.now() + 3000; },
  myEmote(emoji) { const b = el('div', 'emo', emoji); b.style.left = '50%'; b.style.top = '78%'; document.body.append(b); setTimeout(() => b.remove(), 2500); },
  /* ---------------- pop-up screens ---------------- */
  modalOpen() { return !!modalEl; },
  closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } },
  wheel(onPick) {
    this.closeModal(); const w = el('div', 'wheel'), r = el('div', 'r');
    EMOTES.forEach(([e, name], i) => { const a = i / EMOTES.length * Math.PI * 2 - Math.PI / 2; const b = el('button', '', e); b.style.left = (50 + Math.cos(a) * 37) + '%'; b.style.top = (50 + Math.sin(a) * 37) + '%'; b.title = name; b.addEventListener('click', ev => { ev.stopPropagation(); this.closeModal(); onPick(e, name); }); r.append(b); });
    r.append(el('div', 'c', 'Emotes')); w.append(r); w.addEventListener('click', () => this.closeModal()); document.body.append(w); modalEl = w;
  },
  manual(pages) {
    this.closeModal(); let i = 0;
    const box = el('div', 'manual'), book = el('div', 'book'), pg = el('div', 'pg readable'), lab = el('span');
    const show = () => { pg.innerHTML = pages[i]; pg.scrollTop = 0; lab.textContent = `Page ${i + 1} of ${pages.length}`; };
    const go = d => { i = Math.max(0, Math.min(pages.length - 1, i + d)); show(); };
    book.append(pg, el('div', 'nav', button('← Back', () => go(-1), 'small'), lab, button('Next →', () => go(1), 'small'), button('✕ Close', () => this.closeModal(), 'small go')));
    box.append(book); box.addEventListener('pointerdown', e => { if (e.target === box) this.closeModal(); });
    document.body.append(box); modalEl = box; modalEl.turn = go; show();
  },
  turnPage(d) { if (modalEl && modalEl.turn) modalEl.turn(d); },
  pause(o) {
    this.closeModal(); const m = el('div', 'menu'), c = el('div', 'card');
    const range = (val, min, max, step, fn) => { const r = el('input'); r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = val; r.addEventListener('input', () => fn(+r.value)); return r; };
    const cb = el('select', 'txt'); for (const [v, t] of [['', 'Off'], ['protan', 'Red-weak'], ['deutan', 'Green-weak']]) { const op = el('option', '', t); op.value = v; cb.append(op); } cb.value = o.cb || ''; cb.addEventListener('change', () => o.onCB(cb.value));
    c.append(el('h2', '', 'Paused'), button('▶ Keep playing', () => { this.closeModal(); o.onResume(); }, 'go'),
      el('div', 'set', '🔊 Volume', range(o.volume, 0, 1.5, 0.05, o.onVolume)),
      el('div', 'set', '🖱️ Look speed', range(o.sens, 0.3, 3, 0.1, o.onSens)),
      el('div', 'set', '🎨 Colour-blind', cb),
      button('🚪 Leave the room', () => { this.closeModal(); o.onLeave(); }, 'pink'));
    m.append(c); document.body.append(m); modalEl = m;
  },
  result(o) {
    this.closeModal(); const m = el('div', 'menu'), c = el('div', 'card result ' + (o.win ? 'win' : 'lose'));
    c.append(el('h2', '', o.win ? '🎉 DEFUSED!' : '💥 KABOOM!'), el('p', 'readable', o.text || ''));
    for (const [t, fn, cls] of o.buttons) c.append(button(t, () => { fn(); }, cls));
    m.append(c); document.body.append(m); modalEl = m;
  },
  /* ---------------- the lobby ---------------- */
  lobby(draw) { if (!lobbyEl) { lobbyEl = el('div', 'lobby'); document.body.append(lobbyEl); } lobbyEl.innerHTML = ''; const card = el('div', 'card'); lobbyEl.append(card); draw(card); },
  closeLobby() { if (lobbyEl) { lobbyEl.remove(); lobbyEl = null; } },
  lobbyOpen() { return !!lobbyEl; },
  title(card, sub) { const h = el('h1'); h.innerHTML = 'FUSE <span>FRIENDS</span>'; card.append(h, el('div', 'sub', sub)); }
};
export { $ };
