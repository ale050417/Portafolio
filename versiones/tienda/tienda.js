/* Tienda: la página es la ficha de una app. La portada, la galería y cada proyecto se abren y se cierran como apps. */
import { $, $$, crea, sigue, tramo, corta, entre, suave, alVer, tono, quieto, llano, angosto, tactil, alEnviar, alto, ver, irA, pausa, lienzo } from './base.js';
import { DIAS, MESES, PORMES, TOTAL, MAXIMO, fecha } from './datos.js';
import { tecnologias } from './tienda-tec.js';
const raiz = document.documentElement, cuerpo = document.body, IRIS = 'cubic-bezier(.32,.72,0,1)'; raiz.classList.add('con7');

/* ---------- entrada: el scroll decide el paso y un resorte lo termina, así nunca queda a medio camino ---------- */
const PASO = [.34, .74, 1.2], GALERIA = .97; // en altos de pantalla: se cierra la portada, se abre la galería, se guarda en la ficha (un poco antes de que la ficha llegue arriba: el scroll se acomoda solo, ver posar)
const ent = $('.entrada'), fijo = $('.fijo', ent), fr = $('.frente', ent), gal = $('.gal', ent), vf = fr.parentNode, vg = gal.parentNode, ini = $('.inicio7'), ic = $('.icono'), [icMio, icApp] = ic.children, cab = $('.cabeza'), log = $('.logo7', cab), yo = $('.yo7 i'), apps = $$('.muelle i'), colores = $$('.tl', gal).map(t => t.dataset.c);
const E = [10.5, 9.5, 10.5].map(f => ({ x: 0, v: 0, f })); let W = 1, H = 1, S0 = 1, arriba = 0, largo = 1, sy = 0, Y, A, L, meta = 0, q = 0, de = -1, act = 0, t0 = 0, pide = 0, golpe = 0, prisa = 0, tope = 0, posa = 0, dedos = 0, rueda = 0, tq = 0; // tope: el scroll en el que la ficha queda entera a la vista. posa: 1 espera a que el dedo suelte, 2 está acomodando el scroll. prisa: se llegó con un botón y no bajando, así que los pasos van más rápido. de: ícono del que salió la galería (-1 es el mío)
addEventListener('proyecto', e => act = e.detail.i);
/* medidas sin transformaciones: dónde está cada cosa en la página (o dentro de la escena) */
const enPagina = (el, hasta) => { let x = 0, y = 0, n = el; for (; n && n !== hasta; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; }, caja = el => enPagina(el, fijo);
const mezcla = (a, b, k) => ({ x: entre(a.x, b.x, k), y: entre(a.y, b.y, k), w: entre(a.w, b.w, k), h: entre(a.h, b.h, k) });
function paso(r, m, dt) { const a = r.x - m, b = r.v + r.f * a, e = Math.exp(-r.f * dt); r.x = m + (a + b * dt) * e; r.v = (b - r.f * (a + b * dt)) * e; if (Math.abs(r.x - m) < .0006 && Math.abs(r.v) < .02) { r.x = m; r.v = 0; } }
/* cada estilo se escribe solo cuando cambia, para que el navegador no vuelva a calcular lo que quedó igual */
const visto = new WeakMap(), pon = (el, k, v) => { let m = visto.get(el); if (!m) visto.set(el, m = {}); if (m[k] !== v) { m[k] = v; el.style[k] = v; } }, inerte = (el, v) => { if (el.inert !== v) el.inert = v; }, px = n => n.toFixed(2) + 'px', n5 = n => n.toFixed(5);
/* una ventana (v) muestra una pantalla entera (el) dentro del rectángulo r, como una app que se achica. Todo con transform y opacidad, que es lo único que un celular lento mueve sin esfuerzo:
   la ventana se estira a la forma de r y la pantalla de adentro se estira al revés, así no se deforma y queda recortada al centro. */
function marco(v, el, r, rho, ay = .5) { const sx = r.w / W, sy = r.h / H, s = Math.max(sx, sy), l = (W - r.w / s) / 2, t = (H - r.h / s) * ay; pon(v, 'transform', `translate3d(${px(r.x)},${px(r.y)},0) scale(${n5(sx)},${n5(sy)})`); pon(v, 'borderRadius', rho > .3 ? `${px(rho / sx)} / ${px(rho / sy)}` : '0px'); pon(el, 'transform', `translate3d(${px(-l * s / sx)},${px(-t * s / sy)},0) scale(${n5(s / sx)},${n5(s / sy)})`); }
const suelta = (v, el) => { pon(v, 'transform', ''); pon(v, 'borderRadius', ''); pon(el, 'transform', ''); };
/* el ícono que tapa el cambio: un cuadrado de color que toma la forma de r, con el dibujo siempre cuadrado en el medio */
function vuela(r, rho, op, k, dibujo = 1) { pon(ic, 'visibility', op > 0 ? 'visible' : 'hidden'); if (!(op > 0)) return; const kx = r.w / S0, ky = r.h / S0, m = Math.min(r.w, r.h), h = k < 0 ? icMio : icApp; pon(ic, 'transform', `translate3d(${px(r.x)},${px(r.y)},0) scale(${n5(kx)},${n5(ky)})`); pon(ic, 'borderRadius', `${px(rho / kx)} / ${px(rho / ky)}`); pon(ic, 'opacity', op.toFixed(3)); pon(h, 'opacity', dibujo.toFixed(3)); pon(ic, 'backgroundColor', k < 0 ? '' : colores[k]); pon(h, 'transform', `translate3d(${px((r.w - m) / 2 / kx)},${px((r.h - m) / 2 / ky)},0) scale(${n5(m / S0 / kx)},${n5(m / S0 / ky)})`); pon(icMio, 'display', k < 0 ? '' : 'none'); pon(icApp, 'display', k < 0 ? 'none' : ''); }
const desde = k => { de = k; const s = k >= 0 && apps[k].firstElementChild.src; if (s && icApp.src !== s) icApp.src = s; };

function pinta() {
  const a = corta(E[0].x), b = corta(E[1].x), c = corta(E[2].x), todo = { x: 0, y: 0, w: W, h: H }, r0 = { x: W * .035 * q, y: H * .035 * q, w: W * (1 - .07 * q), h: H * (1 - .07 * q) };
  const casa = (q > 0 || a > 0) && b < 1 && !c; pon(ini, 'visibility', casa ? 'visible' : 'hidden'); ini.classList.toggle('viva', casa); ini.classList.toggle('ve', a > .35); ini.classList.toggle('sale', b > .03); inerte(ini, !(a > .9 && !b));
  /* la portada: primero acompaña al scroll achicándose un poco, con las puntas redondeadas; después se cierra sobre mi ícono */
  const ra = mezcla(r0, Y, a); pon(vf, 'visibility', a < 1 ? 'visible' : 'hidden'); inerte(fr, a > .1);
  const rha = entre(42 * q, .225 * Math.min(ra.w, ra.h), suave(a)); if (a > 0 || q > 0) marco(vf, fr, ra, rha, angosto ? .34 : .5); else suelta(vf, fr);
  /* la galería: sale de un ícono del inicio y se guarda en el ícono de la ficha */
  let r = todo, rho = 0; const D = de < 0 ? Y : A[de];
  if (c > 0) { const corrida = Math.min(0, arriba + largo - H - sy); r = mezcla(todo, { x: L.x, y: L.y - sy - corrida, w: L.w, h: L.h }, c); rho = .225 * Math.min(r.w, r.h) * c; } else if (b > 0) { r = mezcla(D, todo, b); rho = .225 * Math.min(r.w, r.h) * (1 - b); }
  const hay = b > 0 && c < 1; pon(vg, 'visibility', hay ? 'visible' : 'hidden');
  if (hay && (b < 1 || c > 0)) marco(vg, gal, r, rho); else suelta(vg, gal);
  const abierta = b > .94 && c < .06; gal.classList.toggle('ve', b > .4 && c < .5); inerte(gal, !abierta); tono(abierta ? 'color' : 'claro');
  if (a < 1) vuela(ra, rha, suave(tramo(a, .42, .82)), -1); else if (c > 0) vuela(r, rho, c < 1 ? suave(tramo(c, .3, .75)) : 0, -1); else vuela(r, rho, b > 0 && b < 1 ? 1 - suave(tramo(b, .12, .52)) : 0, de, de < 0 ? 1 : 1 - tramo(b, .02, .22)); // el ícono de un proyecto se va rápido: su fondo no es del color de la galería
  pon(yo, 'visibility', a < 1 || (b > 0 && de < 0) ? 'hidden' : ''); yo.parentNode.classList.toggle('cae', a === 1 && !b); apps.forEach((e, j) => pon(e, 'visibility', b > 0 && de === j ? 'hidden' : ''));
  cab.classList.toggle('llego', c === 1); cab.classList.toggle('listo', c > .7); cuerpo.classList.toggle('enficha', c > .9);
}
const listos = () => E.every((r, j) => r.x === (meta > j ? 1 : 0));
function cuadro(t) {
  pide = 0; const dt = corta((t - t0) / 1000, .001, .1), y = sy - arriba, m0 = meta, quieta = listos(); t0 = t; // el scroll (sy) se lee en el evento de scroll: leerlo acá obligaría al navegador a recalcular estilos dos veces por cuadro
  while (meta < 3 && y >= PASO[meta] * H) meta++; while (meta && y < (PASO[meta - 1] - .04) * H) meta--; if (meta !== m0 && (meta < 3 || ult === 'proyectos')) marca(meta === 2 ? 'proyectos' : '');
  if (meta === 3 && m0 < 3 && !prisa && !golpe && !posa && !raiz.classList.contains('salta') && Math.abs(sy - tope) < .4 * H) { if (dedos) posa = 1; else posar(620); } else if (meta < 3 && posa === 1) posa = 0;
  if (meta && meta === m0 && quieta && !golpe) return; if (m0 > 1 && meta < 2 && de >= 0) desde(act); q = corta(y / PASO[0] / H); const [a, b, c] = E;
  if (golpe || raiz.classList.contains('salta') || y > H * 2.4) { golpe = 0; E.forEach((r, j) => { r.x = meta > j ? 1 : 0; r.v = 0; }); }
  else { const d = prisa ? dt * 1.7 : dt; paso(a, meta > 0 || b.x > .3 ? 1 : 0, d); paso(b, (meta > 1 && a.x > (prisa ? .42 : .74)) || c.x > .3 ? 1 : 0, d); paso(c, meta > 2 && b.x > .88 ? 1 : 0, d); }
  if (meta < 2 && !b.x) de = -1; pinta(); const fin = listos(), e = fin && posa !== 2 ? String(meta) : 'mueve'; if (ent.dataset.paso !== e) ent.dataset.paso = e; if (fin) prisa = 0; else pide = requestAnimationFrame(cuadro); // data-paso: en qué paso quedó la entrada
}
/* la llegada a la ficha: al pasar de la galería el scroll se acomoda solo, así el ícono y el nombre quedan enteros a la vista aunque la rueda siga empujando */
const frena = e => { rueda = performance.now(); if (e.cancelable) e.preventDefault(); };
function posar(dur) {
  const y0 = scrollY, i0 = performance.now(); if (Math.abs(tope - y0) < 2) { posa = 0; return; } posa = 2; rueda = 0; addEventListener('wheel', frena, { passive: false });
  requestAnimationFrame(function f(t) {
    if (posa !== 2) return; const k = corta((t - i0) / dur); scrollTo(0, y0 + (tope - y0) * (1 - (1 - k) ** 3));
    if (k < 1 || (t - rueda < 140 && t - i0 < dur + 700)) return requestAnimationFrame(f); // mientras la rueda siga girando, la página se queda en su lugar (con un tope de tiempo)
    posa = 0; removeEventListener('wheel', frena); if (listos()) ent.dataset.paso = String(meta);
  });
}
const sueltaDedo = () => { clearTimeout(tq); tq = setTimeout(() => { if (posa !== 1) return; if (dedos) return sueltaDedo(); if (meta === 3 && Math.abs(scrollY - tope) < .4 * H) posar(440); else posa = 0; }, 160); }; // con el dedo se espera a que suelte y a que el scroll se quede quieto
const corre = () => { if (!pide) { t0 = performance.now(); pide = requestAnimationFrame(cuadro); } }, va = n => { scrollTo({ top: arriba + n * H, behavior: 'instant' }); sy = scrollY; prisa = 1; corre(); };
if (llano) { cab.classList.add('llego', 'listo'); gal.classList.add('ve'); new IntersectionObserver(l => cuerpo.classList.toggle('enficha', l.at(-1).isIntersecting), { rootMargin: '0px 0px -50% 0px' }).observe($('.ficha7')); } else {
  [gal, $('.tapa', ent)].forEach(e => e.dataset.tono = 'propio'); // la barra de arriba toma el color que le digo con tono()
  const mide = () => { W = fijo.clientWidth; H = fijo.clientHeight; arriba = enPagina(ent).y; largo = ent.offsetHeight; L = enPagina(log); tope = enPagina($('.ficha7')).y - 40; Y = caja(yo); A = apps.map(caja); S0 = Y.w; ic.style.width = ic.style.height = S0 + 'px'; sy = scrollY; golpe = listos() ? 1 : golpe; corre(); };
  (globalThis.requestIdleCallback || setTimeout)(() => $$('img', gal).concat($$('img', ini)).forEach(i => i.decode?.().catch(() => 0))); // que la galería no se trabe la primera vez que se abre
  mide(); new ResizeObserver(mide).observe(fijo); document.fonts.ready.then(mide); addEventListener('scroll', () => { sy = scrollY; corre(); if (posa === 1) sueltaDedo(); }, { passive: true });
  ['touchstart', 'touchend', 'touchcancel'].forEach(t => addEventListener(t, e => { dedos = e.touches.length; if (dedos && posa === 2) { posa = 0; removeEventListener('wheel', frena); } else if (!dedos && posa === 1) sueltaDedo(); }, { passive: true }));
  /* mientras la persona todavía mira la portada, la galería y el inicio se dibujan una vez debajo, tapados: así la primera transición no se traba cargando las fotos */
  const entibia = () => { if (meta || sy > 2 || pide) return; fijo.classList.add('tibio'); const fuera = () => { fijo.classList.remove('tibio'); removeEventListener('scroll', fuera); }; addEventListener('scroll', fuera, { passive: true }); setTimeout(fuera, 1500); }, ocioso = f => globalThis.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 300);
  (document.readyState === 'complete' ? Promise.resolve() : new Promise(r => addEventListener('load', r, { once: true }))).then(() => setTimeout(() => ocioso(entibia), 2300));
  yo.parentNode.onclick = () => { de = -1; va(GALERIA); }; apps.forEach((i, k) => i.parentNode.onclick = () => { ver(k, true); desde(k); va(GALERIA); });
  document.addEventListener('click', e => { const a = e.target.closest('a[href="#proyectos"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); history.replaceState(null, '', '#proyectos'); if (meta < 2) va(GALERIA); else if (meta > 2) abreProyecto(act, $('svg', a) || $('.barra svg')); }, true);
}
log.onclick = () => abreProyecto(act, log);

/* arrastrar el abanico con el mouse apretado (o con el dedo) pasa de proyecto igual que la flecha, con el mismo giro suave: el primer paso sale enseguida y cada tramo más de arrastre es otro paso */
const te = $('.tels', gal), TRAMO = angosto ? 70 : 130; let ancla = null, hechos = 0, corrio = 0; gal.dataset.arrastre = 'pasos';
te.addEventListener('pointerdown', e => { ancla = e.clientX; hechos = 0; corrio = 0; });
addEventListener('pointermove', e => { if (ancla === null) return; const d = e.clientX - ancla; corrio = Math.max(corrio, Math.abs(d) + hechos * TRAMO); if (Math.abs(d) < (hechos ? TRAMO : TRAMO * .45)) return; ver(act - Math.sign(d)); ancla = e.clientX; hechos++; te.classList.add('tira'); });
['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => { ancla = null; te.classList.remove('tira'); })); te.addEventListener('click', e => { if (corrio > 8) { e.preventDefault(); e.stopPropagation(); } corrio = 0; }, true); // si hubo arrastre, soltar no cuenta como clic

/* abre un proyecto desde cualquier ícono, botón o teléfono: crece hasta llenar la pantalla y ahí aparece la galería */
const vu = crea('<div class="vuelo7" aria-hidden="true"></div>'); vu.popover = 'manual'; cuerpo.append(vu); let volando = 0;
async function abreProyecto(k, el) {
  if (volando) return; volando = 1; if (llano) { ver(k); await irA('proyectos'); volando = 0; return; }
  const r = el.getBoundingClientRect(), mio = el.closest('.logo7, .barra, .fondo7'); vu.replaceChildren((mio ? $('svg', log) : apps[k].firstElementChild).cloneNode(true)); vu.style.background = colores[k]; vu.showPopover?.(); const w = vu.clientWidth, h = vu.clientHeight, s = Math.min(r.width, r.height), op = { duration: 580, easing: IRIS, fill: 'both' }; vu.style.visibility = 'visible';
  vu.firstElementChild.animate({ transform: [`translate(${r.left + r.width / 2 - w / 2}px,${r.top + r.height / 2 - h / 2}px) scale(${s / 150})`, 'none'] }, op); const an = vu.animate({ clipPath: [`inset(${r.top}px ${w - r.right}px ${h - r.bottom}px ${r.left}px round ${s * .225}px)`, 'inset(0px 0px 0px 0px round 0px)'] }, op); ver(k, true); await an.finished;
  tec.cierraYa(); desde(mio ? -1 : k); golpe = 1; va(GALERIA); history.replaceState(null, '', '#proyectos'); await pausa(70); await vu.animate({ opacity: [1, 0] }, { duration: 260 }).finished; vu.style.visibility = 'hidden'; vu.getAnimations().forEach(a => a.cancel()); if (vu.matches(':popover-open')) vu.hidePopover(); volando = 0;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-abre]'); if (b) abreProyecto(+b.dataset.abre, b); });
const tec = tecnologias({ abreProyecto, async aClases() { tec.cierraYa(); await irA('experiencia'); despliega(V[2], true); } });

/* ---------- barra, menú y entrada de cada sección ---------- */
$$('.ficha7 section:not(.cabeza)').forEach(s => alVer(s, () => s.classList.add('ve7'), '-12%'));
new IntersectionObserver(l => { const o = l.at(-1); cuerpo.classList.toggle('pasado', !o.isIntersecting && o.boundingClientRect.top < 100); $('.barra7').tabIndex = o.isIntersecting ? -1 : 0; }, { rootMargin: '-64px 0px 0px' }).observe($('.acc7'));
const enlaces = $$('.barra nav a, .fondo7 a'), fi = $('.fondo7 i'); let ult = null; function marca(id) { if (id === ult) return; ult = id; enlaces.forEach(a => a.classList.toggle('aca', a.getAttribute('href') === '#' + id)); const a = $('.fondo7 .aca'); fi.style.opacity = a ? 1 : 0; if (a) fi.style.transform = `translateX(${a.offsetLeft + a.offsetWidth / 2 - 22}px)`; }
{ const o = new IntersectionObserver(l => l.forEach(x => x.isIntersecting && marca(x.target.id)), { rootMargin: '-45% 0px -50%' }); $$('.ficha7 section:not(.cabeza)').forEach(s => o.observe(s)); }

/* ---------- cabecera ---------- */
async function copia(t) { try { await navigator.clipboard.writeText(t); } catch { const i = crea('<textarea style="position:fixed;opacity:0"></textarea>'); i.value = t; cuerpo.append(i); i.select(); document.execCommand('copy'); i.remove(); } }
const avisa = (el, donde, texto, vuelve) => { donde.textContent = texto; el.classList.add('ve'); clearTimeout(el.t); el.t = setTimeout(() => { el.classList.remove('ve'); if (vuelve) donde.textContent = vuelve; }, 2200); };
const co = $('.comp7'), URLSITIO = 'https://www.alexanderibarra.com.ar/'; co.onclick = async () => { if (tactil && navigator.share) { try { await navigator.share({ title: 'Alexander Ibarra', text: 'Desarrollador mobile y web, Analista de Sistemas', url: URLSITIO }); } catch { /* cerró el menú de compartir */ } return; } await copia(URLSITIO); avisa(co, $('span', co), 'Enlace copiado'); };
/* el CV se baja con su avance real y después el mismo botón lo abre; en el celular se abre directo */
const cv = $('.cv7'), cvt = $('span', cv); if (tactil) cvt.textContent = 'Ver CV'; else cv.addEventListener('click', async e => {
  if (cv.dataset.e === 'listo') return; e.preventDefault(); if (cv.dataset.e) return; cv.dataset.e = 'baja'; cvt.textContent = 'Descargando'; let real = 0, p = 0; const aro = $('.aro', cv);
  try {
    const R = await fetch(cv.href); if (!R.ok) throw 0; const n = +R.headers.get('content-length') || 3e5, L = R.body.getReader(), P = []; let s = 0; const gira = (async () => { while (p < .995) { p += (real - p) * .13; aro.style.setProperty('--p', p.toFixed(3)); await new Promise(requestAnimationFrame); } })();
    for (; ;) { const { done, value } = await L.read(); if (done) break; P.push(value); s += value.length; real = Math.min(.98, s / n); } real = 1; await gira; aro.style.setProperty('--p', 1);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(P, { type: 'application/pdf' })); a.download = 'Alexander_Ibarra_CV.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); cv.dataset.e = 'listo'; cvt.textContent = 'Abrir CV';
  } catch { p = 1; delete cv.dataset.e; cvt.textContent = 'Descargar CV'; aro.style.setProperty('--p', 0); open(cv.href, '_blank', 'noopener'); }
});

/* datos: cada uno abre su detalle */
const tb = $$('.cinta [role=tab]'), pn = $$('.panel7 > div'), pa = $('.panel7'), ma7 = $('.marca7'); let di = 0;
function dato(i, foco, mueve) { pn.forEach((p, j) => { p.style.setProperty('--l', j < i ? -1 : 1); p.classList.toggle('ve', j === i); }); tb.forEach((t, j) => { t.setAttribute('aria-selected', j === i); t.tabIndex = j === i ? 0 : -1; }); const t = tb[di = i]; ma7.style.transform = `translateX(${t.offsetLeft}px) scaleX(${t.offsetWidth / 100})`; pa.style.height = pn[i].offsetHeight + 1 + 'px'; if (foco) { t.focus({ preventScroll: true }); } if (angosto && mueve) t.parentNode.scrollTo({ left: t.offsetLeft - (innerWidth - t.offsetWidth) / 2, behavior: 'smooth' }); }
tb.forEach((t, i) => { t.onclick = () => dato(i, 0, 1); t.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); dato((i + d + tb.length) % tb.length, true, 1); } }; }); dato(0); { let w0 = 0; new ResizeObserver(e => { const w = e[0].contentRect.width; if (w !== w0) { w0 = w; dato(di); } }).observe($('.cinta')); } document.fonts.ready.then(() => dato(di));
{ const f = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' }), pon = () => { $('.hora7').textContent = f.format(new Date()); }, d = -new Date().getTimezoneOffset() / 60 + 3, n = Math.abs(d), h = `${String(n).replace('.', ',')} ${n === 1 ? 'hora' : 'horas'}`; pon(); setInterval(pon, 10000); $('.dif7').textContent = d ? `, ${h} ${d > 0 ? 'menos' : 'más'} que la tuya` : ', la misma que la tuya'; }

/* ---------- historial: cada versión se descarga mientras bajás y «más» muestra el detalle ---------- */
const V = $$('.versiones > li'), VA = V.map(l => $('.aro', l)), VP = []; sigue($('.versiones'), () => { const y = quieto ? 1e5 : alto() * .72, R = V.map(l => l.getBoundingClientRect()); V.forEach((l, j) => { const p = corta((y - R[j].top) / Math.min(150, R[j].height * .95)).toFixed(3); if (VP[j] !== p) { VP[j] = p; VA[j].style.setProperty('--p', p); l.classList.toggle('ve', p >= 1); } }); }, 'pasa'); // primero mido todas y después escribo
function despliega(l, si) { const b = $('.lee', l), v = l.classList.toggle('abierta', si); b.setAttribute('aria-expanded', v); b.textContent = v ? 'menos' : 'más'; } V.filter(l => $('.lee', l)).forEach(l => l.onclick = e => { if (e.target.closest('.pild') || (!e.target.closest('.lee') && String(getSelection()))) return; despliega(l); });

/* ---------- GitHub: el número, los meses y los días se responden entre sí ---------- */
const gh = $('.notas'), num = $('.grande b'), cap = $('.grande span'), ti = $('.tiras'), dc = $('.dias7'), an7 = $('.anio7'), mayor = Math.max(...PORMES), INI = Array.from({ length: 13 }, (_, m) => Math.round((new Date(2026, m, 1) - new Date(2026, 0, 1)) / 864e5));
ti.innerHTML = PORMES.map((n, k) => `<li><button type="button" aria-pressed="false" aria-label="${MESES[k]}: ${n} contribuciones"><span>${MESES[k]}</span><i style="--n:${n / mayor * 100};--k:${k}"></i><span>${n}</span></button></li>`).join(''); const bm = $$('button', ti);
const z = lienzo(dc), vis = { a: 0, b: 365 }; let mes = -1, dia = -1, pintado = -1, u0 = 0, ga = 0, valor = TOTAL, objetivo = TOTAL, escrito = String(TOTAL);
function dice(n, t) { if (cap.textContent !== t) cap.textContent = t; objetivo = n; anima(); }
function dibuja() {
  const { x, w, h } = z; if (!w) return; const S = w / (vis.b - vis.a), pie = h - 28, lejos = corta((S - 3) / 14), letra = angosto ? 13 : 15; x.clearRect(0, 0, w, h);
  for (let i = Math.max(0, Math.floor(vis.a)); i < Math.min(365, vis.b); i++) { const n = DIAS[i] || 0, g = Math.min(26, Math.max(.9, S * .7)), al = n ? Math.max(4, n / MAXIMO * (pie - 4)) : 2.5; x.globalAlpha = mes < 0 || (i >= INI[mes] && i < INI[mes + 1]) ? 1 : .2; x.fillStyle = i === dia ? '#0d1220' : n ? '#002fa7' : '#ccd7f0'; x.beginPath(); x.roundRect((i - vis.a) * S + (S - g) / 2, pie - al, g, al, Math.min(g / 2, 5)); x.fill(); }
  x.fillStyle = '#3c4456'; x.textAlign = 'center'; x.font = `500 ${letra}px Onest, sans-serif`; x.globalAlpha = 1 - lejos; if (lejos < 1) MESES.forEach((m, k) => x.fillText(angosto ? m[0].toUpperCase() : m.slice(0, 3), ((INI[k] + INI[k + 1]) / 2 - vis.a) * S, h - 6)); x.globalAlpha = lejos; if (lejos && mes >= 0) [1, 5, 10, 15, 20, 25, 30].forEach(d => { if (d <= INI[mes + 1] - INI[mes]) x.fillText(d, (INI[mes] + d - .5 - vis.a) * S, h - 6); }); x.globalAlpha = 1;
}
/* el gráfico solo se vuelve a dibujar cuando alguien señala un mes o un día; la entrada es una cortina hecha con CSS, que al celular no le cuesta nada */
function anima() { if (ga) return; u0 = performance.now(); ga = requestAnimationFrame(function f(t) { const k = quieto ? 1 : 1 - Math.exp(-(Math.min(40, t - u0)) / 105), A1 = mes < 0 ? 0 : INI[mes], B1 = mes < 0 ? 365 : INI[mes + 1], mueve = vis.a !== A1 || vis.b !== B1; u0 = t; vis.a += (A1 - vis.a) * k; vis.b += (B1 - vis.b) * k; valor += (objetivo - valor) * k; if (Math.abs(A1 - vis.a) + Math.abs(B1 - vis.b) < .02) { vis.a = A1; vis.b = B1; } if (Math.abs(objetivo - valor) < .5) valor = objetivo; const s = String(Math.round(valor)); if (s !== escrito) num.textContent = escrito = s; if (mueve || dia !== pintado) { pintado = dia; dibuja(); } ga = vis.a !== A1 || vis.b !== B1 || valor !== objetivo ? requestAnimationFrame(f) : 0; }); }
const plural = n => n === 1 ? 'contribución' : 'contribuciones'; let sobre = -1;
/* qué número y qué leyenda van: el día que se señala, el mes que se señala, el mes elegido o todo el año */
function titulo() { const m = sobre >= 0 ? sobre : mes; if (dia >= 0) { const f = fecha(dia); dice(DIAS[dia], `${plural(DIAS[dia])} el ${f.d} de ${MESES[f.m]}`); } else if (m >= 0) dice(PORMES[m], `${plural(PORMES[m])} en ${MESES[m]}`); else dice(TOTAL, 'contribuciones en 2026'); }
/* tocar un mes agranda sus días en el gráfico y lo deja fijo; señalarlo con el mouse solo muestra su número, así se puede bajar hasta el gráfico sin que cambie al cruzar los otros meses */
function elige(m) { mes = m; dia = -1; bm.forEach((b, k) => b.setAttribute('aria-pressed', k === m)); ti.classList.toggle('con', m >= 0); an7.hidden = m < 0; titulo(); }
bm.forEach((b, k) => { b.onclick = () => elige(mes === k ? -1 : k); b.onpointerenter = e => { if (e.pointerType === 'mouse') { sobre = k; titulo(); } }; b.onpointerleave = () => { if (sobre === k) { sobre = -1; titulo(); } }; }); an7.onclick = () => elige(-1);
function senal(e) { const r = dc.getBoundingClientRect(), p = Math.floor(vis.a + (e.clientX - r.left) / r.width * (vis.b - vis.a)); let i = corta(p, Math.ceil(vis.a), Math.min(DIAS.length, Math.round(vis.b)) - 1); if (mes < 0 && !DIAS[i]) for (const d of [1, -1, 2, -2]) if (DIAS[i + d]) { i += d; break; } if (i === dia) return; dia = i; titulo(); }
['pointermove', 'pointerdown'].forEach(t => dc.addEventListener(t, senal)); dc.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && dia >= 0) { dia = -1; titulo(); } }); alVer(ti, () => { ti.classList.add('ve'); dc.parentNode.classList.add('ve'); }, '-15%'); new ResizeObserver(() => { z.mide(); dibuja(); }).observe(dc); document.fonts.ready.then(dibuja);

