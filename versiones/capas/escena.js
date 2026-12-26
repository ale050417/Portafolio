// La escena de Capas: una impresora de pórtico que recorre una fila de camas e imprime una pieza por sección.
// Las piezas son trazados de verdad (piezas.js): cada segmento que deposita el cabezal es un hilo (hilos.js),
// y avanzar la impresión es dibujar más hilos. La página (capas.js) dice en qué cama está la impresora y
// cuánto lleva cada pieza; acá se arma todo lo demás: la máquina, la luz, la cámara y lo que marca la pantalla.
//
// Hay dos versiones:
//   completa  materiales físicos con mapa de entorno, sombras y el resplandor del filamento caliente
//   liviana   sin luces ni post-procesado: matcaps, capas más gruesas y menos hilos. Es la de los teléfonos.
import * as THREE from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { gcode, gcodeCompleto, segmentoEn } from './trayectorias.js';
import { LITOFANIA, SOPORTE, litofania, logoOrbita, mate, nombre, sello } from './piezas.js';
import { LOGOS } from './logos.js';
import { geometriaDeHilos, lineasDeViaje, materialDeSombra, materialFisico, materialMatcap } from './hilos.js';
import { PASO, crearMaquina } from './maquina.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tinta = (hex) => new THREE.Color(hex);
const limitar = (valor, minimo = 0, maximo = 1) => Math.min(maximo, Math.max(minimo, valor));
const suave = (t) => t * t * (3 - 2 * t);

// (la misma tipografía de los títulos, en su archivo original: de sus contornos salen las letras impresas)
const FUENTE = 'https://cdn.jsdelivr.net/fontsource/fonts/sora@latest/latin-700-normal.ttf';
const RETRATO = '/assets/alexander-ibarra-480.webp';

// Una pieza por sección, en el orden de la página. `paleta` son los filamentos (el «tinte» de cada hilo es
// un índice acá) y `vista`, desde dónde la mira la cámara: giro y altura, en radianes.
const PIEZAS = [
    { archivo: 'alexander-ibarra.gcode', paleta: ['#ff8a2b', '#202125'], vista: [0.34, 0.74] },
    // (los tres azules del logo de Órbita y, para la base, el azul casi negro de su sitio)
    { archivo: 'orbita.gcode', paleta: ['#4f9cff', '#2f7bff', '#74bdff', '#0d1426'], vista: [0.3, 0.8] },
    // (los logos de las tres apps, cada color con su filamento: rojo, crema, azul y negro para Fadely;
    // dorado sobre negro para Hefesto 3D; blanco sobre naranja para Arduino IOT)
    { archivo: 'fadely.gcode', paleta: ['#c8372d', '#f2efe9', '#1c2f52', '#17181c'], vista: [0.22, 0.92] },
    { archivo: 'hefesto-3d.gcode', paleta: ['#d9a441', '#141418'], vista: [0.24, 0.9] },
    { archivo: 'arduino-iot.gcode', paleta: ['#f27a2a', '#f5f2ec'], vista: [0.26, 0.88] },
    // (casi de frente y de cerca: es un retrato)
    { archivo: 'retrato.gcode', paleta: ['#f1eee8'], litofania: true, vista: [0.14, 0.13] },
    { archivo: 'mate.gcode', paleta: ['#7a4a2a', '#c9ccd1'], vista: [0.5, 0.34] },
];
const COLOR_SOPORTE = '#7d8794';
// la vista «por tipo de línea» del laminador: perímetro, relleno, capa sólida y soporte
const COLOR_TIPOS = ['#ff9f43', '#d64545', '#b469e8', '#4fc27a'];

// ===== De la tipografía a las islas que se imprimen =====
// Cada isla es una letra (o una parte suelta de una letra): su contorno y sus huecos, como listas de [x, y].
//   detalle  en cuántos tramos se parte cada curva de la letra
function islasDe(fuente, texto, tamano, detalle = 5) {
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
    const caja = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    islas.forEach((isla) => isla.forEach((anillo) => anillo.forEach(([x, y]) => {
        caja.x0 = Math.min(caja.x0, x);
        caja.x1 = Math.max(caja.x1, x);
        caja.y0 = Math.min(caja.y0, y);
        caja.y1 = Math.max(caja.y1, y);
    })));
    return caja;
}

const ubicar = (islas, k, dx, dy) => islas.map((isla) => isla.map((anillo) => anillo.map(([x, y]) => [x * k + dx, y * k + dy])));

