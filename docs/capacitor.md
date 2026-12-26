# Empaquetar el taller para iOS y Android con Capacitor

Guía práctica para convertir esta web en las apps de App Store y Google Play.

**Estado a 26 de diciembre de 2026.** Está lista la configuración ([`capacitor.config.ts`](../capacitor.config.ts)) y la web ya reconoce cuándo se ejecuta dentro de la app. Todavía no se ha ejecutado `cap add`, no hay proyectos nativos y no se ha instalado ningún paquete de Capacitor. Nada de esto se ha probado en un iPhone, un iPad o un Android reales.

## 1. Qué hace ya la web dentro de la app

`isNativeApp()`, en `src/offline.ts`, detecta Capacitor. Cuando devuelve `true`:

| Comportamiento                               | Motivo                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| No registra el service worker                | Los archivos ya van en el paquete y WKWebView no admite service workers con el esquema de Capacitor.        |
| Oculta los motores con clave propia y puente | Las tiendas pueden rechazar claves que desbloquean funciones (Apple 3.1.1) o depender de otra app (4.2.3).  |
| Desactiva las compras de prueba              | El monedero sandbox daría monedas gratis. Hasta conectar RevenueCat, la tienda dice que no está disponible. |
| Conserva el modo local completo              | Detección, guías, grafito, práctica y exportación no necesitan red.                                         |

## 2. Requisitos

| Para                  | Hace falta                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| iOS con Capacitor 9   | Mac con Apple Silicon, macOS 26.6, Xcode 27 y Node 24. La app funcionará desde iOS 16.                        |
| iOS con Capacitor 8.5 | Xcode 26, que Apple aún acepta. Es la alternativa si el MacBook Air no admite Xcode 27.                       |
| Android               | Android Studio y su SDK. La app funcionará desde Android 8. Sirve cualquier ordenador.                        |
| Publicar              | Apple Developer Program (99 USD al año) y Google Play Console (25 USD, una vez), con la identidad verificada. |

