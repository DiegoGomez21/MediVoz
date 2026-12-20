# Profiles, plain-language copy, deploy and installer

Objective: profile types (older adult, caregiver, family) where caregivers and family handle other people's medication; UI copy without technical terms; deploy; local APK.
Branch: `feat/voice-conversation`. Delivery: ask-on-risk. Runners: `backend/.venv/Scripts/python.exe -m pytest` and `npm test` in `mobile`.

## Specs

- S1 Profile types. User: "quiero adulto mayor cuidados familiar y que cada un o tenga su utilidad para gestionar los de otros".
  - Server: `profiles` table (name, role `patient` | `caregiver` | `family`). Every medication belongs to a patient profile; reminders and dose logs follow their medication.
  - Requests name the person whose data they read or change with the `X-Profile-Id` header; without it the first patient profile is used. Data of another profile answers 404.
  - Existing medications move to a first patient profile created at start-up (additive column, no row deleted).
  - App: on first use the person says who they are. Adulto mayor: the app as it is today. Cuidador: picks the person they care for and manages everything. Familiar: picks the person and only follows up (cannot change anything).
  - Assumption (mine): caregiver/family see every patient profile on the server; there is no login or link between people. `shortcut:` noted in code.
  - Assumption (mine): family read-only is enforced in the app only.
- S2 Plain language. User: "Aplica ux writing para aque no tengamos en la aplicación términos técnicos avanzados". No words like servidor, API, token, transcripción in what the person reads.
- S3 Deploy. User: "Deberías dejarlo o desplegado y que funcione sin problema". Publish the branch to medivoz.dovela.tech through Coolify; secrets are pasted by the user.
- S4 Installer. User: "Compila en mi PC dame el comando yo lo ejecuto". The user runs the Windows long-paths command as administrator; the APK is built locally and talks to the deployed server.

## Tasks

- [ ] T1 (S1) Server profiles — inline
- [ ] T2 (S1) App profiles — inline
- [ ] T3 (S2) Plain-language copy — inline
- [ ] T4 (S3) Deploy — inline, needs the user for secrets
- [ ] T5 (S4) Installer — inline, needs the user's administrator command

## Log

- L1 (2026-12-20) User request verbatim: "Compila en mi PC dame el comando yo lo ejecuto / Deberías dejarlo o desplegado y que funcione sin problema aunque si es instalador se comunica a mi servidor y eso? Para la base de datos o que? / Si, quiero adulto mayor cuidados familiar y que cada un o tenga su utilidad para gestionar los de otros / Aplica ux writing para aque no tengamos en la aplicación términos técnicos avanzados a / Adelante aplica todo"
