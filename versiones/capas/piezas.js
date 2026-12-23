// Las siete piezas que se imprimen, una por sección. Cada función arma el trazado completo de su pieza
// (capa por capa, como lo haría un laminador) a partir de su forma. Módulo puro: corre también en node.
//
// Todas van centradas en una cama de 256 × 256 mm. `cfg` trae la boquilla: ancho de línea, altura de capa,
// cuánto se subdividen las curvas (`cuerda`, `ladosMax`) y la separación del relleno ralo (`ralo`).
//
// El «tinte» de cada segmento es un índice en la paleta de la pieza (ver capas.js). Dos son especiales:
// FRANJAS se pinta en espiral (el poste) y SOPORTE marca el material de soporte.

import { Trazado, TIPO, circulo, rectangulo, redondeado, caja } from './trayectorias.js';

const C = 128;
const G45 = Math.PI / 4;
const TAU = Math.PI * 2;

export const FRANJAS = 6;
export const SOPORTE = 7;

const lados = (r, cfg, minimo = 10) => Math.max(minimo, Math.min(cfg.ladosMax, Math.round((TAU * r) / cfg.cuerda)));
const sesgo = (capa) => (capa % 2 ? G45 : -G45);

// radio de un perfil dado por puntos [z, r], interpolado en línea recta
function perfil(puntos) {
    return (z) => {
        if (z <= puntos[0][0]) return puntos[0][1];
        for (let i = 1; i < puntos.length; i++) {
            if (z <= puntos[i][0]) {
                const [z0, r0] = puntos[i - 1];
                const [z1, r1] = puntos[i];
                return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
            }
        }
        return puntos[puntos.length - 1][1];
    };
}

// lo mismo, pero pasando una curva suave por los puntos (Catmull-Rom)
function perfilSuave(puntos, pasos = 12) {
    const fino = [];
    for (let i = 0; i + 1 < puntos.length; i++) {
        const p0 = puntos[Math.max(0, i - 1)];
        const p1 = puntos[i];
        const p2 = puntos[i + 1];
        const p3 = puntos[Math.min(puntos.length - 1, i + 2)];
        for (let k = 0; k < pasos; k++) {
            const u = k / pasos;
            const curva = (a, b, c, d) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
            fino.push([curva(p0[0], p1[0], p2[0], p3[0]), curva(p0[1], p1[1], p2[1], p3[1])]);
        }
    }
    fino.push(puntos[puntos.length - 1]);
    return perfil(fino);
}

// Una vuelta de espiral (modo vaso): sube una altura de capa mientras da la vuelta, sin costura.
function vuelta(t, radio, z, cfg, tinte, cx = C, cy = C) {
    const n = lados(radio(z + cfg.alto / 2), cfg, 12);
    for (let i = 0; i < n; i++) {
        const u0 = i / n;
        const u1 = (i + 1) / n;
        const z0 = z + u0 * cfg.alto;
        const z1 = z + u1 * cfg.alto;
        const r0 = radio(z0);
        const r1 = radio(z1);
        t.linea(
            cx + Math.cos(u0 * TAU) * r0, cy + Math.sin(u0 * TAU) * r0,
            cx + Math.cos(u1 * TAU) * r1, cy + Math.sin(u1 * TAU) * r1,
            TIPO.PERIMETRO, tinte, 1.1, z0 + cfg.alto / 2, z1 + cfg.alto / 2,
        );
    }
}

