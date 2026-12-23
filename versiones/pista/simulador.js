// Seguidor de línea: pista, sensores, control PID, motores y cinemática diferencial.
// Módulo puro, sin three.js ni DOM: lo usa la página para mover al robot y `sintonia.test.mjs` para
// sintonizarlo y probarlo con node. Todo lo que muestra la telemetría sale de acá.
//
// Convenciones: plano XZ. El rumbo es un ángulo en radianes; adelante = (cos, sen) y la derecha del robot
// es (−sen, cos). Un error positivo dice que la línea quedó a la derecha.

export const DT = 1 / 240; // paso fijo de la simulación: el lazo de control corre 240 veces por segundo

export const ROBOT = {
    largo: 1.1,
    ancho: 0.9,
    via: 0.8,            // separación entre las dos ruedas
    radioRueda: 0.15,
    barra: 0.62,         // del eje de las ruedas a la barra de sensores
    sensores: 8,
    paso: 0.075,         // separación entre sensores
    lineaAncho: 0.16,
    borde: 0.035,        // el sensor no ve un borde neto: la lectura cae de 1 a 0 en este ancho
    tauMotor: 0.06,      // los motores tardan en responder (retardo de primer orden, en segundos)
    tauGiro: 0.012,      // y el robot tiene inercia: no cambia su velocidad de giro al instante
    tauDeriv: 0.02,      // filtro de la derivada, para que no amplifique el escalón de cada sensor
    vMotor: 20,          // velocidad de rueda con el PWM al máximo (255)
    agarre: 38,          // aceleración lateral que aguantan las gomas; pasado eso, el robot subvira
    acelera: 26,         // cuánto puede ganar velocidad por segundo
    frena: 44,           // y cuánto puede perder
    limiteIntegral: 0.6,
};

// La sintonía con la que arranca el robot, elegida con `node sintonia.test.mjs --barrido`.
export const SINTONIA = { kp: 6, ki: 0.5, kd: 0.36, velocidad: 13, perfil: true };

// Presets del laboratorio. Las pruebas verifican que cada uno se comporte como dice su rótulo.
export const PRESETS = [
    { id: 'fino', nombre: 'Bien sintonizado', nota: 'Corrige rápido y llega a la línea sin pasarse.', kp: 6, ki: 0.5, kd: 0.36 },
    { id: 'kp-alto', nombre: 'Kp alto', nota: 'Reacciona de más: vibra sobre la línea y pierde tiempo.', kp: 20, ki: 0, kd: 0.36 },
    { id: 'sin-d', nombre: 'Sin D', nota: 'Nada lo frena al llegar a la línea: la cruza de largo y serpentea.', kp: 6, ki: 0.5, kd: 0 },
    { id: 'kp-bajo', nombre: 'Kp bajo', nota: 'Corrige tarde y se abre en las curvas.', kp: 2, ki: 0, kd: 0.15 },
];

// Cómo sigue el robot al objetivo que le marca la página.
export const DIRECTOR = {
    kv: 2.6,            // velocidad pedida por cada unidad de distancia al objetivo
    vRecorrido: 16,     // tope de velocidad siguiendo al scroll
    vSinMapa: 7,        // tope si no usa el perfil de velocidad (no sabe dónde vienen las curvas)
    freno: 0.55,        // cuánto baja la velocidad base cuando el error crece
    llegada: 0.1,       // a esta distancia del objetivo se detiene
    histeresis: 1.4,    // cuánto tiene que quedar atrás el objetivo para pegar la vuelta
    salto: 45,          // más lejos que esto, va en traslado (sobre rieles)
    reenganche: 3.2,    // a esta distancia del objetivo vuelve al PID
    vTraslado: 72,
    vGiro: 2.3,         // velocidad de cada rueda al girar en el lugar
    perdido: 1.2,       // segundos sin ver la línea antes de darlo por perdido
    lateral: 0.95,      // qué parte del agarre usa el perfil de velocidad en las curvas
    anticipo: 0.9,      // y qué parte del freno, al anticipar una curva
};

const rad = (grados) => grados * Math.PI / 180;

function envolver(angulo) {
    let a = angulo % (Math.PI * 2);
    if (a > Math.PI) a -= Math.PI * 2;
    if (a < -Math.PI) a += Math.PI * 2;
    return a;
}

