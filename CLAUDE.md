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
- 公開は GitHub Pages（Netlify ではない）。リポジトリ https://github.com/In-on/hirameki-ryouri （公開、main ブランチ）。公開URL https://in-on.github.io/hirameki-ryouri/ 。main に push すると `.github/workflows/deploy.yml` が自動でビルド・公開する（約30秒）。push はユーザーに確認してから。コミットの作者は In-on / In-on@users.noreply.github.com（このリポジトリだけの設定）。gh コマンドは未インストールなので、GitHub の画面操作はアプリ内ブラウザ（ログイン済み）で行う。

## 開発の段階（ユーザー指定の順番。一度に全部やらない）
| 段階 | 内容 | 状態 |
|---|---|---|
| 1 | キッチン空間・移動・カメラ・基本操作 | 完了 |
| 2 | 食材の3Dモデル・冷蔵庫から取り出す・持ち運び・置く | 完了 |
| 3 | 包丁・まな板・切断（輪切り・みじん切り・乱切り・千切り・スライス・一口大）。切った部分は別オブジェクトになること | 完了 |
| 4 | フライパン・鍋・火力・加熱・調理状態（生→加熱中→焼き上がり/茹で上がり/揚げ上がり/焦げ/加熱不足）を色・質感・形に反映 | 完了 |
| 5 | 調味料・分量設定（g/ml）・混ぜる/炒める/煮込む。味覚データが分量で変わる | 完了 |
| 6 | 盛り付け・完成料理の3D表示・味覚分析（甘塩酸苦旨辛 0〜100 のグラフ、相性、濃さ、栄養、カロリー等。推定値と実測値を混同しない） | 完了（＋ダイニングで審査・採点） |
| 7 | 料理の保存（localStorage/IndexedDB）・図鑑・比較・別バージョン保存・実験 | 完了（＋レシピ記録・水道） |