// ===== 1. El nombre: letras sobre una placa =====
// `islas` son las letras ya ubicadas en la cama (cada una, su contorno y sus huecos), en orden de lectura.
export function nombre(cfg, { islas }) {
    const t = new Trazado(cfg);
    const marco = caja(islas.flat());
    const borde = 7;
    const placa = redondeado(marco.x0 - borde, marco.y0 - borde, marco.x1 + borde, marco.y1 + borde, 6, 6);

    const capasPlaca = Math.max(2, Math.round(1.2 / cfg.alto));
    const capasLetras = Math.max(8, Math.round(8 / cfg.alto));
    let capa = 0;

    for (let j = 0; j < capasPlaca; j++, capa++) {
        t.capa((capa + 1) * cfg.alto);
        t.isla([placa], { tinte: 1, relleno: { paso: cfg.ancho, angulo: sesgo(capa), tipo: TIPO.SOLIDO } });
    }

    for (let j = 0; j < capasLetras; j++, capa++) {
        t.capa((capa + 1) * cfg.alto);
        // las tres últimas capas cierran la letra; antes, relleno ralo que alterna de dirección y arma la rejilla
        const techo = j >= capasLetras - 3;
        const orden = j % 2 ? [...islas].reverse() : islas;
        for (const isla of orden) {
            t.isla(isla, {
                tinte: 0,
                relleno: techo
                    ? { paso: cfg.ancho, angulo: sesgo(capa), tipo: TIPO.SOLIDO }
                    : { paso: cfg.ralo, angulo: sesgo(capa), tipo: TIPO.RELLENO },
            });
        }
    }

    return t.cerrar();
}

// ===== 2. Órbita: su logo, en relieve sobre una base =====
// El logo tal cual es: el planeta (un disco), su órbita (un aro, abierto donde pasa el satélite) y el satélite.
// Las proporciones se midieron sobre el logo real (assets/projects/orbita-logo.webp), tomando como unidad el
// radio de la órbita: el planeta mide 0,437; el aro tiene 0,071 de ancho; el satélite, 0,186 de radio, está
// sobre la órbita a 50° y el aro se corta 0,066 antes de tocarlo.
// Tintes: 0 el planeta, 1 la órbita, 2 el satélite, 3 la base.
export function logoOrbita(cfg) {
    const t = new Trazado(cfg);
    const R = 27;
    const planeta = 0.437 * R;
    const ancho = 0.0714 * R;
    const satelite = { r: 0.186 * R, a: (50.3 * Math.PI) / 180 };
    const sx = C + Math.cos(satelite.a) * R;
    const sy = C + Math.sin(satelite.a) * R;
    // el aro deja libre un círculo alrededor del satélite: de ahí sale cuánto ángulo se interrumpe
    const libre = satelite.r + 0.066 * R;
    const corte = 2 * Math.asin(libre / (2 * R));

    const aro = [];
    const pasos = Math.max(24, lados(R, cfg, 24));
    const desde = satelite.a + corte;
    const hasta = satelite.a + TAU - corte;
    for (let i = 0; i <= pasos; i++) {
        const a = desde + ((hasta - desde) * i) / pasos;
        aro.push([C + Math.cos(a) * (R + ancho / 2), C + Math.sin(a) * (R + ancho / 2)]);
    }
    for (let i = pasos; i >= 0; i--) {
        const a = desde + ((hasta - desde) * i) / pasos;
        aro.push([C + Math.cos(a) * (R - ancho / 2), C + Math.sin(a) * (R - ancho / 2)]);
    }

    const base = circulo(C, C, R + ancho / 2 + 4.2, lados(R + 5, cfg, 32));
    const capasBase = Math.max(3, Math.round(1.2 / cfg.alto));
    // el planeta y el satélite sobresalen un poco más que la órbita, como en un escudo
    const relieve = [
        { anillos: [circulo(C, C, planeta, lados(planeta, cfg, 24))], alto: 4, tinte: 0, ralo: true },
        { anillos: [aro], alto: 3, tinte: 1, ralo: false },
        { anillos: [circulo(sx, sy, satelite.r, lados(satelite.r, cfg, 16))], alto: 4, tinte: 2, ralo: true },
    ];
    const capas = capasBase + Math.round(4 / cfg.alto);

    for (let j = 0; j < capas; j++) {
        t.capa((j + 1) * cfg.alto);
        if (j < capasBase) {
            t.isla([base], { tinte: 3, relleno: { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO } });
            continue;
        }
        const zr = (j - capasBase + 0.5) * cfg.alto;
        for (const parte of relieve) {
            if (zr >= parte.alto) continue;
            // las tres últimas capas de cada parte la cierran; antes, relleno ralo donde hay lugar
            const techo = zr > parte.alto - cfg.alto * 3.01;
            t.isla(parte.anillos, {
                tinte: parte.tinte,
                relleno: techo || !parte.ralo
                    ? { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO }
                    : { paso: cfg.ralo, angulo: sesgo(j), tipo: TIPO.RELLENO },
            });
        }
    }

    return t.cerrar();
}

