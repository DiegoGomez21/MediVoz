# Guided conversation and medical orders (MediVoz)

Objective: the assistant leads the person step by step, saves any medicine, and reads medical orders from a photo or PDF.
Branch: `feat/voice-conversation`. Delivery strategy: `single-pr` (the branch is already one delivery). Test runners: backend `.venv/Scripts/python.exe -m pytest -q`, `scripts/agent_bench.py`; mobile `npx jest`, `npm run lint`.

## Specs

- **S1 Guide, ask, never blame.** User: "debería realmente llevarme de la mano, preguntarme, ser un poco más intuitivo y poder hacer todas las cosas".
  - A missing datum is asked for, one question at a time; «No te entendí» is only for a phrase that is not for the assistant. A phrase about medicines never hangs up the call.
  - The assistant keeps what the person already said in the request being built (a phrase cut at «todos los días a las» asks only for the hour).
  - It never sets an hour, or a medicine, that nobody named (the screenshots show ibuprofeno at 2:00 from «Me ayudas a acordar una nueva alarma»). The server checks it, not the model.
  - By voice it can also correct a medicine's name or dose and delete it (delete only after a yes checked by the server).
- **S2 Save medicines that are not in the catalog.** User: "que guarde medicamentos si no los neucnetta".
- **S3 One presentation is used directly.** User: "si un medicamento tiene una sola presentación pues que la use directamente".
- **S4 Medical orders.** User: "quiero que se puedan cargar órdenes médicas y así es más sencillo empezar a gestionar eso". Photo, gallery or PDF; nothing is saved until the person reviews it; the file is not stored (RNF-02) and leaves the server only with the AI permission.
- **S5 Visual references from a similar app.** User: "Podemos tomar elementos gráficos de referencia para construir la actual?" Assumption: take the idea of choosing and showing the kind of medicine (tablet, capsule, syrup, drops, injection), drawn in MediVoz's own style.
- **S6 New installer.** User: "Construye lo y envíamelo". Includes the color themes and everything above.

## Tasks

- [x] T1 (S1, S2, S3) agent and tools, bench scenarios with the user's chat. Inline. `1d3cf84`
- [x] T2 (S4) `POST /orders/read` and review screen. Inline. `7c0f5ed`, `b7886a2`
- [x] T3 (S5) kinds of medicine in the form and the list. Inline. `b7886a2`
- [x] T4 (S6) server deployed, APK 0.6.0 built, tried on the emulator and sent. Inline.

## Log

- L1 (2026-12-22, user, verbatim): "Si adelante. Construye lo y envíamelo además necesito que modifiquemos el stt porque en este momento es muy malo mira este chat, debería realmente llevarme de la mano, preguntarme, ser un poco más intuitivo y poder hacer todas las cosas, además que guarde medicamentos si no los neucnetta o que si un medicamento tiene una sola presentación pues que la use directamente, además quiero que se puedan cargar órdenes médicas y así es más sencillo empezar a gestionar eso / Por otra parte mira otra aplicación similar, que opinas? Podemos tomar elementos gráficos de referencia para construir la actual?" (with 3 screenshots of a MediVoz chat and 7 of another medication app).
- Analysis: the transcripts in the screenshots are mostly right; the agent failed. Causes: the prompt tells it to open with «No te entendí» for anything unclear and the server hangs up after three; the previous turns are labelled "already attended", so the request being built was forgotten; `dosis` is mandatory; nothing checked invented hours.
- 2026-12-23 evidence: backend 262 and mobile 267 tests pass; agent bench 66/66 (2 runs, gpt-6-luna), guide scenarios 1/7 before; short answers by voice 44/72 without the question hint and 51/72 with it (1 run each).
- 2026-12-23 deployed `5f3be86` in Coolify; in production the sample photo is read in 6.4 s. APK 0.6.0 (versionCode 6) on the Android 17 emulator: camera, gallery and PDF read; the app's copies of the order are deleted from its cache; the microphone still asks for its permission. Not tried on a physical phone, with real orders or with doctors' handwriting.
- Finding: a blurry unknown name ("Flucetamol") is read as another real medicine ("Fluconazol"). It is always marked for review.
