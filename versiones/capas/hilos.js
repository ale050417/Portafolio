// Los hilos de filamento: cada segmento del trazado es una instancia de un prisma chico, y el vertex shader
// lo estira entre sus dos puntas. Como las instancias van en orden de impresión, imprimir es dibujar más
// instancias, y la última se recorta por donde va el cabezal.
//
// El material es el físico de three.js (o el matcap, en la versión liviana) con el vértice cambiado: así los
// hilos reciben la misma luz, las mismas sombras y el mismo entorno que el resto de la escena.

import * as THREE from 'three';

// ===== El prisma: x de 0 a 1 a lo largo, y el alto de la capa, z el ancho de la línea =====
function prisma(conTapas) {
    const esquinas = [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]];
    const posiciones = [];
    const normales = [];
    for (const x of [0, 1]) {
        for (const [y, z] of esquinas) {
            posiciones.push(x, y, z);
            // normales hacia afuera del eje: el prisma se sombrea como un hilo redondeado
            normales.push(0, y * Math.SQRT2, z * Math.SQRT2);
        }
    }

    const caras = [];
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        caras.push([i, j, j + 4], [i, j + 4, i + 4]);
    }
    if (conTapas) caras.push([0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]);

    // cada cara mirando hacia afuera, sin depender de en qué orden se armó
    const indices = [];
    const centro = new THREE.Vector3(0.5, 0, 0);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (const cara of caras) {
        a.fromArray(posiciones, cara[0] * 3);
        b.fromArray(posiciones, cara[1] * 3);
        c.fromArray(posiciones, cara[2] * 3);
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        const afuera = a.clone().add(b).add(c).divideScalar(3).sub(centro);
        indices.push(...(normal.dot(afuera) > 0 ? cara : [cara[0], cara[2], cara[1]]));
    }

    return { posiciones, normales, indices };
}

export function geometriaDeHilos(trazado, conTapas = true) {
    const base = prisma(conTapas);
    const geometria = new THREE.InstancedBufferGeometry();
    geometria.setAttribute('position', new THREE.Float32BufferAttribute(base.posiciones, 3));
    geometria.setAttribute('normal', new THREE.Float32BufferAttribute(base.normales, 3));
    geometria.setIndex(base.indices);
    geometria.setAttribute('aA', new THREE.InstancedBufferAttribute(trazado.a, 3));
    geometria.setAttribute('aB', new THREE.InstancedBufferAttribute(trazado.b, 3));
    geometria.setAttribute('aDato', new THREE.InstancedBufferAttribute(trazado.dato, 4));
    geometria.instanceCount = 0;
    return geometria;
}

// ===== Lo que se le agrega al shader =====

const VERTICE_PARS = /* glsl */`
attribute vec3 aA;
attribute vec3 aB;
// milímetros extruidos antes del segmento, tipo de línea, tinte y grosor
attribute vec4 aDato;

uniform float uL;
uniform vec2 uHilo;
uniform vec3 uPaleta[8];
uniform vec3 uTipos[4];
uniform float uVista;
// cuánto quedan los soportes: 1 mientras se imprime, 0 cuando se retiraron
uniform float uSoporte;

varying vec3 vHiloColor;
varying vec4 vHilo;
varying vec3 vLocal;

vec3 hiloPosicion;
vec3 hiloNormal;

// de milímetros de impresora (Z arriba, Y al fondo) al espacio de la pieza
vec3 enPieza(vec3 p) {
    return vec3(p.x - 128.0, p.z, 128.0 - p.y);
}

void hilo() {
    vec3 desde = enPieza(aA);
    vec3 hasta = enPieza(aB);
    vec3 tramo = hasta - desde;
    float largo = max(length(tramo), 1e-4);
    vec3 dir = tramo / largo;
    vec3 lateral = normalize(vec3(-dir.z, 0.0, dir.x));

    // el segmento en curso llega hasta donde va el cabezal
    float avance = clamp((uL - aDato.x) / largo, 0.0, 1.0);
    // (el tinte 7 es el material de soporte: al retirarlo, sus hilos se afinan hasta desaparecer)
    float queda = aDato.z > 6.5 ? uSoporte : 1.0;
    float ancho = uHilo.x * abs(aDato.w) * queda;
    // las puntas se pasan medio ancho para que los codos cierren (los bloques de la litofanía, no)
    float punta = aDato.w < 0.0 ? 0.0 : ancho * 0.5;
    float a = position.x * (largo * avance + 2.0 * punta) - punta;

    hiloPosicion = desde + dir * a + lateral * (position.z * ancho) + vec3(0.0, (position.y - 0.5) * uHilo.y * queda, 0.0);
    hiloNormal = normalize(lateral * normal.z + vec3(0.0, normal.y, 0.0));

    vec3 material = uPaleta[int(aDato.z + 0.5)];
    vHiloColor = mix(material, uTipos[int(aDato.y + 0.5)], uVista);
    vHilo = vec4(aDato.x + position.x * largo * avance, position.y, position.z, aDato.z);
    vLocal = hiloPosicion;
}
`;