// ===== Los logos de las apps: un sello en relieve, cada color con su filamento =====
// `logo` trae la base y las partes ya trazadas (logos.js): contornos de 0 a 1 que acá se llevan a milímetros.
// La base se imprime maciza y encima va el dibujo, un color por vez en cada capa, como en una impresora de
// varios filamentos. `lado` es cuánto mide el cuadrado que contiene al logo.
export function sello(cfg, logo, { lado = 72, altoBase = 1.6 } = {}) {
    const t = new Trazado(cfg);
    const origen = C - lado / 2;
    // (los puntos más juntos que un tercio de la cuerda no agregan nada: se saltean)
    const minimo = cfg.cuerda * 0.34;
    const llevar = (anillo) => {
        const puntos = [];
        for (const [u, v] of anillo) {
            const x = origen + u * lado;
            const y = origen + v * lado;
            const previo = puntos[puntos.length - 1];
            if (!previo || Math.hypot(x - previo[0], y - previo[1]) >= minimo) puntos.push([x, y]);
        }
        return puntos;
    };
    const islasDe = (lista) => lista.map((isla) => isla.map(llevar).filter((anillo) => anillo.length >= 3)).filter((isla) => isla.length);

    const base = islasDe(logo.base);
    const partes = logo.partes.map((parte) => ({ ...parte, islas: islasDe(parte.islas) }));
    const capasBase = Math.max(3, Math.round(altoBase / cfg.alto));
    const relieve = Math.max(...partes.map((parte) => parte.alto));
    const capas = capasBase + Math.max(2, Math.round(relieve / cfg.alto));

    for (let j = 0; j < capas; j++) {
        t.capa((j + 1) * cfg.alto);
        const solido = { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO };
        if (j < capasBase) {
            for (const isla of base) t.isla(isla, { tinte: logo.tinteBase, relleno: solido });
            continue;
        }
        const zr = (j - capasBase + 0.5) * cfg.alto;
        for (const parte of partes) {
            if (zr >= parte.alto) continue;
            // (una capa de ida y otra de vuelta: el cabezal no cruza la pieza de punta a punta)
            const orden = j % 2 ? [...parte.islas].reverse() : parte.islas;
            for (const isla of orden) t.isla(isla, { tinte: parte.tinte, relleno: solido });
        }
    }

    return t.cerrar();
}

// ===== 3. Fadely: un poste de barbero =====
// Base maciza y después una sola pared en espiral, con las franjas pintadas en hélice.
export function poste(cfg) {
    const t = new Trazado(cfg);
    const bola = { z: 55.4, r: 4.2 };
    const cuerpo = perfil([[0, 14], [3.2, 14], [6.2, 11], [9, 9.2], [10.4, 7.5], [42, 7.5], [44, 9.5], [46.5, 9.5], [49.5, 6.2], [50.6, 3], [51.8, 2.6]]);
    const radio = (z) => (z < 51.8 ? cuerpo(z) : Math.max(2.6 * (z < 52.4 ? 1 : 0), Math.sqrt(Math.max(0, bola.r ** 2 - (z - bola.z) ** 2))));
    const tinte = (z) => {
        if (z < 3.2) return 2;
        if (z >= 10.4 && z < 42) return FRANJAS;
        return 3;
    };

    const base = Math.max(2, Math.round(1.2 / cfg.alto));
    for (let j = 0; j < base; j++) {
        t.capa((j + 1) * cfg.alto);
        const disco = circulo(C, C, 14, lados(14, cfg));
        t.isla([disco], { tinte: 2, relleno: { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO } });
    }

    const cima = bola.z + bola.r;
    for (let z = base * cfg.alto; z < cima - cfg.alto; z += cfg.alto) {
        if (radio(z + cfg.alto / 2) < 0.9) break;
        t.capa(z + cfg.alto);
        vuelta(t, (h) => Math.max(0.5, radio(h)), z, cfg, tinte(z + cfg.alto / 2));
    }

    return t.cerrar();
}

