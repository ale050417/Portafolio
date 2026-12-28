// Capas: el portafolio que se imprime mientras se recorre.
// Este archivo maneja la página (contenido, transiciones, interfaz de la impresora) y le dice a la escena
// (escena.js) hasta dónde va cada pieza según el scroll. Si la escena no puede arrancar, la página queda
// completa igual, con un fondo quieto.

import { iniciarSitio } from '/versiones/comun/sitio.js';
import { crearTrazador } from './pedidos.js';

const raiz = document.documentElement;
const consulta = new URLSearchParams(location.search);
const laboratorio = consulta.has('lab');

// ===== Qué versión corresponde a este equipo =====
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches || consulta.get('lab') === 'quieto';
const tactil = matchMedia('(pointer: coarse)').matches;
// (la misma condición que en capas.css: el teléfono acostado no cuenta, ahí el contenido va en dos columnas)
const angosta = matchMedia('(max-width: 640px), (max-width: 900px) and (min-height: 501px)');
const punteroFino = matchMedia('(hover: hover) and (pointer: fine)').matches;
const pedida = consulta.get('calidad');
// liviana: teléfonos y pantallas angostas (o a pedido, con ?calidad=baja); completa con ?calidad=alta
const liviana = pedida === 'baja' || (pedida !== 'alta' && (tactil || angosta.matches || window.innerWidth <= 900));

raiz.classList.add(liviana ? 'liviana' : 'completa');
if (quieto) raiz.classList.add('quieto');

// el trazado del nombre se calcula en otro hilo desde ya, mientras baja el resto de la escena
const trazador = crearTrazador(liviana ? 'liviana' : 'completa');
trazador.pedir(0).catch(() => { });

iniciarSitio();

const $ = (id) => document.getElementById(id);
const limitar = (valor, minimo = 0, maximo = 1) => Math.min(maximo, Math.max(minimo, valor));

// ===== Las fichas se «imprimen»: el texto entra por renglones y el stack se apila desde abajo =====
const tramos = [...document.querySelectorAll('.tramo')];
const bloques = tramos.map((tramo) => tramo.querySelector('.hero, .ficha'));

// parte un texto en renglones, según cómo lo cortó el navegador, para poder animarlos de a uno
function partir(el) {
    const texto = el.dataset.texto ?? el.textContent.replace(/\s+/g, ' ').trim();
    el.dataset.texto = texto;
    el.textContent = '';

    const palabras = texto.split(' ').map((palabra) => {
        const marca = document.createElement('span');
        marca.textContent = palabra;
        marca.style.display = 'inline-block';
        return marca;
    });
    palabras.forEach((marca, i) => el.append(i ? ' ' : '', marca));

    const renglones = [];
    let altura = null;
    for (const marca of palabras) {
        if (altura === null || Math.abs(marca.offsetTop - altura) > 3) {
            renglones.push([]);
            altura = marca.offsetTop;
        }
        renglones[renglones.length - 1].push(marca.textContent);
    }

    el.textContent = '';
    renglones.forEach((lista, i) => {
        const renglon = document.createElement('span');
        renglon.className = 'renglon';
        const tinta = document.createElement('span');
        tinta.textContent = lista.join(' ');
        renglon.append(tinta);
        el.append(i ? ' ' : '', renglon);
    });
}

const PARTIBLES = '.hero__titulo, .hero__rol, .hero__texto, .ficha__titulo, .ficha__lema, .ficha__texto:not(.ficha__github), .ficha__puntos li';
// lo demás entra entero, en su turno
const ENTEROS = '.hero__lugar, .hero__acciones, .hero__idea, .ficha__logo, .ficha__foto, .ficha__meta, .captura, .ficha__datos > div, .ficha__subtitulo, .trayectoria li, .pila caption, .ficha__github, .canales li, .formulario, .ficha__acciones, .ficha__pie';

