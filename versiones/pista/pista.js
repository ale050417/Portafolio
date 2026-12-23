// Pista: el portafolio como una pista de competencia que recorre un seguidor de línea simulado.
// Este módulo maneja la página (secciones, menú, laboratorio, tablero) y corre el simulador;
// la escena 3D está en escena.js y se carga solo si el equipo puede con ella.
import { iniciarSitio } from '/versiones/comun/sitio.js';
import { DT, PRESETS, ROBOT, SINTONIA, arcoDe, avanzar, crearPista, crearRobot, sobreRieles, vueltaDeReferencia } from './simulador.js';
import { ESCALA_CM, LARGADA, PARADAS, TRAMOS } from './trazado.js';

// (el script del <head> mira esta marca: si no aparece, deja el sitio como si no hubiera JavaScript)
window.pistaArranco = true;

const root = document.documentElement;
const params = new URLSearchParams(location.search);
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches || params.get('lab') === 'quieto';
const $ = (id) => document.getElementById(id);

iniciarSitio();

// ===== Qué versión de la escena le toca a este equipo =====
function elegirCalidad() {
    const pedida = params.get('calidad');
    if (pedida === 'baja') return 'liviana';
    if (pedida === 'alta') return 'completa';
    if (pedida === 'sin') return null; // para probar cómo queda el sitio sin la escena
    // con el ahorro de datos activado, o una conexión muy lenta, la escena no se descarga
    const red = navigator.connection;
    if (red && (red.saveData || /2g/.test(red.effectiveType || ''))) return null;
    const tactil = matchMedia('(pointer: coarse)').matches;
    return tactil || innerWidth < 900 || (navigator.hardwareConcurrency || 8) <= 4 ? 'liviana' : 'completa';
}

function hayWebGL() {
    try {
        const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: !params.has('calidad') });
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return Boolean(gl);
    } catch (_) {
        return false;
    }
}

// ===== La pista y el robot =====
const pista = crearPista(TRAMOS, LARGADA);
const paradas = PARADAS.map((parada) => ({ ...parada, arco: pista.arcoDe(parada.tramo, parada.en) }));
const robot = crearRobot(pista, paradas[0].arco);
const plan = { modo: 'recorrido', destino: paradas[0].arco, sintonia: { ...SINTONIA } };

// ===== Secciones =====
const secciones = paradas.map((parada) => $(parada.id));
const enlaces = document.querySelectorAll('.menu__enlace');
const GRUPOS = { orbita: 'proyectos', fadely: 'proyectos', hefesto: 'proyectos', arduino: 'proyectos', 'sobre-mi': 'sobre-mi', contacto: 'contacto' };
let actual = 0;

function activar(indice) {
    actual = indice;
    const seccion = secciones[indice];
    const lado = seccion.classList.contains('parada--der') ? 'der' : 'izq';
    document.body.dataset.lado = lado;
    enlaces.forEach((enlace) => enlace.classList.toggle('is-activo', enlace.dataset.grupo === GRUPOS[seccion.id]));
    $('tablero').classList.toggle('is-izq', lado === 'der');
}

// Las piezas de cada sección entran de a una. El orden es el del documento; el retardo lo pone la hoja de
// estilos a partir de --i.
secciones.forEach((seccion) => {
    seccion.querySelectorAll('.hero > *, .panel > :not(.panel__cuerpo, .ficha, .trayectoria), .panel__cuerpo > :not(.ficha), .ficha > div, .trayectoria > li')
        .forEach((pieza, i) => {
            pieza.classList.add('entra');
            pieza.style.setProperty('--i', i);
        });
});

if ('IntersectionObserver' in window) {
    // la sección que cruza el centro de la pantalla es la actual
    const centro = new IntersectionObserver((entradas) => {
        entradas.forEach((entrada) => {
            if (entrada.isIntersecting) activar(secciones.indexOf(entrada.target));
        });
    }, { rootMargin: '-50% 0px -50% 0px' });
    // el contenido de una sección entra cuando asoma y se retira cuando se va: al volver, entra de nuevo
    const asoma = new IntersectionObserver((entradas) => {
        entradas.forEach((entrada) => entrada.target.classList.toggle('is-vista', entrada.isIntersecting));
    }, { rootMargin: '-14% 0px -14% 0px' });
    secciones.forEach((seccion) => {
        centro.observe(seccion);
        asoma.observe(seccion);
    });
} else {
    secciones.forEach((seccion) => seccion.classList.add('is-vista'));
}
activar(0);

