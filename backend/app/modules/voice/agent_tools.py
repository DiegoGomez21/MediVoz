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
from app.modules.voice import nlp, service


@dataclass
class ToolResult:
    text: str
    is_error: bool = False


# Tools that change data: their names go back to the app as `actions`.
DATA_TOOLS = {"registrar_toma", "actualizar_inventario", "crear_medicamento", "crear_recordatorio"}
END_TOOL = "terminar_conversacion"

_MEDICATION = {"type": "string", "description": "Nombre del medicamento como lo dijo la persona."}
_TIME = {"type": "string", "description": "Hora en formato HH:MM de 24 horas, por ejemplo 20:30."}


def _tool(name: str, description: str, properties: dict | None = None, required: list[str] | None = None) -> dict:
    return {
        "name": name,
        "description": description,
        "parameters": {"type": "object", "properties": properties or {}, "required": required or []},
    }


TOOLS = [
    _tool("listar_medicamentos", "Lista los medicamentos de la persona con dosis, inventario y horarios."),
    _tool(
        "registrar_toma",
        "Registra que la persona ya tomó un medicamento hoy y descuenta el inventario.",
        {"medicamento": _MEDICATION},
        ["medicamento"],
    ),
    _tool(
        "consultar_inventario",
        "Dice cuántas unidades quedan de un medicamento. Sin medicamento, resume todo el inventario.",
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
        "Crea un recordatorio diario para un medicamento que ya existe.",
        {"medicamento": _MEDICATION, "hora": _TIME},
        ["medicamento", "hora"],
    ),
    _tool("recordatorios_hoy", "Dice las tomas programadas de hoy y cuáles faltan."),
    _tool("proxima_toma", "Dice qué toma sigue o está atrasada."),
    _tool(
        "resumen_adherencia",
        "Resume cuántas tomas hizo la persona en los últimos días.",
        {"dias": {"type": "integer", "description": "Entre 1 y 30; 7 por defecto."}},
    ),
    _tool(END_TOOL, "Termina la llamada. Úsala cuando la persona se despida o diga que ya terminó."),
]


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


def _list(db: Session) -> ToolResult:
    medications = _known(db)
    if not medications:
        return ToolResult("La persona todavía no tiene medicamentos registrados.")
    lines = []
    for medication in medications:
        times = sorted({reminder.time_of_day for reminder in medication.reminders if reminder.is_active})
        schedule = f"tomas a las {', '.join(times)}" if times else "sin horario"
        lines.append(
            f"{service._medication_label(medication)}: {service._units(medication.stock_quantity)} en inventario, {schedule}"
            f"{', inventario bajo' if medication.is_stock_low else ''}"
        )
    return ToolResult("\n".join(lines))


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
                f"Todavía no lo cambié: pregúntale a la persona si quiere dejar {service._medication_label(medication)} "
                f"en {service._units(total)} y, si dice que sí, vuelve a llamar con confirmado=true.",
                True,
            )
        medication = medications_service.update_medication(db, medication.id, MedicationUpdate(stock_quantity=total))
    except (ValueError, KeyError, TypeError, HTTPException) as failure:
        return _invalid(failure)
    return ToolResult(f"Listo. Ahora hay {service._units(medication.stock_quantity)} de {service._medication_label(medication)}.")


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
    return ToolResult(f"Listo. Registré {service._medication_label(medication)} con {service._units(medication.stock_quantity)}{when}.")


def _create_reminder(db: Session, args: dict) -> ToolResult:
    medication, error = _find(db, args.get("medicamento"))
    if medication is None:
        return ToolResult(error, True)
    try:
        ok, text = service._create_reminder(db, medication, args.get("hora"))
    except (ValueError, HTTPException) as failure:
        return _invalid(failure)
    return ToolResult(text, not ok)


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
    if name == "listar_medicamentos":
        return _list(db)
    if name == "actualizar_inventario":
        return _update_inventory(db, args)
    if name == "crear_medicamento":
        return _create_medication(db, args)
    if name == "crear_recordatorio":
        return _create_reminder(db, args)
    if name == "recordatorios_hoy":
        return ToolResult(service._today_reminders(db, now)[1])
    if name == "proxima_toma":
        return ToolResult(service._next_dose(db, now)[1])
    if name == "resumen_adherencia":
        return _adherence(db, args, now)
    if name == END_TOOL:
        return ToolResult("Conversación terminada. Despídete en una frase.")
    if name in ("registrar_toma", "consultar_inventario"):
        medication, error = _find(db, args.get("medicamento")) if args.get("medicamento") else (None, "")
        if medication is None and (error or name == "registrar_toma"):
            return ToolResult(error or "Falta el nombre del medicamento.", True)
        ok, text = service._register_dose(db, medication, now) if name == "registrar_toma" else service._check_inventory(db, medication)
        return ToolResult(text, not ok)
    return ToolResult(f"Herramienta desconocida: {name}.", True)