// ===== 4. Hefesto 3D: un yunque =====
// Sale de su perfil lateral: a cada altura, la sección son los tramos del perfil, con la profundidad que toca.
const YUNQUE = [
    [-24, 0], [24, 0], [24, 4], [20, 7], [12.5, 10], [10.5, 14], [10.5, 18], [13, 21], [18, 24], [32, 26], [32, 38],
    [-14, 38], [-14, 35.6], [-22, 35.6], [-46, 34.6], [-46, 33.4], [-36, 29.5], [-26, 25.6], [-19, 23.6], [-13, 21],
    [-10.5, 18], [-10.5, 14], [-12.5, 10], [-20, 7], [-24, 4],
];

// tramos [x0, x1] del perfil a la altura z
function tramosDe(silueta, z) {
    const cruces = [];
    for (let i = 0; i < silueta.length; i++) {
        const p = silueta[i];
        const q = silueta[(i + 1) % silueta.length];
        if ((p[1] <= z) !== (q[1] <= z)) cruces.push(p[0] + ((z - p[1]) * (q[0] - p[0])) / (q[1] - p[1]));
    }
    cruces.sort((a, b) => a - b);
    const tramos = [];
    for (let i = 0; i + 1 < cruces.length; i += 2) tramos.push([cruces[i], cruces[i + 1]]);
    return tramos;
}

function unir(a, b) {
    const todos = [...a, ...b].sort((p, q) => p[0] - q[0]);
    const salida = [];
    for (const tramo of todos) {
        const ultimo = salida[salida.length - 1];
        if (ultimo && tramo[0] <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], tramo[1]);
        else salida.push([...tramo]);
    }
    return salida;
}

function restar(a, b) {
    let salida = a.map((tramo) => [...tramo]);
    for (const [b0, b1] of b) {
        const sigue = [];
        for (const [a0, a1] of salida) {
            if (b1 <= a0 || b0 >= a1) {
                sigue.push([a0, a1]);
                continue;
            }
            if (b0 > a0) sigue.push([a0, b0]);
            if (b1 < a1) sigue.push([b1, a1]);
        }
        salida = sigue;
    }
    return salida;
}

