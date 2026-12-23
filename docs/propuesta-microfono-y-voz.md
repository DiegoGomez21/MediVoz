# Propuesta: micrófono cerca de la persona y mejor modelo de voz

Fecha: 2026-12-23. Los precios son de esa fecha, sin envío ni impuestos.

## Recomendación

1. Cambiar el modelo de voz a `whisper-large-v3-turbo`, con saldo prepago de OpenCode. La suscripción Go se queda para el asistente.
2. Probar primero con unos audífonos Bluetooth con micrófono que ya se tengan: no cuesta nada y sirve para medir la mejora. La app ya los admite en Android y iPhone desde la 0.7.0 (Ajustes, «Micrófono»).
3. Si mejora, comprar un solo Inrico B01 para probarlo colgado. El M5StickS3 queda como prototipo propio, porque hay que modificar su programa.

## Por qué el micrófono debe estar cerca

Frases sin aliento, con televisor, ventilador, familia o calle de fondo (voces y ruidos sintéticos, 32 frases por fila):

| Dónde está el micrófono | Frases útiles |
|---|---|
| Celular a 2 metros | 3 de 32 |
| Micrófono a 25 cm | 30 de 32 |
| Micrófono a 25 cm, calidad de Bluetooth antiguo | 31 de 32 |

En un reloj o manilla, la persona debe acercar la mano a la boca. Colgado al cuello o en la ropa, queda cerca sin esfuerzo.

## Dispositivos

| Opción | Precio | A favor | En contra |
|---|---|---|---|
| Parlante Bluetooth pequeño con «manos libres» | Desde [17.574 COP](https://listado.mercadolibre.com.co/mini-parlantes-bluetooth), visto en el buscador | Lo más barato. La app ya puede usar un micrófono Bluetooth | Muchos no traen micrófono: la «entrada para micrófono» es para uno externo, y el [JBL Clip 5](https://support.jbl.com/us/en/speakers/speakers-portable/CLIP-5.html) no tiene. Ningún modelo genérico confirmado |
| Inrico B01 (micrófono con parlante, botón grande y SOS) | 42 a 85 USD según la tienda ([eBay](https://www.ebay.com/itm/406669843032), [Mobilewave](https://mobilewave.net/product/inrico-b01-speaker-microphone/)). Sin vendedor colombiano encontrado | [Ficha del fabricante](https://inricosolutions.com/file/upload/2026-07/16/202607160952056521.pdf): manos libres, gancho, 100 g, 2000 mAh, resiste salpicaduras (IP54), 10 m | Solo Android; con iPhone hay que comprar el B02. No está comprobado que sus botones lleguen a MediVoz |
| M5StickS3 | 21,50 USD habitual, hasta 29 USD ([reseña](https://www.cnx-software.com/2026/01/23/m5stack-sticks3-esp32-s3-mini-iot-dev-kit-features-1-14-inch-color-display-speaker-and-mic-for-voice-interaction/)) | [20 g, micrófono, parlante, dos botones y wifi](https://docs.m5stack.com/en/core/StickS3). No necesita el celular. Hay [programa abierto](https://github.com/78/xiaozhi-esp32) con español | El servidor no puede iniciar el recordatorio hablado sin modificar ese programa. Batería de 250 mAh sin duración publicada. Volumen por debajo de 75 % con batería para que no se reinicie. Sin correa |
| Waveshare AMOLED 2.06 | [30 a 32 USD](https://www.waveshare.com/esp32-s3-touch-amoled-2.06.htm) | Trae correa, dos micrófonos, parlante y dos botones | Parece un reloj inteligente. Misma programación que el anterior |
| Omi | [129 USD](https://www.omi.me/) | Collar abierto, 2 a 3 días de batería | No menciona parlante. Caro |
| Botón SOS 4G con micrófono y altavoz | cerca de 1.100.000 COP ([Asistronic](https://www.asistronic.com/producto/boton-impermeable-sos-con-gps-evotrack-colombia/), precio visto en el buscador y no confirmado) | Llama sin celular | Hace llamadas; no se encontró forma de conectarlo a MediVoz |

El M5StickS3 y el Waveshare [no funcionan como manos libres Bluetooth](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-guides/ble/overview.html): se conectan por wifi.

**Qué revisar al comprar un parlante:** que diga «micrófono incorporado» y «contesta llamadas», no solo «entrada para micrófono».

**Límites de Android:** desde Android 9, una app cerrada recibe silencio del micrófono; debe estar abierta o con un [servicio visible](https://developer.android.com/media/platform/sharing-audio-input). Desde Android 14 ese servicio [no puede empezar en segundo plano](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start), salvo excepciones como tocar una notificación.

**Prototipo M5StickS3:** botón grande = hablar; botón pequeño = «ya la tomé». Faltan una puerta de audio en el servidor, un acceso propio por dispositivo, medir la batería y cambiar el programa: en reposo cierra la conexión de voz (WebSocket); por MQTT recibe avisos, que muestra con texto y un sonido, pero el audio lo tiene que abrir el dispositivo.

## Modelos de voz

Resultados medidos: ADR-020 en `docs/trazabilidad/decisiones-tecnicas.md`.

Costo de una persona que habla 80 minutos al mes (unas 20 frases de 8 segundos al día):

| Modelo | Por minuto | Al mes | ¿Medido aquí? |
|---|---|---|---|
| **Whisper large v3 turbo (OpenCode)** | [0,0002 USD](https://opencode.ai/docs/console/models/) | 0,02 USD | Sí, en el PC: el mejor |
| Grok Voice Transcribe 2.0 (OpenCode) | 0,0017 USD | 0,13 USD | No |
| Voxtral Mini Transcribe 3 (OpenCode) | 0,0035 USD | 0,28 USD | No |
| Scribe v3 (ElevenLabs), con lista de palabras | [0,0042 USD](https://elevenlabs.io/pricing/api) | 0,33 USD | No |
| GPT-Transcribe (OpenCode) | 0,0045 USD | 0,36 USD | No |

- La suscripción Go (10 USD al mes) no incluye modelos de transcripción: OpenCode respondió que se cobran del saldo.
- Las recargas tienen un [recargo de 4,6 % más 0,31 USD](https://opencode.ai/docs/console/billing/). Se puede poner un [tope mensual](https://opencode.ai/docs/console/budgets/).
- OpenCode declara que sus proveedores no retienen datos ni entrenan con ellos, salvo excepciones que no nombran a Whisper.
- Plan B para voces muy afectadas: Scribe. En un [estudio con voces en español con ELA, Parkinson o secuelas de derrame](https://arxiv.org/abs/2607.03207), Scribe v2 se equivocó en 20,7 % de las palabras y Whisper large v3 en 36,4 %; con una limpieza del texto, Whisper bajó a 22,0 %.

## Sin comprobar

- Ningún dispositivo se ha comprado ni probado. Mercado Libre y otras tiendas bloquearon la lectura: sus precios vienen del buscador.
- Whisper alojado en OpenCode: falta saldo.
- En [entrevistas largas y espontáneas a mayores del campo en España](https://aclanthology.org/2026.nlpcss-1.8/) (276 grabaciones, edad media 73 años), Whisper large v3 se equivocó en cerca del 31 % de las palabras. Las frases cortas de MediVoz son más fáciles, pero no se han medido con mayores: faltan las grabaciones de `docs/pruebas/grabaciones-adultos-mayores.md`.
