# Profiles, plain-language copy, deploy and installer

Objective: profile types (older adult, caregiver, family) where caregivers and family handle other people's medication; UI copy without technical terms; deploy; local APK.
Branch: `feat/voice-conversation`. Delivery: ask-on-risk. Runners: `backend/.venv/Scripts/python.exe -m pytest` and `npm test` in `mobile`.

## Specs

- S1 Profile types. User: "quiero adulto mayor cuidados familiar y que cada un o tenga su utilidad para gestionar los de otros".
  - Server: `profiles` table (name) = the people whose medication MediVoz keeps. Every medication belongs to one; reminders and dose logs follow their medication.
  - Requests name the person whose data they read or change with the `X-Profile-Id` header; without it the first profile is used. Data of another profile answers 404 (400 when a reminder names another person's medication).
  - Existing medications move to a first profile ("Mi perfil") created at start-up (additive column, no row deleted). The first name typed in the app renames it.
  - The role (adulto mayor, cuidador, familiar) is a choice kept on each phone, not on the server.
  - App: on first use the person says who they are. Adulto mayor: the app as it is today. Cuidador: picks the person they care for and manages everything. Familiar: picks the person and only follows up (cannot change anything).
  - Assumption (mine): caregiver/family see every patient profile on the server; there is no login or link between people. `shortcut:` noted in code.
  - Assumption (mine): family read-only is enforced in the app only.
- S2 Plain language. User: "Aplica ux writing para aque no tengamos en la aplicación términos técnicos avanzados". No words like servidor, API, token, transcripción in what the person reads.
- S3 Deploy. User: "Deberías dejarlo o desplegado y que funcione sin problema". Publish the branch to medivoz.dovela.tech through Coolify; secrets are pasted by the user.
- S4 Installer. User: "Compila en mi PC dame el comando yo lo ejecuto". The user runs the Windows long-paths command as administrator; the APK is built locally and talks to the deployed server.

## Tasks

- [x] T1 (S1) Server profiles — inline — a8f7efb (192 backend tests)
- [x] T2 (S1) App profiles — inline — 0cee047, 402ae37 (202 app tests)
- [x] T3 (S2) Plain-language copy — inline — fdd2623
- [~] T4 (S3) Deploy — code live at medivoz.dovela.tech (ee86fd4); voice keys still missing in Coolify (user pastes them)
- [x] T5 (S4) Installer — built on the user's PC on 2026-12-20 (`instalador/MediVoz.apk`)

## Log

- L1 (2026-12-20) User request verbatim: "Compila en mi PC dame el comando yo lo ejecuto / Deberías dejarlo o desplegado y que funcione sin problema aunque si es instalador se comunica a mi servidor y eso? Para la base de datos o que? / Si, quiero adulto mayor cuidados familiar y que cada un o tenga su utilidad para gestionar los de otros / Aplica ux writing para aque no tengamos en la aplicación términos técnicos avanzados a / Adelante aplica todo"
- L2 (2026-12-20) Decision: the role stays on the phone and the server only stores people, because without a login a role column on the server would protect nothing. Family read-only is app-only: Home without the tab bar and without "Marcar tomada". Caregiver alerts name the person and are read aloud instead of opening the "¿ya la tomaste?" call; a family phone schedules no alerts.
- L3 (2026-12-20) Evidence: test backend on a copy of `backend/medivoz.db` moved the two existing medications to profile 1. In the web app: adulto mayor "Diego" renamed "Mi perfil" and kept the data; cuidador added "María" and saw an empty day; familiar saw Diego's day with no button and no tab bar. RED was not observed separately for T1/T2: tests and code were written in the same step.
- L4 (2026-12-20) Copy pass: servidor, API, stock, CUM, catálogo, transcribir, IA and "perfil de rendimiento" replaced in the app and in three voice replies. `HealthScreen.jsx` was unused and removed. Risk: none (texts only).
- Risk T1: item 1 (existing medications get `profile_id`; additive, checked on a copy of the real database). Risk T2: none.
- L5 (2026-12-20) Deploy: fast-forward push to origin/main, then manual Redeploy in Coolify (no auto-deploy on push). Observed: `/profiles` 200 with "Mi perfil", 0 medications in production, `/voice/chat` answers with `resolved_by: rules`, so the AI keys are not set there. Next: user copies the MEDIVOZ_AI_*, MEDIVOZ_STT_*, MEDIVOZ_AGENT_* and OPENCODE_GO_API_KEY lines from `backend/.env` into Coolify and redeploys.
- L6 (2026-12-20) Installer prep: SDK cmake 3.22.1 had ninja 1.10.2 (no long paths); replaced by 1.13.2, old one kept as `ninja-1.10.2.bak.exe`. `expo-build-properties` reverted: the APK will use https. Still needs `LongPathsEnabled=1` (administrator). Local database backup before profiles: `backend/medivoz.before-profiles.db`.
- L7 (2026-12-20) User, verbatim: "Ya lo hice, además apliquemos una configuración desde una sola variable de entorno en json y obtenerla así para editar definir tanto y simplemente copiar y pegar json valida todo y configuralo". Done in 38a650e: `MEDIVOZ_CONFIG` (JSON) is validated at start-up by `backend/app/config.py` and fills the individual `MEDIVOZ_*` variables; `python -m app` checks it, `python -m app --export` writes one line to the git-ignored `backend/medivoz-config.json`. 200 backend tests. Deployed (Coolify shows 38a650e finished). The production JSON was generated and validated locally; the user pastes it into Coolify as `MEDIVOZ_CONFIG` (it holds keys). Risk: item 3 (new optional setting; the individual variables keep working). `LongPathsEnabled` reads 1; APK build started.
