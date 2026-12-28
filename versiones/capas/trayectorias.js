// Trayectorias de impresión: de los polígonos de cada capa a la lista ordenada de segmentos que deposita
// el cabezal, como lo haría un laminador. Módulo puro (sin three.js ni DOM): se puede importar desde node.
//
// Todo va en milímetros de impresora: X a la derecha, Y hacia el fondo, Z hacia arriba.

// La boquilla de cada calidad: ancho de línea, altura de capa, y cuánto se subdividen las curvas.
// (en la versión completa, capas de 0,2: como una impresión de calidad, donde casi no se ven los escalones)
export const BOQUILLAS = {
    liviana: { ancho: 1.0, alto: 0.55, cuerda: 2.6, ladosMax: 30, ralo: 5.6 },
    completa: { ancho: 0.56, alto: 0.2, cuerda: 1.0, ladosMax: 80, ralo: 3.2 },
};

export const TIPO = { PERIMETRO: 0, RELLENO: 1, SOLIDO: 2, SOPORTE: 3 };

// (velocidades de impresión típicas para PLA, en mm/s: salen en el G-code y en el tiempo estimado)
export const TIPOS = [
    { clave: 'perimetro', nombre: 'Perímetro', velocidad: 45 },
    { clave: 'relleno', nombre: 'Relleno', velocidad: 80 },
    { clave: 'solido', nombre: 'Capa sólida', velocidad: 60 },
    { clave: 'soporte', nombre: 'Soporte', velocidad: 60 },
];

export const VELOCIDAD_VIAJE = 180;

// sección de un filamento de 1,75 mm: con ella sale cuánto filamento consume cada segmento
const SECCION = Math.PI * (1.75 / 2) ** 2;
const CAMPOS = 9;

// ===== Geometría =====

export function circulo(cx, cy, r, lados, fase = 0) {
    const puntos = [];
    for (let i = 0; i < lados; i++) {
        const a = fase + (i / lados) * Math.PI * 2;
        puntos.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return puntos;
}

export function rectangulo(x0, y0, x1, y1) {
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

export function redondeado(x0, y0, x1, y1, r, pasos = 5) {
    const puntos = [];
    const esquinas = [[x1 - r, y0 + r, -0.5], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 0.5], [x0 + r, y0 + r, 1]];
    for (const [cx, cy, desde] of esquinas) {
        for (let i = 0; i <= pasos; i++) {
            const a = (desde + (i / pasos) * 0.5) * Math.PI;
            puntos.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
    }
    return puntos;
}

function dentro(punto, anillo) {
    let adentro = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
        const a = anillo[i];
        const b = anillo[j];
        if ((a[1] > punto[1]) !== (b[1] > punto[1]) && punto[0] < ((b[0] - a[0]) * (punto[1] - a[1])) / (b[1] - a[1]) + a[0]) {
            adentro = !adentro;
        }
    }
    return adentro;
}

// Agrupa contornos sueltos en islas: cada contorno exterior con los huecos que tiene adentro.
// No depende del sentido de giro de los contornos (las fuentes no siempre lo respetan).
export function agrupar(contornos) {
    const nivel = contornos.map((anillo, i) => contornos.reduce((n, otro, j) => (i !== j && dentro(anillo[0], otro) ? n + 1 : n), 0));
    const islas = [];
    contornos.forEach((anillo, i) => {
        if (nivel[i] % 2 === 0) islas.push({ nivel: nivel[i], anillos: [anillo] });
    });
    contornos.forEach((anillo, i) => {
        if (nivel[i] % 2 === 0) return;
        const madre = islas.find((isla) => isla.nivel === nivel[i] - 1 && dentro(anillo[0], isla.anillos[0]));
        if (madre) madre.anillos.push(anillo);
    });
    return islas.map((isla) => isla.anillos);
}

export function caja(anillos) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const anillo of anillos) {
        for (const [x, y] of anillo) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
    }
    return { x0, y0, x1, y1 };
}

