import pytest

from app.modules.voice import nlp


MEDICATIONS = [
    nlp.KnownMedication(id=1, name="Metformina"),
    nlp.KnownMedication(id=2, name="Losartán"),
    nlp.KnownMedication(id=3, name="Ácido fólico"),
    nlp.KnownMedication(id=4, name="Ibuprofeno"),
]


@pytest.mark.parametrize(
    ("text", "intent"),
    [
        ("Registrar que tomé el ibuprofeno", nlp.REGISTER_DOSE),
        ("Ya me tomé la losartán", nlp.REGISTER_DOSE),
        ("Marca como tomada la metformina", nlp.REGISTER_DOSE),
        ("¿Cuántas pastillas de metformina me quedan?", nlp.CHECK_INVENTORY),
        ("¿Cómo está mi inventario?", nlp.CHECK_INVENTORY),
        ("Programar recordatorio a las 8 de la mañana", nlp.CREATE_REMINDER),
        ("Recuérdame tomar el ibuprofeno a las 8 de la noche", nlp.CREATE_REMINDER),
        ("¿Qué medicamento sigue?", nlp.NEXT_DOSE),
        ("¿A qué hora me toca la losartán?", nlp.NEXT_DOSE),
        ("¿Qué recordatorios tengo hoy?", nlp.TODAY_REMINDERS),
        ("Ayuda", nlp.HELP),
        ("Cuéntame un chiste", nlp.UNKNOWN),
    ],
)
def test_detects_intent_from_spanish_phrases(text, intent):
    assert nlp.interpret(text, MEDICATIONS).intent == intent


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("a las 8 de la mañana", "08:00"),
        ("a las 8 de la noche", "20:00"),
        ("a las 3 y media de la tarde", "15:30"),
        ("a las ocho y cuarto", "08:15"),
        ("a las 12 de la noche", "00:00"),
        ("a las 9 pm", "21:00"),
        ("a las 20:45", "20:45"),
        ("al mediodía", "12:00"),
        ("sin hora", None),
    ],
)
def test_extracts_time_of_day(text, expected):
    assert nlp.extract_time(nlp.normalize(text)) == expected


@pytest.mark.parametrize(
    ("text", "medication_id"),
    [
        ("ya tomé la METFORMINA", 1),
        ("cuántas de losartan me quedan", 2),
        ("recuérdame el ácido fólico a las 7", 3),
        ("ya tomé la metformima", 1),
        ("ya tomé la pastilla", None),
    ],
)
def test_extracts_known_medication_tolerating_accents_and_typos(text, medication_id):
    medication = nlp.interpret(text, MEDICATIONS).medication
    assert (medication.id if medication else None) == medication_id


@pytest.mark.parametrize(
    ("time_of_day", "spoken"),
    [
        ("08:00", "8 de la mañana"),
        ("12:00", "12 del mediodía"),
        ("15:30", "3 y media de la tarde"),
        ("20:15", "8 y 15 de la noche"),
    ],
)
def test_spoken_time_for_text_to_speech(time_of_day, spoken):
    assert nlp.spoken_time(time_of_day) == spoken
