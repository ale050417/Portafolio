// Taller 3D: la escena del portafolio. three.js llega por CDN (ver el importmap en index.html).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const canvas = document.getElementById('scene');
// cuánto tarda cada etapa de la carga, en milisegundos (se consulta con taller.stats())
const timing = {};
const clock = (name, since) => { timing[name] = Math.round(performance.now() - since); };
const born = performance.now();
// avisa a la pantalla de carga hasta dónde se llegó (de 0 a 1)
const stage = (reached) => dispatchEvent(new CustomEvent('taller:progress', { detail: reached }));

// La escena se arma por tramos y cede el control cada tanto: así la página sigue respondiendo
// (se puede leer y deslizar) aunque el equipo sea lento.
let slice = performance.now();

async function breathe() {
    if (performance.now() - slice < 40) return;
    await new Promise((done) => { setTimeout(done); });
    slice = performance.now();
}

// (banco de pruebas: ?lab=quieto se porta como si el sistema pidiera menos movimiento)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).get('lab') === 'quieto';
const touch = matchMedia('(pointer: coarse)').matches;
// ?calidad=baja o ?calidad=alta fuerza una versión, para probar
const forced = new URLSearchParams(location.search).get('calidad');
// (banco de pruebas) ?lab=frio compila los programas como en una primera visita, sin lo que el navegador guardó
if (new URLSearchParams(location.search).get('lab') === 'frio') THREE.ShaderChunk.common = `// ${Math.random()}\n${THREE.ShaderChunk.common}`;

// Hay dos versiones de la misma escena. La liviana es la de teléfonos y tablets: sin espejo, sombras ni
// posprocesado, con la luz ya pintada en los vértices y casi todo el taller unido en un par de mallas.
let lite = forced ? forced === 'baja' : touch || Math.min(window.screen.width, window.screen.height) < 600;

// los extras de la versión completa se cargan aparte, así el teléfono ni los descarga
let EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, Reflector, RoomEnvironment;
if (!lite) {
    try {
        [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { ShaderPass }, { Reflector }, { RoomEnvironment }] = await Promise.all([
            import('three/addons/postprocessing/EffectComposer.js'),
            import('three/addons/postprocessing/RenderPass.js'),
            import('three/addons/postprocessing/UnrealBloomPass.js'),
            import('three/addons/postprocessing/ShaderPass.js'),
            import('three/addons/objects/Reflector.js'),
            import('three/addons/environments/RoomEnvironment.js'),
        ]);
    } catch (_) {
        lite = true;
    }
}

const C = {
    bg: 0x04060a, wall: 0x0d131b, trim: 0x17212d, floor: 0x0a0f16,
    metal: 0x1b2430, steel: 0x3a4757, white: 0xdfe7ee, dark: 0x0b0f14,
    teal: 0x4fc6ce, tealDeep: 0x0e7c86, blue: 0x4c8dff, orange: 0xff8a2b,
    red: 0xff4d5a, gold: 0xe6b04a, violet: 0x9b6bff, green: 0x35c98a,
};

// ===== Recorrido: dónde se para la cámara en cada sección =====
// shift corre la escena dentro de la pantalla (derecha y abajo en positivo) para dejarle lugar al panel de texto;
// tall ajusta la parada en pantallas verticales: cuánto se aleja la cámara y cuánto sube el objeto;
// drone es dónde se queda el dron en esa parada, beam adónde apunta su foco (si falta, a lo mismo que mira
// la cámara) y tint de qué color alumbra. Donde no hay drone, el dron patrulla el taller.
const STATIONS = [
    { id: 'inicio', pos: [19.1, 10.7, 19.5], look: [-0.2, 1.9, -0.4], shift: [0.17, 0.03] },
    { id: 'orbita', pos: [1.7, 4.3, 5.0], look: [-2.3, 3.75, -5.5], shift: [0.2, 0.02], tall: [1.2, -0.17], drone: [1.2, 5.6, -2.4], beam: [-0.75, 2.1, -5.05], tint: 0x8db7ff },
    { id: 'fadely', pos: [0.9, 2.9, 8.7], look: [-4.3, 2.3, 3.9], shift: [-0.2, 0], drone: [-5.2, 5.3, 4.9], tint: 0xff9a8c },
    { id: 'hefesto', pos: [2.6, 4.4, 4.5], look: [-5.7, 3.25, -1.2], shift: [0.2, 0], drone: [-4.4, 5.9, -3.5], tint: 0xffd27a },
    // (acá la mesa ya tiene su propia luz, la llama: el dron espera arriba, con el foco apagado)
    { id: 'arduino', pos: [8.3, 4.1, 8.5], look: [3.7, 1.6, 3.4], shift: [-0.2, 0], drone: [0.5, 6.6, -3.2], tint: 0x000000 },
    { id: 'sobre-mi', pos: [10.9, 4.5, 5.6], look: [2.9, 1.9, -1.3], shift: [0.27, 0], tall: [1.75, -0.31], drone: [4.2, 6.2, 0.4], tint: 0x9cecf2 },
    { id: 'contacto', pos: [13.3, 15.4, 19.1], look: [-0.5, 1.0, -0.5], shift: [-0.16, 0] },
];

// ---------- utilidades ----------
const shared = new Map();

function once(key, make) {
    if (!shared.has(key)) shared.set(key, make());
    return shared.get(key);
}

// Los materiales iguales se comparten: al final casi todo el taller se une en un par de mallas (ver optimize),
// y lo que queda suelto le da menos trabajo al procesador en cada cuadro.
function std(color, roughness = 0.7, metalness = 0, extra) {
    if (!lite) {
        if (extra) return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
        return once(`std${color}/${roughness}/${metalness}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness }));
    }
    // Versión liviana: sombreado simple y un solo material por color. Los metales van más oscuros:
    // sin reflejos que los expliquen quedarían claros de más.
    const tone = new THREE.Color(color).multiplyScalar(1 - 0.45 * metalness);
    if (extra) return new THREE.MeshLambertMaterial({ ...extra, color: tone });
    return once(`lit${color}/${metalness}`, () => new THREE.MeshLambertMaterial({ color: tone }));
}

function glow(color, intensity = 2.2) {
    if (!lite) return once(`glow${color}/${intensity}`, () => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }));
    // sin posprocesado no hay halo: queda el color encendido, más vivo cuanto más fuerte era la luz
    return once(`glow${color}/${intensity}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(clamp(1.1 + intensity * 0.14, 1.2, 1.7)) }));
}

// en la versión liviana las formas llevan muchos menos triángulos
const detail = (n) => (lite ? Math.max(8, Math.round(n * 0.45)) : n);

function box(w, h, d, material, r = 0.04) {
    const radius = Math.max(Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001), 0.001);
    // el borde lleva más o menos tramos según cuánto se note: las piezas bien redondeadas, más
    if (!lite) return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, r >= 0.1 ? 4 : r >= 0.03 ? 2 : 1, radius), material);
    // en la versión liviana solo las piezas bien redondeadas (el brazo, el robot) conservan el borde curvo
    if (r >= 0.1) return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, radius), material);
    // la luz se pinta por vértice: las caras grandes van partidas en tramos para que el degradé salga parejo
    const cuts = (n) => (material.isMeshBasicMaterial ? 1 : clamp(Math.round(n / 0.55), 1, 24));
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d, cuts(w), cuts(h), cuts(d)), material);
}

function cyl(rTop, rBottom, h, material, seg = 32) {
    return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, detail(seg)), material);
}

function ball(r, material, seg = 24) {
    return new THREE.Mesh(new THREE.SphereGeometry(r, detail(seg), Math.max(6, Math.round(detail(seg) * 0.7))), material);
}

// los aros finos se engrosan en el teléfono, donde un tubo de un píxel parpadea
function torus(r, tube, material, radial = 8, tubular = 48) {
    return new THREE.Mesh(new THREE.TorusGeometry(r, lite && tube < 0.05 ? tube * 1.35 : tube, lite ? 6 : radial, detail(tubular)), material);
}

// Luz puntual. En la versión liviana no ilumina en vivo: queda anotada, y su luz se pinta una sola vez
// sobre todo lo que no se mueve (ver paint).
const painted = [];

function pointLight(color, intensity, distance) {
    if (!lite) return new THREE.PointLight(color, intensity, distance, 2);
    const mark = new THREE.Object3D();
    painted.push({ mark, color: new THREE.Color(color).multiplyScalar(intensity), distance });
    return mark;
}

function at(obj, x, y, z) {
    obj.position.set(x, y, z);
    return obj;
}

function group(x = 0, y = 0, z = 0) {
    return at(new THREE.Group(), x, y, z);
}

// haz de luz: un cono que se suma sobre lo que tiene detrás (la lámpara, el holograma)
function beam(color, radius, height, opacity) {
    return new THREE.Mesh(new THREE.ConeGeometry(radius, height, detail(28), 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
}

// algo que arde o brilla sin cuerpo (la llama): se suma sobre el fondo, así se ve lo que tiene adentro
function ember(color, strength) {
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(lite ? 1 : strength), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
}

// bobina de filamento: el filamento enrollado entre dos aros, con el buje al medio (el eje va a lo ancho)
function spool(color, radius = 0.3, width = 0.2) {
    const g = group();
    const dark = std(0x161c24, 0.5, 0.2);
    const across = (mesh) => {
        mesh.rotation.z = Math.PI / 2;
        return mesh;
    };
    g.add(across(cyl(radius * 0.86, radius * 0.86, width * 0.82, std(color, 0.55, 0.1), 28)));
    g.add(across(cyl(radius * 0.46, radius * 0.46, width, dark, 20)), across(cyl(radius * 0.17, radius * 0.17, width + 0.04, M.steel, 12)));
    [-1, 1].forEach((side) => {
        const rim = at(torus(radius * 0.95, 0.02, dark, 8, 36), side * width / 2, 0, 0);
        rim.rotation.y = Math.PI / 2;
        g.add(rim);
    });
    // la etiqueta del rollo
    g.add(at(box(0.012, radius * 0.3, radius * 0.24, M.white, 0.004), width * 0.41 + 0.008, radius * 0.66, 0));
    return g;
}

// lo que lleva texto se dibuja al final, con la tipografía ya cargada (ver buildSigns)
const typed = [];

const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);

// ---------- texturas dibujadas ----------
// rectángulo de esquinas redondeadas (recto en los navegadores que todavía no lo traen)
function rounded(g, x, y, w, h, r) {
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
}

function canvasTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = lite ? 2 : 8;
    return texture;
}

// ----- en la versión liviana, la luz y la sombra van pintadas en vez de calcularse -----
// mancha redonda y difusa: sirve de resplandor
function spotTexture() {
    return once('spot', () => canvasTexture(64, 64, (g, w) => {
        const grad = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.45, 'rgba(255,255,255,.4)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, w);
    }));
}

// resplandor que acompaña a algo encendido: hace las veces del brillo del posprocesado y, como él,
// se suma por encima de lo que tenga delante
function halo(color, size, opacity = 0.55) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: spotTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    sprite.scale.setScalar(size);
    return sprite;
}

// sombras blandas bajo los muebles: zonas del piso que se pintan más oscuras
const shades = [];

function shade(x, z, w, d) {
    shades.push({ x, z, w, d });
}

// La luz que se pinta en la versión liviana: cielo, sol y cuánto se refuerzan las luces de color
// (sin brillos ni reflejos hace falta un poco más de luz para que el taller se lea igual).
const BAKE = { sky: 0x9bbcff, ground: 0x0a0c10, ambient: 1.1, sun: 0xcfe0ff, power: 1.5, from: [9, 15, 11], lamps: 1.8, sheen: 0.012 };

