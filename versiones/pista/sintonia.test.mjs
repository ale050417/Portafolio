// Pruebas y sintonía del seguidor de línea. Corre con node, sin navegador:
//
//   node sintonia.test.mjs            verifica la pista, la sintonía por defecto, los presets y el recorrido
//   node sintonia.test.mjs --barrido  además imprime una tabla de Kp × Kd para elegir la sintonía
//
// Usa el mismo simulador que la página: lo que pasa acá es lo que se ve en pantalla.
import assert from 'node:assert/strict';
import {
    DT, DIRECTOR, PRESETS, SINTONIA, arcoDe, avanzar, crearPista, crearRobot, vueltaDeReferencia,
} from './simulador.js';
import { LARGADA, PARADAS, TRAMOS } from './trazado.js';

const pista = crearPista(TRAMOS, LARGADA);
const paradas = PARADAS.map((parada) => ({ ...parada, arco: pista.arcoDe(parada.tramo, parada.en) }));
let fallas = 0;

function prueba(nombre, cuerpo) {
    try {
        const nota = cuerpo();
        console.log(`  ok   ${nombre}${nota ? ` — ${nota}` : ''}`);
    } catch (error) {
        fallas += 1;
        console.log(`  FALLA ${nombre}\n       ${error.message.split('\n')[0]}`);
    }
}

// qué hace el robot sobre la recta principal, en la segunda vuelta: frecuencia y amplitud de la oscilación
function enLaRecta(sintonia) {
    const robot = crearRobot(pista, 1);
    const plan = { modo: 'libre', sintonia };
    const desde = pista.largo + 12;
    const hasta = pista.largo + 28;
    let cruces = 0;
    let anterior = 0;
    let inicio = null;
    let suma = 0;
    let pasos = 0;
    while (robot.t < 90) {
        if (avanzar(robot, pista, plan, DT) === 'fuera') return { fuera: true };
        const arco = arcoDe(robot, pista);
        if (arco > desde && arco < hasta) {
            if (inicio === null) inicio = robot.t;
            if (Math.abs(robot.error) > 0.02) {
                if (anterior !== 0 && Math.sign(robot.error) !== Math.sign(anterior)) cruces += 1;
                anterior = robot.error;
            }
            suma += Math.abs(robot.error);
            pasos += 1;
        }
        if (arco >= hasta) return { hz: cruces / 2 / (robot.t - inicio), amplitud: suma / pasos };
    }
    return { fuera: true };
}

// lleva al robot hasta una longitud de arco siguiendo el plan de recorrido; devuelve cuánto tardó
function viajar(robot, destino, sintonia, limite = 20) {
    const plan = { modo: 'recorrido', destino, sintonia };
    const inicio = robot.t;
    const modos = new Set();
    while (robot.t - inicio < limite) {
        if (avanzar(robot, pista, plan, DT) === 'fuera') return { fuera: true };
        modos.add(robot.modo);
        const quieto = Math.abs(robot.vi) + Math.abs(robot.vd) < 0.05;
        if (robot.modo === 'pid' && quieto && Math.abs(destino - arcoDe(robot, pista)) < 0.6 && robot.t - inicio > 0.2) {
            return { tiempo: robot.t - inicio, error: destino - arcoDe(robot, pista), modos };
        }
    }
    return { tiempo: null, error: destino - arcoDe(robot, pista), modos };
}

const preset = (id) => ({ ...SINTONIA, ...PRESETS.find((p) => p.id === id) });

console.log(`\nPista: ${pista.largo.toFixed(2)} unidades, ${pista.n} puntos cada ${pista.ds.toFixed(3)}`);

prueba('el circuito cierra en la largada', () => {
    assert.ok(Math.hypot(pista.x[0] - LARGADA.x, pista.z[0] - LARGADA.z) < 1e-4);
    const ultimo = pista.exacta(pista.largo - 1e-6);
    assert.ok(Math.hypot(ultimo.x - LARGADA.x, ultimo.z - LARGADA.z) < 1e-3);
});