function preparar(bloque) {
    if (!bloque) return;
    bloque.querySelectorAll(PARTIBLES).forEach(partir);
    bloque.querySelectorAll(ENTEROS).forEach((el) => el.classList.add('pieza'));

    // el turno de cada cosa, de arriba hacia abajo
    let turno = 0;
    bloque.querySelectorAll('.renglon, .pieza').forEach((el) => {
        el.style.setProperty('--i', turno);
        turno += el.classList.contains('captura') ? 3 : 1;
    });

    // las capas del stack: la de abajo primero, después de que entró el texto de arriba
    bloque.querySelectorAll('.pila').forEach((pila) => {
        const antes = [...bloque.querySelectorAll('.renglon, .pieza')].filter((el) => pila.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING).length;
        const filas = [...pila.querySelectorAll('tbody tr')];
        filas.forEach((fila, i) => {
            fila.style.setProperty('--i', Math.min(antes, 12));
            fila.style.setProperty('--k', filas.length - 1 - i);
        });
    });
}

function prepararTodo() {
    bloques.forEach(preparar);
    raiz.classList.add('preparada');
}

// (los renglones dependen del ancho: si cambia, se vuelven a cortar)
let anchoPartido = window.innerWidth;
let esperaPartido = 0;
window.addEventListener('resize', () => {
    if (window.innerWidth === anchoPartido) return;
    anchoPartido = window.innerWidth;
    clearTimeout(esperaPartido);
    esperaPartido = setTimeout(prepararTodo, 180);
});

// ===== Recorrido: qué tramo está en pantalla y hasta dónde va la pieza de cada uno =====
let arribas = [];
let alto = window.innerHeight;
// la parada en la que está la impresora (cambia con un poco de margen, para que no baile en el borde)
let parada = 0;
const avances = tramos.map((_, i) => (i ? 0 : 1));
// cuánto de cada tramo ya entró en pantalla (0: asoma por abajo; 1: llegó arriba)
const entradas = tramos.map((_, i) => (i ? 0 : 1));

// (el tramo de scroll en el que se imprime cada pieza: empieza cuando la cinta ya trajo la cama vacía)
const IMPRIME = { desde: 0.3, hasta: 0.95 };
const CAMBIA = { entra: 0.2, sale: 0.12 };

// Cada tramo toma la parada cuando su ficha ya asoma por abajo (no cuando asoma el tramo, que trae aire
// arriba): así, entre una sección y la otra, siempre hay una ficha en pantalla. `umbrales` es esa entrada.
let umbrales = [];

function medir() {
    alto = window.innerHeight;
    arribas = tramos.map((tramo) => tramo.getBoundingClientRect().top + window.scrollY);
    umbrales = tramos.map((tramo, k) => {
        const bloque = bloques[k];
        if (!bloque) return CAMBIA.entra;
        const desfase = bloque.getBoundingClientRect().top + window.scrollY - arribas[k];
        return limitar((desfase + alto * 0.17) / alto, CAMBIA.entra, 0.55);
    });
}

function leerScroll() {
    const y = window.scrollY;
    let nueva = 0;
    for (let k = 1; k < tramos.length; k++) {
        const entrada = (y + alto - arribas[k]) / alto;
        entradas[k] = entrada;
        const entra = umbrales[k] ?? CAMBIA.entra;
        // (la pieza empieza a imprimirse apenas la cinta trae su cama, y termina antes de que el tramo llegue arriba)
        const desde = Math.max(IMPRIME.desde, entra + 0.04);
        avances[k] = limitar((entrada - desde) / (Math.max(IMPRIME.hasta, desde + 0.45) - desde));
        if (entrada > (k <= parada ? entra - (CAMBIA.entra - CAMBIA.sale) : entra)) nueva = k;
    }
    if (nueva !== parada) cambiarParada(nueva);
    $('cabecera').classList.toggle('es-opaca', y > 24);
}

