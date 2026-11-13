# Firebase account preview — owner setup

This branch adds Android Google sign-in, an account backup/restore flow, per-account revision checking, and a bounded list of completed trip summaries. It is not activated in the current public installer. Browser sign-in is not implemented by this branch.

## Connect your Firebase project

1. Open https://console.firebase.google.com/ and create or choose the Boothy project. No Maps integration is needed.
2. Register an Android app with package **dev.boothy.app**.
3. Add the SHA-1 and SHA-256 fingerprints of the permanent release certificate used for the installed APK. A disposable debug certificate does not authorize the release installer.
4. Under Authentication → Sign-in method, enable Google and select your support email.
5. Create Cloud Firestore; choose the region intentionally. Start in production mode. Deploy this repository's firestore.rules before allowing account backups. Do not use public test-mode rules.
6. Download the updated **google-services.json** after enabling Google and put it at android/app/google-services.json. The build reads the matching Android client plus its Web OAuth client ID. This file is gitignored. It contains client configuration, not a service-account private key.
7. Build a separately reviewed, owner-signed preview with the established release-signing process. The existing release workflow must be updated to provide this config securely in its build environment before generating a connected release.
8. Keep the production app unchanged until the acceptance checks below pass. Signing config, passwords, service-account JSON and private keys must not be posted in chat.

## What this version syncs

- Up to 30 belongings labels, capped at 80 characters each.
- Sound, vibration and tone choices, and the voice switch. OS notification permission is never restored from a backup.
- Up to 100 completed-trip summaries: a trip ID, completion timestamp and item count. There are no destination names, coordinates, parking notes, routes or diagnostic logs.
- A single revisioned snapshot under users/{uid}/backups/main. Success is displayed only after the server transaction succeeds.

Users can stay signed out. Alarms and the active trip remain local and do not require Firebase. Account changes are blocked during unfinished trips. Existing local data is not uploaded on sign-in alone: the user must start backup or restore the existing account copy. Restoring replaces belongings/preferences after explicit confirmation, preserving the prior device preferences for sign-out.

Automatic backup is debounced and uses server revision checks. An older device cannot overwrite a newer snapshot; it must restore first. Offline changes remain in local storage and retry on reconnect/foreground use. This is account backup with conflict protection, not simultaneous live trip handoff. If two devices make conflicting changes, this first version asks the user to restore rather than silently merging or overwriting either copy. Cloud deletion pauses automatic backup until the account is explicitly reconnected.

## Required validation before release

- Firebase Emulator Suite: unauthenticated and cross-user access denied; valid owner writes accepted; malformed types, oversized snapshots and stale revisions rejected; deletes isolated by UID.
- Real Firebase staging: cancel Google login; sign in; start backup; await server acknowledgement; uninstall/reinstall; sign in with same account; restore on two devices.
- Offline changes, reconnect, permission-denied and revoked-auth errors must never claim successful backup.
- Two-device stale-revision conflict: retain local changes and refuse silent overwrite.
- Sign out/account switch: previous account belongings, sound preferences and summaries must not appear to the next account.
- Native foreground and locked-screen alerts, snooze and voice must still run offline.
- Delete cloud backup, verify server deletion, and verify it does not immediately re-upload.
- This branch has no dedicated Firebase account-deletion UI yet; add it and verify recent-login handling before store release. The cloud backup deletion control already removes the backup snapshot.

## Sources

https://firebase.google.com/docs/auth/android/google-signin
https://firebase.google.com/docs/android/setup
https://firebase.google.com/docs/firestore/security/rules-conditions
https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation

## Connected installer gate (13 November 2026)

The signed-release job on this feature branch now also requires the repository Actions secret `BOOTHY_FIREBASE_CONFIG_JSON`, containing the updated Android config. It writes the file only for the build and removes it afterward. It verifies the APK signature, retained owner SHA-256, Firebase project/package, required config fields, Google web OAuth client and Android OAuth registration for the actual APK signer's SHA-1 before uploading an installer. No config or private signing material is printed or committed.

This is build preparation, not a completed phone acceptance. The original 0.2.4 APK uses the Android Debug certificate with SHA-1 `1C:42:E4:D5:8E:EA:D2:BF:7B:A2:CA:29:62:E6:61:A2:0B:9D:ED:BE`. Its private key was not found in the available workspace or repository. The current repository workflows do not preserve the pilot debug key. Repository secret availability could not be inspected through the connector. Do not claim the key is irretrievably lost, and do not generate a replacement while promising it can update the pilot.

If the original build computer or retained key can be found, compare its public certificate with the pilot. Do not send private keys or passwords through chat. If it cannot be recovered, agree on a data-preserving transition before any installation. The existing pilot has no account backup, so the new cloud feature alone cannot retrieve its local data.

Phone acceptance order:
1. Record existing items, preferences and history; keep the pilot installed.
2. Verify compatible signing and install the connected build over it. Stop on incompatibility; do not uninstall.
3. Check retained local data, then Google sign-in and account setup.
4. Back up; confirm server acknowledgement. Sign out, sign back in and explicitly restore; compare supported data.
5. Install a higher-version build signed with the same retained key and check data again.
6. Check locked-screen/background warning, voice over speaker/headphones, snooze and completion cancellation.

Dashboards and the approved UI concept remain subsequent work. No phone tests, real Google sign-in, backup roundtrip or update preservation have been verified by this change.
