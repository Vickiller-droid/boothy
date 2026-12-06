# Phone-only transition to the connected Boothy Preview

## Current evidence and boundary

The pilot is `dev.boothy.app`. The original debug private key has not been found in the accessible workspace or repository, and current workflows do not retain it. This does not prove there is no retained copy elsewhere. Private repository secrets and the original build machine cannot be inspected through the current connector. If an original keystore is found, compare its public certificate before considering an update; never replace possible recovery secrets with a new key.

The fallback in this branch is a separate `dev.boothy.preview` installation, labelled **Boothy Preview**, version code 8. It retains the Java namespace and uses explicit app-local Android components, preferences and notifications. This preview can coexist with the pilot. It is a separate app with its own local storage. It does not import pilot data or turn the pilot into an updatable installation.

## 1. Prepare a permanent key from your phone

Use a private GitHub Codespace opened on branch `boothy-parallel-preview`. A personal laptop is not required. In the repository's terminal:

```bash
python3 scripts/boothy-preview-owner.py generate
```

Enter the password in the terminal prompt, and save it separately in a password manager. The helper refuses to overwrite an existing key. It writes the private keystore under `~/boothy-signing/boothy-preview-owner.p12`, outside source control, and prints only public certificate fingerprints.

Before configuring builds, download the `.p12` into secure storage outside the Codespace. In the Codespaces file explorer use **File → Open Folder**, enter the printed `boothy-signing` directory, then use the `.p12` file's context menu → **Download**. Return to the repository folder afterward. Keep the password separately. Do not post private files or passwords in chat, GitHub source, workflow inputs or artifacts. A Codespace may be deleted; its sole copy is not a backup.

## 2. Register the separate Android app in Firebase

In project `boothy-513507`, add an Android app with package **dev.boothy.preview**, and label it Boothy Preview. Keep the existing `dev.boothy.app` registration. Add the SHA-1 and SHA-256 printed by the helper. Enable Google Authentication if not already enabled, then download the refreshed `google-services.json` for the preview app. Do not edit a pilot config's package name manually.

Deploy the existing `firestore.rules` to this project before testing real account backups. The emulator test does not deploy rules or verify the live project's rules. Keep Google Maps billing paused.

Upload the downloaded config into the repository's gitignored `android/app/google-services.json` using the Codespaces explorer. Then:

```bash
python3 scripts/boothy-preview-owner.py configure --firebase android/app/google-services.json
```

The helper verifies project, package, OAuth registration and the retained key's public certificate before writing **preview-only** repository secrets through `gh`. It never writes original pilot signing secrets. It requires an authenticated account with permission to manage repository Actions secrets. If permission is missing, authenticate/grant the required repository access in your own session; do not paste a token in chat.

Preview secrets:

- `BOOTHY_PREVIEW_SIGNING_KEYSTORE_BASE64`
- `BOOTHY_PREVIEW_SIGNING_STORE_PASSWORD`
- `BOOTHY_PREVIEW_SIGNING_CERT_SHA256`
- `BOOTHY_PREVIEW_FIREBASE_CONFIG_JSON`

## 3. Build the installer in the cloud

After automated checks pass, in that Codespace run:

```bash
gh workflow run boothy-android.yml --repo Vickiller-droid/boothy --ref boothy-parallel-preview -f signed_release=true -f parallel_preview=true
```

The workflow already exists on the default branch, so it can be dispatched with the feature branch ref. If Actions refuses access, stop and resolve workflow permissions; do not substitute a disposable debug-signed installer. The build requires all matching preview secrets. It checks compiled package, launcher label, version, non-debuggable status, APK signature, retained SHA-256 fingerprint, Firebase project and Android OAuth certificate registration before upload.

Download the `PARALLEL-PREVIEW-OWNER-SIGNED-APK` artifact on your phone and extract its APK. The first install of Boothy Preview is a new installation. The pilot should still be present. If Android offers to replace the old pilot, stop and check the package identity.

## 4. Phone acceptance in order

1. Record the pilot's belongings, preferences and any history you need. Keep it installed. There is no verified automatic transfer. Re-enter supported items/preferences into Preview when ready; do not claim old history has migrated.
2. Install Preview beside the pilot and confirm both open independently. Do not run active reminder tests in both at once.
3. Test Google sign-in, including cancelling login, then start a backup. Wait for server acknowledgement.
4. Sign out, sign back in and explicitly restore. Compare belongings, supported preferences and completed-trip summaries. OS permissions and parking notes are not cloud-restored.
5. Build a higher version code signed with this same permanent key. Install it over **Preview**, without uninstalling; check local data and account state. This remains a required real-device test, not something CI proves.
6. Test locked-screen/background reminders, voice with speaker and earbuds, full-minute snooze, and silence after all items are collected.

Keep the pilot until the transfer and Preview tests are satisfactory. No installer has been produced just by creating this branch, and no live Firebase or phone test has been performed.
