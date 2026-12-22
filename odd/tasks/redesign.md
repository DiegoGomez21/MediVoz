# Redesign "pastillero", logo and installer identity

Objective: bring the approved design into the app, give the installer its own logo, and test the whole journey.
Branch: `feat/voice-conversation`. Delivery: ask-on-risk. Runner: `npm test` and `npm run lint` in `mobile`.
Approved design: private artifact "Rediseño de MediVoz" (eight screens).

## Specs

- S1 Look. User: "necesito un excelente diseño sencillo y práctico", then "Me encanta ... implementalo". Navy, blue and one color per time of day (Mañana, Tarde, Noche); Wix Madefor Text; 12-hour times ("2:00 p. m."); large text and high contrast keep working.
- S2 Three sections: Hoy, Hablar, Medicinas. Reminders and inventory move inside each medicine; nothing that could be done before is lost without being named in the Log.
- S3 Hoy: the day is a pill organizer with three compartments. "Ya me la tomé", "En 10 minutos", "No la tomo hoy", undo.
- S4 Medicinas: list, one medicine (when, how many are left, "Ya compré más", change, pause, delete) and adding one in three steps.
- S5 Hablar and the alarm: full-screen call; the alarm shows the medicine and two large buttons.
- S6 Caregiver: several people at once. Assumption (mine): the caregiver's phone alerts for every person, not only the one opened last.
- S7 Identity. User: "agrégale un loco [logo] al instalador o algo que también tenga identidad". App icon, opening screen, notification icon, first-use screen.
- S8 Figma. User: "finalmente si podemos lo llevamos a Figma si no al final". Last, only if the Figma connection works.
- S9 User: "prueba todo el flujo". Web with a temporary database copy, then the installer on the emulator.

## Tasks

- [x] T1 (S7) Logo and icons — inline — b57afaf
- [x] T2 (S1) Theme, font, times, shared components — inline — fe5e201
- [x] T3 (S2, S3) Navigation and Hoy — inline — 0ce7d15, 71e824a
- [x] T4 (S4) Medicinas — inline — 4042772
- [x] T5 (S5) Hablar and alarm — inline — 279ba83
- [x] T6 (S6) Caregiver — inline — 0ce7d15
- [x] T7 (S1) Ajustes and first use — inline — 71e824a
- [x] T8 (S9) Whole journey on web and installer — inline
- [ ] T9 (S8) Figma

## Log

- L1 (2026-12-22) User request verbatim: "Me encanta además agrégale un loco al instalador o algo que también tenga identidad finalmente si podemos lo llevamos a Figma si no al final pero implementalo y prueba todo el flujo"
- L2 (2026-12-22) Checks: 209 app tests, 201 server tests, lint and JavaScript-only check pass.
- L3 (2026-12-22) Web journey on a temporary database: first use, add from the INVIMA list, take, undo, skip, restock, pause, change while paused (the pause is kept), resume, alarm test, typed and suggested questions, caregiver with two people, family view, very large text with high contrast at 320 px. Microphone not checked: the preview browser blocks it.
- L4 (2026-12-22) Fixed during the journey: words split with very large text, name field invisible on the background, "Medicinas" did not return to the list, early doses had a button as strong as due ones, the spoken stock answer did not say how many are left.
- L5 (2026-12-22) Removed on purpose: the separate Reminders and Inventory screens; a reminder is now part of its medicine.
- L6 (2026-12-22) Figma needs the user to authorize the connection; T9 waits for that.
- L7 (2026-12-22) Installer journey on the Android emulator with a test build against the test server: icon, opening screen, first use, add, take, real alerts, postpone, alarm screen with the app open, in the background and closed by Android.
- L8 (2026-12-22) Two bugs found only there and fixed with tests: each alert was scheduled twice when the app opened (two updates at once), and answering an alert did nothing when Android had closed the app.
- L9 (2026-12-22) Not checked: speech to text (the test server has no key; production waits for MEDIVOZ_CONFIG) and a physical phone.