// el nombre en dos renglones, centrado en la cama (256 × 256) y de `ancho` milímetros
function islasDelNombre(fuente, ancho, detalle) {
    const renglones = [islasDe(fuente, 'Alexander', 10, detalle), islasDe(fuente, 'Ibarra', 10, detalle)];
    const cajas = renglones.map(cajaDe);
    const k = ancho / Math.max(...cajas.map((c) => c.x1 - c.x0));
    const altos = cajas.map((c) => (c.y1 - c.y0) * k);
    const separacion = 7;
    const total = altos[0] + separacion + altos[1];
    // (en la cama, Y crece hacia el fondo: el primer renglón va atrás)
    const abajo = [128 - total / 2 + altos[1] + separacion, 128 - total / 2];
    return renglones.flatMap((islas, i) => ubicar(islas, k, 128 - ((cajas[i].x0 + cajas[i].x1) / 2) * k, abajo[i] - cajas[i].y0 * k));
}

// ===== El retrato, para la litofanía: la foto y su luminancia =====
async function leerRetrato(columnas, filas) {
    const foto = new Image();
    foto.src = RETRATO;
    await foto.decode();
    // (la pieza mide 48 × 60: la misma proporción que la foto)
    const lienzo = document.createElement('canvas');
    lienzo.width = columnas * 4;
    lienzo.height = filas * 4;
    lienzo.getContext('2d').drawImage(foto, 0, 0, lienzo.width, lienzo.height);

    const chico = document.createElement('canvas');
    chico.width = columnas;
    chico.height = filas;
    const g = chico.getContext('2d', { willReadFrequently: true });
    g.drawImage(lienzo, 0, 0, columnas, filas);
    const datos = g.getImageData(0, 0, columnas, filas).data;
    const luminancia = new Float32Array(columnas * filas);
    let minimo = 1;
    let maximo = 0;
    for (let fila = 0; fila < filas; fila++) {
        for (let i = 0; i < columnas; i++) {
            const o = (fila * columnas + i) * 4;
            const luz = (0.2126 * datos[o] + 0.7152 * datos[o + 1] + 0.0722 * datos[o + 2]) / 255;
            // (la fila 0 de la pieza es la de abajo)
            luminancia[(filas - 1 - fila) * columnas + i] = luz;
            minimo = Math.min(minimo, luz);
            maximo = Math.max(maximo, luz);
        }
    }
    // todo el rango de espesores: lo más oscuro de la foto queda grueso y lo más claro, fino
    for (let i = 0; i < luminancia.length; i++) luminancia[i] = (luminancia[i] - minimo) / Math.max(0.01, maximo - minimo);

    const textura = new THREE.CanvasTexture(lienzo);
    textura.colorSpace = THREE.SRGBColorSpace;
    return { luminancia, textura };
}

// un matcap dibujado: le da volumen a los objetos de la versión liviana, que no tiene luces
function matcap(metal) {
    const lienzo = document.createElement('canvas');
    lienzo.width = lienzo.height = 256;
    const g = lienzo.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    g.beginPath();
    g.arc(128, 128, 128, 0, Math.PI * 2);
    g.clip();
    const luz = metal ? g.createLinearGradient(0, 0, 0, 256) : g.createRadialGradient(92, 78, 6, 128, 128, 144);
    (metal
        ? [[0, '#f4f4f4'], [0.22, '#a9a9a9'], [0.42, '#474747'], [0.52, '#1a1a1a'], [0.6, '#7c7c7c'], [0.76, '#dcdcdc'], [1, '#2a2a2a']]
        : [[0, '#f6f6f6'], [0.35, '#bdbdbd'], [0.7, '#6f6f6f'], [1, '#2c2c2c']]
    ).forEach(([en, tono]) => luz.addColorStop(en, tono));
    g.fillStyle = luz;
    g.fillRect(0, 0, 256, 256);
    const textura = new THREE.CanvasTexture(lienzo);
    textura.colorSpace = THREE.SRGBColorSpace;
    return textura;
}