export function yunque(cfg) {
    const t = new Trazado(cfg);
    const alto = 38;
    const capas = Math.round(alto / cfg.alto);

    // media profundidad de la pieza según la altura (pie, cintura, cuerpo) y, en el cuerno, según x
    const fondo = (x, z) => {
        if (z < 7) return 13;
        if (z < 10) return 13 - ((z - 7) / 3) * 4.5;
        if (z < 20) return 8.5;
        if (z < 24) return 8.5 + ((z - 20) / 4) * 1.5;
        return x >= -22 ? 10 : Math.max(1.2, (10 * (x + 49)) / 27);
    };

    const secciones = [];
    for (let j = 0; j < capas; j++) secciones.push(tramosDe(YUNQUE, (j + 0.5) * cfg.alto));

    // lo que cada capa tiene encima: de ahí salen los soportes del cuerno y del talón
    const sombra = new Array(capas).fill(null);
    let encima = [];
    for (let j = capas - 1; j >= 0; j--) {
        sombra[j] = encima;
        encima = unir(encima, secciones[j]);
    }

    const ancho = (tramos) => tramos.reduce((suma, [x0, x1]) => suma + x1 - x0, 0);

    for (let j = 0; j < capas; j++) {
        const zm = (j + 0.5) * cfg.alto;
        t.capa((j + 1) * cfg.alto);
        const seccion = secciones[j];

        // soportes: donde hay pieza más arriba y no la hay acá, dejando una capa de luz debajo de la pieza
        const holgura = seccion.map(([x0, x1]) => [x0 - 1.4, x1 + 1.4]);
        const libres = restar(restar(sombra[j], holgura), secciones[j + 1] || []);
        let ida = true;
        for (const [x0, x1] of libres) {
            if (x1 - x0 < 1.2) continue;
            for (let x = x0 + 0.6; x < x1; x += 3) {
                const d = Math.max(1, fondo(x, 30) - 1.5);
                t.linea(C + x, C + (ida ? -d : d), C + x, C + (ida ? d : -d), TIPO.SOPORTE, SOPORTE, 0.7);
                ida = !ida;
            }
        }

        // maciza abajo, arriba y donde la sección cambia de golpe (piso o techo a la vista)
        const arriba = secciones[j + 1] ? ancho(secciones[j + 1]) : 0;
        const abajo = j ? ancho(secciones[j - 1]) : 0;
        const maciza = j < 3 || j >= capas - 4 || ancho(seccion) - arriba > cfg.ancho * 1.8 || ancho(seccion) - abajo > cfg.ancho * 1.8;

        for (const [x0, x1] of seccion) {
            const cortes = [x0, x1];
            if (zm >= 24 && x0 < -22 && x1 > -22) cortes.splice(1, 0, -22);
            const anillos = [[
                ...cortes.map((x) => [C + x, C - fondo(x, zm)]),
                ...cortes.reverse().map((x) => [C + x, C + fondo(x, zm)]),
            ]];
            // los dos agujeros de la tabla: el cuadrado para herramientas y el redondo para punzonar
            if (zm > 30 && x1 > 29) anillos.push(rectangulo(C + 24, C - 2, C + 28, C + 2));
            if (zm > 32 && x1 > 21) anillos.push(circulo(C + 19, C, 1.5, 8));
            t.isla(anillos, {
                tinte: 0,
                relleno: maciza
                    ? { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO }
                    : { paso: cfg.ralo * 1.2, angulo: sesgo(j), tipo: TIPO.RELLENO },
            });
        }
    }

    return t.cerrar();
}