// Líneas de relleno: barre el polígono con rectas paralelas (regla par-impar, así los huecos quedan vacíos).
// Las rectas van sobre una grilla fija, la misma para toda la pieza: capa por medio caen una arriba de la otra.
export function barrido(anillos, paso, angulo, margen = 0, minimo = 0.4) {
    const c = Math.cos(angulo);
    const s = Math.sin(angulo);
    const aristas = [];
    let vMin = Infinity;
    let vMax = -Infinity;

    for (const anillo of anillos) {
        const n = anillo.length;
        for (let i = 0; i < n; i++) {
            const p = anillo[i];
            const q = anillo[(i + 1) % n];
            const v0 = -p[0] * s + p[1] * c;
            const v1 = -q[0] * s + q[1] * c;
            if (v0 === v1) continue;
            aristas.push(p[0] * c + p[1] * s, v0, q[0] * c + q[1] * s, v1);
            if (v0 < vMin) vMin = v0;
            if (v1 < vMin) vMin = v1;
            if (v0 > vMax) vMax = v0;
            if (v1 > vMax) vMax = v1;
        }
    }

    const tramos = [];
    const cruces = [];
    for (let k = Math.ceil(vMin / paso); k * paso <= vMax; k++) {
        // (corrida un pelo para no pasar justo por un vértice)
        const v = k * paso + 1e-4;
        cruces.length = 0;
        for (let i = 0; i < aristas.length; i += 4) {
            const v0 = aristas[i + 1];
            const v1 = aristas[i + 3];
            if ((v0 <= v) !== (v1 <= v)) cruces.push(aristas[i] + ((v - v0) * (aristas[i + 2] - aristas[i])) / (v1 - v0));
        }
        cruces.sort((a, b) => a - b);
        for (let i = 0; i + 1 < cruces.length; i += 2) {
            const u0 = cruces[i] + margen;
            const u1 = cruces[i + 1] - margen;
            if (u1 - u0 < minimo) continue;
            tramos.push([u0 * c - v * s, u0 * s + v * c, u1 * c - v * s, u1 * s + v * c, k]);
        }
    }
    return tramos;
}

// Ordena los tramos para viajar poco: siempre sigue por el extremo libre más cercano.
function encadenar(tramos, x, y) {
    const n = tramos.length;
    const salida = [];

    if (n > 900) {
        // demasiados para buscar el más cercano: zigzag por línea de barrido
        const orden = [...tramos].sort((a, b) => a[4] - b[4] || a[0] - b[0]);
        orden.forEach((t) => salida.push(t[4] % 2 ? [t[2], t[3], t[0], t[1]] : [t[0], t[1], t[2], t[3]]));
        return salida;
    }

    const usado = new Uint8Array(n);
    for (let hechos = 0; hechos < n; hechos++) {
        let mejor = -1;
        let distancia = Infinity;
        let alReves = false;
        for (let i = 0; i < n; i++) {
            if (usado[i]) continue;
            const t = tramos[i];
            const d0 = (t[0] - x) ** 2 + (t[1] - y) ** 2;
            const d1 = (t[2] - x) ** 2 + (t[3] - y) ** 2;
            if (d0 < distancia) {
                distancia = d0;
                mejor = i;
                alReves = false;
            }
            if (d1 < distancia) {
                distancia = d1;
                mejor = i;
                alReves = true;
            }
        }
        const t = tramos[mejor];
        usado[mejor] = 1;
        const tramo = alReves ? [t[2], t[3], t[0], t[1]] : [t[0], t[1], t[2], t[3]];
        salida.push(tramo);
        x = tramo[2];
        y = tramo[3];
    }
    return salida;
}

// ===== El trazado: lo que el cabezal va a recorrer, en orden =====

export class Trazado {
    constructor({ ancho = 0.62, alto = 0.3 } = {}) {
        // ancho de línea y altura de capa
        this.ancho = ancho;
        this.alto = alto;
        // por segmento: x0, y0, z0, x1, y1, z1, tipo, tinte, grosor
        this.seg = [];
        this.capas = [];
        this.x = 128;
        this.y = 128;
        this.z = 0;
    }

    get cantidad() {
        return this.seg.length / CAMPOS;
    }

    // empieza una capa nueva; z es la altura de su cara de arriba
    capa(z) {
        this.z = z;
        this.capas.push({ z, desde: this.cantidad });
    }