// ===== La pista =====
// Recorre los tramos (rectas y arcos) desde la largada, resuelve el largo de las dos rectas 'auto' para
// que el circuito cierre y lo muestrea parejo cada `paso` unidades.
export function crearPista(tramos, largada, paso = 0.05) {
    // rumbo con el que arranca cada tramo (no depende de los largos: solo los arcos lo cambian)
    const rumbos = [];
    let rumbo = rad(largada.rumbo);
    tramos.forEach((tramo) => {
        rumbos.push(rumbo);
        if ('curva' in tramo) rumbo += (tramo.hacia === 'izq' ? -1 : 1) * rad(tramo.grados);
    });
    if (Math.abs(envolver(rumbo - rad(largada.rumbo))) > 1e-6) throw new Error('La pista no vuelve con el rumbo de la largada.');

    // avanza un tramo desde una pose; devuelve la pose al final
    function alFinal(tramo, x, z, r, largo) {
        if ('recta' in tramo) return [x + Math.cos(r) * largo, z + Math.sin(r) * largo];
        const g = tramo.hacia === 'izq' ? -1 : 1;
        const cx = x - g * tramo.curva * Math.sin(r);
        const cz = z + g * tramo.curva * Math.cos(r);
        const fin = r + g * rad(tramo.grados);
        return [cx + g * tramo.curva * Math.sin(fin), cz - g * tramo.curva * Math.cos(fin)];
    }

    const largoDe = (tramo, autos, cual) => {
        if ('curva' in tramo) return tramo.curva * rad(tramo.grados);
        return tramo.recta === 'auto' ? autos[cual] : tramo.recta;
    };

    // con las rectas 'auto' en cero, cuánto falta para volver a la largada
    const libres = tramos.map((tramo, i) => (tramo.recta === 'auto' ? i : -1)).filter((i) => i >= 0);
    if (libres.length !== 2) throw new Error('La pista necesita exactamente dos rectas "auto" para cerrar.');

    function final(autos) {
        let x = largada.x;
        let z = largada.z;
        let cual = 0;
        tramos.forEach((tramo, i) => {
            const largo = largoDe(tramo, autos, cual);
            if (tramo.recta === 'auto') cual += 1;
            [x, z] = alFinal(tramo, x, z, rumbos[i], largo);
        });
        return [x, z];
    }

    const [fx, fz] = final([0, 0]);
    const [ax, az] = [Math.cos(rumbos[libres[0]]), Math.sin(rumbos[libres[0]])];
    const [bx, bz] = [Math.cos(rumbos[libres[1]]), Math.sin(rumbos[libres[1]])];
    const det = ax * bz - az * bx;
    if (Math.abs(det) < 1e-6) throw new Error('Las dos rectas "auto" no pueden ser paralelas.');
    const rx = largada.x - fx;
    const rz = largada.z - fz;
    const autos = [(rx * bz - rz * bx) / det, (ax * rz - az * rx) / det];
    if (autos[0] <= 0 || autos[1] <= 0) throw new Error('El circuito no cierra con rectas de largo positivo.');

    // pose y arco de inicio de cada tramo
    const partes = [];
    let x = largada.x;
    let z = largada.z;
    let s = 0;
    let cual = 0;
    tramos.forEach((tramo, i) => {
        const largo = largoDe(tramo, autos, cual);
        if (tramo.recta === 'auto') cual += 1;
        partes.push({ tramo, x, z, rumbo: rumbos[i], inicio: s, largo });
        [x, z] = alFinal(tramo, x, z, rumbos[i], largo);
        s += largo;
    });

    const largo = s;
    const n = Math.round(largo / paso);
    const ds = largo / n;

    // posición, tangente y curvatura exactas a una longitud de arco
    function exacta(arco) {
        const a = ((arco % largo) + largo) % largo;
        let parte = partes[partes.length - 1];
        for (let i = 0; i < partes.length; i++) {
            if (a < partes[i].inicio + partes[i].largo) {
                parte = partes[i];
                break;
            }
        }
        const d = a - parte.inicio;
        const t = parte.tramo;
        if ('recta' in t) {
            return {
                x: parte.x + Math.cos(parte.rumbo) * d, z: parte.z + Math.sin(parte.rumbo) * d,
                tx: Math.cos(parte.rumbo), tz: Math.sin(parte.rumbo), k: 0, tramo: partes.indexOf(parte),
            };
        }
        const g = t.hacia === 'izq' ? -1 : 1;
        const cx = parte.x - g * t.curva * Math.sin(parte.rumbo);
        const cz = parte.z + g * t.curva * Math.cos(parte.rumbo);
        const r = parte.rumbo + g * d / t.curva;
        return {
            x: cx + g * t.curva * Math.sin(r), z: cz - g * t.curva * Math.cos(r),
            tx: Math.cos(r), tz: Math.sin(r), k: g / t.curva, tramo: partes.indexOf(parte),
        };
    }

    const px = new Float32Array(n);
    const pz = new Float32Array(n);
    const tx = new Float32Array(n);
    const tz = new Float32Array(n);
    const k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const p = exacta(i * ds);
        px[i] = p.x;
        pz[i] = p.z;
        tx[i] = p.tx;
        tz[i] = p.tz;
        k[i] = p.k;
    }

    const pista = {
        n, ds, largo, x: px, z: pz, tx, tz, k, partes, exacta,
        // longitud de arco de una parada definida por tramo y fracción
        arcoDe: (tramo, fraccion) => partes[tramo].inicio + partes[tramo].largo * fraccion,
        perfiles: new Map(),
    };
    return pista;
}

