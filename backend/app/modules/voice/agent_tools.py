"""Tools of the voice agent. Each one calls the services the rest of the app uses, so the rules
(dose logging, inventory units, reminder sync, time validation) live in one place.

A tool returns short Spanish text for the model. An error goes back as an error result so the
model can ask the person instead of inventing an answer.
"""

from dataclasses import dataclass
from datetime import datetime

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.modules.medications import service as medications_service
from app.modules.medications.models import Medication
from app.modules.medications.schemas import MedicationCreate, MedicationSchedule, MedicationUpdate
from app.modules.reminders import service as reminders_service
from app.modules.reminders.models import Reminder
from app.modules.voice import actions, nlp


@dataclass
class ToolResult:
    text: str
    is_error: bool = False


# Tools that change data: their names go back to the app as `actions`.
DATA_TOOLS = {
    "registrar_toma", "omitir_toma", "deshacer_toma", "actualizar_inventario", "crear_medicamento", "crear_recordatorio", "cambiar_horario",
}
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
        "Registra un medicamento nuevo, con inventario y horarios si la persona los dijo. No sirve para uno que ya existe.",
        {
            "nombre": {"type": "string"},
            "dosis": {"type": "string", "description": "Concentración, por ejemplo 500 mg."},
            "cantidad_inicial": {"type": "number", "description": "Unidades que tiene ahora."},
            "horas": {"type": "array", "items": _TIME, "description": "Horas de las tomas; vacío si no las dijo."},
            "unidades_por_toma": {"type": "number", "description": "Pastillas por toma, 1 por defecto."},
        },
        ["nombre", "dosis"],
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
    _tool(END_TOOL, "Termina la llamada. Úsala cuando la persona se despida o diga que ya terminó."),
]
SNOOZE = _tool(SNOOZE_TOOL, "Vuelve a sonar la alarma en 10 minutos. Úsala si la persona pide más tiempo o que se lo recuerden luego.")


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


def situation(db: Session, now: datetime, alarm: Reminder | None) -> str:
    """What the person has and how today is going. With it the model answers questions without spending a round on a tool."""
    parts = [_list(db), actions.today_reminders(db, now)[1], actions.next_dose(db, now)[1]]
    if alarm is not None:
        parts.append(f"Acaba de sonar la alarma de {actions.medication_label(alarm.medication)} de las {alarm.time_of_day}: la persona la está contestando.")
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


def _create_medication(db: Session, args: dict) -> ToolResult:
    name = str(args.get("nombre", "")).strip()
    # Models pass the name as heard ("ibuprofeno"); the medication list shows it capitalized.
    name = name[:1].upper() + name[1:]
    if any(nlp.normalize(medication.name) == nlp.normalize(name) for medication in _known(db)):
        return ToolResult(f"{name} ya está registrado; usa las otras herramientas para cambiarlo.", True)
    times = args.get("horas") or []
    try:
        schedule = (
            MedicationSchedule(
                frequency_type="times_per_day",
                frequency_value=len(times),
                times=times,
                dose_quantity=args.get("unidades_por_toma") or 1,
            )
            if times
            else None
        )
        medication = medications_service.create_medication(
            db,
            MedicationCreate(
                name=name,
                dose_label=str(args.get("dosis", "")),
                stock_quantity=args.get("cantidad_inicial") or 0,
                schedule=schedule,
            ),
        )
    except (ValueError, TypeError, HTTPException) as failure:
        return _invalid(failure)
    when = f", con tomas a las {', '.join(schedule.times)}" if schedule else ", sin horario"
    return ToolResult(f"Listo. Registré {actions.medication_label(medication)} con {actions.units(medication.stock_quantity)}{when}.")


def _create_reminder(db: Session, args: dict) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    try:
        ok, text = actions.create_reminder(db, medication, args.get("hora"))
    except (ValueError, HTTPException) as failure:
        return _invalid(failure)
    return ToolResult(text, not ok)


def _change_times(db: Session, args: dict) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    times = args.get("horas")
    if not isinstance(times, list):
        return ToolResult("Falta la lista de horas.", True)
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


def run_tool(db: Session, name: str, args: dict, now: datetime) -> ToolResult:
    if name == "actualizar_inventario":
        return _update_inventory(db, args)
    if name == "crear_medicamento":
        return _create_medication(db, args)
    if name == "crear_recordatorio":
        return _create_reminder(db, args)
    if name == "cambiar_horario":
        return _change_times(db, args)
    if name == SNOOZE_TOOL:
        return ToolResult("Listo, la alarma vuelve a sonar en 10 minutos.")
    if name == "resumen_adherencia":
        return _adherence(db, args, now)
    if name == END_TOOL:
        return ToolResult("Conversación terminada. Despídete en una frase.")
    if name in ("registrar_toma", "omitir_toma", "deshacer_toma"):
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
    return ToolResult(f"Herramienta desconocida: {name}.", True)
