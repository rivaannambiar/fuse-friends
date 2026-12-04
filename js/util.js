// Fuse Friends — small helpers shared by every part of the game.
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const now = () => performance.now();
// the same numbers on every computer when they start from the same seed
export function hash(...args) { let h = 2166136261; for (const a of args) { const s = String(a); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= 0x9e37; } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
export const shuffle = (R, arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
/** make an element: el('div', 'class', child, 'text', …) */
export function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k); return e; }
export function button(text, fn, cls) { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), text); b.addEventListener('click', e => { e.stopPropagation(); fn(e); }); return b; }
export const save = (k, v) => { try { localStorage.setItem('fuse:' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
export const load = (k, d) => { try { const v = localStorage.getItem('fuse:' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
