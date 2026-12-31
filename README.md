# Portafolio
Este es mi portafolio web donde subire todo lo relacionado a mi  trabajo y sobre mi.


## Cómo se arma la portada

La portada es la versión «Tienda»: mi perfil contado como la ficha de una app. Su código está en `versiones/tienda/`
y `versiones/comun/`, y sus imágenes en `assets/tienda/`. Lo que se publica es `dist/`, que junta y comprime ese
código. Después de tocar esas carpetas hay que volver a armarlo:

```
cd herramientas
npm install
npm run construir
```

El comando también actualiza `index.html` (el bloque entre `dist:inicio` y `dist:fin`). Se suben los dos.

Las portadas anteriores quedaron guardadas: Capas en `/versiones/capas/`, el taller en `/taller.html` y la pista en
`/versiones/pista/`.
