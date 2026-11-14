"""Run privately in your Codespace: generate a retained preview key, then configure secrets.

Never run this in CI. Never commit or upload the generated private files to chat.
"""
import argparse
import base64
import getpass
import hashlib
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys

REPO = 'Vickiller-droid/boothy'
KEY = Path.home() / 'boothy-signing' / 'boothy-preview-owner.p12'


def keytool(args, password):
    env = {**os.environ, 'BOOTHY_OWNER_PASSWORD': password}
    return subprocess.run(['keytool', *args, '-keystore', str(KEY),
                           '-storepass:env', 'BOOTHY_OWNER_PASSWORD'],
                          env=env, check=True, capture_output=True).stdout


def certificate(password):
    der = keytool(['-exportcert', '-alias', 'boothy'], password)
    return hashlib.sha1(der).hexdigest(), hashlib.sha256(der).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['generate', 'configure'])
    parser.add_argument('--firebase', type=Path)
    args = parser.parse_args()
    if os.environ.get('CI') or not sys.stdin.isatty():
        sys.exit('Run interactively in your own private Codespace terminal.')
    os.umask(0o077)
    if args.action == 'generate':
        if KEY.exists():
            sys.exit('An owner key already exists. It has not been replaced.')
        KEY.parent.mkdir(mode=0o700, exist_ok=True)
        password = getpass.getpass('New keystore password (save it in your password manager): ')
        if len(password) < 12:
            sys.exit('Use at least 12 characters.')
        if password != getpass.getpass('Repeat password: '):
            sys.exit('Passwords did not match. No key created.')
        keytool(['-genkeypair', '-alias', 'boothy', '-keyalg', 'RSA', '-keysize', '3072',
                 '-validity', '10000', '-storetype', 'PKCS12',
                 '-dname', 'CN=Boothy Preview Owner', '-keypass:env', 'BOOTHY_OWNER_PASSWORD'], password)
        KEY.chmod(0o600)
        sha1, sha256 = certificate(password)
        public = KEY.with_suffix('.fingerprints.txt')
        public.write_text(f'Package: dev.boothy.preview\nSHA-1: {sha1}\nSHA-256: {sha256}\n')
        print(f'Private keystore created: {KEY}')
        print(f'Public certificate details: {public}\nSHA-1: {sha1}\nSHA-256: {sha256}')
        print('Download the .p12 to secure storage outside this Codespace; save its password separately.')
        print('Register dev.boothy.preview in Firebase with these fingerprints, then download its config.')
        return
    if not KEY.is_file() or not args.firebase or not args.firebase.is_file():
        sys.exit('Retained owner key and --firebase config file are required.')
    password = getpass.getpass('Existing keystore password: ')
    sha1, sha256 = certificate(password)
    config = json.loads(args.firebase.read_text())
    verify = runpy.run_path(str(Path(__file__).with_name('verify-boothy-firebase.py')))['verify']
    verify(config, 'Signer #1 certificate SHA-1 digest: ' + sha1, 'dev.boothy.preview')
    subprocess.run(['gh', 'auth', 'status'], check=True, capture_output=True)
    if input('Have you saved the .p12 outside this Codespace and its password separately? Type BACKED UP: ') != 'BACKED UP':
        sys.exit('Stopped. No repository secrets changed.')
    values = {
        'BOOTHY_PREVIEW_SIGNING_KEYSTORE_BASE64': base64.b64encode(KEY.read_bytes()),
        'BOOTHY_PREVIEW_SIGNING_STORE_PASSWORD': password.encode(),
        'BOOTHY_PREVIEW_SIGNING_CERT_SHA256': sha256.encode(),
        'BOOTHY_PREVIEW_FIREBASE_CONFIG_JSON': args.firebase.read_bytes(),
    }
    for name, value in values.items():
        subprocess.run(['gh', 'secret', 'set', name, '--repo', REPO],
                       input=value, check=True, capture_output=True)
        print('Configured ' + name)
    print('Preview secrets configured. Original pilot signing settings were not changed.')


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError):
        sys.exit('Setup stopped. Check your key password, matching Firebase config and GitHub secret permissions. No private values were printed. Configuration may be partial; rerun configure with the SAME key after fixing the issue.')