// ===== La escena =====
export async function crearEscena({ lienzo, liviana, quieto, laboratorio, apertura }) {
    const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: liviana, powerPreference: 'high-performance', stencil: false });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // (la liviana no tiene luces: con más exposición queda pareja con la completa)
    renderer.toneMappingExposure = liviana ? 2.1 : 1.05;
    // Los avisos del compilador de la placa (en Windows, los X4122 de precisión) son ruido: solo se muestran
    // en el laboratorio. Además, sin esa revisión los materiales arrancan más rápido.
    renderer.debug.checkShaderErrors = Boolean(laboratorio);
    renderer.info.autoReset = false;
    let ratio = Math.min(devicePixelRatio, liviana ? 1.5 : 2);
    renderer.setPixelRatio(ratio);

    const scene = new THREE.Scene();
    const FONDO = 0x0a0a0b;
    scene.background = new THREE.Color(FONDO);
    scene.fog = new THREE.Fog(FONDO, 900, 2600);

    const camera = new THREE.PerspectiveCamera(30, 1, 12, 7000);

    // la boquilla: ancho de línea, altura de capa, y cuánto se subdividen las curvas
    // (en la versión completa, capas de 0,2: como una impresión de calidad, donde casi no se ven los escalones)
    const cfg = liviana
        ? { ancho: 1.0, alto: 0.55, cuerda: 2.6, ladosMax: 30, ralo: 5.6 }
        : { ancho: 0.56, alto: 0.2, cuerda: 1.0, ladosMax: 80, ralo: 3.2 };

    // ----- materiales de la máquina -----
    let mat;
    let capaMate = null;
    if (liviana) {
        capaMate = matcap(false);
        const capaMetal = matcap(true);
        const m = (color, metal = false) => new THREE.MeshMatcapMaterial({ color, matcap: metal ? capaMetal : capaMate });
        mat = {
            negroMetal: m(0x34363b, true), acero: m(0xc4c8ce, true), goma: m(0x1b1b1d), chapa: m(0x4a4338),
            rojo: m(0xc0392b), acento: m(0xff8a2b), plastico: m(0x26272b), aluminio: m(0xd4d8dd, true),
            laton: m(0xc49a45, true), tubo: m(0xe8e8e2),
        };
    } else {
        const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
        scene.environmentIntensity = 0.72;
        const m = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
        mat = {
            negroMetal: m(0x17181b, 0.42, 0.85), acero: m(0xb9bdc4, 0.28, 1), goma: m(0x0c0c0d, 0.9), chapa: m(0x33302a, 0.74, 0.25),
            rojo: m(0xc0392b, 0.5), acento: m(0xff8a2b, 0.55), plastico: m(0x131416, 0.6), aluminio: m(0xcfd3d8, 0.35, 1),
            laton: m(0xb5893a, 0.32, 1), tubo: m(0xe8e8e2, 0.35),
        };
        mat.tubo.transparent = true;
        mat.tubo.opacity = 0.6;
    }
    mat.testigo = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

    const maquina = crearMaquina(mat, { camas: PIEZAS.length, detalle: !liviana });
    scene.add(maquina.grupo);

    // el piso del taller, apenas visible
    const piso = new THREE.Mesh(
        new THREE.PlaneGeometry(9000, 9000),
        liviana ? new THREE.MeshBasicMaterial({ color: 0x070708 }) : new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.9 }),
    );
    piso.rotation.x = -Math.PI / 2;
    piso.position.set(0, -42.2, PASO * 3);
    piso.receiveShadow = true;
    scene.add(piso);

    // ----- luces (versión completa) -----
    let sol = null;
    if (!liviana) {
        sol = new THREE.DirectionalLight(0xfff1e0, 2.0);
        sol.castShadow = true;
        sol.shadow.mapSize.set(2048, 2048);
        const s = sol.shadow.camera;
        s.left = s.bottom = -300;
        s.right = s.top = 300;
        s.near = 100;
        s.far = 1900;
        sol.shadow.bias = -0.0004;
        sol.shadow.normalBias = 0.6;
        scene.add(sol, sol.target);
        // un contraluz frío desde atrás, que recorta la pieza y el cabezal contra el fondo
        const contraluz = new THREE.DirectionalLight(0x9fc0ff, 1.3);
        contraluz.position.set(420, 300, -520);
        scene.add(contraluz);
        renderer.shadowMap.enabled = true;
    }

    // ===== Las piezas =====
    const compartidos = { uVista: { value: 0 }, uTipos: { value: COLOR_TIPOS.map(tinta) } };
    const piezas = PIEZAS.map((datos, i) => ({
        ...datos,
        i,
        trazado: null,
        malla: null,
        viajes: null,
        mm: -1,
        uniforms: {
            uL: { value: 0 },
            uHilo: { value: new THREE.Vector2(cfg.ancho, cfg.alto) },
            uPaleta: { value: Array.from({ length: 8 }, (_, k) => tinta(k === SOPORTE ? COLOR_SOPORTE : datos.paleta[k] || datos.paleta[0])) },
            uFrio: { value: 14 },
            uCalor: { value: 0 },
            // los soportes: 1 mientras se imprime; al terminar la pieza se retiran (bajan a 0)
            uSoporte: { value: 1 },
            ...compartidos,
        },
    }));
    let verViajes = false;

    function montar(pieza, trazado) {
        pieza.trazado = trazado;
        // a qué altura del recorrido empieza cada capa (para el deslizador de capas)
        pieza.inicios = new Float64Array(trazado.capas.length + 1).fill(trazado.largo);
        for (let s = trazado.n - 1; s >= 0; s--) pieza.inicios[trazado.capaDe[s]] = trazado.acumulado[s];

        const geometria = geometriaDeHilos(trazado, !liviana);
        const l = trazado.limites;
        const centro = V((l.x0 + l.x1) / 2 - 128, l.z1 / 2, 128 - (l.y0 + l.y1) / 2);
        const radio = Math.hypot(l.x1 - l.x0, l.y1 - l.y0, l.z1) / 2;
        geometria.boundingSphere = new THREE.Sphere(centro, radio + 4);
        pieza.centro = centro;
        pieza.radio = radio;
        pieza.alto = l.z1;

        const opciones = { litofania: Boolean(pieza.litofania), franjas: Boolean(pieza.franjas) };
        const material = liviana ? materialMatcap(pieza.uniforms, capaMate, opciones) : materialFisico(pieza.uniforms, opciones);
        const malla = new THREE.Mesh(geometria, material);
        malla.position.z = pieza.i * PASO;
        if (!liviana) {
            malla.castShadow = malla.receiveShadow = true;
            malla.customDepthMaterial = materialDeSombra(pieza.uniforms);
        }
        scene.add(malla);
        pieza.malla = malla;
        pieza.mm = -1;
    }

    // la tipografía y el retrato se piden ya; las piezas se arman de a una, sin trabar la página
    const fuente = new TTFLoader().loadAsync(FUENTE).then((json) => new Font(json));
    const columnas = liviana ? 56 : 96;
    const filas = Math.round(60 / cfg.alto);
    const retrato = leerRetrato(columnas, filas);
    const respiro = () => new Promise((listo) => setTimeout(listo, 0));

    const RECETAS = [
        async () => nombre(cfg, { islas: islasDelNombre(await fuente, liviana ? 132 : 150, liviana ? 2 : 5) }),
        () => logoOrbita(cfg),
        () => sello(cfg, LOGOS.fadely, { lado: 74 }),
        () => sello(cfg, LOGOS.hefesto, { lado: 92 }),
        () => sello(cfg, LOGOS.arduino, { lado: 66 }),
        async () => {
            const { luminancia, textura } = await retrato;
            const pieza = piezas[5];
            const desde = Math.max(3, Math.round(LITOFANIA.pie / cfg.alto)) * cfg.alto;
            Object.assign(pieza.uniforms, {
                uFoto: { value: textura },
                uCaja: { value: new THREE.Vector4(-LITOFANIA.ancho / 2, desde, LITOFANIA.ancho, filas * cfg.alto) },
                uMarco: { value: new THREE.Vector2(1.2 / columnas, 3.2 / filas) },
                uLuz: { value: 0 },
            });
            return litofania(cfg, { luminancia, columnas, filas });
        },
        () => mate(cfg),
    ];

    async function armar(i) {
        try {
            montar(piezas[i], await RECETAS[i]());
        } catch (error) {
            console.warn(`No se pudo armar la pieza ${i}:`, error);
        }
    }

    // la primera, antes de mostrar nada; las demás, enseguida y en orden
    await armar(0);
    (async () => {
        for (let i = 1; i < piezas.length; i++) {
            await respiro();
            await armar(i);
        }
    })();

    // La luz de la litofanía: una pantalla de luz que no está mientras la pieza se imprime (el cabezal necesita
    // ese lugar). Cuando la impresión termina y el cabezal se corre, entra deslizándose desde el fondo de la
    // cama, se para detrás de la pieza y recién ahí se enciende.
    const luzTrasera = new THREE.Group();
    const panel = new THREE.Mesh(
        new THREE.BoxGeometry(50, 62, 2.4),
        new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }),
    );
    panel.position.set(0, 36, -9);
    const marcoPanel = new THREE.Mesh(new THREE.BoxGeometry(53, 65, 3.2), mat.plastico);
    marcoPanel.position.set(0, 36, -10);
    // (su pie, para que se lea como un objeto apoyado en la cama)
    const piePanel = new THREE.Mesh(new THREE.BoxGeometry(36, 3, 18), mat.plastico);
    piePanel.position.set(0, 1.5, -13);
    luzTrasera.add(marcoPanel, panel, piePanel);
    luzTrasera.position.z = 5 * PASO;
    luzTrasera.visible = false;
    scene.add(luzTrasera);
    const luzPanel = tinta(0xffe2bd);
    const RECORRIDO_LUZ = 150;

    // ===== Post-procesado (versión completa): el resplandor del filamento caliente y de la litofanía =====
    let composer = null;
    if (!liviana) {
        const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
            import('three/addons/postprocessing/EffectComposer.js'),
            import('three/addons/postprocessing/RenderPass.js'),
            import('three/addons/postprocessing/UnrealBloomPass.js'),
            import('three/addons/postprocessing/OutputPass.js'),
        ]);
        composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
        composer.addPass(new RenderPass(scene, camera));
        composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.12, 0.45, 1.2));
        composer.addPass(new OutputPass());
    }

    // ===== Estado =====
    let parada = 0;
    let avances = PIEZAS.map((_, i) => (i ? 0 : 1));
    // el nombre se imprime solo al abrir (la apertura); después lo maneja el deslizador de capas
    const inicio = { avance: apertura ? 0 : 1, reloj: 0, activa: Boolean(apertura) };
    const DURACION_APERTURA = 7;

    const cabezal = { x: 0, y: 60, z: -40, cama: 0, listo: false };
    const trabajo = { quieto: 9, calor: 0, fase: 'calentando', indice: 0, linea: '', lineaDe: -1 };
    const zona = { x: 0, y: 0, w: 1, h: 1 };
    const tamano = new THREE.Vector2();
    const cam = { centro: V(), radio: 60, giro: 0.5, altura: 0.4, macro: 0, listo: false, arrastre: V(), puntero: V(), punteroSuave: V() };
    let tiempo = 0;
    let luzLito = 0;
    // cuánto entró la pantalla de luz de la litofanía (0: guardada al fondo; 1: en su lugar)
    let llegaLuz = 0;

    // hasta dónde pide la página que esté impresa una pieza, y cuánto lleva impreso de verdad
    const avanceDe = (i) => (i === 0 ? inicio.avance : limitar(avances[i] ?? 0));
    const impresoDe = (i) => (piezas[i].trazado && piezas[i].mm > 0 ? limitar(piezas[i].mm / piezas[i].trazado.largo) : 0);

    function medir() {
        const w = lienzo.clientWidth || innerWidth;
        const h = lienzo.clientHeight || innerHeight;
        if (w === tamano.x && h === tamano.y) return;
        tamano.set(w, h);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        if (composer) {
            composer.setPixelRatio(ratio);
            composer.setSize(w, h);
        }
    }

    // ----- la impresión: cuánto hilo se ve de cada pieza -----
    // El scroll dice hasta qué altura tiene que estar impresa cada pieza (todas las capas valen lo mismo, así
    // crece pareja, como en un timelapse). La impresión no salta hasta ahí: avanza a su ritmo hasta alcanzarla,
    // y una pieza entera nunca sale en menos de unos segundos. Por eso siempre se ve al cabezal trabajando.
    const TIEMPO_DE_PIEZA = 3.1;

    function milimetros(pieza, avance) {
        const t = pieza.trazado;
        const capas = t.capas.length;
        if (avance <= 0) return 0;
        if (avance >= 1) return t.largo;
        const f = avance * capas;
        const k = Math.floor(f);
        const desde = pieza.inicios[k];
        const hasta = k + 1 < capas ? pieza.inicios[k + 1] : t.largo;
        return desde + (hasta - desde) * (f - k);
    }

    function imprimir(dt) {
        let movio = false;
        piezas.forEach((pieza) => {
            if (!pieza.trazado) return;
            const t = pieza.trazado;
            const quiere = milimetros(pieza, avanceDe(pieza.i));
            // las piezas que no se ven se ponen al día de una; las demás avanzan (o retroceden) a su ritmo
            const lejos = Math.abs(pieza.i * PASO - cabezal.cama) > 1.6 * PASO;
            let mm = quiere;
            if (!quieto && !lejos && pieza.mm >= 0) {
                const paso = (t.largo / TIEMPO_DE_PIEZA) * dt;
                mm = pieza.mm + Math.max(-paso * 2.5, Math.min(paso, quiere - pieza.mm));
            }
            if (Math.abs(mm - pieza.mm) > 1e-3) {
                if (pieza.i === parada && pieza.mm >= 0 && mm > pieza.mm) movio = true;
                pieza.mm = mm;
                pieza.uniforms.uL.value = mm;
                pieza.indice = mm > 0 ? segmentoEn(t, mm) : 0;
                pieza.malla.geometry.instanceCount = mm > 0 ? Math.min(t.n, pieza.indice + 1) : 0;
            }
            // con la pieza terminada se retiran los soportes; si se vuelve atrás, reaparecen
            const lista = pieza.mm >= t.largo - 1e-3;
            pieza.reposo = lista ? (pieza.reposo || 0) + dt : 0;
            const soporte = lista && pieza.reposo > 0.7 ? 0 : 1;
            const ahora = pieza.uniforms.uSoporte.value;
            const cambio = quieto || lejos ? 1 : dt / 0.9;
            pieza.uniforms.uSoporte.value = soporte > ahora ? Math.min(1, ahora + cambio * 3) : Math.max(0, ahora - cambio);
        });
        trabajo.quieto = movio ? 0 : trabajo.quieto + dt;
        // el hilo recién salido se ve apenas más tibio que el resto (no brilla: es plástico, no metal al rojo)
        const imprime = trabajo.quieto < 0.3;
        trabajo.calor += ((imprime ? 0.24 : 0) - trabajo.calor) * (1 - Math.exp(-dt / (imprime ? 0.12 : 0.6)));
        piezas.forEach((pieza) => {
            pieza.uniforms.uCalor.value = pieza.i === parada ? trabajo.calor : 0;
        });
    }

    // ----- el cabezal: sigue la punta del hilo; si no hay nada que imprimir, espera arriba de la cama -----
    const _punta = V();
    function moverCabezal(dt) {
        const pieza = piezas[parada];
        const avance = impresoDe(parada);
        const camaZ = parada * PASO;
        if (pieza.trazado && avance > 0 && avance < 1) {
            const t = pieza.trazado;
            const s = pieza.indice;
            const largo = Math.max(1e-4, t.acumulado[s + 1] - t.acumulado[s]);
            const u = limitar((pieza.mm - t.acumulado[s]) / largo);
            const o = s * 3;
            _punta.set(
                t.a[o] + (t.b[o] - t.a[o]) * u - 128,
                t.a[o + 2] + (t.b[o + 2] - t.a[o + 2]) * u,
                128 - (t.a[o + 1] + (t.b[o + 1] - t.a[o + 1]) * u),
            );
        } else {
            // en espera: arriba y atrás (antes de empezar, sobre el origen; al terminar, despejando la pieza)
            _punta.set(avance >= 1 ? -70 : 0, (pieza.alto || 20) + (avance >= 1 ? 34 : 26), avance >= 1 ? -96 : -30);
        }
        const k = (tau) => (quieto || !cabezal.listo ? 1 : 1 - Math.exp(-dt / tau));
        // (la impresión va en cámara rápida: el cabezal sigue la zona de trabajo, no cada hilo)
        const rapido = trabajo.quieto < 0.3 ? 0.11 : 0.22;
        cabezal.x += (_punta.x - cabezal.x) * k(rapido);
        cabezal.y += (_punta.y - cabezal.y) * k(rapido);
        cabezal.z += (_punta.z - cabezal.z) * k(rapido);
        // el pórtico entero corre de una cama a la otra, más despacio
        cabezal.cama += (camaZ - cabezal.cama) * k(0.34);
        cabezal.listo = true;
        maquina.mover(cabezal.x, cabezal.y, cabezal.cama + cabezal.z);
        maquina.rotor.rotation.z += dt * (8 + 34 * trabajo.calor);

        // en qué anda la impresora
        const enViaje = Math.abs(camaZ - cabezal.cama) > 9;
        trabajo.fase = !pieza.trazado ? 'calentando'
            : enViaje ? 'cinta'
                : avance >= 0.999 ? 'lista'
                    : avance <= 0 ? 'calentando'
                        : trabajo.quieto < 0.5 ? 'imprimiendo' : 'pausa';
        const color = { imprimiendo: 0xff8a2b, lista: 0x74cf93, pausa: 0xf2efe9, cinta: 0x6ea4ff, calentando: 0xff5a36 }[trabajo.fase];
        mat.testigo.color.set(color).multiplyScalar(liviana ? 1 : 2.2);
    }

    // ----- la cámara: encuadra la pieza de la parada en la zona que el contenido deja libre -----
    const _centro = V();
    const _pos = V();
    function encuadrar(dt) {
        const pieza = piezas[parada];
        const k = (tau) => (quieto || !cam.listo ? 1 : 1 - Math.exp(-dt / tau));
        const avance = impresoDe(parada);
        // mientras imprime, la cámara baja y se acerca a la capa en curso, casi de frente: es desde donde se
        // ve la boquilla. Con la pieza terminada (el cabezal se corre) se aleja para mostrarla entera.
        const macro = pieza.trazado && avance > 0 && avance < 1 ? 1 : 0;
        cam.macro += (macro - cam.macro) * k(0.7);
        const m = suave(cam.macro);
        const entera = Math.max(34, pieza.radio || 50);
        const radio = entera * (1 - 0.3 * m);
        _centro.set(0, 6, parada * PASO);
        if (pieza.centro) {
            const capa = pieza.trazado.capas[pieza.trazado.capaDe[pieza.indice || 0]] || 0;
            const alto = Math.max(6, pieza.centro.y * 0.9);
            _centro.set(pieza.centro.x, alto + (Math.max(4, capa) - alto) * m, parada * PASO + pieza.centro.z);
        }
        cam.centro.lerp(_centro, k(0.42));
        cam.radio += (radio - cam.radio) * k(0.5);
        cam.giro += (pieza.vista[0] - 0.12 * m - cam.giro) * k(0.6);
        cam.altura += (pieza.vista[1] + (0.34 - pieza.vista[1]) * m * 0.8 - cam.altura) * k(0.6);
        cam.punteroSuave.lerp(cam.puntero, k(0.25));

        // un vaivén lento, para que la escena nunca quede clavada
        const vaiven = quieto ? 0 : Math.sin(tiempo * 0.32) * 0.07;
        const giro = cam.giro + cam.arrastre.x + cam.punteroSuave.x * 0.1 + vaiven;
        const altura = limitar(cam.altura + cam.arrastre.y - cam.punteroSuave.y * 0.06, 0.08, 1.35);

        // la distancia justa para que la pieza (y algo del cabezal) entre en la zona libre
        const w = tamano.x;
        const h = tamano.y;
        const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const medio = Math.min(tanV * (zona.h / h), tanV * camera.aspect * (zona.w / w));
        const distancia = (cam.radio * 1.2 + 14) / Math.sin(Math.atan(medio));

        _pos.set(Math.sin(giro) * Math.cos(altura), Math.sin(altura), Math.cos(giro) * Math.cos(altura)).multiplyScalar(distancia).add(cam.centro);
        camera.position.copy(_pos);
        camera.lookAt(cam.centro);
        // (el centro de la imagen se corre al centro de la zona libre)
        camera.setViewOffset(w, h, w / 2 - (zona.x + zona.w / 2), h / 2 - (zona.y + zona.h / 2), w, h);
        cam.listo = true;

        if (sol) {
            sol.target.position.set(0, 0, cam.centro.z);
            sol.position.set(-260, 620, cam.centro.z + 380);
        }
    }

    // ===== Si el equipo no llega a dibujarla fluida, se apaga lo más caro, de a un escalón =====
    const medida = { suma: 0, cuadros: 0, espera: 5, escalon: 0 };
    function vigilar(dt) {
        if (medida.espera > 0) {
            medida.espera -= dt;
            return;
        }
        medida.suma += dt;
        medida.cuadros += 1;
        if (medida.cuadros < 90) return;
        const fps = medida.cuadros / medida.suma;
        medida.suma = 0;
        medida.cuadros = 0;
        if (fps >= 40 || medida.escalon >= 3) return;
        medida.escalon += 1;
        medida.espera = 2.5;
        if (medida.escalon === 1 && sol) {
            // sin sombras (son una pasada entera más de todos los hilos)
            sol.castShadow = false;
            renderer.shadowMap.enabled = false;
        } else if (medida.escalon === 2) {
            ratio = Math.min(ratio, 1);
            renderer.setPixelRatio(ratio);
            tamano.set(0, 0);
        } else if (medida.escalon === 3) {
            composer = null;
        }
    }

    function cuadro(ahora, dt) {
        tiempo += dt;
        medir();
        vigilar(dt);

        // la apertura: la impresora arranca sola con el nombre
        if (inicio.activa) {
            inicio.reloj += dt;
            const t = limitar((inicio.reloj - 0.5) / DURACION_APERTURA);
            inicio.avance = t * t * (3 - 2 * t);
            if (t >= 1) inicio.activa = false;
        }

        imprimir(dt);
        moverCabezal(dt);

        // la litofanía: primero se imprime; con la pieza terminada y el cabezal ya corrido llega la pantalla de
        // luz, y cuando está en su lugar se enciende. Si se vuelve atrás, se apaga y se retira.
        const lito = piezas[5];
        if (lito.uniforms.uLuz) {
            const terminada = impresoDe(5) >= 0.999 && (lito.reposo || 0) > 1.1;
            const lejos = Math.abs(5 * PASO - cabezal.cama) > 1.6 * PASO;
            const paso = quieto || lejos ? 1 : dt / (terminada ? 1.2 : 0.45);
            llegaLuz = limitar(llegaLuz + (terminada ? paso : -paso));
            luzTrasera.visible = llegaLuz > 0.001;
            luzTrasera.position.z = 5 * PASO - (1 - suave(llegaLuz)) * RECORRIDO_LUZ;
            const quiere = llegaLuz >= 0.999 ? 1 : 0;
            luzLito += (quiere - luzLito) * (quieto || lejos ? 1 : 1 - Math.exp(-dt / (quiere ? 0.7 : 0.18)));
            lito.uniforms.uLuz.value = suave(luzLito);
            panel.material.color.copy(luzPanel).multiplyScalar(suave(luzLito) * 0.9);
        }

        // solo se dibujan las piezas cercanas a la cama actual: las de más lejos no se llegan a ver
        const alcance = 1;
        piezas.forEach((pieza) => {
            if (pieza.malla) pieza.malla.visible = Math.abs(pieza.i * PASO - cabezal.cama) < (alcance + 0.5) * PASO;
            if (pieza.viajes) pieza.viajes.visible = verViajes && pieza.i === parada;
        });
        if (verViajes && piezas[parada].trazado && !piezas[parada].viajes) {
            const pieza = piezas[parada];
            pieza.viajes = lineasDeViaje(pieza.trazado, pieza.uniforms);
            pieza.viajes.position.z = pieza.i * PASO;
            scene.add(pieza.viajes);
        }

        encuadrar(dt);
        renderer.info.reset();
        if (composer) composer.render(dt);
        else renderer.render(scene, camera);
    }

    // lo que marca la pantalla de la impresora: todo sale del trazado
    function lectura() {
        const pieza = piezas[parada];
        const t = pieza.trazado;
        if (!t) return { pieza: parada, nombre: pieza.archivo, capas: 0, fase: 'calentando', avance: 0, capa: 0, filamento: 0, segundos: 0, temperatura: 215, cama: 60, gcode: 'M109 S215' };
        const parte = t.largo ? limitar(pieza.mm / t.largo) : 0;
        const s = pieza.indice || 0;
        if (trabajo.lineaDe !== parada * 1e6 + s) {
            trabajo.lineaDe = parada * 1e6 + s;
            const lineas = parte <= 0 ? ['G28'] : parte >= 1 ? ['M104 S0', 'M84'] : gcode(t, s);
            trabajo.linea = lineas[lineas.length - 1];
        }
        return {
            pieza: parada,
            nombre: pieza.archivo,
            capas: t.capas.length,
            fase: trabajo.fase,
            avance: parte,
            capa: parte <= 0 ? 0 : parte >= 1 ? t.capas.length : t.capaDe[s] + 1,
            filamento: (t.filamento / 1000) * parte,
            segundos: t.segundos * parte,
            temperatura: 215 + Math.sin(tiempo * 1.7) * 0.8,
            cama: 60,
            gcode: trabajo.linea,
        };
    }

    medir();

    return {
        cuadro,
        lectura,
        fijar(cual, lista) {
            parada = limitar(cual, 0, piezas.length - 1);
            avances = lista;
        },
        // qué avance corresponde a tener impresas `capa` capas de una pieza
        avanceDeCapa(i, capa) {
            const pieza = piezas[i];
            if (!pieza?.trazado) return 0;
            const n = pieza.trazado.capas.length;
            return limitar(capa / n);
        },
        fijarNombre(avance) {
            inicio.activa = false;
            inicio.avance = limitar(avance);
        },
        vista(porTipo) {
            compartidos.uVista.value = porTipo ? 1 : 0;
        },
        viajes(ver) {
            verViajes = Boolean(ver);
        },
        zona(caja) {
            Object.assign(zona, caja);
        },
        girar(dx, dy) {
            cam.arrastre.x = limitar(cam.arrastre.x - dx * 0.006, -1.7, 1.7);
            cam.arrastre.y = limitar(cam.arrastre.y + dy * 0.004, -0.5, 0.9);
        },
        puntero(x, y) {
            cam.puntero.set(x, y, 0);
        },
        saltear() {
            if (!inicio.activa) return;
            inicio.activa = false;
            inicio.avance = 1;
        },
        lab: {
            stats: () => ({
                calidad: liviana ? 'liviana' : 'completa',
                drawCalls: renderer.info.render.calls,
                triangulos: renderer.info.render.triangles,
                hilos: piezas.map((pieza) => pieza.trazado?.n ?? null),
                fase: trabajo.fase,
                escalon: medida.escalon,
            }),
            piezas,
            gcode: (i) => gcodeCompleto(piezas[i].trazado, piezas[i].archivo),
            interno: { renderer, scene, camera, cam, maquina },
        },
    };
}
