"""試作の描画結果を tests/fixtures/prototype.json に書き出す（TypeScript 版との一致確認用）。
使い方: python3 tools/prototype/make_fixture.py
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import render as R

faces = R.orient(R.dodeca())
views = {'top': dict(tilt_deg=-8, yaw_deg=0, dist=12), 'persp': dict(tilt_deg=55, yaw_deg=-4, dist=15)}
out = {}
for name, v in views.items():
    cam = R.Camera(v['tilt_deg'], v['yaw_deg'], dist=v['dist'], scale=1.12)
    vis = [i for i, f in enumerate(faces) if cam.visible(f)]
    stickers = {}
    for i in vis:
        st, _ = R.face_stickers(faces[i])
        for k, poly in st.items():
            stickers[f'{i}:{k}'] = [[round(c, 4) for c in cam.proj(p)] for p in poly]
    out[name] = {'visible': vis, 'stickers': stickers}
path = os.path.join(os.path.dirname(__file__), '..', '..', 'tests', 'fixtures', 'prototype.json')
json.dump(out, open(path, 'w'))
print('wrote', path)