// ===== 5. Arduino IOT: una placa tipo UNO con sus componentes =====
// `texto` son las islas del rótulo en relieve, ya ubicadas respecto del origen de la placa.
export function placa(cfg, { texto = [] } = {}) {
    const t = new Trazado(cfg);
    const ox = C - 34.3;
    const oy = C - 26.65;
    const mover = (puntos) => puntos.map(([x, y]) => [x + ox, y + oy]);

    const contorno = mover([[0, 0], [64.5, 0], [66, 1.5], [66, 11.4], [68.6, 14], [68.6, 46.7], [66, 49.3], [66, 53.3], [0, 53.3]]);
    const agujeros = [[14, 2.5], [15.2, 50.8], [63, 7.6], [63, 35.6]].map(([x, y]) => circulo(x + ox, y + oy, 1.6, 10));
    const espesor = 1.5;
    const capasPlaca = Math.max(2, Math.round(espesor / cfg.alto));

    // tintes: 0 placa, 1 negro, 2 plateado, 3 azul (módulo Bluetooth), 4 dorado (antena), 5 naranja (rótulo)
    // cada bloque: posición, tamaño, altura sobre la placa y, si arranca más arriba, desde dónde
    const bloques = [
        { x: 0, y: 31.5, w: 16, d: 12, h: 10.8, tinte: 2 },             // USB
        { x: 0, y: 3.5, w: 13.5, d: 9, h: 10.8, tinte: 1 },             // alimentación
        { x: 18, y: 49.8, w: 25.4, d: 2.5, h: 8.5, tinte: 1 },          // tiras de pines
        { x: 45.4, y: 49.8, w: 20.3, d: 2.5, h: 8.5, tinte: 1 },
        { x: 27, y: 1, w: 20.3, d: 2.5, h: 8.5, tinte: 1 },
        { x: 49.8, y: 1, w: 15.2, d: 2.5, h: 8.5, tinte: 1 },
        { x: 30.5, y: 9, w: 35, d: 7.6, h: 4.2, tinte: 1 },             // microcontrolador
        { x: 61, y: 23, w: 5.1, d: 7.6, h: 8.5, tinte: 1 },             // conector de programación
        { x: 15.5, y: 14.5, w: 6.5, d: 6, h: 2, tinte: 1 },             // regulador
        { x: 20, y: 38, w: 6, d: 6, h: 1.3, tinte: 1 },                 // conversor USB
        { x: 19, y: 27, w: 8, d: 3.6, h: 3.4, tinte: 2 },               // cristal
        { x: 6.5, y: 46, w: 6, d: 6, h: 3.6, tinte: 2 },                // botón de reinicio
        { cx: 17.5, cy: 8, r: 3.1, h: 6, tinte: 2 },                    // capacitores
        { cx: 24.5, cy: 8, r: 3.1, h: 6, tinte: 2 },
        { x: 29, y: 21, w: 27, d: 13, h: 1.4, tinte: 3 },               // módulo Bluetooth
        { x: 30.5, y: 22.5, w: 12, d: 10, h: 3.4, desde: 1.4, tinte: 2 }, // su blindaje
    ];

    // la antena del módulo: una pista en zigzag, en relieve
    const antena = [];
    for (let i = 0; i < 6; i++) {
        const x = 45.5 + i * 1.8;
        antena.push(i % 2 ? [x, 32.5] : [x, 22.6], i % 2 ? [x, 22.6] : [x, 32.5]);
    }

    const alturaMax = bloques.reduce((m, b) => Math.max(m, b.h), 0);
    const capas = capasPlaca + Math.round(alturaMax / cfg.alto);

    for (let j = 0; j < capas; j++) {
        t.capa((j + 1) * cfg.alto);

        if (j < capasPlaca) {
            t.isla([contorno, ...agujeros], { tinte: 0, relleno: { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO } });
            continue;
        }

        const zr = (j - capasPlaca + 0.5) * cfg.alto;

        // el rótulo, dos capas en relieve
        if (zr < cfg.alto * 2) {
            for (const isla of texto) {
                t.isla(isla.map(mover), { tinte: 5, relleno: { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO } });
            }
        }

        if (zr > 1.4 && zr < 1.4 + cfg.alto * 2) t.trazo(mover(antena), TIPO.PERIMETRO, 4);

        // los componentes que llegan a esta altura, del más cercano al más lejano
        const vivos = bloques.filter((b) => zr < b.h && zr >= (b.desde || 0));
        while (vivos.length) {
            let mejor = 0;
            let distancia = Infinity;
            vivos.forEach((b, i) => {
                const bx = (b.cx ?? b.x + b.w / 2) + ox;
                const by = (b.cy ?? b.y + b.d / 2) + oy;
                const d = (bx - t.x) ** 2 + (by - t.y) ** 2;
                if (d < distancia) {
                    distancia = d;
                    mejor = i;
                }
            });
            const [b] = vivos.splice(mejor, 1);
            const anillo = b.r
                ? circulo(b.cx + ox, b.cy + oy, b.r, 12)
                : rectangulo(b.x + ox, b.y + oy, b.x + b.w + ox, b.y + b.d + oy);
            const techo = zr > b.h - cfg.alto * 2.01;
            const fino = Math.min(b.w ?? b.r * 2, b.d ?? b.r * 2) < 5.5;
            let relleno = null;
            if (techo) relleno = { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO };
            else if (!fino) relleno = { paso: cfg.ralo, angulo: sesgo(j), tipo: TIPO.RELLENO };
            t.isla([anillo], { tinte: b.tinte, relleno });
        }
    }

    return t.cerrar();
}

