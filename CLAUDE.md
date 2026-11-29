# 閃き料理 — 引き継ぎメモ（Claude Code 向け）

このフォルダは、スマホ優先の一人称 3D 料理シミュレーター「閃き料理」の Web 版です。
Three.js + Vite。画像生成AI・有料API・外部アセットは使わず、テクスチャも3Dモデルもすべてコードで生成しています。
食材（調味料・米以外の24種）は **Blender のスクリプト**（`tools/blender/`）で形と質感を作り、`public/models/ingredients/*.glb` に書き出したものを使う（ユーザーの PC に Blender 5.3 あり）。
**まずこのファイルと README.md を読んでから作業してください。**

## ユーザーについて
- 日本語で会話する。説明・UI 文言・コードコメントは日本語。
- プログラミング初心者寄り。操作手順は具体的に（どのボタンを押すか）。
- 高画質・現実的な見た目を強く望んでいる（参考：濃いウォールナット材、白い天板、棚下LED、間接照明の折り上げ天井、テラコッタ床、緑の大理石アイランドの夜のキッチン）。
- 「ボタンが反応しない・食材が消える・カメラが動かない・スマホで操作できない」を嫌う。実装したら必ず動作確認すること。

## 起動・確認
- Node.js：PC にポータブル版 `%LOCALAPPDATA%\Programs\node-portable\node-v26.13.1-win-x64` を入れ、ユーザー PATH に登録済み（新しいターミナルなら `node` / `npm` が使える）。
- `start-game.bat` をダブルクリック → 開発サーバー起動＆ブラウザで開く（http://localhost:5173）。
- `npm run dev`（`--host` 付き）。同じ Wi-Fi のスマホから `http://<PCのIP>:5173`（以前は 192.168.0.12）。Wi-Fi が「パブリック」だとファイアウォールで弾かれることがある。
- `npm run build` が通ることを毎回確認。
- URL に `?quality=low|medium|high` で画質を強制できる。デバッグ用に `window.game` から全体にアクセスできる。
- 公開は GitHub Pages（Netlify ではない）。`.github/workflows/deploy.yml` 済み。まだリポジトリ作成・push はしていない（ユーザーの GitHub アカウントが必要、push 前に確認を取ること）。

## 開発の段階（ユーザー指定の順番。一度に全部やらない）
| 段階 | 内容 | 状態 |
|---|---|---|
| 1 | キッチン空間・移動・カメラ・基本操作 | 完了 |
| 2 | 食材の3Dモデル・冷蔵庫から取り出す・持ち運び・置く | 完了 |
| 3 | 包丁・まな板・切断（輪切り・みじん切り・乱切り・千切り・スライス・一口大）。切った部分は別オブジェクトになること | 完了 |
| 4 | フライパン・鍋・火力・加熱・調理状態（生→加熱中→焼き上がり/茹で上がり/揚げ上がり/焦げ/加熱不足）を色・質感・形に反映 | **次はここ** |
| 5 | 調味料・分量設定（g/ml）・混ぜる/炒める/煮込む。味覚データが分量で変わる | 未着手 |
| 6 | 盛り付け・完成料理の3D表示・味覚分析（甘塩酸苦旨辛 0〜100 のグラフ、相性、濃さ、栄養、カロリー等。推定値と実測値を混同しない） | 未着手 |
| 7 | 料理の保存（localStorage/IndexedDB）・図鑑・比較・別バージョン保存・実験 | 未着手 |

**最初の目標フロー**（これが遊べる状態にするのが当面のゴール）：
歩く → 冷蔵庫を開ける → 鶏肉と玉ねぎを取り出す → 作業台に置く → 包丁を持つ → 玉ねぎを切る → フライパンに油 → 鶏肉と玉ねぎを入れる → 火を付けて炒める → 醤油と砂糖を追加 → 皿に盛り付け → 完成料理を3Dで観察 → 味覚分析を確認 → 保存。
（現在は「玉ねぎを切る」まで遊べる）