// cartel de neón: texto con halo, opcionalmente dentro de un marco
function neonSign(text, height, { color = '#4fc6ce', weight = 600, size = 150, spacing = 0, italic = false, frame = false, family = 'Sora' } = {}) {
    if (lite) {
        // la mitad de resolución: un cuarto de la memoria
        size *= 0.5;
        spacing *= 0.5;
    }
    const font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}, sans-serif`;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    probe.letterSpacing = `${spacing}px`;
    // sin posprocesado, el resplandor del tubo va pintado: necesita más margen alrededor
    const bleed = lite ? size * 0.5 : 0;
    const pad = (frame ? size * 0.7 : size * 0.45) + bleed;
    const w = Math.ceil(probe.measureText(text).width + pad * 2);
    const h = Math.ceil(size * 1.3 + pad * 2);

    const texture = canvasTexture(w, h, (g) => {
        g.font = font;
        g.letterSpacing = `${spacing}px`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.shadowColor = color;

        if (frame) {
            g.shadowBlur = size * 0.3;
            g.strokeStyle = color;
            g.lineWidth = size * (lite ? 0.095 : 0.07);
            g.beginPath();
            rounded(g, size * 0.28 + bleed, size * 0.28 + bleed, w - size * 0.56 - bleed * 2, h - size * 0.56 - bleed * 2, size * 0.42);
            g.stroke();
        }

        g.fillStyle = color;
        if (lite) {
            // el halo ancho y el grosor que en la versión completa pone el posprocesado
            g.strokeStyle = color;
            g.lineWidth = size * 0.075;
            g.shadowBlur = size * 0.6;
            g.strokeText(text, w / 2, h / 2 + size * 0.04);
            g.shadowBlur = size * 0.2;
            g.fillText(text, w / 2, h / 2 + size * 0.04);
        } else {
            g.shadowBlur = size * 0.36;
            g.fillText(text, w / 2, h / 2 + size * 0.04);
            g.shadowBlur = size * 0.12;
            g.fillText(text, w / 2, h / 2 + size * 0.04);
        }
        // núcleo casi blanco, como un tubo encendido
        g.shadowBlur = 0;
        g.globalAlpha = lite ? 0.9 : 0.72;
        g.fillStyle = '#ffffff';
        g.fillText(text, w / 2, h / 2 + size * 0.04);
    });

    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    // (sin posprocesado el tubo se ve más fino y apagado a la distancia: va más fuerte)
    material.userData.neon = lite ? 1.8 : 1.3;
    material.color.setScalar(0);
    neons.push(material);
    // el margen extra no achica el texto
    const tall = height * h / (h - bleed * 2);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(tall * (w / h), tall), material);
    mesh.renderOrder = 2;
    return mesh;
}

const neons = [];

// ---------- escena ----------
let renderer;
try {
    // En la versión liviana el suavizado de bordes lo hace el propio teléfono, que le sale casi gratis.
    // Sin aceleración por hardware la escena no arranca y queda la foto fija (salvo que se pida una versión a mano).
    renderer = new THREE.WebGLRenderer({ canvas, antialias: lite, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !forced });
} catch (error) {
    dispatchEvent(new CustomEvent('taller:failed'));
    throw error;
}
// La versión completa suaviza los bordes por su cuenta y dibuja varias veces cada cuadro: con una vez y media
// la resolución base se ve igual de nítida que con el doble, y cuesta casi la mitad.
const sharpest = Math.min(devicePixelRatio, lite ? 2 : 1.5);
renderer.setPixelRatio(sharpest);
renderer.info.autoReset = false;
renderer.setClearColor(C.bg, 1);
renderer.shadowMap.enabled = !lite;
renderer.shadowMap.type = THREE.PCFShadowMap;
// en la versión liviana ningún color pasa de 1: se ahorra esa cuenta en cada píxel
renderer.toneMapping = lite ? THREE.NoToneMapping : THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;
renderer.debug.checkShaderErrors = false;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(C.bg, 0.014);
if (!lite) {
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.22;
}

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 220);

const loading = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(loading);
// las imágenes que todavía no llegaron (si alguna falla, la escena arranca igual)
const pending = [];

function image(url) {
    let texture;
    pending.push(new Promise((done) => { texture = loader.load(url, done, undefined, done); }));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = lite ? 2 : 8;
    return texture;
}

// las capturas tienen una copia más chica para el teléfono
const capture = (name, small) => `assets/projects/${name}${lite ? small : ''}.webp`;

function screen(w, h, url) {
    const material = new THREE.MeshBasicMaterial({ map: image(url) });
    // un poco más apagada que el neón, para que la captura se lea sin quemarse
    material.color.setScalar(0.82);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
}

const M = {
    wall: std(C.wall, 0.94),
    trim: std(C.trim, 0.8, 0.2),
    metal: std(C.metal, 0.5, 0.65),
    steel: std(C.steel, 0.38, 0.8),
    white: std(C.white, 0.45, 0.05),
    dark: std(C.dark, 0.6, 0.3),
    wood: std(0x241d18, 0.75, 0.05),
    black: std(0x050608, 0.5, 0.2),
};

const room = new THREE.Group();
scene.add(room);

// lo que se mueve en cada cuadro
const updates = [];
let mirror = null;
// zonas clicables: llevan a la sección de cada proyecto
const hits = [];

function hit(id, label, w, h, d, x, y, z) {
    const mesh = at(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })), x, y, z);
    mesh.userData = { id, label };
    room.add(mesh);
    hits.push(mesh);
}

// ===== El cuarto =====
let floor = null;

function buildRoom() {
    const size = lite ? 512 : 1024;
    const lines = canvasTexture(size, size, (g, w) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, w);
        const n = 8;
        const cell = w / n;
        const line = w / 340;
        for (let i = 0; i <= n; i++) {
            g.fillStyle = i % 4 === 0 ? 'rgba(79,198,206,.5)' : 'rgba(79,198,206,.16)';
            g.fillRect(i * cell - line / 2, 0, line, w);
            g.fillRect(0, i * cell - line / 2, w, line);
        }
    });
    let floorMat;
    if (lite) {
        // la luz del piso va pintada en los vértices, y las líneas de la textura se suman encima
        floorMat = new THREE.MeshBasicMaterial({ map: lines, vertexColors: true });
        floorMat.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <map_fragment>', '')
                .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.rgb += texture2D( map, vMapUv ).rgb * 0.8;');
        };
    } else {
        floorMat = std(C.floor, 0.32, 0.35, { emissive: 0xffffff, emissiveMap: lines, emissiveIntensity: 0.75 });
    }
    floor = at(new THREE.Mesh(new THREE.PlaneGeometry(13, 13, lite ? 26 : 1, lite ? 26 : 1), floorMat), 0, 0.001, 0);
    floor.rotation.x = -Math.PI / 2;
    const base = lite ? new THREE.Mesh(new THREE.BoxGeometry(13, 0.5, 13, 8, 1, 8), M.dark) : box(13, 0.5, 13, M.dark, 0.08);
    room.add(at(base, 0, -0.25, 0), floor);

    room.add(at(box(13, 6.6, 0.3, M.wall, 0.05), 0, 3.05, -6.35));
    room.add(at(box(0.3, 6.6, 13, M.wall, 0.05), -6.35, 3.05, 0));
    room.add(at(box(13.06, 0.12, 0.38, M.trim, 0.03), 0, 6.41, -6.35));
    room.add(at(box(0.38, 0.12, 13.06, M.trim, 0.03), -6.35, 6.41, 0));
    // el tramo de abajo de las paredes va revestido, un tono más claro, con su moldura
    const lining = std(0x101822, 0.85, 0.1);
    room.add(at(box(12.86, 1.13, 0.05, lining, 0.02), 0.07, 0.685, -6.18), at(box(0.05, 1.13, 12.86, lining, 0.02), -6.18, 0.685, 0.07));
    room.add(at(box(12.86, 0.05, 0.09, M.trim, 0.02), 0.07, 1.275, -6.17), at(box(0.09, 0.05, 12.86, M.trim, 0.02), -6.17, 1.275, 0.07));
    // y el de arriba, en placas: una junta cada tanto
    const seam = std(0x1a2532, 0.7, 0.3);
    [-3.9, -1.3, 1.3, 3.9].forEach((p) => {
        room.add(at(box(0.03, 5.06, 0.014, seam, 0.005), p, 3.83, -6.195), at(box(0.014, 5.06, 0.03, seam, 0.005), -6.195, 3.83, p));
    });

    // tiras de luz: zócalos y borde de la plataforma
    const strip = glow(C.teal, 1.5);
    // un poco más gruesas en el teléfono, para que no parpadeen
    const w = lite ? 0.065 : 0.05;
    room.add(at(box(12.5, w, w, strip, 0.02), 0.1, 0.06, -6.17));
    room.add(at(box(w, w, 12.5, strip, 0.02), -6.17, 0.06, 0.1));
    room.add(at(box(12.7, w, w, strip, 0.02), 0, -0.3, 6.5));
    room.add(at(box(w, w, 12.7, strip, 0.02), 6.5, -0.3, 0));
    // contorno de las paredes
    const outline = glow(C.teal, 1.1);
    const o = lite ? 0.055 : 0.04;
    room.add(at(box(13, o, o, outline, 0.015), 0, 6.49, -6.19), at(box(o, o, 13, outline, 0.015), -6.19, 6.49, 0), at(box(o, 6.4, o, outline, 0.015), -6.19, 3.25, -6.19));
}

// ===== Órbita: escritorio, monitor y planeta =====
function buildDesk() {
    const g = group(-2.3, 0, -5.15);
    g.add(at(box(4.8, 0.14, 1.9, M.wood, 0.05), 0, 1.6, 0));
    g.add(at(box(0.12, 1.55, 1.7, M.metal), -2.25, 0.78, 0), at(box(0.12, 1.55, 1.7, M.metal), 2.25, 0.78, 0));
    g.add(at(box(1.3, 1.15, 1.6, M.metal, 0.05), 1.5, 0.95, 0));
    g.add(at(box(1.1, 0.42, 0.04, M.steel, 0.02), 1.5, 1.22, 0.81), at(box(1.1, 0.42, 0.04, M.steel, 0.02), 1.5, 0.72, 0.81));

    // monitor con la portada de Órbita
    g.add(at(box(1.0, 0.06, 0.6, M.metal, 0.02), 0, 1.7, -0.3), at(box(0.14, 0.75, 0.14, M.metal), 0, 2.05, -0.4));
    g.add(at(box(3.0, 1.95, 0.12, M.black, 0.06), 0, 3.25, -0.4));
    g.add(at(screen(2.8, 1.75, capture('orbita-home', '-720')), 0, 3.25, -0.335));

    g.add(at(box(1.6, 0.06, 0.5, M.steel, 0.03), -0.1, 1.7, 0.45), at(box(0.2, 0.07, 0.32, M.steel, 0.03), 1.0, 1.7, 0.5));

    // tablet con el panel de administración
    const tablet = group(1.55, 2.12, 0.1);
    tablet.rotation.set(-0.32, -0.42, 0);
    tablet.add(box(1.36, 0.88, 0.06, M.black, 0.05), at(screen(1.26, 0.7875, `assets/projects/orbita-panel-${lite ? 400 : 800}.webp`), 0, 0, 0.032));
    g.add(tablet, at(box(0.5, 0.36, 0.08, M.steel, 0.02), 1.6, 1.82, -0.12));

    // el mate y el termo: esto es Misiones
    const mate = group(-1.48, 1.67, 0.42);
    const gourd = [[0, 0], [0.062, 0.006], [0.096, 0.05], [0.106, 0.1], [0.097, 0.15], [0.082, 0.19], [0.079, 0.2]].map(([r, y]) => new THREE.Vector2(r, y));
    const rim = at(torus(0.08, 0.011, M.steel, 8, 24), 0, 0.2, 0);
    rim.rotation.x = Math.PI / 2;
    const straw = at(cyl(0.008, 0.008, 0.3, M.steel, 6), 0.045, 0.3, 0.01);
    straw.rotation.z = -0.36;
    mate.add(new THREE.Mesh(new THREE.LatheGeometry(gourd, detail(22)), std(0x3b2416, 0.8, 0, { side: THREE.DoubleSide })), rim, straw);
    mate.add(at(cyl(0.072, 0.072, 0.012, std(0x5d7f2c, 0.9), 16), 0, 0.192, 0));
    const flask = group(-1.9, 1.67, 0.16);
    flask.add(at(cyl(0.088, 0.088, 0.4, std(0x2c6a50, 0.42, 0.45), 20), 0, 0.2, 0), at(cyl(0.09, 0.09, 0.035, M.steel, 20), 0, 0.385, 0));
    flask.add(at(cyl(0.07, 0.084, 0.09, M.steel, 20), 0, 0.445, 0), at(cyl(0.05, 0.05, 0.04, M.black, 14), 0, 0.51, 0), at(box(0.022, 0.2, 0.05, M.black, 0.01), 0.104, 0.24, 0));
    g.add(mate, flask);

    // planta
    const leaves = std(0x2f9c6f, 0.8, 0, { flatShading: true });
    g.add(at(cyl(0.2, 0.15, 0.3, std(0x39424e, 0.8)), -1.95, 1.82, -0.45));
    [[0, 0.5, 0, 0.3], [0.16, 0.38, 0.08, 0.2], [-0.15, 0.36, -0.06, 0.19]].forEach(([x, y, z, r]) => {
        g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), leaves), -1.95 + x, 1.82 + y, -0.45 + z));
    });

    // lámpara
    const lamp = group(2.0, 1.67, -0.5);
    lamp.add(at(cyl(0.18, 0.2, 0.05, M.metal), 0, 0.03, 0));
    const stem = at(cyl(0.02, 0.02, 0.95, M.steel, 8), -0.14, 0.46, 0);
    stem.rotation.z = 0.3;
    const head = at(new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.26, 20, 1, true), std(C.white, 0.5, 0, { side: THREE.DoubleSide })), -0.42, 0.92, 0);
    head.rotation.z = -0.9;
    lamp.add(stem, head, at(ball(0.06, glow(0xffd29a, 4)), -0.46, 0.86, 0));
    const lampLight = at(pointLight(0xffc98a, 7, 6), -0.6, 0.7, 0.1);
    lamp.add(lampLight);
    // el cono de luz que cae sobre la mesa (en la versión liviana ese resplandor ya va pintado)
    if (!lite) lamp.add(at(beam(0xffd29a, 0.62, 0.84, 0.06), -0.58, 0.43, 0.02));
    g.add(lamp);

    // banqueta
    g.add(at(cyl(0.48, 0.48, 0.1, std(C.tealDeep, 0.8)), 0, 1.05, 1.95), at(cyl(0.05, 0.05, 1.0, M.steel), 0, 0.52, 1.95), at(cyl(0.4, 0.45, 0.06, M.metal), 0, 0.03, 1.95));

    // holograma: un planeta en órbita sobre el monitor
    const holo = group(0, 4.95, -0.4);
    const core = ball(0.25, glow(C.blue, 1.6));
    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: C.blue, wireframe: true, transparent: true, opacity: 0.45 }));
    const ring = torus(0.55, 0.012, glow(C.blue, 3), 8, 64);
    ring.rotation.x = 1.25;
    const moon = ball(0.05, glow(0xffffff, 3));
    holo.add(core, wire, ring, moon, at(beam(C.blue, 0.55, 0.62, 0.07), 0, -0.42, 0));
    holo.userData.dynamic = true;
    moon.userData.live = true;
    if (lite) {
        holo.add(halo(C.blue, 2.0, 0.5));
        lamp.add(at(halo(0xffd29a, 1.0, 0.5), -0.46, 0.86, 0));
        shade(-2.3, -5.0, 6.2, 3.0);
    }
    g.add(holo, at(cyl(0.2, 0.25, 0.06, M.steel), 0, 4.26, -0.4));
    g.add(at(pointLight(C.blue, 14, 7), 0, 4.6, 0.6));

    updates.push((t) => {
        wire.rotation.y = t * 0.4;
        core.rotation.y = -t * 0.2;
        moon.position.set(Math.cos(t * 0.9) * 0.55, Math.sin(t * 0.9) * 0.55 * Math.cos(1.25) * -1, Math.sin(t * 0.9) * 0.55 * Math.sin(1.25));
        holo.position.y = 4.95 + Math.sin(t * 1.3) * 0.04;
    });

    room.add(g);
    hit('orbita', 'Órbita', 5, 5.4, 2.2, -2.3, 2.9, -5.2);
}

// ===== Hefesto 3D: impresora, banco y pantalla en la pared =====
function buildPrinter() {
    const bench = group(-5.15, 0, -1.3);
    bench.add(at(box(1.9, 0.12, 3.7, M.wood, 0.04), 0, 1.25, 0), at(box(1.7, 0.06, 3.4, M.metal, 0.02), 0, 0.45, 0));
    [[-0.85, -1.7], [0.85, -1.7], [-0.85, 1.7], [0.85, 1.7]].forEach(([x, z]) => bench.add(at(box(0.12, 1.2, 0.12, M.metal), x, 0.62, z)));
    bench.add(at(box(0.7, 0.5, 0.9, std(0x2b3542, 0.8), 0.04), -0.2, 0.74, -0.9), at(box(0.6, 0.36, 0.7, std(0x39424e, 0.8), 0.04), 0.1, 0.67, 0.5));

    const p = group(0, 1.31, -0.75);
    p.add(at(box(1.5, 0.14, 1.5, M.metal, 0.04), 0, 0.07, 0), at(box(1.1, 0.05, 1.1, M.black, 0.02), 0, 0.165, 0));
    [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]].forEach(([x, z]) => p.add(at(box(0.09, 1.65, 0.09, M.steel, 0.02), x, 0.94, z)));
    p.add(at(box(1.45, 0.09, 0.09, M.steel, 0.02), 0, 1.74, -0.68), at(box(1.45, 0.09, 0.09, M.steel, 0.02), 0, 1.74, 0.68));
    p.add(at(box(0.09, 0.09, 1.45, M.steel, 0.02), -0.68, 1.74, 0), at(box(0.09, 0.09, 1.45, M.steel, 0.02), 0.68, 1.74, 0));
    p.add(at(box(0.36, 0.1, 0.02, glow(C.teal, 1.4), 0.008), 0.3, 0.08, 0.76));

    // la pieza se imprime capa por capa: un plano de corte sube con el cabezal
    const bedY = 0.19;
    const height = 0.95;
    const profile = [];
    for (let i = 0; i <= 26; i++) {
        const y = (i / 26) * height;
        profile.push(new THREE.Vector2(0.2 + 0.09 * Math.sin(y * 6.2 + 0.6) + 0.06 * (1 - y / height), y));
    }
    const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const piece = at(new THREE.Mesh(new THREE.LatheGeometry(profile, detail(40)), std(C.gold, 0.42, 0.25, { side: THREE.DoubleSide, clippingPlanes: [cut], clipShadows: true, emissive: lite ? 0x4a2a08 : 0x000000 })), 0, bedY, 0);
    const layer = torus(0.24, 0.014, glow(C.orange, 4), 8, 40);
    layer.rotation.x = Math.PI / 2;

    const gantry = group(0, 0.6, 0);
    gantry.add(box(1.4, 0.07, 0.07, M.white, 0.02));
    const headGroup = group();
    const nozzle = at(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 12), glow(C.orange, 3.2)), 0, -0.2, 0);
    nozzle.rotation.x = Math.PI;
    headGroup.add(at(box(0.24, 0.22, 0.24, M.white, 0.04), 0, -0.04, 0), nozzle, at(pointLight(C.orange, 2.2, 2.6), 0, -0.3, 0));
    gantry.add(headGroup);
    gantry.userData.dynamic = true;
    layer.userData.live = true;
    if (lite) headGroup.add(at(halo(0xff7a1a, 1.9, 0.72), 0, -0.24, 0));

    // la bobina que alimenta a la impresora, colgada al costado
    const reel = at(spool(C.gold, 0.34, 0.22), 0.99, 1.25, -0.2);
    // (en la versión completa gira mientras se imprime; en la liviana va unida al resto, quieta)
    reel.userData.dynamic = !lite;
    const axle = at(cyl(0.03, 0.03, 0.5, M.steel, 8), 0.9, 1.25, -0.2);
    axle.rotation.z = Math.PI / 2;
    p.add(piece, layer, gantry, reel, axle);
    bench.add(p);

    // piezas terminadas sobre el banco
    [[C.teal, 0.2, 0.75, 0.5], [C.white, -0.3, 1.25, 0.34], [C.gold, 0.35, 1.45, 0.42]].forEach(([color, x, z, s]) => {
        const done = at(new THREE.Mesh(new THREE.LatheGeometry(profile, detail(28)), std(color, 0.45, 0.2, { side: THREE.DoubleSide })), x, 1.31, z);
        done.scale.setScalar(s);
        bench.add(done);
    });
    room.add(bench);
    if (lite) {
        shade(-5.15, -1.3, 3.0, 4.8);
    }

    const origin = new THREE.Vector3();
    let progress = reduced ? 0.7 : 0;
    updates.push((t, dt) => {
        if (!reduced) progress = ((t * 0.055) % 1.25);
        const k = clamp(progress, 0, 1);
        const y = bedY + height * k;
        p.getWorldPosition(origin);
        cut.constant = origin.y + y;
        layer.position.set(0, y, 0);
        layer.scale.setScalar((profile[Math.round(k * 26)].x + 0.02) / 0.24);
        layer.visible = k < 1;
        gantry.position.y = y + 0.3;
        if (reduced) return;
        gantry.position.z = Math.cos(t * 1.7) * 0.2;
        headGroup.position.x = Math.sin(t * 2.3) * 0.26;
        if (!lite) reel.rotation.x += dt * 0.5;
    });

    // pantalla con el catálogo, colgada en la pared
    const frame = at(box(0.1, 1.74, 2.64, M.black, 0.04), -6.14, 3.75, -1.3);
    const view = at(screen(2.44, 1.525, capture('hefesto-catalogo', '-720')), -6.08, 3.75, -1.3);
    view.rotation.y = Math.PI / 2;
    room.add(frame, view, at(pointLight(C.gold, 7, 6), -4.4, 3.4, -1.2));
    hit('hefesto', 'Hefesto 3D', 2.6, 5.4, 4.2, -5.2, 2.7, -1.3);
}

// ===== Fadely: teléfono y poste de barbería =====
function buildFadely() {
    const g = group(-4.3, 0, 3.9);
    g.rotation.y = Math.PI / 4;

    g.add(at(box(1.6, 0.9, 1.1, M.metal, 0.08), 0, 0.45, 0), at(box(1.5, 0.04, 0.04, glow(C.red, 2.2), 0.015), 0, 0.86, 0.56));
    g.add(at(box(0.26, 0.5, 0.2, M.steel, 0.04), 0.25, 1.15, 0));

    const phone = group(0.25, 2.5, 0.02);
    phone.rotation.x = -0.1;
    phone.add(box(1.12, 2.36, 0.12, M.black, 0.1), at(screen(0.99, 2.21, 'assets/projects/fadely-pantalla.webp'), 0, 0, 0.064));
    g.add(phone);

    // poste de barbería giratorio
    const stripes = canvasTexture(256, 256, (c, w) => {
        c.fillStyle = '#f6f1e6';
        c.fillRect(0, 0, w, w);
        ['#d6362e', '#2a4fb5'].forEach((color, i) => {
            c.fillStyle = color;
            for (let k = -2; k < 4; k++) {
                c.beginPath();
                const x = k * 128 + i * 64;
                c.moveTo(x, 0);
                c.lineTo(x + 32, 0);
                c.lineTo(x + 32 + 128, w);
                c.lineTo(x + 128, w);
                c.fill();
            }
        });
    });
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    stripes.repeat.set(1, 1.5);
    const pole = group(-0.95, 0, 0.1);
    const chrome = std(lite ? 0x8d97a1 : 0xcfd8e0, 0.25, 0.9);
    pole.add(at(cyl(0.2, 0.25, 0.12, chrome), 0, 0.96, 0), at(cyl(0.05, 0.05, 0.4, chrome, 12), 0, 1.2, 0), at(cyl(0.17, 0.17, 0.12, chrome), 0, 1.44, 0));
    // (en la versión completa el poste va menos encendido: con el brillo del posprocesado se quemaba y no se veían las franjas)
    const tube = at(cyl(0.14, 0.14, 1.3, std(0xffffff, 0.35, 0, { map: stripes, emissive: 0xffffff, emissiveMap: stripes, emissiveIntensity: lite ? 0.75 : 0.26 })), 0, 2.15, 0);
    pole.add(tube, at(cyl(0.17, 0.17, 0.12, chrome), 0, 2.86, 0), at(ball(0.13, glow(0xfff1d6, lite ? 2.6 : 0.85)), 0, 3.04, 0));
    g.add(pole, at(pointLight(0xff6a55, lite ? 9 : 6, 6), -0.2, 2.4, 1.3));
    if (lite) {
        const aura = at(halo(0xffd9c2, 1, 0.4), 0, 2.15, 0);
        aura.scale.set(1.6, 2.8, 1);
        pole.add(aura, at(halo(0xfff1d6, 1.3, 0.55), 0, 3.04, 0));
        shade(-4.3, 3.9, 3.0, 3.0);
    }
    if (!reduced) updates.push((t, dt) => { stripes.offset.y -= dt * 0.22; });

    room.add(g);
    hit('fadely', 'Fadely', 3, 3.8, 3, -4.5, 1.9, 3.9);
}

// ===== Arduino IOT: placa, sensor, llama y teléfono =====
function buildArduino() {
    const g = group(3.8, 0, 3.5);
    g.add(at(cyl(1.6, 1.6, 0.1, M.metal, 56), 0, 1.0, 0), at(cyl(0.12, 0.16, 0.95, M.steel), 0, 0.5, 0), at(cyl(0.7, 0.8, 0.08, M.metal, 40), 0, 0.04, 0));
    const rim = at(torus(1.6, 0.014, glow(C.orange, 1.8), 8, 80), 0, 1.0, 0);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);

    const board = group(-0.35, 1.09, -0.25);
    board.rotation.y = -0.45;
    const black = M.black;
    const tin = std(lite ? 0x7c8690 : 0xb8c2cc, 0.3, 0.9);
    board.add(box(1.9, 0.06, 1.3, std(C.tealDeep, 0.5, 0.1), 0.06));
    // las dos tiras de pines
    board.add(at(box(1.15, 0.14, 0.09, black, 0.01), 0.18, 0.1, -0.56), at(box(0.95, 0.14, 0.09, black, 0.01), 0.3, 0.1, 0.56));
    // el microcontrolador con sus patas, el puerto USB y la entrada de corriente
    board.add(at(box(0.78, 0.08, 0.2, black, 0.01), 0.22, 0.07, 0.18), at(box(0.72, 0.025, 0.27, tin, 0.008), 0.22, 0.045, 0.18));
    board.add(at(box(0.3, 0.22, 0.34, tin, 0.02), -0.86, 0.14, -0.3), at(box(0.3, 0.24, 0.28, black, 0.02), -0.83, 0.15, 0.35));
    board.add(at(cyl(0.07, 0.07, 0.16, std(0x2a4fb5, 0.5)), -0.42, 0.11, 0.08), at(cyl(0.07, 0.07, 0.16, std(0x2a4fb5, 0.5)), -0.24, 0.11, 0.08));
    // el cristal, el botón de reinicio y el conector de programación
    board.add(at(box(0.22, 0.07, 0.09, tin, 0.03), -0.42, 0.065, 0.36), at(box(0.12, 0.06, 0.12, tin, 0.015), -0.58, 0.06, -0.5), at(cyl(0.032, 0.032, 0.05, std(0xd6362e, 0.5), 10), -0.58, 0.1, -0.5));
    board.add(at(box(0.11, 0.1, 0.17, black, 0.01), 0.84, 0.08, 0.14));
    // la serigrafía: va con texto, así que se dibuja con la tipografía ya cargada
    typed.push(() => {
        const print = canvasTexture(lite ? 512 : 1024, lite ? 350 : 700, (g, w, h) => {
            // el lienzo es la placa vista desde arriba: de -0.95 a 0.95 a lo ancho y de -0.65 a 0.65 a lo largo
            const px = (x) => (x + 0.95) / 1.9 * w;
            const py = (z) => (z + 0.65) / 1.3 * h;
            const u = w / 512;
            g.strokeStyle = 'rgba(214,255,251,.34)';
            g.lineWidth = 1.5 * u;
            g.lineJoin = 'round';
            // pistas entre los pines y el micro
            for (let i = 0; i < 9; i++) {
                const x = -0.28 + i * 0.105;
                g.beginPath();
                g.moveTo(px(x), py(-0.5));
                g.lineTo(px(x), py(-0.36 + (i % 3) * 0.035));
                g.lineTo(px(x + 0.06), py(-0.3 + (i % 3) * 0.035));
                g.lineTo(px(-0.06 + i * 0.07), py(0.04));
                g.stroke();
                g.beginPath();
                g.moveTo(px(-0.1 + i * 0.09), py(0.5));
                g.lineTo(px(-0.1 + i * 0.09), py(0.42));
                g.lineTo(px(-0.04 + i * 0.07), py(0.33));
                g.stroke();
            }
            g.beginPath();
            g.moveTo(px(-0.7), py(-0.3));
            g.lineTo(px(-0.5), py(-0.3));
            g.lineTo(px(-0.42), py(-0.06));
            g.moveTo(px(-0.66), py(0.35));
            g.lineTo(px(-0.55), py(0.35));
            g.lineTo(px(-0.5), py(0.2));
            g.lineTo(px(-0.2), py(0.2));
            g.stroke();
            // el borde y las leyendas
            g.strokeStyle = 'rgba(240,255,254,.6)';
            g.lineWidth = 2 * u;
            g.beginPath();
            rounded(g, 7 * u, 7 * u, w - 14 * u, h - 14 * u, 14 * u);
            g.stroke();
            g.fillStyle = 'rgba(244,255,254,.92)';
            g.textBaseline = 'middle';
            g.textAlign = 'center';
            g.font = `700 ${46 * u}px Sora, sans-serif`;
            g.fillText('UNO', px(0.6), py(0.41));
            g.font = `600 ${21 * u}px Sora, sans-serif`;
            g.letterSpacing = `${3 * u}px`;
            g.fillText('ARDUINO', px(0.12), py(-0.19));
            g.letterSpacing = '0px';
            g.font = `500 ${11 * u}px Sora, sans-serif`;
            g.fillText('DIGITAL (PWM~)', px(0.2), py(-0.42));
            g.fillText('POWER', px(0.02), py(0.45));
            g.fillText('ANALOG IN', px(0.36), py(0.31));
            g.fillText('RESET', px(-0.58), py(-0.37));
            g.fillText('ICSP', px(0.84), py(-0.02));
            g.textAlign = 'left';
            g.fillText('L', px(0.78), py(-0.2));
            g.fillText('ON', px(0.78), py(-0.05));
            // el símbolo de la marca: dos aros unidos
            g.lineWidth = 3.2 * u;
            g.strokeStyle = 'rgba(244,255,254,.92)';
            [-1, 1].forEach((side) => {
                g.beginPath();
                g.arc(px(-0.26) + side * 12 * u, py(-0.19), 11 * u, 0, Math.PI * 2);
                g.stroke();
            });
        });
        const decal = at(new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), new THREE.MeshBasicMaterial({ map: print, transparent: true, depthWrite: false })), 0, 0.0325, 0);
        decal.rotation.x = -Math.PI / 2;
        decal.material.color.setScalar(lite ? 0.85 : 0.6);
        board.add(decal);
    });
    const leds = [[C.green, 0.72, -0.2], [C.orange, 0.72, -0.05], [C.orange, 0.5, -0.32], [C.orange, 0.38, -0.32]].map(([color, x, z], i) => {
        const led = at(box(0.07, 0.04, 0.04, glow(color, 3), 0.01), x, 0.05, z);
        // (el verde queda siempre encendido; los otros tres titilan)
        led.userData.live = i > 0;
        // (el resplandor del verde va en la placa: ese led se une al resto de la malla)
        if (lite && i > 0) led.add(halo(color, 0.26, 0.55));
        else if (lite) board.add(at(halo(color, 0.26, 0.55), x, 0.05, z));
        board.add(led);
        return led;
    });
    g.add(board);

    // protoboard con el sensor
    const proto = group(0.6, 1.1, 0.8);
    proto.rotation.y = 0.35;
    proto.add(box(1.25, 0.09, 0.44, M.white, 0.02), at(box(1.15, 0.01, 0.02, glow(C.red, 1.2), 0.004), 0, 0.05, -0.18), at(box(1.15, 0.01, 0.02, glow(C.blue, 1.2), 0.004), 0, 0.05, 0.18));
    proto.add(at(box(0.22, 0.28, 0.12, std(0x2c7be5, 0.6), 0.02), -0.3, 0.19, 0), at(cyl(0.1, 0.1, 0.14, black, 20), 0.35, 0.12, 0));
    g.add(proto);

    // cables entre la placa y la protoboard
    [[C.red, -0.1], [0xffd23f, 0.05], [C.teal, 0.2]].forEach(([color, o]) => {
        const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.1 + o, 1.22, 0.2), new THREE.Vector3(0.3 + o, 1.55, 0.45), new THREE.Vector3(0.45 + o, 1.2, 0.72),
        ]);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.014, 6), std(color, 0.6)));
    });

    // la llama que dispara la alerta: una gota por fuera y otra, más clara, por dentro
    const flame = group(1.0, 1.05, -0.5);
    const drop = (radius, tall) => {
        const outline = [];
        for (let i = 0; i <= 14; i++) {
            const k = i / 14;
            outline.push(new THREE.Vector2(radius * k ** 0.6 * (1 - k) ** 1.2 / 0.318, k * tall));
        }
        return new THREE.LatheGeometry(outline, detail(20));
    };
    const outer = at(new THREE.Mesh(drop(0.15, 0.5), ember(C.orange, 2.4)), 0, 0.085, 0);
    const inner = at(new THREE.Mesh(drop(0.075, 0.3), ember(0xffe08a, 3)), 0, 0.095, 0);
    const fire = at(pointLight(0xff7a2b, 8, 5), 0, 0.5, 0);
    flame.add(at(cyl(0.16, 0.18, 0.09, black), 0, 0.045, 0), outer, inner, fire);
    outer.userData.live = true;
    inner.userData.live = true;
    g.add(flame);
    if (lite) {
        flame.add(at(halo(C.orange, 2.3, 0.7), 0, 0.3, 0));
        shade(3.8, 3.5, 4.0, 4.0);
    }

    const phone = group(-0.15, 1.72, 1.0);
    phone.rotation.set(-0.3, 0.5, 0);
    phone.add(box(0.66, 1.34, 0.07, M.black, 0.06), at(screen(0.57, 1.265, capture('arduino-iot', '-270')), 0, 0, 0.037));
    g.add(phone, at(box(0.5, 0.12, 0.3, M.steel, 0.03), -0.15, 1.1, 0.92));

    updates.push((t) => {
        leds[1].visible = Math.sin(t * 3) > 0;
        leds[2].visible = Math.sin(t * 17) > 0.2;
        leds[3].visible = Math.sin(t * 13 + 1) > 0.3;
        if (reduced) return;
        const f = 0.85 + Math.sin(t * 11) * 0.08 + Math.sin(t * 23.7) * 0.07;
        outer.scale.set(f, 0.9 + f * 0.2, f);
        inner.scale.set(1 / f, f, 1 / f);
        fire.intensity = 8 * f;
    });

    room.add(g);
    hit('arduino', 'Arduino IOT', 3.2, 1.9, 3.2, 3.8, 1.55, 3.5);
}

// ===== El brazo robótico: sigue al puntero y presenta cada proyecto =====
const arm = { target: new THREE.Vector3(4, 3, 4), base: new THREE.Vector3(2.7, 0, -1.4), L1: 1.9, L2: 1.6, h0: 1.05, wave: 0 };

function buildArm() {
    const g = group(arm.base.x, 0, arm.base.z);
    const joint = std(0x121820, 0.5, 0.6);
    const ringGlow = glow(C.teal, 2.6);

    g.add(at(cyl(0.95, 1.05, 0.3, M.metal, 48), 0, 0.15, 0));
    const floorRing = at(torus(0.98, 0.02, ringGlow, 8, 72), 0, 0.31, 0);
    floorRing.rotation.x = Math.PI / 2;
    g.add(floorRing);
    // los bulones que la sujetan al piso
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.39;
        g.add(at(cyl(0.05, 0.05, 0.04, M.steel, 6), Math.cos(a) * 0.82, 0.32, Math.sin(a) * 0.82));
    }
    // la zona de trabajo: un aro de seguridad pintado en el piso, amarillo y negro
    const warn = [std(0xf2c230, 0.75), std(0x12161c, 0.8)];
    for (let i = 0; i < 44; i++) {
        const stripe = at(new THREE.Mesh(new THREE.RingGeometry(1.6, 1.84, 2, 1, (i / 44) * Math.PI * 2, Math.PI * 2 / 44), warn[i % 2]), 0, 0.008, 0);
        stripe.rotation.x = -Math.PI / 2;
        g.add(stripe);
    }

    const yaw = group(0, 0.3, 0);
    yaw.add(at(cyl(0.55, 0.64, 0.5, M.white, 40), 0, 0.25, 0), at(box(0.8, 0.5, 0.62, M.white, 0.12), 0, 0.68, 0));
    const shoulderAxis = at(cyl(0.3, 0.3, 0.98, joint, 28), 0, 0.75, 0);
    shoulderAxis.rotation.z = Math.PI / 2;
    yaw.add(shoulderAxis);
    [-0.5, 0.5].forEach((x) => {
        const r = at(torus(0.2, 0.02, ringGlow, 8, 36), x, 0.75, 0);
        r.rotation.y = Math.PI / 2;
        yaw.add(r);
    });

    const shoulder = group(0, 0.75, 0);
    shoulder.add(at(box(0.36, arm.L1, 0.32, M.white, 0.13), 0, arm.L1 / 2, 0), at(box(0.05, arm.L1 * 0.62, 0.34, joint, 0.02), 0, arm.L1 / 2, 0));
    // una línea de luz, tenue, a cada costado de cada tramo
    const lineGlow = glow(C.teal, 0.9);
    [-1, 1].forEach((side) => shoulder.add(at(box(0.012, arm.L1 * 0.44, 0.03, lineGlow, 0.005), side * 0.182, arm.L1 * 0.52, 0)));

    const elbow = group(0, arm.L1, 0);
    const elbowAxis = cyl(0.25, 0.25, 0.72, joint, 24);
    elbowAxis.rotation.z = Math.PI / 2;
    elbow.add(elbowAxis, at(box(0.28, arm.L2, 0.26, M.white, 0.11), 0, arm.L2 / 2, 0));
    [-1, 1].forEach((side) => {
        const cap = at(torus(0.15, 0.012, glow(C.teal, 1.6), 8, 28), side * 0.365, 0, 0);
        cap.rotation.y = Math.PI / 2;
        elbow.add(cap, at(box(0.012, arm.L2 * 0.4, 0.026, lineGlow, 0.005), side * 0.142, arm.L2 * 0.56, 0));
    });

    const hand = group(0, arm.L2, 0);
    const wrist = cyl(0.17, 0.17, 0.4, joint, 20);
    wrist.rotation.z = Math.PI / 2;
    const fingers = [-1, 1].map((s) => at(box(0.07, 0.42, 0.14, M.white, 0.03), s * 0.15, 0.42, 0));
    const eye = at(ball(0.075, glow(C.teal, 4)), 0, 0.2, 0.18);
    hand.add(wrist, at(box(0.4, 0.16, 0.32, joint, 0.05), 0, 0.14, 0), ...fingers, eye, at(pointLight(C.teal, lite ? 3 : 1.3, 3.5), 0, 0.5, 0.3));

    elbow.add(hand);
    shoulder.add(elbow);
    yaw.add(shoulder);
    // (en la versión completa esta luz va más baja: con el brillo del posprocesado, el blanco del brazo se quemaba)
    g.add(yaw, at(pointLight(C.teal, lite ? 12 : 5, 8), 0.6, 3.2, 1.2));
    room.add(g);
    yaw.userData.dynamic = true;
    fingers.forEach((finger) => { finger.userData.live = true; });
    if (lite) {
        // sin posprocesado, el resplandor del brazo son manchas de luz que lo acompañan
        g.add(at(halo(C.teal, 4.6, 0.34), 0, 0.5, 0));
        shoulder.add(at(halo(0x8fe6ec, 2.6, 0.34), 0, arm.L1 * 0.5, 0));
        elbow.add(at(halo(0x8fe6ec, 2.2, 0.32), 0, arm.L2 * 0.5, 0));
        hand.add(at(halo(C.teal, 0.9, 0.6), 0, 0.2, 0.2));
        shade(arm.base.x, arm.base.z, 3.0, 3.0);
    }

    // arranca plegado, en reposo, y se despierta cuando empieza la entrada
    const REST = { s: -0.34, e: 2.5 };
    const state = reduced ? { yaw: 0.8, s: 0.5, e: 1.2 } : { yaw: 0.8, ...REST };
    const local = new THREE.Vector3();
    let told = 0;

    updates.push((t, dt) => {
        const awake = smooth(clamp((intro - 0.1) / 0.2, 0, 1));
        local.copy(arm.target).sub(arm.base);
        local.y -= arm.h0;
        // el saludo de la sección de contacto
        if (arm.wave > 0.01) {
            local.x += Math.sin(t * 5) * 1.1 * arm.wave;
            local.y += 0.6 * arm.wave;
        }
        if (!reduced) local.y += Math.sin(t * 1.4) * 0.08;

        const d = Math.hypot(local.x, local.z);
        const reach = clamp(Math.hypot(d, local.y), 1.0, arm.L1 + arm.L2 - 0.15);
        const pitch = Math.atan2(local.y, d);
        const a = Math.acos(clamp((arm.L1 ** 2 + reach ** 2 - arm.L2 ** 2) / (2 * arm.L1 * reach), -1, 1));
        const b = Math.acos(clamp((arm.L1 ** 2 + arm.L2 ** 2 - reach ** 2) / (2 * arm.L1 * arm.L2), -1, 1));

        let yawGoal = Math.atan2(local.x, local.z);
        while (yawGoal - state.yaw > Math.PI) yawGoal -= Math.PI * 2;
        while (yawGoal - state.yaw < -Math.PI) yawGoal += Math.PI * 2;
        state.yaw = damp(state.yaw, yawGoal, 4, dt);
        state.s = damp(state.s, REST.s + (Math.PI / 2 - (pitch + a) - REST.s) * awake, 4, dt);
        state.e = damp(state.e, REST.e + (Math.PI - b - REST.e) * awake, 4, dt);

        yaw.rotation.y = state.yaw;
        shoulder.rotation.x = state.s;
        elbow.rotation.x = state.e;
        hand.rotation.x = 0.35;
        const grip = reduced ? 0.15 : 0.15 + (Math.sin(t * 2.2) * 0.5 + 0.5) * 0.06;
        fingers[0].position.x = -grip;
        fingers[1].position.x = grip;

        // los ángulos de las tres articulaciones, para la lectura que muestra la página (unas ocho veces por segundo)
        if (!touch && t - told > 0.12) {
            told = t;
            dispatchEvent(new CustomEvent('taller:pose', { detail: [state.yaw, state.s, state.e] }));
        }
    });

    hit('sobre-mi', 'Sobre mí', 2.0, 3.2, 2.0, 2.7, 1.6, -1.4);
}

// ===== Un robot que da vueltas por el taller =====
function buildRover() {
    const g = group();
    const tire = std(0x0d1116, 0.9);
    g.add(at(box(0.8, 0.3, 0.56, M.white, 0.1), 0, 0.36, 0), at(box(0.5, 0.1, 0.4, std(C.tealDeep, 0.6), 0.04), 0, 0.56, 0));
    g.add(at(box(0.36, 0.26, 0.3, M.dark, 0.07), 0, 0.72, 0.1));
    const eyes = [-0.09, 0.09].map((x) => at(box(0.09, 0.09, 0.02, glow(C.teal, 3.4), 0.008), x, 0.74, 0.26));
    const tip = at(ball(0.035, glow(C.red, 4), 12), -0.12, 1.08, -0.05);
    g.add(...eyes, at(cyl(0.01, 0.01, 0.34, M.steel, 6), -0.12, 0.9, -0.05), tip);
    [[-0.44, 0.2], [0.44, 0.2], [-0.44, -0.2], [0.44, -0.2]].forEach(([x, z]) => {
        const w = at(cyl(0.16, 0.16, 0.12, tire, 20), x, 0.16, z);
        w.rotation.z = Math.PI / 2;
        // la llanta, para que la rueda no sea un cilindro liso
        const rim = at(cyl(0.085, 0.085, 0.13, M.steel, 12), x, 0.16, z);
        rim.rotation.z = Math.PI / 2;
        g.add(w, rim);
    });
    room.add(g);
    g.userData.dynamic = true;
    tip.userData.live = true;
    // (en la versión liviana los ojos van unidos al cuerpo; en la completa parpadean)
    if (lite) tip.add(halo(C.red, 0.34, 0.7));
    else eyes.forEach((eye) => { eye.userData.live = true; });

    g.scale.setScalar(1.45);
    const center = new THREE.Vector3(-0.6, 0, 1.6);
    const radius = 2.0;
    const place = (a) => {
        g.position.set(center.x + Math.cos(a) * radius, 0, center.z + Math.sin(a) * radius);
        g.rotation.y = -a;
    };
    place(0.9);
    if (reduced) return;
    updates.push((t, dt) => {
        place(0.9 + t * 0.28);
        g.position.y = Math.sin(t * 9) * 0.006;
        tip.visible = Math.sin(t * 4) > 0;
        if (lite) return;
        const blink = Math.sin(t * 0.9) > 0.985 ? 0.15 : 1;
        eyes.forEach((e) => { e.scale.y = blink; });
    });
}

// ===== Un dron dando vueltas arriba =====
function buildDrone() {
    const g = group();
    g.add(box(0.5, 0.14, 0.5, M.white, 0.06), at(box(0.2, 0.08, 0.2, M.dark, 0.03), 0, -0.1, 0), at(ball(0.035, glow(C.red, 4), 10), 0, -0.16, 0.08));
    const rotors = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => {
        const armBar = at(box(0.46, 0.04, 0.06, M.dark, 0.015), x * 0.3, 0.02, z * 0.3);
        armBar.rotation.y = Math.atan2(-z, x);
        const rotor = at(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.01, 24), new THREE.MeshBasicMaterial({ color: C.teal, transparent: true, opacity: 0.22, depthWrite: false })), x * 0.48, 0.1, z * 0.48);
        g.add(armBar, at(cyl(0.05, 0.05, 0.08, M.steel, 12), x * 0.48, 0.05, z * 0.48), rotor, at(ball(0.025, glow(C.teal, 3.5), 8), x * 0.48, -0.02, z * 0.48));
        return rotor;
    });
    // el foco que lleva debajo
    g.add(at(cyl(0.07, 0.045, 0.07, M.dark, 14), 0, -0.17, 0), at(ball(0.04, glow(0xe8f8ff, 3.2), 10), 0, -0.21, 0));
    room.add(g);
    g.userData.dynamic = true;

    // El haz: un cono de luz que nace en el dron y se va apagando hacia donde apunta. Va suelto del dron,
    // así no se bambolea cuando el dron se inclina al moverse.
    const shaft = new THREE.ConeGeometry(0.21, 1, detail(28), 5, true);
    shaft.translate(0, -0.5, 0);
    shaft.rotateX(-Math.PI / 2);
    const fall = new Float32Array(shaft.attributes.position.count * 3);
    for (let i = 0; i < shaft.attributes.position.count; i++) fall.fill((1 - shaft.attributes.position.getZ(i)) ** 1.6, i * 3, i * 3 + 3);
    shaft.setAttribute('color', new THREE.BufferAttribute(fall, 3));
    const ray = new THREE.Mesh(shaft, new THREE.MeshBasicMaterial({ color: 0xbfeeff, vertexColors: true, transparent: true, opacity: lite ? 0.2 : 0.085, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    ray.renderOrder = 3;
    scene.add(ray);
    // (versión completa) además alumbra de verdad lo que señala
    const spot = lite ? null : new THREE.SpotLight(0xffffff, 0, 16, 0.3, 0.8, 1.4);
    if (spot) scene.add(spot, spot.target);

    // En cada parada de un proyecto se queda quieto, alumbrando lo que se muestra (dónde y de qué color lo
    // dice la parada: ver STATIONS). En el inicio y en el contacto no tiene a quién señalar: patrulla el taller.
    const home = new THREE.Vector3();
    const aim = new THREE.Vector3();
    const before = new THREE.Vector3();
    const tint = new THREE.Color(0xbfeeff);
    const wanted = new THREE.Color();
    let power = 0;

    const route = (t) => home.set(-0.6 + Math.sin(t * 0.33) * 3.4, 5.0 + Math.sin(t * 0.9) * 0.18, -1.0 + Math.sin(t * 0.66) * 2.0);
    g.position.copy(route(2));
    aim.set(g.position.x * 0.5, 0.3, g.position.z * 0.5);

    updates.push((t, dt) => {
        const station = STATIONS[view.station];
        if (station.drone) {
            home.fromArray(station.drone);
            if (!reduced) home.y += Math.sin(t * 0.9) * 0.1;
            before.fromArray(station.beam || station.look);
            wanted.set(station.tint);
        } else {
            route(reduced ? 2 : t + 2);
            before.set(home.x * 0.5, 0.3, home.z * 0.5);
            wanted.set(0xbfeeff);
        }
        // el punto al que apunta también viaja: el haz barre de una parada a la otra
        const ease = reduced ? 30 : 2.2;
        aim.set(damp(aim.x, before.x, ease, dt), damp(aim.y, before.y, ease, dt), damp(aim.z, before.z, ease, dt));
        before.copy(g.position);
        g.position.set(damp(g.position.x, home.x, ease * 0.8, dt), damp(g.position.y, home.y, ease * 0.8, dt), damp(g.position.z, home.z, ease * 0.8, dt));
        // se inclina hacia donde va, y gira despacio sobre sí mismo
        const lean = dt > 0 ? 0.11 / dt : 0;
        g.rotation.set(clamp((g.position.z - before.z) * lean, -0.4, 0.4), reduced ? 0.6 : t * 0.2, clamp(-(g.position.x - before.x) * lean, -0.4, 0.4));
        if (!reduced) rotors.forEach((r, i) => { r.rotation.y += dt * (40 + i); });

        // El haz se enciende después de la entrada. En la versión liviana no alumbra de verdad, es solo el cono
        // en el aire: se deja para cuando el dron patrulla, y en las paradas se apaga para no tapar lo que se muestra.
        power = damp(power, intro < 1 || (lite && station.drone) ? 0 : 1, 2.5, dt);
        tint.lerp(wanted, 1 - Math.exp(-dt * 3));
        ray.position.set(g.position.x, g.position.y - 0.2, g.position.z);
        ray.lookAt(aim);
        const length = ray.position.distanceTo(aim) + 0.4;
        ray.scale.setScalar(length);
        ray.material.color.copy(tint).multiplyScalar(power);
        // (apagado no se dibuja: un cono que no suma nada igual costaría pintarlo)
        ray.visible = ray.material.color.r + ray.material.color.g + ray.material.color.b > 0.02;
        if (spot) {
            spot.position.copy(ray.position);
            spot.target.position.copy(aim);
            spot.color.copy(tint);
            spot.intensity = 19 * power;
        }
    });
}

// ===== Banco de herramientas: tablero, carro con osciloscopio, y el gabinete que controla al brazo =====
const scopeCanvas = document.createElement('canvas');
scopeCanvas.width = 192;
scopeCanvas.height = 128;
const scopeTexture = new THREE.CanvasTexture(scopeCanvas);
scopeTexture.colorSpace = THREE.SRGBColorSpace;
// (se redibuja seguido: sin copias reducidas, que habría que rehacer cada vez)
scopeTexture.generateMipmaps = false;
scopeTexture.minFilter = THREE.LinearFilter;

// la pantalla del osciloscopio: una onda que avanza y, debajo, un tren de pulsos
function drawScope(t) {
    const g = scopeCanvas.getContext('2d');
    const w = scopeCanvas.width;
    const h = scopeCanvas.height;
    g.fillStyle = '#03110f';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(79,198,206,.22)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= w; x += 24) {
        g.moveTo(x + 0.5, 0);
        g.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += 16) {
        g.moveTo(0, y + 0.5);
        g.lineTo(w, y + 0.5);
    }
    g.stroke();
    const trace = (color, thick, level) => {
        g.strokeStyle = color;
        g.lineWidth = thick;
        g.beginPath();
        for (let x = 0; x <= w; x += 3) {
            if (x) g.lineTo(x, level(x));
            else g.moveTo(x, level(x));
        }
        g.stroke();
    };
    const swell = 0.75 + 0.25 * Math.sin(t * 0.7);
    const sine = (x) => h * 0.36 - Math.sin(x * 0.085 + t * 4) * h * 0.2 * swell;
    trace('rgba(126,243,197,.35)', 5, sine);
    trace('#b8ffe2', 1.6, sine);
    trace('rgba(255,170,90,.9)', 1.6, (x) => h * 0.8 - (Math.sin(x * 0.07 - t * 2.6) > 0.25 ? h * 0.13 : 0));
    scopeTexture.needsUpdate = true;
}

// El plano del brazo que cuelga en la pared: el mismo brazo del taller, con sus dos tramos (L1 y L2)
// y los ángulos que calcula para alcanzar un punto.
function drawPlan(g, w, h) {
    const u = w / 640;
    const ink = 'rgba(198,238,255,.95)';
    const soft = 'rgba(150,215,255,.5)';
    const paper = g.createLinearGradient(0, 0, w, h);
    paper.addColorStop(0, '#08263d');
    paper.addColorStop(1, '#051626');
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);

    // cuadrícula y marco
    g.lineWidth = u;
    for (let i = 0; i * 16 * u <= w; i++) {
        g.strokeStyle = i % 5 ? 'rgba(140,205,255,.07)' : 'rgba(140,205,255,.17)';
        g.beginPath();
        g.moveTo(i * 16 * u, 0);
        g.lineTo(i * 16 * u, h);
        g.moveTo(0, i * 16 * u);
        g.lineTo(w, i * 16 * u);
        g.stroke();
    }
    g.strokeStyle = soft;
    g.lineWidth = 1.5 * u;
    g.strokeRect(14 * u, 14 * u, w - 28 * u, h - 28 * u);

    const P = (x, y) => [x * u, y * u];
    const line = (points, dash) => {
        g.setLineDash(dash ? dash.map((d) => d * u) : []);
        g.beginPath();
        points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
        g.setLineDash([]);
    };
    const circle = ([x, y], r) => {
        g.beginPath();
        g.arc(x, y, r * u, 0, Math.PI * 2);
        g.stroke();
    };
    const label = (text, [x, y], size = 13, weight = 500) => {
        g.font = `${weight} ${size * u}px Sora, sans-serif`;
        g.fillText(text, x, y);
    };
    // tramo del brazo: dos líneas paralelas cerradas por medias vueltas
    const link = ([ax, ay], [bx, by], r) => {
        const a = Math.atan2(by - ay, bx - ax);
        g.beginPath();
        g.arc(ax, ay, r * u, a + Math.PI / 2, a - Math.PI / 2);
        g.arc(bx, by, r * u, a - Math.PI / 2, a + Math.PI / 2);
        g.closePath();
        g.stroke();
    };

    // el piso y la base
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.lineWidth = 2 * u;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    line([P(52, 330), P(400, 330)]);
    g.lineWidth = u;
    g.strokeStyle = soft;
    for (let x = 60; x < 400; x += 14) line([P(x, 332), P(x - 9, 344)]);
    g.strokeStyle = ink;
    g.lineWidth = 2 * u;
    line([P(102, 330), P(118, 300), P(182, 300), P(198, 330)]);
    line([P(130, 300), P(130, 246)]);
    line([P(170, 300), P(170, 246)]);

    // hombro, codo y muñeca, a escala de los tramos reales: L1 = 1,9 y L2 = 1,6
    const J1 = P(150, 233);
    const J2 = P(150 + 174.8 * Math.cos(1.082), 233 - 174.8 * Math.sin(1.082));
    const J3 = [J2[0] + 147.2 * u * Math.cos(0.489), J2[1] + 147.2 * u * Math.sin(0.489)];
    link(J1, J2, 15);
    link(J2, J3, 12);
    [[J1, 21], [J2, 17], [J3, 11]].forEach(([joint, r]) => {
        g.fillStyle = '#06192a';
        g.beginPath();
        g.arc(joint[0], joint[1], r * u, 0, Math.PI * 2);
        g.fill();
        circle(joint, r);
        circle(joint, r * 0.36);
    });
    // la pinza
    const aim = 0.489;
    [-1, 1].forEach((side) => {
        const nx = Math.cos(aim + Math.PI / 2) * side * 9 * u;
        const ny = Math.sin(aim + Math.PI / 2) * side * 9 * u;
        line([[J3[0] + nx + Math.cos(aim) * 9 * u, J3[1] + ny + Math.sin(aim) * 9 * u], [J3[0] + nx + Math.cos(aim) * 34 * u, J3[1] + ny + Math.sin(aim) * 34 * u]]);
    });

    // líneas de referencia, ángulos y alcance
    g.lineWidth = 1.2 * u;
    g.strokeStyle = soft;
    line([J1, [J1[0] + 120 * u, J1[1]]], [5, 5]);
    line([J2, [J2[0] + 86 * u * Math.cos(1.082), J2[1] - 86 * u * Math.sin(1.082)]], [5, 5]);
    line([J1, J3], [9, 6]);
    g.strokeStyle = '#ffc36a';
    g.beginPath();
    g.arc(J1[0], J1[1], 54 * u, -1.082, 0);
    g.stroke();
    g.beginPath();
    g.arc(J2[0], J2[1], 46 * u, -1.082, 0.489);
    g.stroke();
    g.fillStyle = '#ffc36a';
    g.textBaseline = 'middle';
    label('θ₁', [J1[0] + 62 * u, J1[1] - 26 * u], 17, 600);
    label('θ₂', [J2[0] + 52 * u, J2[1] - 12 * u], 17, 600);

    // cotas
    g.fillStyle = ink;
    label('L1 = 1,90', [J1[0] - 22 * u, (J1[1] + J2[1]) / 2 - 26 * u], 13);
    label('L2 = 1,60', [(J2[0] + J3[0]) / 2 + 6 * u, (J2[1] + J3[1]) / 2 - 26 * u], 13);
    label('r', [(J1[0] + J3[0]) / 2 + 10 * u, (J1[1] + J3[1]) / 2 + 14 * u], 14, 600);

    // vista de arriba: el giro de la base
    const top = P(520, 112);
    g.strokeStyle = ink;
    g.lineWidth = 2 * u;
    circle(top, 50);
    circle(top, 16);
    g.lineWidth = 1.2 * u;
    g.strokeStyle = soft;
    line([[top[0] - 66 * u, top[1]], [top[0] + 66 * u, top[1]]], [5, 5]);
    line([[top[0], top[1] - 66 * u], [top[0], top[1] + 66 * u]], [5, 5]);
    g.strokeStyle = ink;
    g.lineWidth = 2 * u;
    line([top, [top[0] + 50 * u * Math.cos(-0.7), top[1] + 50 * u * Math.sin(-0.7)]]);
    g.strokeStyle = '#ffc36a';
    g.lineWidth = 1.2 * u;
    g.beginPath();
    g.arc(top[0], top[1], 32 * u, -0.7, 0);
    g.stroke();
    g.fillStyle = '#ffc36a';
    label('θ₀', [top[0] + 36 * u, top[1] - 14 * u], 15, 600);
    g.fillStyle = ink;
    g.textAlign = 'center';
    label('giro de la base', [top[0], top[1] + 84 * u], 12);

    // el rótulo
    g.strokeStyle = soft;
    g.lineWidth = 1.5 * u;
    g.strokeRect(w - 236 * u, h - 100 * u, 222 * u, 86 * u);
    line([[w - 236 * u, h - 62 * u], [w - 14 * u, h - 62 * u]]);
    g.textAlign = 'left';
    g.letterSpacing = `${2 * u}px`;
    label('BRAZO · 3 EJES', [w - 224 * u, h - 80 * u], 16, 600);
    g.letterSpacing = '0px';
    label('Cinemática inversa · esc. 1:10', [w - 224 * u, h - 46 * u], 11.5);
    label('Taller A. Ibarra · rev. 04', [w - 224 * u, h - 28 * u], 11.5);
}

function buildTools() {
    const grip = (color) => std(color, 0.6);
    const steel = M.steel;

    // tablero con las herramientas colgadas, en la pared del fondo
    const board = group(0.66, 2.95, -6.17);
    board.add(box(1.4, 1.7, 0.05, std(0x111821, 0.9), 0.02));
    board.add(at(box(1.46, 0.05, 0.08, M.trim, 0.02), 0, 0.875, 0.01), at(box(1.46, 0.05, 0.08, M.trim, 0.02), 0, -0.875, 0.01));
    // llave de boca y martillo
    const wrench = group(-0.52, 0.22, 0.05);
    wrench.rotation.z = 0.1;
    wrench.add(at(box(0.07, 0.56, 0.025, steel, 0.012), 0, -0.06, 0), at(torus(0.075, 0.028, steel, 8, 20), 0, 0.28, 0));
    const hammer = group(-0.27, 0.2, 0.06);
    hammer.add(at(box(0.05, 0.6, 0.04, std(0x8a5a2b, 0.8), 0.015), 0, -0.07, 0), at(box(0.26, 0.1, 0.09, steel, 0.02), 0.02, 0.28, 0));
    board.add(wrench, hammer);
    // destornilladores
    [[0xd6362e, -0.04, 0.3], [0xf2c230, 0.1, 0.26], [C.teal, 0.24, 0.22]].forEach(([color, x, shaft]) => {
        board.add(at(cyl(0.038, 0.044, 0.22, grip(color), 12), x, 0.42, 0.06), at(cyl(0.013, 0.013, shaft, steel, 6), x, 0.31 - shaft / 2, 0.06));
    });
    // pinza
    const pliers = group(0.5, 0.2, 0.06);
    [-1, 1].forEach((side) => {
        const half = group();
        half.rotation.z = side * 0.13;
        half.add(at(box(0.036, 0.26, 0.03, steel, 0.01), 0, 0.19, 0), at(box(0.048, 0.34, 0.036, grip(0x2a4fb5), 0.016), 0, -0.13, 0));
        pliers.add(half);
    });
    board.add(pliers);
    // abajo: regla, cinta aisladora, estaño y tester
    board.add(at(box(0.8, 0.055, 0.015, grip(0xf2c230), 0.005), -0.2, -0.36, 0.045));
    board.add(at(torus(0.1, 0.045, std(0x14181e, 0.7), 10, 24), 0.46, -0.44, 0.07), at(torus(0.07, 0.035, steel, 8, 20), 0.18, -0.62, 0.065));
    const tester = group(-0.44, -0.62, 0.06);
    tester.add(box(0.2, 0.32, 0.06, grip(0xf2a81d), 0.03), at(box(0.14, 0.09, 0.012, glow(C.green, 0.9), 0.01), 0, 0.08, 0.032));
    const dial = at(cyl(0.05, 0.05, 0.02, M.black, 14), 0, -0.05, 0.038);
    dial.rotation.x = Math.PI / 2;
    tester.add(dial);
    board.add(tester);
    // la luz del tablero
    board.add(at(box(1.2, 0.035, 0.07, glow(0xffe9c4, 2.2), 0.012), 0, 0.94, 0.09), at(pointLight(0xffe2b8, 4, 3.4), 0, 0.5, 0.7));
    room.add(board);

    // carro de herramientas, con el osciloscopio encima
    const cart = group(0.72, 0, -5.62);
    cart.add(at(box(1.0, 0.94, 0.72, std(0xb3261e, 0.45, 0.35), 0.04), 0, 0.63, 0), at(box(1.04, 0.05, 0.76, M.black, 0.02), 0, 1.125, 0));
    [0.94, 0.72, 0.5, 0.27].forEach((y, i) => {
        cart.add(at(box(0.9, i < 3 ? 0.18 : 0.2, 0.03, std(0x8f1d17, 0.5, 0.3), 0.012), 0, y, 0.362), at(box(0.6, 0.026, 0.034, steel, 0.01), 0, y + 0.04, 0.384));
    });
    [[-0.42, -0.28], [0.42, -0.28], [-0.42, 0.28], [0.42, 0.28]].forEach(([x, z]) => {
        const wheel = at(cyl(0.075, 0.075, 0.05, M.black, 14), x, 0.075, z);
        wheel.rotation.z = Math.PI / 2;
        cart.add(wheel, at(box(0.05, 0.08, 0.05, steel, 0.01), x, 0.15, z));
    });
    const scope = group(0.02, 1.15, 0.02);
    scope.add(at(box(0.62, 0.38, 0.32, std(0x202833, 0.6, 0.3), 0.03), 0, 0.19, 0), at(box(0.37, 0.26, 0.012, M.black, 0.01), -0.1, 0.2, 0.162));
    scope.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.22), new THREE.MeshBasicMaterial({ map: scopeTexture })), -0.1, 0.2, 0.17));
    [0.29, 0.19, 0.09].forEach((y, i) => {
        const knob = at(cyl(i < 2 ? 0.034 : 0.026, i < 2 ? 0.034 : 0.026, 0.035, steel, 14), 0.2, y, 0.17);
        knob.rotation.x = Math.PI / 2;
        scope.add(knob);
    });
    scope.add(at(box(0.022, 0.022, 0.012, glow(C.green, 3), 0.005), 0.27, 0.32, 0.162));
    cart.add(scope);

    // el gabinete del controlador del brazo, en el rincón, con su baliza
    const control = group(5.85, 0, -5.62);
    control.add(at(box(1.0, 2.5, 0.84, std(0x18202a, 0.55, 0.5), 0.04), 0, 1.25, 0), at(box(0.88, 2.24, 0.03, std(0x202a36, 0.5, 0.5), 0.015), 0, 1.3, 0.425));
    control.add(at(box(0.045, 0.3, 0.05, steel, 0.015), 0.35, 1.25, 0.46));
    for (let i = 0; i < 5; i++) control.add(at(box(0.56, 0.022, 0.02, M.black, 0.006), -0.08, 0.4 + i * 0.065, 0.445));
    control.add(at(box(0.56, 0.34, 0.02, M.black, 0.012), -0.08, 2.04, 0.445), at(box(0.36, 0.05, 0.02, glow(C.teal, 1.3), 0.008), -0.11, 1.97, 0.46));
    const status = [[C.green, -0.26], [C.teal, -0.14], [C.orange, -0.02]].map(([color, x]) => at(box(0.06, 0.06, 0.02, glow(color, 3), 0.012), x, 2.11, 0.46));
    control.add(...status, at(box(0.2, 0.2, 0.012, grip(0xf2c230), 0.02), 0.3, 2.06, 0.445));
    control.add(at(cyl(0.1, 0.12, 0.06, M.metal, 16), 0, 2.53, 0), at(cyl(0.07, 0.07, 0.13, glow(C.orange, 2.2), 16), 0, 2.62, 0));
    // (la luz naranja del tablero titila en la versión completa; en la liviana queda fija, unida al resto)
    status[2].userData.live = !lite;

    // el cable que va del gabinete al brazo corre por el piso, bajo un cubrecable que dobla en escuadra
    const rubber = std(0x232b36, 0.8);
    const mark = std(0xd9aa1e, 0.7);
    const cover = group();
    cover.add(at(box(2.2, 0.06, 0.26, rubber, 0.025), 4.78, 0.03, -1.4), at(box(2.1, 0.012, 0.05, mark, 0.004), 4.78, 0.062, -1.4));
    cover.add(at(box(0.26, 0.06, 3.72, rubber, 0.025), 5.85, 0.03, -3.32), at(box(0.05, 0.012, 3.6, mark, 0.004), 5.85, 0.062, -3.32));
    cover.add(at(box(0.36, 0.075, 0.36, rubber, 0.03), 5.85, 0.0375, -1.4));
    room.add(cart, control, cover);

    if (lite) {
        shade(5.85, -5.62, 1.8, 1.7);
        shade(0.72, -5.62, 1.8, 1.6);
    }

    // el plano del brazo, en la pared de la izquierda (lleva texto: se dibuja con la tipografía cargada)
    room.add(at(box(0.06, 1.62, 2.42, M.black, 0.03), -6.18, 3.6, -4.5));
    typed.push(() => {
        const plan = at(new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.5), new THREE.MeshBasicMaterial({ map: canvasTexture(lite ? 640 : 1280, lite ? 417 : 834, drawPlan) })), -6.145, 3.6, -4.5);
        plan.rotation.y = Math.PI / 2;
        plan.material.color.setScalar(0.92);
        room.add(plan);
    });

    drawScope(0);
    let scopeAt = 0;
    updates.push((t) => {
        if (!lite) status[2].visible = Math.sin(t * 2.2) > -0.3;
        // la pantalla del osciloscopio se redibuja unas doce veces por segundo
        if (reduced || t - scopeAt < 0.08) return;
        scopeAt = t;
        drawScope(t);
    });
}

// ===== Paredes: carteles, estantes y el panel de actividad =====
const ledCanvas = document.createElement('canvas');
ledCanvas.width = 53 * 16;
ledCanvas.height = 7 * 16;
const ledTexture = new THREE.CanvasTexture(ledCanvas);
ledTexture.colorSpace = THREE.SRGBColorSpace;
const LED_COLORS = ['#101a22', '#125058', '#1f8a94', '#3db9c2', '#8ff1f6'];

function drawLeds(levelAt) {
    const g = ledCanvas.getContext('2d');
    g.fillStyle = '#05080c';
    g.fillRect(0, 0, ledCanvas.width, ledCanvas.height);
    for (let w = 0; w < 53; w++) {
        for (let d = 0; d < 7; d++) {
            g.fillStyle = LED_COLORS[levelAt(w, d)];
            g.beginPath();
            rounded(g, w * 16 + 3, d * 16 + 3, 10, 10, 3);
            g.fill();
        }
    }
    ledTexture.needsUpdate = true;
}

function buildWalls() {
    if (lite) {
        shade(3.3, -5.5, 4.8, 2.4);
    }

    // estante y gabinete bajo el panel
    room.add(at(box(3.8, 1.3, 1.3, M.metal, 0.06), 3.3, 0.65, -5.55));
    [2.35, 3.3, 4.25].forEach((x) => room.add(at(box(0.9, 1.0, 0.04, M.steel, 0.02), x, 0.66, -4.89), at(box(0.3, 0.03, 0.03, glow(C.teal, 1.6), 0.01), x, 1.02, -4.86)));
    room.add(at(box(0.9, 0.4, 0.45, std(0xc0392b, 0.6, 0.2), 0.05), 2.3, 1.5, -5.5), at(box(0.5, 0.05, 0.06, M.steel, 0.02), 2.3, 1.76, -5.5));
    room.add(at(box(0.4, 0.5, 0.3, std(0xf2c230, 0.6), 0.05), 3.4, 1.55, -5.55), at(box(0.3, 0.18, 0.02, glow(C.green, 1.2), 0.01), 3.4, 1.62, -5.39));
    room.add(at(cyl(0.14, 0.16, 0.4, M.steel), 4.3, 1.5, -5.6), at(cyl(0.02, 0.02, 0.5, M.steel, 8), 4.3, 1.9, -5.6));

    room.add(at(box(3.8, 0.08, 0.7, M.wood, 0.03), 3.3, 2.85, -5.85));
    [[0x4c8dff, 2.0, 0.5], [0xe6b04a, 2.2, 0.62], [0xdfe7ee, 2.4, 0.44], [0x35c98a, 2.6, 0.56], [0x9b6bff, 4.5, 0.52], [0xff8a2b, 4.7, 0.4]].forEach(([color, x, h]) => {
        room.add(at(box(0.16, h, 0.44, std(color, 0.8), 0.02), x, 2.89 + h / 2, -5.85));
    });
    // un robotito de adorno
    const toy = group(3.4, 2.89, -5.82);
    toy.add(at(box(0.36, 0.34, 0.26, M.white, 0.06), 0, 0.22, 0), at(box(0.3, 0.24, 0.24, M.white, 0.06), 0, 0.54, 0));
    toy.add(at(box(0.06, 0.06, 0.02, glow(C.teal, 3), 0.01), -0.07, 0.56, 0.13), at(box(0.06, 0.06, 0.02, glow(C.teal, 3), 0.01), 0.07, 0.56, 0.13));
    toy.add(at(cyl(0.012, 0.012, 0.14, M.steel, 6), 0, 0.73, 0), at(ball(0.03, glow(C.orange, 3), 10), 0, 0.81, 0));
    room.add(toy);

    // panel de LEDs con la actividad de GitHub
    room.add(at(box(4.5, 0.86, 0.08, M.black, 0.03), 3.3, 4.4, -6.16));
    const leds = at(new THREE.Mesh(new THREE.PlaneGeometry(4.3, 4.3 * (7 / 53)), new THREE.MeshBasicMaterial({ map: ledTexture })), 3.3, 4.4, -6.11);
    leds.material.color.setScalar(1.25);
    room.add(leds);
    drawLeds((w, d) => ((w * 7 + d * 3) % 11 === 0 ? 1 : 0));

    // estante con bobinas de filamento y cuadros de los proyectos, en la pared izquierda
    room.add(at(box(0.7, 0.08, 2.4, M.wood, 0.03), -5.85, 2.1, 2.5));
    [[C.gold, 1.75], [C.teal, 2.5], [C.white, 3.25]].forEach(([color, z]) => {
        const s = at(spool(color, 0.36, 0.22), -5.85, 2.5, z);
        s.rotation.y = 0.5 - Math.PI / 2;
        room.add(s);
    });
    [['orbita', 3.55, 1.95], ['fadely', 3.55, 3.05], ['hefesto', 4.65, 1.95], ['arduino-iot', 4.65, 3.05]].forEach(([name, y, z]) => {
        const logo = at(new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.74), new THREE.MeshBasicMaterial({ map: image(`assets/projects/${name}-logo.webp`), transparent: true })), -6.15, y, z);
        logo.rotation.y = Math.PI / 2;
        room.add(at(box(0.06, 0.9, 0.9, M.black, 0.03), -6.18, y, z), logo);
    });
}

// los carteles necesitan la tipografía ya cargada
function buildSigns() {
    const name = at(neonSign('ALEXANDER IBARRA', 1.0, { color: '#4fc6ce', spacing: 14, frame: true }), -2.3, 5.62, -6.18);
    const tag = at(neonSign('robótica · apps · web', 0.56, { color: '#b9c8ff', weight: 300, size: 120 }), 3.3, 5.5, -6.18);
    const github = at(neonSign('actividad en GitHub', 0.3, { color: '#7fe3ea', weight: 400, size: 110 }), 3.3, 3.78, -6.18);
    const hefesto = at(neonSign('HEFESTO 3D', 0.6, { color: '#e6b04a', spacing: 10, size: 130 }), -6.18, 5.2, -1.3);
    hefesto.rotation.y = Math.PI / 2;
    const orbita = at(neonSign('Órbita', 0.5, { color: '#6ea4ff', size: 130 }), -4.75, 4.6, -6.18);
    room.add(name, tag, github, hefesto, orbita);
    // el resto de lo que lleva texto: la serigrafía del Arduino y el plano del brazo
    typed.forEach((draw) => draw());
    // El resplandor de cada cartel sobre su pared: en la versión liviana va pintado con el resto de la luz;
    // en la completa es una mancha de color que se suma sobre la pared, detrás del cartel.
    if (lite) {
        room.add(at(pointLight(C.teal, 3.2, 5), -2.3, 5.6, -5.3), at(pointLight(0xb9c8ff, 1.6, 4), 3.3, 5.5, -5.4));
        room.add(at(pointLight(C.gold, 2.2, 4), -5.4, 5.2, -1.3), at(pointLight(C.blue, 1.2, 3), -4.75, 4.6, -5.5));
    } else {
        [[C.teal, 8.6, 3.2, 0.15, -2.3, 5.5, -6.19, 0], [0xb9c8ff, 5.6, 2.1, 0.08, 3.3, 5.45, -6.19, 0], [C.blue, 2.8, 1.7, 0.1, -4.75, 4.6, -6.19, 0], [C.gold, 5.0, 2.0, 0.07, -6.19, 5.2, -1.3, Math.PI / 2]].forEach(([color, w, h, opacity, x, y, z, turn]) => {
            const wash = at(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: spotTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })), x, y, z);
            wash.rotation.y = turn;
            room.add(wash);
        });
    }

    // los dos puestos sueltos llevan su cartel flotando
    [['Fadely', '#ff6a5c', true, -4.4, 4.45, 3.9], ['Arduino IOT', '#ff9a3d', false, 3.8, 3.1, 3.5]].forEach(([text, color, italic, x, y, z]) => {
        const label = neonSign(text, 0.5, { color, italic, size: 130 });
        const sprite = at(new THREE.Sprite(new THREE.SpriteMaterial({ map: label.material.map, transparent: true, depthWrite: false })), x, y, z);
        sprite.material.userData.neon = lite ? 1.8 : 1.3;
        sprite.material.color.setScalar(0);
        neons.splice(neons.indexOf(label.material), 1, sprite.material);
        sprite.scale.set(label.geometry.parameters.width, label.geometry.parameters.height, 1);
        room.add(sprite);
        updates.push((t) => {
            if (!reduced) sprite.position.y = y + Math.sin(t * 1.2 + x) * 0.05;
            sprite.material.opacity = clamp((camera.position.distanceTo(sprite.position) - 8) / 5, 0, 1);
        });
    });

    // poste con flechas: la navegación dentro de la escena
    const post = group(0.3, 0, 5.3);
    post.add(at(cyl(0.3, 0.36, 0.1, M.metal), 0, 0.05, 0), at(cyl(0.06, 0.06, 3.1, M.steel, 12), 0, 1.6, 0), at(ball(0.1, glow(C.teal, 3)), 0, 3.2, 0));
    [['Proyectos', '#4fc6ce', 2.75, 0.5, 'orbita'], ['Sobre mí', '#b08cff', 2.15, 0.9, 'sobre-mi'], ['Contacto', '#ff9a3d', 1.55, 0.2, 'contacto']].forEach(([text, color, y, turn, id]) => {
        const board = at(neonSign(text, 0.52, { color, frame: true, size: 120, weight: 500 }), 0.75, y, 0.08);
        const arrow = group(0, 0, 0);
        arrow.rotation.y = turn;
        arrow.add(board);
        post.add(arrow);
        const target = at(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 0.3), new THREE.MeshBasicMaterial({ visible: false })), 0.75, y, 0.08);
        target.userData = { id, label: text };
        arrow.add(target);
        hits.push(target);
    });
    room.add(post);
    if (lite) {
        post.add(at(halo(C.teal, 0.8, 0.5), 0, 3.2, 0));
        shade(0.3, 5.3, 1.6, 1.6);
    }

    // a qué distancia del brazo quedó cada cartel: la onda de la entrada los enciende a medida que los alcanza
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
        if (o.material && neons.includes(o.material)) o.material.userData.away = o.getWorldPosition(tmpA).distanceTo(SPARK);
    });
    neons.forEach((m) => { m.userData.away ??= 8; });
}

// ===== Ambiente: piso espejado, brillos, polvo y estrellas =====
function buildAmbient() {
    if (!lite) {
        // El suelo refleja el taller como un piso pulido, no como un espejo: el reflejo sale desenfocado y
        // estirado hacia el que mira, así las luces dejan una estela en vez de una copia invertida.
        const polished = {
            name: 'Piso',
            uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
            vertexShader: Reflector.ReflectorShader.vertexShader,
            fragmentShader: `
                uniform vec3 color;
                uniform sampler2D tDiffuse;
                varying vec4 vUv;
                #include <logdepthbuf_pars_fragment>
                void main() {
                    #include <logdepthbuf_fragment>
                    vec2 uv = vUv.xy / vUv.w;
                    vec3 sum = texture2D( tDiffuse, uv ).rgb * 2.0;
                    for ( int i = 0; i < 6; i ++ ) {
                        float turn = float( i ) * 1.0472;
                        sum += texture2D( tDiffuse, uv + vec2( cos( turn ) * 0.0035, sin( turn ) * 0.008 ) ).rgb * 1.5;
                        sum += texture2D( tDiffuse, uv + vec2( cos( turn + 0.5236 ) * 0.007, sin( turn + 0.5236 ) * 0.017 ) ).rgb;
                    }
                    gl_FragColor = vec4( sum / 17.0 * color, 1.0 );
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
        };
        mirror = at(new Reflector(new THREE.CircleGeometry(70, 48), { clipBias: 0.003, textureWidth: 768, textureHeight: 768, multisample: 0, color: 0x9aa6b8, shader: polished }), 0, -0.5, 0);
        mirror.rotation.x = -Math.PI / 2;
        scene.add(mirror);

        // velo que apaga el reflejo a medida que se aleja del taller
        const veil = canvasTexture(512, 512, (g, w) => {
            const grad = g.createRadialGradient(w / 2, w / 2, w * 0.05, w / 2, w / 2, w / 2);
            grad.addColorStop(0, 'rgba(4,6,10,.62)');
            grad.addColorStop(0.26, 'rgba(4,6,10,.86)');
            grad.addColorStop(0.55, 'rgba(4,6,10,1)');
            g.fillStyle = grad;
            g.fillRect(0, 0, w, w);
        });
        const fade = at(new THREE.Mesh(new THREE.CircleGeometry(70, 48), new THREE.MeshBasicMaterial({ map: veil, transparent: true, depthWrite: false })), 0, -0.49, 0);
        fade.rotation.x = -Math.PI / 2;
        scene.add(fade);

        // La cuadrícula del piso sigue más allá de la plataforma, con las mismas líneas, y se va apagando
        // con la distancia: el taller queda apoyado en un plano sin fin en vez de flotar en la nada.
        const cell = canvasTexture(64, 64, (g, w) => {
            g.fillStyle = '#000';
            g.fillRect(0, 0, w, w);
            g.fillStyle = '#fff';
            g.fillRect(0, 0, w, 1.5);
            g.fillRect(0, 0, 1.5, w);
        });
        cell.wrapS = cell.wrapT = THREE.RepeatWrapping;
        cell.repeat.setScalar(80);
        const reach = canvasTexture(256, 256, (g, w) => {
            const grad = g.createRadialGradient(w / 2, w / 2, w * 0.07, w / 2, w / 2, w * 0.27);
            grad.addColorStop(0, '#fff');
            grad.addColorStop(1, '#000');
            g.fillStyle = grad;
            g.fillRect(0, 0, w, w);
        });
        const plain = at(new THREE.Mesh(new THREE.PlaneGeometry(130, 130), new THREE.MeshBasicMaterial({ map: cell, alphaMap: reach, color: C.teal, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), 0, -0.485, 0);
        plain.rotation.x = -Math.PI / 2;
        plain.renderOrder = 1;
        scene.add(plain);
    } else {
        // sin espejo: el resplandor del taller sobre el suelo va pintado en una textura
        const spill = canvasTexture(512, 512, (g, w) => {
            const unit = w / 44;
            const mid = w / 2;
            const half = 6.5 * unit;
            g.fillStyle = '#04060a';
            g.fillRect(0, 0, w, w);
            g.globalCompositeOperation = 'lighter';
            const wash = (color, x, z, radius) => {
                const grad = g.createRadialGradient(mid + x * unit, mid + z * unit, 0, mid + x * unit, mid + z * unit, radius * unit);
                grad.addColorStop(0, color);
                grad.addColorStop(1, 'rgba(0,0,0,0)');
                g.fillStyle = grad;
                g.fillRect(0, 0, w, w);
            };
            wash('rgba(79,198,206,.2)', 0, 0, 19);
            wash('rgba(110,164,255,.12)', -4, 9, 11);
            wash('rgba(155,107,255,.12)', 10, -3, 11);
            wash('rgba(255,138,43,.1)', 8, 7, 9);
            // el borde encendido de la plataforma, reflejado: solo la sombra difusa de un marco dibujado fuera del lienzo
            g.shadowColor = 'rgba(79,198,206,.8)';
            g.shadowBlur = 2.2 * unit;
            g.shadowOffsetX = w * 2;
            g.lineWidth = 0.7 * unit;
            g.strokeRect(mid - half - w * 2, mid - half, half * 2, half * 2);
            // la cuadrícula del piso sigue más allá de la plataforma, con las mismas líneas, y se apaga con la distancia
            const lines = document.createElement('canvas');
            lines.width = lines.height = w;
            const l = lines.getContext('2d');
            l.strokeStyle = 'rgba(79,198,206,.3)';
            l.lineWidth = 1;
            l.beginPath();
            for (let k = -13; k <= 13; k++) {
                const p = Math.round(mid + k * 1.625 * unit) + 0.5;
                l.moveTo(p, 0);
                l.lineTo(p, w);
                l.moveTo(0, p);
                l.lineTo(w, p);
            }
            l.stroke();
            const mask = l.createRadialGradient(mid, mid, 7 * unit, mid, mid, 21 * unit);
            mask.addColorStop(0, '#000');
            mask.addColorStop(1, 'rgba(0,0,0,0)');
            l.globalCompositeOperation = 'destination-in';
            l.fillStyle = mask;
            l.fillRect(0, 0, w, w);
            g.shadowColor = 'transparent';
            g.drawImage(lines, 0, 0);
        });
        // la textura ocupa solo el centro: más allá el suelo sigue con el color del borde, que es el del fondo
        spill.repeat.setScalar(160 / 44);
        spill.offset.setScalar((1 - 160 / 44) / 2);
        const ground = at(new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshBasicMaterial({ map: spill })), 0, -0.5, 0);
        ground.rotation.x = -Math.PI / 2;
        // se dibuja después del taller, así no se pinta lo que queda tapado
        ground.renderOrder = 1;
        scene.add(ground);
    }

    // bruma de color alrededor del taller
    const haze = (color, x, y, z, size, opacity) => {
        const sprite = at(new THREE.Sprite(new THREE.SpriteMaterial({ map: spotTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), x, y, z);
        sprite.scale.setScalar(size);
        scene.add(sprite);
    };
    if (lite) {
        // la bruma va más allá del borde del suelo: asoma arriba, como un horizonte encendido
        haze(C.teal, -92, 12, -92, 170, 0.55);
        haze(C.violet, 30, 10, -120, 130, 0.3);
    } else {
        haze(C.teal, -13, 7, -15, 34, 0.26);
        haze(C.violet, 15, 3, -18, 38, 0.2);
        haze(C.blue, -18, 2, 8, 30, 0.16);
    }

    const count = lite ? 50 : 190;
    const dust = new Float32Array(count * 3);
    // (en la versión completa el polvo llega hasta por delante del taller, donde pasa la cámara)
    const spread = lite ? 12 : 17;
    for (let i = 0; i < count; i++) dust.set([Math.random() * spread - 6, Math.random() * 6.5, Math.random() * spread - 6], i * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    // (cada mota tiene su número: de ahí salen su tono y el ritmo con que titila)
    dustGeo.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: count }, () => Math.random()), 1));
    let motes;
    if (lite) {
        motes = new THREE.PointsMaterial({ color: 0x9fe6ea, size: 0.03, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
    } else {
        // Versión completa: cada mota es un punto si está en foco y, fuera de foco, se abre en un disco de luz
        // tenue, como las luces lejanas en una foto. Es lo que la lente no puede hacer sola con algo tan chico.
        motes = new THREE.ShaderMaterial({
            uniforms: { focus: { value: 20 }, span: { value: 7 }, tall: { value: 1000 }, time: { value: 0 } },
            vertexShader: `
                uniform float focus;
                uniform float span;
                uniform float tall;
                uniform float time;
                attribute float seed;
                varying float vSoft;
                varying vec3 vTint;
                void main() {
                    vec4 eye = modelViewMatrix * vec4( position, 1.0 );
                    float reach = - eye.z;
                    vSoft = clamp( ( abs( reach - focus ) - span * 0.4 ) / reach, 0.0, 1.0 );
                    // entre turquesa y un blanco cálido, y titilando despacio, cada una a su ritmo
                    vTint = mix( vec3( 0.42, 0.9, 0.95 ), vec3( 1.0, 0.86, 0.66 ), step( 0.72, seed ) ) * ( 0.55 + 0.45 * sin( time * ( 0.5 + seed ) + seed * 40.0 ) );
                    gl_PointSize = min( tall * ( 0.016 / reach + vSoft * ( 0.012 + 0.014 * seed ) ), tall * 0.036 );
                    gl_Position = projectionMatrix * eye;
                }`,
            fragmentShader: `
                varying float vSoft;
                varying vec3 vTint;
                void main() {
                    float d = length( gl_PointCoord - 0.5 ) * 2.0;
                    if ( d > 1.0 ) discard;
                    float disc = mix( 1.0 - d, smoothstep( 1.0, 0.86, d ) * ( 0.7 + 0.3 * d * d ), vSoft );
                    gl_FragColor = vec4( vTint * disc * mix( 0.42, 0.04, sqrt( vSoft ) ), 1.0 );
                }`,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        updates.push((t) => {
            motes.uniforms.focus.value = focal.reach;
            motes.uniforms.span.value = focal.span;
            motes.uniforms.tall.value = composer.renderTarget2.height;
            motes.uniforms.time.value = reduced ? 0 : t;
        });
    }
    scene.add(new THREE.Points(dustGeo, motes));
    if (!reduced) {
        updates.push((t, dt) => {
            for (let i = 0; i < count; i++) {
                dust[i * 3 + 1] += dt * (0.06 + (i % 5) * 0.012);
                if (dust[i * 3 + 1] > 6.6) dust[i * 3 + 1] = 0;
            }
            dustGeo.attributes.position.needsUpdate = true;
        });
    }

    const starCount = lite ? 140 : 300;
    const stars = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
        const v = new THREE.Vector3().setFromSphericalCoords(70 + Math.random() * 40, Math.random() * Math.PI * 0.48, Math.random() * Math.PI * 2);
        stars.set([v.x, v.y, v.z], i * 3);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(stars, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe6ff, size: 0.35, transparent: true, opacity: 0.7, fog: false, depthWrite: false })));
}