// ----- qué ficha está «impresa» -----
// En escritorio va con la parada: la que se deja se va rápido y la nueva entra cuando ya se la ve.
// En pantallas chicas las fichas son largas y van en su flujo: cada una queda mientras esté en pantalla.
const aLaVista = new Set();
const visor = new IntersectionObserver((entradasVistas) => {
    for (const entrada of entradasVistas) {
        if (entrada.isIntersecting) aLaVista.add(entrada.target);
        else aLaVista.delete(entrada.target);
    }
    mostrarFichas();
}, { rootMargin: '-8% 0px -14% 0px' });

function mostrarFichas() {
    bloques.forEach((bloque, i) => {
        if (!bloque) return;
        const visible = aLaVista.has(bloque) && (angosta.matches || i === parada);
        bloque.classList.toggle('es-visible', visible);
    });
}

const enlaces = [...document.querySelectorAll('.nav__enlace')];
const GRUPOS = { orbita: 'proyectos', fadely: 'proyectos', hefesto: 'proyectos', arduino: 'proyectos', 'sobre-mi': 'sobre-mi', contacto: 'contacto' };

function cambiarParada(nueva) {
    parada = nueva;
    mostrarFichas();
    const grupo = GRUPOS[tramos[parada].id];
    enlaces.forEach((enlace) => {
        const actual = enlace.dataset.grupo === grupo;
        enlace.classList.toggle('es-actual', actual);
        if (actual) enlace.setAttribute('aria-current', 'true');
        else enlace.removeAttribute('aria-current');
    });
    marcarMenu();
}

// ----- el indicador del menú, que se desliza de un ítem al otro -----
const nav = document.querySelector('.nav');
const marca = document.createElement('span');
marca.className = 'nav__marca';
marca.setAttribute('aria-hidden', 'true');
nav?.prepend(marca);
let sobreEnlace = null;

function marcarMenu() {
    if (!nav) return;
    const destino = sobreEnlace || enlaces.find((enlace) => enlace.classList.contains('es-actual'));
    if (!destino) {
        marca.style.opacity = '0';
        return;
    }
    const izquierda = destino.offsetLeft;
    const derecha = nav.offsetWidth - izquierda - destino.offsetWidth;
    marca.style.opacity = '1';
    marca.style.clipPath = `inset(0 ${derecha}px 0 ${izquierda}px round 6px)`;
}

enlaces.forEach((enlace) => {
    enlace.addEventListener('pointerenter', () => {
        sobreEnlace = enlace;
        marcarMenu();
    });
    enlace.addEventListener('pointerleave', () => {
        sobreEnlace = null;
        marcarMenu();
    });
});

// ===== Menú en pantallas chicas =====
const menuBoton = $('menuBoton');
const menu = $('menu');

function abrirMenu(abierto) {
    if (!menu || !menuBoton) return;
    menu.hidden = !abierto;
    menuBoton.setAttribute('aria-expanded', String(abierto));
    menuBoton.setAttribute('aria-label', abierto ? 'Cerrar menú' : 'Abrir menú');
    document.body.style.overflow = abierto ? 'hidden' : '';
}

menuBoton?.addEventListener('click', () => abrirMenu(menuBoton.getAttribute('aria-expanded') !== 'true'));
menu?.addEventListener('click', (e) => {
    if (e.target.closest('a')) abrirMenu(false);
});
angosta.addEventListener('change', () => {
    abrirMenu(false);
    mostrarFichas();
});

// ===== Capturas: pestañas, inclinación con el puntero y un parallax leve =====
document.querySelectorAll('[data-capturas]').forEach((figura) => {
    const botones = [...figura.querySelectorAll('[data-captura]')];
    const imagenes = [...figura.querySelectorAll('.captura__pantalla img')];
    botones.forEach((boton) => {
        boton.addEventListener('click', () => {
            const cual = Number(boton.dataset.captura);
            botones.forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
            imagenes.forEach((imagen, i) => {
                imagen.hidden = i !== cual;
            });
        });
    });
});

