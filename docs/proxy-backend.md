# Servidor de IA y monedas: diseño para producción

**Estado: diseño, sin desplegar.** El esqueleto de [`worker/`](../worker/README.md) valida las peticiones, pero no genera, no cobra y no guarda nada. En la web, el monedero y la respuesta de la IA se simulan en el dispositivo.

Los precios y plazos proceden de la investigación del 26 de diciembre de 2026. Compruébalos antes de lanzar.

## 1. Por qué hace falta un servidor

- **La clave de Gemini no puede ir en la app.** Cualquiera puede extraerla del paquete y gastar a tu costa.
- **El saldo no puede vivir en el teléfono.** Se podría editar.
- **RevenueCat solo permite gastar monedas desde un servidor** en Android y Capacitor.

El modo local no usa nada de esto: sigue funcionando gratis y sin conexión aunque el servidor caiga.

## 2. Recorrido de un dibujo

```
App (Capacitor)              Worker de Cloudflare             Durable Object      Gemini
     │                              │                         (uno por persona)     │
     │ POST /v1/session  (attest)   │                               │               │
     │─────────────────────────────>│ verifica la app               │               │
     │<──────── JWT de 15 min ──────│                               │               │
     │                              │                               │               │
     │ POST /v1/generate            │                               │               │
     │ Idempotency-Key: requestId   │ reserve(requestId, coste)     │               │
     │─────────────────────────────>│──────────────────────────────>│ ¿hay saldo?   │
     │                              │<───────── reservada ──────────│ resta y anota │
     │                              │ foto + prompt del servidor    │               │
     │                              │──────────────────────────────────────────────>│
     │                              │<───────────────── imagen ─────────────────────│
     │<──────── image/png ──────────│                               │               │
     │                              │ entrega completa: confirm() ─>│ gasto firme   │
     │                              │ fallo o corte:    refund() ──>│ vuelve a sumar│
     │                              │                               │               │
     │   RevenueCat ── webhook ────>│ credit(event.id, monedas) ───>│ suma una vez  │
```

1. **Identidad.** La app demuestra que es auténtica con App Attest (iOS) o Play Integrity (Android). El Worker responde con un JWT de 15 minutos cuyo `sub` es el identificador anónimo de RevenueCat. Ese identificador no es secreto: por sí solo nunca da acceso.
2. **Consentimiento.** Antes del primer envío, la app nombra a Google y pide permiso. El Worker rechaza peticiones sin ese consentimiento registrado.
3. **Reserva.** El Durable Object comprueba el saldo y resta 1 moneda (2K) o 2 (4K) en una sola transacción.
4. **Generación.** El Worker llama a Gemini Nano Banana 3 con el prompt del servidor. De la app solo acepta la foto, la calidad y unas indicaciones de hasta 300 caracteres.
5. **Entrega.** La imagen se envía según llega y no se guarda. Al terminar el envío, el gasto se confirma.
6. **Reembolso automático.** Si Gemini falla, bloquea la foto o tarda más de 90 s, o si se corta la conexión, las monedas vuelven.

## 3. Contrato

| Ruta                           | Autorización                   | Respuesta                                                             |
| ------------------------------ | ------------------------------ | --------------------------------------------------------------------- |
| `GET /health`                  | Ninguna                        | Estado del servicio                                                   |
| `GET /v1/wallet`               | `Bearer` de sesión             | `{ balance, ledger, costs }`                                          |
| `POST /v1/generate`            | `Bearer` y `Idempotency-Key`   | `image/png`, con `X-Loomis-Coste` y `X-Loomis-Saldo`                  |
| `POST /v1/webhooks/revenuecat` | Cabecera secreta de RevenueCat | `{ received: true }`                                                  |
| `POST /v1/session`             | App Attest o Play Integrity    | JWT corto. **Pendiente: no está en el esqueleto**                     |
| `POST /v1/reports`             | `Bearer` de sesión             | Denuncia de un resultado. **Pendiente: lo exigen Apple 1.2 y Google** |
| `DELETE /v1/account`           | `Bearer` de sesión             | Borrado de datos. **Pendiente**                                       |

