# Kia Tasman — Recoloración de hologramas de la aplicación final

## Repositorio y alcance
Repositorio: https://github.com/cebx3001/Experiencia-KIA
Rama base: `feat/tasman-experiencia-cines`. Aplicación cinematográfica final: `experiencia-video/`. Inspeccionar `experiencia-video/experience.js` y `tools/tasman-preview/build_web.py` para confirmar las referencias activas antes de intervenir. Trabajar exclusivamente sobre los siete videos generados que utiliza la aplicación final, no sobre pruebas, versiones descartadas ni generaciones históricas.

| Video activo (dentro de experiencia-video/media/) | Escena |
|---|---|
| intro.mp4 | Introducción: caída, impacto y escaneo holográfico |
| xtrek.mp4 | X-TREK / Modo Roca |
| vadeo.mp4 | Vadeo / cruce de agua |
| storm.mp4 | Control de estabilidad |
| cargo.mp4 | Carga en la paila |
| trailer.mp4 | Remolque |
| interior.mp4 | Interior y tecnología |

## Objetivo
Cambiar exclusivamente los efectos holográficos cian existentes por verde esmeralda energético estilo Doctor Doom en cada uno de los siete videos. Paleta orientativa: emisión #00E653, halo #008F38, sombras #005522, brillo #75FF9C, núcleo #D5FFE1. Conservar gradaciones, luminancia y animación originales.

## Implementación
1. Inspeccionar los siete clips activos completos e identificar sus intervalos y regiones holográficas. Confirmar correspondencia con las fuentes `docs/tasman/video/<escena>/mobile/<escena>.mp4` y preservar originales mediante copias y hashes.
2. Revisar `tools/tasman-preview/recolor_vadeo.py`, antecedente de la transformación de partículas doradas a cian con OpenCV y FFmpeg. Adaptar el método a cian-verde, con máscaras espaciales y temporales específicas para cada clip. No aplicar un filtro global.
3. Procesar los siete videos uno por uno. Mantener intacto todo lo ajeno a los hologramas; preservar composición, animación, audio, resolución, fps y duración. Sin regeneración ni créditos de generación.
4. Validar cada video completo, corregir fugas y parpadeos, y presentar comparativas antes/después por escena. Si algún clip no contiene el efecto, documentarlo sin introducir efectos nuevos.
5. Integrar los resultados aprobados en las rutas activas de la aplicación final y en las fuentes de su pipeline de ensamblaje para evitar que una reconstrucción restaure los videos anteriores. Actualizar manifiestos y referencias de caché necesarias. Comprobar reproducción de los siete clips y navegación completa. No modificar otras funcionalidades ni publicar GitHub Pages.
6. Registrar archivos modificados, parámetros, hashes, pruebas y resultados reales. Esta es la única tarea de ejecución autorizada en esta revisión.