const capturas = [...document.querySelectorAll('.captura')];

if (punteroFino && !quieto && !liviana) {
    capturas.forEach((figura) => {
        figura.addEventListener('pointermove', (e) => {
            const caja = figura.getBoundingClientRect();
            const x = (e.clientX - caja.left) / caja.width - 0.5;
            const y = (e.clientY - caja.top) / caja.height - 0.5;
            figura.style.setProperty('--gx', `${(-y * 5).toFixed(2)}deg`);
            figura.style.setProperty('--gy', `${(x * 6).toFixed(2)}deg`);
        });
        figura.addEventListener('pointerleave', () => {
            figura.style.setProperty('--gx', '0deg');
            figura.style.setProperty('--gy', '0deg');
        });
    });

    // los botones se dejan atraer un poco por el puntero
    document.querySelectorAll('.btn').forEach((boton) => {
        boton.addEventListener('pointermove', (e) => {
            const caja = boton.getBoundingClientRect();
            const x = e.clientX - (caja.left + caja.width / 2);
            const y = e.clientY - (caja.top + caja.height / 2);
            boton.style.setProperty('--ix', `${(x * 0.22).toFixed(1)}px`);
            boton.style.setProperty('--iy', `${(y * 0.3).toFixed(1)}px`);
        });
        boton.addEventListener('pointerleave', () => {
            boton.style.setProperty('--ix', '0px');
            boton.style.setProperty('--iy', '0px');
        });
    });
}

function moverCapturas() {
    if (quieto) return;
    for (const figura of capturas) {
        const caja = figura.getBoundingClientRect();
        if (caja.bottom < 0 || caja.top > alto) continue;
        const centro = (caja.top + caja.height / 2 - alto / 2) / alto;
        figura.style.setProperty('--py', `${(centro * -14).toFixed(1)}px`);
    }
}

// ===== Cursor propio (solo con mouse): un punto y un aro que crece sobre lo que se puede usar =====
let cursor = null;

if (punteroFino && !quieto && !liviana) {
    const punto = document.createElement('div');
    punto.className = 'cursor';
    const aro = document.createElement('div');
    aro.className = 'cursor__aro';
    const palabra = document.createElement('span');
    aro.append(palabra);
    document.body.append(aro, punto);
    raiz.classList.add('con-cursor');

    cursor = { x: -100, y: -100, ax: -100, ay: -100, punto, aro, visto: false };

    window.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        cursor.x = e.clientX;
        cursor.y = e.clientY;
        if (!cursor.visto) {
            cursor.ax = cursor.x;
            cursor.ay = cursor.y;
            cursor.visto = true;
            raiz.classList.add('cursor-visto');
        }

        const sobre = e.target instanceof Element ? e.target : null;
        const campo = sobre?.closest('input:not([type=range]):not([type=checkbox]), textarea');
        const usable = sobre?.closest('a, button, label, input, .captura');
        let texto = '';
        if (sobre?.closest('.captura, a[target=_blank]')) texto = 'ver';
        else if (sobre?.id === 'escena' && escena) texto = 'arrastrá';
        aro.classList.toggle('es-activo', Boolean(usable) || Boolean(texto));
        aro.classList.toggle('con-palabra', Boolean(texto));
        if (texto) palabra.textContent = texto;
        raiz.classList.toggle('cursor-en-campo', Boolean(campo));
    }, { passive: true });

    document.addEventListener('pointerleave', () => raiz.classList.remove('cursor-visto'));
    document.addEventListener('pointerenter', () => cursor.visto && raiz.classList.add('cursor-visto'));
    window.addEventListener('pointerdown', () => aro.classList.add('es-presion'));
    window.addEventListener('pointerup', () => aro.classList.remove('es-presion'));
}

