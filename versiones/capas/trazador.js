// El hilo aparte que calcula los trazados (ver recetas.js). Los arreglos vuelven transferidos, sin copiarse.
import { trazar } from './recetas.js';

self.onmessage = ({ data: { i, calidad, datos } }) => {
    try {
        const trazado = trazar(i, calidad, datos);
        const { a, b, dato, acumulado, capaDe, inicios } = trazado;
        self.postMessage({ i, trazado }, [a, b, dato, acumulado, capaDe, inicios].map((lista) => lista.buffer));
    } catch (error) {
        self.postMessage({ i, error: String(error) });
    }
};
