# Propuesta: micrófono cerca de la persona y mejor modelo de voz

Fecha: 2026-12-23. Los precios son de esa fecha, sin envío ni impuestos.

## Recomendación

1. Cambiar el modelo de voz a `whisper-large-v3-turbo`, con saldo prepago de OpenCode. La suscripción Go se queda para el asistente.
2. Probar un parlante Bluetooth pequeño con micrófono, colgado o sujeto a la ropa.
3. Si funciona con adultos mayores, construir un prototipo propio con M5StickS3 y dos botones.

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
| Parlante Bluetooth pequeño con «manos libres» | [15.000 a 45.000 COP](https://listado.mercadolibre.com.co/mini-parlante-bluetooth) | Lo más barato. `expo-audio` ya permite elegir un micrófono Bluetooth: cambio pequeño en la app | Calidad variable según el modelo. Depende del celular cerca. Su botón puede no servir para abrir MediVoz |
| Inrico B01 (micrófono con botón grande y SOS) | [41 a 55 USD](https://www.twowayradio.us/product/b01-zello-ptt-walkie-talkie-apps-android-bluetooth-microphone-for-inrico-tm7-tm-7-plus/) | Botones reales, batería de 2000 mAh, alcance anunciado de 10 m | Grande. Leer sus botones exige programación propia en Android. Hay versiones que no sirven con iPhone |
| M5StickS3 | [16 a 29 USD](https://www.robotshop.com/products/m5sticks3-esp32s3-mini-iot-dev) | [20 g, micrófono, parlante, botones y wifi](https://docs.m5stack.com/en/core/StickS3). Habla con el servidor sin el celular. Hay [programa abierto](https://github.com/78/xiaozhi-esp32) que lo soporta | Hay que programarlo. Batería pequeña (250 mAh), sin duración publicada. Sin correa ni protección contra agua anunciadas |
| Waveshare AMOLED 2.06 | [30 a 32 USD](https://www.waveshare.com/esp32-s3-touch-amoled-2.06.htm) | Trae correa, dos micrófonos, parlante y dos botones | Parece un reloj inteligente. Misma programación que el anterior |
| Omi | [129 USD](https://www.omi.me/) | Collar abierto, 2 a 3 días de batería | No menciona parlante. Caro |
| Botón SOS 4G con micrófono y altavoz | cerca de 1.100.000 COP ([Asistronic](https://www.asistronic.com/producto/boton-impermeable-sos-con-gps-evotrack-colombia/), precio visto en el buscador) | Llama sin celular | Solo hace llamadas; no se vio forma de conectarlo a MediVoz |

El M5StickS3 y el Waveshare [no funcionan como manos libres Bluetooth](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-guides/ble/overview.html): se conectan por wifi.

**Qué revisar al comprar el parlante:** que diga «manos libres» o «contesta llamadas», que pese poco y que tenga correa o gancho.

**Prototipo M5StickS3:** botón grande = hablar; botón pequeño = «ya la tomé». Faltan una puerta de audio en el servidor, un acceso propio por dispositivo y medir la batería. El micrófono solo se abre al presionar el botón o después de una alarma.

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

- Ningún dispositivo se ha comprado ni probado.
- Whisper alojado en OpenCode: falta saldo.
- Voces de adultos mayores reales: faltan las grabaciones de `docs/pruebas/grabaciones-adultos-mayores.md`.
