# Portafolio
Este es mi portafolio web donde subire todo lo relacionado a mi  trabajo y sobre mi.


## Cómo se arma la portada

El código de la portada está en `versiones/capas/` y `versiones/comun/`. Lo que se publica es `dist/`, que junta y
comprime ese código (con three.js adentro). Después de tocar esas carpetas hay que volver a armarlo:

```
cd herramientas
npm install
npm run construir
```

El comando también actualiza `index.html` (el bloque entre `dist:inicio` y `dist:fin`). Se suben los dos.
