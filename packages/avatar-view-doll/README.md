# avatar-view-doll（3頭身の人形アバター試作）

- `3頭身の人形アバター_試作.html`: 1ファイルで開ける試作。3案を並べ、表情、しぐさ、状態、口の動きをボタンで試せる。`?variant=felt|clay|knit`、`?framing=bust`。
- `avatar-view-doll.js`: 部品本体（ESM、three.js 同梱、約0.6MB）。
- 形: `createDollAvatarView(container, { variant, appearance, name, framing, motion })` が avatar-view / avatar-view-vrm と同じ `setState / setExpression / playGesture / speak / setViseme / stopSpeaking / dispose` を返す。WebGLなしは例外。`debug.snapshot()` と `debug.step(dt)` あり。
- 素材: 外部のモデルや画像は使わず、形も模様もコードで作る。依存は three.js（MIT）だけ。
- 3案: felt（フェルト人形、2.75頭身）、clay（ねんどトイ、2.6頭身）、knit（まるいニット、2.3頭身）。
- 設計の根拠: 赤ちゃん図式（大きな頭、丸い顔、高い額、大きな目、小さな鼻と口）は大人のかわいさ評価と世話をしたい気持ちを高める（Glocker ほか 2009, https://pmc.ncbi.nlm.nih.gov/articles/PMC3260535 ）。3〜6歳の子どもも同じ特徴を好む（Borgi ほか 2014, https://www.frontiersin.org/articles/10.3389/fpsyg.2014.00411/pdf ）。今回は検索で所在を確かめただけで本文は読み直しておらず、内容は既知の理解による。色と質感（淡い暖色、やわらかい素材感）の根拠は未調査。
- レビュー v1（2026-12-26 12:21）: 軸G フェルト4.5、ねんど4.5、ニット4.0。見た目4.0、動き3.5。反映済み: 話すときの口を大きく、悲しみに涙とうつむき、怒りにふくれたほおと怒りマーク、ニット帽を上げる、motion.energy と motion.tempo。未反映: 本体の4体の描き分け（髪型、服、小物）、視線、スマホ幅と1体表示のコマ数の確認。
- speak は本体と同じ `speak({ text, analyser, durationMs })` を受ける。analyser があれば音の大きさで口の開きを変える（実際の声では未確認）。
- 未確認: 本体（PR 1）への組み込み、appearance の色の受け取り方の本体スキーマとの照合、実機での表示、音声との口の同期（setViseme は対応、speak は文字からの簡易な口の動き）。
- キャラの描き分け（12:40追加）: appearance.style の skin、hair.color、hair.shape（bob/short/long/ponytail/buzz/balding）、eyes.color、outfit.kind/type（apron、jacketやlabcoatなどの上着、hoodie）、outfit.color/inner/accent、accessory（glasses、bandana、hairclip）を読む。`?cast` で本体の4人を人形で表示（8_本体の4人.jpg）。`background: false` で背景を透明にする。
- 12:38追加: レビュー v2（軸G 4.5、見た目4.25、動き3.75）の指摘を反映。バンダナに水玉と結び目、怒りマークを大きく、style.build（slim/sturdy）と age（elder は背を丸めて低く）で体型に差、motion.expressiveness で表情と口の大きさを性格から受け取る。フェルト人形は手本の絵（tool-research/doll/人形_女性_基準.png）に寄せて、前髪をひとかたまりに、まゆを細く、ほおを大きく、口を珊瑚色にした。
- 声での口の動き: 音を鳴らした analyser を渡すと口が開き（開き0.19）、音を止めると閉じる（0.0003）ことを自動試験で確認。本体の実際の声（mofu）では未確認。
- 12:36追加: スマホ幅（iPhone 14 相当の画面）で、横にはみ出さず、人形は横スワイプで切り替え、ボタンの高さは44px以上、タップで表情と口が動くことを自動操作で確認。1体表示はGPUなしで毎秒33コマ。実機のiPhoneでは未確認。
- 12:35追加: レビュー v3（見た目4.5、幅広さ4.5、動きは3.75のまま）の残り2点を反映。スマホ幅では人形を画面上部に固定してボタンを押しても隠れない。上着のキャラのズボンは inner の色にして裾との境目を出した。
- 12:53追加: 本人の感想（人形はダサい、日本のアニメらしく）を受けて variant: 'anime' を追加。2段の影（MeshToonMaterial）、輪郭線（裏面を少し大きく描く）、白目とひとみと上まつげのある目、とがった前髪の束。画像は「アニメ調の案_明るい店員.jpg」（左が以前の人形）。前髪の束はまだ粗く、リポジトリには未反映。`?cast&variant=anime` で4人とも見られる。
- 13:10ごろ追加: 本人が気に入った絵柄B（ほのぼの家庭漫画風、手本は tool-research/anime-style/B_*.png）を立体にした variant: 'manga'。お団子髪、水色の帽子、生成りのセーター、オレンジのエプロン、紺のひだスカート、白い靴下と黒い靴。黒いペンの線（太さに強弱、outline.js の vary）、マーカーのむらと斜線の模様（色に掛ける1枚のテクスチャ、肌には掛けない）。しぐさに walk を追加。画像「漫画風B_立体.jpg」、動画「漫画風B_立体_動き.mp4」（歩く、手を振る、話す、8.5秒）。`?variant=manga` で開ける。
- 13:15ごろ追加: 本人の「画風が古臭い、もう少し現代に」を受け、manga 案から斜線、マーカーのむら、荒いペン線を外した（opts.marker を付けたときだけ残る）。細く均一な線、境目のきれいな2段の影、丸い房の前髪、頭の横の丸いお団子とつや、大きめの目に白い光2つ。画像「すっきり線_立体.jpg」、動画「すっきり線_立体_動き.mp4」。
