// Cómo se calcula el trazado de cada pieza. Es matemática pura (sin three.js ni página): corre en un hilo
// aparte (trazador.js) para que armar miles de hilos no trabe la página.
import { BOQUILLAS } from './trayectorias.js';
import { litofania, logoOrbita, mate, nombre, sello } from './piezas.js';
import { LOGOS } from './logos.js';
import { LETRAS } from './letras.js';

// en el orden de la página (las mismas posiciones que PIEZAS, en escena.js)
const RECETAS = [
    (cfg, calidad) => nombre(cfg, { islas: LETRAS[calidad] }),
    (cfg) => logoOrbita(cfg),
    (cfg) => sello(cfg, LOGOS.fadely, { lado: 74 }),
    (cfg) => sello(cfg, LOGOS.hefesto, { lado: 92 }),
    (cfg) => sello(cfg, LOGOS.arduino, { lado: 66 }),
    // (la litofanía necesita la foto: su luminancia llega en `datos`)
    (cfg, calidad, datos) => litofania(cfg, datos),
    (cfg) => mate(cfg),
];

export function trazar(i, calidad, datos) {
    const trazado = RECETAS[i](BOQUILLAS[calidad], calidad, datos);
    // a qué altura del recorrido empieza cada capa (para el deslizador de capas)
    trazado.inicios = new Float64Array(trazado.capas.length + 1).fill(trazado.largo);
    for (let s = trazado.n - 1; s >= 0; s--) trazado.inicios[trazado.capaDe[s]] = trazado.acumulado[s];
    return trazado;
}