// ===== 6. Sobre mí: una litofanía =====
// Una pared fina cuyo espesor sale de la foto: lo oscuro queda grueso y lo claro, fino. Con luz detrás, aparece
// la imagen. `luminancia` es la foto en grises (0 a 1), de `columnas` × `filas`, con la fila 0 abajo.
export const LITOFANIA = { ancho: 48, pie: 2.4, frente: C - 1.5, fino: 0.7, grueso: 2.9 };

export function litofania(cfg, { luminancia, columnas, filas }) {
    const t = new Trazado(cfg);
    const { ancho, pie, frente, fino, grueso } = LITOFANIA;
    const x0 = C - ancho / 2;
    const paso = ancho / columnas;

    const capasPie = Math.max(3, Math.round(pie / cfg.alto));
    const base = redondeado(C - 28, C - 5.5, C + 28, C + 5.5, 2.5, 4);
    for (let j = 0; j < capasPie; j++) {
        t.capa((j + 1) * cfg.alto);
        const maciza = j < 2 || j >= capasPie - 2;
        t.isla([base], {
            tinte: 0,
            relleno: maciza
                ? { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO }
                : { paso: cfg.ralo, angulo: sesgo(j), tipo: TIPO.RELLENO },
        });
    }

    for (let fila = 0; fila < filas; fila++) {
        t.capa((capasPie + fila + 1) * cfg.alto);
        // cada fila va y vuelve, como el cabezal
        for (let k = 0; k < columnas; k++) {
            const i = fila % 2 ? columnas - 1 - k : k;
            const marco = i === 0 || i === columnas - 1 || fila < 2 || fila >= filas - 3;
            const espesor = marco ? grueso + 0.5 : fino + (1 - luminancia[fila * columnas + i]) * (grueso - fino);
            const y = frente + espesor / 2;
            const xa = x0 + i * paso;
            const xb = xa + paso;
            // (grosor negativo: un bloque del ancho justo, sin el redondeo de las puntas)
            if (fila % 2) t.linea(xb, y, xa, y, TIPO.PERIMETRO, 0, -espesor / cfg.ancho);
            else t.linea(xa, y, xb, y, TIPO.PERIMETRO, 0, -espesor / cfg.ancho);
        }
    }

    return t.cerrar();
}

// ===== 7. Contacto: un mate con su bombilla =====
// El mate va en modo vaso: una sola pared en espiral continua. La bombilla sube inclinada, capa por capa.
export function mate(cfg) {
    const t = new Trazado(cfg);
    const boca = 56;
    const largoBombilla = 92;
    const radio = perfilSuave([[0, 15], [3, 18.5], [12, 23.5], [22, 25], [32, 23], [40, 19.5], [46, 17.8], [51, 18.6], [56, 20.5]]);
    const ladosBombilla = cfg.ladosMax > 40 ? 8 : 6;

    const bombilla = (z) => {
        const x = C - 9 + 0.325 * z;
        // se afina en la boquilla y lleva un anillo de adorno
        const r = z > 84 ? 1.7 : z > 60 && z < 61.6 ? 3 : 2.1;
        t.anillo(circulo(x, C, r, ladosBombilla), TIPO.PERIMETRO, 1);
    };

    const base = Math.max(2, Math.round(0.9 / cfg.alto));
    for (let j = 0; j < base; j++) {
        const z = (j + 1) * cfg.alto;
        t.capa(z);
        const r = radio(z - cfg.alto / 2);
        t.isla([circulo(C, C, r, lados(r, cfg))], { tinte: 0, relleno: { paso: cfg.ancho, angulo: sesgo(j), tipo: TIPO.SOLIDO } });
    }

    for (let z = base * cfg.alto; z < largoBombilla; z += cfg.alto) {
        t.capa(z + cfg.alto);
        // la virola de metal, arriba
        if (z < boca) vuelta(t, radio, z, cfg, z > 47.5 ? 1 : 0);
        bombilla(z + cfg.alto);
    }

    return t.cerrar();
}
