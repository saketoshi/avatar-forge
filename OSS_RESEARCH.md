# OSS・先行研究候補リスト（2026-12-26）

優先度A=Phase 0でPoC、B=後続または設計比較、C=研究段階。実装採用は未決定。公開リポジトリの説明と開発者資料に基づく候補で、依存/モデルの再配布権・最新リリース・互換性・実機動作は実装担当が確認する。Star数を採用根拠にしない。

| 優先度 | 候補 | URL | 調査事項 |
|---|---|---|---|
| A | personality-insight | https://github.com/saketoshi/personality-insight | 上流契約、30特性、unknown、出力JSON |
| A | AIRI | https://github.com/moeru-ai/airi | Web/desktopの会話・身体・音声、adapterかforkか、Provider拡張 |
| A | chibi-runtime | https://github.com/simulacra-inc/chibi-runtime | WASM Worker、モデルキャッシュ、iOS、ローカル完結 |
| A | chibi-tts | https://github.com/simulacra-inc/chibi-tts | 24kHz、int4 3.1MB、日本語音質、音声追加学習の条件 |
| A | chibi-yomi | https://github.com/simulacra-inc/chibi-yomi | int4 6.8MB、日本語読み・アクセント、固有語 |
| A | chibi-asr | https://github.com/simulacra-inc/chibi-asr | マイク/VAD・認識精度・ストリーミング可否 |
| B | chibi-llm | https://github.com/simulacra-inc/chibi-llm | 小型キャラ会話、記憶・判断・長文の限界 |
| A | three-vrm | https://github.com/pixiv/three-vrm | Three.jsでVRM描画、表情・視線・リップシンク |
| A | VRM specification | https://github.com/vrm-c/vrm-specification | VRM 1.0、humanoid、表情、ライセンスメタデータ |
| A | Character Card V3 | https://github.com/kwaroran/character-card-spec-v3 | 会話キャラ互換、欠落情報、正本との差分 |
| B | TalkingHead | https://github.com/met4citizen/TalkingHead | 3Dリップシンク・表情、入力形式とchibiの接続可否 |
| B | Open-LLM-VTuber | https://github.com/Open-LLM-VTuber/Open-LLM-VTuber | 音声/Live2D、runtime比較 |
| B | AITuber OnAir | https://github.com/shinshin86/aituber-onair | 日本語会話・音声・アバターの組み込み比較 |
| B | SillyTavern | https://github.com/SillyTavern/SillyTavern | Character Card、会話設定・表情連携 |
| B | TRELLIS.2 | https://github.com/microsoft/TRELLIS.2 | 画像→3D、4Bモデル、公式READMEの24GB以上GPU要件、リグは別 |
| B | Hunyuan3D 2.1 | https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 | メッシュ/材質生成、モデル利用条件・VRAM比較 |
| B | MCP for Blender | https://github.com/ahujasid/mcp-for-blender | 3D編集・変換自動化、任意コード実行の隔離、リグは要検証 |
| B | Letta | https://github.com/letta-ai/letta | 永続Agent・メモリ管理、内省と履歴、状態の移植性 |
| C | Generative Agents | https://github.com/joonspk-research/generative_agents | 観察・記憶・内省・計画の研究実装 |
| C | AI Town | https://github.com/a16z-infra/ai-town | 複数Agentの生活・社会シミュレーション、MIT starter kit |

## chibiの採用判断

開発者の記事 https://nyosegawa.com/posts/chibi-tts-and-chibi-yomi/ （2026-12-19）、https://nyosegawa.com/posts/chibi-asr/ およびruntime READMEを参照。TTSとyomiは初回合計約10MBで、記事によればコード・重みApache-2.0。モデルを事前取得すれば音声処理に外部推論APIが不要となる。ASR/LLMのモデル条件は個別確認する。音声表現の豊かさ、専門語読み、モバイル互換、長文、発話取消、ネットワーク遮断後の挙動を測定。10–30秒録音からの声追加は学習工程を要し、推論のみとは違う。標準音声をまず利用する。

## 仕様・研究文献

- Agent Skills: https://agentskills.io/specification （親SKILLと段階的な参照）
- MCP: https://modelcontextprotocol.io/ （Tool実行、対応クライアントの能力確認）
- IPIP: https://ipip.ori.org/ / https://doi.org/10.1016/j.jrp.2014.05.003
- Generative Agents: https://arxiv.org/abs/2304.03442
- Character CardとVRMは互換出力の対象であり、人格・権限・記憶の共通仕様全体を代替しない。

## 調査記録テンプレート

各候補について `repo / checked_at / commit / release / license_code / license_weights / license_assets / dependencies / platforms / measured_latency / measured_memory / capabilities / gaps / security / decision / rationale` を記録する。実測なしは `not_tested` とする。OSS研究は紹介文で終わらせず、合成personaによる最小PoCで検証する。
