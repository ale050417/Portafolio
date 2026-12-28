// Arma la portada para publicar: junta y comprime versiones/capas/ (con three.js adentro) en /dist/, con un
// nombre que cambia cuando cambia el contenido, y escribe en index.html el CSS y los enlaces que corresponden.
//
//   cd herramientas && npm install && npm run construir
//
// Hay que correrlo después de tocar versiones/capas/ o versiones/comun/ y subir también /dist/.
// Con MODULOS=<carpeta> usa el node_modules de otra carpeta.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aca = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aca, '..');
const modulos = process.env.MODULOS ? path.resolve(process.env.MODULOS) : aca;
const esbuild = createRequire(path.join(modulos, 'x.js'))('esbuild');
const capas = path.join(raiz, 'versiones/capas');
const dist = path.join(raiz, 'dist');

const comun = {
    bundle: true,
    minify: true,
    write: false,
    metafile: true,
    outdir: dist,
    legalComments: 'none',
    target: ['es2022', 'chrome100', 'firefox100', 'safari15.4'],
    nodePaths: [path.join(modulos, 'node_modules')],
    plugins: [{
        // las direcciones que empiezan con /versiones/ son desde la raíz del sitio
        name: 'raiz-del-sitio',
        setup(b) {
            b.onResolve({ filter: /^\/versiones\// }, ({ path: p }) => ({ path: path.join(raiz, p) }));
            b.onResolve({ filter: /^\/assets\// }, ({ path: p }) => ({ path: p, external: true }));
        },
    }],
};

// 1. el hilo que calcula los trazados
const hilo = await esbuild.build({ ...comun, entryPoints: [path.join(capas, 'trazador.js')], format: 'iife', entryNames: '[name]-[hash]' });
const web = (archivo) => `/dist/${path.basename(archivo)}`;

// 2. la página y la escena, en partes
const pagina = await esbuild.build({
    ...comun,
    entryPoints: [path.join(capas, 'capas.js')],
    format: 'esm',
    splitting: true,
    entryNames: '[name]-[hash]',
    chunkNames: '[name]-[hash]',
    define: { __TRAZADOR__: JSON.stringify(web(hilo.outputFiles[0].path)) },
});

// 3. el CSS, que va adentro del HTML: la primera pintura no espera otro archivo
const css = await esbuild.build({
    ...comun,
    stdin: { contents: "@import '/versiones/comun/fuentes.css'; @import '/versiones/capas/capas.css';", resolveDir: raiz, loader: 'css' },
});

const salidas = Object.entries(pagina.metafile.outputs);
const queSale = (fuente) => salidas.find(([, s]) => s.entryPoint?.replaceAll('\\', '/').endsWith(`versiones/capas/${fuente}`));
// un archivo con todo lo que importa de entrada (para pedirlo junto, sin esperar a leer el primero)
function conSusPartes(fuente, vistos = new Set()) {
    const sumar = (archivo) => {
        if (vistos.has(archivo)) return;
        vistos.add(archivo);
        pagina.metafile.outputs[archivo].imports.filter((x) => x.kind === 'import-statement').forEach((x) => sumar(x.path));
    };
    sumar(queSale(fuente)[0]);
    return [...vistos].map(web);
}
const entrada = web(queSale('capas.js')[0]);
const escena = conSusPartes('escena.js').filter((p) => p !== entrada);
const completa = conSusPartes('completa.js').filter((p) => p !== entrada && !escena.includes(p));

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist);
for (const { path: archivo, contents } of [...hilo.outputFiles, ...pagina.outputFiles]) {
    fs.writeFileSync(path.join(dist, path.basename(archivo)), contents);
    console.log(path.basename(archivo), `${(contents.length / 1024).toFixed(0)} KB`);
}

const bloque = `<!-- dist:inicio -->
    <link rel="preload" href="/assets/fuentes/sora-v17.woff2" as="font" type="font/woff2" crossorigin>
    <link rel="preload" href="/assets/fuentes/inter-v21.woff2" as="font" type="font/woff2" crossorigin>
    <style>${css.outputFiles[0].text.trim()}</style>
    <script type="module" src="${entrada}"></script>
${escena.map((p) => `    <link rel="modulepreload" fetchpriority="low" href="${p}">`).join('\n')}
    <script>
        // lo que solo usa la versión completa (la misma condición que en capas.js)
        if (!matchMedia('(pointer: coarse), (max-width: 900px)').matches) ${JSON.stringify(completa)}.forEach(function (parte) {
            var enlace = document.createElement('link');
            enlace.rel = 'modulepreload';
            enlace.fetchPriority = 'low';
            enlace.href = parte;
            document.head.appendChild(enlace);
        });
    </script>
    <!-- dist:fin -->`;

const indice = path.join(raiz, 'index.html');
const html = fs.readFileSync(indice, 'utf8');
if (!/<!-- dist:inicio -->[\s\S]*<!-- dist:fin -->/.test(html)) throw new Error('index.html no tiene las marcas dist:inicio y dist:fin');
const salto = html.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(indice, html.replace(/<!-- dist:inicio -->[\s\S]*<!-- dist:fin -->/, () => bloque.replace(/\r?\n/g, salto)));
console.log('index.html', `${(fs.statSync(indice).size / 1024).toFixed(0)} KB`);
