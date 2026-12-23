// La escena: una pista de competencia sobre una tarima de melamina negra, con lámparas colgantes,
// los exhibidores de cada proyecto y el robot. Todo modelado en código, sin archivos 3D.
//
// Hay dos versiones:
//   completa  materiales físicos con mapa de entorno, luces reales, sombras, reflejo en la mesa y bloom
//   liviana   sin luces ni post-procesado: la luz va horneada en la mesa y en los colores, y los objetos
//             usan matcaps. Es la de los teléfonos.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROBOT } from './simulador.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tinta = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const suave = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

const rad = (grados) => grados * Math.PI / 180;
const ARRIBA = V(0, 1, 0);

// la tarima: cuánto sobra alrededor de la pista
const MARGEN = 4.8;
const ALTO_LAMPARA = 6.8;
const ALTO_CARTEL = 1.5; // el centro del cartel de largada y meta

// ===== Encuadre automático =====
// En cada parada se elige desde dónde mira la cámara (su dirección) y qué tiene que verse (el robot y su
// exhibidor). La distancia y el corrimiento no se eligen: salen de esta cuenta, que busca el lugar más cercano
// desde el que todos esos puntos entran en la parte de la pantalla que el contenido deja libre. Así el
// encuadre sirve para cualquier ventana, ancha o angosta.
//   adelante  hacia dónde mira la cámara (vector unitario)
//   puntos    lo que tiene que entrar en el cuadro
//   libre     [izquierda, derecha, abajo, arriba] de la zona libre, en coordenadas de pantalla de −1 a 1
//   aire      margen dentro de esa zona (fracción)
const _der = V();
const _sube = V();

function encajar({ adelante, puntos, libre, aire = 0 }, tanV, aspecto, pos, mira) {
    _der.crossVectors(adelante, ARRIBA).normalize();
    _sube.crossVectors(_der, adelante);
    const ancho = libre[1] - libre[0];
    const alto = libre[3] - libre[2];
    const L = libre[0] + ancho * aire;
    const R = libre[1] - ancho * aire;
    const B = libre[2] + alto * aire;
    const T = libre[3] - alto * aire;
    const tanH = tanV * aspecto;
    let a = -Infinity, b = Infinity, c = -Infinity, d = Infinity, cerca = Infinity;
    for (let i = 0; i < puntos.length; i++) {
        const x = puntos[i].dot(_der);
        const y = puntos[i].dot(_sube);
        const z = puntos[i].dot(adelante);
        a = Math.max(a, x - R * tanH * z);
        b = Math.min(b, x - L * tanH * z);
        c = Math.max(c, y - T * tanV * z);
        d = Math.min(d, y - B * tanV * z);
        cerca = Math.min(cerca, z);
    }
    // qué tan atrás tiene que estar la cámara para que entren a lo ancho y a lo alto (y nunca pegada al robot)
    const fondo = Math.min((b - a) / ((R - L) * tanH), (d - c) / ((T - B) * tanV), cerca - 1.4);
    const x = (a + b + (R + L) * tanH * fondo) / 2;
    const y = (c + d + (T + B) * tanV * fondo) / 2;
    pos.copy(_der).multiplyScalar(x).addScaledVector(_sube, y).addScaledVector(adelante, fondo);
    if (pos.y < 0.3) pos.y = 0.3;
    mira.copy(pos).addScaledVector(adelante, cerca - fondo + 1);
}

// números al azar repetibles, para que las texturas salgan siempre iguales
function azar(semilla) {
    let a = semilla >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function lienzo(w, h, dibujar) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    dibujar(canvas.getContext('2d'), w, h);
    return canvas;
}

function textura(canvas, { color = true, repetir = false, anisotropia = 1 } = {}) {
    const t = new THREE.CanvasTexture(canvas);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropia;
    return t;
}

// ===== Texturas dibujadas =====

// la melamina de la tarima: negra, con las juntas de los paneles y algo de vida. En la versión liviana
// lleva además la luz de las lámparas pintada encima.
function dibujarMesa(g, w, h, ancho, fondo, lamparas) {
    const r = azar(7);
    g.fillStyle = '#0c0d0f';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
        g.fillStyle = `rgba(255,255,255,${0.006 + r() * 0.012})`;
        g.beginPath();
        g.ellipse(r() * w, r() * h, 30 + r() * 120, 20 + r() * 80, r() * 3, 0, Math.PI * 2);
        g.fill();
    }
    for (let i = 0; i < 9000; i++) {
        g.fillStyle = `rgba(255,255,255,${r() * 0.035})`;
        g.fillRect(r() * w, r() * h, 1, 1);
    }
    // juntas: un panel cada 8 unidades (1,20 m)
    g.lineWidth = 1;
    for (let x = 8; x < ancho; x += 8) {
        const px = Math.round(x / ancho * w) + 0.5;
        g.strokeStyle = 'rgba(0,0,0,.7)';
        g.beginPath(); g.moveTo(px, 0); g.lineTo(px, h); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.03)';
        g.beginPath(); g.moveTo(px + 1, 0); g.lineTo(px + 1, h); g.stroke();
    }
    for (let z = 9.6; z < fondo; z += 9.6) {
        const pz = Math.round(z / fondo * h) + 0.5;
        g.strokeStyle = 'rgba(0,0,0,.7)';
        g.beginPath(); g.moveTo(0, pz); g.lineTo(w, pz); g.stroke();
    }
    if (!lamparas) return;
    // luz horneada: un charco amplio y, en el centro, el brillo de la lámpara en la melamina
    g.globalCompositeOperation = 'lighter';
    lamparas.forEach(({ u, v }) => {
        const x = u * w;
        const y = v * h;
        const radio = 11 / ancho * w;
        let luz = g.createRadialGradient(x, y, 0, x, y, radio);
        luz.addColorStop(0, 'rgba(255,236,214,.17)');
        luz.addColorStop(0.45, 'rgba(255,236,214,.07)');
        luz.addColorStop(1, 'rgba(255,236,214,0)');
        g.fillStyle = luz;
        g.fillRect(x - radio, y - radio, radio * 2, radio * 2);
        const brillo = 2.2 / ancho * w;
        luz = g.createRadialGradient(x, y, 0, x, y, brillo);
        luz.addColorStop(0, 'rgba(255,244,230,.5)');
        luz.addColorStop(0.5, 'rgba(255,240,222,.12)');
        luz.addColorStop(1, 'rgba(255,240,222,0)');
        g.fillStyle = luz;
        g.fillRect(x - brillo, y - brillo, brillo * 2, brillo * 2);
    });
    g.globalCompositeOperation = 'source-over';
}

function dibujarRugosidad(g, w, h) {
    const r = azar(21);
    g.fillStyle = '#7a7a7a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
        const tono = 90 + Math.floor(r() * 90);
        g.fillStyle = `rgba(${tono},${tono},${tono},${0.12 + r() * 0.25})`;
        g.beginPath();
        g.ellipse(r() * w, r() * h, 1 + r() * 9, 1 + r() * 3, r() * 3, 0, Math.PI * 2);
        g.fill();
    }
}

function dibujarMadera(g, w, h) {
    const r = azar(3);
    g.fillStyle = '#b48b5c';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
        const y = r() * h;
        g.strokeStyle = r() > 0.5 ? `rgba(70,42,18,${0.05 + r() * 0.16})` : `rgba(255,226,180,${0.04 + r() * 0.1})`;
        g.lineWidth = 0.5 + r() * 1.6;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 5, w * 0.7, y + (r() - 0.5) * 5, w, y + (r() - 0.5) * 3);
        g.stroke();
    }
}

// la placa del robot vista de arriba: máscara negra, pistas, pads dorados y serigrafía
function dibujarPlaca(g, w, h) {
    const r = azar(11);
    const px = (x) => (x + 0.3) * w;
    const pz = (z) => (z + 0.3) / 0.6 * h;
    g.fillStyle = '#0d1012';
    g.fillRect(0, 0, w, h);
    // pistas bajo la máscara
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 46; i++) {
        let x = r() * w;
        let y = r() * h;
        g.strokeStyle = `rgba(40,52,58,${0.5 + r() * 0.4})`;
        g.lineWidth = 2 + Math.floor(r() * 3);
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
            const largo = 30 + r() * 150;
            const giro = Math.floor(r() * 8) * Math.PI / 4;
            x += Math.cos(giro) * largo;
            y += Math.sin(giro) * largo;
            g.lineTo(x, y);
        }
        g.stroke();
    }
    const pad = (x, z, radio = 5) => {
        g.fillStyle = '#c9a44c';
        g.beginPath(); g.arc(px(x), pz(z), radio, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#0a0b0c';
        g.beginPath(); g.arc(px(x), pz(z), radio * 0.42, 0, Math.PI * 2); g.fill();
    };
    // huella del Arduino Nano (dos filas de 15) y de los demás componentes
    for (let i = 0; i < 15; i++) {
        pad(-0.005 + i * 0.03, -0.078);
        pad(-0.005 + i * 0.03, 0.078);
    }
    for (let i = 0; i < 8; i++) pad(-0.06 + i * 0.02, 0.265, 4);
    for (let i = 0; i < 6; i++) pad(0.52 + i * 0.012, -0.05 + i * 0.02, 3);
    [[-0.26, -0.26], [-0.26, 0.26], [0.1, -0.265], [0.65, -0.15], [0.65, 0.15]].forEach(([x, z]) => pad(x, z, 9));
    // serigrafía
    g.strokeStyle = 'rgba(236,238,232,.9)';
    g.fillStyle = 'rgba(236,238,232,.92)';
    g.lineWidth = 2;
    g.strokeRect(px(-0.02), pz(-0.1), 0.46 * w, 0.2 / 0.6 * h);
    g.strokeRect(px(-0.27), pz(-0.21), 0.2 * w, 0.42 / 0.6 * h);
    g.strokeRect(px(-0.07), pz(0.13), 0.14 * w, 0.14 / 0.6 * h);
    g.beginPath(); g.arc(px(0), pz(-0.2), 0.036 * w, 0, Math.PI * 2); g.stroke();
    g.font = '600 30px "JetBrains Mono", monospace';
    g.fillText('A. IBARRA', px(0.165), pz(0.205));
    g.font = '500 17px "JetBrains Mono", monospace';
    g.fillText('SEGUIDOR DE LINEA  PID', px(0.165), pz(0.25));
    g.fillText('8 SENSORES', px(0.165), pz(-0.215));
    g.fillText('BAT 7.4V', px(-0.27), pz(-0.235));
    g.fillText('M1', px(-0.07), pz(0.295));
    g.fillText('KP KI KD', px(-0.07), pz(0.113));
    g.fillText('+', px(-0.29), pz(-0.14));
    g.fillText('−', px(-0.29), pz(0.16));
}

