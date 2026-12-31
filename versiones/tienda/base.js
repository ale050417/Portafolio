import { formulario, registrarVisita } from '/versiones/comun/sitio.js';
export const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
export const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches, tactil = matchMedia('(pointer: coarse)').matches;
export const pausa = ms => new Promise(r => setTimeout(r, ms)), corta = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), entre = (a, b, t) => a + (b - a) * t, tramo = (p, a, b) => corta((p - a) / (b - a)), suave = t => t * t * (3 - 2 * t);
export const crea = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const raiz = document.documentElement, acostado = matchMedia('(orientation: landscape) and (max-height: 520px)');
export const llano = quieto || acostado.matches, angosto = matchMedia('(max-width: 900px)').matches; raiz.classList.toggle('llano', llano); if (location.hash.length > 1) raiz.classList.add('salta'); acostado.addEventListener('change', () => location.reload()); // llano: sin tramos fijos, todo uno debajo del otro

/* galería: el abanico gira y el color del proyecto se abre en círculo */
const gal = $('.gal'), tels = $$('.tl', gal), fichas = $$('.ficha', gal), base = $('.base', gal), ola = $('.ola', gal), n = tels.length;
let i = -1, onda = null, x0 = null; export const color = () => tels[i].dataset.c;
export function ver(k, seco) { // seco: cambia el color de una, sin la onda (para cuando la galería todavía no se ve)
  k = (k + n) % n; if (k === i) return; const primero = i < 0; i = k;
  tels.forEach((t, j) => {
    const a = (j - i + n) % n, d = a > n / 2 ? a - n : a, l = Math.abs(d); t.style.setProperty('--d', d); t.style.setProperty('--l', l);
    t.style.transform = `rotate(${d * 13}deg) scale(${d ? .9 : 1})`; t.style.zIndex = 9 - l; t.style.opacity = l > 1 ? .7 : 1; t.tabIndex = l ? -1 : 0;
  });
  fichas.forEach((f, j) => f.classList.toggle('ve', j === i)); const c = color(); raiz.style.setProperty('--gc', c); dispatchEvent(new CustomEvent('proyecto', { detail: { i, c } }));
  if (onda) { onda.cancel(); base.style.backgroundColor = ola.style.backgroundColor; onda = null; }
  if (primero || quieto || seco) { base.style.backgroundColor = c; ola.style.visibility = 'hidden'; return; }
  ola.style.backgroundColor = c; ola.style.visibility = 'visible'; onda = ola.animate([{ clipPath: 'circle(0% at 50% 36%)' }, { clipPath: 'circle(110% at 50% 36%)' }], { duration: 850, easing: 'cubic-bezier(.5,0,.2,1)' });
  onda.onfinish = () => { base.style.backgroundColor = c; ola.style.visibility = 'hidden'; onda = null; };
}
tels.forEach((t, j) => t.onclick = () => ver(j)); $('.ant', gal).onclick = () => ver(i - 1); $('.sig', gal).onclick = () => ver(i + 1);
$('.tels', gal).addEventListener('pointerdown', e => x0 = e.clientX); addEventListener('pointerup', e => { if (x0 === null) return; const d = e.clientX - x0; x0 = null; if (!gal.dataset.arrastre && Math.abs(d) > 45) ver(i - Math.sign(d)); }); addEventListener('pointercancel', () => x0 = null); // con data-arrastre la página decide qué hace el arrastre
let galVista = false; addEventListener('keydown', e => { if (!galVista || e.target.closest('input, textarea')) return; if (e.key === 'ArrowRight') ver(i + 1); if (e.key === 'ArrowLeft') ver(i - 1); }); ver(0);

/* scroll: cada idea registra qué tramo sigue; las medidas se toman una sola vez y no en cada cuadro */
const R = []; let vh = 1, pide = 0; const S = $$('main [data-tono]').map(e => ({ e }));
export const alto = () => vh;
export function sigue(el, fn, modo = 'fijo') { const o = { el, fn, modo, p: -9 }; R.push(o); mideUno(o); corre(); return o; }
const mideUno = o => { const r = o.el.getBoundingClientRect(); o.y = r.top + scrollY; o.h = r.height; };
function mide() { vh = innerHeight - (parseFloat(getComputedStyle(raiz).getPropertyValue('--pie')) || 0); R.forEach(o => { mideUno(o); o.p = -9; }); S.forEach(o => { const r = o.e.getBoundingClientRect(); o.y = r.top + scrollY; o.h = r.height; }); corre(); }
function corre() { if (!pide) pide = requestAnimationFrame(cuadro); }
let propio = '', y0 = 0, baja = false, c0 = '#fff'; export const tono = v => { if (v !== propio) { propio = v; corre(); } }; // para tramos que cambian de color solos: 'claro', 'azul' o 'color'
function cuadro() {
  pide = 0; const y = scrollY;
  for (const o of R) { const p = o.modo === 'fijo' ? (y - o.y) / Math.max(1, o.h - vh) : (y + vh - o.y) / (o.h + vh), c = corta(p); if (c !== o.p) { o.p = c; o.fn(c); } }
  let t = 'claro'; for (const s of S) if (s.y <= y + 36 && s.y + s.h > y + 36) t = s.e.dataset.tono; if (t === 'propio') t = propio || 'claro';
  if (Math.abs(y - y0) > 5) { baja = y > y0 && y > vh * .08; y0 = y; } const c = t === 'color' ? color() : t === 'azul' ? '#002fa7' : '#fff', L = document.body.classList;
  if (c !== c0) $('.barra').style.setProperty('--bf', c0 = c); L.toggle('sobre', t !== 'claro'); L.toggle('lejos', y > vh * .9); L.toggle('baja', baja);
}
addEventListener('proyecto', corre);
addEventListener('scroll', corre, { passive: true }); let ancho = innerWidth; addEventListener('resize', () => { if (tactil && innerWidth === ancho) return; ancho = innerWidth; mide(); }); new ResizeObserver(mide).observe($('main')); document.fonts.ready.then(mide);