const cabecera = $('cabecera');
const angosto = () => innerWidth < 900;
const suave = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

// Qué parte de la pantalla le queda a la escena, de −1 a 1: [izquierda, derecha, abajo, arriba]. En pantallas
// anchas el contenido ocupa una columna a un costado; en las angostas sube desde abajo. La escena encuadra
// ahí al robot y a su exhibidor. Sin parada, es el laboratorio.
function cuadroLibre(parada) {
    const w = innerWidth;
    const techo = 1 - 2 * (cabecera.offsetHeight + 16) / innerHeight;
    if (!parada) return angosto() ? [-0.9, 0.9, -0.1, techo] : [-0.94, 1 - 2 * 400 / w, -0.84, techo];
    if (angosto()) {
        if (parada.id !== 'inicio') return [-0.86, 0.86, -0.34, techo];
        // en el inicio la escena va arriba del texto: se mide dónde empieza, porque en un teléfono bajito
        // el texto ocupa casi toda la pantalla
        const texto = $('inicio').firstElementChild.getBoundingClientRect().top + scrollY;
        const piso = 1 - 2 * (texto - 8) / innerHeight;
        return [-0.84, 0.84, Math.min(piso, techo - 0.3), techo];
    }
    const caja = $(parada.id).firstElementChild.getBoundingClientRect();
    if (parada.panel === 'izq') return [Math.min(0.24, caja.right / w * 2 - 1 + 0.05), 0.95, -0.6, techo];
    return [-0.95, Math.max(-0.24, caja.left / w * 2 - 1 - 0.05), -0.6, techo];
}

// El scroll le marca al robot hasta dónde tiene que llegar. Cada sección tiene su ancla: en pantallas anchas
// es su centro; en las angostas el contenido sube desde abajo y tapa la escena, así que el robot tiene que
// estar en la parada antes, cuando el panel recién asoma.
let anclas = [];

function medirAnclas() {
    anclas = secciones.map((seccion, i) => {
        const caja = seccion.getBoundingClientRect();
        const arriba = caja.top + scrollY;
        return angosto() && i ? arriba - innerHeight * 0.2 : arriba + caja.height / 2;
    });
}

function destinoDelScroll() {
    const y = scrollY + innerHeight / 2;
    if (y <= anclas[0]) return paradas[0].arco;
    for (let i = 1; i < anclas.length; i++) {
        if (y <= anclas[i]) {
            const t = (y - anclas[i - 1]) / (anclas[i] - anclas[i - 1]);
            // el robot espera en cada parada mientras se lee y hace el viaje en el medio
            const viaje = angosto() ? suave(0.12, 0.86, t) : suave(0.2, 0.8, t);
            return paradas[i - 1].arco + (paradas[i].arco - paradas[i - 1].arco) * viaje;
        }
    }
    return paradas[paradas.length - 1].arco;
}

let scrollPendiente = false;
let tapada = false; // el contenido cubre toda la pantalla (pasa en las angostas): no hace falta pintar la escena

function alScroll() {
    scrollPendiente = false;
    cabecera.classList.toggle('is-pegada', scrollY > 40);
    if (plan.modo === 'recorrido') plan.destino = destinoDelScroll();
    tapada = angosto() && secciones.some((seccion, i) => {
        if (!i) return false;
        const caja = seccion.firstElementChild.getBoundingClientRect();
        return caja.top <= cabecera.offsetHeight && caja.bottom >= innerHeight;
    });
    // con el laboratorio abierto, si la página se mueve mucho es que quieren volver al contenido
    if (labAbierto && Math.abs(scrollY - labScroll) > 160) cerrarLab();
}

addEventListener('scroll', () => {
    if (scrollPendiente) return;
    scrollPendiente = true;
    requestAnimationFrame(alScroll);
}, { passive: true });

addEventListener('resize', () => {
    medirAnclas();
    alScroll();
});

// (las imágenes y las tipografías cambian las alturas: se vuelve a medir cuando terminan de cargar)
addEventListener('load', () => {
    medirAnclas();
    alScroll();
});
document.fonts?.ready.then(() => {
    medirAnclas();
    alScroll();
});

// ===== Menú en pantallas chicas =====
const abrirMenu = $('abrirMenu');
const menuMovil = $('menuMovil');

