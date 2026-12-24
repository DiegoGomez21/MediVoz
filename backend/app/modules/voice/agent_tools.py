"""Tools of the voice agent. Each one calls the services the rest of the app uses, so the rules
(dose logging, inventory units, reminder sync, time validation) live in one place.

A tool returns short Spanish text for the model. An error goes back as an error result so the
model can ask the person instead of inventing an answer.
"""

import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from difflib import get_close_matches

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.modules.catalog import service as catalog_service
from app.modules.medications import service as medications_service
from app.modules.medications.models import Medication
from app.modules.medications.schemas import MedicationCreate, MedicationSchedule, MedicationUpdate
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import Reminder
from app.modules.symptoms import service as symptoms_service
from app.modules.symptoms.schemas import SymptomCreate
from app.modules.voice import actions, nlp


@dataclass
class ToolResult:
    text: str
    is_error: bool = False


@dataclass
class Said:
    """What the conversation really holds, normalized. The tools check it: the model filled in hours and names nobody said."""

    person: str = ""
    assistant: str = ""
    yes: bool = False

    def has_hour(self) -> bool:
        return self.yes or bool(HOUR_SAID.search(self.person))

    def heard(self, name: str) -> bool:
        """Somebody said that name, even misspelled: "losaltan" is Losartan, but "Alarma nueva" is no medicine."""
        words = [word for word in nlp.normalize(name).split() if len(word) >= 3 and word not in NOT_A_NAME]
        return any(get_close_matches(word, f"{self.person} {self.assistant}".split(), n=1, cutoff=0.6) for word in words)

    def names(self, medication: Medication) -> bool:
        known = [nlp.KnownMedication(id=medication.id, name=medication.name)]
        return bool(POINTS_TO_ONE.search(self.person)) or any(nlp.extract_medication(text, known) for text in (self.person, self.assistant))


NOT_A_NAME = {
    "alarma", "recordatorio", "medicamento", "medicina", "pastilla", "remedio", "tableta", "capsula", "jarabe", "gotas", "nueva", "nuevo",
    "otra", "otro", "para", "nombre", "desconocido", "desconocida", "pendiente",
}
# "una nueva alarma" is not one o'clock, so "una" only counts after "la".
HOUR_SAID = re.compile(
    r"\d|\b(?:la una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|manana|mananas|tarde|tardes|noche|noches|madrugada"
    r"|mediodia|medio dia|medianoche|desayun\w*|almuerz\w*|almorzar|comida|cena|cenar|dormir|acost\w*|levant\w*|ayunas|cada|ahora"
    r"|tambien|igual|mism[ao]s?)\b"
)
# "la de la presión", "esa", "la misma": the person points at one without its name.
POINTS_TO_ONE = re.compile(r"\b(?:(?:la|el|las|los) (?:de|del|para)|es[ae]|est[ae]|mism[ao])\b")
FORMS = ["tableta", "cápsula", "jarabe", "gotas", "inyección", "crema", "inhalador", "otra"]

# Tools that change data: their names go back to the app as `actions`.
DATA_TOOLS = {
    "registrar_toma", "omitir_toma", "deshacer_toma", "actualizar_inventario", "crear_medicamento", "crear_recordatorio", "cambiar_horario",
    "cambiar_medicamento", "eliminar_medicamento", "registrar_sintoma",
}
INTENSITIES = {"leve": 1, "moderado": 2, "fuerte": 3}
INTENSITY_NAMES = {value: name for name, value in INTENSITIES.items()}
END_TOOL = "terminar_conversacion"
# The phone owns the alarm: the app postpones it when this name comes back in `actions`.
SNOOZE_TOOL = "posponer_alarma"

_MEDICATION = {"type": "string", "description": "Nombre del medicamento como lo dijo la persona."}
_TIME = {"type": "string", "description": "Hora en formato HH:MM de 24 horas, por ejemplo 20:30."}


def _tool(name: str, description: str, properties: dict | None = None, required: list[str] | None = None) -> dict:
    return {
        "name": name,
        "description": description,
        "parameters": {"type": "object", "properties": properties or {}, "required": required or []},
    }