Comprueba las versiones en [capacitorjs.com](https://capacitorjs.com/docs) antes de empezar: cambian varias veces al año.

## 3. La base de Vite

La web y la app se compilan con el mismo código y distinta ruta base:

| Destino      | Orden                        | Base                   |
| ------------ | ---------------------------- | ---------------------- |
| GitHub Pages | `npm run build`              | `/loomis-codex-astra/` |
| Capacitor    | `VITE_BASE=./ npm run build` | `./` (rutas relativas) |

En PowerShell: `$env:VITE_BASE='./'; npm run build`. Quita después la variable con `Remove-Item Env:VITE_BASE`.

- Las dos compilaciones escriben en `dist/`. **No publiques en Pages una compilación con `VITE_BASE=./`** y recompila antes de cada `cap sync`.
- La política de contenido (CSP) no cambia. `'self'` equivale a `capacitor://localhost` en iOS y a `https://localhost` en Android.
- `dist/sw.js` también se genera para la app. No se registra y ocupa unos pocos kilobytes.
- Comprobado en Chromium, sirviendo la compilación relativa desde la raíz y simulando Capacitor: abre, detecta un rostro nuevo, no registra el service worker y no incumple la CSP.

## 4. Primera vez

```bash
npm install @capacitor/core
npm install --save-dev @capacitor/cli
npm install @capacitor/ios @capacitor/android \
  @capacitor/camera @capacitor/filesystem @capacitor/share @capacitor/app

VITE_BASE=./ npm run build
npx cap add ios
npx cap add android
npx cap sync
npx cap open ios       # abre Xcode
npx cap open android   # abre Android Studio
```

Después de instalar `@capacitor/cli`, cambia el tipo local de `capacitor.config.ts` por el suyo:

```ts
import type { CapacitorConfig } from '@capacitor/cli'
```

Sube a Git las carpetas `ios/` y `android/`, y añádelas a `ignores` en `eslint.config.js` y a `.prettierignore`. Nunca subas certificados, perfiles, el archivo `.jks` ni sus contraseñas.

> **El `appId` es provisional.** `com.neptalitattoo.loomistaller` no se puede cambiar después de publicar. Decide antes la marca definitiva. El nombre «Loomis» tiene riesgo de marca registrada.

### Después de cada cambio

```bash
VITE_BASE=./ npm run build && npx cap sync
```

## 5. Permisos

### iOS: `ios/App/App/Info.plist`

```xml
<key>NSCameraUsageDescription</key>
<string>Haz una foto para usarla como referencia de tu dibujo. Se procesa en tu dispositivo.</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>Elige la foto que quieres dibujar. El modo local no la envía a ningún sitio.</string>
<key>NSPhotoLibraryAddUsageDescription</key>
<string>Guarda en Fotos los dibujos que exportes.</string>
<key>ITSAppUsesNonExemptEncryption</key>
<false/>
```

- El selector actual (`<input type="file" accept="image/*">`) ya ofrece «Hacer foto» en iOS. **Sin `NSCameraUsageDescription`, la app se cierra al elegirla.** También es un motivo habitual de rechazo.
- Traduce estos textos al inglés y al alemán con `InfoPlist.strings`.
- La clave de cifrado declara que solo se usa HTTPS estándar. Confírmalo si añades otra criptografía.
- Añade `PrivacyInfo.xcprivacy`. Cada plugin debe declarar las API de «motivo obligatorio» que use.

### Android

No declares `CAMERA`, `READ_MEDIA_IMAGES` ni `READ_EXTERNAL_STORAGE`. El plugin de cámara abre la cámara y el selector de fotos del sistema, que no piden permisos. Solo hace falta `INTERNET`, y Capacitor ya lo incluye.

## 6. Cambios de código antes de la primera beta

1. **Exportación. Bloquea la beta.** `saveBlob`, en `src/export.ts`, descarga con un enlace. Ese sistema no guarda archivos dentro de WKWebView ni del WebView de Android. En la app hay que escribir el archivo con `@capacitor/filesystem`, en `Directory.Cache`, y abrir la hoja de compartir con `@capacitor/share`. Desde ahí se envía a Procreate o a Archivos.
   - El ZIP ocupa varios megabytes: 4,6 MB con la foto de demostración. Escríbelo por partes o con [`capacitor-blob-writer`](https://github.com/diachedelic/capacitor-blob-writer). Pasarlo entero en Base64 puede agotar la memoria.
2. **Botón «Atrás» de Android.** Con `App.addListener('backButton', …)`: cierra primero el diálogo abierto, después el recorrido y solo entonces la app.
3. **RevenueCat.** Ver la sección 8.
4. **Compra e IA.** El Worker de [`docs/proxy-backend.md`](proxy-backend.md) debe estar desplegado y probado.
5. **Fotos.** `@capacitor/camera` es opcional. El selector web funciona, pero el plugin da un control mejor del tamaño.
6. **Actualización sin tienda.** Apple y Google solo permiten cambiar por esa vía el contenido web, nunca la función principal de la app. No está previsto.

## 7. Apple Pencil y WKWebView

La práctica usa eventos de puntero, que WKWebView también entrega: presión, inclinación y dirección. `PalmGuard`, en `src/pointers.ts`, descarta la palma y da prioridad al lápiz.

**Límites conocidos**

- WebKit limita el lienzo a 60 Hz, también en un iPad Pro de 120 Hz ([fallo 294338](https://bugs.webkit.org/show_bug.cgi?id=294338)). Si el trazo se siente lento, la solución es un plugin propio con PencilKit solo para esa capa.
- El doble toque y el apretón del Pencil no llegan a la web. También necesitan código nativo.

**Qué comprobar en un iPad real**

- [ ] Trazo suave y rápido, con la palma apoyada antes, durante y después.
- [ ] Sombreado con el lápiz tumbado.
- [ ] Zoom con dos dedos justo después de dibujar.
- [ ] Que mantener pulsado no abra la lupa ni el menú de copiar.
- [ ] Que «Escritura a mano» no se active en los campos de texto por error.
- [ ] Pantalla dividida, Stage Manager y giro sin perder el trabajo.
- [ ] Recuperar el proyecto tras cerrar la app desde el selector.
- [ ] Memoria estable al abrir varias fotos de 12 MP o más seguidas.

**Almacenamiento.** El autoguardado usa IndexedDB dentro de la app. Se borra al desinstalarla y el sistema podría liberarlo si falta espacio. Si en las pruebas se pierde algún proyecto, guarda la foto y los trazos con `@capacitor/filesystem`.

**MediaPipe.** Mantén `delegate: 'CPU'`. Hay errores conocidos con GPU en iOS. Los modelos y el WebAssembly suman 26,5 MB dentro del paquete. Puedes ahorrar 11 MB quitando la variante sin SIMD, pero entonces sube el mínimo a iOS 16.4: es la primera versión de Safari con WebAssembly SIMD. En Android basta un WebView 91 o posterior.

## 8. RevenueCat: monedas y tiendas

La interfaz solo conoce `BillingAdapter` (`src/billing/types.ts`). Conectar las tiendas consiste en escribir un adaptador más.

1. Crea en App Store Connect y en Play Console cuatro **productos consumibles** con estos identificadores provisionales:

   | Producto     | Paquete | Monedas | Precio orientativo |
   | ------------ | ------- | ------- | ------------------ |
   | `sketch_8`   | Boceto  | 8       | 2,99 €             |
   | `studio_25`  | Estudio | 25      | 6,99 €             |
   | `atelier_60` | Taller  | 60      | 13,99 €            |
   | `master_150` | Maestro | 150     | 27,99 €            |

2. En RevenueCat, crea una oferta con los cuatro productos y una **moneda virtual**, y asocia a cada producto las monedas que abona.
3. Instala `@revenuecat/purchases-capacitor` y crea `src/billing/revenueCatAdapter.ts`:

   | Método                        | Implementación                                                                                                                    |
   | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
   | `loadOfferings`               | `Purchases.getOfferings()`. Muestra el precio localizado de la tienda, nunca el del catálogo.                                     |
   | `purchasePack`                | `Purchases.purchasePackage()`. Cancelar no es un error. Después, consulta el saldo.                                               |
   | `restorePurchases`            | `Purchases.restorePurchases()`. Solo recupera compras permanentes, como un futuro Taller Pro. Las monedas consumibles no vuelven. |
   | `getBalance`                  | Saldo del servidor: `GET /v1/wallet`.                                                                                             |
   | `spendCoins`                  | Solo comprueba el saldo. El Worker reserva de verdad en `POST /v1/generate`, con el mismo `requestId`.                            |
   | `confirmSpend`, `refundCoins` | Vuelven a consultar el saldo. El servidor ya habrá confirmado o devuelto.                                                         |
   | `getLedger`, `subscribe`      | Movimientos del servidor y `addCustomerInfoUpdateListener`.                                                                       |

4. En `createBilling` (`src/billing/index.ts`), devuelve ese adaptador cuando `native` sea verdadero.
5. Usa la clave **pública** del SDK en la app. La clave secreta y la de Gemini solo viven en el Worker.

**Identidad.** La app funciona sin cuenta. Las monedas se vinculan al identificador anónimo de RevenueCat, que puede perderse al desinstalar o cambiar de móvil. Ofrece «Proteger mis monedas» con Apple o Google en la primera compra. Si creas cuentas, Apple exige poder borrarlas desde la app.

**Prueba de compras.** Usa cuentas de prueba (Sandbox de Apple y _license testers_ de Google). Repite cada caso: compra, cancelación, pago pendiente, reembolso y pérdida de red a mitad.

## 9. Firma y pruebas

### iOS y TestFlight

1. En Xcode, elige tu equipo en **Signing & Capabilities** y activa la firma automática. Añade **In-App Purchase**.
2. Aumenta `CURRENT_PROJECT_VERSION` en cada envío y `MARKETING_VERSION` en cada versión pública.
3. **Product → Archive → Distribute App → App Store Connect**.
4. En App Store Connect, abre **TestFlight**. Hasta 100 personas de tu equipo pueden probarla sin revisión. Los testers externos necesitan una revisión breve.
5. Inscríbete en el **Small Business Program** antes de vender. La comisión del 15 % no se aplica al instante.

### Android y pruebas de Google Play

1. Crea la clave de subida con **Build → Generate Signed App Bundle** y activa Play App Signing. Guarda el `.jks` y sus contraseñas en dos sitios seguros.
2. Aumenta `versionCode` en cada envío.
3. Sube el `.aab` a **Prueba interna**: hasta 100 testers y disponible en minutos.
4. Las cuentas personales nuevas necesitan una **prueba cerrada con 12 testers durante 14 días seguidos** antes de publicar. Invita a 15 o 20, por si alguien abandona.

## 10. Antes de enviar a revisión

- [ ] Funciona en modo avión desde el primer inicio, sin mensajes de error.
- [ ] Exportar abre la hoja de compartir con el ZIP y con el PNG.
- [ ] Antes de enviar la primera foto a la IA, pide permiso y nombra a Google (Apple 5.1.2(i)).
- [ ] Cada dibujo de IA tiene «Denunciar resultado» (Apple 1.2 y política de IA de Google Play).
- [ ] Los precios salen de la tienda y las monedas no caducan.
- [ ] Las notas de revisión explican qué funciona en el dispositivo: detección, guías, grafito, lápiz y capas para Procreate (Apple 4.2).
- [ ] Hay enlaces a la privacidad, los términos y el Impressum dentro de la app.
- [ ] La clasificación por edad coincide con [`docs/tiendas/clasificacion-edad.md`](tiendas/clasificacion-edad.md).
- [ ] Las capturas y la cabecera no muestran precios (Apple 2.3).