function ponerMenu(abierto) {
    menuMovil.hidden = !abierto;
    abrirMenu.setAttribute('aria-expanded', String(abierto));
    abrirMenu.setAttribute('aria-label', abierto ? 'Cerrar menú' : 'Abrir menú');
    document.body.classList.toggle('menu-abierto', abierto);
}

abrirMenu.addEventListener('click', () => ponerMenu(abrirMenu.getAttribute('aria-expanded') !== 'true'));
menuMovil.addEventListener('click', (e) => {
    if (e.target.closest('a, button')) ponerMenu(false);
});
matchMedia('(min-width: 900px)').addEventListener('change', (e) => {
    if (e.matches) ponerMenu(false);
});

// ===== Teclado: las flechas pasan de una parada a la otra; Escape cierra lo que esté abierto =====
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (abrirMenu.getAttribute('aria-expanded') === 'true') {
            ponerMenu(false);
            abrirMenu.focus();
        } else if (labAbierto) {
            cerrarLab();
        }
        return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select, summary, [contenteditable]')) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const siguiente = secciones[actual + (e.key === 'ArrowRight' ? 1 : -1)];
    if (!siguiente || labAbierto) return;
    e.preventDefault();
    siguiente.scrollIntoView();
});

// ===== Avisos =====
const aviso = $('aviso');
let avisoReloj = 0;

function avisar(texto) {
    aviso.textContent = texto;
    aviso.hidden = false;
    clearTimeout(avisoReloj);
    avisoReloj = setTimeout(() => { aviso.hidden = true; }, 2800);
}

// ===== Laboratorio =====
const lab = $('laboratorio');
const botonLab = $('abrirLab');
const formato = (valor, decimales) => valor.toFixed(decimales).replace('.', ',');
const conSigno = (valor, decimales = 2) => `${valor < 0 ? '−' : '+'}${Math.abs(valor).toFixed(decimales)}`;
let labAbierto = false;
let labScroll = 0;
let labVolver = null;

const controles = {
    kp: { entrada: $('kp'), salida: $('kpValor'), decimales: 1 },
    ki: { entrada: $('ki'), salida: $('kiValor'), decimales: 1 },
    kd: { entrada: $('kd'), salida: $('kdValor'), decimales: 2 },
    velocidad: { entrada: $('velocidad'), salida: $('velocidadValor'), decimales: 2 },
};

function pintarControles() {
    Object.entries(controles).forEach(([clave, { entrada, salida, decimales }]) => {
        const valor = plan.sintonia[clave];
        entrada.value = valor;
        // la velocidad se muestra en metros por segundo (una unidad de la escena son 15 cm)
        salida.textContent = clave === 'velocidad' ? `${formato(valor * ESCALA_CM / 100, 2)} m/s` : formato(valor, decimales);
    });
    $('cKp').textContent = plan.sintonia.kp.toFixed(1);
    $('cKi').textContent = plan.sintonia.ki.toFixed(1);
    $('cKd').textContent = plan.sintonia.kd.toFixed(2);
    // el preset queda marcado solo si las ganancias coinciden con las suyas
    let nota = '';
    document.querySelectorAll('#presets button').forEach((boton) => {
        const preset = PRESETS.find((p) => p.id === boton.dataset.preset);
        const igual = ['kp', 'ki', 'kd'].every((k) => Math.abs(preset[k] - plan.sintonia[k]) < 1e-6);
        boton.setAttribute('aria-pressed', String(igual));
        if (igual) nota = preset.nota;
    });
    $('presetNota').textContent = nota || 'Sintonía a mano.';
}

PRESETS.forEach((preset) => {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.dataset.preset = preset.id;
    boton.textContent = preset.nombre;
    boton.addEventListener('click', () => {
        Object.assign(plan.sintonia, { kp: preset.kp, ki: preset.ki, kd: preset.kd });
        pintarControles();
    });
    $('presets').appendChild(boton);
});

Object.entries(controles).forEach(([clave, { entrada }]) => {
    entrada.addEventListener('input', () => {
        plan.sintonia[clave] = Number(entrada.value);
        pintarControles();
    });
});

$('restablecer').addEventListener('click', () => {
    Object.assign(plan.sintonia, SINTONIA);
    pintarControles();
});

// --- vuelta libre: el robot gira solo y se cronometra ---
const botonVuelta = $('vueltaLibre');
const vuelta = { cruce: null, ultima: null, mejor: null, referencia: null, vueltas: 0 };