function moverCursor(dt) {
    if (!cursor) return;
    const k = 1 - Math.exp(-dt * 16);
    cursor.ax += (cursor.x - cursor.ax) * k;
    cursor.ay += (cursor.y - cursor.ay) * k;
    cursor.punto.style.transform = `translate3d(${cursor.x}px, ${cursor.y}px, 0)`;
    cursor.aro.style.transform = `translate3d(${cursor.ax.toFixed(1)}px, ${cursor.ay.toFixed(1)}px, 0)`;
}

// ===== Salida hacia el selector de versiones: un velo breve antes de irse =====
document.addEventListener('click', (e) => {
    const vuelta = e.target instanceof Element ? e.target.closest('.volver-versiones') : null;
    if (!vuelta || quieto || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    raiz.classList.add('saliendo');
    setTimeout(() => {
        location.href = vuelta.href;
    }, 240);
});
// (si se vuelve con el botón de atrás, la página no queda velada)
window.addEventListener('pageshow', () => raiz.classList.remove('saliendo'));

// ===== La interfaz de la impresora =====
const maquina = $('maquina');
const regla = $('regla');
const ui = {
    nombre: $('estadoNombre'),
    fase: $('estadoFase'),
    luz: $('estadoLuz'),
    barra: $('estadoBarra'),
    capa: $('estadoCapa'),
    filamento: $('estadoFilamento'),
    tiempo: $('estadoTiempo'),
    temperatura: $('estadoTemperatura'),
    gcode: $('gcode'),
    reglaTotal: $('reglaTotal'),
    reglaValor: $('reglaValor'),
    leyenda: $('leyenda'),
};

const FASES = { calentando: 'calentando', imprimiendo: 'imprimiendo', cinta: 'avanzando la cinta', lista: 'terminada', pausa: 'en pausa' };
const numero = (valor, decimales = 0) => valor.toLocaleString('es-AR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
const duracion = (segundos) => {
    const minutos = Math.round(segundos / 60);
    return minutos >= 60 ? `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, '0')} min` : `${minutos} min`;
};

// la línea de G-code corre como una cinta: la anterior sube y se va, la nueva entra desde abajo
const renglonG = [document.createElement('span'), document.createElement('span')];
renglonG.forEach((span) => ui.gcode?.append(span));
let turnoG = 0;
let ultimoG = '';
let ultimaVezG = 0;

function pintarGcode(linea, ahora) {
    if (!ui.gcode || linea === ultimoG || ahora - ultimaVezG < 240) return;
    ultimoG = linea;
    ultimaVezG = ahora;
    const entra = renglonG[turnoG];
    const sale = renglonG[1 - turnoG];
    turnoG = 1 - turnoG;
    entra.textContent = linea;
    entra.className = 'entra';
    sale.className = 'sale';
}

let reglaEnUso = 0;
let piezaVista = -1;

function pintarLectura(l, ahora) {
    if (!l) return;
    if (l.pieza !== piezaVista) {
        piezaVista = l.pieza;
        ui.nombre.textContent = l.nombre;
        regla.max = String(l.capas);
        ui.reglaTotal.textContent = String(l.capas);
    }
    ui.fase.textContent = FASES[l.fase] || '';
    ui.luz.dataset.fase = l.fase === 'lista' ? 'lista' : l.fase === 'pausa' ? 'pausa' : 'imprimiendo';
    ui.barra.style.transform = `scaleX(${l.avance.toFixed(4)})`;
    ui.capa.textContent = `Capa ${l.capa} de ${l.capas}`;
    ui.filamento.textContent = `${numero(l.filamento, 2)} m de filamento`;
    ui.tiempo.textContent = `${duracion(l.segundos)} de impresión`;
    ui.temperatura.textContent = `${Math.round(l.temperatura)} °C · cama ${Math.round(l.cama)} °C`;
    pintarGcode(l.gcode, ahora);

    // el deslizador acompaña, salvo mientras lo están moviendo
    if (ahora - reglaEnUso > 500) regla.value = String(l.capa);
    const tramo = limitar(l.capas ? Number(regla.value) / l.capas : 0);
    ui.reglaValor.textContent = regla.value;
    ui.reglaValor.parentElement.style.setProperty('--p', tramo.toFixed(4));
}

// mover el deslizador es mover la página: una capa es un tramo de scroll
regla?.addEventListener('input', () => {
    if (!escena) return;
    reglaEnUso = performance.now();
    const pieza = escena.lectura().pieza;
    const avance = escena.avanceDeCapa(pieza, Number(regla.value));
    if (pieza === 0) {
        escena.fijarNombre(avance);
        return;
    }
    const entrada = IMPRIME.desde + avance * (IMPRIME.hasta - IMPRIME.desde);
    window.scrollTo({ top: arribas[pieza] - alto + entrada * alto, behavior: 'instant' });
});

document.querySelectorAll('.vista__opcion').forEach((boton) => {
    boton.addEventListener('click', () => {
        const porTipo = boton.dataset.vista === 'tipo';
        document.querySelectorAll('.vista__opcion').forEach((b) => b.setAttribute('aria-pressed', String(b === boton)));
        ui.leyenda.hidden = !porTipo;
        escena?.vista(porTipo);
    });
});

$('verViajes')?.addEventListener('change', (e) => escena?.viajes(e.target.checked));

// el formulario avisa por la pantalla de la impresora, como un M117
window.addEventListener('sitio:mensaje', (e) => {
    const texto = e.detail === 'enviado' ? 'M117 Mensaje enviado' : 'M117 No se pudo enviar';
    ultimaVezG = 0;
    pintarGcode(texto, performance.now());
    ultimaVezG = performance.now() + 2600;
});

// ===== La escena =====
let escena = null;
const lienzo = $('escena');

function puedeDibujar() {
    try {
        const prueba = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: !pedida });
        prueba?.getExtension('WEBGL_lose_context')?.loseContext();
        return Boolean(prueba);
    } catch (_) {
        return false;
    }
}