prueba('las paradas van en orden a lo largo de la vuelta', () => {
    paradas.forEach((parada, i) => {
        if (i) assert.ok(parada.arco > paradas[i - 1].arco + 5, `${parada.id} queda muy cerca de la anterior`);
    });
    return paradas.map((p) => `${p.id} ${p.arco.toFixed(1)}`).join(' · ');
});

const referencia = vueltaDeReferencia(pista, SINTONIA);

prueba('sintonía por defecto: da la vuelta limpia', () => {
    assert.ok(referencia.tiempo, 'perdió la línea');
    assert.ok(referencia.rms < 0.15, `error eficaz ${referencia.rms.toFixed(3)}`);
    assert.ok(referencia.maximo < 0.4, `error máximo ${referencia.maximo.toFixed(2)}`);
    const recta = enLaRecta(SINTONIA);
    assert.ok(recta.amplitud < 0.05, `oscila en la recta (${recta.amplitud.toFixed(3)})`);
    return `vuelta de referencia ${referencia.tiempo.toFixed(2)} s, error eficaz ${referencia.rms.toFixed(3)}, máximo ${referencia.maximo.toFixed(2)}`;
});

prueba('sintonía por defecto: estable a todas las velocidades del laboratorio', () => {
    const tiempos = [6, 9, 13, 16, 20].map((velocidad) => {
        const vuelta = vueltaDeReferencia(pista, { ...SINTONIA, velocidad });
        assert.ok(vuelta.tiempo, `perdió la línea a ${velocidad}`);
        assert.ok(vuelta.maximo < 0.5, `a ${velocidad} el error llega a ${vuelta.maximo.toFixed(2)}`);
        return `${velocidad}→${vuelta.tiempo.toFixed(1)}s`;
    });
    return tiempos.join(' ');
});

prueba('preset «Kp alto»: vibra sobre la línea y tarda más', () => {
    const recta = enLaRecta(preset('kp-alto'));
    const vuelta = vueltaDeReferencia(pista, preset('kp-alto'));
    assert.ok(!recta.fuera && recta.hz > 3 && recta.amplitud > 0.1, 'no oscila en la recta');
    assert.ok(vuelta.tiempo > referencia.tiempo + 0.5, 'no pierde tiempo');
    return `${recta.hz.toFixed(1)} Hz, amplitud ${recta.amplitud.toFixed(2)}, vuelta ${vuelta.tiempo.toFixed(2)} s`;
});

prueba('preset «Sin D»: cruza la línea de largo y serpentea', () => {
    const recta = enLaRecta(preset('sin-d'));
    const vuelta = vueltaDeReferencia(pista, preset('sin-d'));
    assert.ok(!recta.fuera && recta.amplitud > 0.3, 'no serpentea');
    assert.ok(vuelta.tiempo > referencia.tiempo + 3, 'no pierde tiempo');
    return `${recta.hz.toFixed(1)} Hz, amplitud ${recta.amplitud.toFixed(2)}, vuelta ${vuelta.tiempo.toFixed(2)} s`;
});

prueba('preset «Kp bajo»: no oscila pero se abre en las curvas', () => {
    const recta = enLaRecta(preset('kp-bajo'));
    const vuelta = vueltaDeReferencia(pista, preset('kp-bajo'));
    assert.ok(!recta.fuera && recta.amplitud < 0.05, 'oscila en la recta');
    assert.ok(vuelta.maximo > 0.45, `en curva el error solo llega a ${vuelta.maximo.toFixed(2)}`);
    assert.ok(vuelta.tiempo > referencia.tiempo + 0.5, 'no pierde tiempo');
    return `error máximo ${vuelta.maximo.toFixed(2)}, vuelta ${vuelta.tiempo.toFixed(2)} s`;
});

prueba('sin control (Kp = 0) pierde la línea', () => {
    assert.equal(vueltaDeReferencia(pista, { ...SINTONIA, kp: 0, ki: 0, kd: 0 }).tiempo, null);
});

