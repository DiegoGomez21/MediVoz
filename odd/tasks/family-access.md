# Family access, QR linking, health tracking and voice feel (MediVoz 0.8.0)

Objective: each phone sees only its own people, phones are linked with a QR, everyone (caregivers too) can track their health, and talking feels alive and quick.
Branch: `feat/family-access` (from `feat/voice-conversation`). Delivery strategy: `ask-on-risk`; push, deploy and pull request are the user's decision.
Test runners: backend `.venv/Scripts/python.exe -m pytest -q`; mobile `npx jest`, `npm run lint`, `npm run check:js-only`.

## Specs

- **S1 Separate access.** User: "haz los ajustes completos" (to the proposal "acceso separado para cada familia"). A phone reads and changes only the people linked to it. A family phone only reads, checked by the server. A profile of somebody else answers exactly as one that does not exist.
- **S2 QR.** User: "que se puedan sincronizar cuentas con un QR". A linked phone shows a QR; another one scans it (or types its code) and gets the same person, or everything the first phone has. One use, short life. Linked phones can be seen and removed.
- **S3 Caregiver health.** User: "lo de cuidador también debe tener perfil médico para el seguimiento a síntomas". Assumption: both readings. The caregiver has an own medical profile and symptoms, and sees and records those of each person in their care. Symptoms can also be told by voice.
- **S4 Voice animations.** User: "requiero estrictamente que se vean mejores animaciones al momento de hablar con la IA". Listening, understanding, thinking and speaking look different and follow the voice. The reduced and no-motion settings still apply.
- **S5 Shorter cut.** User: "que el corte no sea tan largo ara que la IA lea". The phrase is sent sooner after the person stops. Constraint kept from ADR-016: breathing pauses of older adults must not cut the phrase; people who need it can choose a longer wait.
- **S6 Rest of the first release.** Own signing key, privacy policy and explicit consent, deleting data, server backups, new installer.

## Tasks

- [x] T1 (S1, S2) server access, linking codes. Inline. High risk: security, stored data. Commit e746ebb, 6301903
- [x] T2 (S3) medical profile and symptoms on the server, voice tools. Inline. Commit e746ebb
- [x] T3 (S6) backups, privacy page. Inline. Commit e746ebb, 2e248c9
- [x] T4 (S1, S2, S6) mobile: identity, QR, consent, deletion. Inline. High risk: credentials. Commit bfd7b5c
- [x] T5 (S3) mobile health screens. Inline. Commit bfd7b5c
- [x] T6 (S4, S5) voice animation and cut. Inline. Commit 622299b
- [x] T7 (S6) signing, build, emulator check, independent verification. Commit fd37038

## Log

- L1 (2026-12-24, user, verbatim): "Vale si, haz los ajustes completos y que se puedan sincronizar cuentas con un QR además l ode cuidador también debe tener perfil médico para el seguimiento a síntomas y requiero estrictamente que se vean mejores animaciones al momento de hablar con la IA y que el corte no sea tan largo ara que la IA lea"
- Decision: identity per phone (random secret, only its hash on the server) instead of passwords: an older adult never types one. People saved before this change belong to no phone, so the server owner makes their first code with `python -m app --invite`; letting the first phone claim them would leave the hole open.
- 2026-12-24, verification (independent, S1/S2/S3/S6): about 85 cross-family requests refused. Found and fixed: two managing phones could remove each other at once (57 of 60 before, 0 of 60 after); backups were pruned by count, not by age; the privacy text said more than deletion does.
- Accepted: no limit on wrong codes (40 bits, 15 minutes, behind the shared token); a family phone cannot use voice; alarms of a person removed from another phone ring until the app is opened again.
- 2026-12-24, emulator (Android, local test server): consent, linking by typed code, camera view, home, data screen and listening work. Android's back button closed the app while choosing a profile; fixed with a test.
- Tests: backend 461, mobile 304. Voice cut measured in Chrome: 1.8 s from silence to sending.
- Pending: deploy (user's decision), real phone, a real QR read with a phone camera, legal review of the privacy text.