// Perfil de velocidad: la máxima a la que conviene pasar por cada punto, sabiendo dónde vienen las curvas.
// Es lo que hace un robot de competencia después de mapear la pista en una primera vuelta lenta.
// Devuelve dos tablas: una para el sentido de marcha y otra para el contrario.
export function perfilDe(pista, tope) {
    const clave = tope.toFixed(2);
    if (pista.perfiles.has(clave)) return pista.perfiles.get(clave);

    const { n, ds, k } = pista;
    const lateral = ROBOT.agarre * DIRECTOR.lateral;
    const limite = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const curva = Math.abs(k[i]);
        limite[i] = curva > 1e-6 ? Math.min(tope, Math.sqrt(lateral / curva)) : tope;
    }

    // frena antes de la curva y acelera al salir, con lo que dan los motores (dos vueltas: el circuito es cerrado)
    function suavizar(sentido) {
        const v = Float32Array.from(limite);
        const frenar = 2 * ROBOT.frena * DIRECTOR.anticipo * ds;
        const acelerar = 2 * ROBOT.acelera * ds;
        for (let vuelta = 0; vuelta < 2; vuelta++) {
            // hacia atrás en el sentido de marcha: llegar a cada punto pudiendo frenar para el siguiente
            for (let j = 0; j < n; j++) {
                const i = sentido > 0 ? n - 1 - j : j;
                const sig = (i + sentido + n) % n;
                v[i] = Math.min(v[i], Math.sqrt(v[sig] * v[sig] + frenar));
            }
            for (let j = 0; j < n; j++) {
                const i = sentido > 0 ? j : n - 1 - j;
                const ant = (i - sentido + n) % n;
                v[i] = Math.min(v[i], Math.sqrt(v[ant] * v[ant] + acelerar));
            }
        }
        return v;
    }

    const perfil = { ida: suavizar(1), vuelta: suavizar(-1) };
    pista.perfiles.set(clave, perfil);
    return perfil;
}

// índice del punto de la pista más cercano, buscando alrededor del último (el robot no se teletransporta:
// así es barato y un cruce o un tramo vecino no lo confunden)
function cercano(pista, x, z, desde, ventana) {
    const { n, x: px, z: pz } = pista;
    let mejor = desde;
    let menor = Infinity;
    for (let j = -ventana; j <= ventana; j++) {
        const i = ((desde + j) % n + n) % n;
        const dx = px[i] - x;
        const dz = pz[i] - z;
        const d = dx * dx + dz * dz;
        if (d < menor) {
            menor = d;
            mejor = i;
        }
    }
    return mejor;
}

// distancia de un punto al segmento que va del punto i al i+1 de la pista
function alSegmento(pista, x, z, i) {
    const { n, x: px, z: pz } = pista;
    const a = ((i % n) + n) % n;
    const b = (a + 1) % n;
    const ex = px[b] - px[a];
    const ez = pz[b] - pz[a];
    const t = Math.max(0, Math.min(1, ((x - px[a]) * ex + (z - pz[a]) * ez) / (ex * ex + ez * ez)));
    return Math.hypot(px[a] + ex * t - x, pz[a] + ez * t - z);
}