// matcaps: una esfera iluminada dibujada a mano. Le dan volumen a los objetos de la versión liviana sin luces.
function dibujarMatcap(tipo) {
    return (g, w) => {
        const c = w / 2;
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, w);
        g.save();
        g.beginPath(); g.arc(c, c, c, 0, Math.PI * 2); g.clip();
        if (tipo === 'metal') {
            const bandas = g.createLinearGradient(0, 0, 0, w);
            [[0, '#f6f6f6'], [0.2, '#b0b0b0'], [0.4, '#4a4a4a'], [0.5, '#161616'], [0.56, '#787878'], [0.72, '#dedede'], [0.9, '#6a6a6a'], [1, '#262626']]
                .forEach(([en, tono]) => bandas.addColorStop(en, tono));
            g.fillStyle = bandas;
            g.fillRect(0, 0, w, w);
        } else {
            const luz = g.createRadialGradient(c * 0.72, c * 0.6, w * 0.02, c, c, c * 1.12);
            const tonos = tipo === 'brillo'
                ? [[0, '#f2f2f2'], [0.3, '#bdbdbd'], [0.65, '#6b6b6b'], [1, '#1e1e1e']]
                : [[0, '#e2e2e2'], [0.4, '#a8a8a8'], [0.75, '#5c5c5c'], [1, '#262626']];
            tonos.forEach(([en, tono]) => luz.addColorStop(en, tono));
            g.fillStyle = luz;
            g.fillRect(0, 0, w, w);
            if (tipo === 'brillo') {
                const foco = g.createRadialGradient(c * 0.66, c * 0.5, 0, c * 0.66, c * 0.5, c * 0.34);
                foco.addColorStop(0, 'rgba(255,255,255,1)');
                foco.addColorStop(0.35, 'rgba(255,255,255,.5)');
                foco.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = foco;
                g.fillRect(0, 0, w, w);
                const borde = g.createRadialGradient(c, c, c * 0.8, c, c, c);
                borde.addColorStop(0, 'rgba(255,255,255,0)');
                borde.addColorStop(1, 'rgba(255,255,255,.2)');
                g.fillStyle = borde;
                g.fillRect(0, 0, w, w);
            }
        }
        g.restore();
    };
}

function dibujarSombra(g, w, h) {
    const luz = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    luz.addColorStop(0, 'rgba(0,0,0,.85)');
    luz.addColorStop(0.55, 'rgba(0,0,0,.45)');
    luz.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = luz;
    g.fillRect(0, 0, w, h);
}

// ===== Armado de piezas =====
// Las piezas estáticas se juntan por tipo de material y se funden en una sola malla cada uno:
// así la escena entera sale con pocas llamadas de dibujo.
function crearLotes() {
    const lotes = {};
    return {
        sumar(lote, geometria, color, matriz) {
            (lotes[lote] ||= []).push({ geometria, color, matriz });
        },
        fundir(lote) {
            const piezas = lotes[lote];
            if (!piezas?.length) return null;
            const partes = piezas.map(({ geometria, color, matriz }) => {
                const g = geometria.index ? geometria.toNonIndexed() : geometria.clone();
                g.applyMatrix4(matriz);
                Object.keys(g.attributes).forEach((nombre) => {
                    if (!['position', 'normal', 'uv'].includes(nombre)) g.deleteAttribute(nombre);
                });
                const n = g.attributes.position.count;
                if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
                const colores = new Float32Array(n * 3);
                for (let i = 0; i < n; i++) {
                    colores[i * 3] = color.r;
                    colores[i * 3 + 1] = color.g;
                    colores[i * 3 + 2] = color.b;
                }
                g.setAttribute('color', new THREE.BufferAttribute(colores, 3));
                return g;
            });
            const fundida = mergeGeometries(partes, false);
            partes.forEach((g) => g.dispose());
            delete lotes[lote];
            return fundida;
        },
    };
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _uno = V(1, 1, 1);

function matriz(x, y, z, rx = 0, ry = 0, rz = 0) {
    return new THREE.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _uno);
}

// un armador pone piezas relativas a un punto de la escena (la base); `luz` oscurece el color en la
// versión liviana según cuánta luz de lámpara llega a ese punto
function armador(lotes, base = new THREE.Matrix4(), luz = 1) {
    const poner = (lote, geometria, color, x, y, z, o = {}) => {
        const c = typeof color === 'object' ? color.clone() : tinta(color);
        if (lote !== 'luz') c.multiplyScalar(luz);
        lotes.sumar(lote, geometria, c, base.clone().multiply(matriz(x, y, z, o.rx, o.ry, o.rz)));
    };
    return {
        base,
        en(x, y, z, ry = 0, rx = 0, rz = 0, otraLuz = luz) {
            return armador(lotes, base.clone().multiply(matriz(x, y, z, rx, ry, rz)), otraLuz);
        },
        caja(lote, color, w, h, d, x, y, z, o = {}) {
            const radio = Math.min(o.r ?? 0.02, w / 2, h / 2, d / 2);
            poner(lote, radio > 0.001 ? new RoundedBoxGeometry(w, h, d, 2, radio) : new THREE.BoxGeometry(w, h, d), color, x, y, z, o);
        },
        cil(lote, color, arriba, abajo, alto, x, y, z, o = {}) {
            poner(lote, new THREE.CylinderGeometry(arriba, abajo, alto, o.seg ?? 24, 1, o.abierto ?? false), color, x, y, z, o);
        },
        bola(lote, color, radio, x, y, z) {
            poner(lote, new THREE.SphereGeometry(radio, 20, 14), color, x, y, z);
        },
        geo(lote, color, geometria, x, y, z, o = {}) {
            poner(lote, geometria, color, x, y, z, o);
        },
    };
}