TOOLS = [
    _tool(
        "registrar_toma",
        "Registra que la persona ya tomó un medicamento hoy y descuenta el inventario.",
        {
            "medicamento": _MEDICATION,
            "confirmado": {"type": "boolean", "description": "true solo si la persona ya confirmó que tomó otra dosis antes de su hora."},
        },
        ["medicamento"],
    ),
    _tool("omitir_toma", "Anota que hoy la persona no va a tomar la dosis que toca. No es para posponerla.", {"medicamento": _MEDICATION}, ["medicamento"]),
    _tool(
        "deshacer_toma",
        "Quita la última toma registrada u omitida hoy cuando la persona se equivocó o se corrige. Sin medicamento, la última de todas.",
        {"medicamento": _MEDICATION},
    ),
    _tool(
        "actualizar_inventario",
        "Cambia el inventario de un medicamento. modo=sumar agrega unidades compradas; modo=fijar deja exactamente esa cantidad.",
        {
            "medicamento": _MEDICATION,
            "cantidad": {"type": "number", "description": "Unidades; se aceptan mitades (0.5)."},
            "modo": {"type": "string", "enum": ["sumar", "fijar"]},
            "confirmado": {"type": "boolean", "description": "true solo si la persona ya confirmó bajar el inventario a menos de la mitad."},
        },
        ["medicamento", "cantidad", "modo"],
    ),
    _tool(
        "crear_medicamento",
        "Guarda un medicamento nuevo, esté o no en el catálogo. Basta el nombre y las horas: la dosis la busca en el catálogo y, "
        "si hace falta preguntar algo, la respuesta lo dice. No sirve para uno que ya existe.",
        {
            "nombre": {"type": "string"},
            "dosis": {"type": "string", "description": "Concentración, por ejemplo 500 mg. Omítela si la persona no la dijo."},
            "sin_dosis": {"type": "boolean", "description": "true solo si ya le preguntaste la dosis y no la sabe."},
            "nombre_confirmado": {"type": "boolean", "description": "true solo si ya le preguntaste por un nombre parecido y dijo que no era ese."},
            "forma": {"type": "string", "enum": FORMS, "description": "Omítela si la persona no la dijo."},
            "horas": {"type": "array", "items": _TIME, "description": "Horas de las tomas que dijo la persona. «Cada 8 horas desde las 6» son 06:00, 14:00 y 22:00."},
            "sin_horario": {"type": "boolean", "description": "true si la toma solo cuando la necesita o no quiere avisos."},
            "unidades_por_toma": {"type": "number", "description": "Pastillas por toma, 1 por defecto."},
            "dias_semana": {"type": "array", "items": {"type": "integer"}, "description": "1 lunes a 7 domingo. Omítela si es todos los días."},
            "dias_tratamiento": {"type": "integer", "description": "Días que dura el tratamiento, si la persona lo dijo."},
            "cantidad_inicial": {"type": "number", "description": "Unidades que tiene en casa, si las dijo."},
        },
        ["nombre"],
    ),
    _tool(
        "cambiar_medicamento",
        "Corrige el nombre, la dosis o cuántas unidades toma cada vez de un medicamento que ya existe.",
        {
            "medicamento": _MEDICATION,
            "nombre_nuevo": {"type": "string"},
            "dosis_nueva": {"type": "string", "description": "Concentración, por ejemplo 500 mg."},
            "unidades_por_toma": {"type": "number"},
        },
        ["medicamento"],
    ),
    _tool(
        "eliminar_medicamento",
        "Borra un medicamento con sus horas y su historial. No se puede deshacer.",
        {"medicamento": _MEDICATION, "confirmado": {"type": "boolean", "description": "true solo si la persona ya confirmó que quiere borrarlo."}},
        ["medicamento"],
    ),
    _tool(
        "crear_recordatorio",
        "Agrega otra hora a un medicamento, además de las que ya tiene. Para mover o pasar una hora usa cambiar_horario.",
        {"medicamento": _MEDICATION, "hora": _TIME},
        ["medicamento", "hora"],
    ),
    _tool(
        "cambiar_horario",
        "Cambia, mueve o quita horas de un medicamento («pásamela para las 6»). Recibe la lista completa de horas como debe quedar.",
        {
            "medicamento": _MEDICATION,
            "horas": {"type": "array", "items": _TIME, "description": "Todas las horas que quedan; vacía para dejarlo sin avisos."},
            "confirmado": {"type": "boolean", "description": "true solo si la persona ya confirmó dejarlo sin avisos."},
        },
        ["medicamento", "horas"],
    ),
    _tool(
        "resumen_adherencia",
        "Resume cuántas tomas hizo la persona en los últimos días.",
        {"dias": {"type": "integer", "description": "Entre 1 y 30; 7 por defecto."}},
    ),
    _tool(
        "registrar_sintoma",
        "Anota cómo se siente la persona ahora (un dolor, mareo, náuseas, un malestar) para contárselo a su médico. No es para lo que tuvo hace días.",
        {
            "sintoma": {"type": "string", "description": "En pocas palabras de la persona, por ejemplo «dolor de cabeza»."},
            "intensidad": {"type": "string", "enum": list(INTENSITIES), "description": "Omítela si la persona no la dijo."},
        },
        ["sintoma"],
    ),
    _tool("resumen_sintomas", "Lee los síntomas que la persona anotó en los últimos días.", {"dias": {"type": "integer", "description": "Entre 1 y 90; 7 por defecto."}}),
    _tool(END_TOOL, "Termina la llamada. Úsala cuando la persona se despida o diga que ya terminó."),
]
SNOOZE = _tool(SNOOZE_TOOL, "Vuelve a sonar la alarma en 10 minutos. Úsala si la persona pide más tiempo o que se lo recuerden luego.")