// ===== El robot =====
export function crearRobot(pista, arco = 0, sentido = 1) {
    const robot = {
        x: 0, z: 0, rumbo: 0,
        vi: 0, vd: 0,           // velocidad real de cada rueda
        w: 0,                   // velocidad de giro real (rad/s)
        cmdI: 0, cmdD: 0,       // lo que el control le pide a cada motor
        base: 0,                // velocidad base (antes de sumar y restar la corrección)
        integral: 0, anterior: 0, derivada: 0,
        error: 0, p: 0, i: 0, d: 0, u: 0,
        lecturas: new Float32Array(ROBOT.sensores),
        visto: true,
        perdido: 0,             // segundos seguidos sin ver la línea
        derrapa: false,
        idx: 0,                 // punto de la pista más cercano a la barra de sensores
        vueltas: 0,
        sentido: 1,             // +1 recorre la pista hacia adelante, −1 hacia atrás
        sentidoNuevo: 1,
        modo: 'pid',            // pid · giro · traslado
        vRiel: 0,
        arcoRiel: 0,
        t: 0,
    };
    sobreRieles(robot, pista, arco, sentido);
    return robot;
}

// longitud de arco continua de la barra de sensores (cuenta las vueltas)
export function arcoDe(robot, pista) {
    return robot.vueltas * pista.largo + robot.idx * pista.ds;
}

function olvidar(robot) {
    robot.integral = 0;
    robot.anterior = 0;
    robot.derivada = 0;
    robot.perdido = 0;
}

// Pone al robot sobre la pista con la barra en esa longitud de arco, mirando en el sentido pedido.
export function sobreRieles(robot, pista, arco, sentido = 1, velocidad = 0) {
    const { largo, ds, n } = pista;
    robot.vueltas = Math.floor(arco / largo);
    const local = arco - robot.vueltas * largo;
    robot.idx = Math.min(n - 1, Math.round(local / ds)) % n;
    const barra = pista.exacta(local);
    const eje = pista.exacta(local - sentido * ROBOT.barra);
    robot.rumbo = Math.atan2(barra.z - eje.z, barra.x - eje.x);
    robot.x = barra.x - Math.cos(robot.rumbo) * ROBOT.barra;
    robot.z = barra.z - Math.sin(robot.rumbo) * ROBOT.barra;
    robot.sentido = sentido;
    robot.vi = velocidad;
    robot.vd = velocidad;
    robot.w = 0;
    robot.cmdI = velocidad;
    robot.cmdD = velocidad;
    robot.base = velocidad;
    robot.error = 0;
    robot.p = 0;
    robot.i = 0;
    robot.d = 0;
    robot.u = 0;
    robot.derrapa = false;
    olvidar(robot);
    leer(robot, pista);
}

// Los sensores: cada uno mira el piso debajo suyo. Devuelve la posición de la línea en [-1, 1].
function leer(robot, pista) {
    const cos = Math.cos(robot.rumbo);
    const sen = Math.sin(robot.rumbo);
    const bx = robot.x + cos * ROBOT.barra;
    const bz = robot.z + sen * ROBOT.barra;

    const antes = robot.idx;
    robot.idx = cercano(pista, bx, bz, robot.idx, 44);
    if (robot.idx < antes - pista.n / 2) robot.vueltas += 1;
    else if (robot.idx > antes + pista.n / 2) robot.vueltas -= 1;

    const mitad = (ROBOT.sensores - 1) / 2;
    const media = ROBOT.lineaAncho / 2;
    let suma = 0;
    let pesada = 0;
    for (let s = 0; s < ROBOT.sensores; s++) {
        const lateral = (s - mitad) * ROBOT.paso;
        const sx = bx - sen * lateral;
        const sz = bz + cos * lateral;
        const i = cercano(pista, sx, sz, robot.idx, 12);
        const distancia = Math.min(alSegmento(pista, sx, sz, i - 1), alSegmento(pista, sx, sz, i));
        const lectura = Math.max(0, Math.min(1, (media + ROBOT.borde - distancia) / (2 * ROBOT.borde)));
        robot.lecturas[s] = lectura;
        suma += lectura;
        pesada += lectura * lateral;
    }

    robot.visto = suma > 0.15;
    if (robot.visto) return Math.max(-1, Math.min(1, pesada / suma / (mitad * ROBOT.paso)));
    // sin línea a la vista: se queda con el lado por donde la vio irse (el truco clásico)
    return robot.anterior >= 0 ? 1 : -1;
}

