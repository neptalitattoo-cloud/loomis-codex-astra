# Clasificación por edad

Análisis y respuestas sugeridas para App Store y Google Play. **Documento interno, 26 de diciembre de 2026.** Los cuestionarios cambian: responde siempre según lo que haga la versión que envíes.

## 1. La decisión

El contenido de la app es apto para cualquier edad. El límite lo pone el proveedor de IA: los [términos de Gemini](https://aistudio.google.com/docs/terms) prohíben usarla en apps dirigidas a menores de 18 años o a las que probablemente accedan.

| Opción                                    | Edad       | A favor                                                           | En contra                                                                                        |
| ----------------------------------------- | ---------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **A. Gemini, solo adultos (recomendada)** | 18+        | La más barata por dibujo y la más simple de justificar            | Renuncia al público escolar y a parte de los estudiantes                                         |
| B. Otro proveedor, por ejemplo OpenAI     | 13+ o 16+  | Llega a estudiantes                                               | Salvaguardas para menores, consentimiento desde los 14 años en Austria, coste y revisión mayores |
| C. Lanzar primero solo el modo local      | 4+ / todas | Sin IA no hay edad mínima, servidor ni monedas. Salida más rápida | Sin ingresos al principio. Al añadir Gemini habría que subir la edad a 18                        |

**Recomendación:** A, si quieres vender monedas desde el primer día. C es una alternativa seria para validar la app en las tiendas con menos riesgo.

Pedir la edad dentro de la app **no basta** para mantener Gemini en una app abierta a menores: la condición se refiere a quién puede acceder a la app, no solo a quién pulsa el botón.

## 2. App Store (opción A)

Las clasificaciones actuales de Apple son 4+, 9+, 13+, 16+ y 18+. Con estas respuestas, el cuestionario daría una edad baja. **Súbela a mano a 18+**, porque tus condiciones exigen esa edad.

| Pregunta                                               | Respuesta | Motivo                                                                                       |
| ------------------------------------------------------ | --------- | -------------------------------------------------------------------------------------------- |
| Controles parentales                                   | No        | No hay                                                                                       |
| Comprobación de edad                                   | No        | Solo se declara en las condiciones. Cambia a «Sí» si añades una                              |
| Acceso web sin restricciones                           | No        | No hay navegador                                                                             |
| Contenido generado por usuarios                        | No        | No se publica ni se comparte entre personas. Confírmalo: Apple aplica la regla 1.2 a la IA   |
| Redes sociales, mensajes o chat                        | No        |                                                                                              |
| Publicidad                                             | No        |                                                                                              |
| Lenguaje soez, terror, alcohol, tabaco o drogas        | Ninguno   |                                                                                              |
| Información médica o de bienestar                      | Ninguna   |                                                                                              |
| Contenido sexual o desnudos                            | Ninguno   | La IA solo edita la foto elegida y Gemini filtra este contenido. Pruébalo antes de responder |
| Violencia realista, de fantasía o armas                | Ninguna   |                                                                                              |
| Apuestas, juego simulado, concursos o cajas de premios | No        | Las monedas tienen precio y resultado fijos. No hay azar                                     |
| Categoría Niños                                        | No        | Incompatible con la IA y las compras                                                         |
| **Edad final**                                         | **18+**   | Ajuste manual                                                                                |

En las notas de revisión:

> La app es para mayores de 18 años por los términos de nuestro proveedor de IA. Todo el recorrido de dibujo funciona sin IA, sin cuenta y sin conexión. La IA solo edita la foto que la persona elige, con permiso previo, y cada resultado se puede denunciar.

## 3. Google Play (opción A)

Google separa dos cosas: el **cuestionario IARC**, que clasifica el contenido, y el **público objetivo**, que decide a quién se dirige la app.

### Cuestionario IARC

Categoría: herramienta, productividad u otras.

| Pregunta                                 | Respuesta |
| ---------------------------------------- | --------- |
| Violencia, miedo, sexualidad o desnudos  | No        |
| Lenguaje soez, drogas, alcohol o tabaco  | No        |
| Apuestas, reales o simuladas             | No        |
| Interacción o contenido entre usuarios   | No        |
| Comparte la ubicación con otras personas | No        |
| **Compras de productos digitales**       | **Sí**    |
| Compras con contenido aleatorio          | No        |
| Navegador o buscador                     | No        |

Es probable que salga **PEGI 3 con el aviso de compras integradas**. Es correcto: IARC valora el contenido, no los términos del proveedor. En Alemania se mostrará la equivalente de USK.

### Público objetivo y otras declaraciones

| Apartado                          | Respuesta                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------ |
| Edad del público objetivo         | **18 años o más, y ningún otro grupo**                                                     |
| ¿Puede atraer a niños sin querer? | No. Evita personajes infantiles y menores en el icono, las capturas y las fotos de ejemplo |
| Restringir el acceso a menores    | Actívalo si Play Console lo ofrece para tu app                                             |
| Anuncios                          | No contiene                                                                                |
| Contenido generado con IA         | Sí. Denuncia dentro de la app, filtros del proveedor y límites de uso                      |

## 4. Contenido creado con IA

| Exigencia                                       | Cómo se cumple                                   | Estado                     |
| ----------------------------------------------- | ------------------------------------------------ | -------------------------- |
| Permiso antes de enviar la foto (Apple 5.1.2)   | Aviso que nombra a Google                        | Texto listo, por programar |
| Denunciar un resultado (Apple 1.2, Google Play) | Botón en cada dibujo de IA y `POST /v1/reports`  | Por programar              |
| Filtro de contenido                             | El de Gemini, con prompt fijado en el servidor   | Por programar              |
| Marca de origen (Reglamento de IA, art. 50)     | SynthID, metadatos y «Creado con IA» al exportar | Por programar              |
| Aviso de edad                                   | Bienvenida, panel del motor, tienda y ayuda      | **Hecho**                  |

## 5. Si se elige la opción B

- Revisa los términos del nuevo proveedor y sus [requisitos para menores](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance).
- En Austria, una persona puede consentir por sí misma el tratamiento de sus datos desde los 14 años. En Alemania, desde los 16. En España, desde los 14.
- Por debajo de esa edad hace falta el permiso de sus padres, y las compras exigen controles adicionales.
- Cambia la edad en la bienvenida, el panel del motor, la tienda, la ayuda, la privacidad y los términos.
- Rehaz los dos cuestionarios antes de enviar la versión.