Cuerpo de `POST /v1/generate`:

```json
{ "imageBase64": "…", "quality": "2K", "notes": "Sombras suaves" }
```

### Errores

El formato es siempre `{ "error": { "code", "message" } }`, con el mensaje en español.

| HTTP | `code`                                 | ¿Se cobra?   | Qué debe hacer la app                          |
| ---- | -------------------------------------- | ------------ | ---------------------------------------------- |
| 400  | `peticion_no_valida`, `foto_no_valida` | No           | Corregir la petición                           |
| 401  | `sin_sesion`                           | No           | Renovar la sesión y repetir una vez            |
| 402  | `saldo_insuficiente`                   | No           | Abrir la tienda                                |
| 409  | `en_curso`                             | Ya reservado | Esperar. No crear otra solicitud               |
| 409  | `solicitud_cerrada`                    | No           | Repetir con otro `requestId`                   |
| 413  | `demasiado_grande`                     | No           | Reducir la foto                                |
| 422  | `foto_bloqueada`                       | Se devuelve  | Explicar que el servicio no admite esa foto    |
| 429  | `demasiadas_peticiones`                | No           | Esperar lo que indique `Retry-After`           |
| 502  | `proveedor_no_responde`                | Se devuelve  | Ofrecer repetir                                |
| 503  | `ia_en_pausa`                          | No           | Informar de que el modo local sigue disponible |

## 4. Monedas sin doble gasto

Cada persona tiene un **Durable Object** con SQLite. Atiende sus operaciones de una en una, así que dos toques seguidos no pueden gastar la misma moneda.

```sql
CREATE TABLE movimientos (
  request_id TEXT PRIMARY KEY,   -- requestId de la app o event.id de RevenueCat
  tipo       TEXT NOT NULL,      -- compra, gasto_ia, reembolso_error, reembolso_tienda
  monedas    INTEGER NOT NULL,   -- con signo
  estado     TEXT NOT NULL,      -- reservada, confirmada, devuelta
  resumen    TEXT,               -- SHA-256 del cuerpo, para detectar un requestId reutilizado
  creado     INTEGER NOT NULL
);
CREATE TABLE saldo (monedas INTEGER NOT NULL CHECK (monedas >= 0));
```

| Llega un `requestId`…            | Resultado                                          |
| -------------------------------- | -------------------------------------------------- |
| nuevo, con saldo                 | Reserva y continúa                                 |
| nuevo, sin saldo                 | 402. No se escribe nada                            |
| `reservada`                      | 409 `en_curso`. Nunca se llama dos veces a Gemini  |
| `confirmada` o `devuelta`        | 409 `solicitud_cerrada`                            |
| repetido con otra foto o calidad | 422. Evita reutilizar una reserva para otro dibujo |

- **Reservas huérfanas.** Una alarma del Durable Object devuelve las que lleven más de 5 minutos sin cerrarse, por ejemplo si el Worker se reinicia. El monedero de prueba de la web hace lo mismo.
- **La devolución y la confirmación solo actúan sobre una reserva.** Repetirlas no cambia nada.
- **Compras.** El webhook abona `NON_RENEWING_PURCHASE` una vez por `event.id`, después de confirmar la compra con la API de RevenueCat. Cualquier fallo responde 5xx para que RevenueCat reintente.
- **Reembolsos de la tienda.** `CANCELLATION` resta las monedas sin bajar de cero. Si la persona ya las gastó, la pérdida es de unos 0,065 € por moneda. Suspende la IA a quien lo repita.

