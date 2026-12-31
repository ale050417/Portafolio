// Arma la portada para publicar: junta y comprime versiones/tienda/ (con lo que usa de versiones/comun/) en /dist/,
// con un nombre que cambia cuando cambia el contenido, y escribe en index.html el CSS y el enlace que corresponden.
//
//   cd herramientas && npm install && npm run construir
//
// Hay que correrlo después de tocar versiones/tienda/ o versiones/comun/ y subir también /dist/.
// Con MODULOS=<carpeta> usa el node_modules de otra carpeta.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const aca = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aca, '..');
const modulos = process.env.MODULOS ? path.resolve(process.env.MODULOS) : aca;
const esbuild = createRequire(path.join(modulos, 'x.js'))('esbuild');
const tienda = path.join(raiz, 'versiones/tienda');
const dist = path.join(raiz, 'dist');

const comun = {
    bundle: true,
    minify: true,
    write: false,
    outdir: dist,
    legalComments: 'none',
    target: ['es2022', 'chrome100', 'firefox100', 'safari15.4'],
    plugins: [{
        // las direcciones que empiezan con /versiones/ son desde la raíz del sitio; las de /assets/ quedan como están
        name: 'raiz-del-sitio',
        setup(b) {
            b.onResolve({ filter: /^\/versiones\// }, ({ path: p }) => ({ path: path.join(raiz, p) }));
            b.onResolve({ filter: /^\/assets\// }, ({ path: p }) => ({ path: p, external: true }));
        },
    }],
};

// 1. la página: un solo archivo
const pagina = await esbuild.build({ ...comun, entryPoints: [path.join(tienda, 'tienda.js')], format: 'esm', entryNames: '[name]-[hash]' });

// 2. el CSS, que va adentro del HTML: la primera pintura no espera otro archivo
const css = await esbuild.build({
    ...comun,
    stdin: { contents: "@import '/versiones/tienda/base.css'; @import '/versiones/tienda/tienda.css';", resolveDir: raiz, loader: 'css' },
});

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist);
for (const { path: archivo, contents } of pagina.outputFiles) {
    fs.writeFileSync(path.join(dist, path.basename(archivo)), contents);
    console.log(path.basename(archivo), `${(contents.length / 1024).toFixed(0)} KB`);
}
const entrada = `/dist/${path.basename(pagina.outputFiles[0].path)}`;
const estilos = css.outputFiles[0].text.trim();
console.log('css', `${(estilos.length / 1024).toFixed(0)} KB`);

const bloque = `<!-- dist:inicio -->
    <style>${estilos}</style>
    <script type="module" src="${entrada}"></script>
    <!-- dist:fin -->`;

const indice = path.join(raiz, 'index.html');
const html = fs.readFileSync(indice, 'utf8');
if (!/<!-- dist:inicio -->[\s\S]*<!-- dist:fin -->/.test(html)) throw new Error('index.html no tiene las marcas dist:inicio y dist:fin');
const salto = html.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(indice, html.replace(/<!-- dist:inicio -->[\s\S]*<!-- dist:fin -->/, () => bloque.replace(/\r?\n/g, salto)));
console.log('index.html', `${(fs.statSync(indice).size / 1024).toFixed(0)} KB`);