const FRAGMENTO_PARS = /* glsl */`
uniform float uL;
uniform float uFrio;
uniform float uCalor;
uniform float uVista;
uniform vec3 uPaleta[8];

varying vec3 vHiloColor;
varying vec4 vHilo;
varying vec3 vLocal;

#ifdef LITOFANIA
    uniform sampler2D uFoto;
    uniform vec4 uCaja;
    uniform vec2 uMarco;
    uniform float uLuz;
#endif
`;

// el color del hilo, con la sombra que le hacen los vecinos: la parte de abajo de cada hilo queda hundida
const FRAGMENTO_COLOR = /* glsl */`
vec3 hiloColor = vHiloColor;

#ifdef FRANJAS
    // el poste de barbero: dos colores en hélice, como una impresión multicolor
    if (vHilo.w > 5.5 && vHilo.w < 6.5) {
        float giro = atan(vLocal.z, vLocal.x) / 6.2831853;
        float franja = abs(fract(giro * 2.0 + vLocal.y / 20.0) * 2.0 - 1.0);
        float filo = fwidth(franja) * 1.5;
        hiloColor = mix(mix(uPaleta[0], uPaleta[1], smoothstep(0.5 - filo, 0.5 + filo, franja)), vHiloColor, uVista);
    }
#endif

float hiloSurco = mix(0.4, 1.0, smoothstep(-0.5, 0.12, vHilo.y));
float hiloJunta = 1.0 - 0.3 * smoothstep(0.26, 0.5, abs(vHilo.z)) * step(0.0, vHilo.y);
float hiloSombra = hiloSurco * hiloJunta;

// cuando el hilo mide menos de un par de píxeles, el detalle se promedia para que no titile
float hiloFino = clamp(max(fwidth(vHilo.z), fwidth(vHilo.y)) * 1.5 - 0.3, 0.0, 1.0);
hiloSombra = mix(hiloSombra, 0.8, hiloFino);

diffuseColor.rgb = hiloColor * mix(1.0, hiloSombra, 0.8);

#ifdef LITOFANIA
    vec2 uvFoto = (vLocal.xy - uCaja.xy) / uCaja.zw;
    vec2 adentro = step(uMarco, uvFoto) * step(uvFoto, 1.0 - uMarco);
    float fotoLuz = dot(texture2D(uFoto, uvFoto).rgb, vec3(0.2126, 0.7152, 0.0722));
    // Donde la pared es fina pasa luz clara; donde es gruesa, poca y ámbar. La luz que pasa sigue a la foto
    // tono por tono (sin quemar lo claro), así la cara se lee como en el retrato.
    float tono = smoothstep(0.03, 0.97, fotoLuz);
    float traspaso = adentro.x * adentro.y * (0.03 + 0.97 * pow(tono, 0.93));
    vec3 litofania = mix(vec3(0.55, 0.24, 0.08), vec3(1.0, 0.95, 0.86), tono) * traspaso * uLuz;
    // con la luz de atrás prendida, la de frente casi no cuenta: si no, lava la imagen
    diffuseColor.rgb *= mix(1.0, 0.07, uLuz);
#endif
`;

// el filamento recién salido: apenas más claro y tibio que el resto, y se le va enseguida
const FRAGMENTO_CALOR = /* glsl */`
float hiloCalor = uCalor * exp(-max(uL - vHilo.x, 0.0) / uFrio);
vec3 hiloBrasa = vec3(1.0, 0.84, 0.66) * hiloCalor * hiloCalor * 7.0;
`;