function sinEscena() {
    escena = null;
    trazador.terminar();
    raiz.classList.add('sin-escena');
    raiz.classList.remove('con-escena-lista');
    if (maquina) maquina.hidden = true;
}

// el lugar que le queda libre a la pieza: a la derecha del texto en escritorio, arriba en pantallas chicas
function zonaLibre() {
    const ancho = window.innerWidth;
    if (angosta.matches) {
        // la pieza va arriba del texto del inicio: se mide dónde empieza (en un teléfono bajito queda poco lugar)
        const texto = bloques[0] ? bloques[0].getBoundingClientRect().top + window.scrollY : alto * 0.5;
        return { x: 0, y: 60, w: ancho, h: Math.max(120, Math.min(alto * 0.5 - 64, texto - 60 - 18)) };
    }
    const borde = bloques[1]?.getBoundingClientRect();
    const izquierda = Math.min(ancho * 0.52, (borde ? borde.left + borde.width : ancho * 0.45) + 24);
    return { x: izquierda, y: 68, w: ancho - izquierda - 56, h: alto - 68 - 38 };
}

async function encender() {
    if (!lienzo || !puedeDibujar()) {
        sinEscena();
        return;
    }
    try {
        const { crearEscena } = await import('./escena.js');
        escena = await crearEscena({
            lienzo,
            liviana,
            quieto,
            laboratorio,
            trazador,
            // la apertura (el cabezal busca el origen y arranca el nombre) se ve una sola vez por visita
            apertura: !quieto && !sessionStorage.getItem('capas:apertura') && window.scrollY < 40,
        });
        sessionStorage.setItem('capas:apertura', '1');
        escena.zona(zonaLibre());
        raiz.classList.add('con-escena-lista');
        if (maquina) maquina.hidden = false;
        requestAnimationFrame(() => raiz.classList.add('maquina-encendida'));
        if (laboratorio) window.lab = escena.lab;
    } catch (error) {
        console.warn('La escena no pudo arrancar:', error);
        sinEscena();
    }
}