// Motores y cinemática: de lo que pide el control a dónde queda el robot.
function mover(robot, dt) {
    const k = 1 - Math.exp(-dt / ROBOT.tauMotor);
    robot.vi += (robot.cmdI - robot.vi) * k;
    robot.vd += (robot.cmdD - robot.vd) * k;

    const v = (robot.vi + robot.vd) / 2;
    // la velocidad de giro sigue a la que piden las ruedas, con la inercia del robot
    robot.w += ((robot.vi - robot.vd) / ROBOT.via - robot.w) * (1 - Math.exp(-dt / ROBOT.tauGiro));
    const lateral = Math.abs(v * robot.w);
    robot.derrapa = lateral > ROBOT.agarre;
    if (robot.derrapa) robot.w *= ROBOT.agarre / lateral; // las gomas no dan más: dobla menos de lo que quiere

    robot.rumbo += robot.w * dt;
    robot.x += Math.cos(robot.rumbo) * v * dt;
    robot.z += Math.sin(robot.rumbo) * v * dt;
    robot.t += dt;
}

// Un paso del lazo de control: leer la línea, calcular el PID y mandar a cada motor.
//   objetivo: velocidad base que se le pide (0 = quieto)
export function controlar(robot, pista, ganancias, objetivo, dt) {
    const error = leer(robot, pista);
    robot.perdido = robot.visto ? 0 : robot.perdido + dt;

    robot.integral = Math.max(-ROBOT.limiteIntegral, Math.min(ROBOT.limiteIntegral, robot.integral + error * dt));
    const cruda = (error - robot.anterior) / dt;
    robot.derivada += (cruda - robot.derivada) * (1 - Math.exp(-dt / ROBOT.tauDeriv));
    robot.anterior = error;

    robot.error = error;
    robot.p = ganancias.kp * error;
    robot.i = ganancias.ki * robot.integral;
    robot.d = ganancias.kd * robot.derivada;
    robot.u = robot.p + robot.i + robot.d;

    // la velocidad base baja cuando el error crece, y no cambia de golpe
    const pedida = objetivo * (1 - DIRECTOR.freno * Math.min(1, Math.abs(error)));
    const cambio = pedida - robot.base;
    robot.base += Math.max(-ROBOT.frena * dt, Math.min(ROBOT.acelera * dt, cambio));
    if (objetivo === 0 && robot.base < 0.05) robot.base = 0;

    // quieto no corrige: un seguidor parado no pivotea buscando el centro
    const u = robot.u * Math.min(1, robot.base / 0.8);
    let izq = robot.base + u;
    let der = robot.base - u;
    // si un motor no da más, se le saca al otro para conservar la diferencia
    const exceso = Math.max(izq, der) - ROBOT.vMotor;
    if (exceso > 0) {
        izq -= exceso;
        der -= exceso;
    }
    const piso = -ROBOT.vMotor * 0.5;
    robot.cmdI = Math.max(piso, Math.min(ROBOT.vMotor, izq));
    robot.cmdD = Math.max(piso, Math.min(ROBOT.vMotor, der));

    mover(robot, dt);
}