**最初の目標フロー**（これが遊べる状態にするのが当面のゴール）：
歩く → 冷蔵庫を開ける → 鶏肉と玉ねぎを取り出す → 作業台に置く → 包丁を持つ → 玉ねぎを切る → フライパンに油 → 鶏肉と玉ねぎを入れる → 火を付けて炒める → 醤油と砂糖を追加 → 皿に盛り付け → 完成料理を3Dで観察 → 味覚分析を確認 → 保存。
（全7段階が完成。最後の「保存」まで通して遊べる。ここからは仕上げ・追加の要望に応じて）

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
- `cooking/Heating.js` 加熱の計算（推定値）。COOK（食材ごとの火が通る中心温度 done・生/加熱後の代表色・縮み・水分の減り）。heatItem：中心温度は厚さ L から時定数 τ=L²/(α·k)（α=1.4e-7、液体は k=14、フライパン k=10）。焼き色 brown は鍋肌130℃超で増え 1 以上で焦げ。cookState で item.state（raw/cooking/grilled/boiled/fried/burnt/undercooked）。applyCookLook で色（生→加熱後の色の比、切った物は最大3.2倍・丸ごとは1.35倍まで）・焼き色・ツヤ・縮み・重さ（水分減・揚げ油吸収）を反映（食材ごとに質感を複製）。ゲーム内の時間は SIM_SPEED=8 倍速。
- `cooking/Cookware.js` フライパン・鍋（コード製モデル）。IH の4口 kitchen.burners のうち b[3]=フライパン、b[0]=鍋。火力 0〜3（切・弱・中・強）、液体（oil=大さじ1 / deepOil=揚げ油500ml / water=1.5L）、鍋肌温度は目標温度へ時定数で近づく。食材を入れると温度が下がる。湯気・煙（Points）、IH の光の輪、ジュー/グツグツの音（Sfx.cookLoop）。切った食材は入れた時に鍋の中へ寄せ集める（_gather）。
- `ui/CookwareUI.js` フライパン・鍋の画面（火力ボタン、油・水、中の食材の中心温度・焼き色・状態）。数字キー0〜3で火力。
- `cooking/Taste.js` 第5段階。SEASONING（調味料の単位・小さじ1杯の重さ tsp・少々 pinch・たれの色）、g↔ml（小さじ=5ml）、amountLabel/spoonLabel。dishTaste(食材, 調味料, からみ率, 汁の重さ)：食材の味は重さで平均、調味料は全体に占める割合から 100×(1−e^(−割合/K)) で強さ、塩味は食塩相当量の割合（1.1%で約63）。cookedTaste：加熱で野菜は甘く・辛味が抜ける、肉は旨味、焼き色は旨味、焦げは苦味。
- `cooking/Cookware.js`（第5段階の追加）seasonings [{id,g}]、stir()（具を動かし焼き色をならす、混ぜるとからみ率↑）、autoStir（炒め続ける）、lid（ふた：温まりやすく蒸発しにくい）、沸騰で水が減る、simmer（煮込むほどしみる）。taste()＝具の味（水で煮る時は「具の重さ÷(具＋汁)」の分だけ調味料が入る）、soupTaste()＝汁の味。たれの色を具にからめる（item.glaze → Heating.applyCookLook）。
- `ui/SeasonUI.js` 調味料の分量画面（少々・小さじ1/2・小さじ1・大さじ1・大さじ2、±で調整、入れる前→後の味の変化）。調味料を持ってフライパン/鍋を狙うと開く（瓶は手に残る）。
- `cooking/KnifeMode.js` 包丁モード：包丁を持って「調理」（PC は C）→ 包丁が空中に出て、なぞる/マウスで動かし、タップ/クリック/スペースで切る。R・右クリック＝向き、M＝決まった切り方、Esc＝終わり。`cooking/MeshSlicer.js` 形を平面で2つに切る（三角形を分割、切り口を輪ごとに扇形でふさぐ、体積で重さを分ける）。切った物は ItemSystem.splitItem で別の FoodItem になる（cut.style='free'＝手切り）。InstancedMesh の切れ（みじん切りなど）は手では切れない。
- `cooking/Dish.js` 第6段階。お皿（plateModel、2倍表示）と完成料理 Dish（isDish。foods＝のった FoodItem、seasonings＝のったたれ・かけた調味料）。ItemSystem の stack に入るので持つ・置くは食材と同じ。addFood で具をお皿の上に並べる。dishTitle：具・調理法・味付けから料理名（例：鶏肉と玉ねぎの照り焼き）。
- `cooking/Analysis.js` analyzeDish（味のスコア・濃さ・相性 PAIRS・栄養（生の重さ基準＋揚げ油＋調味料）・火の通り）、judgeDish（味30・火の通り25・見た目15・相性15・栄養15＝100点、S/A/B/C/D、講評）。肉・魚介の生・加熱不足は大きく減点（食中毒の注意）。数値はすべて推定値と明記する。
- `ui/DishUI.js` 完成料理の画面：料理のまわりを回るカメラ（ドラッグ／ホイール／2本指）、審査（点数のカウントアップ・講評・内訳）、レーダーグラフ、濃さ、相性、栄養、火の通り。ダイニングテーブル（surface.judge）に置くと審査つきで開く。置いてある料理を「調べる」でも開く。
- `world/props/Dining.js` ダイニング：テーブル 2.0×1.0m（天板の面は judge）、椅子6脚、ラグ、サイドボード、ウォールナットの縦格子の壁、ペンダント照明3灯、絵、植物。
- `cooking/Recipe.js` 第7段階。料理中の操作を順に記録（logStep。取り出す・洗う・切る・入れる・火加減・調味料・混ぜる・ふた・盛り付け・お皿にのせる・仕上げにかける）。食材は uid で追い、包丁で分けた物は linkItems で元の食材の手順を引き継ぐ。フライパン・鍋は前の盛り付けからの区間（cw.sessionStart → dish.sessions）。recipeFor(dish) で完成料理のレシピ（手順の文の配列）。
- `data/DishBook.js` 図鑑の保存（IndexedDB 'hirameki-ryouri' / 'dishes'、使えなければ localStorage）。saveDish：写真（360px JPEG）・審査・味・分析・具（加熱の記録つき）・調味料・レシピ。同じ料理名なら version+1（別バージョン）。rebuildDish：保存した料理を組み立て直して、調味料の量を変えた時の味と点数を予想（実験）。
- `ui/BookUI.js` 料理図鑑（右上の本のボタン・B キー）：一覧、詳しく（写真・点数・講評・バージョン・作り方・材料と分量・レーダー・栄養・実験メモ）、比較（2品を並べ、レーダーを重ね、差を表に）、実験（スライダーで調味料の量を変えて予想、メモに残す）、削除。DishUI は審査すると自動で保存（写真は DishUI.capture）。
- `cooking/Sink.js` 水道：狙うと「水を出す／止める」、食材を持っていたら「洗う」（レシピに記録）。水の筒（揺れる）＋しぶき＋水の音（Sfx.cookLoop('water')）。シンクの下のキャビネットは槽が見えるようにくり抜いてある（Cabinetry.baseRun）。
- `audio/Sfx.js` 効果音を Web Audio で合成（音声ファイル無し）。`sfx('place')` などで鳴らす。音量は設定（music/sfx）。`audio/Music.js` BGM：カノン風の和音進行（D A Bm F#m G D G A）にオリジナルのメロディーをピアノ音で合成して演奏（倍音＋残響、1.2秒先まで予約、タブが裏だと停止）。「キッチンに入る」を押した時に開始。`ui/CutUI.js` 切り方を選ぶ画面（向かない切り方は理由付きで無効）。
- `ui/UI.js` HUD・設定・トースト。`ui/IngredientUI.js` 冷蔵庫の食材一覧（3Dサムネイル）・持っている食材カード・詳細パネル。