prueba('recorrido: llega a cada parada, de la largada a la meta', () => {
    const robot = crearRobot(pista, paradas[0].arco);
    const tiempos = paradas.slice(1).map((parada) => {
        const viaje = viajar(robot, parada.arco, SINTONIA);
        assert.ok(!viaje.fuera, `perdió la línea yendo a ${parada.id}`);
        assert.ok(viaje.tiempo, `no llegó a ${parada.id}`);
        assert.ok(Math.abs(viaje.error) < 0.6, `frenó a ${viaje.error.toFixed(2)} de ${parada.id}`);
        return `${parada.id} ${viaje.tiempo.toFixed(1)}s`;
    });
    return tiempos.join(' · ');
});

prueba('recorrido: si el objetivo queda atrás, pega la vuelta y llega', () => {
    const robot = crearRobot(pista, paradas[2].arco);
    const viaje = viajar(robot, paradas[1].arco, SINTONIA);
    assert.ok(viaje.tiempo && !viaje.fuera, 'no llegó');
    assert.ok(viaje.modos.has('giro'), 'no giró');
    assert.equal(robot.sentido, -1);
    const vuelta = viajar(robot, paradas[3].arco, SINTONIA);
    assert.ok(vuelta.tiempo && !vuelta.fuera, 'no volvió');
    assert.equal(robot.sentido, 1);
    return `atrás ${viaje.tiempo.toFixed(1)} s, adelante ${vuelta.tiempo.toFixed(1)} s`;
});

prueba('recorrido: un salto grande va en traslado y termina con el PID', () => {
    const robot = crearRobot(pista, paradas[0].arco);
    const ida = viajar(robot, paradas[6].arco, SINTONIA);
    assert.ok(ida.tiempo && !ida.fuera, 'no llegó a la meta');
    assert.ok(ida.modos.has('traslado'), 'no usó el traslado');
    assert.ok(ida.tiempo < 6, `tardó ${ida.tiempo.toFixed(1)} s`);
    const regreso = viajar(robot, paradas[0].arco, SINTONIA);
    assert.ok(regreso.tiempo && !regreso.fuera, 'no volvió a la largada');
    return `ida ${ida.tiempo.toFixed(1)} s, regreso ${regreso.tiempo.toFixed(1)} s`;
});

prueba('recorrido: con los presets malos igual llega (más desprolijo)', () => {
    return PRESETS.slice(1).map((p) => {
        const robot = crearRobot(pista, paradas[0].arco);
        const viaje = viajar(robot, paradas[3].arco, preset(p.id), 40);
        assert.ok(viaje.tiempo && !viaje.fuera, `${p.id} no llegó`);
        return `${p.id} ${viaje.tiempo.toFixed(1)}s`;
    }).join(' · ');
});

if (process.argv.includes('--barrido')) {
    console.log('\nBarrido Kp × Kd (Ki 0.5, velocidad 13): amplitud en la recta → vuelta, error eficaz/máximo');
    const kds = [0, 0.15, 0.3, 0.36, 0.5, 0.7];
    console.log(`        ${kds.map((kd) => `Kd ${kd}`.padEnd(26)).join('')}`);
    for (const kp of [1, 2, 4, 6, 8, 11, 15, 20]) {
        const fila = kds.map((kd) => {
            const sintonia = { ...SINTONIA, kp, kd };
            const recta = enLaRecta(sintonia);
            const vuelta = vueltaDeReferencia(pista, sintonia);
            const texto = recta.fuera || !vuelta.tiempo ? 'pierde la línea' : `${recta.amplitud.toFixed(2)} → ${vuelta.tiempo.toFixed(1)}s ${vuelta.rms.toFixed(2)}/${vuelta.maximo.toFixed(2)}`;
            return texto.padEnd(26);
        });
        console.log(`Kp ${String(kp).padStart(2)}   ${fila.join('')}`);
    }
}

console.log(fallas ? `\n${fallas} prueba(s) fallaron.` : `\nTodo en orden. Tope de recorrido ${DIRECTOR.vRecorrido} u/s.`);
process.exit(fallas ? 1 : 0);