// ===== El director =====
// Decide qué hace el robot en cada paso para cumplir el plan de la página.
//   plan.modo      'recorrido' (va hasta plan.destino, una longitud de arco) o 'libre' (da vueltas)
//   plan.sintonia  { kp, ki, kd, velocidad, perfil }
// Devuelve 'fuera' si perdió la línea del todo (y hay que recolocarlo); si no, nada.
export function avanzar(robot, pista, plan, dt = DT) {
    const { sintonia } = plan;
    const libre = plan.modo === 'libre';
    const arco = arcoDe(robot, pista);

    // --- traslado: un salto grande se hace sobre rieles, sin simular ---
    if (robot.modo === 'traslado') {
        const falta = plan.destino - robot.arcoRiel;
        const hacia = Math.sign(falta) || 1;
        // (la misma ley de llegada que usa el PID, así el relevo no se nota)
        const quiere = Math.min(DIRECTOR.vTraslado, DIRECTOR.kv * Math.abs(falta) + 0.5);
        robot.vRiel += (quiere - robot.vRiel) * (1 - Math.exp(-dt / 0.14));
        robot.arcoRiel += hacia * Math.min(Math.abs(falta), robot.vRiel * dt);
        sobreRieles(robot, pista, robot.arcoRiel, hacia, robot.vRiel);
        robot.t += dt;
        if (libre || Math.abs(falta) <= DIRECTOR.reenganche) {
            const tope = perfilDe(pista, DIRECTOR.vRecorrido)[hacia > 0 ? 'ida' : 'vuelta'][robot.idx];
            const v = Math.min(robot.vRiel, tope, DIRECTOR.kv * Math.abs(falta) + 0.5);
            sobreRieles(robot, pista, robot.arcoRiel, hacia, v);
            robot.modo = 'pid';
        }
        return undefined;
    }

    // --- giro: pega la vuelta en el lugar hasta mirar para el otro lado ---
    if (robot.modo === 'giro') {
        leer(robot, pista);
        const quiere = Math.atan2(pista.tz[robot.idx] * robot.sentidoNuevo, pista.tx[robot.idx] * robot.sentidoNuevo);
        const falta = envolver(quiere - robot.rumbo);
        if (Math.abs(falta) < 0.3 && robot.visto) {
            robot.sentido = robot.sentidoNuevo;
            robot.modo = 'pid';
            robot.base = 0;
            olvidar(robot);
            return undefined;
        }
        // (gira siempre para el mismo lado, así no duda a mitad de camino)
        const lado = robot.giroLado || (falta >= 0 ? 1 : -1);
        robot.giroLado = lado;
        robot.cmdI = DIRECTOR.vGiro * lado;
        robot.cmdD = -DIRECTOR.vGiro * lado;
        robot.error = 0;
        robot.p = 0;
        robot.i = 0;
        robot.d = 0;
        robot.u = 0;
        robot.base = 0;
        mover(robot, dt);
        return undefined;
    }

    // --- pid: sigue la línea ---
    let objetivo;
    if (libre) {
        if (robot.sentido < 0) {
            robot.sentidoNuevo = 1;
            robot.giroLado = 0;
            robot.modo = 'giro';
            return undefined;
        }
        objetivo = sintonia.perfil ? Math.min(sintonia.velocidad, perfilDe(pista, sintonia.velocidad).ida[robot.idx]) : sintonia.velocidad;
    } else {
        const falta = plan.destino - arco;
        if (Math.abs(falta) > DIRECTOR.salto) {
            robot.vRiel = Math.abs(robot.vi + robot.vd) / 2;
            robot.arcoRiel = arco;
            robot.modo = 'traslado';
            return undefined;
        }
        const quiere = Math.abs(falta) > DIRECTOR.histeresis ? Math.sign(falta) : robot.sentido;
        if (quiere !== robot.sentido) {
            // el objetivo quedó atrás: frena y pega la vuelta
            objetivo = 0;
            if (Math.abs(robot.vi + robot.vd) / 2 < 1) {
                robot.sentidoNuevo = quiere;
                robot.giroLado = 0;
                robot.modo = 'giro';
                return undefined;
            }
        } else {
            const adelante = falta * robot.sentido;
            const tope = sintonia.perfil
                ? Math.min(DIRECTOR.vRecorrido, perfilDe(pista, DIRECTOR.vRecorrido)[robot.sentido > 0 ? 'ida' : 'vuelta'][robot.idx])
                : DIRECTOR.vSinMapa;
            // se acerca frenando: nunca más rápido de lo que puede detenerse en lo que falta
            const frenando = Math.sqrt(2 * ROBOT.frena * 0.5 * Math.max(0, adelante));
            objetivo = adelante > DIRECTOR.llegada ? Math.min(tope, DIRECTOR.kv * adelante + 0.5, frenando + 0.5) : 0;
        }
    }

    controlar(robot, pista, sintonia, objetivo, dt);
    if (robot.perdido > DIRECTOR.perdido) return 'fuera';
    return undefined;
}

// Vuelta de referencia: corre el simulador sin dibujar, con vuelta lanzada (una de salida y una cronometrada).
// Devuelve { tiempo, rms, maximo } o { tiempo: null } si pierde la línea.
export function vueltaDeReferencia(pista, sintonia, limite = 120) {
    const robot = crearRobot(pista, 1);
    const plan = { modo: 'libre', sintonia };
    let cruces = 0;
    let cruce = 0;
    let cuadrado = 0;
    let maximo = 0;
    let pasos = 0;
    let vueltas = robot.vueltas;
    while (robot.t < limite) {
        if (avanzar(robot, pista, plan, DT) === 'fuera') return { tiempo: null };
        if (cruces === 1) {
            cuadrado += robot.error * robot.error;
            maximo = Math.max(maximo, Math.abs(robot.error));
            pasos += 1;
        }
        if (robot.vueltas > vueltas) {
            vueltas = robot.vueltas;
            cruces += 1;
            if (cruces === 2) return { tiempo: robot.t - cruce, rms: Math.sqrt(cuadrado / pasos), maximo };
            cruce = robot.t;
        }
    }
    return { tiempo: null };
}