let keyLight = null;

function buildLights() {
    // las tres luces de color que bañan todo el taller
    scene.add(at(pointLight(C.violet, 26, 16), 5.5, 5.5, -3.5), at(pointLight(C.teal, 30, 18), -2, 5.6, 2), at(pointLight(0xff9a6a, lite ? 3 : 12, 12), 5, 3.2, 6));
    if (lite) {
        // estas dos solo alumbran lo que se mueve (el brazo, el robot, el dron): un blanco frío con algo de
        // turquesa, como les llega en la versión completa. El resto ya lleva la luz pintada (ver paint).
        scene.add(new THREE.HemisphereLight(0xbdeef2, 0x0e3038, 1.7));
        const sun = new THREE.DirectionalLight(0xdfe9ff, 1.9);
        sun.position.fromArray(BAKE.from);
        scene.add(sun);
        return;
    }
    scene.add(new THREE.HemisphereLight(0x9bbcff, 0x0a0c10, 0.8));
    keyLight = new THREE.DirectionalLight(0xcfe0ff, 1.5);
    keyLight.position.set(9, 15, 11);
    keyLight.target.position.set(-1, 0, -1);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    Object.assign(keyLight.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 42 });
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.03;
    // (el borde de las sombras, más blando)
    keyLight.shadow.radius = 2.5;
    scene.add(keyLight, keyLight.target);
}

