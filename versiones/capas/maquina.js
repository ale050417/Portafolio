// La impresora: una máquina de pórtico que corre sobre guías a lo largo de una fila de camas.
// Está modelada con piezas reales (perfiles de aluminio ranurados, guías lineales con sus patines, husillos,
// motores paso a paso, cabezal con ventilador y boquilla de bronce), todo en milímetros.
//
// Las partes que se mueven juntas se funden en una sola malla por material, así toda la máquina sale
// en un puñado de llamadas de dibujo.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PASO = 310;      // de una cama a la siguiente
export const LADO = 262;      // lado de la chapa
const RIEL = 186;             // a qué distancia del centro corren las guías
// del pico de la boquilla hacia atrás: dónde quedan la viga y las columnas
const VIGA = { y: 58, z: -56 };
const COLUMNA = -86;

// ===== Para armar mallas fundidas por material =====
function bolsa() {
    const porMaterial = new Map();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const uno = new THREE.Vector3(1, 1, 1);

    return {
        // agrega una geometría en (x, y, z), girada si hace falta
        poner(geometria, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
            const g = geometria.index ? geometria.toNonIndexed() : geometria.clone();
            g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), uno));
            // (solo lo que se dibuja: posición, normal y uv)
            for (const nombre of Object.keys(g.attributes)) {
                if (!['position', 'normal', 'uv'].includes(nombre)) g.deleteAttribute(nombre);
            }
            if (!porMaterial.has(material)) porMaterial.set(material, []);
            porMaterial.get(material).push(g);
        },
        // deja en el grupo una malla por material
        cerrar(grupo, { sombra = true } = {}) {
            for (const [material, geometrias] of porMaterial) {
                const malla = new THREE.Mesh(mergeGeometries(geometrias), material);
                malla.castShadow = sombra;
                malla.receiveShadow = true;
                grupo.add(malla);
                geometrias.forEach((g) => g.dispose());
            }
            return grupo;
        },
    };
}

const caja = (w, h, d, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d));
const cilindro = (r, h, lados = 24, r2 = r) => new THREE.CylinderGeometry(r2, r, h, lados);

// Perfil de aluminio ranurado (20 × 20 por módulo), extruido a lo largo de Z y centrado.
function perfilRanurado(modulosX, modulosY, largo) {
    const w = modulosX * 20;
    const h = modulosY * 20;
    const forma = new THREE.Shape();
    const ranura = 3.1;
    const fondo = 5.6;
    const puntos = [];

    // recorre el contorno en sentido antihorario, hundiendo una ranura en el centro de cada módulo
    const lado = (x0, y0, x1, y1, modulos) => {
        const dx = (x1 - x0) / modulos;
        const dy = (y1 - y0) / modulos;
        const largoLado = Math.hypot(dx, dy);
        const ux = dx / largoLado;
        const uy = dy / largoLado;
        // hacia adentro del perfil
        const nx = -uy;
        const ny = ux;
        for (let i = 0; i < modulos; i++) {
            const cx = x0 + dx * (i + 0.5);
            const cy = y0 + dy * (i + 0.5);
            puntos.push(
                [x0 + dx * i, y0 + dy * i],
                [cx - ux * ranura, cy - uy * ranura],
                [cx - ux * ranura + nx * fondo, cy - uy * ranura + ny * fondo],
                [cx + ux * ranura + nx * fondo, cy + uy * ranura + ny * fondo],
                [cx + ux * ranura, cy + uy * ranura],
            );
        }
    };
    lado(-w / 2, -h / 2, w / 2, -h / 2, modulosX);
    lado(w / 2, -h / 2, w / 2, h / 2, modulosY);
    lado(w / 2, h / 2, -w / 2, h / 2, modulosX);
    lado(-w / 2, h / 2, -w / 2, -h / 2, modulosY);

    puntos.forEach(([x, y], i) => (i ? forma.lineTo(x, y) : forma.moveTo(x, y)));
    forma.closePath();
    const geometria = new THREE.ExtrudeGeometry(forma, { depth: largo, bevelEnabled: false, steps: 1 });
    geometria.translate(0, 0, -largo / 2);
    return geometria;
}