/* ---------- información ---------- */
$$('.copia7').forEach(b => b.onclick = async () => { await copia(b.dataset.copia); avisa(b, $('em', b), 'Copiado', 'Copiar'); });

/* ---------- hoja de contacto: sube desde abajo, se puede arrastrar y al enviar avisa que llegó ---------- */
const ho = $('.hoja7'), ma = $('main'), cu = $('.cuerpo7'), ex = $('.exito7'); let cerrando = 0;
function abre() { if (ho.open) return; ma.style.transformOrigin = `50% ${scrollY + innerHeight / 2 - ma.offsetTop}px`; ho.style.setProperty('--dy', '0px'); ho.showModal(); raiz.classList.add('conhoja'); ma.style.transform = angosto ? 'scale(.93) translateY(10px)' : 'scale(.95)'; requestAnimationFrame(() => requestAnimationFrame(() => ho.classList.add('ve'))); }
function cierra() { if (!ho.open || cerrando) return; cerrando = 1; ho.classList.remove('ve', 'tira'); raiz.classList.remove('conhoja'); ma.style.transform = ''; setTimeout(() => { ho.close(); cerrando = 0; ma.style.transformOrigin = ''; cu.classList.remove('enviado', 'ya'); ex.hidden = true; }, quieto ? 0 : 480); }
$$('.abre').forEach(b => b.onclick = abre); $$('.cierra').forEach(b => b.onclick = cierra); ho.addEventListener('cancel', e => { e.preventDefault(); cierra(); }); ho.addEventListener('click', e => { if (e.target === ho && e.clientY < ho.getBoundingClientRect().top) cierra(); });
document.addEventListener('click', e => { const a = e.target.closest('.tapa a[href="#contacto"]'); if (a) { e.preventDefault(); e.stopPropagation(); abre(); } }, true);
const ag = $('.agarre7'); let y0 = null, dy = 0, vy = 0, yt = 0; ag.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; dy = vy = 0; yt = e.timeStamp; ag.setPointerCapture(e.pointerId); }); ag.addEventListener('pointermove', e => { if (y0 === null) return; const d = e.clientY - y0, n = d > 0 ? d : d * .18; vy = (n - dy) / Math.max(1, e.timeStamp - yt); yt = e.timeStamp; dy = n; ho.classList.add('tira'); ho.style.setProperty('--dy', dy + 'px'); });
['pointerup', 'pointercancel'].forEach(t => ag.addEventListener(t, () => { if (y0 === null) return; y0 = null; ho.classList.remove('tira'); if (dy > 130 || (dy > 24 && vy > .55)) cierra(); else ho.style.setProperty('--dy', '0px'); }));
alEnviar(k => { if (k !== 'ok') return; ex.hidden = false; cu.classList.add('enviado'); ho.scrollTo({ top: 0, behavior: 'smooth' }); requestAnimationFrame(() => requestAnimationFrame(() => { cu.classList.add('ya'); $('h3', ex).focus({ preventScroll: true }); })); });
