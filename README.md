# Loomis · Taller de retrato

Una PWA en español para construir un retrato con el método de Andrew Loomis. Puedes estudiar la referencia, practicar con el Apple Pencil y llevar las capas al iPad. El procesamiento ocurre en el navegador, que también guarda tu trabajo. El modo local es gratis y funciona sin conexión.

![La esfera y sus ejes de volumen sobre el retrato de demostración](docs/escritorio.png)

[Ver en iPad](docs/ipad.png) · [Ver en móvil](docs/movil.png) · [Ver el acabado a lápiz](docs/acabado.png)

## Primer retrato

1. Abre la app. La primera vez, una bienvenida de tres pantallas resume qué puedes hacer. Puedes saltarla y volver a verla desde **Ayuda y atajos**. El primer paso incluye un [retrato sintético creado para este proyecto](docs/retrato.md). Para trabajar con tu propia referencia, toca **Nueva foto** o el icono de imagen con un signo más en el móvil.
2. Elige una foto que tu navegador pueda abrir. Funciona mejor con una sola persona, la cara despejada y buena luz. El programa respeta la proporción y reduce el lado largo a un máximo de 1700 px para limitar el uso de memoria. El diálogo de exportación muestra el tamaño de trabajo.
3. En **Guías**, avanza con **Siguiente** o elige un paso del **Recorrido**. **Foto** muestra la referencia original y **Lápiz** permite comprobar el acabado en cualquier momento. En iPhone, el botón de tres líneas abre el recorrido y el de deslizadores junto al número de paso abre las capas. La flecha de al lado pliega el panel y deja casi toda la pantalla al dibujo. Al practicar se pliega solo.
4. Si necesitas corregir la detección, abre **Ajustar guías**. En **Conjunto**, arrastra sobre la foto y ajusta escala y rotación. En **Esfera**, cambia el centro y el radio del cráneo. Del paso 2 al 6, **Puntos** muestra marcadores blancos específicos del paso. Por ejemplo, en el 6 puedes mover cada ojo con su iris sin mover el resto de la cara. El botón de flecha circular restablece los ajustes. En el móvil, el panel se aparta mientras arrastras.
5. Practica en una capa independiente. Escoge el lápiz o la goma y regula el grosor. Baja la opacidad de la fotografía o de las guías para examinar tu línea. Puedes ocultar las dos y practicar sobre papel en blanco.
6. Tu trabajo se guarda solo en el navegador y se recupera al volver. **Expórtalo si quieres conservarlo**: al abrir otra foto se sustituye, y Safari puede borrar los datos de una web que no visitas en siete días. No hay cuenta ni copia en un servidor.

### Recorrido de dibujo

| Paso | Qué dibujar      | En qué fijarse                                           |
| ---- | ---------------- | -------------------------------------------------------- |
| 01   | Esfera craneal   | Volumen del cráneo debajo del cabello.                   |
| 02   | Ejes del rostro  | Giro del eje central e inclinación de las cejas.         |
| 03   | Plano lateral    | Elipse de la sien y posición de la oreja.                |
| 04   | Mandíbula        | Ángulos, anchura del mentón y transición a las mejillas. |
| 05   | Tercios faciales | Nacimiento del pelo, cejas, base de la nariz y mentón.   |
| 06   | Rasgos faciales  | Ojos e iris, cejas, nariz y labios.                      |
| 07   | Silueta y masas  | Agrupaciones de pelo, cara y cuello.                     |
| 08   | Línea limpia     | Bordes esenciales y variaciones de presión.              |
| 09   | Luz y sombra     | Cinco valores desde las sombras al blanco.               |
| 10   | Acabado a lápiz  | Trama, semitonos, contornos y luces reservadas.          |

Los seis primeros pasos superponen las guías al original. Puedes atenuar u ocultar los pasos anteriores. Los cuatro últimos son estudios independientes calculados con los mismos píxeles de la foto. Usa **Aislar retrato** en cualquiera de ellos para sustituir el fondo por papel blanco. El recorte es reversible y mantiene la referencia original.

