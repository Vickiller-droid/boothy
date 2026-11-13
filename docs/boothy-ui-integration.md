# Approved UI integration — 13 November 2026

The account-preview branch now carries the approved white/charcoal/orange direction in a separate design stylesheet. It adds selectable belongings tiles and a custom-item dialog, an explicitly labelled arrival ETA card, arrival checklist progress, welcome/about, trip history and an account status screen. Existing destination/time setup, alarm/voice/permission controls, optional reminder, parking, map, feedback, native trip engine and data keys remain connected.

The actual snooze remains one minute, matching the tested engine. The approved visual demo's two-minute label is not copied into the functional app. The new timer is arrival ETA, not time until the three-minute warning. Stale road estimates display no running countdown.

Account status and history come from a read-only native bridge summary, containing display name, status and already stored completed-trip counts. No OAuth token, account UID, precise location or backup payload is exposed. All account changes use the existing native account manager and confirmations. Browser UI states clearly identify that cloud accounts and saved trip summaries require the Android build; no sample account or fabricated history is inserted. The welcome screen is accessible through About Boothy without forcing existing users through onboarding.

Storage keys and backup schema are unchanged. UI selection is held in the setup draft until the existing configure/depart flow commits it. The new stylesheet is packaged by the existing asset bundle and included in APK byte verification.

Validation: 75 local JavaScript tests pass, including the existing reminder/audio-review/native completion checks and new draft-selection/escaping and stale-ETA rendering checks. Android compile, native tests and lint must pass in branch CI before this is considered build-verified. Physical phone reminder, login, restore and upgrade acceptance remain outstanding; signing compatibility is still unresolved. No installer is distributed by this change.
