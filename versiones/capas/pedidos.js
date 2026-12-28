// Pide los trazados al hilo aparte. Si el navegador no puede crearlo, los calcula acá mismo.

// (en la versión empaquetada la dirección la pone herramientas/construir.mjs)
function crearObrero() {
    if (typeof __TRAZADOR__ === 'string') return new Worker(__TRAZADOR__);
    return new Worker(new URL('./trazador.js', import.meta.url), { type: 'module' });
}

export function crearTrazador(calidad) {
    const pedidos = new Map();
    let obrero = null;

    const aMano = async (i, datos) => (await import('./recetas.js')).trazar(i, calidad, datos);

    // si el hilo se cae, lo que quedó pendiente se calcula en la página
    function rendirse() {
        obrero?.terminate();
        obrero = null;
        pedidos.forEach((pedido, i) => {
            if (pedido.listo) return;
            pedido.listo = true;
            aMano(i, pedido.datos).then(pedido.resolver, pedido.rechazar);
        });
    }

    try {
        obrero = crearObrero();
        obrero.onmessage = ({ data }) => {
            const pedido = pedidos.get(data.i);
            if (!pedido || pedido.listo) return;
            pedido.listo = true;
            if (data.error) pedido.rechazar(new Error(data.error));
            else pedido.resolver(data.trazado);
        };
        obrero.onerror = rendirse;
    } catch (_) {
        obrero = null;
    }

    return {
        pedir(i, datos) {
            if (pedidos.has(i)) return pedidos.get(i).promesa;
            const pedido = { datos, listo: false };
            pedido.promesa = new Promise((resolver, rechazar) => Object.assign(pedido, { resolver, rechazar }));
            pedidos.set(i, pedido);
            if (obrero) obrero.postMessage({ i, calidad, datos });
            else {
                pedido.listo = true;
                aMano(i, datos).then(pedido.resolver, pedido.rechazar);
            }
            return pedido.promesa;
        },
        terminar() {
            obrero?.terminate();
            obrero = null;
        },
    };
}