const builders = [buildRoom, buildDesk, buildPrinter, buildFadely, buildArduino, buildArm, buildRover, buildDrone, buildTools, buildWalls, buildAmbient, buildLights];
stage(0.14);
for (const [i, build] of builders.entries()) {
    build();
    stage(0.14 + 0.42 * (i + 1) / builders.length);
    await breathe();
}
clock('build', born);

// ---------- mallas unidas (y, en la versión liviana, luz pintada) ----------
// Lo que más pesa en cada cuadro es cuántas mallas hay que mandar a dibujar: cada una es una orden aparte,
// y el taller tiene cientos de piezas. Por eso todo lo que no se mueve se funde en un par de mallas, y
// cada cosa que se mueve, en una sola por parte. En un teléfono flojo pesa además la cuenta de cada píxel:
// ahí la luz se calcula una sola vez, al cargar, y queda guardada como color en cada vértice.
const skyTint = new THREE.Color(BAKE.sky).multiplyScalar(BAKE.ambient);
const soilTint = new THREE.Color(BAKE.ground).multiplyScalar(BAKE.ambient);
const sunTint = new THREE.Color(BAKE.sun).multiplyScalar(BAKE.power);
const sunFrom = new THREE.Vector3().fromArray(BAKE.from).normalize();
const lamps = [];