# With several medicines in the alarm, one call records them all: asking the model for one call each, it could skip some.
REGISTER_ALARM_TOOL = "registrar_alarma"
REGISTER_ALARM = _tool(
    REGISTER_ALARM_TOOL,
    "Registra como tomadas todas las medicinas de la alarma que está sonando. Úsala si dice que ya se las tomó, sin nombrar una. "
    "Si solo tomó algunas, usa registrar_toma con cada una de las que sí tomó.",
)


def _known(db: Session) -> list[Medication]:
    return medications_service.list_medications(db)


def _find(db: Session, name: str | None) -> tuple[Medication | None, str]:
    """Tolerant lookup: accents, case, partial names and small spelling errors (same matching as the rules)."""
    medications = _known(db)
    known = [nlp.KnownMedication(id=medication.id, name=medication.name) for medication in medications]
    match = nlp.extract_medication(nlp.normalize(name or ""), known)
    if match is None:
        have = ", ".join(medication.name for medication in medications) or "ninguno"
        return None, f"No encontré un medicamento llamado «{name}». La persona tiene: {have}."
    return next(medication for medication in medications if medication.id == match.id), ""


def _invalid(error: Exception) -> ToolResult:
    if isinstance(error, ValidationError):
        detail = error.errors()[0]
        return ToolResult(f"Dato no válido ({'.'.join(str(part) for part in detail['loc'])}): {detail['msg']}", True)
    return ToolResult(f"Dato no válido: {getattr(error, 'detail', error)}", True)


def _list(db: Session) -> str:
    medications = _known(db)
    if not medications:
        return "La persona todavía no tiene medicamentos registrados."
    lines = []
    for medication in medications:
        times = actions.current_times(medication)
        schedule = f"tomas a las {', '.join(times)}" if times else "sin horario"
        days = f", alcanza para {medication.days_of_supply} días" if medication.days_of_supply is not None else ""
        lines.append(
            f"{actions.medication_label(medication)}: {actions.units(medication.stock_quantity)} en inventario{days}, {schedule}"
            f"{', inventario bajo: hay que comprar más' if medication.is_stock_low else ''}"
        )
    return "\n".join(lines)


def situation(db: Session, now: datetime, alarms: list[Reminder]) -> str:
    """What the person has and how today is going. With it the model answers questions without spending a round on a tool."""
    parts = [_list(db), actions.today_reminders(db, now)[1], actions.next_dose(db, now)[1]]
    if alarms:
        names = actions.join([actions.medication_label(alarm.medication) for alarm in alarms])
        parts.append(f"Acaba de sonar la alarma de {names} de las {alarms[0].time_of_day}: la persona la está contestando.")
    return "\n".join(parts)