### Herramientas y gestos

- La mano desplaza el papel. Pellizca con dos dedos para ampliar o usa la rueda del ratón. Un doble toque con la mano activa vuelve a encajar la foto.
- El lápiz toma la presión de los eventos de puntero cuando la proporciona el dispositivo. También funciona con el dedo o el ratón. La goma solo afecta a los trazos de práctica.
- La cuadrícula proporcional de 8 × 8, el espejo y el modo enfoque ayudan a comprobar distancias, asimetrías y valores. Se aplican a la vista. Los PNG conservan la orientación original y el lienzo completo.
- En escritorio, usa ← y → para navegar, B para lápiz, E para goma, H para mano, G para cuadrícula, M para espejo, F para enfoque y 0 para encajar. Deshaz con Ctrl o ⌘ + Z y añade Mayús para rehacer.

## Motor de dibujo: grafito local o difusión IA

El botón **Motor** de la barra superior, o **Motor de dibujo** en el panel de capas de los pasos de dibujo, abre el selector de motor. El valor por defecto es siempre **Grafito local**: el motor de grafito en Web Worker, que funciona sin conexión, sin claves, sin gastar monedas y sin enviar la foto a ningún sitio.

En **Difusión IA**, que es opcional y para mayores de 18 años, hay dos formas de pagar: con monedas o con tu propia clave.

### Con monedas (sandbox)

El botón de la moneda, en la barra superior, muestra el saldo y abre la tienda. **En la web todo es una simulación**: las compras no cobran nada, el dibujo se calcula en tu dispositivo y la foto no se envía. Sirve para probar el recorrido que tendrán las apps de las tiendas.

| Paquete | Monedas | Precio orientativo | Por moneda |
| ------- | ------- | ------------------ | ---------- |
| Boceto  | 8       | 2,99 €             | 0,37 €     |
| Estudio | 25      | 6,99 €             | 0,28 €     |
| Taller  | 60      | 13,99 €            | 0,23 €     |
| Maestro | 150     | 27,99 €            | 0,19 €     |

- Un dibujo en 2K cuesta 1 moneda y uno en 4K, 2. Se empieza con 0.
- La app reserva las monedas antes de generar y las confirma al recibir el dibujo. Si falla o se cancela, vuelven solas. Una reserva que quedó a medias se devuelve a los cinco minutos.
- Reutilizar un dibujo guardado no cuesta nada.
- El saldo y los últimos 50 movimientos están en `localStorage`. **Movimientos recientes → Reiniciar saldo de prueba** lo pone a cero.

`src/billing/` separa la interfaz de quien cobra. `BillingAdapter` es el contrato, `sandboxAdapter.ts` la versión de prueba y `createBilling` elige según la plataforma. Dentro de la app nativa el sandbox nunca se activa.

### Con tu propia clave

| Opción             | Modelo                                                                                            | Credencial                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **OpenAI**         | `gpt-image-2.6-flare`                                                                             | Clave API, enviada como `Authorization: Bearer` a `/v1/images/edits` |
| **Google Gemini**  | `gemini-2.5-flash-image`, que Google retira a partir del 15 de marzo de 2027, u otro que escribas | Clave API en la cabecera `x-goog-api-key`                            |
| **fal.ai**         | `fal-ai/flux-pro/kontext`                                                                         | Clave API, enviada como `Authorization: Key`                         |
| **Mi computadora** | Tu propio puente o servidor                                                                       | URL completa terminada en `/sketch` y token Bearer obligatorio       |