    // un segmento extruido (grosor multiplica el ancho de línea; z0 y z1 distintos sirven para la espiral)
    linea(x0, y0, x1, y1, tipo, tinte = 0, grosor = 1, z0 = this.z, z1 = this.z) {
        if ((x1 - x0) ** 2 + (y1 - y0) ** 2 < 1e-6) return;
        this.seg.push(x0, y0, z0, x1, y1, z1, tipo, tinte, grosor);
        this.x = x1;
        this.y = y1;
    }

    // contorno cerrado, empezando por el vértice más cercano al cabezal
    anillo(puntos, tipo, tinte = 0, grosor = 1) {
        const n = puntos.length;
        if (n < 3) return;
        let inicio = 0;
        let distancia = Infinity;
        for (let i = 0; i < n; i++) {
            const d = (puntos[i][0] - this.x) ** 2 + (puntos[i][1] - this.y) ** 2;
            if (d < distancia) {
                distancia = d;
                inicio = i;
            }
        }
        for (let i = 0; i < n; i++) {
            const p = puntos[(inicio + i) % n];
            const q = puntos[(inicio + i + 1) % n];
            this.linea(p[0], p[1], q[0], q[1], tipo, tinte, grosor);
        }
    }

    // línea quebrada abierta
    trazo(puntos, tipo, tinte = 0, grosor = 1) {
        for (let i = 0; i + 1 < puntos.length; i++) {
            this.linea(puntos[i][0], puntos[i][1], puntos[i + 1][0], puntos[i + 1][1], tipo, tinte, grosor);
        }
    }

    relleno(anillos, { paso, angulo, tipo = TIPO.RELLENO, tinte = 0, grosor = 1, margen = this.ancho * 0.45 }) {
        const tramos = encadenar(barrido(anillos, paso, angulo, margen), this.x, this.y);
        for (const t of tramos) this.linea(t[0], t[1], t[2], t[3], tipo, tinte, grosor);
    }

    // una isla completa: sus perímetros y, si se pide, su relleno
    isla(anillos, { tinte = 0, perimetro = true, relleno = null } = {}) {
        if (perimetro) anillos.forEach((anillo) => this.anillo(anillo, TIPO.PERIMETRO, tinte));
        if (relleno) this.relleno(anillos, { tinte, ...relleno });
    }

    // Cierra el trazado: arma los arreglos para dibujar y saca las cuentas reales de la pieza.
    cerrar() {
        const n = this.cantidad;
        const a = new Float32Array(n * 3);
        const b = new Float32Array(n * 3);
        // por segmento: milímetros recorridos antes de él, tipo, tinte y grosor
        const dato = new Float32Array(n * 4);
        const acumulado = new Float64Array(n + 1);
        const capaDe = new Uint16Array(n);
        const porTipo = TIPOS.map(() => 0);
        const limites = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, z1: 0 };

        let filamento = 0;
        let segundos = 0;
        let viaje = 0;
        let viajes = 0;
        let capa = 0;
        let px = 128;
        let py = 128;

        for (let i = 0; i < n; i++) {
            const o = i * CAMPOS;
            const s = this.seg;
            while (capa + 1 < this.capas.length && this.capas[capa + 1].desde <= i) capa += 1;
            capaDe[i] = capa;

            a.set([s[o], s[o + 1], s[o + 2]], i * 3);
            b.set([s[o + 3], s[o + 4], s[o + 5]], i * 3);

            const largo = Math.hypot(s[o + 3] - s[o], s[o + 4] - s[o + 1], s[o + 5] - s[o + 2]);
            const tipo = s[o + 6];
            dato.set([acumulado[i], tipo, s[o + 7], s[o + 8]], i * 4);
            acumulado[i + 1] = acumulado[i] + largo;

            porTipo[tipo] += largo;
            filamento += (largo * this.ancho * Math.abs(s[o + 8]) * this.alto) / SECCION;
            segundos += largo / TIPOS[tipo].velocidad;

            // (los bloques de la litofanía se pisan entre sí: ese corrimiento no es un desplazamiento)
            const salto = Math.hypot(s[o] - px, s[o + 1] - py);
            if (i && salto > (s[o + 8] < 0 ? 3.5 : 0.05)) {
                viaje += salto;
                viajes += 1;
            }
            px = s[o + 3];
            py = s[o + 4];

            limites.x0 = Math.min(limites.x0, s[o], s[o + 3]);
            limites.x1 = Math.max(limites.x1, s[o], s[o + 3]);
            limites.y0 = Math.min(limites.y0, s[o + 1], s[o + 4]);
            limites.y1 = Math.max(limites.y1, s[o + 1], s[o + 4]);
            limites.z1 = Math.max(limites.z1, s[o + 2], s[o + 5]);
        }