// (un contexto perdido —el teléfono le sacó la memoria— deja el fondo quieto)
lienzo?.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    sinEscena();
});

// girar la pieza arrastrando, como en un laminador (solo con mouse: en táctil, arrastrar es recorrer)
if (lienzo && punteroFino) {
    let arrastre = null;
    lienzo.addEventListener('pointerdown', (e) => {
        if (!escena || e.button !== 0) return;
        arrastre = { x: e.clientX, y: e.clientY };
        lienzo.setPointerCapture(e.pointerId);
        raiz.classList.add('girando');
    });
    lienzo.addEventListener('pointermove', (e) => {
        if (!arrastre || !escena) return;
        escena.girar(e.clientX - arrastre.x, e.clientY - arrastre.y);
        arrastre = { x: e.clientX, y: e.clientY };
    });
    const soltar = () => {
        arrastre = null;
        raiz.classList.remove('girando');
    };
    lienzo.addEventListener('pointerup', soltar);
    lienzo.addEventListener('pointercancel', soltar);
    window.addEventListener('pointermove', (e) => {
        escena?.puntero(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5);
    }, { passive: true });
}

// cualquier gesto saltea la apertura
['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((tipo) => {
    window.addEventListener(tipo, () => escena?.saltear(), { passive: true });
});

// ===== Teclado: las flechas pasan de una sección a la otra =====
document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'Escape' && menuBoton?.getAttribute('aria-expanded') === 'true') {
        abrirMenu(false);
        menuBoton.focus();
        return;
    }
    if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const destino = tramos[parada + (e.key === 'ArrowRight' ? 1 : -1)];
    if (!destino) return;
    e.preventDefault();
    destino.scrollIntoView();
});

// ===== El cuadro: todo lo que se mueve, una vez por refresco =====
let anterior = 0;
let ultimaLectura = 0;
let scrollPendiente = true;

window.addEventListener('scroll', () => {
    scrollPendiente = true;
}, { passive: true });

// En los teléfonos la barra del navegador aparece y se esconde al deslizar, y cada vez avisa un cambio de
// tamaño: si solo cambió un poco el alto no se toca nada, para que la pieza no salte.
let anchoMedido = window.innerWidth;

window.addEventListener('resize', () => {
    if (tactil && window.innerWidth === anchoMedido && Math.abs(window.innerHeight - alto) < 160) return;
    anchoMedido = window.innerWidth;
    medir();
    scrollPendiente = true;
    escena?.zona(zonaLibre());
    marcarMenu();
});

function cuadro(ahora) {
    requestAnimationFrame(cuadro);
    if (document.hidden) return;
    const dt = Math.min((ahora - (anterior || ahora)) / 1000, 0.1);
    anterior = ahora;

    if (scrollPendiente) {
        scrollPendiente = false;
        leerScroll();
        moverCapturas();
    }

    moverCursor(dt);

    if (escena) {
        escena.fijar(parada, avances);
        escena.cuadro(ahora, dt);
        if (ahora - ultimaLectura > 70) {
            ultimaLectura = ahora;
            pintarLectura(escena.lectura(), ahora);
        }
    }
}

// ===== Arranque =====
function arrancar() {
    prepararTodo();
    medir();
    // (las imágenes y las fuentes mueven los tramos: se vuelve a medir cuando cambian de alto)
    new ResizeObserver(() => {
        medir();
        scrollPendiente = true;
    }).observe(document.querySelector('main'));
    bloques.forEach((bloque) => bloque && visor.observe(bloque));
    leerScroll();
    cambiarParada(parada);
    requestAnimationFrame(cuadro);
    // (primero se pinta el texto: la escena arranca en el cuadro siguiente)
    requestAnimationFrame(() => setTimeout(encender, 0));
}

// los renglones se cortan con la fuente ya cargada; si tarda, se arranca igual
Promise.race([document.fonts.ready, new Promise((listo) => setTimeout(listo, 900))]).then(arrancar);