/* aparece una vez, cuando entra en pantalla */
export function alVer(el, fn, margen = '-22%') { const o = new IntersectionObserver(l => { if (l.some(x => x.isIntersecting)) { o.disconnect(); fn(el); } }, { rootMargin: `0px 0px ${margen} 0px` }); o.observe(el); }
/* señalar un dato: con el mouse sigue al puntero; con el dedo, el toque lo deja a la vista */
export const senala = (el, fn, sale) => { ['pointermove', 'click'].forEach(t => el.addEventListener(t, fn)); el.addEventListener('pointercancel', sale); el.addEventListener('pointerleave', e => e.pointerType === 'mouse' && sale()); };
export const enPantalla = (el, fn) => new IntersectionObserver(l => fn(l.at(-1).isIntersecting)).observe(el);
$$('[data-sube]').forEach(e => alVer(e, () => e.classList.add('ve'), '-10%')); new IntersectionObserver(l => { galVista = l.at(-1).isIntersecting; if (galVista) gal.classList.add('ve'); }, { threshold: .45 }).observe(gal);

/* saltos del menú: directo a la sección, sin pasear por toda la página */
export async function irA(id) { const e = document.getElementById(id); if (!e) return; raiz.classList.add('salta'); await pausa(170); const t = llano ? e : e.closest('.tramo') || e, f = $(':scope > .fijo', t), suelto = llano || (f && getComputedStyle(f).position !== 'sticky'); scrollTo({ top: id === 'inicio' ? 0 : t.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(t).scrollMarginTop) + (suelto ? 0 : +(t.dataset.llega || 0) * vh), behavior: 'instant' }); await pausa(60); raiz.classList.remove('salta'); }
document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; e.preventDefault(); const id = a.getAttribute('href').slice(1); history.replaceState(null, '', id === 'inicio' ? location.pathname : '#' + id); irA(id); });

registrarVisita(); if ($('#contactForm')) formulario(); // la visita queda para el panel privado (/admin), una por sesión
const h = $('.hora'); if (h) { const f = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }), p = () => h.textContent = f.format(new Date()); p(); setInterval(p, 15000); }
Promise.race([Promise.all([$('.yo').decode().catch(() => 0), document.fonts.load('500 1em Onest', 'Alexander Ibarra').catch(() => 0)]), pausa(2500)]).then(() => { raiz.classList.remove('espera'); mide(); if (location.hash.length > 1) irA(location.hash.slice(1)); });

/* capas de la entrada: la portada va encima de la galería y cada idea decide cómo se va */
export function entrada(fn, abre = .55) {
  const t = $('.entrada'), g = $('.gal'), f = $('.frente'); if (!t || llano) { g.classList.add('ve'); return; } t.dataset.tono = 'propio'; [g, $('.tapa')].forEach(e => e.dataset.tono = 'propio');
  sigue(t, p => { const v = p >= abre; g.classList.toggle('ve', v); g.inert = !v; f.inert = p > .2; f.style.visibility = p >= .995 ? 'hidden' : ''; fn(p); });
}
export function lienzo(c, max = 2) { const x = c.getContext('2d'), o = { x, w: 0, h: 0, d: 1 }; o.mide = () => { const w = c.clientWidth, h = c.clientHeight, d = Math.min(max, devicePixelRatio || 1); if (w !== o.w || h !== o.h || d !== o.d) { o.w = w; o.h = h; o.d = d; c.width = w * d; c.height = h * d; } x.setTransform(d, 0, 0, d, 0, 0); return o; }; return o; }
/* lo que está escrito en cada campo: true cuando ya es válido */
export const lleno = c => c.type === 'email' ? /^\S+@\S+\.\S+$/.test(c.value.trim()) : c.value.trim().length > (c.tagName === 'TEXTAREA' ? 3 : 1);
/* avisa cómo terminó el envío: fn('ok' | 'error', texto) */
export function alEnviar(fn) { const e = $('#formStatus'); if (e) new MutationObserver(() => { if (!e.hidden && e.textContent) fn(e.dataset.kind === 'error' ? 'error' : 'ok', e.textContent); }).observe(e, { childList: true, attributes: true, attributeFilter: ['hidden', 'data-kind'] }); }
export const junta = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l.at(-1) : l[0] || '';