**Alternativa.** RevenueCat ofrece monedas virtuales con su propio saldo. Ahorra parte del libro, pero cada gasto depende de una llamada más y la reserva con devolución habría que construirla encima. Si la eliges, el Durable Object sigue haciendo falta para impedir solicitudes duplicadas.

## 5. Proveedor

- **Modelo:** Gemini **Nano Banana 3**. Guarda su identificador en la variable `GEMINI_MODEL`, copiado de AI Studio. No está confirmado en este documento.
- **Migración con fecha límite.** El modo de clave propia usa todavía `gemini-2.5-flash-image`, que Google retira **a partir del 15 de marzo de 2027**. El servidor debe nacer ya con el relevo. En la web, pon el modelo nuevo el primero de la lista en `src/models.ts`.
- **Nivel de pago obligatorio.** En el EEE, el gratuito no se puede usar para dar servicio a otras personas.
- **Solo mayores de 18.** Sus términos prohíben las apps a las que probablemente accedan menores. Ver [`clasificacion-edad.md`](tiendas/clasificacion-edad.md).
- **Reintentos:** uno como máximo, solo ante 429 o 503, y con la misma reserva.
- **Memoria.** Una imagen 4K en Base64 ronda los 27 MB y un Worker dispone de 128 MB. Pide JPEG, decodifica por partes y mide antes de activar el 4K.

> **El 4K aún no aporta nada a quien paga.** El taller trabaja a 1700 px como máximo y reduce cualquier imagen mayor. Antes de vender dibujos 4K hay que poder exportar la imagen original, o quitar esa opción.

## 6. Seguridad

- [x] Ninguna clave de proveedor en la app ni en la web.
- [x] CORS con lista exacta: `capacitor://localhost` y `https://localhost`. Nunca `*` ni el origen recibido. CORS no autentica: esa función es de la sesión.
- [x] Máximo de 4 MB por petición, contado mientras se lee. La app envía entre 0,3 y 1,5 MB.
- [x] Firma del archivo comprobada: solo JPEG, PNG o WebP.
- [x] Webhook con secreto comparado en tiempo constante. Sin secreto configurado, se rechaza todo.
- [ ] Sesión verificada con App Attest y Play Integrity.
- [ ] Límites: 6 dibujos por minuto y 60 al día por persona; 30 peticiones por minuto por IP.
- [ ] **Tope de gasto diario.** Al alcanzarlo, `ia_en_pausa` y aviso. Con 10 USD se cubren unos 198 dibujos en 2K.
- [ ] Interruptor `IA_ACTIVA=false` para detener la IA sin publicar otra versión.
- [ ] Clave de Gemini limitada a su API, en un proyecto propio con presupuesto y alertas al 50, 80 y 100 %.
- [ ] Tras varias fotos bloqueadas seguidas, pausa de la IA para esa persona.

Las casillas marcadas ya están en el esqueleto y tienen pruebas.

## 7. Privacidad

| Dato                   | Qué pasa                                                                    |
| ---------------------- | --------------------------------------------------------------------------- |
| Foto y dibujo          | Solo en memoria durante la petición. Ni R2, ni D1, ni registros             |
| Metadatos de la foto   | No llegan: la app la vuelve a codificar sin ubicación ni datos de la cámara |
| Indicaciones escritas  | Se envían a Gemini. No se guardan                                           |
| Movimientos de monedas | En el Durable Object, con jurisdicción UE                                   |
| Contabilidad           | En D1, con un seudónimo (HMAC) en lugar del identificador                   |
| Métricas               | Contadores sin identificar: resultado, calidad, duración y coste            |

