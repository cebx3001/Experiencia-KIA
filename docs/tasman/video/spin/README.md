# Visor por gestos

El visor usa las 72 vistas oficiales Cityscape Green de [Kia Ecuador](https://www.kia.com/ec/showroom/Tasman0/features.html), compuestas sobre la placa de estudio existente en WebP sin pérdida de 960×540. La vista inicial 45 conserva la orientación del cierre del Intro. `scan-frames.json` registra las URLs y las huellas SHA-256 de los PNG originales y de los WebP servidos.

Interfaz del visor: únicamente «Desliza para girar». Los accesos a experiencias, fuera del visor, usan las cápsulas solicitadas en r6. Arrastre bidireccional fraccional, fotogramas completos sin superposición e inercia. Pellizco para zoom y arrastre para desplazar la imagen ampliada. Sin poses, detalles, Anterior/Siguiente, Vista completa, botones de zoom ni contador. Flechas de teclado como alternativa accesible; el retorno al maestro antes de abrir una experiencia es interno, sin control añadido.

Máximo 14 imágenes decodificadas, descarte con ImageBitmap.close, precarga codificada de baja prioridad durante el escaneo y exclusión para ahorro de datos o 2G. Referencias oficiales anteriores conservadas en `frames/` como archivo; el visor usa `scan-frames/`. Pruebas en `docs/tasman/evidence/mobile-browser-review.json`, sin certificar hardware físico.
