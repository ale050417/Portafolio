/* Tecnologías de Tienda: treinta íconos por área, un filtro por proyecto y una página para cada una. Qué usa cada proyecto está en data-p de cada botón. */
import { $, $$, alVer, corta, entre, pausa, quieto, angosto } from './base.js';
import { logo } from './logos.js';
const IRIS = 'cubic-bezier(.32,.72,0,1)', ESCUELA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.500" y="8" width="15" height="11" rx="3.500"/><path d="M12 8V4.500M9.300 12.500v1.500M14.700 12.500v1.500M2 12.500v3M22 12.500v3"/><circle cx="12" cy="3.500" r="1.100"/></svg>';
const PROPIOS = { 'GitHub Actions': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.200"/><path d="M10 8.300v7.400l5.800-3.700z" fill="currentColor"/></svg>' };
const dibujo = t => PROPIOS[t] || logo(t === 'HTML y CSS' ? 'HTML' : t);

export function tecnologias({ abreProyecto, aClases }) {
  const sec = $('#tecnologias'), re = $('.reja7', sec), areas = $$('.area7', re), bot = $$('.tec7', re), app = $$('.muelle .app7').map((b, k) => ({ n: $('span', b).textContent, i: $('img', b), f: $$('.gal .tl img')[k].src }));
  bot.forEach((t, j) => {
    const c = angosto ? j % 6 % 3 - 1 : j % 6 - 2.5, f = angosto ? Math.floor(j % 6 / 3) - .5 : Math.floor(j / 6) - 2; $('i', t).innerHTML = dibujo(t.dataset.t); t.style.cssText = `--x:${c};--y:${f};--r:${Math.hypot(c, f).toFixed(2)}`;
    t.insertAdjacentHTML('beforeend', `<span class="en7" aria-hidden="true">${[...t.dataset.p].map(p => p === 'e' ? ESCUELA : app[p].i.outerHTML).join('')}</span>`); [...t.lastChild.children].forEach((e, k) => e.style.setProperty('--j', k)); t.onclick = () => abre(t);
  });
  $$('.tema7', re).forEach((b, a) => b.onclick = () => abre($('.tec7', areas[a])));
  alVer(re, () => { re.classList.add('entra', 've'); setTimeout(() => re.classList.remove('entra'), 1300); }, '-14%');

  /* filtro: se encienden las que usa el proyecto elegido */
  const fi = $('.filtro7', sec), fb = $$('button', fi), pu = $('.pulgar7', fi), cu = $('.cuenta7', sec), inicial = cu.innerHTML; let elegido = fb[0];
  const lleva = () => { pu.style.width = elegido.offsetWidth + 'px'; pu.style.transform = `translateX(${elegido.offsetLeft}px)`; };
  function filtra(b) {
    elegido = b; const k = b.dataset.k; let j = 0; fb.forEach(x => x.setAttribute('aria-pressed', x === b)); lleva(); re.classList.toggle('no', k !== ''); bot.forEach(t => { t.classList.remove('si'); t.classList.toggle('no', k !== '' && !t.dataset.p.includes(k)); }); void re.offsetWidth; if (k !== '') bot.forEach(t => { if (!t.classList.contains('no')) { t.style.setProperty('--j', j++); t.classList.add('si'); } });
    cu.innerHTML = k === '' ? inicial : `<span><b>${app[k].n}</b> usa ${j} de estas ${bot.length} tecnologías.</span><button type="button" class="pild" data-abre="${k}">Ver ${app[k].n}</button>`;
    if (angosto && k !== '' && !$('.si', areas[pag])) { const n = areas.findIndex(a => $('.si', a)); if (n >= 0) re.scrollTo({ left: n * re.clientWidth, behavior: 'smooth' }); }
  }
  fb.forEach(b => b.onclick = () => filtra(b)); new ResizeObserver(() => { lleva(); hoja(); }).observe(sec); document.fonts.ready.then(() => { lleva(); hoja(); });

  /* celular: cada área es una hoja que se desliza y la marca acompaña al dedo */
  const ta = $$('.tabs7 button', sec), tp = $('.tabs7 .pulgar7', sec); let pag = 0;
  function hoja() { if (!angosto || !re.clientWidth) return; const x = corta(re.scrollLeft / re.clientWidth, 0, ta.length - 1), a = ta[Math.floor(x)], b = ta[Math.ceil(x)], k = x % 1; pag = Math.round(x); tp.style.width = entre(a.offsetWidth, b.offsetWidth, k) + 'px'; tp.style.transform = `translateX(${entre(a.offsetLeft, b.offsetLeft, k)}px)`; ta.forEach((t, j) => t.setAttribute('aria-selected', j === pag)); }
  re.addEventListener('scroll', hoja, { passive: true }); ta.forEach((t, j) => t.onclick = () => re.scrollTo({ left: j * re.clientWidth, behavior: quieto ? 'instant' : 'smooth' }));

  /* la página de una tecnología: el ícono crece hasta ser la mitad de la ficha y al cerrar vuelve a su lugar */
  const dl = $('.tecno7'), ca = $('.capa7', dl), carta = $('.carta7', dl), lado = $('.lado7', dl), tx = $('.texto7', dl), ho = $('.hoja8', dl), gl = $('.glifo7', dl), an = $('.an8', dl), si = $('.si8', dl); let i = -1, ocupada = 0, tema = null;
  const lista = () => bot[i].classList.contains('no') ? bot : bot.filter(t => !t.classList.contains('no')), vecina = d => { const l = lista(); return l[(l.indexOf(bot[i]) + d + l.length) % l.length]; };
  const corte = (r, a, b) => `inset(${r.top}px ${dl.clientWidth - r.right}px ${dl.clientHeight - r.bottom}px ${r.left}px round ${a}px ${a}px ${b}px ${b}px)`, marco = () => corte(carta.getBoundingClientRect(), 32, angosto ? 0 : 32), icono = () => { const r = $('i', bot[i]).getBoundingClientRect(); return corte(r, r.width * .225, r.width * .225); };
  const enLado = () => { const l = lado.getBoundingClientRect(), g = gl.offsetWidth; return `translate(${l.left + (l.width - g) / 2}px,${l.top + (l.height - g) / 2}px)`; }, enIcono = () => { const r = $('i svg', bot[i]).getBoundingClientRect(); return `translate(${r.left}px,${r.top}px) scale(${r.width / gl.offsetWidth})`; };
  const quietos = () => { ca.style.clipPath = marco(); gl.style.transform = enLado(); };
  function llena(d) {
    const t = bot[i], P = [...t.dataset.p], n = P.filter(p => p !== 'e').length, tienda = /Play|Store/.test(t.dataset.t); dl.dataset.a = t.closest('.area7').dataset.a; dl.style.setProperty('--l', d); dl.style.setProperty('--dm', d ? '0ms' : '140ms');
    const ar = t.closest('.area7'), her = $$('.tec7', ar); if (tema !== ar) { tema = ar; lado.innerHTML = `<p>${$('.tema7', ar).textContent}</p><div class="tira8">${her.map(h => `<button type="button" aria-label="${h.dataset.t}">${dibujo(h.dataset.t)}</button>`).join('')}</div>`; $$('button', lado).forEach((b, j) => b.onclick = () => salta(her[j])); } $$('button', lado).forEach((b, j) => her[j] === t ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
    ho.innerHTML = `<h2 id="n7">${t.dataset.t}</h2><p class="par">${$('.d7', t).textContent}</p><p class="donde">${tienda ? 'Mis apps publicadas' : (n ? `Está en ${n === 1 ? 'un proyecto' : n + ' proyectos'}` : 'Está en mis clases') + (n && P.includes('e') ? ' y en mis clases' : '')}</p><div class="fonos8">${P.map(p => p === 'e' ? `<button type="button" class="esc"><i>${ESCUELA}</i>Escuela de Robótica</button>` : `<button type="button" data-k="${p}"><i><img src="${app[p].f}" width="540" height="1134" alt=""></i>${app[p].n}</button>`).join('')}</div>`;
    [...ho.children, ...$('.fonos8', ho).children].forEach((e, j) => e.style.setProperty('--j', j)); $$('.fonos8 button', ho).forEach(b => b.onclick = () => b.dataset.k ? abreProyecto(+b.dataset.k, b.firstChild) : aClases()); ho.scrollTop = 0; [[an, -1], [si, 1]].forEach(([b, d]) => { const v = vecina(d).dataset.t; $('span', b).textContent = v; b.setAttribute('aria-label', (d < 0 ? 'Anterior: ' : 'Siguiente: ') + v); });
  }
  const cara = d => { const v = gl.lastElementChild, c = document.createElement('div'); c.innerHTML = dibujo(bot[i].dataset.t); gl.append(c); if (d) c.animate({ opacity: [0, 1], transform: [`translateX(${d * 90}px) scale(.7)`, 'none'] }, { duration: 460, easing: IRIS }); if (v) { if (!d) v.remove(); else v.animate({ opacity: [1, 0], transform: ['none', `translateX(${d * -90}px) scale(.7)`] }, { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished.then(() => v.remove()); } };
  function abre(t) {
    if (dl.open || ocupada) return; i = bot.indexOf(t); llena(0); cara(0); dl.showModal(); $('.sale7', dl).focus({ preventScroll: true }); quietos(); const op = { duration: quieto ? 1 : 560, easing: IRIS }; ca.animate({ clipPath: [icono(), marco()] }, op); gl.animate({ transform: [enIcono(), enLado()] }, op); tx.animate({ opacity: [0, 0, 1] }, { duration: quieto ? 1 : 340 }); t.classList.add('fuera'); dl.classList.add('ve');
  }
  function salta(v, d = bot.indexOf(v) > i ? 1 : -1) { if (ocupada || v === bot[i]) return; bot[i].classList.remove('fuera'); i = bot.indexOf(v); v.classList.add('fuera'); cara(d); llena(d); }
  const pasa = d => salta(vecina(d), d);
  async function cierra() {
    if (!dl.open || ocupada) return; ocupada = 1; const t = bot[i]; if (angosto) re.scrollTo({ left: areas.indexOf(t.closest('.area7')) * re.clientWidth, behavior: 'instant' }); const r = t.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight - 110) t.scrollIntoView({ block: 'center', behavior: 'instant' });
    dl.classList.remove('ve'); const op = { duration: quieto ? 1 : 460, easing: IRIS, fill: 'forwards' }, X = [tx.animate({ opacity: [1, 0] }, { duration: quieto ? 1 : 130, fill: 'forwards' }), gl.animate({ transform: [enLado(), enIcono()] }, op), ca.animate({ clipPath: [marco(), icono()] }, op)]; await X[2].finished; dl.close(); t.classList.remove('fuera'); X.forEach(a => a.cancel()); t.focus({ preventScroll: true }); ocupada = 0;
  }
  function cierraYa() { if (!dl.open) return; dl.classList.remove('ve'); dl.close(); bot[i].classList.remove('fuera'); }
  an.onclick = () => pasa(-1); si.onclick = () => pasa(1); $('.sale7', dl).onclick = cierra; dl.addEventListener('cancel', e => { e.preventDefault(); cierra(); }); dl.addEventListener('click', e => { if (e.target === dl) cierra(); }); dl.addEventListener('keydown', e => { e.stopPropagation(); const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); pasa(d); } }); addEventListener('resize', () => dl.open && !ocupada && quietos());
  let p0 = null; dl.addEventListener('pointerdown', e => { p0 = e.pointerType !== 'mouse' && !e.target.closest('.fonos8, button') ? [e.clientX, e.clientY] : null; }); dl.addEventListener('pointerup', e => { if (!p0) return; const x = e.clientX - p0[0], y = e.clientY - p0[1]; p0 = null; if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.4) pasa(x < 0 ? 1 : -1); else if (y > 80) cierra(); });
  return { cierraYa, abre };
}
