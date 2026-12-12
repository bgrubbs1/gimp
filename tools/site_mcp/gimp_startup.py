"""Prepare the site's GIMP profile. Usage: python3 gimp_startup.py"""
import json
import os
from pathlib import Path
import re
import shutil

profile = Path(os.environ['GIMP3_DIRECTORY'])
plugin = profile / 'plug-ins/gimp-mcp-plugin/gimp-mcp-plugin.py'
plugin.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile('/opt/creative/upstream/gimp-mcp-plugin.py', plugin)
plugin.chmod(0o755)

# This pinned AppImage is updated by rebuilding the container. Its HTTP update
# check lacks a GIO backend and otherwise opens an error dialog on startup.
# Preserve the rest of the user's profile, including their Welcome preference.
gimprc = profile / 'gimprc'
original = gimprc.read_text() if gimprc.exists() else ''
configured, count = re.subn(
    r'(?m)^([ \t]*\(check-updates[ \t]+)(?:yes|no)([ \t]*\))',
    r'\g<1>no\2', original)
if not count:
    configured += ('' if not configured or configured.endswith('\n') else '\n')
    configured += '(check-updates no)\n'
if configured != original:
    temp = gimprc.with_suffix('.tmp')
    temp.write_text(configured)
    os.replace(temp, gimprc)

settings = profile / 'gimp-mcp.json'
data = json.loads(settings.read_text()) if settings.exists() else {}
data.update(autostart=True, port=9877)
temp = settings.with_suffix('.tmp')
temp.write_text(json.dumps(data) + '\n')
os.replace(temp, settings)
