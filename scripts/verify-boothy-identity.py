"""Check the installed identity from the compiled APK manifest."""
import os
import re
import subprocess
import sys
from pathlib import Path


def verify(badging, package, release=False, release_branding=False):
    identities = {'dev.boothy.app': ('Boothy Pilot', 7),
                  'dev.boothy.preview': ('Boothy Preview', 8)}
    if package not in identities:
        raise ValueError('Unknown Boothy app identity')
    label, minimum_version = identities[package]
    if release_branding and package == 'dev.boothy.preview':
        label = 'Boothy'
    found = re.search(r"^package: name='([^']+)' versionCode='(\d+)'", badging, re.M)
    if not found or found[1] != package or int(found[2]) < minimum_version:
        raise ValueError('APK package or version does not match requested identity')
    if f"application-label:'{label}'" not in badging.splitlines():
        raise ValueError('APK launcher label does not identify the correct installation')
    if release and 'application-debuggable' in badging:
        raise ValueError('A debug APK cannot be distributed as a release')


if __name__ == '__main__':
    try:
        aapt = Path(os.environ['ANDROID_HOME']) / 'build-tools/35.0.0/aapt'
        result = subprocess.run([str(aapt), 'dump', 'badging', sys.argv[1]],
                                check=True, capture_output=True, text=True)
        flags = sys.argv[3:]
        verify(result.stdout, sys.argv[2], '--release' in flags,
               '--release-branding' in flags)
    except (ValueError, KeyError, IndexError, OSError, subprocess.CalledProcessError):
        sys.exit('APK identity verification failed. No installer approved.')
    print('Compiled APK identity and launcher label verified')