// los tonos muy altos se aplastan de a poco en vez de quemarse
const soften = (v) => (v < 0.75 ? v : 0.75 + (v - 0.75) / (1 + (v - 0.75) * 3));

function paint(geometry, base, out, offset, ground) {
    const position = geometry.attributes.position.array;
    const normal = geometry.attributes.normal.array;
    for (let i = 0; i < position.length; i += 3) {
        const x = position[i];
        const y = position[i + 1];
        const z = position[i + 2];
        const nx = normal[i];
        const ny = normal[i + 1];
        const nz = normal[i + 2];

        // cielo y sol
        const up = ny * 0.5 + 0.5;
        const facing = Math.max(0, nx * sunFrom.x + ny * sunFrom.y + nz * sunFrom.z);
        const r = soilTint.r + (skyTint.r - soilTint.r) * up + sunTint.r * facing;
        const g = soilTint.g + (skyTint.g - soilTint.g) * up + sunTint.g * facing;
        const b = soilTint.b + (skyTint.b - soilTint.b) * up + sunTint.b * facing;
        let lr = 0;
        let lg = 0;
        let lb = 0;

        // las luces de colores, con la caída que tendrían encendidas
        for (const lamp of lamps) {
            const dx = lamp.x - x;
            const dy = lamp.y - y;
            const dz = lamp.z - z;
            const d2 = dx * dx + dy * dy + dz * dz;
            const far = d2 / (lamp.reach * lamp.reach);
            if (far >= 1) continue;
            const towards = (nx * dx + ny * dy + nz * dz) / Math.sqrt(d2);
            if (towards <= 0) continue;
            const k = towards * (1 - far * far) ** 2 / Math.max(d2, 0.3);
            lr += lamp.r * k;
            lg += lamp.g * k;
            lb += lamp.b * k;
        }

        // sombra: en el piso, bajo los muebles; en lo demás, un poco contra el suelo
        let dim = 1;
        if (ground) {
            for (const blot of shades) {
                const edge = Math.max(Math.abs(x - blot.x) / (blot.w / 2), Math.abs(z - blot.z) / (blot.d / 2));
                dim *= 1 - 0.55 * (1 - smooth(clamp((edge - 0.5) / 0.5, 0, 1)));
            }
        } else if (y >= 0) {
            dim = 0.62 + 0.38 * smooth(clamp(y / 0.9, 0, 1));
        }
        dim /= Math.PI;
        // (el pequeño extra hace que las luces de color también tiñan lo más oscuro, como un reflejo)
        out[offset + i] = soften((base.r * r + (base.r + BAKE.sheen) * lr) * dim);
        out[offset + i + 1] = soften((base.g * g + (base.g + BAKE.sheen) * lg) * dim);
        out[offset + i + 2] = soften((base.b * b + (base.b + BAKE.sheen) * lb) * dim);
    }
}

