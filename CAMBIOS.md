# Cambios

## Preparación para las tiendas · 26 de diciembre de 2026

Rama `feature/tiendas-opus`. **Nada está publicado, desplegado ni a la venta**, y no se ha creado ninguna cuenta. La app conserva su nombre, «Loomis · Taller de retrato».

### P1. Interfaz móvil e iPad, y bienvenida

- **Qué.** Bienvenida de tres pantallas, que se puede saltar y volver a abrir desde la ayuda. Cabecera de dos filas en el móvil, con el saldo siempre visible. Panel inferior plegable. En la tableta vertical, el panel pasa debajo y el papel ocupa el ancho.
- **Por qué.** A 390 × 664 px, corregir guías dejaba 178 × 222 px de papel (hallazgo 6.5 de la auditoría). Ahora quedan 234 × 293 px con todos los deslizadores a la vista y 319 × 399 px con el panel plegado, que además se aparta al arrastrar. Al practicar, de 158 × 198 a 291 × 364 px. En el iPad vertical, el papel pasa de 395 × 494 a 447 × 559 px.
- **De paso.** Pulsar una vista antes de que cargue la primera foto ya no se pierde.
- **Archivos.** `src/Welcome.tsx`, `src/onboarding.ts`, `src/Dialog.tsx`, `src/Controls.tsx`, `src/Stage.tsx`, `src/App.tsx`, `src/session.ts`, `src/style.css`.
- **Pruebas.** `src/onboarding.test.ts`, `src/session.test.ts`, `tests/onboarding.spec.ts`, `tests/panel.spec.ts`.

### P2. Monedero y tienda de prueba

- **Qué.** Cuatro paquetes, saldo inicial de 0, historial, reinicio y reserva con devolución automática. Se paga con monedas o, como hasta ahora, con clave propia.
- **Por qué.** Probar el recorrido completo antes de conectar RevenueCat. En la web no se cobra, no se llama a ninguna IA y no se envía la foto.
- **Archivos.** `src/billing/`, `src/ShopDialog.tsx`, `src/useWallet.ts`, `src/Coin.tsx`, `src/EnginePanel.tsx`, `src/engines.ts`.
- **Pruebas.** `src/billing/billing.test.ts`, `tests/stores.spec.ts`.

### P3. Capacitor

- **Qué.** `capacitor.config.ts`, variable `VITE_BASE` y [guía de empaquetado](docs/capacitor.md). Sin paquetes nativos.
- **Por qué.** `npm ci`, la web y la copia sin conexión siguen igual. Dentro de la app se ocultan las claves propias y se desactivan las compras de prueba.

### P4. Servidor

- **Qué.** [Diseño de producción](docs/proxy-backend.md) y esqueleto en `worker/`, sin desplegar.
- **Por qué.** Las claves y el saldo no pueden vivir en la app. El esqueleto fija el contrato y sus defensas.
- **Pruebas.** `worker/src/index.test.ts` y `npm run check:worker`.

### P5. Textos

- [Privacidad](docs/tiendas/privacidad.md), [términos](docs/tiendas/terminos.md), [fichas en español, inglés y alemán](docs/tiendas/fichas-tiendas.md) y [clasificación por edad](docs/tiendas/clasificacion-edad.md). Son borradores con campos pendientes.

### Extra. MediaPipe fuera de la página (hallazgo 4.2)

- **Qué.** La detección del rostro y el recorte del fondo corren en un worker, que se cierra tras un minuto sin uso.
- **Por qué.** La interfaz se congelaba hasta 200 ms con cada foto en un ordenador, y más en una tableta. En Chromium ya no hay pausas de más de 60 ms.
- **Límite.** Necesita WebGL dentro de los workers, que Safari ofrece desde la versión 17. Sin él se analiza en la página, como antes. No se ha medido en un iPad real.
- **Archivos.** `src/vision.ts`, `src/vision.worker.ts`, `src/offload.ts`, `src/detection.ts`, `src/isolate.ts`, `vite.config.ts`.
- **Pruebas.** `src/offload.test.ts`, `tests/resilience.spec.ts`.

### Pendiente

- Exportar desde la app nativa: la descarga por enlace no funciona dentro de WKWebView.
- Sesión verificada, RevenueCat, llamada real a la IA, permiso previo, denuncias y borrado de cuenta.
- El dibujo 4K no aporta nada todavía: el taller trabaja a 1700 px como máximo.
- Probar en un iPad y un iPhone reales.
