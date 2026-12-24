"""Public privacy policy (/privacidad): the app links to it and app stores ask for it. Spanish, for its readers.

Keep it true: when the app starts to store or send something new, this page changes in the same commit and, if it is
about consent, CONSENT_VERSION in mobile/src/settings/settingsStore.js goes up so people are asked again.
"""

import html
import os

from fastapi.responses import HTMLResponse


PAGE = """<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacidad en MediVoz</title>
<style>
body{{margin:0 auto;max-width:42rem;padding:2rem 1.25rem 4rem;font:1.125rem/1.6 system-ui,sans-serif;color:#16302b;background:#fff}}
h1{{font-size:1.9rem;line-height:1.2}}h2{{margin-top:2.2rem;font-size:1.3rem}}li{{margin:.4rem 0}}a{{color:#0b5f4c}}
</style></head><body>
<h1>Privacidad en MediVoz</h1>
<p>Vigente desde el 24 de diciembre de 2026. MediVoz es un proyecto de grado de la Universidad Industrial de Santander.</p>
<p><strong>MediVoz no es un dispositivo médico.</strong> Te ayuda a recordar tus medicinas. No reemplaza a tu médico. En una emergencia, llama al 123.</p>

<h2>Qué guarda MediVoz</h2>
<ul>
<li>El nombre que escribes para cada persona.</li>
<li>Sus medicinas, horarios, cantidades y las tomas que registras.</li>
<li>Los síntomas que anotas y los datos médicos que decidas llenar: fecha de nacimiento, tipo de sangre, alergias, enfermedades y contacto de emergencia.</li>
<li>Qué celulares están conectados a cada persona. De cada celular solo se guarda una clave cifrada, no su número ni su ubicación.</li>
<li>Cuántas veces se usa cada función de voz, sin nombres ni lo que se dijo.</li>
</ul>
<p>Para que funcione sin internet, cada celular conectado guarda además una copia de los nombres, las medicinas, los horarios y las tomas del día que ve. Las tomas que registres sin internet esperan en el celular y se envían cuando vuelve la conexión. Si no quieres esa copia, apaga «Usar sin internet» en Ajustes, «Mis datos y celulares», y se borra.</p>
<p>Los datos de salud son sensibles. Tú decides cuáles escribir, y MediVoz no guarda ninguno antes de que aceptes al empezar.</p>

<h2>Tu voz y tus órdenes médicas</h2>
<p>Si aceptas usar la inteligencia artificial, MediVoz envía a OpenCode, un servicio externo que puede funcionar fuera de Colombia:</p>
<ul>
<li>la grabación de lo que dices y la conversación;</li>
<li>la lista de medicinas, las tomas y los síntomas que hagan falta para responderte;</li>
<li>la foto o el archivo de la orden médica que elijas.</li>
</ul>
<p>MediVoz no guarda tu voz, la conversación ni la orden. Puedes apagar esto cuando quieras en Ajustes, «Voz de MediVoz».</p>

<h2>Quién puede ver tus datos</h2>
<p>Solo los celulares conectados con un código que alguien de tu familia o tu cuidador les mostró, y quienes administran el servidor del proyecto. En Ajustes puedes ver esos celulares y quitarlos. MediVoz no vende datos ni muestra publicidad.</p>

<h2>Cómo borrar tus datos</h2>
<ol>
<li>Abre MediVoz y entra en Ajustes.</li>
<li>Toca «Mis datos y celulares».</li>
<li>Toca «Borrar todos los datos» y confirma.</li>
</ol>
<p>Se borran los datos de la persona elegida; si llevas varias, repítelo con cada una. Desaparecen de inmediato del servidor y de este celular, y de los demás en cuanto abran MediVoz con internet. Siguen hasta 14 días en las copias de seguridad del servidor, que después se eliminan solas. Queda solo la clave cifrada de tu celular, sin tu nombre.</p>

<h2>Tus derechos</h2>
<p>Según la Ley 1581 de 2012 puedes conocer, corregir y borrar tus datos, y retirar tu autorización. {contact} También puedes presentar una queja ante la Superintendencia de Industria y Comercio.</p>
</body></html>"""


def privacy_page() -> HTMLResponse:
    email = html.escape(os.getenv("MEDIVOZ_CONTACT_EMAIL", ""))
    contact = f'Escribe a <a href="mailto:{email}">{email}</a>.' if email else "Pídelo a la persona del proyecto que te entregó la aplicación."
    return HTMLResponse(PAGE.format(contact=contact))