function ponerLibre(activa) {
    if (activa === (plan.modo === 'libre')) return;
    plan.modo = activa ? 'libre' : 'recorrido';
    botonVuelta.setAttribute('aria-pressed', String(activa));
    botonVuelta.querySelector('.btn__texto').textContent = activa ? 'Detener' : 'Largar vuelta libre';
    vuelta.cruce = null;
    vuelta.vueltas = robot.vueltas;
    if (activa) {
        $('vueltaNota').textContent = 'El cronómetro arranca cuando cruza la largada.';
    } else {
        // vuelve al recorrido: la longitud de arco se cuenta de nuevo desde la largada
        robot.vueltas = 0;
        plan.destino = destinoDelScroll();
        $('vueltaNota').textContent = 'La referencia es la vuelta que da el simulador con la sintonía de fábrica.';
    }
}

botonVuelta.addEventListener('click', () => ponerLibre(plan.modo !== 'libre'));

function alCruzarLaLargada() {
    if (vuelta.cruce !== null) {
        vuelta.ultima = robot.t - vuelta.cruce;
        const record = vuelta.mejor === null || vuelta.ultima < vuelta.mejor;
        if (record) vuelta.mejor = vuelta.ultima;
        $('tVuelta').textContent = formato(vuelta.ultima, 2);
        $('tMejor').textContent = formato(vuelta.mejor, 2);
        if (vuelta.referencia) {
            const diferencia = vuelta.ultima - vuelta.referencia;
            $('vueltaNota').textContent = diferencia < 0
                ? `Le sacaste ${formato(-diferencia, 2)} s a la referencia.`
                : `Quedó a ${formato(diferencia, 2)} s de la referencia.`;
        }
    }
    vuelta.cruce = robot.t;
}

function abrirLab(desde) {
    if (labAbierto || !escena) return;
    labAbierto = true;
    labScroll = scrollY;
    labVolver = desde || document.activeElement;
    lab.hidden = false;
    botonLab.setAttribute('aria-expanded', 'true');
    document.body.classList.add('lab-abierto');
    pintarControles();
    $('cerrarLab').focus({ preventScroll: true });
}

function cerrarLab() {
    if (!labAbierto) return;
    labAbierto = false;
    ponerLibre(false);
    lab.hidden = true;
    botonLab.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('lab-abierto');
    labVolver?.focus?.({ preventScroll: true });
}

botonLab.addEventListener('click', () => abrirLab(botonLab));
$('cerrarLab').addEventListener('click', cerrarLab);
document.querySelectorAll('[data-abrir-lab]').forEach((boton) => boton.addEventListener('click', () => abrirLab(boton)));

// ===== Tablero y lecturas =====
const celdas = [...document.querySelectorAll('#sensores i')];
const mapaRobot = $('mapaRobot');
const mapa = { x0: 0, z0: 0, escala: 1, dx: 0, dz: 0 };

function dibujarMapa() {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < pista.n; i++) {
        minX = Math.min(minX, pista.x[i]); maxX = Math.max(maxX, pista.x[i]);
        minZ = Math.min(minZ, pista.z[i]); maxZ = Math.max(maxZ, pista.z[i]);
    }
    mapa.escala = Math.min(92 / (maxX - minX), 56 / (maxZ - minZ));
    mapa.dx = (100 - (maxX - minX) * mapa.escala) / 2 - minX * mapa.escala;
    mapa.dz = (64 - (maxZ - minZ) * mapa.escala) / 2 - minZ * mapa.escala;
    let d = '';
    for (let i = 0; i < pista.n; i += 12) {
        d += `${i ? 'L' : 'M'}${(pista.x[i] * mapa.escala + mapa.dx).toFixed(1)} ${(pista.z[i] * mapa.escala + mapa.dz).toFixed(1)}`;
    }
    $('mapaPista').setAttribute('d', `${d}Z`);
}

const MODOS = { pid: 'siguiendo la línea', giro: 'pegando la vuelta', traslado: 'traslado' };
let pintado = 0;