## 操作（現在）
- PC：WASD 移動、**マウスはドラッグで見回す（カーソルは常に表示。ポインターロックは使わない＝ユーザーの要望）**、Shift 走る、クリック/E＝使う（開ける・持つ・置くを状況で切替）、右クリック/Q＝置く、R＝詳しく、F＝持つ（包丁を持っていても食材を持ち上げる）、C＝調理（切る）。包丁を持ってまな板の上の食材をクリック＝切る。切り方画面は数字キー1〜6でも選べる。
- PC ではマウスカーソルの位置が照準（中央の点は出さない）。プロンプトはカーソルの下に表示。
- スマホ：左の仮想スティック（触れた位置に出る）、右側ドラッグで視点、ボタン「調べる/持つ/置く/調理」、「走る」トグル。照準は画面中央。

## 構成（src/）
- `core/Game.js` 全体の制御。読み込み→構築→毎フレーム。`_handleAction` が操作の振り分け（use/grab/place/inspect/cook）。モーダル表示中は操作停止。
- `core/Quality.js` 画質ティア（スマホ=medium, PC=high）、設定の保存。
- `render/RenderPipeline.js` ACES、MSAA、ブルーム、GTAO(high)、動的解像度、**影は autoUpdate=false**（動かした時に `requestShadowUpdate()` を呼ぶ）。
- `materials/textures.js` 木目・大理石・タイル・レンガ等を Canvas で PBR 生成（色/粗さ/法線）。`noise.js` はタイル可能ノイズ。
- `materials/Materials.js` 素材ライブラリ。**ワールド座標(m)のボックスUV**なので texSize＝テクスチャ1枚の実寸。
- `world/Batcher.js` 静的部品を素材ごとに結合（ドローコール削減）。`push(x,y,z,rotY)` でローカル座標系を積む。`toWorld/quatWorld`。
- `world/Kitchen.js` 部屋の寸法（ROOM, RECESS, WINDOW）、設備の配置、当たり判定（colliders）、**置ける面（surfaces）**、照明の配置情報。
- `world/props/*` キャビネット・アイランド（IH・オーブン・木の作業台）・冷蔵庫・食器棚・調味料棚など。開閉できる扉は真鍮の取っ手（開けられる目印）。
- `world/Lighting.js` 棚下LED（RectAreaLight）・間接照明・スポット。`world/Cityscape.js` 窓の外の3D夜景（高層階想定、Fog で遠近感）。
- `player/PlayerController.js` 一人称移動、円 vs AABB の当たり判定。
- `input/Input.js` キーボード/マウス/タッチ。
- `interaction/Interactable.js` 調べられる物の基底、`HingedDoor`（**基準回転 × ローカル軸回転のクォータニオン**で開閉。Euler を直接書き換えると壁向きの扉が逆に開くバグになる）。
- `interaction/InteractionSystem.js` 照準からのレイキャスト。`add/remove/refresh`。
- `data/ingredients.js` 食材34種（重さ、100gあたり栄養=推定値、味0〜100、食感、香り、状態）。
- `ingredients/IngredientModels.js` 食材の3Dモデル。起動時に `preloadIngredientModels` が `public/models/ingredients/manifest.json` にある .glb を読み込み、`createIngredientModel` はそれを複製して使う（形・質感は共有。`geometry.userData.shared` なので切った時も dispose しない）。.glb が無い食材（調味料・米）はコード製モデル（BUILDERS）。原点は接地面中心・実寸。
- `tools/blender/` Blender で食材モデルを作る。`models.py` が食材ごとの形と手続き的な質感（ノード）、`lib.py` が共通の道具（回転体・管・凸凹・質感ノード・焼き込み・書き出し）、`build_ingredients.py` が実行役（5000三角形を超えたら自動で減らす → UV展開 → 色/粗さ/法線を 512px に焼き込み → JPEG 入り .glb → manifest.json 更新）。作り直しは `tools/blender/build-models.bat`（引数で食材IDを指定すればその食材だけ）。Blender 内の座標は Z が上・長い物は X 方向・単位 m。
- `ingredients/ItemSystem.js` FoodItem（uid, ingredient, weight, state, object, surface, cut{style,name,pieceCount,estCount,weights}）、持つ/置く/戻す/捨てる、置き場所の判定と目印。食材（held）と包丁（tool）は同時に持てる（包丁=右手、食材=左手）。`replaceObject` で見た目を差し替え。**第4段階の加熱は FoodItem.state と cut（切れの大きさ・数）を使う想定**。
- `cooking/CutProfiles.js` 切り方6種（CUTS）と、食材ごとの切った時の形・色（CUT_PROFILES：kind=round/long/hollow/slab/leaf/small、寸法、皮/断面の色、可食部 edible）。切り直しの可否（RECUT）。卵・米・パスタ・調味料は切れない。
- `cooking/CutModels.js` 切った後のモデル生成。頂点カラーで皮/断面/層を塗る。輪切り・スライス・千切り・みじん切りは InstancedMesh（1インスタンス＝1切れ）、一口大・乱切りは1切れ＝1 Mesh。千切り・みじん切りは表示数に上限あり（estCount＝推定の実際の切れ数、pieceCount＝表示している数）。
- `cooking/Tools.js` まな板（置ける面「まな板」、surface.board=true）と包丁（Knife：layFlat/holdPose）。
- `cooking/Cutting.js` 切る流れ：request→切り方画面→包丁がまな板の上でトントン（約1.5秒、その間は操作停止）→差し替え。初回は可食部だけ残る（重さが減る）。
- `audio/Sfx.js` 効果音を Web Audio で合成（音声ファイル無し）。`ui/CutUI.js` 切り方を選ぶ画面（向かない切り方は理由付きで無効）。
- `ui/UI.js` HUD・設定・トースト。`ui/IngredientUI.js` 冷蔵庫の食材一覧（3Dサムネイル）・持っている食材カード・詳細パネル。

