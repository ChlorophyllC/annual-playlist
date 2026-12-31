"""Create a static-only publish artifact; never publish server or credentials."""
from pathlib import Path
import re
import shutil
root = Path(__file__).resolve().parent.parent
out = root / 'dist'
out.mkdir(exist_ok=True)
files = ['index.html','app.css','creation.css','creation.js','drawing.js','psd.js','poster.css','layout.js','issue.js','chroma.js','motion.js','poster.js','view.js','assets.js','themes.js','albums.js','sorting.js','design.js','app.js','export.js','text-export.js','manual.js','project.js','sample-playlist.json','LEGAL.md','LICENSE','README.md']
for name in files:
    shutil.copyfile(root / name, out / name)
# Publish registered theme files only, never stray contributor files.
for name in re.findall(r'(?:src|href)="(themes/[a-z0-9/-]+\.(?:json|js|css))(?=[?"])', (root / 'index.html').read_text()):
    (out / name).parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / name, out / name)
materials = root / 'materials'
if materials.is_dir():
    shutil.copytree(materials, out / 'materials', dirs_exist_ok=True)
(out / '.nojekyll').touch()
print('Static Pages artifact:', out)