def _update_inventory(db: Session, args: dict) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    try:
        amount = float(args["cantidad"])
        total = medication.stock_quantity + amount if args.get("modo") == "sumar" else amount
        if total < 0:
            return ToolResult("El inventario no puede quedar negativo.", True)
        # A big drop (to zero, for example) is confirmed by the person first, as the rules engine does.
        if total < medication.stock_quantity / 2 and args.get("confirmado") is not True:
            return ToolResult(
                f"Todavía no lo cambié: pregúntale a la persona si quiere dejar {actions.medication_label(medication)} "
                f"en {actions.units(total)} y, si dice que sí, vuelve a llamar con confirmado=true.",
                True,
            )
        medication = medications_service.update_medication(db, medication.id, MedicationUpdate(stock_quantity=total))
    except (ValueError, KeyError, TypeError, HTTPException) as failure:
        return _invalid(failure)
    return ToolResult(f"Listo. Ahora hay {actions.units(medication.stock_quantity)} de {actions.medication_label(medication)}.")


ASK_HOUR = "La persona no ha dicho la hora: no la supongas, pregúntale a qué hora."


def _presentation(db: Session, name: str, args: dict, said: Said) -> tuple[dict, str | None]:
    """Dose and catalog data of a new medication, or the question that is missing."""
    dose, form = str(args.get("dosis") or "").strip(), str(args.get("forma") or "").strip()
    form = form if form in FORMS and form != "otra" else ""
    options, similar = catalog_service.presentations(db, name)
    if similar and not (args.get("nombre_confirmado") is True and nlp.normalize(similar) in said.assistant):
        return {}, f"No está en el catálogo, pero hay uno parecido: {similar}. Pregúntale si es ese; si no, vuelve a llamar con nombre_confirmado=true."
    if dose:
        # "La de 50": the model adds a unit on its own, and levothyroxine comes in micrograms.
        options = catalog_service.with_strength(options, dose if UNIT_SAID.search(said.person) else re.sub(r"[a-zA-Z]", "", dose), form)
    elif args.get("sin_dosis") is True and ASKED_DOSE.search(said.assistant):
        options = []
    else:
        strengths = list(dict.fromkeys(item.concentration for item in options if item.concentration))
        if len(strengths) > 1:
            return {}, f"Viene de {actions.join(strengths[:4])}. Pregúntale cuál dice su caja. Si no sabe, vuelve a llamar con sin_dosis=true."
    return catalog_service.medication_details(options[0] if options else None, dose, form), None


UNIT_SAID = re.compile(r"\b(?:mg|mcg|g|ui|\w*gramos?|unidades)\b")
# The question about the strength was really asked before saving without it.
ASKED_DOSE = re.compile(r"\b(?:dosis|concentracion|presentacion|caja|envase|mg|mcg|miligramos)\b")


def _create_medication(db: Session, args: dict, said: Said) -> ToolResult:
    name = str(args.get("nombre") or "").strip()
    # Models pass the name as heard ("ibuprofeno"); the medication list shows it capitalized.
    name = name[:1].upper() + name[1:]
    if not said.heard(name):
        return ToolResult("La persona no ha dicho el nombre: no lo supongas, pregúntale cómo se llama la medicina.", True)
    if any(nlp.normalize(medication.name) == nlp.normalize(name) for medication in _known(db)):
        return ToolResult(f"{name} ya está guardado; usa las otras herramientas para cambiarlo.", True)
    times = args.get("horas") or []
    # Checked first, so the person hears one question at a time and always in the same order.
    if times and not said.has_hour() or not times and args.get("sin_horario") is not True:
        return ToolResult(ASK_HOUR + " Si la toma solo cuando la necesita, usa sin_horario=true.", True)
    details, question = _presentation(db, name, args, said)
    if question:
        return ToolResult(f"Todavía no lo guardé. {question}", True)
    try:
        schedule = None
        if times:
            days, length = args.get("dias_semana"), args.get("dias_tratamiento")
            schedule = MedicationSchedule(
                frequency_type="weekdays" if days else "times_per_day",
                frequency_value=None if days else len(set(times)),
                times=times,
                dose_quantity=args.get("unidades_por_toma") or 1,
                end_date=date.today() + timedelta(days=int(length) - 1) if length else None,
                **({"days_of_week": days} if days else {}),
            )
        medication = medications_service.create_medication(
            db, MedicationCreate(name=name, stock_quantity=args.get("cantidad_inicial") or 0, schedule=schedule, **details)
        )
    except (ValueError, TypeError, OverflowError, HTTPException) as failure:
        return _invalid(failure)
    when = f" {actions.join([nlp.spoken_at(time) for time in schedule.times])}" if schedule else ", sin horario"
    until = f" hasta el {schedule.end_date:%d/%m/%Y}" if schedule and schedule.end_date else ""
    notes = "" if details.get("catalog_cum") else " No está en el catálogo: di el nombre como quedó, para que la persona lo corrija si se oyó mal."
    if medication.dose_label == catalog_service.NO_DOSE:
        notes += " Quedó sin dosis: cuéntaselo, la puede completar después."
    if not medication.stock_quantity:
        notes += " Pregúntale cuántas tiene en casa."
    return ToolResult(f"Listo. Guardé {actions.medication_label(medication)} ({medication.dose_label}){when}{until}.{notes}")


