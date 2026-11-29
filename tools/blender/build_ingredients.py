# -----------------------------------------------------------------------------
# 食材の3Dモデルを Blender で作り、質感を焼き込んで public/models/ingredients/*.glb に書き出す。
#
# 使い方（tools/blender/build-models.bat が呼ぶ）：
#   blender -b --factory-startup --python build_ingredients.py -- <出力フォルダ> [食材ID ...]
# 食材IDを省略すると全部作る。寸法はゲーム内の実寸（m）。
# -----------------------------------------------------------------------------
import bpy
import math
import os
import random
import sys
import tempfile
import time
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *  # noqa: E402,F401,F403
import models  # noqa: E402


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = os.path.abspath(argv[0] if argv else os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'models', 'ingredients'))
    only = argv[1:]
    os.makedirs(out_dir, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='ingredients_')
    ids = only or list(models.MODELS.keys())
    ok, ng = [], []
    for ident in ids:
        t0 = time.time()
        try:
            reset_scene()
            random.seed(hash(ident) & 0xffff)
            spec = models.MODELS[ident]
            ob = spec['build']()
            decimate(ob, spec.get('maxTris', 5000))
            unwrap(ob)
            bake_and_replace(ob, ident, tmp, spec.get('tex', 512))
            bottom_center(ob)
            ob.name = ident
            export_glb(ob, os.path.join(out_dir, f'{ident}.glb'))
            ok.append(ident)
            print(f'[OK] {ident}: {tri_count(ob)} tris, {time.time() - t0:.1f}s', flush=True)
        except Exception as e:  # 1つ失敗しても残りは作る
            import traceback
            traceback.print_exc()
            ng.append(ident)
            print(f'[NG] {ident}: {e}', flush=True)
    # ゲームが読み込む一覧（フォルダにある .glb すべて）
    import json
    have = sorted(f[:-4] for f in os.listdir(out_dir) if f.endswith('.glb'))
    with open(os.path.join(out_dir, 'manifest.json'), 'w', encoding='utf-8') as fp:
        json.dump({'models': have}, fp, ensure_ascii=False, indent=1)
    print(f'RESULT ok={len(ok)} ng={ng}', flush=True)


main()