// ===== La escena =====
//   libre(parada)  qué parte de la pantalla queda libre para la escena en esa parada (null = el laboratorio)
export async function crearEscena({ canvas, pista, paradas, completa, quieto, libre }) {
    const movil = () => innerWidth < 900 || innerHeight > innerWidth * 1.15;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !completa, powerPreference: 'high-performance', stencil: false });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = completa ? 1.12 : 1;
    renderer.info.autoReset = false;
    let ratio = completa ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1.5);
    renderer.setPixelRatio(ratio);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050608);
    scene.fog = new THREE.FogExp2(0x050608, 0.0105);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 260);
    const anis = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // las tipografías que usan los dibujos (con un tope de espera: si no llegan, se dibuja con la del sistema)
    await Promise.race([
        Promise.all(['700 40px Archivo', '600 20px Inter', '500 20px "JetBrains Mono"'].map((f) => document.fonts.load(f))),
        new Promise((listo) => setTimeout(listo, 1800)),
    ]).catch(() => { });

    // --- medidas de la tarima ---
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < pista.n; i++) {
        minX = Math.min(minX, pista.x[i]); maxX = Math.max(maxX, pista.x[i]);
        minZ = Math.min(minZ, pista.z[i]); maxZ = Math.max(maxZ, pista.z[i]);
    }
    const mesa = { x0: minX - MARGEN, x1: maxX + MARGEN, z0: minZ - MARGEN, z1: maxZ + MARGEN };
    mesa.ancho = mesa.x1 - mesa.x0;
    mesa.fondo = mesa.z1 - mesa.z0;
    mesa.cx = (mesa.x0 + mesa.x1) / 2;
    mesa.cz = (mesa.z0 + mesa.z1) / 2;

    // un lugar de la pista con sus ejes: `a` va en el sentido de marcha y `b` hacia el lado del exhibidor
    const lugar = (arco, lado) => {
        const p = pista.exacta(arco);
        const g = lado === 'der' ? 1 : -1;
        return { p, g, en: (a, b, y = 0) => V(p.x + p.tx * a - p.tz * b * g, y, p.z + p.tz * a + p.tx * b * g) };
    };
    const sitios = paradas.map((parada) => ({ ...parada, ...lugar(parada.arco, parada.lado) }));

    // ===== Tomas: desde dónde mira la cámara en cada parada =====
    //   az    dónde se para la cámara, en grados desde el sentido de marcha (0 = de frente al robot, que viene
    //         hacia ella; 180 = detrás), siempre del lado opuesto al exhibidor
    //   el    cuánto mira hacia abajo, en grados
    //   aire  margen alrededor de lo que muestra (fracción de la zona libre)
    //   angosta  lo que cambia en pantallas angostas (ahí conviene que el exhibidor quede justo detrás del
    //            robot, uno arriba del otro, y no al costado)
    const TOMAS = {
        inicio: { az: 13, el: 7, aire: 0.08, angosta: { az: 30, el: 15, aire: 0.14 } },
        contacto: { az: 150, el: 6, aire: 0.05, angosta: { az: 158, el: 10, aire: 0.08 } },
        defecto: { az: 36, el: 6, aire: 0.04, angosta: { az: 53, el: 9, aire: 0.05 } },
    };
    // la mirada de una toma en el mundo: un vector unitario
    const mirada = (s, toma) => {
        const az = rad(toma.az);
        const el = rad(toma.el);
        const piso = s.en(-Math.cos(az), Math.sin(az)).sub(s.en(0, 0));
        return V(piso.x * Math.cos(el), -Math.sin(el), piso.z * Math.cos(el)).normalize();
    };
    sitios.forEach((s) => {
        const toma = TOMAS[s.id] || TOMAS.defecto;
        const az = rad(toma.az);
        s.az = az;
        s.tomas = [
            { adelante: mirada(s, toma), aire: toma.aire },
            { adelante: mirada(s, { ...toma, ...toma.angosta }), aire: toma.angosta.aire },
        ];
        // la mirada sobre el piso, en los ejes de la parada: con ella se ubican los exhibidores
        s.vista = { a: -Math.cos(az), b: Math.sin(az) };
        // lo que tiene que entrar en el cuadro: para empezar, el robot detenido en la parada
        // (`anchos` y `angostos` son puntos que solo cuentan en pantallas anchas o angostas)
        s.anchos = [];
        s.angostos = [];
        s.puntos = [];
        [-0.94, 0.1].forEach((a) => [-0.5, 0.5].forEach((b) => [0, 0.38].forEach((y) => s.puntos.push(s.en(a, b, y)))));
        s.camara = V();
        s.mira = V();
    });
    // un punto detrás del robot según la mirada de la parada: `fondo` unidades más lejos y `costado` hacia
    // el lado del exhibidor
    const detras = (s, fondo, costado, y = 0) => s.en(-0.42 + s.vista.a * fondo + s.vista.b * costado, s.vista.b * fondo - s.vista.a * costado, y);
    // hacia dónde gira algo parado en la parada para darle el frente a la cámara (`sesgo` lo desvía un poco)
    const deFrente = (s, sesgo = 0) => {
        const n = s.en(Math.cos(s.az + sesgo), -Math.sin(s.az + sesgo)).sub(s.en(0, 0));
        return Math.atan2(n.x, n.z);
    };

    // --- lámparas: una sobre cada parada y dos más sobre la chicana y la horquilla ---
    const lamparas = sitios.filter((s) => s.id !== 'contacto').map((s) => s.en(0.6, 0, ALTO_LAMPARA));
    [pista.arcoDe(4, 0.2), pista.arcoDe(10, 0.5), pista.arcoDe(16, 0.5)].forEach((arco) => {
        const p = pista.exacta(arco);
        lamparas.push(V(p.x, ALTO_LAMPARA, p.z));
    });

    // cuánta luz de lámpara llega a un punto de la mesa (para hornear la versión liviana)
    const luzEn = (x, z) => {
        let suma = 0;
        lamparas.forEach((l) => {
            const d2 = (l.x - x) ** 2 + (l.z - z) ** 2;
            suma += Math.exp(-d2 / 46);
        });
        return Math.min(1, 0.16 + suma * 0.9);
    };
    const horno = (x, z) => (completa ? 1 : 0.3 + 0.7 * luzEn(x, z));

    // --- materiales ---
    const mat = {};
    let entorno = null;
    if (completa) {
        const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
        const pmrem = new THREE.PMREMGenerator(renderer);
        entorno = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
        scene.environment = entorno;
        scene.environmentIntensity = 0.3;
        mat.mate = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
        mat.brillo = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0 });
        mat.metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 1 });
        mat.goma = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    } else {
        const capa = (tipo) => textura(lienzo(256, 256, dibujarMatcap(tipo)));
        mat.mate = new THREE.MeshMatcapMaterial({ vertexColors: true, matcap: capa('mate') });
        mat.brillo = new THREE.MeshMatcapMaterial({ vertexColors: true, matcap: capa('brillo') });
        mat.metal = new THREE.MeshMatcapMaterial({ vertexColors: true, matcap: capa('metal') });
        mat.goma = mat.mate;
    }
    mat.luz = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

    const lotes = crearLotes();
    const mundo = armador(lotes);
    const dinamicos = []; // funciones que se llaman en cada cuadro
    const sombras = [];   // mallas que proyectan sombra

    // --- la tarima ---
    const lamparasUV = lamparas.map((l) => ({ u: (l.x - mesa.x0) / mesa.ancho, v: (l.z - mesa.z0) / mesa.fondo }));
    const mapaMesa = textura(lienzo(completa ? 2048 : 1024, completa ? 1408 : 704, (g, w, h) => dibujarMesa(g, w, h, mesa.ancho, mesa.fondo, completa ? null : lamparasUV)), { anisotropia: anis });
    let matMesa;
    if (completa) {
        const rugosa = textura(lienzo(512, 512, dibujarRugosidad), { color: false, repetir: true, anisotropia: anis });
        rugosa.repeat.set(9, 6);
        matMesa = new THREE.MeshStandardMaterial({ map: mapaMesa, roughness: 0.62, roughnessMap: rugosa, metalness: 0, envMapIntensity: 0.5 });
    } else {
        matMesa = new THREE.MeshBasicMaterial({ map: mapaMesa });
    }
    const tapa = new THREE.Mesh(new THREE.PlaneGeometry(mesa.ancho, mesa.fondo), matMesa);
    tapa.rotation.x = -Math.PI / 2;
    tapa.position.set(mesa.cx, 0, mesa.cz);
    tapa.receiveShadow = true;
    scene.add(tapa);

    // el piso del salón, apenas visible alrededor
    const piso = new THREE.Mesh(
        new THREE.PlaneGeometry(420, 420),
        completa ? new THREE.MeshStandardMaterial({ color: 0x121316, roughness: 0.78 }) : new THREE.MeshBasicMaterial({ color: 0x08090b }),
    );
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(mesa.cx, -0.62, mesa.cz);
    scene.add(piso);

    // faldón de la tarima y cordón de madera
    const faldon = 0x0a0b0d;
    mundo.caja('mate', faldon, mesa.ancho + 0.9, 0.62, 0.3, mesa.cx, -0.31, mesa.z0 - 0.3, { r: 0 });
    mundo.caja('mate', faldon, mesa.ancho + 0.9, 0.62, 0.3, mesa.cx, -0.31, mesa.z1 + 0.3, { r: 0 });
    mundo.caja('mate', faldon, 0.3, 0.62, mesa.fondo + 0.3, mesa.x0 - 0.3, -0.31, mesa.cz, { r: 0 });
    mundo.caja('mate', faldon, 0.3, 0.62, mesa.fondo + 0.3, mesa.x1 + 0.3, -0.31, mesa.cz, { r: 0 });

    const texMadera = textura(lienzo(512, 64, dibujarMadera), { repetir: true, anisotropia: anis });
    const maderas = [];
    const liston = (largo, x, z, girado) => {
        const g = new RoundedBoxGeometry(largo, 0.42, 0.34, 2, 0.05);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * largo / 7);
        g.applyMatrix4(matriz(x, 0.2, z, 0, girado ? Math.PI / 2 : 0));
        // (en la versión liviana, la luz horneada va en el color de cada vértice)
        const pos = g.attributes.position;
        const colores = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) colores.fill(horno(pos.getX(i), pos.getZ(i)), i * 3, i * 3 + 3);
        g.setAttribute('color', new THREE.BufferAttribute(colores, 3));
        maderas.push(g);
    };
    liston(mesa.ancho + 0.34, mesa.cx, mesa.z0, false);
    liston(mesa.ancho + 0.34, mesa.cx, mesa.z1, false);
    liston(mesa.fondo - 0.34, mesa.x0, mesa.cz, true);
    liston(mesa.fondo - 0.34, mesa.x1, mesa.cz, true);
    const cordon = new THREE.Mesh(
        mergeGeometries(maderas, false),
        completa
            ? new THREE.MeshStandardMaterial({ map: texMadera, vertexColors: true, roughness: 0.58 })
            : new THREE.MeshBasicMaterial({ map: texMadera, vertexColors: true }),
    );
    cordon.castShadow = cordon.receiveShadow = true;
    scene.add(cordon);

    // --- la cinta: la línea, las marcas de parada y el damero de la largada ---
    {
        const paso = 2;
        const cuenta = Math.floor(pista.n / paso);
        const medio = ROBOT.lineaAncho / 2;
        const pos = [];
        const colores = [];
        const indices = [];
        const punto = (x, z) => {
            pos.push(x, 0.006, z);
            // (cinta blanca mate: clara, pero sin llegar a quemarse bajo las lámparas)
            const c = completa ? 0.5 : 0.24 + 0.72 * luzEn(x, z);
            colores.push(c, c, c * 0.97);
        };
        for (let i = 0; i <= cuenta; i++) {
            const k = (i * paso) % pista.n;
            punto(pista.x[k] + pista.tz[k] * medio, pista.z[k] - pista.tx[k] * medio);
            punto(pista.x[k] - pista.tz[k] * medio, pista.z[k] + pista.tx[k] * medio);
            if (i < cuenta) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        }
        // un rectángulo de cinta apoyado en el piso, centrado en (x, z), con el largo a lo largo de (tx, tz)
        const cinta = (x, z, tx, tz, largo, ancho) => {
            const base = pos.length / 3;
            [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => {
                punto(x + tx * a * largo / 2 - tz * b * ancho / 2, z + tz * a * largo / 2 + tx * b * ancho / 2);
            });
            indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        };
        // marca de parada: un trozo de cinta a la derecha de la línea, como en las pistas de competencia
        sitios.slice(1, 6).forEach((s) => {
            const m = s.en(0, 0.52 * s.g);
            cinta(m.x, m.z, s.p.tx, s.p.tz, 0.16, 0.5);
        });
        // damero de largada y meta: dos filas cruzando la pista
        const l = pista.exacta(0);
        for (let fila = 0; fila < 2; fila++) {
            for (let c = -5; c < 5; c++) {
                if ((c + fila) % 2 === 0) continue;
                const a = (fila - 0.5) * 0.26 - 0.3;
                const b = (c + 0.5) * 0.26;
                if (Math.abs(b) < 0.14) continue;
                cinta(l.x + l.tx * a - l.tz * b, l.z + l.tz * a + l.tx * b, l.tx, l.tz, 0.26, 0.26);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        const linea = new THREE.Mesh(g, completa
            ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
            : new THREE.MeshBasicMaterial({ vertexColors: true }));
        linea.receiveShadow = true;
        scene.add(linea);
    }

    // --- las lámparas colgantes ---
    const pantallaLampara = new THREE.LatheGeometry([[0.12, 0.62], [0.2, 0.6], [0.55, 0.32], [1.08, 0.04], [1.15, 0], [1.1, 0], [0.5, 0.28], [0.12, 0.56]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
    lamparas.forEach((l) => {
        const a = mundo.en(l.x, l.y, l.z);
        a.geo('mate', 0x0b0c0e, pantallaLampara, 0, 0, 0);
        a.cil('mate', 0x0b0c0e, 0.09, 0.12, 0.3, 0, 0.74, 0);
        a.cil('mate', 0x08090a, 0.018, 0.018, 26, 0, 13.9, 0, { seg: 6 });
    });
    const difusores = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshBasicMaterial({ toneMapped: false }), lamparas.length);
    lamparas.forEach((l, i) => {
        difusores.setMatrixAt(i, matriz(l.x, l.y + 0.27, l.z, Math.PI / 2));
        difusores.setColorAt(i, tinta(0x000000));
    });
    scene.add(difusores);

    // --- exhibidores: una pantalla baja por proyecto, con su captura ---
    const cargador = new THREE.TextureLoader();
    const captura = (url) => {
        const t = cargador.load(url);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = anis;
        return t;
    };
    const CAPTURAS = {
        orbita: [completa ? '/assets/projects/orbita-home.webp' : '/assets/projects/orbita-home-720.webp', 'ancha'],
        fadely: ['/assets/projects/fadely-pantalla.webp', 'alta'],
        hefesto: [completa ? '/assets/projects/hefesto-catalogo.webp' : '/assets/projects/hefesto-catalogo-720.webp', 'ancha'],
        arduino: [completa ? '/assets/projects/arduino-iot.webp' : '/assets/projects/arduino-iot-270.webp', 'alta'],
    };
    // las pantallas, sus tiras de luz y los testigos de las barreras se prenden cuando el robot llega a su
    // parada y quedan en reposo cuando se va (ver `senalar`)
    const pantallas = [];
    const tiras = [];
    const testigos = [];

    const hacia = (desde, a) => Math.atan2(a.x - desde.x, a.z - desde.z);

    // barrera de cronometraje: dos postes bajos a los lados de la línea, con su testigo. Queda justo detrás
    // de donde frena el robot: la cruza, y se detiene (así los postes no lo tapan).
    function barrera(s, cuales, color, medio = 0.78) {
        const eje = s.en(-1.4, 0);
        [-1, 1].forEach((lado) => {
            const poste = s.en(-1.4, medio * lado);
            const b = mundo.en(poste.x, 0, poste.z, hacia(poste, eje), 0, 0, horno(poste.x, poste.z));
            b.caja('mate', 0x101113, 0.16, 0.5, 0.16, 0, 0.25, 0, { r: 0.03 });
            b.caja('metal', 0x35373b, 0.24, 0.03, 0.24, 0, 0.015, 0, { r: 0.01 });
            testigos.push({ matriz: b.base.clone().multiply(matriz(0, 0.4, 0.085)), color: tinta(color), cuales });
        });
    }

    // un exhibidor: una pantalla sobre su pie, detrás del robot según la mirada de la parada
    function exhibidor(s, indice, { url, w, h, fondo, costado, sesgo = 0.16, pie = 0.36, cuenta = 0.92 }) {
        const sitio = detras(s, fondo, costado);
        const a = mundo.en(sitio.x, 0, sitio.z, deFrente(s, sesgo), 0, 0, horno(sitio.x, sitio.z));
        const atras = -0.09; // inclinación de la pantalla
        const alto = h / 2 + pie;
        const cuerpo = a.en(0, alto, 0, 0, atras);
        cuerpo.caja('mate', 0x16171a, w + 0.14, h + 0.14, 0.12, 0, 0, 0, { r: 0.04 });
        cuerpo.caja('brillo', 0x050506, w + 0.03, h + 0.03, 0.02, 0, 0, 0.061, { r: 0.005 });
        // pie: una columna y una base chata
        a.caja('metal', 0x2a2c30, 0.09, alto, 0.07, 0, alto / 2, -0.12, { r: 0.02 });
        a.caja('metal', 0x26282c, Math.min(1.5, w * 0.62), 0.045, 0.72, 0, 0.0225, -0.05, { r: 0.02 });
        const marco = a.base.clone().multiply(matriz(0, alto, 0, atras));
        const pantalla = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: captura(url), toneMapped: false }));
        pantalla.applyMatrix4(marco.clone().multiply(matriz(0, 0, 0.073)));
        scene.add(pantalla);
        pantallas.push({ malla: pantalla, parada: indice, nivel: 0, t: 9, activa: false });
        // la tira de luz del proyecto, al pie de la pantalla
        tiras.push({
            matriz: marco.clone().multiply(matriz(0, -h / 2 - 0.1, 0.05)).multiply(new THREE.Matrix4().makeScale(w * 0.72, 1, 1)),
            color: tinta(s.color),
            cuales: [indice],
        });
        // (y la pantalla tiene que entrar en el cuadro de su parada: `cuenta` dice cuánto de su ancho)
        [-cuenta / 2, cuenta / 2].forEach((x) => [-0.48, 0.5].forEach((y) => s.puntos.push(V(x * w, y * h, 0.07).applyMatrix4(marco))));
    }

    sitios.forEach((s, indice) => {
        const datos = CAPTURAS[s.id];
        if (!datos) return;
        const [url, forma] = datos;
        if (forma === 'ancha') exhibidor(s, indice, { url, w: 3.3, h: 2.0625, fondo: 3.1, costado: 1.05 });
        else exhibidor(s, indice, { url, w: 1.5, h: 3.354, fondo: 3.0, costado: 0.75, pie: 0.3 });
        barrera(s, [indice], s.color);
    });
    // Órbita lleva una segunda pantalla, más chica: el panel de gestión
    {
        const indice = sitios.findIndex((s) => s.id === 'orbita');
        exhibidor(sitios[indice], indice, {
            url: completa ? '/assets/projects/orbita-panel-800.webp' : '/assets/projects/orbita-panel-400.webp',
            w: 1.7, h: 1.0625, fondo: 2.0, costado: 2.55, sesgo: 0.42, pie: 0.24, cuenta: 0.3,
        });
    }

    // --- el arco de largada y meta, con el cronómetro ---
    const reloj = { canvas: null, textura: null, texto: '' };
    {
        const l = pista.exacta(0);
        const giro = Math.atan2(-l.tx, -l.tz); // el frente mira hacia quien llega a la meta
        const a = mundo.en(l.x, 0, l.z, giro, 0, 0, horno(l.x, l.z));
        // el cartel cuelga del techo, como las lámparas, y bajo, como las barreras de las competencias:
        // así no hay postes que crucen el encuadre
        [-1, 1].forEach((lado) => {
            a.cil('mate', 0x08090a, 0.014, 0.014, 26, lado * 1.4, ALTO_CARTEL + 13.3, 0, { seg: 6 });
            a.caja('metal', 0x26282c, 0.07, 0.1, 0.14, lado * 1.4, ALTO_CARTEL + 0.29, 0, { r: 0.015 });
        });
        a.caja('mate', 0x0e0f11, 3.34, 0.5, 0.12, 0, ALTO_CARTEL, 0, { r: 0.04 });
        // el cartel tiene que entrar en el cuadro junto con el robot: entero en la meta, y su centro (el
        // cronómetro) en la largada
        // (en pantallas angostas no entra a lo ancho: alcanza con el cronómetro)
        const meta = sitios[sitios.length - 1];
        const delCartel = (medio) => [-medio, medio].flatMap((x) => [-0.2, 0.24].map((y) => V(x, ALTO_CARTEL + y, 0).applyMatrix4(a.base)));
        meta.anchos.push(...delCartel(1.6));
        meta.angostos.push(...delCartel(0.5));
        sitios[0].anchos.push(...delCartel(0.9));
        const dibujoBanda = (g, w, h) => {
            g.fillStyle = '#0e0f11';
            g.fillRect(0, 0, w, h);
            const lado = h / 4;
            for (let y = 0; y < 4; y++) {
                for (let x = 0; x < Math.ceil(w / lado); x++) {
                    if ((x + y) % 2) continue;
                    if (x * lado > w * 0.3 && x * lado < w * 0.7 - lado) continue;
                    g.fillStyle = '#e9e9e4';
                    g.fillRect(x * lado, y * lado, lado, lado);
                }
            }
        };
        const banda = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.38), completa
            ? new THREE.MeshStandardMaterial({ map: textura(lienzo(976, 116, dibujoBanda), { anisotropia: anis }), roughness: 0.7 })
            : new THREE.MeshBasicMaterial({ map: textura(lienzo(488, 58, dibujoBanda)), color: tinta(0xffffff, horno(l.x, l.z)) }));
        // (la banda va de los dos lados: de un lado se llega a la meta y del otro se larga)
        [0, Math.PI].forEach((vuelta) => {
            const cara = banda.clone();
            cara.applyMatrix4(a.base.clone().multiply(matriz(0, ALTO_CARTEL, 0, 0, vuelta)).multiply(matriz(0, 0, 0.063)));
            scene.add(cara);
        });
        reloj.canvas = lienzo(256, 72, () => { });
        reloj.textura = textura(reloj.canvas);
        const visor = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3375), new THREE.MeshBasicMaterial({ map: reloj.textura, toneMapped: false }));
        [0, Math.PI].forEach((vuelta) => {
            const cara = visor.clone();
            cara.applyMatrix4(a.base.clone().multiply(matriz(0, ALTO_CARTEL, 0, 0, vuelta)).multiply(matriz(0, 0, 0.066)));
            scene.add(cara);
        });
    }

    function ponerReloj(texto) {
        if (texto === reloj.texto) return;
        reloj.texto = texto;
        const g = reloj.canvas.getContext('2d');
        g.fillStyle = '#060606';
        g.fillRect(0, 0, 256, 72);
        g.font = '500 50px "JetBrains Mono", monospace';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = 'rgba(255,90,60,.13)';
        g.fillText('88.88', 128, 39);
        g.fillStyle = completa ? '#ffb199' : '#ff6a4d';
        g.shadowColor = '#ff4a2a';
        g.shadowBlur = 8;
        g.fillText(texto, 128, 39);
        g.shadowBlur = 0;
        reloj.textura.needsUpdate = true;
    }
    ponerReloj('00.00');

    // --- sobre mí: un cartel de caballete con el retrato, y el banco con el termo y el mate ---
    {
        const indice = sitios.findIndex((x) => x.id === 'sobre-mi');
        const s = sitios[indice];
        barrera(s, [indice], s.color);
        const sitio = detras(s, 3.3, 0.7);
        const giro = deFrente(s, 0.14);
        const a = mundo.en(sitio.x, 0, sitio.z, giro, 0, 0, horno(sitio.x, sitio.z));
        const w = 2.2;
        const h = 3.03;
        const incl = -0.2;
        const frente = a.en(0, h / 2 + 0.1, 0.32, 0, incl);
        frente.caja('mate', 0x1a1b1e, w + 0.14, h + 0.14, 0.08, 0, 0, 0, { r: 0.03 });
        const reverso = a.en(0, h / 2 + 0.1, -0.32, 0, -incl);
        reverso.caja('mate', 0x1a1b1e, w + 0.14, h + 0.14, 0.08, 0, 0, 0, { r: 0.03 });
        a.caja('metal', 0x2a2c30, w * 0.8, 0.04, 0.06, 0, h + 0.16, 0, { r: 0.01 });
        [-0.47, 0.47].forEach((x) => [-0.5, 0.5].forEach((y) => s.puntos.push(V(x * w, y * h, 0.05).applyMatrix4(frente.base))));

        const dibujo = lienzo(512, 706, (g, cw, ch) => {
            g.fillStyle = '#efeee9';
            g.fillRect(0, 0, cw, ch);
            g.fillStyle = '#d8d6cf';
            g.fillRect(0, 0, cw, 470);
            g.fillStyle = '#111214';
            g.font = '700 46px Archivo, sans-serif';
            g.fillText('Alexander Ibarra', 34, 548);
            g.fillStyle = '#3c3e44';
            g.font = '500 23px Inter, sans-serif';
            g.fillText('Robótica, apps y plataformas web', 34, 590);
            g.fillStyle = '#7b7e86';
            g.font = '400 20px Inter, sans-serif';
            g.fillText('Puerto Iguazú, Misiones', 34, 652);
            g.fillStyle = '#111214';
            g.fillRect(34, 612, 46, 3);
        });
        const texCartel = textura(dibujo, { anisotropia: anis });
        const foto = new Image();
        foto.onload = () => {
            const g = dibujo.getContext('2d');
            // recorta el retrato para llenar la parte de arriba
            const alto = foto.width * 470 / 512;
            g.drawImage(foto, 0, Math.max(0, (foto.height - alto) * 0.22), foto.width, alto, 0, 0, 512, 470);
            texCartel.needsUpdate = true;
        };
        foto.src = '/assets/alexander-ibarra-480.webp';
        const cartel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), completa
            ? new THREE.MeshStandardMaterial({ map: texCartel, color: 0xb4b4b4, roughness: 0.6 })
            : new THREE.MeshBasicMaterial({ map: texCartel, color: tinta(0xffffff, 0.35 + 0.6 * luzEn(sitio.x, sitio.z)) }));
        cartel.applyMatrix4(frente.base.clone().multiply(matriz(0, 0, 0.042)));
        cartel.receiveShadow = true;
        scene.add(cartel);

        // el banco, al lado del cartel
        const apoyo = detras(s, 3.0, 3.5);
        const b = mundo.en(apoyo.x, 0, apoyo.z, deFrente(s, 0.5), 0, 0, horno(apoyo.x, apoyo.z));
        // (el termo y el mate tienen que verse: entran en el cuadro)
        [[-0.6, 2.5], [0.5, 1.0]].forEach(([x, y]) => s.puntos.push(V(x, y, 0).applyMatrix4(b.base)));
        b.caja('mate', 0x8a6a45, 2.6, 0.1, 1.1, 0, 1.0, 0, { r: 0.03 });
        [[-1.15, -0.42], [1.15, -0.42], [-1.15, 0.42], [1.15, 0.42]].forEach(([x, z]) => b.caja('metal', 0x24262a, 0.07, 0.96, 0.07, x, 0.48, z, { r: 0.015 }));
        // termo
        b.cil('metal', 0x8f969e, 0.2, 0.2, 1.25, -0.6, 1.68, 0.05, { seg: 28 });
        b.cil('mate', 0x101113, 0.205, 0.205, 0.22, -0.6, 1.16, 0.05, { seg: 28 });
        b.cil('mate', 0x101113, 0.15, 0.2, 0.2, -0.6, 2.4, 0.05, { seg: 28 });
        // mate con bombilla
        b.geo('mate', 0x5a3a22, new THREE.LatheGeometry([[0.001, 0], [0.16, 0.02], [0.24, 0.16], [0.25, 0.3], [0.2, 0.44], [0.17, 0.47]].map(([x, y]) => new THREE.Vector2(x, y)), 24), 0.1, 1.05, 0.12);
        b.cil('metal', 0xb9bec4, 0.175, 0.175, 0.04, 0.1, 1.53, 0.12, { seg: 24 });
        b.cil('mate', 0x39421f, 0.15, 0.15, 0.02, 0.1, 1.545, 0.12, { seg: 20 });
        b.cil('metal', 0xc8ccd0, 0.015, 0.015, 0.62, 0.17, 1.72, 0.12, { seg: 8, rz: -0.36 });
        // caja de repuestos
        b.caja('brillo', 0x1b3552, 0.8, 0.32, 0.5, 0.82, 1.21, -0.05, { r: 0.04 });
        b.caja('mate', 0x101113, 0.82, 0.05, 0.52, 0.82, 1.39, -0.05, { r: 0.02 });
    }

    // --- conos, para que el lugar tenga escala ---
    [[pista.arcoDe(10, 0.5), -2.4], [pista.arcoDe(1, 0.5), 2.6], [pista.arcoDe(6, 0.5), 2.5], [pista.arcoDe(14, 0.5), 2.6]].forEach(([arco, lateral]) => {
        const p = pista.exacta(arco);
        const x = p.x - p.tz * lateral;
        const z = p.z + p.tx * lateral;
        const a = mundo.en(x, 0, z, arco, 0, 0, horno(x, z));
        a.caja('mate', 0xd4551c, 0.86, 0.06, 0.86, 0, 0.03, 0, { r: 0.02 });
        a.cil('mate', 0xd4551c, 0.06, 0.32, 1.3, 0, 0.71, 0, { seg: 24 });
        a.cil('mate', 0xe8e6e0, 0.168, 0.238, 0.3, 0, 0.78, 0, { seg: 24 });
    });

    // --- fundir todo lo estático ---
    ['mate', 'brillo', 'metal', 'goma', 'luz'].forEach((lote) => {
        const geometria = lotes.fundir(lote);
        if (!geometria) return;
        const malla = new THREE.Mesh(geometria, mat[lote]);
        if (lote !== 'luz') {
            malla.castShadow = malla.receiveShadow = true;
            sombras.push(malla);
        }
        scene.add(malla);
    });

    // --- las luces que cambian: testigos de las barreras y tiras de los exhibidores ---
    const senales = [
        [testigos, new THREE.BoxGeometry(0.05, 0.05, 0.02)],
        [tiras, new THREE.BoxGeometry(1, 0.035, 0.03)],
    ].map(([lista, geometria]) => {
        const malla = new THREE.InstancedMesh(geometria, new THREE.MeshBasicMaterial({ toneMapped: false }), lista.length);
        lista.forEach((luz, i) => {
            malla.setMatrixAt(i, luz.matriz);
            malla.setColorAt(i, tinta(0x000000));
        });
        scene.add(malla);
        return { lista, malla };
    });
    const REPOSO = 0.3; // brillo de una pantalla cuando el robot no está en su parada
    let senalada = null;

    // prende lo de la parada donde está el robot y deja el resto en reposo (con el laboratorio abierto, todo)
    function senalar(dt, estado) {
        const cual = estado.lab ? 'todas' : estado.parada;
        if (cual !== senalada) {
            senalada = cual;
            const fuerte = completa ? 3.2 : 1.2;
            const flojo = completa ? 0.42 : 0.3;
            senales.forEach(({ lista, malla }) => {
                lista.forEach((luz, i) => {
                    const prendida = cual === 'todas' || luz.cuales.includes(cual);
                    malla.setColorAt(i, _c.copy(luz.color).multiplyScalar(prendida ? fuerte : flojo));
                });
                malla.instanceColor.needsUpdate = true;
            });
        }
        pantallas.forEach((p) => {
            const activa = cual === 'todas' || p.parada === cual;
            if (activa && !p.activa) p.t = 0;
            p.activa = activa;
            p.t += dt;
            if (!activa) p.nivel += (REPOSO - p.nivel) * (quieto ? 1 : 1 - Math.exp(-dt / 0.3));
            // al prender parpadea una vez, como un monitor que arranca, y después queda
            else p.nivel = quieto ? 1 : p.t < 0.06 ? 0.8 : p.t < 0.13 ? 0.38 : Math.min(1, 0.62 + (p.t - 0.13) * 2.2);
            p.malla.material.color.setScalar(p.nivel);
        });
    }

    // ===== El robot =====
    const robot = new THREE.Group();
    scene.add(robot);
    const ruedas = [];
    let leds = null;
    {
        const piezas = crearLotes();
        const a = armador(piezas);
        const yPlaca = 0.19;
        const grosor = 0.016;
        const arriba = yPlaca + grosor;

        // la placa: el chasis del robot es su propio circuito impreso
        const forma = new THREE.Shape();
        const contorno = [[-0.30, -0.26], [-0.26, -0.30], [0.12, -0.30], [0.46, -0.13], [0.57, -0.13], [0.60, -0.20], [0.70, -0.20], [0.70, 0.20], [0.60, 0.20], [0.57, 0.13], [0.46, 0.13], [0.12, 0.30], [-0.26, 0.30], [-0.30, 0.26]];
        contorno.forEach(([x, z], i) => (i ? forma.lineTo(x, z) : forma.moveTo(x, z)));
        forma.closePath();
        const placa = new THREE.ExtrudeGeometry(forma, { depth: grosor, bevelEnabled: false });
        const uv = placa.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.3, 1 - (uv.getY(i) + 0.3) / 0.6);
        placa.rotateX(Math.PI / 2);
        placa.translate(0, arriba, 0);
        const texPlaca = textura(lienzo(1024, 614, dibujarPlaca), { anisotropia: anis });
        const mallaPlaca = new THREE.Mesh(placa, completa
            ? new THREE.MeshStandardMaterial({ map: texPlaca, roughness: 0.34, metalness: 0.15, envMapIntensity: 1.4 })
            : new THREE.MeshMatcapMaterial({ map: texPlaca, matcap: mat.brillo.matcap, color: 0xdddddd }));
        mallaPlaca.castShadow = true;
        robot.add(mallaPlaca);

        // batería, con su etiqueta, la cinta que la sujeta y los cables
        a.caja('brillo', 0x39485e, 0.2, 0.09, 0.4, -0.17, arriba + 0.05, 0, { r: 0.025 });
        a.caja('mate', 0xe3bd1c, 0.12, 0.004, 0.26, -0.17, arriba + 0.097, 0, { r: 0 });
        a.caja('goma', 0x0b0b0c, 0.07, 0.1, 0.42, -0.17, arriba + 0.052, 0, { r: 0.02 });
        a.caja('mate', 0xe9e8e3, 0.05, 0.035, 0.08, -0.04, arriba + 0.02, 0.2, { r: 0.006 });

        // Arduino Nano sobre sus zócalos
        const nano = a.en(0.2, arriba, 0);
        [-0.078, 0.078].forEach((z) => {
            nano.caja('mate', 0x0c0c0d, 0.43, 0.05, 0.022, 0, 0.025, z, { r: 0.003 });
            nano.caja('metal', 0xc9a44c, 0.41, 0.006, 0.008, 0, 0.068, z, { r: 0 });
        });
        nano.caja('brillo', 0x0d3a6e, 0.43, 0.012, 0.18, 0, 0.057, 0, { r: 0.004 });
        nano.caja('mate', 0x101012, 0.072, 0.012, 0.072, 0.02, 0.069, 0, { r: 0.002, ry: Math.PI / 4 });
        nano.caja('metal', 0xb9bdc2, 0.075, 0.036, 0.078, -0.185, 0.08, 0, { r: 0.006 });
        nano.caja('metal', 0xcfd2d6, 0.03, 0.014, 0.03, 0.13, 0.07, 0, { r: 0.003 });
        nano.caja('mate', 0xe9e8e3, 0.016, 0.012, 0.016, 0.13, 0.08, 0, { r: 0.003 });
        nano.caja('luz', tinta(0xff3b30, completa ? 2 : 1), 0.012, 0.006, 0.008, 0.17, 0.066, -0.04, { r: 0 });

        // driver de motores, capacitor, zumbador, llave y pulsador
        a.caja('brillo', 0x7c1622, 0.14, 0.012, 0.14, 0.0, arriba + 0.03, 0.2, { r: 0.004 });
        a.caja('mate', 0x0c0c0d, 0.05, 0.012, 0.07, 0.0, arriba + 0.042, 0.2, { r: 0.002 });
        a.caja('mate', 0x0c0c0d, 0.13, 0.024, 0.016, 0.0, arriba + 0.012, 0.262, { r: 0.002 });
        a.cil('brillo', 0x15254a, 0.034, 0.034, 0.08, 0.0, arriba + 0.04, -0.2, { seg: 20 });
        a.cil('metal', 0xc6cace, 0.03, 0.03, 0.004, 0.0, arriba + 0.082, -0.2, { seg: 20 });
        a.cil('mate', 0x0c0c0d, 0.042, 0.042, 0.045, 0.1, arriba + 0.0225, -0.215, { seg: 20 });
        a.cil('mate', 0x1f1f21, 0.012, 0.012, 0.004, 0.1, arriba + 0.047, -0.215, { seg: 10 });
        a.caja('mate', 0x0c0c0d, 0.07, 0.03, 0.034, -0.26, arriba + 0.015, 0.2, { r: 0.004 });
        a.caja('metal', 0xc6cace, 0.02, 0.03, 0.014, -0.245, arriba + 0.04, 0.2, { r: 0.003 });
        a.caja('metal', 0xb9bdc2, 0.045, 0.02, 0.045, -0.26, arriba + 0.01, -0.21, { r: 0.004 });
        a.cil('mate', 0x0c0c0d, 0.014, 0.014, 0.016, -0.26, arriba + 0.027, -0.21, { seg: 12 });

        // motores, cajas reductoras y soportes, debajo de la placa
        [-1, 1].forEach((lado) => {
            a.cil('metal', 0xbfc3c8, 0.04, 0.04, 0.15, 0, 0.15, lado * 0.17, { seg: 20, rx: Math.PI / 2 });
            a.caja('metal', 0xb0883a, 0.075, 0.066, 0.07, 0, 0.15, lado * 0.275, { r: 0.006 });
            a.caja('mate', 0xe6e5e0, 0.1, 0.036, 0.09, 0, 0.172, lado * 0.25, { r: 0.008 });
            a.cil('metal', 0xd0d3d7, 0.012, 0.012, 0.08, 0, 0.15, lado * 0.34, { seg: 10, rx: Math.PI / 2 });
        });

        // rueda loca
        a.cil('mate', 0x0f0f11, 0.062, 0.062, 0.09, 0.42, 0.145, 0, { seg: 20 });
        a.bola('metal', 0xd5d8dc, 0.052, 0.42, 0.052, 0);

        // barra de sensores, colgada de dos separadores de bronce
        a.caja('brillo', 0x0c0e10, 0.14, 0.011, 0.66, ROBOT.barra, 0.0455, 0, { r: 0.004 });
        [-0.15, 0.15].forEach((z) => a.cil('metal', 0xb0883a, 0.018, 0.018, 0.139, 0.65, 0.1205, z, { seg: 6 }));
        [-0.15, 0.15].forEach((z) => a.cil('metal', 0xc6cace, 0.022, 0.022, 0.008, 0.65, arriba + 0.004, z, { seg: 12 }));
        for (let i = 0; i < ROBOT.sensores; i++) {
            const z = (i - (ROBOT.sensores - 1) / 2) * ROBOT.paso;
            a.caja('mate', 0x0a0a0b, 0.034, 0.022, 0.03, ROBOT.barra + 0.02, 0.029, z, { r: 0.004 });
            a.caja('mate', 0x1c1c1e, 0.016, 0.006, 0.01, ROBOT.barra - 0.04, 0.054, z, { r: 0 });
        }
        a.caja('mate', 0xe9e8e3, 0.03, 0.034, 0.24, ROBOT.barra - 0.045, 0.068, 0, { r: 0.004 });

        // los cables de la barra al Arduino: el arcoíris de todo robot de taller
        ['#6b4a2e', '#c8281e', '#e0741a', '#e3c21c', '#3d9b46', '#2a5fc2', '#7a3fb0', '#a8acb2'].forEach((color, i) => {
            const k = i - 3.5;
            const curva = new THREE.CatmullRomCurve3([
                V(ROBOT.barra - 0.045, 0.085, k * 0.028),
                V(0.55, 0.2 + Math.abs(k) * 0.004, k * 0.03),
                V(0.5, 0.31, k * 0.027),
                V(0.43, 0.3, k * 0.024),
                V(0.405, arriba + 0.05, k * 0.022),
            ]);
            a.geo('mate', color, new THREE.TubeGeometry(curva, 18, 0.0095, 6, false), 0, 0, 0);
        });
        // cables de la batería
        [['#c8281e', 0.012], ['#111113', -0.012]].forEach(([color, dz]) => {
            const curva = new THREE.CatmullRomCurve3([V(-0.17, arriba + 0.06, 0.2), V(-0.13, arriba + 0.09, 0.24 + dz), V(-0.07, arriba + 0.06, 0.22 + dz), V(-0.045, arriba + 0.03, 0.2 + dz)]);
            a.geo('mate', color, new THREE.TubeGeometry(curva, 12, 0.009, 6, false), 0, 0, 0);
        });

        ['mate', 'brillo', 'metal', 'goma', 'luz'].forEach((lote) => {
            const geometria = piezas.fundir(lote);
            if (!geometria) return;
            const malla = new THREE.Mesh(geometria, mat[lote]);
            if (lote !== 'luz') malla.castShadow = true;
            robot.add(malla);
        });

        // ruedas: cubierta de goma con dibujo y llanta de cinco rayos
        const radio = ROBOT.radioRueda;
        const perfil = [[radio * 0.66, -0.055], [radio * 0.93, -0.055], [radio, -0.038], [radio, 0.038], [radio * 0.93, 0.055], [radio * 0.66, 0.055]].map(([x, y]) => new THREE.Vector2(x, y));
        const cubierta = new THREE.LatheGeometry(perfil, 44);
        const dibujoGoma = textura(lienzo(64, 32, (g, w, h) => {
            g.fillStyle = '#808080';
            g.fillRect(0, 0, w, h);
            g.fillStyle = '#303030';
            for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h);
        }), { color: false, repetir: true });
        dibujoGoma.repeat.set(10, 1);
        const matCubierta = completa
            ? new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.88, bumpMap: dibujoGoma, bumpScale: 1.4 })
            : new THREE.MeshMatcapMaterial({ color: 0x1c1c1e, matcap: mat.mate.matcap });
        const llanta = crearLotes();
        const b = armador(llanta);
        b.cil('mate', 0x101012, radio * 0.68, radio * 0.68, 0.085, 0, 0, 0, { seg: 32 });
        [-1, 1].forEach((cara) => {
            b.cil('brillo', 0xc6ff4d, radio * 0.69, radio * 0.69, 0.012, 0, cara * 0.05, 0, { seg: 32, abierto: false });
            b.cil('mate', 0x0c0c0d, radio * 0.56, radio * 0.56, 0.006, 0, cara * 0.056, 0, { seg: 32 });
            for (let k = 0; k < 5; k++) {
                b.caja('brillo', 0xc6ff4d, radio * 1.14, 0.012, 0.024, 0, cara * 0.058, 0, { r: 0.004, ry: k * Math.PI * 2 / 5 + 0.3 });
            }
            b.cil('metal', 0xd0d3d7, 0.03, 0.03, 0.02, 0, cara * 0.064, 0, { seg: 16 });
        });
        const partesLlanta = ['mate', 'brillo', 'metal'].map((lote) => [llanta.fundir(lote), mat[lote]]);
        [-1, 1].forEach((lado) => {
            const rueda = new THREE.Group();
            const goma = new THREE.Mesh(cubierta, matCubierta);
            goma.castShadow = true;
            rueda.add(goma);
            partesLlanta.forEach(([geometria, material]) => {
                const malla = new THREE.Mesh(geometria, material);
                malla.castShadow = true;
                rueda.add(malla);
            });
            // (el eje de la rueda es el Y del grupo interior: se acuesta para que apunte a los costados)
            const eje = new THREE.Group();
            eje.rotation.x = Math.PI / 2;
            eje.position.set(0, radio, lado * ROBOT.via / 2);
            eje.add(rueda);
            robot.add(eje);
            ruedas.push(rueda);
        });

        // los LEDs testigo de la barra: uno por sensor, se prenden con la lectura real
        leds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.012, 0.028), new THREE.MeshBasicMaterial({ toneMapped: false }), ROBOT.sensores + 1);
        for (let i = 0; i < ROBOT.sensores; i++) {
            leds.setMatrixAt(i, matriz(ROBOT.barra + 0.045, 0.057, (i - (ROBOT.sensores - 1) / 2) * ROBOT.paso));
            leds.setColorAt(i, tinta(0x200804));
        }
        // y el LED de estado del Arduino, que late
        leds.setMatrixAt(ROBOT.sensores, matriz(0.2 + 0.17, arriba + 0.066, 0.04));
        leds.setColorAt(ROBOT.sensores, tinta(0xc6ff4d));
        robot.add(leds);
    }

    // sombra de contacto: un manchón suave bajo el robot (en las dos versiones)
    const manchon = new THREE.Mesh(
        new THREE.PlaneGeometry(1.75, 1.35),
        new THREE.MeshBasicMaterial({ map: textura(lienzo(128, 128, dibujarSombra)), transparent: true, depthWrite: false, opacity: completa ? 0.55 : 0.8 }),
    );
    manchon.rotation.x = -Math.PI / 2;
    manchon.position.set(0.18, 0.004, 0);
    manchon.renderOrder = 2;
    robot.add(manchon);

    // la estela: por dónde pasó el robot, teñida según el error (solo se ve con el laboratorio abierto)
    const LARGO_ESTELA = completa ? 420 : 240;
    const estela = {
        n: 0,
        pos: new Float32Array(LARGO_ESTELA * 6),
        col: new Float32Array(LARGO_ESTELA * 8),
        puntos: [],
        malla: null,
    };
    {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(estela.pos, 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute('color', new THREE.BufferAttribute(estela.col, 4).setUsage(THREE.DynamicDrawUsage));
        const indices = [];
        for (let i = 0; i < LARGO_ESTELA - 1; i++) indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        g.setIndex(indices);
        estela.malla = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
        estela.malla.frustumCulled = false;
        estela.malla.visible = false;
        estela.malla.renderOrder = 3;
        scene.add(estela.malla);
    }
    const calmo = tinta(0xf2f4f5);
    const calido = tinta(0xff8a3d);
    const _c = new THREE.Color();

    function trazarEstela(x, z, rumbo, error, visible) {
        estela.malla.visible = visible;
        if (!visible) {
            estela.puntos.length = 0;
            return;
        }
        const ultimo = estela.puntos[estela.puntos.length - 1];
        if (!ultimo || Math.hypot(ultimo.x - x, ultimo.z - z) > 0.07) {
            estela.puntos.push({ x, z, rumbo, error: Math.min(1, Math.abs(error)) });
            if (estela.puntos.length > LARGO_ESTELA) estela.puntos.shift();
        }
        const n = estela.puntos.length;
        for (let i = 0; i < n; i++) {
            const p = estela.puntos[i];
            const dx = -Math.sin(p.rumbo) * 0.035;
            const dz = Math.cos(p.rumbo) * 0.035;
            estela.pos.set([p.x + dx, 0.012, p.z + dz, p.x - dx, 0.012, p.z - dz], i * 6);
            _c.copy(calmo).lerp(calido, suave(0.06, 0.45, p.error));
            const alfa = (i / n) ** 1.6 * 0.85;
            estela.col.set([_c.r, _c.g, _c.b, alfa, _c.r, _c.g, _c.b, alfa], i * 8);
        }
        estela.malla.geometry.setDrawRange(0, Math.max(0, (n - 1) * 6));
        estela.malla.geometry.attributes.position.needsUpdate = true;
        estela.malla.geometry.attributes.color.needsUpdate = true;
    }

    // ===== Luces, reflejo y post-procesado (versión completa) =====
    const focos = [];
    let clave = null;
    let composer = null;
    let bloom = null;
    let reflejo = null;
    let grano = null;
    const tamano = new THREE.Vector2();

    if (completa) {
        lamparas.forEach((l) => {
            const foco = new THREE.SpotLight(0xffe7cf, 0, 34, 1.02, 0.85, 1.7);
            foco.position.set(l.x, l.y + 0.2, l.z);
            foco.target.position.set(l.x, 0, l.z);
            scene.add(foco, foco.target);
            focos.push(foco);
        });

        // una luz de relleno fría, desde arriba y de costado, que es la que proyecta las sombras
        clave = new THREE.DirectionalLight(0xbcd0ff, 0);
        clave.castShadow = true;
        clave.shadow.mapSize.set(768, 768);
        clave.shadow.camera.left = clave.shadow.camera.bottom = -11;
        clave.shadow.camera.right = clave.shadow.camera.top = 11;
        clave.shadow.camera.near = 1;
        clave.shadow.camera.far = 60;
        clave.shadow.bias = -0.0006;
        clave.shadow.normalBias = 0.02;
        scene.add(clave, clave.target);
        renderer.shadowMap.enabled = true;

        const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { OutputPass }, { Reflector }] = await Promise.all([
            import('three/addons/postprocessing/EffectComposer.js'),
            import('three/addons/postprocessing/RenderPass.js'),
            import('three/addons/postprocessing/UnrealBloomPass.js'),
            import('three/addons/postprocessing/ShaderPass.js'),
            import('three/addons/postprocessing/OutputPass.js'),
            import('three/addons/objects/Reflector.js'),
        ]);

        // el reflejo de la melamina: la escena espejada, desenfocada y más fuerte en ángulo rasante
        reflejo = new Reflector(new THREE.PlaneGeometry(mesa.ancho, mesa.fondo), {
            textureWidth: 1024,
            textureHeight: 576,
            clipBias: 0.002,
            shader: {
                uniforms: {
                    color: { value: null },
                    tDiffuse: { value: null },
                    textureMatrix: { value: null },
                    uCamara: { value: V() },
                    uPaso: { value: new THREE.Vector2(1 / 1024, 1 / 576) },
                },
                vertexShader: /* glsl */`
                    uniform mat4 textureMatrix;
                    varying vec4 vUv;
                    varying vec3 vMundo;
                    void main() {
                        vUv = textureMatrix * vec4(position, 1.0);
                        vMundo = (modelMatrix * vec4(position, 1.0)).xyz;
                        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                    }`,
                fragmentShader: /* glsl */`
                    uniform sampler2D tDiffuse;
                    uniform vec3 uCamara;
                    uniform vec2 uPaso;
                    varying vec4 vUv;
                    varying vec3 vMundo;
                    void main() {
                        vec2 uv = vUv.xy / vUv.w;
                        vec3 hacia = uCamara - vMundo;
                        float lejos = length(hacia);
                        // más desenfocado cuanto más lejos del objeto reflejado (aproximado con la distancia)
                        float radio = clamp(2.0 + lejos * 0.22, 2.0, 9.0);
                        vec3 suma = vec3(0.0);
                        float peso = 0.0;
                        for (int i = 0; i < 12; i++) {
                            float a = float(i) * 2.399963;
                            float r = sqrt((float(i) + 0.5) / 12.0) * radio;
                            vec2 corrido = vec2(cos(a), sin(a) * 1.8) * r * uPaso;
                            suma += texture2D(tDiffuse, uv + corrido).rgb;
                            peso += 1.0;
                        }
                        vec3 reflejado = suma / peso;
                        float rasante = pow(1.0 - clamp(hacia.y / lejos, 0.0, 1.0), 3.0);
                        float fuerza = mix(0.05, 0.62, rasante);
                        gl_FragColor = vec4(reflejado * fuerza, 1.0);
                    }`,
            },
        });
        reflejo.rotation.x = -Math.PI / 2;
        reflejo.position.set(mesa.cx, 0.003, mesa.cz);
        reflejo.material.transparent = true;
        reflejo.material.blending = THREE.AdditiveBlending;
        reflejo.material.depthWrite = false;
        reflejo.renderOrder = 1;
        scene.add(reflejo);

        const destino = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
        composer = new EffectComposer(renderer, destino);
        composer.addPass(new RenderPass(scene, camera));
        bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.5, 1.0);
        composer.addPass(bloom);
        grano = new ShaderPass({
            uniforms: { tDiffuse: { value: null }, uTiempo: { value: 0 }, uGrano: { value: 0.028 }, uVineta: { value: 0.42 } },
            vertexShader: /* glsl */`
                varying vec2 vUv;
                void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: /* glsl */`
                uniform sampler2D tDiffuse;
                uniform float uTiempo;
                uniform float uGrano;
                uniform float uVineta;
                varying vec2 vUv;
                float ruido(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
                void main() {
                    vec3 color = texture2D(tDiffuse, vUv).rgb;
                    vec2 centro = vUv - 0.5;
                    color *= 1.0 - uVineta * smoothstep(0.25, 0.95, dot(centro, centro) * 2.0);
                    color += (ruido(vUv * 900.0 + uTiempo) - 0.5) * uGrano * (0.4 + color);
                    gl_FragColor = vec4(max(color, 0.0), 1.0);
                }`,
        });
        composer.addPass(grano);
        composer.addPass(new OutputPass());
    }

    // ===== Encendido: las lámparas prenden de a una, desde la largada =====
    const encendido = { t: quieto ? 99 : -1, hecho: quieto };
    const brilloLampara = lamparas.map(() => 0);
    const orden = lamparas.map((l, i) => i).sort((a, b) => {
        const la = pista.exacta(0);
        return Math.hypot(lamparas[a].x - la.x, lamparas[a].z - la.z) - Math.hypot(lamparas[b].x - la.x, lamparas[b].z - la.z);
    });
    const turno = lamparas.map((l, i) => orden.indexOf(i));
    const calidoLampara = tinta(0xffe2c2, completa ? 5.2 : 1);

    function alumbrar(dt) {
        if (encendido.t < 0) return;
        encendido.t += dt;
        let cambio = false;
        lamparas.forEach((l, i) => {
            const t = encendido.t - 0.25 - turno[i] * 0.16;
            // un parpadeo al arrancar, como un tubo viejo, y después queda
            let nivel = t <= 0 ? 0 : t < 0.07 ? 0.7 : t < 0.13 ? 0.15 : Math.min(1, 0.55 + (t - 0.13) * 1.6);
            if (quieto) nivel = 1;
            if (nivel !== brilloLampara[i]) {
                brilloLampara[i] = nivel;
                cambio = true;
                if (focos[i]) focos[i].intensity = 118 * nivel;
                difusores.setColorAt(i, _c.copy(calidoLampara).multiplyScalar(nivel));
            }
        });
        if (cambio) difusores.instanceColor.needsUpdate = true;
        if (clave) clave.intensity = 0.55 * Math.min(1, encendido.t / 1.6);
        if (encendido.t > 0.25 + lamparas.length * 0.16 + 0.8) encendido.hecho = true;
    }

    // ===== Cámara =====
    const centro = V(mesa.cx, 0, mesa.cz);
    const cam = {
        pos: V(), mira: V(), listo: false,
        rumbo: 0,           // sentido de marcha suavizado (ángulo)
        general: 0,         // 0 = junto al robot, 1 = la cámara alta del laboratorio
        acerca: quieto ? 1 : 0,
        fov: 34,            // el lente de esta ventana (se elige al medir)
        apuro: 0,           // cuánto se abre el lente por la velocidad
    };
    const _pos = V();
    const _mira = V();
    const _a = V();
    const _b = V();
    // la cámara del laboratorio: alta, siempre mirando hacia el fondo de la mesa, siguiendo al robot
    const alta = { adelante: V(), puntos: [V(), V(), V(), V(), V()], libre: null, aire: 0 };

    // el encuadre de cada parada depende de la ventana: se rehace cada vez que cambia de tamaño
    function componer() {
        const tanV = Math.tan(rad(cam.fov / 2));
        const angosto = movil();
        sitios.forEach((s) => {
            const toma = s.tomas[angosto ? 1 : 0];
            const puntos = s.puntos.concat(angosto ? s.angostos : s.anchos);
            encajar({ adelante: toma.adelante, puntos, libre: libre(s), aire: toma.aire }, tanV, camera.aspect, s.camara, s.mira);
        });
    }

    function envolver(angulo) {
        let a = angulo % (Math.PI * 2);
        if (a > Math.PI) a -= Math.PI * 2;
        if (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function encuadrar(dt, estado) {
        const r = estado.robot;
        const angosto = movil();
        const k = (tau) => (quieto || !cam.listo ? 1 : 1 - Math.exp(-dt / tau));

        // el sentido de marcha sale de la pista, no del robot: así la cámara no tiembla cuando el robot oscila
        const marcha = Math.atan2(pista.tz[r.idx] * r.sentido, pista.tx[r.idx] * r.sentido);
        cam.rumbo += envolver(marcha - cam.rumbo) * k(0.42);
        const dx = Math.cos(cam.rumbo);
        const dz = Math.sin(cam.rumbo);

        // persecución: detrás y arriba del robot
        const atras = angosto ? 7.4 : 6.2;
        const arriba = angosto ? 3.1 : 2.25;
        _pos.set(r.x - dx * atras, arriba, r.z - dz * atras);
        _mira.set(r.x + dx * 1.5, 0.32, r.z + dz * 1.5);

        // cerca de una parada, la cámara pasa a su encuadre
        if (!estado.libre) {
            let mejor = null;
            let peso = 0;
            sitios.forEach((s) => {
                const p = suave(8.5, 1.4, Math.abs(estado.arco - s.arco));
                if (p > peso) {
                    peso = p;
                    mejor = s;
                }
            });
            if (mejor) {
                // la mirada se suelta antes que la posición: cuando el robot arranca, la cámara primero gira
                // para seguirlo y recién después sale atrás de él
                _pos.lerp(mejor.camara, peso);
                _mira.lerp(mejor.mira, suave(3.8, 0.8, Math.abs(estado.arco - mejor.arco)));
            }
        }

        // en el laboratorio la cámara sube y sigue al robot desde arriba, sin girar: así se ve cómo
        // serpentea sobre la línea y la estela que deja
        cam.general += ((estado.lab ? 1 : 0) - cam.general) * k(0.5);
        if (cam.general > 0.001) {
            const g = suave(0, 1, cam.general);
            // (no puede subir más que las lámparas, que cuelgan a 6,8: por eso mira en diagonal y de cerca)
            const el = rad(angosto ? 50 : 42);
            alta.adelante.set(0, -Math.sin(el), -Math.cos(el));
            const medioX = angosto ? 1.9 : 2.9;
            const medioZ = angosto ? 2.6 : 2.4;
            // (un poco corrida hacia donde va el robot, para ver lo que viene)
            const cx = r.x + dx * 1.2;
            const cz = r.z + dz * 1.2;
            alta.puntos[0].set(cx - medioX, 0, cz - medioZ);
            alta.puntos[1].set(cx + medioX, 0, cz - medioZ);
            alta.puntos[2].set(cx - medioX, 0, cz + medioZ);
            alta.puntos[3].set(cx + medioX, 0, cz + medioZ);
            alta.puntos[4].set(r.x, 0.4, r.z);
            alta.libre = libre(null);
            encajar(alta, Math.tan(rad(cam.fov / 2)), camera.aspect, _a, _b);
            _pos.lerp(_a, g);
            _mira.lerp(_b, g);
        }

        // al entrar, la cámara se acerca despacio
        cam.acerca += (1 - cam.acerca) * k(1.5);
        _a.copy(_pos).sub(_mira).multiplyScalar(1 + (1 - cam.acerca) * 0.3).add(_mira);
        _pos.copy(_a);

        // la mirada sigue al robot más rápido que la posición: la cámara se estira y lo alcanza, pero no lo
        // pierde de vista cuando acelera (y en el laboratorio va más pegada, porque el robot corre)
        cam.pos.lerp(_pos, k(0.34 - 0.2 * cam.general));
        cam.mira.lerp(_mira, k(0.13));
        cam.listo = true;
        camera.position.copy(cam.pos);
        camera.lookAt(cam.mira);

        // a mucha velocidad (los traslados largos, cuando se salta de una sección a otra lejana) el lente
        // se abre un poco: se siente el envión
        const velocidad = Math.abs(r.vi + r.vd) / 2;
        cam.apuro += ((quieto ? 0 : suave(20, 62, velocidad)) - cam.apuro) * k(0.3);
        const fov = cam.fov + 10 * cam.apuro;
        if (Math.abs(fov - camera.fov) > 0.02) {
            camera.fov = fov;
            camera.updateProjectionMatrix();
        }
    }

    // ===== Medidas =====
    function medir() {
        const w = canvas.clientWidth || innerWidth;
        const h = canvas.clientHeight || innerHeight;
        if (w === tamano.x && h === tamano.y) return;
        tamano.set(w, h);
        renderer.setPixelRatio(ratio);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        cam.fov = movil() ? 46 : 34;
        camera.fov = cam.fov + 10 * cam.apuro;
        camera.updateProjectionMatrix();
        if (composer) {
            composer.setPixelRatio(ratio);
            composer.setSize(w, h);
        }
        componer();
    }

    // ===== Escalera de calidad: si los cuadros caen, se apaga lo más caro =====
    const medida = { suma: 0, cuadros: 0, espera: 3.5, paso: 0 };
    function bajar() {
        medida.paso += 1;
        if (completa) {
            if (medida.paso === 1 && reflejo) reflejo.visible = false;
            else if (medida.paso === 2) { ratio = Math.min(ratio, 1); tamano.set(0, 0); medir(); }
            else if (medida.paso === 3) { bloom.enabled = false; renderer.shadowMap.enabled = false; clave.castShadow = false; }
            else return false;
        } else {
            if (ratio <= 0.85) return false;
            ratio = Math.max(0.85, ratio - 0.25);
            tamano.set(0, 0);
            medir();
        }
        return true;
    }

    function vigilar(dt) {
        if (medida.espera > 0) {
            medida.espera -= dt;
            return;
        }
        medida.suma += dt;
        medida.cuadros += 1;
        if (medida.cuadros < 80) return;
        const fps = medida.cuadros / medida.suma;
        medida.suma = 0;
        medida.cuadros = 0;
        if (fps < 44 && !estadoFijo) {
            bajar();
            medida.espera = 2;
        }
    }
    let estadoFijo = false;

    // ===== Un cuadro =====
    let tiempo = 0;
    const _led = new THREE.Color();
    const ledApagado = tinta(0x1c0703);
    const ledPrendido = tinta(0xff5a2c, completa ? 3.4 : 1.25);
    const ledEstado = tinta(0xc6ff4d, completa ? 2.6 : 1.1);

    const realce = lamparas.map(() => 0);

    //   dibujar  false cuando el contenido tapa toda la pantalla: la escena sigue su curso, pero no se pinta
    function cuadro(dt, estado, dibujar = true) {
        tiempo += dt;
        medir();
        const r = estado.robot;

        robot.position.set(r.x, 0, r.z);
        robot.rotation.y = -r.rumbo;
        ruedas[0].rotation.y -= (r.vi / ROBOT.radioRueda) * dt;
        ruedas[1].rotation.y -= (r.vd / ROBOT.radioRueda) * dt;
        for (let i = 0; i < ROBOT.sensores; i++) leds.setColorAt(i, _led.copy(ledApagado).lerp(ledPrendido, r.lecturas[i]));
        leds.setColorAt(ROBOT.sensores, _led.copy(ledEstado).multiplyScalar(0.35 + 0.65 * (Math.sin(tiempo * 5) > 0.3 ? 1 : 0.2)));
        leds.instanceColor.needsUpdate = true;

        trazarEstela(r.x, r.z, r.rumbo, r.error, Boolean(estado.lab));
        ponerReloj(estado.reloj);
        alumbrar(dt);
        senalar(dt, estado);
        encuadrar(dt, estado);

        // la lámpara de la parada donde está el robot sube un poco: es su luz de escena
        for (let i = 0; i < focos.length; i++) {
            const quiere = !estado.lab && estado.parada === i ? 1 : 0;
            realce[i] += (quiere - realce[i]) * (quieto ? 1 : 1 - Math.exp(-dt / 0.6));
            focos[i].intensity = 118 * brilloLampara[i] * (1 + 0.3 * realce[i]);
        }

        if (clave) {
            clave.target.position.set(r.x, 0, r.z);
            clave.position.set(r.x - 5, 17, r.z + 7);
        }
        if (reflejo) reflejo.material.uniforms.uCamara.value.copy(camera.position);
        if (grano) grano.uniforms.uTiempo.value = (tiempo * 7) % 50;
        if (!dibujar) return;

        renderer.info.reset();
        if (composer) composer.render(dt);
        else renderer.render(scene, camera);
        vigilar(dt);
    }

    medir();

    return {
        completa,
        cuadro,
        medir,
        componer,
        bajar,
        encender() {
            if (encendido.t < 0) encendido.t = 0;
        },
        fijar(valor) {
            estadoFijo = valor;
        },
        stats() {
            return {
                calidad: completa ? 'completa' : 'liviana',
                drawCalls: renderer.info.render.calls,
                triangulos: renderer.info.render.triangles,
                pixelRatio: ratio,
                escalon: medida.paso,
                lamparas: lamparas.length,
            };
        },
        // para capturas y pruebas
        interno: { renderer, scene, camera, cam, sitios, composer, reflejo, bloom, focos, clave },
    };
}