function pintarTablero(ahora) {
    if (ahora - pintado < 70) return;
    pintado = ahora;
    const v = (robot.vi + robot.vd) / 2;
    celdas.forEach((celda, i) => {
        celda.style.background = `rgba(255,255,255,${(0.13 + 0.87 * robot.lecturas[i]).toFixed(2)})`;
    });
    $('tVelocidad').textContent = formato(Math.abs(v) * ESCALA_CM / 100, 2);
    $('tModo').textContent = plan.modo === 'libre' && robot.modo === 'pid' ? 'vuelta libre' : Math.abs(v) < 0.05 && robot.modo === 'pid' ? 'en la parada' : MODOS[robot.modo];
    mapaRobot.setAttribute('cx', (robot.x * mapa.escala + mapa.dx).toFixed(1));
    mapaRobot.setAttribute('cy', (robot.z * mapa.escala + mapa.dz).toFixed(1));

    if (!labAbierto) return;
    const pwm = (valor) => Math.round(Math.max(0, Math.min(1, valor / ROBOT.vMotor)) * 255);
    $('bError').style.transform = `translateX(${(robot.error * 78).toFixed(1)}px)`;
    $('vError').textContent = conSigno(robot.error).replace('.', ',');
    $('bIzq').style.transform = `scaleX(${(pwm(robot.cmdI) / 255).toFixed(3)})`;
    $('bDer').style.transform = `scaleX(${(pwm(robot.cmdD) / 255).toFixed(3)})`;
    $('vMotores').textContent = `${pwm(robot.cmdI)} · ${pwm(robot.cmdD)}`;
    $('cError').textContent = conSigno(robot.error);
    $('cP').textContent = conSigno(robot.p);
    $('cI').textContent = conSigno(robot.i);
    $('cD').textContent = conSigno(robot.d);
    $('cIzq').textContent = pwm(robot.cmdI);
    $('cDer').textContent = pwm(robot.cmdD);
    if (plan.modo === 'libre' && vuelta.cruce !== null) $('tVuelta').textContent = formato(robot.t - vuelta.cruce, 2);
}

// El recorrido del sitio es una vuelta a la pista: el cronómetro de la meta la mide de verdad, desde que el
// robot deja la largada hasta que llega a contacto.
const visita = { salida: 0, llegada: 0 };

function cronometrar(ahora, arco) {
    // (con menos movimiento el robot no recorre la pista, aparece en cada parada: no hay vuelta que medir)
    if (quieto || plan.modo !== 'recorrido' || visita.llegada) return;
    if (!visita.salida) {
        if (arco > paradas[0].arco + 0.6) visita.salida = ahora;
        return;
    }
    if (arco < paradas[paradas.length - 1].arco - 0.25) return;
    visita.llegada = ahora;
    const segundos = (visita.llegada - visita.salida) / 1000;
    const minutos = Math.floor(segundos / 60);
    const resto = Math.round(segundos - minutos * 60);
    const nota = $('tVisita');
    nota.textContent = minutos
        ? `Diste la vuelta a la pista en ${minutos} min ${resto} s.`
        : `Diste la vuelta a la pista en ${formato(segundos, 1)} s.`;
    nota.hidden = false;
}

function textoDelReloj(ahora) {
    if (plan.modo === 'libre') {
        const t = vuelta.cruce !== null ? robot.t - vuelta.cruce : 0;
        return Math.min(99.99, t).toFixed(2).padStart(5, '0');
    }
    const t = visita.salida ? ((visita.llegada || ahora) - visita.salida) / 1000 : 0;
    if (t < 100) return t.toFixed(2).padStart(5, '0');
    const minutos = Math.min(99, Math.floor(t / 60));
    return `${minutos}:${(t - minutos * 60).toFixed(1).padStart(4, '0')}`;
}

// ===== El lazo principal =====
let escena = null;
let cuadro = 0;
let previo = 0;
let acumulado = 0;
const estado = { robot, arco: 0, libre: false, lab: false, parada: 0, reloj: '00.00' };

// en qué parada está detenido el robot (−1 si va en viaje)
function paradaActual() {
    if (plan.modo !== 'recorrido' || Math.abs(robot.vi + robot.vd) / 2 > 2.5) return -1;
    return paradas.findIndex((parada) => Math.abs(estado.arco - parada.arco) < 1.1);
}

