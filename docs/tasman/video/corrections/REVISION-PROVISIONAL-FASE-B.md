# Fase B · Revisión provisional de pintura

La base es `9a648702c51f1c24c0536c16203968eb966855c3` de
`feat/tasman-experiencia-cines`, que incluye los hologramas suaves aprobados en
`e6f23f6`. Se conservaron copias y sumas SHA-256 de los siete clips y los 72
fotogramas de origen. La copia de revisión conserva también la configuración
editable del teléfono de contacto presente en el espacio de trabajo.

## Referencia y límite de verificación

La página de Kia Ecuador devolvió HTTP 403 en la conexión del proxy y Chromium
mostró `ERR_TUNNEL_CONNECTION_FAILED` antes de cargar el selector. Se guardó un
borrador de acceso a `www.kia.com`. Quedan pendientes la confirmación de la
denominación y variante exactas, la descarga de la secuencia oficial y el cotejo
del tono con esa secuencia.

La prueba de color se contrastó con el material de galería de Kia guardado en
`references/`. Las fotos 04, 06, 07 y 09 coinciden con las sumas del manifiesto
`references/official-sources.json`. La foto 07 muestra un acabado oscuro
verdoso, aunque su archivo carece de una identificación inequívoca del color.
Se usó como orientación visual provisional. La URL original figura en el
manifiesto conservado en el repositorio.

## Proceso

En las secuencias de exteriores se delimitó el vehículo con segmentación de
instancias YOLO11n-seg en ONNX Runtime, una inferencia cada cuatro fotogramas y
máscaras interpoladas. La intro sobre fondo negro y las tomas cercanas de
puertas en Interior usan regiones acotadas por plano. El tramo central del
habitáculo queda fuera de la corrección. En Carga se protegió la caja con
coordenadas animadas. En Remolque se excluyó la trayectoria del remolque de la
región de segmentación. Estabilidad usa umbrales ajustados para la luz fría de
la escena.

La corrección selecciona cromas de la pintura beige y atenúa el tinte de los
canales RGB manteniendo textura y reflejos de alta luminancia. El verde
dominante de los hologramas queda fuera de la selección. Las franjas donde
pintura e iluminación holográfica se mezclan son estimaciones sobre video ya
compuesto. Los MP4 se recodifican en H.264 CRF 16 y conservan los paquetes de
audio AAC por copia directa.

La aplicación consume 72 vistas cinematográficas. Se conservaron esas poses,
el orden, encuadre y resolución. Las vistas se guardaron como WebP Q96 y
`build_web.py` regeneró la vista 45 sin pérdida desde el final del clip
de introducción. Su contenido decodificado coincide píxel por píxel con el
fotograma de enlace recortado y escalado por el ensamblador.

## Reproducción de la prueba

El script `tools/tasman-preview/recolor_cityscape.py` separa preparación de
máscaras y render. La opción `--source` debe señalar una carpeta con
`media/<escena>.mp4` y `spin/scan-frames/` de la base aprobada. Para cada
escena, ejecutar `mask <escena> --source <base> --weights <yolo11n-seg.onnx>`
y luego `render <escena> --source <base> --output <salida>`. Para las poses,
usar `spin spin --source <base> --output <salida-spin>`. Los resultados de
revisión son independientes de los medios activos de la rama.

Dependencias usadas en el procesamiento incluyen OpenCV 5.1.0, NumPy 2.2.6,
Pillow 11.3.0, ONNX Runtime 1.22.1 y FFmpeg. El modelo procede del activo
`yolo11n-seg.pt` de Ultralytics, versión v8.3.0, con SHA-256
`55ed65c56c91713d23e8402371c6c49a6fd84f257f7dce452e8d70e41dcbe152`.
Se exportó con Ultralytics 8.3.162 a ONNX opset 17, entrada 320 × 320 y forma
fija. Su uso es inferencia de máscaras, sin generación de video.

## Control de máscaras y reproducción

Se compararon los 3.359 fotogramas decodificados de antes y después, midiendo
diferencias superiores a 18 niveles por canal en el verde dominante del
holograma y fuera de la silueta aproximada, con margen para el muestreo 4:2:0.
Se inspeccionaron a tamaño ampliado los cuadros con más diferencias. Los
puntos aislados en agua, malla, asfalto y pantalla son compatibles con la
recodificación del material. Esta medición no certifica un máster libre de
defectos y no reemplaza la revisión visual en los píxeles donde se mezclan
reflejos, pintura e imagen holográfica.

En la revisión se afinó la máscara de la caja respecto al techo de Carga y
se suavizaron los reflejos mixtos cerca de los pasos de rueda y las puertas.
En Estabilidad se regularizó la máscara de las puertas bajo luz fría para
evitar la discontinuidad entre bloques de croma. Se repitieron la reproducción
y el control de los clips ajustados después de los cambios.

La auditoría compara los hashes de los paquetes AAC, resolución, duración,
velocidad y cantidad de fotogramas. Chromium mostró la intro y las seis
experiencias en configuraciones móvil y escritorio. En el visor se recorrieron
las 72 posiciones en orden desde la vista 45 y se comprobó el zoom.