        segundos += viaje / VELOCIDAD_VIAJE + this.capas.length * 0.6;

        return {
            n,
            a,
            b,
            dato,
            acumulado,
            capaDe,
            capas: this.capas.map((c) => c.z),
            ancho: this.ancho,
            alto: this.alto,
            largo: acumulado[n],
            porTipo,
            // milímetros de filamento de 1,75 que consume la pieza
            filamento,
            segundos,
            viaje,
            viajes,
            limites,
        };
    }
}

// ===== Avance =====

// en qué segmento está el cabezal cuando lleva `mm` milímetros extruidos (búsqueda binaria)
export function segmentoEn(trazado, mm) {
    const { acumulado, n } = trazado;
    if (n === 0) return 0;
    let bajo = 0;
    let alto = n - 1;
    while (bajo < alto) {
        const medio = (bajo + alto + 1) >> 1;
        if (acumulado[medio] <= mm) bajo = medio;
        else alto = medio - 1;
    }
    return bajo;
}

// ===== G-code =====

const fijo = (valor, decimales) => valor.toFixed(decimales);

// Las líneas de G-code del segmento i, con lo que haga falta antes: cambio de capa, desplazamiento y tipo.
// Extrusión relativa (M83), como la escriben los laminadores.
export function gcode(trazado, i) {
    const { a, b, dato, capaDe, capas, ancho, alto } = trazado;
    const lineas = [];
    const o = i * 3;
    const tipo = dato[i * 4 + 1];
    const previo = i - 1;
    const nuevaCapa = i === 0 || capaDe[i] !== capaDe[previo];

    if (nuevaCapa) {
        lineas.push(`;CAPA:${capaDe[i] + 1} de ${capas.length}`);
        lineas.push(`G1 Z${fijo(capas[capaDe[i]], 2)} F1200`);
    }

    const salto = i === 0 ? 9 : Math.hypot(a[o] - b[previo * 3], a[o + 1] - b[previo * 3 + 1]);
    if (salto > (dato[i * 4 + 3] < 0 ? 3.5 : 0.05)) lineas.push(`G0 X${fijo(a[o], 3)} Y${fijo(a[o + 1], 3)} F${VELOCIDAD_VIAJE * 60}`);

    if (nuevaCapa || tipo !== dato[previo * 4 + 1]) {
        lineas.push(`;TIPO:${TIPOS[tipo].nombre}`);
        lineas.push(`G1 F${TIPOS[tipo].velocidad * 60}`);
    }

    const largo = Math.hypot(b[o] - a[o], b[o + 1] - a[o + 1], b[o + 2] - a[o + 2]);
    const extruido = (largo * ancho * Math.abs(dato[i * 4 + 3]) * alto) / SECCION;
    const sube = Math.abs(b[o + 2] - a[o + 2]) > 1e-4 ? ` Z${fijo(b[o + 2], 3)}` : '';
    lineas.push(`G1 X${fijo(b[o], 3)} Y${fijo(b[o + 1], 3)}${sube} E${fijo(extruido, 5)}`);
    return lineas;
}

// el archivo entero, con su encabezado y su cierre (para quien quiera revisarlo desde el laboratorio)
export function gcodeCompleto(trazado, nombre = 'pieza') {
    const lineas = [
        `; ${nombre} — generado por el portafolio de Alexander Ibarra`,
        `; ancho de línea ${trazado.ancho} mm · altura de capa ${trazado.alto} mm · ${trazado.capas.length} capas`,
        `; filamento ${fijo(trazado.filamento / 1000, 2)} m · tiempo estimado ${Math.round(trazado.segundos / 60)} min`,
        'M140 S60',
        'M104 S215',
        'G28',
        'M190 S60',
        'M109 S215',
        'G90',
        'M83',
    ];
    for (let i = 0; i < trazado.n; i++) lineas.push(...gcode(trazado, i));
    lineas.push('M104 S0', 'M140 S0', 'G91', 'G1 Z10 F1200', 'G90', 'M84');
    return lineas.join('\n');
}