## 注意点・ハマりどころ
- 作業台・IHコンロの Inspectable は kind='surface'。照準判定では「面」より上に乗っている物（食材・包丁）を優先する（InteractionSystem.refresh）。持っている時は面を狙うと「置く」になる。
- 自動テストで切る：`game.items.pickUpTool(game.items.knife)` → 食材をまな板に置く → `game.cutting.start(item, 'mince')` → `game._frame()` を `game.cutting.busy` が false になるまで呼ぶ。
- 白っぽい食材（鶏肉・イカ・ニンニク・玉ねぎの断面）は照明で白飛びしやすい。アイランド上のスポットは 5〜5.5 に下げてある（以前は 18）。Blender 側の色も明るすぎない値（sRGB で #e8 程度まで）にする。CutModels の pieceMat は color 0xd0d0d0 で少し抑えている。
- Blender の .bat は ASCII だけで書く（UTF-8 の日本語を入れると cmd が行を壊す）。
- 切った後のモデル（CutModels）はまだコード製。Blender 製の見た目に合わせて色（CUT_PROFILES の skin/flesh）を調整するのが今後の課題。
- ブラウザのタブが裏にあると requestAnimationFrame が止まる。読み込み待ちはタイマー併用済み。自動テストではゲームループが止まるので `window.game._frame()` を手動で呼ぶと確認しやすい。
- 新しい静的な物は Batcher に追加。動く物（扉・食材）は個別メッシュにして、動いたら影の更新を要求する。
- スマホの描画負荷：medium で約50ドローコール・約18万三角形。三角形・ライト・透明物を増やしすぎない。
- Unity 版（このフォルダの1つ上の Assets/ 等）は初期に作った別物で、現在は使っていない。触らない。