- **No prometas «retención cero».** Nosotros no guardamos fotos, pero **Google puede conservar entradas y resultados hasta 55 días** para detectar abusos. En el nivel de pago no los usa para entrenar.
- Sin copia en el servidor, **cerrar la app a mitad pierde el dibujo**. La moneda vuelve. Generar en segundo plano exigiría guardar el resultado unas horas, cifrado, y declararlo.
- Desactiva el registro de cuerpos y cabeceras en Workers Logs y en cualquier herramienta de errores.
- Firma un contrato de encargo (art. 28 del RGPD) con Cloudflare, RevenueCat y Google, y revisa sus transferencias fuera de la UE.
- El Reglamento de IA exige marcar los resultados. Gemini incluye SynthID, pero el grafito del taller podría borrarlo: añade metadatos y el texto «Creado con IA» al exportar.

## 8. Registro contable y alertas

Una línea en D1 por operación: fecha, seudónimo, tipo, monedas, estado, modelo, calidad y coste estimado. Sirve para atender reclamaciones, cuadrar con los informes de Apple, Google y RevenueCat y detectar abusos. Confirma con la asesoría fiscal el plazo de conservación: la norma general en Austria es de siete años.

| Alerta                             | Umbral inicial                         |
| ---------------------------------- | -------------------------------------- |
| Gasto de IA del día                | 50 % y 80 % del tope                   |
| Reembolsos por fallo               | Más del 5 % en una hora                |
| Reservas huérfanas                 | Más de 3 en una hora                   |
| Webhooks rechazados o con error    | Cualquiera                             |
| Descuadre entre compras y abonos   | Cualquiera, en una comprobación diaria |
| Personas con más de 40 dibujos/día | Revisión manual                        |

## 9. Costes

Tipo de cambio: 1 € = 1,0704 USD. El coste prudente suma la foto de entrada, un 10 % de repeticiones y un 20 % de IVA no deducible.

| Nano Banana 3 | Precio oficial | En euros | Coste prudente | Monedas |
| ------------- | -------------- | -------- | -------------- | ------- |
| 2K            | 0,0504 USD     | 0,047 €  | **0,065 €**    | 1       |
| 4K            | 0,113 USD      | 0,106 €  | **0,142 €**    | 2       |

| Paquete      | Precio  | Tras IVA y comisión | IA prudente | Margen  |
| ------------ | ------- | ------------------- | ----------- | ------- |
| Boceto, 8    | 2,99 €  | 2,12 €              | 0,52 €      | 1,60 €  |
| Estudio, 25  | 6,99 €  | 4,95 €              | 1,63 €      | 3,33 €  |
| Taller, 60   | 13,99 € | 9,91 €              | 3,90 €      | 6,01 €  |
| Maestro, 150 | 27,99 € | 19,83 €             | 9,75 €      | 10,08 € |

- En el paquete más ajustado, Maestro, cada moneda deja 0,132 €. Un 4K a una sola moneda perdería dinero.
- **Costes fijos:** Cloudflare Workers, desde 5 USD al mes. RevenueCat es gratis hasta 2.500 USD de ventas al mes y después cobra el 1 %.

| Dibujos 2K al mes | IA prudente | Con Cloudflare |
| ----------------- | ----------- | -------------- |
| 100               | 6,50 €      | 11,20 €        |
| 1.000             | 65 €        | 70 €           |
| 5.000             | 325 €       | 330 €          |

**Por qué no se regalan monedas.** Con una conversión del 2,4 %, una moneda por instalación cuesta hasta 2,71 € por comprador, y tres, hasta 8,13 €. Es más que el margen de los paquetes pequeños.

## 10. Orden de trabajo

1. Decidir la edad mínima, la marca y el proveedor.
2. `POST /v1/session` con App Attest y Play Integrity.
3. Durable Object del monedero, con pruebas de reserva, devolución, doble envío y alarma.
4. Webhook y API de RevenueCat, en sandbox.
5. Llamada a Gemini, con tope de gasto e interruptor desde el primer día.
6. Denuncias, consentimiento y borrado de cuenta.
7. Prueba completa en TestFlight y Prueba interna: compra, dibujo, fallo, corte de red y reembolso deben cuadrar.
8. Políticas publicadas y revisadas. Solo entonces, desplegar en producción.