function inyectarVertice(shader) {
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERTICE_PARS}`)
        .replace('#include <beginnormal_vertex>', 'hilo();\nvec3 objectNormal = hiloNormal;')
        .replace('#include <begin_vertex>', 'vec3 transformed = hiloPosicion;');
}

// ===== Materiales =====

// Versión completa: material físico, con entorno y sombras.
export function materialFisico(uniforms, { litofania = false, franjas = false } = {}) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0 });
    material.defines = { ...material.defines, ...(litofania ? { LITOFANIA: '' } : {}), ...(franjas ? { FRANJAS: '' } : {}) };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        inyectarVertice(shader);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\n${FRAGMENTO_PARS}`)
            .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENTO_COLOR}`)
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, hiloFino);')
            .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
                normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), hiloFino * 0.85));
                nonPerturbedNormal = normal;`)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENTO_CALOR}
                totalEmissiveRadiance += hiloBrasa;
                #ifdef LITOFANIA
                    totalEmissiveRadiance += litofania;
                #endif`)
            .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
                reflectedLight.indirectDiffuse *= hiloSombra;
                reflectedLight.indirectSpecular *= hiloSombra;`);
    };
    material.customProgramCacheKey = () => `hilo-fisico-${litofania}-${franjas}`;
    return material;
}

// Versión liviana: la luz viene pintada en un matcap, sin luces ni entorno.
export function materialMatcap(uniforms, matcap, { litofania = false, franjas = false } = {}) {
    const material = new THREE.MeshMatcapMaterial({ color: 0xffffff, matcap });
    material.defines = { ...material.defines, ...(litofania ? { LITOFANIA: '' } : {}), ...(franjas ? { FRANJAS: '' } : {}) };
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        inyectarVertice(shader);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\n${FRAGMENTO_PARS}`)
            .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENTO_COLOR}`)
            .replace('#include <opaque_fragment>', `${FRAGMENTO_CALOR}
                outgoingLight += hiloBrasa * 0.5;
                #ifdef LITOFANIA
                    // (la mitad: la versión liviana se dibuja con el doble de exposición)
                    outgoingLight += litofania * 0.5;
                #endif
                #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `hilo-matcap-${litofania}-${franjas}`;
    return material;
}

// para el mapa de sombras: la misma forma, solo profundidad
export function materialDeSombra(uniforms) {
    const material = new THREE.MeshDepthMaterial();
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${VERTICE_PARS}`)
            .replace('#include <begin_vertex>', 'hilo();\nvec3 transformed = hiloPosicion;');
    };
    material.customProgramCacheKey = () => 'hilo-sombra';
    return material;
}

// ===== Desplazamientos: las líneas finas por donde el cabezal viaja sin extruir =====
export function lineasDeViaje(trazado, uniforms) {
    const puntos = [];
    const cuando = [];
    const { a, b, dato, acumulado, n } = trazado;
    for (let i = 1; i < n; i++) {
        const o = i * 3;
        const p = (i - 1) * 3;
        const salto = Math.hypot(a[o] - b[p], a[o + 1] - b[p + 1]);
        if (salto <= (dato[i * 4 + 3] < 0 ? 3.5 : 0.05)) continue;
        // (un poco por encima de la capa, como el salto en Z del cabezal)
        puntos.push(b[p] - 128, b[p + 2] + 0.25, 128 - b[p + 1], a[o] - 128, a[o + 2] + 0.25, 128 - a[o + 1]);
        cuando.push(acumulado[i], acumulado[i]);
    }

    const geometria = new THREE.BufferGeometry();
    geometria.setAttribute('position', new THREE.Float32BufferAttribute(puntos, 3));
    geometria.setAttribute('aCuando', new THREE.Float32BufferAttribute(cuando, 1));
    const material = new THREE.ShaderMaterial({
        uniforms: { uL: uniforms.uL },
        vertexShader: /* glsl */`
            attribute float aCuando;
            uniform float uL;
            varying float vVisible;
            void main() {
                vVisible = step(aCuando, uL);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: /* glsl */`
            varying float vVisible;
            void main() {
                if (vVisible < 0.5) discard;
                gl_FragColor = vec4(0.3, 0.55, 1.0, 0.55);
                #include <colorspace_fragment>
            }`,
        transparent: true,
        depthWrite: false,
    });
    const lineas = new THREE.LineSegments(geometria, material);
    lineas.frustumCulled = false;
    return lineas;
}
