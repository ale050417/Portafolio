// El trazado de la pista y dónde queda cada parada. Son solo datos: los usan la página y las pruebas con node.
//
// La pista se arma como las de competencia, con rectas y arcos de radio conocido, recorriendo los tramos
// en orden desde la largada. Las dos rectas marcadas 'auto' toman el largo que hace falta para que el
// circuito cierre justo en la largada.
//
// Unidades: las de la escena. Una unidad son 15 cm (el robot mide unos 16 cm de largo).

export const ESCALA_CM = 15;

// la largada: posición (x, z) y rumbo en grados (0 = hacia +x)
export const LARGADA = { x: -18, z: 15, rumbo: 0 };

export const TRAMOS = [
    { recta: 30 },                              // recta principal
    { curva: 5, grados: 90, hacia: 'izq' },
    { recta: 9 },
    { curva: 4.5, grados: 50, hacia: 'izq' },   // chicana
    { curva: 4.5, grados: 50, hacia: 'der' },
    { recta: 4 },
    { curva: 4, grados: 90, hacia: 'izq' },
    { recta: 10 },
    { curva: 3.5, grados: 90, hacia: 'izq' },
    { recta: 3 },
    { curva: 2.8, grados: 180, hacia: 'der' },  // horquilla
    { recta: 5 },
    { curva: 3.5, grados: 90, hacia: 'izq' },
    { recta: 'auto' },                          // contrarrecta
    { curva: 5, grados: 90, hacia: 'izq' },
    { recta: 'auto' },                          // recta del fondo
    { curva: 5, grados: 90, hacia: 'izq' },
    { recta: 8 },                               // llegada a la meta
];

// Las paradas, en el orden del recorrido. `tramo` es el índice en TRAMOS y `en` la fracción de ese tramo
// donde frena el robot. `lado` es de qué lado de la pista queda el exhibidor (visto en el sentido de marcha)
// y `panel` de qué lado de la pantalla se abre el contenido.
//
// La cámara mira al robot de frente, así que lo que está a la izquierda de la pista sale a la derecha de la
// pantalla: por eso el exhibidor va siempre del mismo lado que el panel, y nunca queda tapado por el texto.
// (La meta es la excepción: ahí la cámara mira desde atrás, hacia el cartel del cronómetro.)
export const PARADAS = [
    { id: 'inicio', nombre: 'Largada', tramo: 0, en: 0.045, lado: 'izq', panel: 'izq', color: '#c6ff4d' },
    { id: 'orbita', nombre: 'Órbita', tramo: 0, en: 0.7, lado: 'izq', panel: 'izq', color: '#6ea4ff' },
    { id: 'fadely', nombre: 'Fadely', tramo: 2, en: 0.55, lado: 'der', panel: 'der', color: '#ff7a6b' },
    { id: 'hefesto', nombre: 'Hefesto 3D', tramo: 7, en: 0.55, lado: 'izq', panel: 'izq', color: '#e6b04a' },
    { id: 'arduino', nombre: 'Arduino IOT', tramo: 13, en: 0.5, lado: 'der', panel: 'der', color: '#ff9a3d' },
    { id: 'sobre-mi', nombre: 'Sobre mí', tramo: 15, en: 0.5, lado: 'izq', panel: 'izq', color: '#c6ff4d' },
    { id: 'contacto', nombre: 'Meta', tramo: 17, en: 0.8, lado: 'der', panel: 'der', color: '#f2f5f8' },
];