// La chapa de PEI: esquinas redondeadas y una pestaña adelante para sacarla.
function chapa(espesor) {
    const m = LADO / 2;
    const r = 9;
    const forma = new THREE.Shape();
    forma.moveTo(-m + r, -m);
    forma.lineTo(-34, -m);
    forma.quadraticCurveTo(-30, -m, -29, -m - 4);
    forma.quadraticCurveTo(-27, -m - 13, -19, -m - 13);
    forma.lineTo(19, -m - 13);
    forma.quadraticCurveTo(27, -m - 13, 29, -m - 4);
    forma.quadraticCurveTo(30, -m, 34, -m);
    forma.lineTo(m - r, -m);
    forma.quadraticCurveTo(m, -m, m, -m + r);
    forma.lineTo(m, m - r);
    forma.quadraticCurveTo(m, m, m - r, m);
    forma.lineTo(-m + r, m);
    forma.quadraticCurveTo(-m, m, -m, m - r);
    forma.lineTo(-m, -m + r);
    forma.quadraticCurveTo(-m, -m, -m + r, -m);
    const geometria = new THREE.ExtrudeGeometry(forma, { depth: espesor, bevelEnabled: false, curveSegments: 6 });
    // acostada: la forma (x, y) pasa a (x, -z) y la cara de arriba queda en y = 0
    geometria.rotateX(-Math.PI / 2);
    geometria.translate(0, -espesor, 0);
    return geometria;
}

// Un tubo que se puede volver a curvar cada cuadro (el del filamento, que acompaña al cabezal).
function tuboFlexible(radio, tramos, lados, material) {
    const posiciones = new Float32Array((tramos + 1) * lados * 3);
    const normales = new Float32Array((tramos + 1) * lados * 3);
    const indices = [];
    for (let i = 0; i < tramos; i++) {
        for (let j = 0; j < lados; j++) {
            const a = i * lados + j;
            const b = i * lados + ((j + 1) % lados);
            indices.push(a, a + lados, b, b, a + lados, b + lados);
        }
    }
    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.BufferAttribute(posiciones, 3));
    geometria.setAttribute('normal', new THREE.BufferAttribute(normales, 3));
    geometria.setIndex(indices);
    const malla = new THREE.Mesh(geometria, material);
    malla.frustumCulled = false;

    const p = new THREE.Vector3();
    const tangente = new THREE.Vector3();
    const lado = new THREE.Vector3();
    const arriba = new THREE.Vector3();
    const eje = new THREE.Vector3(0, 0, 1);
    const curva = new THREE.CubicBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());

    malla.curvar = (desde, control1, control2, hasta) => {
        curva.v0.copy(desde);
        curva.v1.copy(control1);
        curva.v2.copy(control2);
        curva.v3.copy(hasta);
        for (let i = 0; i <= tramos; i++) {
            const t = i / tramos;
            curva.getPoint(t, p);
            curva.getTangent(t, tangente);
            lado.crossVectors(tangente, eje).normalize();
            arriba.crossVectors(lado, tangente).normalize();
            for (let j = 0; j < lados; j++) {
                const a = (j / lados) * Math.PI * 2;
                const nx = lado.x * Math.cos(a) + arriba.x * Math.sin(a);
                const ny = lado.y * Math.cos(a) + arriba.y * Math.sin(a);
                const nz = lado.z * Math.cos(a) + arriba.z * Math.sin(a);
                const o = (i * lados + j) * 3;
                posiciones[o] = p.x + nx * radio;
                posiciones[o + 1] = p.y + ny * radio;
                posiciones[o + 2] = p.z + nz * radio;
                normales[o] = nx;
                normales[o + 1] = ny;
                normales[o + 2] = nz;
            }
        }
        geometria.attributes.position.needsUpdate = true;
        geometria.attributes.normal.needsUpdate = true;
    };
    return malla;
}