def _edit_medication(db: Session, args: dict) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    changes: dict = {}
    if args.get("nombre_nuevo"):
        changes["name"] = str(args["nombre_nuevo"])
    if args.get("dosis_nueva"):
        # "50 mg · Tableta recubierta" keeps its form.
        parts = [str(args["dosis_nueva"]).strip(), *medication.dose_label.split(" · ")[1:]]
        changes["dose_label"] = " · ".join(parts)
    if changes and medication.catalog_cum:
        # The catalog data described the medicine as it was before.
        changes.update(catalog_cum=None, active_ingredient=None, laboratory=None)
    try:
        if args.get("unidades_por_toma"):
            if not medication.schedule:
                return ToolResult(f"{medication.name} no tiene horas. Pregúntale a qué hora la toma y usa cambiar_horario.", True)
            changes["schedule"] = MedicationSchedule(**{**medication.schedule, "dose_quantity": args["unidades_por_toma"]})
        if not changes:
            return ToolResult("Falta qué cambiar: pregúntaselo.", True)
        medication = medications_service.update_medication(db, medication.id, MedicationUpdate(**changes))
    except (ValueError, TypeError, HTTPException) as failure:
        return _invalid(failure)
    amount = f", {actions.units(medication.schedule['dose_quantity'])} por toma" if args.get("unidades_por_toma") else ""
    return ToolResult(f"Listo. Quedó {medication.name}, {medication.dose_label}{amount}.")


def _delete_medication(db: Session, args: dict, said: Said) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    # The yes must answer a question about deleting this one: there is no way back.
    if args.get("confirmado") is not True or not re.search(r"\b(?:borr|elimin|quit)", said.assistant) or nlp.normalize(medication.name) not in said.assistant:
        return ToolResult(
            f"Todavía no lo borré: pregúntale si quiere borrar {medication.name} con sus horas y su historial y, si dice que sí, "
            "vuelve a llamar con confirmado=true.",
            True,
        )
    name = medication.name
    medications_service.delete_medication(db, medication.id)
    return ToolResult(f"Listo. Borré {name}.")


def _which_one(db: Session, medication: Medication, said: Said) -> ToolResult | None:
    if len(_known(db)) > 1 and not said.names(medication):
        return ToolResult("La persona no ha dicho para qué medicamento: no lo supongas, pregúntale si es uno que ya tiene o uno nuevo.", True)
    return None


def _create_reminder(db: Session, args: dict, said: Said) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(f"{error} Si es uno nuevo, usa crear_medicamento.", True)
    if doubt := _which_one(db, medication, said):
        return doubt
    if not said.has_hour():
        return ToolResult(ASK_HOUR, True)
    try:
        ok, text = actions.create_reminder(db, medication, args.get("hora"))
    except (ValueError, HTTPException) as failure:
        return _invalid(failure)
    return ToolResult(text, not ok)


def _change_times(db: Session, args: dict, said: Said) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    times = args.get("horas")
    if not isinstance(times, list):
        return ToolResult("Falta la lista de horas.", True)
    if doubt := _which_one(db, medication, said):
        return doubt
    if set(map(str, times)) - set(actions.current_times(medication)) and not said.has_hour():
        return ToolResult(ASK_HOUR, True)
    if not times and args.get("confirmado") is not True:
        return ToolResult(
            f"Todavía no lo cambié: pregúntale a la persona si quiere que {medication.name} quede sin avisos y, "
            "si dice que sí, vuelve a llamar con confirmado=true.",
            True,
        )
    try:
        medication = actions.set_times(db, medication, times)
    except (ValueError, TypeError, HTTPException) as failure:
        return _invalid(failure)
    if not times:
        return ToolResult(f"Listo. {medication.name} quedó sin avisos.")
    spoken = actions.join([nlp.spoken_at(time) for time in medication.schedule["times"]])
    return ToolResult(f"Listo. {actions.medication_label(medication)} queda {spoken}.")