function simular(dt) {
    if (quieto && plan.modo === 'recorrido') {
        // con menos movimiento, el robot aparece directamente en cada parada
        sobreRieles(robot, pista, plan.destino, 1);
        return;
    }
    acumulado += dt;
    let pasos = 0;
    while (acumulado >= DT && pasos < 30) {
        acumulado -= DT;
        pasos += 1;
        const antes = robot.vueltas;
        if (avanzar(robot, pista, plan, DT) === 'fuera') {
            avisar('Perdió la línea. Vuelve a la pista.');
            const arco = arcoDe(robot, pista);
            sobreRieles(robot, pista, plan.modo === 'libre' ? arco : Math.max(paradas[0].arco, Math.min(paradas[6].arco, arco)), plan.modo === 'libre' ? 1 : robot.sentido);
            vuelta.cruce = null;
            vuelta.vueltas = robot.vueltas;
            break;
        }
        if (plan.modo === 'libre' && robot.vueltas > antes) alCruzarLaLargada();
    }
    if (pasos === 30) acumulado = 0;
}

function tic(ahora) {
    cuadro = requestAnimationFrame(tic);
    const dt = Math.min(0.1, Math.max(0.001, (ahora - (previo || ahora)) / 1000));
    previo = ahora;
    simular(dt);
    pintarTablero(ahora);
    estado.arco = arcoDe(robot, pista);
    estado.libre = plan.modo === 'libre';
    estado.lab = labAbierto;
    estado.parada = paradaActual();
    cronometrar(ahora, estado.arco);
    estado.reloj = textoDelReloj(ahora);
    escena.cuadro(dt, estado, !tapada || labAbierto);
}

function andar() {
    if (!escena || cuadro || document.hidden) return;
    previo = 0;
    cuadro = requestAnimationFrame(tic);
}

function parar() {
    cancelAnimationFrame(cuadro);
    cuadro = 0;
}

// (con la pestaña oculta no se dibuja ni se simula)
document.addEventListener('visibilitychange', () => (document.hidden ? parar() : andar()));

// ===== Arranque =====
function sinEscena() {
    root.classList.add('sin-3d', 'is-lista');
    root.classList.remove('is-cargando', 'con-3d', 'con-escena', 'completa', 'liviana');
}

async function arrancar() {
    medirAnclas();
    alScroll();
    const calidad = elegirCalidad();
    if (!calidad || !hayWebGL()) {
        sinEscena();
        return;
    }
    // si la escena tarda, el sitio se abre igual con la foto fija y la escena aparece cuando llega
    const espera = setTimeout(sinEscena, 3000);
    try {
        const { crearEscena } = await import('./escena.js');
        // (la clase va antes de crear la escena: el encuadre mide la columna de texto ya con su forma final)
        root.classList.add(calidad === 'completa' ? 'completa' : 'liviana', 'con-escena');
        escena = await crearEscena({ canvas: $('escena'), pista, paradas, completa: calidad === 'completa', quieto, libre: cuadroLibre });
    } catch (error) {
        clearTimeout(espera);
        console.error('La escena no pudo arrancar:', error);
        sinEscena();
        return;
    }
    clearTimeout(espera);

    dibujarMapa();
    pintarControles();
    $('tablero').hidden = false;
    if (params.get('lab') === 'fijo') escena.fijar(true);

    // un primer cuadro ya dibujado antes de destapar el sitio
    // (si la escena tardó y el sitio ya se había abierto con la foto fija, vuelve a su forma con escena)
    root.classList.add(calidad === 'completa' ? 'completa' : 'liviana', 'con-escena');
    root.classList.remove('sin-3d');
    medirAnclas();
    escena.componer();
    estado.arco = arcoDe(robot, pista);
    estado.parada = paradaActual();
    escena.cuadro(0.016, estado);
    root.classList.remove('is-cargando');
    root.classList.add('con-3d', 'is-lista');
    escena.encender();
    andar();

    // la vuelta de referencia se calcula de verdad, corriendo el simulador sin dibujar
    const calcular = () => {
        const referencia = vueltaDeReferencia(pista, SINTONIA);
        vuelta.referencia = referencia.tiempo;
        $('tReferencia').textContent = referencia.tiempo ? formato(referencia.tiempo, 2) : '—';
    };
    if ('requestIdleCallback' in window) requestIdleCallback(calcular, { timeout: 2500 });
    else setTimeout(calcular, 800);

    if (params.has('lab')) {
        window.lab = {
            stats: () => escena.stats(),
            robot, plan, pista, paradas, escena,
            abrir: abrirLab,
            cerrar: cerrarLab,
            libre: ponerLibre,
        };
    }
}

// si se pierde el contexto de WebGL (el teléfono se quedó sin memoria), queda la foto fija
$('escena').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    parar();
    escena = null;
    sinEscena();
});

arrancar();