// ===== La máquina =====
// `mat` trae los materiales (físicos o matcap, según la versión); `camas` es cuántas chapas hay en fila.
export function crearMaquina(mat, { camas, detalle = true }) {
    const grupo = new THREE.Group();
    const desde = -PASO * 1.6;
    const hasta = PASO * (camas - 1) + PASO * 1.1;
    const largo = hasta - desde;
    const centro = (desde + hasta) / 2;

    // ----- lo que no se mueve: la bancada, las guías y las camas -----
    const fijo = bolsa();
    fijo.poner(caja(430, 36, largo), mat.negroMetal, 0, -24, centro);
    for (const lado of [-1, 1]) {
        fijo.poner(perfilRanurado(1, 2, largo), mat.negroMetal, lado * RIEL, 14, centro);
        // la guía lineal, con su canal a cada lado
        fijo.poner(caja(12, 8, largo), mat.acero, lado * RIEL, 38, centro);
        fijo.poner(caja(15, 2.4, largo), mat.negroMetal, lado * RIEL, 35.2, centro);
        // la correa del eje largo
        fijo.poner(caja(1.4, 6, largo), mat.goma, lado * (RIEL + 13.5), 26, centro);
    }
    fijo.cerrar(grupo, { sombra: false });

    // las camas: base de aluminio y, encima, la chapa de PEI texturado
    const base = new THREE.InstancedMesh(caja(LADO + 10, 4.8, LADO + 10, 2), mat.negroMetal, camas);
    const chapas = new THREE.InstancedMesh(chapa(1.2), mat.chapa, camas);
    const m = new THREE.Matrix4();
    for (let i = 0; i < camas; i++) {
        base.setMatrixAt(i, m.makeTranslation(0, -3.6, i * PASO));
        chapas.setMatrixAt(i, m.makeTranslation(0, 0, i * PASO));
    }
    base.receiveShadow = true;
    chapas.receiveShadow = true;
    grupo.add(base, chapas);

    // los tornillos de las guías: un detalle chico que las vuelve creíbles de cerca
    if (detalle) {
        const cantidad = Math.floor(largo / 25);
        const tornillos = new THREE.InstancedMesh(cilindro(2.3, 0.5, 10), mat.goma, cantidad * 2);
        let k = 0;
        for (const lado of [-1, 1]) {
            for (let i = 0; i < cantidad; i++) tornillos.setMatrixAt(k++, m.makeTranslation(lado * RIEL, 42, desde + 12.5 + i * 25));
        }
        grupo.add(tornillos);
    }

    // ----- el pórtico: corre a lo largo de las camas -----
    const portico = new THREE.Group();
    const marco = bolsa();
    for (const lado of [-1, 1]) {
        const x = lado * RIEL;
        // dos patines por guía, con sus tapas rojas
        for (const z of [COLUMNA - 26, COLUMNA + 26]) {
            marco.poner(caja(27, 15, 40, 1.5), mat.acero, x, 45.5, z);
            marco.poner(caja(27.4, 13, 2.4, 0.8), mat.rojo, x, 45.5, z - 21);
            marco.poner(caja(27.4, 13, 2.4, 0.8), mat.rojo, x, 45.5, z + 21);
        }
        // el soporte impreso que une los patines con la columna
        marco.poner(caja(52, 9, 112, 2.5), mat.acento, x, 57.5, COLUMNA);
        marco.poner(caja(30, 26, 52, 3), mat.acento, x, 74, COLUMNA);
        marco.poner(perfilRanurado(1, 2, 300), mat.negroMetal, x, 212, COLUMNA, Math.PI / 2, 0, 0);
        // motor y husillo del eje Z
        marco.poner(caja(42, 40, 42, 3), mat.plastico, x, 82, VIGA.z + 24);
        marco.poner(caja(42.6, 9, 42.6, 2), mat.aluminio, x, 100, VIGA.z + 24);
        marco.poner(cilindro(9, 22, 20), mat.aluminio, x, 116, VIGA.z + 24);
        marco.poner(cilindro(4, 236, 14), mat.acero, x, 244, VIGA.z + 24);
    }
    marco.poner(perfilRanurado(1, 1, RIEL * 2 + 20), mat.negroMetal, 0, 372, COLUMNA, 0, Math.PI / 2, 0);
    marco.cerrar(portico);

    // ----- la viga: sube y baja con la altura de capa -----
    const viga = new THREE.Group();
    const travesano = bolsa();
    travesano.poner(perfilRanurado(1, 1, RIEL * 2 - 24), mat.negroMetal, 0, VIGA.y, VIGA.z, 0, Math.PI / 2, 0);
    // guía del eje X, en la cara de adelante
    travesano.poner(caja(RIEL * 2 - 40, 12, 8), mat.acero, 0, VIGA.y, VIGA.z + 14);
    travesano.poner(caja(RIEL * 2 - 40, 15, 2.4), mat.negroMetal, 0, VIGA.y, VIGA.z + 11.2);
    // la correa, por arriba y por abajo
    travesano.poner(caja(RIEL * 2 - 30, 1.4, 6), mat.goma, 0, VIGA.y + 13.5, VIGA.z + 14);
    travesano.poner(caja(RIEL * 2 - 30, 1.4, 6), mat.goma, 0, VIGA.y - 13.5, VIGA.z + 14);
    for (const lado of [-1, 1]) {
        const x = lado * RIEL;
        // carro del eje Z: abraza la columna y lleva la tuerca del husillo
        travesano.poner(caja(46, 58, 30, 3), mat.acento, x, VIGA.y, VIGA.z + 2);
        travesano.poner(caja(30, 20, 34, 3), mat.acento, x, VIGA.y - 4, VIGA.z + 24);
        travesano.poner(cilindro(8, 9, 18), mat.laton, x, VIGA.y + 10, VIGA.z + 24);
    }
    // motor del eje X, sobre el carro izquierdo, con su polea
    travesano.poner(caja(42, 40, 42, 3), mat.plastico, -RIEL, VIGA.y + 50, VIGA.z + 6);
    travesano.poner(caja(42.6, 9, 42.6, 2), mat.aluminio, -RIEL, VIGA.y + 32, VIGA.z + 6);
    travesano.poner(cilindro(6.5, 8, 18), mat.aluminio, -RIEL + 10, VIGA.y + 25, VIGA.z + 14, Math.PI / 2, 0, 0);
    travesano.poner(cilindro(6.5, 8, 18), mat.aluminio, RIEL - 10, VIGA.y, VIGA.z + 14, Math.PI / 2, 0, 0);
    travesano.cerrar(viga);
    portico.add(viga);

    // ----- el cabezal: se mueve a lo ancho. Su origen es el pico de la boquilla -----
    const cabezal = new THREE.Group();
    const cuerpo = bolsa();
    // patín y placa del carro
    cuerpo.poner(caja(44, 27, 14, 1.5), mat.acero, 0, VIGA.y, VIGA.z + 24);
    cuerpo.poner(caja(2.4, 25, 14.4, 0.8), mat.rojo, -23, VIGA.y, VIGA.z + 24);
    cuerpo.poner(caja(2.4, 25, 14.4, 0.8), mat.rojo, 23, VIGA.y, VIGA.z + 24);
    cuerpo.poner(caja(58, 72, 4, 1.5), mat.negroMetal, 0, 54, -23);
    // carcasa
    cuerpo.poner(caja(46, 54, 40, 5), mat.plastico, 0, 53, -1);
    cuerpo.poner(caja(47.2, 5, 41.2, 2), mat.acento, 0, 77.5, -1);
    // toberas del ventilador de capa, a los lados de la boquilla
    cuerpo.poner(caja(9, 17, 15, 2.5), mat.plastico, -15.5, 15, 5, 0, 0, -0.32);
    cuerpo.poner(caja(9, 17, 15, 2.5), mat.plastico, 15.5, 15, 5, 0, 0, 0.32);
    // disipador
    cuerpo.poner(cilindro(6.4, 9, 20), mat.aluminio, 0, 22, 0);
    // bloque calefactor con su funda de silicona
    cuerpo.poner(caja(21.6, 12.6, 19.6, 2.2), mat.goma, 0, 11.6, 0);
    // boquilla de bronce: hexágono para la llave y punta cónica
    cuerpo.poner(cilindro(3.6, 3, 6), mat.laton, 0, 4.1, 0);
    cuerpo.poner(cilindro(0.5, 2.6, 16, 2.7), mat.laton, 0, 1.3, 0);
    // marco del ventilador del disipador, al frente: un cuadrado con su boca redonda
    const boca = new THREE.Shape();
    boca.moveTo(-20, -20);
    boca.lineTo(20, -20);
    boca.lineTo(20, 20);
    boca.lineTo(-20, 20);
    boca.closePath();
    boca.holes.push(new THREE.Path().absarc(0, 0, 17.6, 0, Math.PI * 2, true));
    const aro = new THREE.ExtrudeGeometry(boca, { depth: 9, bevelEnabled: false, curveSegments: 20 });
    cuerpo.poner(aro, mat.plastico, 0, 50, 14);
    cuerpo.poner(caja(39, 39, 1), mat.goma, 0, 50, 14.6);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        cuerpo.poner(cilindro(1.7, 1.2, 10), mat.acero, sx * 16.4, 50 + sy * 16.4, 23.2, Math.PI / 2, 0, 0);
    }
    // acople del tubo de filamento
    cuerpo.poner(cilindro(4, 7, 14), mat.laton, 0, 83.5, -4);
    cuerpo.cerrar(cabezal);

    // el rotor del ventilador, que gira
    const rotor = new THREE.Group();
    const aspas = bolsa();
    aspas.poner(cilindro(8.2, 7, 22), mat.plastico, 0, 0, 0, Math.PI / 2, 0, 0);
    aspas.poner(cilindro(5.2, 0.4, 22), mat.aluminio, 0, 0, 3.6, Math.PI / 2, 0, 0);
    for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const aspa = caja(9.2, 0.9, 6.5);
        aspa.rotateX(0.62);
        aspa.translate(12.4, 0, 0);
        aspa.rotateZ(a);
        aspas.poner(aspa, mat.plastico);
    }
    aspas.cerrar(rotor, { sombra: false });
    rotor.position.set(0, 50, 18.4);
    cabezal.add(rotor);

    // la luz de estado, arriba de la carcasa
    const testigo = new THREE.Mesh(caja(20, 1.6, 0.8, 0.4), mat.testigo);
    testigo.position.set(0, 71, 19.2);
    cabezal.add(testigo);

    viga.add(cabezal);

    // el tubo del filamento: del cabezal al travesaño de arriba
    const tubo = tuboFlexible(2, detalle ? 22 : 12, detalle ? 8 : 6, mat.tubo);
    tubo.castShadow = false;
    portico.add(tubo);

    grupo.add(portico);

    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const d = new THREE.Vector3();

    return {
        grupo,
        portico,
        viga,
        cabezal,
        rotor,
        testigo,
        // lleva el pico de la boquilla a (x, y, z) del mundo y acomoda lo que cuelga de él
        mover(x, y, z) {
            portico.position.z = z;
            viga.position.y = y;
            cabezal.position.x = x;
            a.set(x, y + 87, -4);
            d.set(0, 366, COLUMNA + 4);
            b.set(x, y + 150, 6);
            c.set(x * 0.25, 372 + (y + 87) * 0.12, COLUMNA + 70);
            tubo.curvar(a, b, c, d);
        },
    };
}
