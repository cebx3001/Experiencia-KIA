# Fase A · Hologramas verde esmeralda

Revisión de los siete clips activos de `experiencia-video/` a partir de
`d82bc16a40ae05cfb85c1e5a333a60b6ae89a8a2`. Los exportados activos y las
fuentes móviles tenían los mismos SHA-256 antes de la intervención. Se
conservaron copias auditadas de los originales durante el procesamiento y
los archivos se pueden recuperar desde ese commit.

| Clip | Zonas intervenidas | Intervalos de máscara, en segundos |
| --- | --- | --- |
| Intro | Barrido sobre la camioneta, ruedas y reflejo | 13,55–17,35 |
| X-TREK | Llantas, malla de las rocas y árboles durante el revelado | 0,10–6,40 y 13,90–19,96 |
| Vadeo | Ramificaciones, malla en agua y relieve, árboles | 0,25–6,40 y 13,00–18,80 |
| Estabilidad | Ruedas, carrocería, cuadrícula del asfalto y árboles digitales | 0,08–5,15 y 13,55–18,40 |
| Carga | Llantas, superficie del patio, bodega digital y caja de carga | 0,10–6,15, 8,20–9,30 y 13,20–18,90 |
| Remolque | Malla del terreno y aparición y disolución del remolque | 1,20–5,20, 7,10–10,80 y 13,20–17,40 |
| Interior | Escaneo de puerta y cabina, contornos de la consola | 1,30–5,55, 10,08–12,92 y 15,45–18,40 |

Los intervalos limitan dónde puede actuar la corrección. Dentro de ellos, el
script [recolor_doom.py](../../../../tools/tasman-preview/recolor_doom.py)
interpola los límites espaciales y pondera cada píxel por tono, saturación y
croma. Aplica bordes suaves de 14 píxeles y transiciones de 0,16 s, modifica
los planos de croma hacia verde esmeralda y reduce la saturación en los
núcleos de mayor luminancia. La revisión r14 reduce la ganancia de croma de 2,85 a 1,38 y limita su
amplitud a 62 (antes 104). El halo conserva un verde más discreto y los
núcleos de luz se acercan al blanco desde un umbral de luminancia más bajo.
La corrección conserva el plano de luminancia antes de recodificar. Se usó H.264 CRF 16, con copia directa de la pista AAC.
La recodificación de video es con pérdida.

Cada resultado corresponde a dos rutas, `docs/tasman/video/<escena>/mobile/<escena>.mp4`
y `experiencia-video/media/<escena>.mp4`. El ensamblador copia la fuente al
directorio activo y actualiza el fotograma de enlace del explorador,
`media-validation.json` y `public-manifest.json`. La versión de caché es
`20261118-r14`.

La [auditoría de medios](auditoria-fase-a-doom.json) registra los hashes de
original, resultado y audio, más la duración y los cuadros por clip.
FFmpeg decodificó todos los cuadros y las pistas de audio de los siete
MP4 sin errores. FFprobe verificó 720 × 1280, 24 fps y 20 s de
contenedor. Interior conserva sus 479 cuadros de video originales.
La navegación se verificó con Chromium headless en vistas móvil (390 × 844)
y de escritorio (1280 × 800), desde la intro al explorador y al menú, con
reproducción de cada escena hasta el retorno al menú. También se cotejaron
los 194 hashes del manifiesto público. Las pruebas de reproducción fueron
locales. Se utilizaron cero generaciones.
