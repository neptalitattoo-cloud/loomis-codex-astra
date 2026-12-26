# Política de privacidad (borrador)

> **Borrador del 26 de diciembre de 2026. No es asesoramiento jurídico.** Debe revisarlo una persona especializada en protección de datos antes de publicarlo. Los campos entre corchetes están pendientes. Describe la app prevista para las tiendas: su servidor de IA y sus pagos aún no están en marcha. Lo que solo afecta a la web actual está en el apartado 11.

**Versión:** [PENDIENTE] · **En vigor desde:** [PENDIENTE]

## 1. En pocas palabras

- **En modo local, tu foto no sale de tu dispositivo.** Puedes detectar el rostro, dibujar, practicar y exportar sin cuenta y sin conexión.
- **La IA es opcional.** Solo si lo pides y nos das permiso, enviamos esa foto a Google para crear el dibujo.
- **No guardamos tus fotos ni tus dibujos en nuestros servidores.** Google puede conservarlos hasta 55 días para detectar abusos.
- No hay anuncios, no te seguimos en otras apps y no vendemos tus datos.
- La app es solo para mayores de 18 años.

## 2. Quién es responsable

[PENDIENTE: nombre y apellidos o razón social]
[PENDIENTE: dirección postal completa], Austria
Correo: [PENDIENTE] · Teléfono: [PENDIENTE]
UID: [PENDIENTE, si corresponde]

## 3. Qué ocurre en tu dispositivo

La app usa la foto que eliges para localizar puntos del rostro y dibujar las guías. Es un cálculo geométrico: **no identifica a nadie ni crea un perfil biométrico**.

| Dato                                  | Dónde está               | Cuándo se borra                                                   |
| ------------------------------------- | ------------------------ | ----------------------------------------------------------------- |
| Foto, trazos, ajustes y dibujo activo | Almacenamiento de la app | Al abrir otra foto, al borrar el proyecto o al desinstalar la app |
| Preferencias                          | Almacenamiento de la app | Al desinstalar la app                                             |
| Archivos exportados                   | Donde tú los guardes     | Cuando tú los borres                                              |

Nosotros no podemos ver nada de esto. Las copias de seguridad de tu dispositivo dependen de Apple o de Google.

**Permisos.** La cámara y las fotos se usan solo cuando eliges una imagen. La app no accede a tu ubicación, tus contactos ni tu micrófono.

## 4. Qué ocurre si usas la IA

Antes del primer envío te pediremos permiso con este texto:

> Para crear el dibujo enviaremos esta foto a Google (Gemini). Google puede conservarla hasta 55 días para detectar abusos y no la usa para entrenar. Usa solo fotos propias o con permiso. **[Cancelar] [Enviar foto]**

| Enviamos                                              | Para qué                                               | Base legal (RGPD)                                                             |
| ----------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| La foto reducida, sin ubicación ni datos de la cámara | Crear el dibujo                                        | Ejecución del servicio que pides, art. 6.1.b, y tu permiso previo [CONFIRMAR] |
| Tus indicaciones, si las escribes                     | Ajustar el dibujo                                      | Art. 6.1.b                                                                    |
| Un identificador anónimo y el de la operación         | Cobrar las monedas una sola vez y devolverlas si falla | Art. 6.1.b                                                                    |
| Dirección IP y datos técnicos de la conexión          | Seguridad y límites de uso                             | Interés legítimo en evitar abusos, art. 6.1.f                                 |

- La foto pasa por nuestro servidor solo durante la petición. No la escribimos en disco ni en los registros.
- Puedes retirar tu permiso en los ajustes en cualquier momento. El modo local seguirá funcionando igual.
- **Fotos de otras personas.** Envía solo fotos para las que tengas permiso. No envíes fotos de menores.

## 5. Monedas y pagos

Apple o Google cobran las compras. **Nunca vemos tu tarjeta ni tus datos bancarios.** RevenueCat nos confirma cada compra con un identificador anónimo, y guardamos los movimientos de monedas: fecha, paquete, importe, gasto y reembolso.

Los usamos para mantener tu saldo (art. 6.1.b), atender reclamaciones (art. 6.1.f) y cumplir obligaciones contables (art. 6.1.c).

Si proteges tus monedas con Apple o Google, guardaremos además el identificador de esa cuenta. [PENDIENTE: confirmar si se recibe el correo]

## 6. Quién más trata los datos

| Empresa              | Qué recibe                                | Para qué           | Conservación                          |
| -------------------- | ----------------------------------------- | ------------------ | ------------------------------------- |
| Google (Gemini API)  | Foto, indicaciones y resultado            | Crear el dibujo    | Hasta 55 días, para detectar abusos   |
| Cloudflare           | Tráfico de la IA y movimientos de monedas | Alojar el servidor | [PENDIENTE: revisar la configuración] |
| RevenueCat           | Identificador anónimo y compras           | Validar compras    | [PENDIENTE]                           |
| Apple (App Store)    | Compra y datos de tu cuenta               | Vender y cobrar    | Según su política                     |
| Google (Google Play) | Compra y datos de tu cuenta               | Vender y cobrar    | Según su política                     |