def _adherence(db: Session, args: dict, now: datetime) -> ToolResult:
    days = min(max(int(args.get("dias") or 7), 1), 30)
    report = reminders_service.get_adherence(db, days, now)
    if not report.scheduled:
        return ToolResult(f"No hay tomas programadas en los últimos {days} días.")
    return ToolResult(
        f"En los últimos {days} días: {report.taken} tomas hechas de {report.scheduled} programadas, "
        f"{report.skipped} omitidas y {report.missed} sin registrar ({round(report.rate * 100)} % de cumplimiento)."
    )


def _create_symptom(db: Session, args: dict, said: Said) -> ToolResult:
    name = str(args.get("sintoma") or "").strip()
    # The assistant suggesting one ("¿te duele la cabeza?") is not the person having it, unless they said yes.
    if not Said(person=said.person, assistant=said.assistant if said.yes else "").heard(name):
        return ToolResult("La persona no ha dicho ese síntoma: no lo supongas, pregúntale qué siente.", True)
    try:
        symptom = symptoms_service.create_symptom(db, SymptomCreate(name=name[:80], intensity=INTENSITIES.get(args.get("intensidad"))))
    except ValidationError as failure:
        return _invalid(failure)
    ask = "" if symptom.intensity else " Si no es una emergencia, pregúntale si hay algo más que quiera contar."
    return ToolResult(f"Listo. Anoté «{symptom.name}» para que se lo muestre a su médico.{ask}")


def _symptoms(db: Session, args: dict) -> ToolResult:
    days = min(max(int(args.get("dias") or 7), 1), 90)
    symptoms = symptoms_service.list_symptoms(db, days)[:15]
    if not symptoms:
        return ToolResult(f"No hay síntomas anotados en los últimos {days} días.")
    return ToolResult(
        "\n".join(
            f"{reminders_service.as_utc(symptom.occurred_at).astimezone():%d/%m a las %H:%M}: {symptom.name}"
            f"{f' ({INTENSITY_NAMES[symptom.intensity]})' if symptom.intensity else ''}"
            for symptom in symptoms
        )
    )


def _record_dose(db: Session, name: str, args: dict, now: datetime) -> ToolResult:
    medication, error = _find(db, args.get("medicamento")) if args.get("medicamento") else (None, "")
    if medication is None and (error or name != "deshacer_toma"):
        return ToolResult(error or "Falta el nombre del medicamento.", True)
    if name == "omitir_toma":
        ok, text = actions.skip_dose(db, medication, now)
    elif name == "deshacer_toma":
        ok, text = actions.undo_dose(db, medication, now)
    else:
        ok, text = actions.register_dose(db, medication, now, args.get("confirmado") is True)
    return ToolResult(text, not ok)


def run_tool(db: Session, name: str, args: dict, now: datetime, said: Said) -> ToolResult:
    if name == "actualizar_inventario":
        return _update_inventory(db, args)
    if name == "crear_medicamento":
        return _create_medication(db, args, said)
    if name == "cambiar_medicamento":
        return _edit_medication(db, args)
    if name == "eliminar_medicamento":
        return _delete_medication(db, args, said)
    if name == "crear_recordatorio":
        return _create_reminder(db, args, said)
    if name == "cambiar_horario":
        return _change_times(db, args, said)
    if name == "registrar_sintoma":
        return _create_symptom(db, args, said)
    if name == "resumen_sintomas":
        return _symptoms(db, args)
    if name == SNOOZE_TOOL:
        return ToolResult("Listo, la alarma vuelve a sonar en 10 minutos.")
    if name == "resumen_adherencia":
        return _adherence(db, args, now)
    if name == END_TOOL:
        return ToolResult("Conversación terminada. Despídete en una frase.")
    if name in ("registrar_toma", "omitir_toma", "deshacer_toma"):
        return _record_dose(db, name, args, now)
    return ToolResult(f"Herramienta desconocida: {name}.", True)
