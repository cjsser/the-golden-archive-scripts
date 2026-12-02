"""Use metallic/roughness glTF materials supported by the existing surface shader."""
from pathlib import Path
from glb_tools import read_glb, write_glb
BASE=Path(__file__).resolve().parent.parent/'public/motion'
for folder in ['neutral-v2/lionel-messi', 'museum-v3/lionel-messi']:
    for path in (BASE/folder).glob('*.glb'):
        doc,blob=read_glb(path)
        changed=False
        for material in doc.get('materials',[]):
            extensions=material.get('extensions',{})
            if 'KHR_materials_specular' in extensions:
                del extensions['KHR_materials_specular']; changed=True
            if not extensions: material.pop('extensions',None)
        if changed:
            for key in ['extensionsUsed','extensionsRequired']:
                if key in doc:
                    doc[key]=[x for x in doc[key] if x!='KHR_materials_specular']
                    if not doc[key]:doc.pop(key)
            write_glb(path,doc,blob)
            print(path.name,folder)