Google (Gemini), Cloudflare y RevenueCat actúan por encargo nuestro. Apple y Google Play son responsables de sus propias tiendas. [PENDIENTE: contratos de encargo firmados y enlaces]

**Fuera de la UE.** Algunas de estas empresas pueden tratar datos en Estados Unidos. Se apoyan en el Marco de Privacidad de Datos UE–EE. UU. o en cláusulas contractuales tipo. [PENDIENTE: comprobar cada una]

## 7. Cuánto tiempo los conservamos

| Dato                   | Plazo                                                                            |
| ---------------------- | -------------------------------------------------------------------------------- |
| Fotos y dibujos        | No los conservamos                                                               |
| Movimientos de monedas | Mientras uses la app y [PENDIENTE] meses después                                 |
| Registro contable      | El plazo legal, siete años por norma general en Austria [CONFIRMAR con asesoría] |
| Registros de seguridad | [PENDIENTE: máximo recomendado, 30 días]                                         |

## 8. Menores

La app es para mayores de 18 años, porque las condiciones de Gemini no permiten ofrecerla a menores. Si crees que un menor nos ha enviado una foto, escríbenos y borraremos lo que tengamos. [Este apartado cambia si se elige otro proveedor: ver `clasificacion-edad.md`]

## 9. Tus derechos

Puedes pedir acceso a tus datos, corregirlos, borrarlos, limitar su uso, recibirlos en un formato reutilizable u oponerte a su tratamiento. También puedes retirar tu permiso sin que afecte a lo ya hecho.

- **En la app:** borra el proyecto desde «Nueva foto» y tu cuenta desde los ajustes. [PENDIENTE: botón de borrado de cuenta]
- **Por correo:** [PENDIENTE]. Responderemos en un plazo máximo de un mes. Incluye el identificador que aparece en los ajustes: sin él no podremos encontrar tus movimientos.
- **Reclamaciones:** ante la autoridad austriaca, [Österreichische Datenschutzbehörde](https://www.dsb.gv.at), Barichgasse 40–42, 1030 Viena, o ante la de tu país.

No tomamos decisiones automatizadas que te afecten legalmente.

## 10. Seguridad y cambios

Las conexiones van cifradas, las claves de los servicios solo están en el servidor y el acceso está limitado a quien lo necesita. Si cambiamos esta política de forma importante, te avisaremos dentro de la app antes de aplicarla.

## 11. Versión web actual

La web de pruebas es distinta de la app de las tiendas:

- Está alojada en **GitHub Pages**. GitHub registra la dirección IP de las visitas por seguridad.
- El monedero es una simulación en tu navegador. No hay pagos ni servidor propio.
- En «Con tu propia clave», la foto va **directamente** al servicio que elijas: OpenAI, Google Gemini, fal.ai o tu propio equipo. Se aplican sus condiciones y su contrato contigo.
- Si marcas «Recordar», la clave se guarda sin cifrar en ese navegador. El dominio `github.io` se comparte con otras páginas de la misma cuenta.

---

## Notas internas. Quitar antes de publicar

**Por completar**

- [ ] Datos del responsable. En la UE, las tiendas los muestran en público: considera usar los del estudio.
- [ ] Bases legales, plazos y transferencias, con la asesoría.
- [ ] Contratos de encargo del art. 28 con Google, Cloudflare y RevenueCat.
- [ ] Registro de actividades y, por el uso de fotos de rostros con IA, valorar una evaluación de impacto.
- [ ] Versiones en alemán e inglés. En Austria, la alemana debe estar lista al lanzar.
- [ ] Una dirección web pública para esta política y otra para el Impressum.

**Respuestas sugeridas para las tiendas**

| Dato                             | App Store · Privacidad de la app                           | Google Play · Seguridad de los datos                         |
| -------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| Fotos                            | Se recopilan: funcionalidad de la app. No para seguimiento | Se recopilan y se comparten con el proveedor de IA; opcional |
| Historial de compras             | Se recopila, vinculado al identificador                    | Se recopila                                                  |
| Identificador de usuario         | Se recopila                                                | Se recopila                                                  |
| Otros contenidos (indicaciones)  | Se recopilan                                               | Se recopilan; opcional                                       |
| Ubicación, contactos, publicidad | No                                                         | No                                                           |

Declara las fotos aunque tu servidor no las guarde: Google las conserva más tiempo del necesario para responder, y eso cuenta como recopilación.
