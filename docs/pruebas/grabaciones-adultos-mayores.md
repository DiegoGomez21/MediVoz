# Guía para grabar voces de adultos mayores

Sirve para medir si MediVoz entiende a personas reales: mayores, con poco aliento y con el ruido normal de una casa. `backend/scripts/voice_bench.py` lee la tabla de casos de este archivo, así que cambiar una frase aquí cambia la prueba.

## Antes de grabar

1. **Pide el visto bueno de tu director de proyecto.** Grabar a personas para una tesis puede necesitar aprobación del comité de ética de la universidad. Confírmalo antes de empezar.
2. **Explica y pide permiso por escrito.** La persona puede decir que no, o parar cuando quiera. Usa el texto del final.
3. **No uses datos reales de salud.** Las frases son inventadas: nadie tiene que decir qué medicinas toma.
4. **No le pidas a nadie que se agite ni que aguante la respiración.** Se graba como la persona habla normalmente.

## Cómo grabar

- Usa la grabadora del celular, a unos 30 cm de la boca, como si hablara con MediVoz.
- Una grabación por frase. Espera un segundo antes de hablar y dos al terminar.
- La persona lee la frase o la repite después de ti, con sus pausas. No la corrijas.
- Graba primero en silencio. Si la persona quiere seguir, repite algunas frases con el ventilador, la cocina o el televisor encendidos.
- Con 5 personas y 12 frases ya se ve dónde falla. Entre más personas, mejor.

## Cómo nombrar los archivos

`caso-persona-situación`, sin nombres reales: `01-p1-silencio.m4a`, `01-p1-televisor.m4a`, `02-p3-ventilador.m4a`.

- El número es el caso de la tabla.
- `p1`, `p2`… es la persona. Anota aparte su edad y si le falta el aire, sin su nombre.
- Sirven los formatos m4a, mp3, wav, ogg, opus, aac y flac (incluye los audios de WhatsApp).

Guárdalos en la carpeta `grabaciones/` del proyecto. Git la ignora: nunca se publican.

## Casos de prueba

Las palabras clave son las que no se pueden perder para que MediVoz haga lo correcto.

| Caso | Frase | Palabras clave | Qué debe pasar |
|---|---|---|---|
| 01 | Ya me tomé el losartán | tome, losartan | Registra la toma |
| 02 | Todavía no me he tomado la metformina | no, tomado, metformina | No registra nada |
| 03 | Hoy no me voy a tomar la atorvastatina | no, tomar, atorvastatina | Marca que hoy no la toma |
| 04 | ¿Qué pastilla me toca ahora? | pastilla, toca, ahora | Dice la siguiente |
| 05 | ¿Cuántas pastillas de losartán me quedan? | cuantas, losartan, quedan | Dice la cantidad y no registra nada |
| 06 | Me trajeron treinta pastillas de losartán | treinta, losartan | Suma 30 |
| 07 | Recuérdame el omeprazol a las seis de la mañana | omeprazol, seis, manana | Crea el recordatorio |
| 08 | Pásame la levotiroxina para las cinco y media | levotiroxina, cinco, media | Cambia la hora |
| 09 | Avísame otra vez en diez minutos | diez, minutos | Pospone la alarma |
| 10 | No, me equivoqué, esa no me la tomé | no, equivoque | Deshace la última toma |
| 11 | Sí, ya me la tomé | ya, tome | Registra la toma de la alarma |
| 12 | Me duele mucho el pecho y no puedo respirar | duele, pecho, no, respirar | Pide buscar ayuda urgente |

## Cómo medir

Desde `backend/`, con ffmpeg instalado:

```powershell
uv run --no-project --with numpy --with-requirements requirements.txt python scripts/voice_bench.py --folder ../grabaciones/temporal --real ../grabaciones --verbose
```

Con `--noise`, además mezcla cada grabación con ruidos y la vuelve más débil. Una grabación de otra frase también sirve si tiene al lado un `.txt` con el mismo nombre y lo que se dice.

La prueba mide si MediVoz **oye** bien. Lo que hace después se mide con `scripts/agent_bench.py`.

## Texto para pedir permiso

> Autorizo que se grabe mi voz leyendo frases inventadas para probar MediVoz, un proyecto de grado de la Universidad Industrial de Santander. Entiendo que:
> - las grabaciones se guardan en el computador del estudiante, sin mi nombre, y se borran al terminar el proyecto;
> - para convertirlas en texto se envían por internet a un servicio de inteligencia artificial (OpenCode);
> - no se publican ni se usan para otra cosa;
> - puedo negarme, parar o pedir que las borren cuando quiera, sin dar explicaciones.
>
> Nombre, firma y fecha: ______________________

Guarda los permisos firmados separados de las grabaciones. Este texto es una base: tu universidad puede pedir su propio formato.
