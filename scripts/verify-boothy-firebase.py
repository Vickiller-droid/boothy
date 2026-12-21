"""Validate connected release config without logging credentials."""
import json
import re
import sys
from pathlib import Path


def verify(config, certificate_text):
    if config.get('project_info', {}).get('project_id') != 'boothy-513507':
        raise ValueError('Firebase project must be boothy-513507')
    clients = [c for c in config.get('client', []) if c.get('client_info', {}).get('android_client_info', {}).get('package_name') == 'dev.boothy.app']
    if len(clients) != 1:
        raise ValueError('Expected one dev.boothy.app Firebase client')
    client = clients[0]
    if not client.get('client_info', {}).get('mobilesdk_app_id') or not any(k.get('current_key') for k in client.get('api_key', [])):
        raise ValueError('Firebase app ID or API key is missing')
    oauth = client.get('oauth_client', [])
    if not any(c.get('client_type') == 3 and c.get('client_id') for c in oauth):
        raise ValueError('Google web OAuth client is missing')
    found = re.findall(r'^Signer #\d+ certificate SHA-1 digest:\s*([0-9a-fA-F:]+)\s*$', certificate_text, re.M)
    if len(found) != 1:
        raise ValueError('Expected one verified APK signer')
    fingerprint = found[0].replace(':', '').lower()
    if not re.fullmatch(r'[0-9a-f]{40}', fingerprint):
        raise ValueError('Invalid APK SHA-1')
    if not any(c.get('client_type') == 1 and c.get('client_id') and c.get('android_info', {}).get('package_name') == 'dev.boothy.app' and c.get('android_info', {}).get('certificate_hash', '').replace(':', '').lower() == fingerprint for c in oauth):
        raise ValueError('APK signer is not registered in Firebase Android OAuth config; add its SHA-1 and download updated config')


if __name__ == '__main__':
    try:
        verify(json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]).read_text())
    except (ValueError, KeyError, OSError, IndexError):
        sys.exit('Connected build config verification failed: check project, package, required fields and signer OAuth registration. No installer approved.')
    print('Firebase project, package, Google OAuth and APK certificate match')
