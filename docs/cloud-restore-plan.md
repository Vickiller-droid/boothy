# Account backup implementation contract

Status: planned; no Firebase project configured and no cloud upload enabled.

## Setup prerequisites
Create/select a Firebase project on Spark (no payment method needed for this plan). Do not activate Blaze or the Maps trial for this work. Register Android package dev.boothy.app, enable Google in Authentication, register the permanent release certificate SHA-1/SHA-256 and download the updated google-services.json. Choose the Firestore region deliberately before database creation.

## First implementation
Use native Credential Manager Google sign-in with Firebase Authentication. Keep Continue without an account. Reminders continue to run from the native local state, without internet or sign-in. Firestore is account backup, never the alarm scheduler.

Back up belongings templates, preferences and completed-trip summaries. Do not upload active alarm state, diagnostic logs, exact coordinates, parking location or route traces by default. Route-history collection needs its own explicit product decision.

Store records under users/{uid}; rules must require request.auth.uid == uid, validate field types and limits, and deny other paths. Test unauthenticated access, cross-account reads/writes and invalid data with the emulator before deployment.

Signing in first downloads existing backup and asks how to handle existing local records; never silently overwrite either set. Use stable record IDs, server revisions and explicit deletion markers. Queue offline changes under the current UID; never carry pending writes into another account. Sign out clears account credentials and prevents account data appearing to a different user.

Display Never backed up / Waiting for connection / Syncing / Last synced / Backup failed truthfully. Mark success only after server acknowledgement. Provide retry, account deletion and cloud-data deletion.

## Acceptance gates
Sign in, save, wait for confirmed server sync, uninstall, reinstall and restore with the same account. Test a second device, offline editing and reconnect, account switching, conflicting edits, deletion and Google cancellation/failure. Verify foreground and locked-screen reminders still work offline. Normal same-certificate updates must preserve local data without sign-in.

## Remaining owner actions
Make the standalone GitHub repository private; configure permanent signing secrets there; provide Firebase Android configuration after project setup. No passwords, private signing keys or service-account keys should be pasted into chat.

References: https://firebase.google.com/docs/auth/android/google-signin ; https://firebase.google.com/docs/firestore/security/rules-conditions ; https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