const fused = {};

function fusable(mesh) {
    const m = mesh.material;
    return !mesh.userData.live && !mesh.userData.merged && (lite ? m.isMeshLambertMaterial || m.isMeshBasicMaterial : m.isMeshStandardMaterial)
        && m.visible && !m.map && !m.emissiveMap && !m.transparent && !m.wireframe && !m.clippingPlanes;
}

// Versión completa: el material de las mallas unidas. Cada vértice trae su color, cuán áspera y cuán metálica
// es su pieza, y la luz propia de las que están encendidas; así un solo material sirve para todo el taller.
function blended(side) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side });
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec2 surface;\nattribute vec3 shine;\nvarying vec2 vSurface;\nvarying vec3 vShine;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvSurface = surface;\n\tvShine = shine;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vSurface;\nvarying vec3 vShine;')
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= vSurface.x;')
            .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor *= vSurface.y;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vShine;');
    };
    return material;
}

function fuse(parent, meshes, world) {
    const groups = new Map();
    for (const mesh of meshes) {
        // Versión liviana: lo quieto ya lleva la luz pintada, así que encendido y apagado van en la misma malla.
        // Versión completa: una malla por lado (las piezas de una sola cara y las de dos).
        const kind = !lite ? 'full' : world || mesh.material.isMeshBasicMaterial ? 'flat' : 'lit';
        const key = `${kind}${mesh.material.side}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(mesh);
    }

    for (const [key, list] of groups) {
        if (!world && list.length < 2) continue;
        let vertices = 0;
        let corners = 0;
        const parts = list.map((mesh) => {
            const faceted = mesh.material.flatShading;
            const geometry = faceted && mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
            if (!world) mesh.updateMatrix();
            geometry.applyMatrix4(world ? mesh.matrixWorld : mesh.matrix);
            if (faceted) geometry.computeVertexNormals();
            vertices += geometry.attributes.position.count;
            corners += geometry.index ? geometry.index.count : geometry.attributes.position.count;
            return { geometry, material: mesh.material };
        });

        const full = key.startsWith('full');
        const lit = full || key.startsWith('lit');
        const position = new Float32Array(vertices * 3);
        const normal = lit ? new Float32Array(vertices * 3) : null;
        const color = new Float32Array(vertices * 3);
        const surface = full ? new Float32Array(vertices * 2) : null;
        const shine = full ? new Float32Array(vertices * 3) : null;
        const index = new (vertices > 65535 ? Uint32Array : Uint16Array)(corners);
        let v = 0;
        let c = 0;
        for (const { geometry, material } of parts) {
            const count = geometry.attributes.position.count;
            position.set(geometry.attributes.position.array, v * 3);
            if (lit) normal.set(geometry.attributes.normal.array, v * 3);
            if (world && material.isMeshLambertMaterial) {
                paint(geometry, material.color, color, v * 3, false);
            } else {
                for (let i = v * 3; i < (v + count) * 3; i += 3) {
                    color[i] = material.color.r;
                    color[i + 1] = material.color.g;
                    color[i + 2] = material.color.b;
                }
            }
            if (full) {
                const lightUp = material.emissiveIntensity;
                for (let i = v; i < v + count; i++) {
                    surface[i * 2] = material.roughness;
                    surface[i * 2 + 1] = material.metalness;
                    shine[i * 3] = material.emissive.r * lightUp;
                    shine[i * 3 + 1] = material.emissive.g * lightUp;
                    shine[i * 3 + 2] = material.emissive.b * lightUp;
                }
            }
            if (geometry.index) {
                const source = geometry.index.array;
                for (let i = 0; i < source.length; i++) index[c++] = source[i] + v;
            } else {
                for (let i = 0; i < count; i++) index[c++] = v + i;
            }
            v += count;
            geometry.dispose();
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        if (lit) geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
        if (full) {
            geometry.setAttribute('surface', new THREE.BufferAttribute(surface, 2));
            geometry.setAttribute('shine', new THREE.BufferAttribute(shine, 3));
        }
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        if (!fused[key]) {
            const side = list[0].material.side;
            if (full) fused[key] = blended(side);
            else fused[key] = new (lit ? THREE.MeshLambertMaterial : THREE.MeshBasicMaterial)({ vertexColors: true, side });
        }
        const merged = new THREE.Mesh(geometry, fused[key]);
        merged.userData.merged = true;
        parent.add(merged);
        for (const mesh of list) {
            mesh.removeFromParent();
            mesh.geometry.dispose();
        }
    }
}

function optimize() {
    scene.updateMatrixWorld(true);

    // (versión liviana) dónde quedó cada luz anotada; las que viajan con algo que se mueve no se pintan
    const spot = new THREE.Vector3();
    for (const { mark, color, distance } of painted) {
        let rides = false;
        mark.traverseAncestors((node) => {
            if (node.userData.dynamic) rides = true;
        });
        if (!rides) {
            mark.getWorldPosition(spot);
            lamps.push({ x: spot.x, y: spot.y, z: spot.z, r: color.r * BAKE.lamps, g: color.g * BAKE.lamps, b: color.b * BAKE.lamps, reach: distance });
        }
        mark.removeFromParent();
    }

    const fixed = [];
    const walk = (node, moving) => {
        const moves = moving || node.userData.dynamic === true;
        const own = [];
        for (const child of [...node.children]) {
            if (!child.isMesh) walk(child, moves);
            else if (fusable(child)) (moves ? own : fixed).push(child);
        }
        // lo que se mueve se une por partes, cada una dentro de su grupo
        if (moves) fuse(node, own, false);
    };
    walk(room, false);
    fuse(room, fixed, true);

    if (!lite) {
        // versión completa: todo lo que tiene cuerpo proyecta y recibe sombra
        room.traverse((o) => {
            if (!o.isMesh || !o.material.isMeshStandardMaterial) return;
            o.castShadow = true;
            o.receiveShadow = true;
        });
        return;
    }

    // el piso queda aparte porque lleva la textura de líneas
    floor.updateMatrix();
    floor.geometry.applyMatrix4(floor.matrix);
    floor.position.set(0, 0, 0);
    floor.rotation.set(0, 0, 0);
    const tint = new Float32Array(floor.geometry.attributes.position.count * 3);
    paint(floor.geometry, new THREE.Color(C.floor), tint, 0, true);
    floor.geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
}

// ---------- posprocesado: la lente, el brillo y el acabado ----------
// (la versión liviana dibuja directo a la pantalla)
let composer = null;
let bloom = null;
let lens = null;
let grade = null;
// de dónde sale la onda que enciende el taller al entrar: la base del brazo
const SPARK = new THREE.Vector3(arm.base.x, 0.4, arm.base.z);
// hasta cuántos píxeles se desenfoca lo que queda fuera de foco (en una pantalla de mil de alto)
const BLUR = 6.5;
if (!lite) {
    const quad = 'varying vec2 vUv;\nvoid main() {\n\tvUv = uv;\n\tgl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n}';
    // De los dos lienzos intermedios, la escena se dibuja en el segundo: es el que suaviza los bordes y el que
    // guarda a qué distancia quedó cada punto (la lente lo necesita para saber qué desenfocar). El otro solo
    // recibe imágenes ya terminadas.
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    composer.renderTarget2.depthBuffer = true;
    composer.renderTarget2.samples = 4;
    composer.renderTarget2.depthTexture = new THREE.DepthTexture(1, 1);
    composer.addPass(new RenderPass(scene, camera));

    // La lente. Hace dos cosas con la distancia de cada punto:
    // - el foco: lo que rodea a lo que se está mirando queda nítido y el resto se desenfoca, más cuanto más lejos
    //   del plano de foco (de cerca, el fondo se ablanda; de lejos, el taller parece una maqueta);
    // - la entrada: al principio el taller es un plano, solo aristas dibujadas, y una onda que sale del brazo lo
    //   va volviendo real a medida que lo alcanza.
    lens = new ShaderPass({
        uniforms: {
            tDiffuse: { value: null }, tDepth: { value: null }, texel: { value: new THREE.Vector2(1, 1) },
            near: { value: camera.near }, far: { value: camera.far },
            focus: { value: 20 }, span: { value: 7 }, blur: { value: 0 },
            unproject: { value: null }, toWorld: { value: null },
            origin: { value: SPARK }, wave: { value: 999 }, sky: { value: 1 },
        },
        vertexShader: quad,
        fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform sampler2D tDepth;
            uniform vec2 texel;
            uniform float near;
            uniform float far;
            uniform float focus;
            uniform float span;
            uniform float blur;
            uniform mat4 unproject;
            uniform mat4 toWorld;
            uniform vec3 origin;
            uniform float wave;
            uniform float sky;
            varying vec2 vUv;
            #include <packing>

            float hash( vec2 p ) {
                vec3 q = fract( vec3( p.xyx ) * 0.1031 );
                q += dot( q, q.yzx + 33.33 );
                return fract( ( q.x + q.y ) * q.z );
            }

            // a qué distancia de la cámara está lo que se ve en ese punto
            float reachAt( vec2 at ) {
                return - perspectiveDepthToViewZ( texture2D( tDepth, at ).x, near, far );
            }

            // cuánto se desenfoca algo a esa distancia, en píxeles: nada dentro de la zona nítida
            float circle( float reach ) {
                return blur * clamp( ( abs( reach - focus ) - span ) / reach, 0.0, 1.0 );
            }

            void main() {
                float depth = texture2D( tDepth, vUv ).x;
                float reach = - perspectiveDepthToViewZ( depth, near, far );
                vec3 color = texture2D( tDiffuse, vUv ).rgb;

                if ( blur > 0.5 ) {
                    float size = circle( reach );
                    // lo desenfocado que está más cerca se derrama sobre lo nítido: se mira alrededor antes de saltear la cuenta
                    float need = size;
                    for ( int i = 0; i < 4; i ++ ) {
                        float turn = float( i ) * 1.5708 + 0.7854;
                        float other = reachAt( vUv + vec2( cos( turn ), sin( turn ) ) * texel * blur * 0.7 );
                        if ( other < reach ) need = max( need, circle( other ) );
                    }
                    if ( need > 0.5 ) {
                        // muestras en espiral, cada vez más lejos; cada una entra si su propio desenfoque llega hasta acá
                        float pace = blur * blur / 60.0;
                        float radius = pace;
                        float angle = hash( gl_FragCoord.xy ) * 6.2832;
                        float total = 1.0;
                        for ( int i = 0; i < 34; i ++ ) {
                            if ( radius > blur ) break;
                            vec2 at = vUv + vec2( cos( angle ), sin( angle ) ) * texel * radius;
                            float other = reachAt( at );
                            float otherSize = circle( other );
                            if ( other > reach ) otherSize = clamp( otherSize, 0.0, size * 2.0 );
                            float weight = smoothstep( radius - 0.5, radius + 0.5, otherSize );
                            color += mix( color / total, texture2D( tDiffuse, at ).rgb, weight );
                            total += 1.0;
                            radius += pace / radius;
                            angle += 2.39996;
                        }
                        color /= total;
                    }
                }

                if ( wave < 900.0 ) {
                    vec3 ink = vec3( 0.2, 0.74, 0.8 );
                    float lit = sky;
                    float front = 0.0;
                    if ( depth < 0.99999 ) {
                        vec4 eye = unproject * vec4( vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 );
                        float away = distance( ( toWorld * vec4( eye.xyz / eye.w, 1.0 ) ).xyz, origin );
                        lit = 1.0 - smoothstep( wave - 1.7, wave, away );
                        // el frente de la onda: una línea fina de luz y, detrás, una estela que se apaga
                        front = exp( - pow( ( away - wave ) / 0.16, 2.0 ) ) + 0.1 * exp( - pow( ( away - wave + 0.9 ) / 0.7, 2.0 ) );
                    }
                    // El plano: las aristas salen de cómo se quiebra la profundidad alrededor del punto. (La inversa de
                    // la distancia cambia parejo a lo largo de una cara plana: donde deja de hacerlo hay un borde.)
                    // Los vecinos se leen a un píxel justo: a medio camino entre dos, cuál toca depende del redondeo.
                    float bend = abs( 1.0 / reachAt( vUv + vec2( texel.x, 0.0 ) ) + 1.0 / reachAt( vUv - vec2( texel.x, 0.0 ) ) - 2.0 / reach )
                        + abs( 1.0 / reachAt( vUv + vec2( 0.0, texel.y ) ) + 1.0 / reachAt( vUv - vec2( 0.0, texel.y ) ) - 2.0 / reach );
                    float edge = smoothstep( 0.0005, 0.0017, bend * reach );
                    vec3 draft = ink * ( edge * 1.2 + 0.008 ) + color * 0.03;
                    color = mix( draft, color, lit ) + ink * front * 1.25 * ( 1.0 - sky );
                }

                gl_FragColor = vec4( color, 1.0 );
            }`,
    });
    lens.uniforms.tDepth.value = composer.renderTarget2.depthTexture;
    lens.uniforms.unproject.value = camera.projectionMatrixInverse;
    lens.uniforms.toWorld.value = camera.matrixWorld;
    lens.uniforms.origin.value = SPARK;
    composer.addPass(lens);

    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.55, 1.0);
    composer.addPass(bloom);

    // El acabado, que es además la pasada que lleva la imagen a la pantalla: las esquinas apenas más oscuras,
    // los colores un pelo separados contra los bordes, un poco más de contraste y un grano muy fino que se mueve.
    grade = new ShaderPass({
        uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.024 } },
        vertexShader: quad,
        fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float time;
            uniform float grain;
            varying vec2 vUv;
            float hash( vec2 p ) {
                vec3 q = fract( vec3( p.xyx ) * 0.1031 );
                q += dot( q, q.yzx + 33.33 );
                return fract( ( q.x + q.y ) * q.z );
            }
            void main() {
                vec2 fromCenter = vUv - 0.5;
                float far = dot( fromCenter, fromCenter );
                vec2 split = fromCenter * far * 0.004;
                vec3 color = vec3( texture2D( tDiffuse, vUv + split ).r, texture2D( tDiffuse, vUv ).g, texture2D( tDiffuse, vUv - split ).b );
                color *= 1.0 - far * 0.35;
                gl_FragColor = vec4( color, 1.0 );
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                gl_FragColor.rgb = mix( gl_FragColor.rgb, smoothstep( 0.0, 1.0, gl_FragColor.rgb ), 0.16 );
                gl_FragColor.rgb += ( hash( gl_FragCoord.xy + fract( time ) * 517.0 ) - 0.5 ) * grain;
            }`,
    });
    composer.addPass(grade);
}

// ---------- cámara: sigue al scroll ----------
const sections = STATIONS.map((s) => document.getElementById(s.id));
let centers = [];
const view = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shift: new THREE.Vector2(), station: 0 };
const goal = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shift: new THREE.Vector2() };
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const lookA = new THREE.Vector3();
const shiftA = new THREE.Vector2();
const pointer = new THREE.Vector2();
const pointerSmooth = new THREE.Vector2();
const UP = new THREE.Vector3(0, 1, 0);
// a qué distancia enfoca la lente y cuánto mide, hacia cada lado, la zona que queda nítida
const focal = { reach: 20, span: 7 };
// el giro a mano: cuánto se pidió (de -1 a 1), el ángulo que lleva la cámara, y el arrastre en curso
const orbit = { goal: 0, angle: 0, held: false, pointer: -1, x: 0, travelled: 0, last: 0, station: 0 };
let width = 1;
let height = 1;
// el lienzo no tiene tamaño (ventana minimizada, o las herramientas de desarrollo tapando la página)
let empty = false;
// La entrada, de 0 a 1. En la versión completa dura más: el taller arranca como un plano y una onda lo enciende.
const INTRO = lite ? 2600 : 4400;
let intro = reduced ? 1 : 0;
// (si la persona ya empezó a recorrer, la entrada se apura)
let hurry = 1;
let started = false;
// Después de la entrada, el plano se puede volver a pedir (ver taller.draft): la onda se recoge hacia el brazo
// y deja el taller dibujado, o vuelve a salir y lo enciende. scan es hasta dónde llega (999: no hay plano).
let drafted = false;
let scan = 999;

// hasta dónde llegó la onda que enciende el taller, en metros desde el brazo: recorre el cuarto con calma
// y después se dispara hacia el horizonte
function waveAt(k) {
    return 19 * smooth(clamp((k - 0.16) / 0.5, 0, 1)) + 150 * clamp((k - 0.56) / 0.44, 0, 1) ** 2.2;
}

function portrait() {
    return width / height < 0.9;
}

function measure() {
    centers = sections.map((el) => (el ? el.offsetTop + el.offsetHeight / 2 : 0));
}

function resize(force) {
    // el lienzo mide lo mismo con o sin las barras del navegador, así en el teléfono no se
    // rehace cada vez que aparecen y desaparecen al deslizar
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    // con tamaño cero no hay dónde dibujar: se espera a que vuelva, sin tocar nada
    empty = !w || !h;
    if (empty) return;
    if (force === true || w !== width || h !== height) {
        width = w;
        height = h;
        renderer.setSize(width, height, false);
        composer?.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }
    measure();
}

function stationPose(i, pos, look, shift) {
    const s = STATIONS[i];
    look.fromArray(s.look);
    pos.fromArray(s.pos);
    shift.fromArray(s.shift);
    if (portrait()) {
        // en vertical la cámara se aleja y el objeto queda en la mitad de arriba
        const [far, lift] = s.tall || [i === 0 || i === STATIONS.length - 1 ? 1.7 : 1.45, i === 0 ? -0.1 : -0.2];
        pos.sub(look).multiplyScalar(far).add(look);
        shift.set(0, lift);
    } else {
        // en pantallas menos apaisadas la cámara retrocede para que el taller entre completo
        pos.sub(look).multiplyScalar(clamp(2.05 / (width / height), 1, 1.6)).add(look);
    }
}

function updateGoal() {
    const mid = scrollY + innerHeight / 2;
    let i = 0;
    while (i < centers.length - 2 && mid > centers[i + 1]) i++;
    const span = centers[i + 1] - centers[i] || 1;
    // la cámara se queda un momento en cada parada antes de seguir viaje
    const t = smooth(clamp(((mid - centers[i]) / span - 0.2) / 0.6, 0, 1));
    stationPose(i, tmpA, lookA, shiftA);
    stationPose(i + 1, tmpB, goal.look, goal.shift);
    goal.pos.lerpVectors(tmpA, tmpB, t);
    // un poco de altura en el trayecto, para pasar por encima de las cosas
    goal.pos.y += Math.sin(t * Math.PI) * 1.2;
    goal.look.lerpVectors(lookA, goal.look, t);
    goal.shift.lerpVectors(shiftA, goal.shift, t);
    view.station = t < 0.5 ? i : i + 1;
}

const raycaster = new THREE.Raycaster();
const shoulder = new THREE.Vector3(arm.base.x, arm.h0, arm.base.z);
let hovered = null;
// ya se movió el mouse: el brazo tiene un puntero al que seguir
let aimed = false;

function pick() {
    raycaster.setFromCamera(pointer, camera);
    const found = raycaster.intersectObjects(hits, false)[0];
    return found ? found.object : null;
}

// La mira: un marco que encuadra el objeto bajo el puntero, como lo marcaría la visión de un robot.
// El dibujo es de la página (ver .reticle); acá se calcula, cuadro a cuadro, qué rectángulo de la pantalla
// ocupa la zona clicable, y el marco se cierra sobre él.
const reticle = touch ? null : document.getElementById('reticle');
const corner = new THREE.Vector3();
const lock = { x: 0, y: 0, w: 0, h: 0, target: null };

function frame() {
    if (!reticle || !hovered) {
        lock.target = null;
        return;
    }
    const { width: w, height: h, depth: d } = hovered.geometry.parameters;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? w / 2 : -w / 2, i & 2 ? h / 2 : -h / 2, i & 4 ? d / 2 : -d / 2).applyMatrix4(hovered.matrixWorld).project(camera);
        // (una esquina detrás de la cámara no tiene lugar en la pantalla: el marco se queda donde estaba)
        if (corner.z > 1) return;
        left = Math.min(left, corner.x);
        right = Math.max(right, corner.x);
        top = Math.min(top, -corner.y);
        bottom = Math.max(bottom, -corner.y);
    }
    const x = clamp((left * 0.5 + 0.5) * width, 10, width - 10);
    const y = clamp((top * 0.5 + 0.5) * height, 10, height - 10);
    const wide = clamp((right * 0.5 + 0.5) * width, 10, width - 10) - x;
    const tall = clamp((bottom * 0.5 + 0.5) * height, 10, height - 10) - y;
    if (lock.target !== hovered) {
        // recién apuntado: arranca más abierto y se cierra
        Object.assign(lock, { target: hovered, x: x - 26, y: y - 26, w: wide + 52, h: tall + 52 });
    }
    lock.x += (x - lock.x) * 0.2;
    lock.y += (y - lock.y) * 0.2;
    lock.w += (wide - lock.w) * 0.2;
    lock.h += (tall - lock.h) * 0.2;
    reticle.style.transform = `translate(${lock.x.toFixed(1)}px, ${lock.y.toFixed(1)}px)`;
    reticle.style.width = `${lock.w.toFixed(1)}px`;
    reticle.style.height = `${lock.h.toFixed(1)}px`;
}

function armTarget() {
    const id = STATIONS[view.station].id;
    arm.wave = damp(arm.wave, id === 'contacto' ? 1 : 0, 3, 0.016);
    if (hovered && hovered.userData.id !== 'sobre-mi') {
        // señala el objeto sobre el que está el puntero
        hovered.getWorldPosition(tmpA);
    } else if ((id === 'inicio' || id === 'sobre-mi' || id === 'contacto') && aimed) {
        // mira hacia donde está el puntero
        raycaster.setFromCamera(pointerSmooth, camera);
        raycaster.ray.at(camera.position.distanceTo(shoulder) * 0.72, tmpA);
    } else if (id === 'inicio' || id === 'sobre-mi' || id === 'contacto') {
        // Sin puntero que seguir (en el teléfono, o antes de mover el mouse) el brazo se luce solo: barre
        // despacio de un lado al otro, de perfil a la cámara.
        const sweep = reduced ? 0.6 : Math.sin(elapsed * 0.55);
        tmpB.setFromMatrixColumn(camera.matrixWorld, 0);
        tmpA.copy(shoulder).addScaledVector(tmpB, sweep * 2.3);
        tmpA.y += 1.2 + (reduced ? 0 : Math.sin(elapsed * 0.8) * 0.5);
        tmpB.copy(camera.position).sub(shoulder).setY(0).normalize();
        tmpA.addScaledVector(tmpB, 0.8);
    } else {
        tmpA.fromArray(STATIONS[view.station].look);
    }
    // el objetivo queda siempre a una distancia cómoda del hombro: el brazo apunta, no se estira
    tmpA.sub(shoulder);
    tmpA.y = clamp(tmpA.y, -0.2, 2.4);
    tmpA.setLength(id === 'arduino' ? 2.9 : id === 'orbita' || id === 'fadely' || id === 'hefesto' ? 2.0 : 2.6).add(shoulder);
    arm.target.lerp(tmpA, 0.1);
}

// ---------- calidad: se ajusta sola según lo que aguante el equipo ----------
// escalones de resolución, del más nítido al más liviano
const steps = [sharpest, 1.5, 1, 0.75].filter((ratio, i, all) => i === 0 || ratio < all[0]);

function setRatio(ratio) {
    renderer.setPixelRatio(ratio);
    composer?.setPixelRatio(ratio);
}

// (versión completa) la lente desenfoca lo que queda fuera de foco
let focused = true;

// Lo que se resigna si el equipo no llega, en orden: primero lo que menos se nota. La versión liviana solo
// baja la resolución. La completa la baja hasta la de una pantalla común, después suelta el foco de la lente,
// después apaga las sombras, después el piso espejado, y recién al final el brillo de los neones, que es lo
// que más se extrañaría.
const ladder = lite
    ? steps.slice(1).map((ratio) => () => setRatio(ratio))
    : [
        ...steps.slice(1).filter((ratio) => ratio >= 1).map((ratio) => () => setRatio(ratio)),
        () => { focused = false; },
        () => { keyLight.castShadow = false; },
        () => { if (mirror) mirror.visible = false; },
        () => setRatio(0.75),
        () => { bloom.enabled = false; },
    ];
// el último escalón al que se puede bajar
const lowest = ladder.length;
let quality = 0;
let idleGap = 0;
let stopped = false;
// (el banco de pruebas puede dejar la calidad fija)
let held = new URLSearchParams(location.search).get('lab') === 'fijo';

function draw() {
    renderer.info.reset();
    if (!composer) {
        renderer.render(scene, camera);
        return;
    }
    // (cada pasada intercambia los dos lienzos: se acomodan antes de empezar, así la escena cae siempre en el que suaviza)
    composer.readBuffer = composer.renderTarget2;
    composer.writeBuffer = composer.renderTarget1;
    composer.render();
}

// cuánto tarda en dibujarse un cuadro, en milisegundos (promedio de varios)
const pixel = new Uint8Array(4);

function frameCost(frames) {
    const gl = renderer.getContext();
    const start = performance.now();
    for (let i = 0; i < frames; i++) {
        draw();
        // leer un píxel obliga a terminar el dibujo antes de seguir
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    }
    return (performance.now() - start) / frames;
}

// no hay forma de que ande fluido: la escena se apaga y queda la foto fija del taller
function giveUp() {
    if (stopped) return;
    stopped = true;
    renderer.setAnimationLoop(null);
    dispatchEvent(new CustomEvent('taller:failed'));
    renderer.forceContextLoss();
}

// baja un escalón
function lower() {
    ladder[quality++]();
}

// Antes de mostrar nada se dibujan un par de cuadros, así todo queda cargado y después no hay tirones.
// En el teléfono, además, se mide cuánto tarda un cuadro y se elige la resolución que ese equipo
// puede mover con soltura. Devuelve false si ni la más baja alcanza.
async function calibrate() {
    frameCost(2);
    if (!lite) {
        // Versión completa: se mide con todo encendido. Si un cuadro no entra ni a unos cuarenta por segundo,
        // se resigna de entrada lo que haga falta, en vez de arrancar a los tirones y ajustar después.
        // (Antes se dibujan unos cuadros más, que todavía arrastran preparativos; y de tres tandas vale la mejor:
        // acá un tirón suelto no tiene que costar calidad.)
        frameCost(3);
        await breathe();
        const cost = () => Math.min(frameCost(3), frameCost(3), frameCost(3));
        measured = cost();
        while (measured > 24 && quality < lowest && !held) {
            lower();
            await breathe();
            measured = cost();
        }
        return true;
    }
    await breathe();

    // se mide de cerca, que es cuando más píxeles se pintan
    stationPose(1, tmpA, lookA, shiftA);
    camera.position.copy(tmpA);
    camera.lookAt(lookA);
    frameCost(2);
    // (de dos tandas vale la peor: una medida optimista deja al equipo justo de fuerza)
    const cost = () => Math.max(frameCost(3), frameCost(3));
    measured = cost();
    // un cuadro tiene que costar menos de la mitad del tiempo disponible: el resto es para la página
    while (measured > 8 && quality < lowest) {
        lower();
        await breathe();
        measured = cost();
    }
    if (measured > 32) return false;
    // en reposo, un equipo justo de fuerza dibuja a media velocidad
    idleGap = measured > 6 ? 30 : 14;
    return true;
}

let measured = 0;
let glance = 0;
let last = 0;
let drawn = 0;
let elapsed = 0;
let warm = 0;
let samples = 0;
// cuánto tardó en llegar cada uno de los últimos cuadros
const gaps = new Float32Array(90);
let gapAt = 0;
const median = (list) => Float32Array.from(list).sort()[list.length >> 1];

function tick(now) {
    const since = Math.min(now - (last || now), 100);
    last = now;
    if (empty) return;

    if (started && intro < 1) intro = Math.min(1, intro + since * hurry / INTRO);
    updateGoal();
    const moving = intro < 1 || orbit.held || view.pos.distanceToSquared(goal.pos) > 0.0006
        || Math.abs(view.shift.x - goal.shift.x) + Math.abs(view.shift.y - goal.shift.y) > 0.001;

    if (lite && !moving) {
        warm = 0;
        if (now - drawn < idleGap) return;
    } else if (started && warm++ > 8) {
        // Con la cámara en viaje se dibuja cada cuadro. Se mira el ritmo de los últimos (la mediana, así un
        // tirón suelto no cuenta) y, si no llega a unos 50 por segundo, se mide cuánto cuesta dibujar uno.
        gaps[gapAt++ % gaps.length] = since;
        if (++samples > gaps.length && !held) {
            samples = 0;
            if (median(gaps) > 20) {
                measured = frameCost(2);
                // Un cuadro barato quiere decir que el que frena es el navegador (en modo de ahorro, por
                // ejemplo, dibuja a media velocidad): ahí bajar la calidad no arregla nada.
                if (measured > 13 && quality < lowest) lower();
                else if (lite && measured > 32) giveUp();
                else samples = -600;
                if (stopped) return;
            }
        }
    }

    const dt = Math.min((now - (drawn || now)) / 1000, 0.05);
    drawn = now;
    elapsed += dt;
    const t = elapsed;
    // (la cámara termina de llegar un poco antes de que la onda alcance el horizonte)
    const k = 1 - (1 - clamp(intro / 0.82, 0, 1)) ** 3;
    let reached = intro < 1 ? waveAt(intro) : 999;
    let dawn = smooth(clamp((intro - 0.62) / 0.3, 0, 1));
    if (intro >= 1 && (drafted || scan < 999)) {
        // el plano a pedido: la onda se recoge rápido y frena al llegar al brazo; al volver, arranca despacio y se dispara
        if (reduced) scan = drafted ? 0 : 999;
        else if (drafted) scan = Math.max(0, Math.min(scan, 80) - dt * (5 + Math.min(scan, 80) * 2.4));
        else scan = scan > 170 ? 999 : scan + dt * (7 + scan * 1.7);
        reached = scan;
        dawn = smooth(clamp((scan - 36) / 60, 0, 1));
    }

    const speed = reduced ? 30 : 3.2;
    view.pos.set(damp(view.pos.x, goal.pos.x, speed, dt), damp(view.pos.y, goal.pos.y, speed, dt), damp(view.pos.z, goal.pos.z, speed, dt));
    view.look.set(damp(view.look.x, goal.look.x, speed, dt), damp(view.look.y, goal.look.y, speed, dt), damp(view.look.z, goal.look.z, speed, dt));
    view.shift.set(damp(view.shift.x, goal.shift.x, speed, dt), damp(view.shift.y, goal.shift.y, speed, dt));
    pointerSmooth.set(damp(pointerSmooth.x, pointer.x, 3, dt), damp(pointerSmooth.y, pointer.y, 3, dt));

    // la entrada: la cámara baja desde lejos mientras se encienden los carteles
    tmpA.copy(view.pos).sub(view.look).multiplyScalar(1 + (1 - k) * 0.9);
    // El taller se puede girar arrastrando: la cámara da la vuelta alrededor de lo que está mirando, menos
    // cuanto más cerca está (para no meterse entre los muebles), y al soltar vuelve sola a su lugar.
    const far = tmpA.length();
    if (!orbit.held && (now - orbit.last > 1400 || orbit.station !== view.station)) orbit.goal = damp(orbit.goal, 0, 1.8, dt);
    orbit.goal = clamp(orbit.goal, -1, 1);
    orbit.angle = damp(orbit.angle, orbit.goal * clamp(far / 26, 0.3, 0.85), reduced ? 30 : 7, dt);
    tmpA.applyAxisAngle(UP, orbit.angle).add(view.look);
    tmpA.y += (1 - k) * 7;
    camera.position.copy(tmpA);
    camera.lookAt(view.look);
    if (!reduced) {
        // la cámara nunca queda del todo quieta: se mece apenas y, con mouse, además acompaña al puntero
        let swayX = Math.sin(t * 0.23) * 0.2 * (far / 26);
        let swayY = Math.sin(t * 0.17 + 1.3) * 0.11 * (far / 26);
        if (!touch) {
            const sway = view.station === 0 ? 0.55 : 0.2;
            swayX += pointerSmooth.x * sway;
            swayY += pointerSmooth.y * sway * 0.6;
        }
        camera.translateX(swayX);
        camera.translateY(swayY);
        camera.lookAt(view.look);
    }
    camera.setViewOffset(width, height, -view.shift.x * width, -view.shift.y * height, width, height);
    // (lo que sigue usa la cámara ya ubicada en este cuadro)
    camera.updateMatrixWorld();

    // cada cartel se enciende, parpadeando, cuando lo alcanza la onda
    neons.forEach((m, i) => {
        const on = clamp((reached - m.userData.away) / 2.4, 0, 1);
        const flicker = on < 1 && on > 0 ? (Math.sin(t * 60 + i * 9) > 0 ? 1 : 0.25) : 1;
        m.color.setScalar(m.userData.neon * on * flicker);
    });

    // la lente enfoca lo que la cámara está mirando; la zona nítida es más honda cuanto más lejos se mira
    focal.reach = camera.position.distanceTo(view.look);
    focal.span = focal.reach * 0.36;
    if (lens) {
        const u = lens.uniforms;
        const { width: w, height: h } = composer.renderTarget2;
        u.texel.value.set(1 / w, 1 / h);
        u.focus.value = focal.reach;
        u.span.value = focal.span;
        u.blur.value = focused ? BLUR * h / 1000 : 0;
        u.wave.value = reached;
        u.sky.value = dawn;
        grade.uniforms.time.value = t;
    }

    // Con la cámara en viaje, lo que hay bajo el puntero cambia aunque el mouse no se mueva (al deslizar,
    // por ejemplo): se vuelve a mirar cada tanto.
    if (aimed && moving && !orbit.held && ++glance % 8 === 0) {
        point(document.elementFromPoint(cursor.x, cursor.y) === canvas ? pick() : null);
    }

    armTarget();
    for (const update of updates) update(t, dt);
    frame();
    draw();
}

// ---------- interacción ----------
addEventListener('resize', resize);
// (el lienzo también puede cambiar de tamaño sin que cambie la ventana)
new ResizeObserver(() => resize()).observe(canvas);
// qué objeto de la escena quedó bajo el puntero (o ninguno)
function point(over) {
    if (over === hovered) return;
    hovered = over;
    document.body.classList.toggle('is-pointing', Boolean(over));
    dispatchEvent(new CustomEvent('taller:hover', { detail: over ? over.userData : null }));
}

// dónde quedó el puntero la última vez que se movió, en píxeles
const cursor = { x: 0, y: 0 };

addEventListener('pointermove', (e) => {
    pointer.set((e.clientX / width) * 2 - 1, -(e.clientY / height) * 2 + 1);
    if (touch || e.pointerType === 'touch') return;
    aimed = true;
    cursor.x = e.clientX;
    cursor.y = e.clientY;
    point(e.target === canvas && !orbit.held ? pick() : null);
});

// Arrastrar de costado gira el taller. (Con el dedo, deslizar para arriba o abajo sigue recorriendo la página:
// ahí el navegador se queda con el gesto y avisa con pointercancel.)
canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    Object.assign(orbit, { held: true, pointer: e.pointerId, x: e.clientX, travelled: 0, station: view.station });
});

addEventListener('pointermove', (e) => {
    if (!orbit.held || e.pointerId !== orbit.pointer) return;
    const moved = e.clientX - orbit.x;
    orbit.x = e.clientX;
    orbit.travelled += Math.abs(moved);
    orbit.goal = clamp(orbit.goal - (moved / width) * 2.4, -1, 1);
    orbit.last = performance.now();
    if (orbit.travelled > 6) document.body.classList.add('is-turning');
});

function release(e) {
    if (e.pointerId !== orbit.pointer) return;
    orbit.held = false;
    orbit.last = performance.now();
    document.body.classList.remove('is-turning');
}

addEventListener('pointerup', release);
addEventListener('pointercancel', release);

// quien empieza a recorrer antes de que termine la entrada no tiene que esperarla: se apura
addEventListener('scroll', () => {
    if (started && intro < 1 && scrollY > 60) hurry = 3;
}, { passive: true });

canvas.addEventListener('click', (e) => {
    // (soltar después de girar no es un clic)
    if (orbit.travelled > 6) return;
    pointer.set((e.clientX / width) * 2 - 1, -(e.clientY / height) * 2 + 1);
    const target = pick();
    if (target) document.getElementById(target.userData.id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
});

// ---------- API para script.js ----------
window.taller = {
    // enciende el panel de LEDs con las contribuciones: counts[fecha] y el rango del año
    setActivity(counts, rangeStart, rangeEnd) {
        const DAY = 86400000;
        const start = new Date(`${rangeStart}T00:00:00Z`);
        const end = new Date(`${rangeEnd}T00:00:00Z`);
        const first = start.getTime() - ((start.getUTCDay() + 6) % 7) * DAY;
        drawLeds((w, d) => {
            const date = new Date(first + (w * 7 + d) * DAY);
            if (date < start || date > end) return 0;
            const n = counts[date.toISOString().slice(0, 10)] || 0;
            return n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0;
        });
    },
    // skip: la escena llegó tarde y entra ya armada, sin el vuelo de la cámara
    start(skip) {
        started = true;
        if (skip) intro = 1;
    },
    // (versión completa) muestra el taller como plano, o lo vuelve a encender; devuelve cómo quedó
    canDraft: !lite,
    draft(on) {
        if (lens && intro >= 1) drafted = on ?? !drafted;
        return drafted;
    },
    // para medir: cuántas órdenes de dibujo y triángulos lleva un cuadro
    stats() {
        const { render, memory } = renderer.info;
        return { version: lite ? 'liviana' : 'completa', calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures, pixelRatio: renderer.getPixelRatio(), quality, frameMs: Math.round(measured * 10) / 10, idleGap, stopped, timing };
    },
};

// Banco de pruebas: con ?lab en la dirección quedan a mano las piezas de la escena, para medir y ajustar
// desde la consola (por ejemplo, taller.lab.pose(1, [x, y, z], [x, y, z]) mueve la cámara de una parada).
if (new URLSearchParams(location.search).has('lab')) {
    window.taller.lab = {
        THREE, scene, camera, renderer, room, STATIONS, view, goal, draw, frameCost, lower, focal,
        get composer() { return composer; },
        get lens() { return lens; },
        get bloom() { return bloom; },
        // (para sacar las fotos fijas: con grade.uniforms.grain.value = 0 salen sin grano y pesan mucho menos)
        get grade() { return grade; },
        get mirror() { return mirror; },
        // repite la entrada (o la deja clavada en un punto, de 0 a 1, para mirarla con calma)
        replay(at) {
            intro = at ?? 0;
            hurry = at === undefined ? 1 : 0;
        },
        // deja la calidad fija (para medir sin que se ajuste sola)
        hold(on = true) { held = on; },
        pose(i, pos, look, shift) {
            if (pos) STATIONS[i].pos = pos;
            if (look) STATIONS[i].look = look;
            if (shift) STATIONS[i].shift = shift;
            return STATIONS[i];
        },
    };
}

// El teléfono puede quitarle la memoria a la escena (por ejemplo, con la pestaña de fondo): mientras
// tanto queda la foto fija, y cuando la devuelve la escena sigue.
let booted = false;

canvas.addEventListener('webglcontextlost', () => {
    if (stopped) return;
    renderer.setAnimationLoop(null);
    dispatchEvent(new CustomEvent('taller:failed'));
});

canvas.addEventListener('webglcontextrestored', () => {
    if (stopped || !booted) return;
    renderer.setAnimationLoop(tick);
    dispatchEvent(new CustomEvent('taller:ready'));
});

// ---------- arranque ----------
await Promise.all([
    Promise.all(pending),
    // la tipografía de los carteles: si tarda demasiado, se dibujan con la del sistema
    Promise.race([
        Promise.all([document.fonts.load('600 40px Sora'), document.fonts.load('300 40px Sora'), document.fonts.load('italic 600 40px Sora')]).catch(() => { }),
        new Promise((done) => { setTimeout(done, 3000); }),
    ]),
]);
clock('assets', born);
stage(0.64);

let mark = performance.now();
buildSigns();
clock('signs', mark);
stage(0.7);
await breathe();

mark = performance.now();
optimize();
clock('bake', mark);
stage(0.76);
await breathe();

// una pestaña abierta en segundo plano puede no tener tamaño todavía: se espera a que lo tenga
while (!canvas.clientWidth || !canvas.clientHeight) await new Promise((done) => { setTimeout(done, 250); });
resize(true);
updateGoal();
view.pos.copy(goal.pos);
view.look.copy(goal.look);
view.shift.copy(goal.shift);

// Los programas se compilan sin frenar la página (donde el navegador lo permite) y, mientras tanto,
// se suben las texturas de a una. La versión completa no dibuja directo a la pantalla sino a un lienzo
// intermedio (el del posprocesado), y los programas cambian según el destino: se compilan para ese.
mark = performance.now();
if (composer) renderer.setRenderTarget(composer.readBuffer);
const compiled = renderer.compileAsync(scene, camera).catch(() => { });
renderer.setRenderTarget(null);
const textures = new Set();
scene.traverse((o) => {
    for (const key of ['map', 'emissiveMap']) if (o.material?.[key]) textures.add(o.material[key]);
});
let uploaded = 0;
for (const texture of textures) {
    renderer.initTexture(texture);
    stage(0.76 + 0.14 * ++uploaded / textures.size);
    await breathe();
}
clock('textures', mark);
await compiled;
clock('compile', mark);
stage(0.95);

mark = performance.now();
tick(performance.now());
const fluid = await calibrate();
clock('prepare', mark);
clock('ready', born);
booted = true;

if (!fluid) {
    giveUp();
} else if (!renderer.getContext().isContextLost()) {
    renderer.setAnimationLoop(tick);
    addEventListener('load', measure);
    new ResizeObserver(measure).observe(document.body);
    dispatchEvent(new CustomEvent('taller:ready'));
}