## 注意点・ハマりどころ
- 部屋：ROOM.z0 = -8.4 まで広げ、KITCHEN_Z0 = -4.2 より奥はダイニング（中心 z=-6.45）。KITCHEN_Z0 には以前の戸棚（左右の角の棚・背の高い収納）を戻し、裏はしっくいの壁、真ん中 1.7m（x=-0.85〜0.85）が通り道。通り道の梁の下に暖簾（`world/props/Noren.js`。藍染めに「閃」、Canvas で作る。くぐると揺れる。影は落とさない）。お皿置き場は右のカウンターの奥（kitchen.plateSpot）。
- 盛り付けの操作：お皿置き場で「取る」→ お皿を持ってフライパン・鍋を狙う＝盛り付け（たれも一緒）→ ダイニングテーブルに置く＝採点。食材や調味料を持って置いてあるお皿を狙う＝のせる・かける。
- 大きさ：食材は実物の FOOD_SCALE=2 倍で表示（IngredientModels。中に inner グループを入れて拡大。冷蔵庫の飾りは scale:1）。まな板 1.0×0.62m、包丁 KNIFE_SCALE=2、フライパン・鍋 COOKWARE_SCALE=2（innerR・bottomY はローカル値、ワールドでは ×S）。重さ・栄養・加熱は実物のまま（Heating.thickness は userData.scale で割る）。
- スマホ縦画面は視野角 72° 固定（横基準だと 100° になって視点が低く見える）。開始時に全画面＋横向きロック（Android）、iPhone は案内表示。
- IH コンロは大きめ（ガラス 1.12×0.74m、口は (±0.28, -0.16/+0.17)）。フライパンは口 b[3]、鍋は b[0] が元の場所。
- フライパン・鍋は「持つ」（F／スマホの持つ）で持ち上げられる（items.cwHeld。包丁とは同時に持てない）。中の具も一緒に動き（cw.object.attach、carryScale で大きさを保存）、持つと火は止まる。IH の口の近くに置くと空いた口にのり（cw.burner）、口の外では火が付かない。持ったまま置いてあるお皿を狙う＝盛り付け。フライパンは持ち手が自分の方を向く。リセットは cw.returnHome()。
- 右上のリセットボタン（確認あり）→ Game.resetCooking()：食材・お皿・鍋の中身を片付け、包丁・フライパン・鍋を元へ。図鑑は残る。
- 採点は厳しめ：生肉・加熱不足は −25 で上限30点、焦げは −12〜−42 で上限55点、具が1種類 −15・2種類 −5。S は 92点以上かつ「3種類以上・塩分0.75〜1.05%・焦げ/加熱不足なし・焼き色30〜80・相性あり」の時だけ。
- 包丁で自由に切った切れは、1つの FoodItem のまま形だけ分かれる（ItemSystem.replaceFreeCut。持つとまとめて持てる）。
- 炊飯器（`cooking/RiceCooker.js`）：水道の手前のカウンター（kitchen.riceCookerSpot）。米（生）を持って狙う＝入れる → 「使う」＝炊く（約40秒）→ お皿を持って狙う＝よそう／手ぶら＝取り出す。炊いたご飯は FoodItem('rice') で cook.rice=true、名前は「ご飯」、重さ×2.2（Heating の COOK.rice の loss をマイナスにして表現）。dishTitle は「〇〇とご飯」。
- 盛り付け（`ui/ArrangeUI.js`）：ダイニングテーブル（judge）にお皿を置くと「盛り付けをしますか？」→ はい＝お皿を上から見て具をドラッグ（切った1切れずつ。InstancedMesh はインスタンスごと、丸ごとの食材は全体）、何もない所をドラッグ＝回って見る、回す（R／ホイール）、元に戻す、完了して採点へ。動かした料理は dish.arranged＝見た目 +2。
- おかいもの（`world/Store.js`）：キッチンの出入口（kitchen.shopDoor、冷蔵庫と同じ奥の壁）に近づくと「おかいもの」ボタン → 暗転してコンビニ（別の THREE.Scene。初回だけ組み立て＆環境マップを焼く）。pipeline.setScene でシーンを切り替え、カメラ（手に持った物ごと）を移し、player.colliders を差し替える。店では調べる・持つは無効（買い物はまだ無い）。奥のスタッフ用ドアで「キッチンにもどる」。看板・札の文字は fakeText でぼかした読めない文字（実在の店名・商品名は使わない）。
- 加熱の操作：食材を持ってフライパン/鍋を狙う→入れる。フライパン/鍋（または中の食材）を狙って「調理」（PC は C かクリック）→火加減の画面。中の食材を「持つ」で取り出す。照準の優先順位は 食材・道具 ＞ フライパン・鍋 ＞ 面（InteractionSystem.refresh の rank）。
- 食材一覧の写真：`tools/blender/build_ingredients.py` が各食材を Cycles で描いて `public/images/ingredients/<id>.webp`（512px・背景透明・柔らかい影）に保存し、manifest.json の photos に載せる。`--no-photo` で写真を省略（速い）。写真が無い食材（調味料・米）は 3D モデルから実行時に画像を作る。全部作り直すと約8分。
- アイランドは island(..., Math.PI) で逆向き：木の作業台とまな板が冷蔵庫側（+z）、IH とオーブンはレンガの壁側。花瓶は撤去。プレイヤーは z≈1.2 あたりから -z を向いて切る。
- 冷蔵庫：扉を開けただけでは一覧を出さない。中（冷蔵庫の中）を調べると一覧。一覧は取り出しても閉じない。中身の飾り（Appliances.fridge の contents・扉ポケット）は扉が開いている時だけ表示。
- 食材は何個でも持てる（ItemSystem.stack、held は一番上）。手元には上から3個まで表示し、実寸より大きめ（0.21m 基準）に見せる。置くと実寸。
- 作業台・IHコンロの Inspectable は kind='surface'。照準判定では「面」より上に乗っている物（食材・包丁）を優先する（InteractionSystem.refresh）。持っている時は面を狙うと「置く」になる。
- 自動テストで切る：`game.items.pickUpTool(game.items.knife)` → 食材をまな板に置く → `game.cutting.start(item, 'mince')` → `game._frame()` を `game.cutting.busy` が false になるまで呼ぶ。
- 白っぽい食材（鶏肉・イカ・ニンニク・玉ねぎの断面）は照明で白飛びしやすい。アイランド上のスポットは 5〜5.5 に下げてある（以前は 18）。Blender 側の色も明るすぎない値（sRGB で #e8 程度まで）にする。CutModels の pieceMat は color 0xd0d0d0 で少し抑えている。
- Blender の .bat は ASCII だけで書く（UTF-8 の日本語を入れると cmd が行を壊す）。
- 切った後のモデル（CutModels）はまだコード製。Blender 製の見た目に合わせて色（CUT_PROFILES の skin/flesh）を調整するのが今後の課題。
- ブラウザのタブが裏にあると requestAnimationFrame が止まる。読み込み待ちはタイマー併用済み。自動テストではゲームループが止まるので `window.game._frame()` を手動で呼ぶと確認しやすい。
- 新しい静的な物は Batcher に追加。動く物（扉・食材）は個別メッシュにして、動いたら影の更新を要求する。
- スマホの描画負荷（medium）：キッチン約116ドローコール・約13万三角形・ライト10個、コンビニ約81・約5万。軽くするために medium は画素比 1.25・MSAA 2・ブルーム 1/4 解像度・extraSpots なし（スポット→点光源1つ）・角丸 roundSegments 1（Batcher.setRoundSegments）・コンビニの面光源2つ。加熱中の影の描き直しは 0.4 秒に1回。ライト（特に RectAreaLight）・三角形・透明物を増やしすぎない。
- 観葉植物（Decor.floorPlant(ctx,x,z,'fig'|'monstera')）：葉の質感は materials/plantTextures.js（Canvas で輪郭・葉脈・バンプ）。葉の板は輪郭の幅（figWidth/monsteraWidth）に合わせて細めてある（四角い板だと AO で白い四角が出る）。葉は影を落とさない（noShadow）。
- 切った具の並べ方は `cooking/Pile.js`（pileItem：frame＝お皿・鍋のローカル座標で、切れを低い山に並べる。傾いていても OK）。鍋に入れると鍋いっぱいに低く広げる（以前は切れを高く積んで器のような形になっていた）。混ぜる（stir）は瞬間移動ではなく stirT へなめらかに動かす。
- お皿の自動盛り付け：Dish.arrange()（addFood のたびに全体を並べ直す）。ご飯は片側、一番重いおかずは奥（ローカル +z）、ほかの具は手前に弧状に。お皿は光りすぎない陶器（roughness 0.62）。
- 盛る量：`ui/PortionUI.js`。plateFrom（フライパン・鍋→お皿）・addToDish（持った具→お皿）・炊飯器でよそう時に、具ごとに 0〜100% を選ぶ。一部だけ取る時は ItemSystem.splitPortion（形を複製して切れを分け合う。userData の循環参照に注意）。丸ごとの食材は入れる／入れない。
- フライパンをふる：持ったまま「調理」（PC は C）→ Cookware.toss()（具が宙を舞って返る＝混ぜたのと同じ効果）。持ち上げても、持ち上げた口から 1.35m 以内なら火にかかったまま（overStove）。取っ手にも当たり判定があるので、具でいっぱいでも取っ手を狙えば持てる。
- 審査が終わった料理は、審査画面を閉じるとテーブルから下げる（DishUI.close。保存がまだなら先に保存）。右上のリセットは「料理リセット」と文字付き。
- コンビニの温かい物は world/StoreFood.js（中華まん3種・フライドチキン・おでん鍋。InstancedMesh）。
- Unity 版（このフォルダの1つ上の Assets/ 等）は初期に作った別物で、現在は使っていない。触らない。