La foto solo se envía al pulsar **Generar dibujo**. Nunca ocurre al abrir una foto ni al mover un control. Puedes cancelar la generación. El límite es de 90 s, ajustable en el puente propio. El dibujo recibido se guarda en memoria para esa foto, ese proveedor y esos ajustes, así que **Usar dibujo guardado** no vuelve a enviar la foto ni gasta cuota. El resultado se convierte a gris, se le quita el tinte del papel y se alinea con la cara detectada. Después pasa por el motor de grafito para obtener los cuatro estudios 07–10, que también son los que se exportan al ZIP de Procreate. Las guías 01–06 y tus trazos no cambian. **Grafito local → Usar grafito local** recupera el dibujo local, y al abrir otra foto se vuelve al grafito local.

Las claves y tokens se guardan solo en memoria. Si marcas **Recordar en este dispositivo**, se guardan sin cifrar en el `localStorage` de ese navegador, por proveedor. Desmarca la casilla para borrarlos. Si cambias la URL del servidor, se borra el token del puente.

### Conectar tu MacBook Air

1. Inicia en el Mac el puente que atiende `POST /sketch`. Debe aceptar JSON `{ imageBase64, mimeType, prompt? }` y exigir `Authorization: Bearer <token>`. Puede responder con bytes `image/png`, `image/jpeg` o `image/webp`, o con JSON `{ imageBase64 }`, `{ image }` o `{ dataUrl }`.
2. Copia en **URL del servidor** la dirección completa, por ejemplo `https://mi-mac.red.ts.net/sketch`.
3. Como el taller publicado usa HTTPS, el puente también debe usar HTTPS, por ejemplo con Tailscale Serve. Con Tailscale, el iPad, el iPhone o el ordenador desde el que abres el taller debe estar conectado a la misma red de Tailscale.
4. Si aparece un error de conexión, comprueba el certificado HTTPS y que el puente permita el origen de esta web mediante CORS, además de las peticiones `OPTIONS` y `POST` y las cabeceras `Content-Type` y `Authorization`.

Los errores de clave o token (401/403), de cuota (429), de modelo no disponible (404), de red o CORS y de tiempo agotado se explican en español dentro del panel.

## Importación en Procreate

[Descargar el ZIP de ejemplo con las 12 capas del retrato de demostración](docs/Loomis-Procreate.zip) · 1122 × 1402 px.

**Exportar → Descargar capas para Procreate** genera un ZIP en el navegador. También se puede descargar el retrato sobre fondo blanco o un PNG individual de cualquier paso o de la práctica.

1. Guarda el ZIP en Archivos del iPad. Tócalo para descomprimirlo.
2. En la galería de Procreate, pulsa **Importar** y elige `01-papel-blanco.png`. Así el lienzo tendrá el tamaño exacto de las capas.
3. En el lienzo, ve a **Acciones → Añadir → Insertar un archivo** e importa la referencia y las capas que quieras, en orden numérico ascendente. Confirma la transformación sin mover ni escalar la imagen.
4. Baja la opacidad de la referencia para estudiar las guías. Crea una capa nueva encima para practicar. Para el acabado, oculta la foto y las guías y deja activo un solo estudio de grafito encima del papel.

El ZIP incluye `GUIA.txt` y los PNG en orden de abajo arriba. Las opacidades del panel son de vista previa. Se exporta cada capa con su intensidad completa para poder ajustar la opacidad en Procreate.

| Archivos | Contenido                                                                               |
| -------- | --------------------------------------------------------------------------------------- |
| 01 y 02  | Papel blanco y fotografía de referencia, opacos.                                        |
| 03 a 08  | Una guía de construcción por paso, sobre transparencia.                                 |
| 09 a 12  | Masas, línea, valores y grafito final, en negro con transparencia proporcional al tono. |
| 13       | Práctica, solo si hay trazos, con las zonas borradas transparentes.                     |

## Ejecución y comprobaciones

Se ha usado Node.js 24 y npm 11. La caché de npm está configurada en `.npm-cache/` dentro del repositorio. Los modelos y archivos WASM ya están incluidos.

```bash
npm ci
npm run dev
```

