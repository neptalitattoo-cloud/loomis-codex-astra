# Proxy de IA y monedas · esqueleto

**No está desplegado y no llama a ningún servicio.** Fija el contrato entre la app de las tiendas y su servidor, con sus validaciones y pruebas. La arquitectura de producción está en [`docs/proxy-backend.md`](../docs/proxy-backend.md).

| Ruta                           | Qué hace ahora                                                                       | Qué hará                                               |
| ------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `GET /health`                  | Responde que está vivo.                                                              | Lo mismo.                                              |
| `GET /v1/wallet`               | Exige una sesión con formato válido. Devuelve saldo 0.                               | Saldo y movimientos reales.                            |
| `POST /v1/generate`            | Valida sesión, identificador, calidad, indicaciones y foto. Responde 501 sin cobrar. | Reserva monedas, llama a Gemini y confirma o devuelve. |
| `POST /v1/webhooks/revenuecat` | Comprueba la credencial y la forma del evento. No abona nada.                        | Abona compras y resta reembolsos, una vez por evento.  |

## Pruebas

Desde la raíz del repositorio, sin instalar nada más:

```bash
npm test               # incluye worker/src/index.test.ts
npm run check:worker   # tipos, con las API de los Workers en lugar del DOM
```

`worker/` queda fuera de la web: Vite no lo importa, no llega a `dist/` y el service worker no lo guarda.

## Probarlo en tu equipo

Wrangler no es una dependencia del proyecto. Estas órdenes lo descargan y no publican nada:

```bash
cd worker
cp wrangler.toml.example wrangler.toml
cp .env.example .env          # completa REVENUECAT_WEBHOOK_AUTH
npx wrangler dev
curl http://127.0.0.1:8787/health
```

## Antes de desplegar

- [ ] La sesión se verifica de verdad. Ahora solo se comprueba su formato.
- [ ] Las monedas viven en un Durable Object, con pruebas de reserva, confirmación, devolución y doble envío.
- [ ] El identificador de Nano Banana 3 está confirmado en AI Studio.
- [ ] Hay límites por persona y por IP, tope de gasto diario e interruptor de emergencia.
- [ ] Ni los registros ni las trazas contienen fotos, indicaciones o credenciales.
- [ ] La política de privacidad está publicada y la app pide permiso antes del primer envío.
