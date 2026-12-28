// Genera versiones/capas/letras.js: los contornos del nombre, ya ubicados en la cama de la impresora.
// Así el navegador no baja ni interpreta la tipografía entera para sacar catorce letras.
//   node letras.mjs sora-700.ttf      (el .ttf sale de fontsource: sora, latin, 700)
// Con MODULOS=<carpeta> usa el node_modules de otra carpeta.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aca = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(process.env.MODULOS || aca, 'x.js'));
const traer = (modulo) => import(pathToFileURL(require.resolve(modulo)));
// (TTFLoader trae opentype.js desde una CDN: en Node se usa el instalado)
const opentype = pathToFileURL(require.resolve('opentype.js')).href;
registerHooks({
    resolve: (pedido, contexto, seguir) => (pedido.startsWith('https:')
        ? { url: opentype, shortCircuit: true }
        : seguir(pedido, contexto)),
});
const { TTFLoader } = await traer('three/addons/loaders/TTFLoader.js');
const { Font } = await traer('three/addons/loaders/FontLoader.js');

const archivo = fs.readFileSync(process.argv[2]);
const fuente = new Font(new TTFLoader().parse(archivo.buffer.slice(archivo.byteOffset, archivo.byteOffset + archivo.byteLength)));

// Cada isla es una letra (o una parte suelta de una letra): su contorno y sus huecos, como listas de [x, y].
//   detalle  en cuántos tramos se parte cada curva de la letra
function islasDe(texto, tamano, detalle) {
    return fuente.generateShapes(texto, tamano).map((forma) => {
        const { shape, holes } = forma.extractPoints(detalle);
        return [shape, ...holes].map((anillo) => {
            const puntos = [];
            anillo.forEach((p) => {
                const previo = puntos[puntos.length - 1];
                if (!previo || Math.hypot(p.x - previo[0], p.y - previo[1]) > 1e-4) puntos.push([p.x, p.y]);
            });
            const [primero, ultimo] = [puntos[0], puntos[puntos.length - 1]];
            if (puntos.length > 3 && Math.hypot(primero[0] - ultimo[0], primero[1] - ultimo[1]) < 1e-4) puntos.pop();
            return puntos;
        });
    });
}

function cajaDe(islas) {
    const puntos = islas.flat(2);
    const xs = puntos.map((p) => p[0]);
    const ys = puntos.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

const corto = (v) => Number(v.toFixed(4));
const ubicar = (islas, k, dx, dy) => islas.map((isla) => isla.map((anillo) => anillo.map(([x, y]) => [corto(x * k + dx), corto(y * k + dy)])));

// el nombre en dos renglones, centrado en la cama (256 × 256) y de `ancho` milímetros
function islasDelNombre(ancho, detalle) {
    const renglones = [islasDe('Alexander', 10, detalle), islasDe('Ibarra', 10, detalle)];
    const cajas = renglones.map(cajaDe);
    const k = ancho / Math.max(...cajas.map((c) => c.x1 - c.x0));
    const altos = cajas.map((c) => (c.y1 - c.y0) * k);
    const separacion = 7;
    const total = altos[0] + separacion + altos[1];
    // (en la cama, Y crece hacia el fondo: el primer renglón va atrás)
    const abajo = [128 - total / 2 + altos[1] + separacion, 128 - total / 2];
    return renglones.flatMap((islas, i) => ubicar(islas, k, 128 - ((cajas[i].x0 + cajas[i].x1) / 2) * k, abajo[i] - cajas[i].y0 * k));
}

const letras = { liviana: islasDelNombre(132, 2), completa: islasDelNombre(150, 5) };
fs.writeFileSync(path.join(aca, '../versiones/capas/letras.js'), `// El nombre en Sora 700 como contornos listos para imprimir (cada letra, su contorno y sus huecos, en
// milímetros de la cama). Lo genera herramientas/letras.mjs; no se edita a mano.
export const LETRAS = ${JSON.stringify(letras)};
`);