La ruta es [http://127.0.0.1:5173/loomis-codex-astra/](http://127.0.0.1:5173/loomis-codex-astra/) si el puerto está disponible. El service worker solo se registra en producción. Para probar la copia local, usa la compilación.

```bash
npm run format:check
npm run lint
npm test
npm run check:worker   # tipos del servidor de worker/, que no forma parte de la web
npm run build
npm run preview -- --host 127.0.0.1
```

Visita [http://127.0.0.1:4173/loomis-codex-astra/](http://127.0.0.1:4173/loomis-codex-astra/). Espera a que aparezca **Disponible sin conexión** en **Ayuda y atajos**. Desactiva la red, recarga y prueba otra imagen. El arranque local requiere un servidor HTTP en localhost o una publicación HTTPS. Abrir el HTML como archivo local no permite registrar un service worker.

Para ejecutar Playwright, detén la vista previa anterior y deja libre el puerto 4173. El comando usa la carpeta `dist/` creada por `npm run build` y levanta su propio servidor.

```bash
# En un equipo nuevo sin los motores o sus dependencias
npx playwright install --with-deps chromium webkit

npm run test:e2e
```

Vitest cubre detección, geometría, edición de puntos, segmentación, grafito, exportación, generación de la caché, los conectores de difusión y puente local, la alineación de dibujos externos, el monedero, la bienvenida y el esqueleto del servidor. Playwright prueba Chromium de escritorio a 1440 × 900 y móvil táctil a 390 × 844 y 390 × 664, y WebKit táctil para iPad a 1024 × 768 y 768 × 1024. Usa Chrome si está disponible en Linux. En este entorno, WebKit se inicia con bibliotecas de compatibilidad locales en `.work/webkit/` si existe su lanzador. En una instalación normal se usa el ejecutable de Playwright. Las pruebas se ejecutan en serie para acotar la memoria. Comprueban el contenido de los PNG y del ZIP, el modo sin conexión con fotos nuevas y los controles. Guardan capturas en `test-results/`.

### Instalación en iPad y iPhone

Abre la dirección HTTPS en Safari. Pulsa **Compartir → Añadir a pantalla de inicio**. Abre el icono una vez con red y espera a que se complete la instalación de la copia local, unos 28 MB sin comprimir. Si el sistema libera el almacenamiento del sitio o borras sus datos, abre de nuevo con conexión. Las pruebas emulan un iPad con WebKit. La sensibilidad física del Apple Pencil y la importación final en Procreate requieren comprobarse en el dispositivo.

## Decisiones técnicas y de diseño

- **Vite, React y TypeScript estricto.** El área de trabajo oscura y punteada contrasta con el papel blanco. El naranja distingue las guías del grafito. DM Sans identifica controles y Source Serif 4 da jerarquía a las lecciones. Las fuentes y los iconos se distribuyen localmente. El diseño mantiene visibles las instrucciones en horizontal y las coloca bajo la foto en el móvil y en la tableta vertical. En el móvil, el panel se pliega a una fila. Al corregir guías flota sobre el lienzo: así se aparta durante el arrastre sin que la foto cambie de sitio.
- **Detección.** `src/vision.ts` carga MediaPipe Face Landmarker en CPU bajo demanda, dentro de un worker (`src/vision.worker.ts`) para no congelar el lienzo. Tras un minuto sin uso se cierra y libera la memoria. Si el navegador no ofrece WebGL en los workers, como Safari 16, `src/offload.ts` hace el mismo análisis en la página. Convierte 478 puntos a píxeles de la referencia y reintenta con un recorte central si no detecta un rostro. La demo usa los puntos precalculados de su propia foto. `src/isolate.ts` usa SelfieSegmenter, en el mismo worker, para el recorte opcional. [Procedencia de Face Landmarker](public/vision/CREDITOS.txt) y [de SelfieSegmenter](public/vision/CREDITOS-FONDO.txt).
- **Construcción.** `src/geometry.ts` estima el cráneo a partir del ancho entre sienes y la distancia del entrecejo al mentón. La línea de los ojos fija la inclinación y el desplazamiento del entrecejo permite estimar el giro. Los ajustes individuales se guardan en coordenadas de la foto. La mandíbula se interpola entre sus vértices. La foto, las instrucciones de dibujo y los PNG usan el mismo sistema de coordenadas, sin redondear a píxeles de pantalla.
- **Grafito.** `src/pencil.worker.ts` ejecuta `src/pencil.ts` fuera del hilo de interfaz, con cálculo local alternativo si falla el worker. Combina luminancia, contraste adaptado, desenfoques a varias escalas, contornos, trazos orientados y grano determinista. No genera ni sustituye facciones.
- **Práctica y exportación.** `src/Stage.tsx` recoge presión y muestras del puntero sobre un lienzo separado. `src/studio.ts` y `src/export.ts` reutilizan un búfer al codificar las capas en serie. La transformación de gris a alfa se hace por franjas. `fflate` empaqueta PNG y guía sin enviar nada a un servidor.
- **PWA.** `scripts/offline.mjs` calcula la revisión a partir del contenido de la compilación. El service worker precarga todos los archivos estáticos, incluidos modelo facial, segmentador, variantes WASM con y sin SIMD, fuentes, iconos y worker de dibujo. Al actualizar, las pestañas abiertas mantienen su versión hasta cerrarse. La limpieza se limita a las cachés de esta app.
- **Privacidad y límites.** El navegador debe poder decodificar el formato. Las fotos de grupo, perfiles extremos, zonas tapadas o desenfoque pueden confundir al detector. Si no obtiene un rostro, muestra una plantilla de tres cuartos ajustable. El cráneo, el plano lateral y el nacimiento del pelo son inferencias. El recorte puede perder pelo suelto y el estudio de grafito puede conservar textura de fondos complejos. Revisa las guías antes de usarlas para una pieza definitiva.

## Hacia App Store y Google Play

La web está preparada para empaquetarse, pero **no hay nada publicado, desplegado ni a la venta**.

| Documento                                                                       | Contenido                                                                              |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [Capacitor](docs/capacitor.md)                                                  | Compilar para iOS y Android, permisos, Pencil, compras y betas                         |
| [Servidor de IA y monedas](docs/proxy-backend.md)                               | Diseño de producción. Su [esqueleto](worker/README.md) valida, pero no genera ni cobra |
| [Fichas](docs/tiendas/fichas-tiendas.md)                                        | Textos en español, inglés y alemán                                                     |
| [Privacidad](docs/tiendas/privacidad.md) y [términos](docs/tiendas/terminos.md) | Borradores por revisar con una asesoría                                                |
| [Clasificación por edad](docs/tiendas/clasificacion-edad.md)                    | Opciones y respuestas sugeridas                                                        |

La app nativa se compila con rutas relativas: `VITE_BASE=./ npm run build`. Nunca publiques esa compilación en Pages.

## GitHub Pages

El repositorio previsto se llama `loomis-codex-astra`. La base de Vite es `/loomis-codex-astra/`, salvo que se indique otra con `VITE_BASE`. El manifiesto y la caché usan rutas relativas dentro de ese ámbito. En el repositorio de destino elige **Settings → Pages → Source → GitHub Actions**. El [flujo de publicación](.github/workflows/deploy-pages.yml) ejecuta la instalación reproducible, ESLint, Vitest y la compilación y despliega únicamente `dist/` con cada push a `main`. También admite ejecución manual. No requiere secretos de la aplicación.

Las licencias de fuentes, iconos y bibliotecas distribuidas figuran en [LICENCIAS.txt](public/LICENCIAS.txt) y [la licencia de MediaPipe](public/vision/LICENSE-2.0.txt).
