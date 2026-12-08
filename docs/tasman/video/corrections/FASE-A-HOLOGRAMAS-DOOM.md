# Recoloración de hologramas — Kia Tasman

## Objetivo
Modificar individualmente los siete videos activos de `experiencia-video/media/`: intro, xtrek, vadeo, storm, cargo, trailer e interior. Sustituir exclusivamente los efectos holográficos cian por verde esmeralda energético estilo Doctor Doom.

## Dirección cromática
Verde de emisión #00E653, halo #008F38, sombras #005522, brillo #75FF9C y núcleo luminoso #D5FFE1. Valores orientativos: conservar las gradaciones e intensidad originales.

## Ejecución
- Inspeccionar cada video e identificar los efectos holográficos y sus intervalos.
- Reutilizar y adaptar la metodología existente en `tools/tasman-preview/recolor_vadeo.py` (OpenCV y FFmpeg), utilizada anteriormente para cambiar partículas doradas a cian.
- Procesar los siete videos uno por uno, ajustando las máscaras espaciales y temporales según cada escena. Modificar únicamente el color de los hologramas; conservar todo lo demás, incluyendo audio, animación, composición y duración.
- Trabajar sobre copias de los originales, sin regeneración de video ni consumo de créditos de generación.
- Validar visualmente cada resultado completo, corregir fugas de color y parpadeos, y presentar comparativas antes/después de los siete videos.
- Registrar los archivos modificados, método y resultados. No publicar GitHub Pages.
