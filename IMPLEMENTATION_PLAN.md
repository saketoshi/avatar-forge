# Avatar Forge — 開発計画・実装担当への指示書

- Version: 0.1 / 2026-12-26
- Status: 設計提案・未実装。実装担当が調査・検証後にADRで採否を決める。
- 推奨公開リポジトリ: `saketoshi/avatar-forge`（名称は仮決定）
- 上流: https://github.com/saketoshi/personality-insight

## 1. 目的と非目的

ユーザーが普段利用するAIで得た性格分析を入力に、キャラクターの設定・画像・身体・音声・実行可能なアバターAgentを生成し、異なる実行環境へ持ち運ぶOSS基盤を構築する。最初の価値は「AIから見た自分をキャラクターとして具現化し、会話できること」。将来は同じ初期人格から分岐したAgentが経験・内省・他者との交流により変化することを検証する。

人格抽出、創作、実行、成長を分離する。IPIP-NEO-120の分類は人格の一部であり、会話からの推定は心理検査ではない。外見・声を性格から科学的に導けるとは主張しない。本人の完全な複製、意識の再現、臨床診断、他者の無断プロファイリング、代理権限の自動取得は対象外。現段階では社会シミュレーションの全面実装も対象外。

## 2. 設計原則

1. **Skill-first / MCP-optional:** 利用者のAIに履歴アクセスがある場合、抽出はそのAI内で行う。親SKILLは手順・成果物・判断基準を定義する。MCPは画像・音声・3D・保管等の実行機能を提供する。子SKILLの自動呼び出しは全クライアントで保証されないため、親SKILLからの相対参照・明示ロード・単一ファイル配布を考慮する。
2. **Portable:** 人格と実行環境を分離し、バージョン付きJSON、標準アセット、アダプターで交換する。特定LLMや画像生成サービスへの依存をコアに持ち込まない。
3. **Local-first:** 初期デモはブラウザ中心。音声はchibiシリーズのローカル実行を優先して検証する。LLMは選択式（モック・外部API・ローカル）。完全オフラインはモデル等の事前取得後にのみ主張できる。
4. **Provenance:** 観察・本人の自己申告・推定・創作を区別する。不明を勝手に補わない。人格の創作的補完は明示して承認を得る。
5. **Security:** 生成されるAgentは本人そのものではなく、権限を持たない状態が既定。外部行動と人格表現を独立させる。外部操作には明示委任と実行時のポリシー検証を要求する。
6. **Reuse first:** 候補OSSの小規模PoCを比較し、同等機能の再実装を避ける。コードとモデル、アセットの利用条件を別々に確認する。

## 3. 想定アーキテクチャ

```mermaid
flowchart TD
  A[ユーザーのAI内の会話履歴] --> B[personality-insight / 抽出SKILL]
  B --> C[観察・推定のPersona Profile]
  C --> D[avatar-builder 親SKILL]
  D --> E[創作設定・本人確認]
  E --> F[アバターパッケージ]
  D --> G[生成Tool / 任意MCP]
  G --> F
  F --> H[Web Viewer / Agent Runtime]
  H --> I[経験・内省・状態の更新]
  I --> H
  F --> J[別のRuntimeへのExport]
```

親SKILLは能力を検出する。画像生成Toolがなければプロンプトと設定画の指示書を出す。3D生成がなければ既存の権利確認済みVRMを選択するか未生成とする。MCPなし・GPUなしでもテキスト対話Agentのパッケージ生成までは完走できるようにする。実行環境とアセットがない場合は「実行できた」と報告しない。

### 3.1 構成と責務

| Layer | 責務 | 初期実装 |
|---|---|---|
| Extraction | 性格・価値観・思考・言語表現・興味の抽出 | 上流SKILL連携、合成fixture |
| Authoring | 創作設定、確認、素材生成指示、Agent定義 | 親SKILL、テンプレート |
| Format | Schema、manifest、資産参照、版管理 | JSON Schema + validator |
| Generation | 画像、声、モデル、骨格 | Provider interface、既存Tool、後続MCP |
| Runtime | 対話、状態、表情、音声、記憶 | 小さなWebデモ、CLI |
| Evolution | 経験からの変化、分岐、再現性 | Phase 5以降 |

### 3.2 リポジトリ案（実装担当が調整可）

```text
avatar-forge/
  README.md / README.ja.md
  docs/{IMPLEMENTATION_PLAN.md,OSS_RESEARCH.md,adr/}
  skills/avatar-builder/{SKILL.md,references/}
  skills/{values-insight,cognitive-insight,expression-insight,avatar-designer,avatar-agent-builder}/
  schemas/{manifest,persona,appearance,voice,agent,state,event}.schema.json
  packages/{core,validator,compiler,adapters}/
  apps/{web,cli}/
  mcp-server/                         # Phase 3以降
  runtime/{memory,cognition,evolution}/ # Phase 5以降
  examples/synthetic-avatar/
  tests/{contract,integration,security,evaluation}/
```

上流personality-insightは独立運用。コピーによる乖離を避けるため、互換バージョンと入力契約を固定し、更新時にfixtureによる回帰確認を行う。自動DL・submodule・vendoringの選択はADRで決める。SKILL単体の利用者にGit操作を必須としない。

## 4. 共通フォーマット案（最優先の成果物）

Avatar PackageはディレクトリまたはZIP。初版ではJSON Schema 2020-12を候補に採用。例:

```text
my-avatar/
  manifest.json
  persona.json                 # 実行に必要な人格表現（公開用に最小化）
  appearance.json              # 創作設定・配色・スタイル
  voice.json                   # provider・voice ID・利用許諾（生録音なし）
  agent.yaml                   # 行動規則・実行モデル・ツール許可設定
  assets/portrait.webp
  assets/avatar.vrm            # optional
  generated/system-prompt.md
  generated/character-card.json # optional
  generated/run.mjs            # optional、承認後に実行
```

private領域は別パッケージ: `evidence.json`, `memory.json`, `state.json`, `events.jsonl`, 音声録音等。公開用Exportに混入しない。生ログ・秘密情報・認証トークン・個人を識別する証拠は原則保持しない。Exportはユーザーが対象を明示承認する。

`manifest.json` の要件: schema_version, package_id, avatar_id, revision, created_at, generator_version, upstream_version, locale, asset entries (relative path, MIME, size, SHA-256, source/license/rights), required/optional capabilities, visibility。パス traversal、ZIP bomb、外部URIの自動取得を禁止/制限する。

`persona.json` の要件: character_name, fictional_or_derived, personality（上流の5因子30特性・unknown・evidence_level保持）, values, cognition, expression, interests, goals, boundaries, source_scope, field provenance, consent status。各主張に `observed | self_reported | inferred | creative | unknown` と、必要に応じて根拠の非公開参照IDを付与する。推定の証拠水準は統計的確信度ではない。数値の心理的意味を創作しない。人格と知識・長期目標・一時的状態を別に扱う。

`agent.yaml`: モデル、会話テンプレート、知識・メモリ参照、利用可能なTool、権限・ネットワーク、予算、停止条件。デフォルトはツールなし、外部操作なし。生成プロンプトの内容で権限を拡大できない。

`state.json`: runtime_id, persona_revision, current_goals, temporary_affect（演出上の状態）, short_term_context, memory_refs, updated_at。`events.jsonl`: event_id, parent_revision, type, timestamp, source, delta, rationale, policy_version, model_version, result。初期パッケージはimmutableとし、分岐・更新・rollbackは別revisionとして扱う。

## 5. Agent生成とRuntime

親SKILLのフロー: 能力検出 → personality-insight出力読込（不足時は抽出） → 追加の人格要素を抽出 → 未観測領域の明示 → 創作設定の提案 → ユーザー承認 → パッケージ生成 → schema/権利/安全検証 → 任意のデモ実行。

初期生成物は構造化persona、画像生成プロンプト、実際の画像（利用可能なら）、システムプロンプト、Character Card V3互換出力、CLI/ブラウザ実行設定。任意コードをLLMが毎回自由に作るより、レビュー済みの共通runtimeに対する設定生成を優先する。スクリプト生成はその薄いラッパーとして扱い、依存関係を固定する。実装言語候補: TypeScript + Vite、JSON Schema検証、Pythonは生成系のアダプターに限定。採用判断はPhase 0。

Agentへの入力は人格・会話・環境事象・記憶。出力は型付きの `utterance`, `expression`, `gesture`, `action_proposal` 等。モデルの自由文から外部操作へ直接接続しない。エラー時は状態保持して再試行または停止。最初のデモは合成personaで、外部APIなしのモック会話を必須にする。LLM APIキーを静的配信物に埋め込まない。

## 6. 音声・アバター表示（chibi採用候補）

### 6.1 日本語音声の重点PoC

2026-12-19の開発者記事: https://nyosegawa.com/posts/chibi-tts-and-chibi-yomi/ 。chibi-tts（int4 3.1 MB）とchibi-yomi（6.8 MB）をWASMで組み合わせる。24kHz出力、開発者のApple M5 Chrome単一スレッド測定でRTFx 57–61。コード・重みともApache-2.0と記事に記載。これは参考値であり本プロジェクトでは未測定。初回モデル取得はネットワークを使用する。本文の処理がローカルでも外部LLMが使われれば会話データはそのLLMへ渡る。

- https://github.com/simulacra-inc/chibi-runtime （Rust/WASM、npm）
- https://github.com/simulacra-inc/chibi-tts / https://github.com/simulacra-inc/chibi-yomi
- https://github.com/simulacra-inc/chibi-asr / https://github.com/simulacra-inc/chibi-llm
- ASR開発者記事: https://nyosegawa.com/posts/chibi-asr/
- 比較デモ: https://animyu.app/demo/ （他社製品、設計参照のみ）

```mermaid
flowchart LR
  A[Mic] --> B[VAD / chibi-asr]
  B --> C[Agent Runtime / LLM Adapter]
  C --> D[chibi-yomi + chibi-tts Worker]
  D --> E[Web Audio]
  E --> F[VRM lip sync / 2D animation]
  C --> F
```

Phase 1は読み上げだけでよい。Phase 2でpush-to-talkとキャンセル、発話順序、割り込み時の停止、マイク権限、テキストフォールバックを実装。モデル実行はWeb Worker、UIスレッドから分離する。モデルのrevision/hashを固定し、配布物のライセンスを確認する。iOS Safari/Android Chrome/PC Chromeで対応状況とメモリ、電池、起動時間を測る。オフラインはモデル取得済み・外部通信遮断状態で検証する。音素タイムスタンプが取得できない場合は音量からの簡易リップシンクを使い、正確な口形同期とは区別する。

chibi-llmは小規模モデル（llm-jp-3-150m-instruct3由来）なので高度な思考やTool選択を期待せず、軽量会話・モック代替の比較対象とする。クラウドLLMとローカルLLMの切替を維持する。声の表現力不足が課題なら同記事のirodori-cpu等を比較する。10–30秒録音での声追加は別途学習が必要。本人または正当な権利者の明示同意・利用範囲・削除方針を用意してから検証する。声の無断模倣は禁止。初期は標準音声を使用する。

### 6.2 画像・3Dの段階的実装

1. 画像: スタイル、衣装、配色、立ち絵・表情差分・三面図プロンプト、既存画像生成Tool。生成結果と設定の一貫性を確認。
2. 2D: 画像＋瞬き・簡易口パク。最小の表示環境で楽しめることを先に達成。
3. 3D: 権利確認済みVRM 1.0モデルを読み込み、カメラ、視線、表情、口パク、idle motionを実装。three-vrmを第一候補に比較。
4. 自動生成: TRELLIS.2 / Hunyuan3D等の画像→3Dは形状・テクスチャ生成。人型リグ・ウェイト・表情blendshape・VRM変換・バリデーションは別工程。MVPの必須条件にしない。GPU依存処理はMCP/ジョブ経由を想定。

## 7. MCP設計（後続、必要性をPoCで判断）

MCPは親SKILLが利用する処理のラッパー。SKILLの配布とMCP実行は別の契約で、MCPの有無にかかわらず同じ成果物を作れるようにする。

| Tool案 | 入力 | 出力 |
|---|---|---|
| validate_package | package ref, schema version | errors, warnings, coverage |
| generate_portrait | approved creative brief, provider | asset ref, metadata, provenance |
| generate_mesh | image ref, settings | job_id |
| get_job | job_id | status, progress, result/error |
| cancel_job | job_id | status |
| rig_and_export_vrm | mesh ref, rig config | job_id / VRM ref |
| synthesize_voice | text, approved voice_id | audio ref, sample rate |
| export_package | avatar_id, revision, visibility | artifact ref, manifest |

ジョブは冪等キー・timeout・cancel・上限・監査IDを備える。素材の権利・コスト・外部送信内容を実行前に表示。大容量バイナリを直接プロンプトへ埋めず、権限付きartifact参照を返す。Registry/実行管理が必要になった段階でcreate/update/run/stopを追加する。ブラウザ内chibiの通常再生はMCPを経由しなくてよい。既存Toolを安全に再利用できるならラッパーの重複実装を避ける。

## 8. 人格成長・Parallel Self（研究フェーズ）

初期人格・長期価値観、短期状態、経験記憶、知識更新を分離する。環境事象→認識→感情/思考→行動候補→制約評価→行動→結果記憶→内省。反応するだけでなく、環境イベントや予定を起点に自己発話の候補を作るが、費用・頻度・同意によって制限する。

更新候補は根拠event ID、変更理由、代替解釈、更新前後、レビュー結果を記録。単発会話で基礎人格を書換えない。変更は閾値・更新頻度・rollbackを定め、本人由来プロフィールと創作Agent側の成長を混同しない。初期人格をforkし、異なる合成環境で固定シナリオを再生。人格差・行動差・記憶差を定量/定性比較する。再現性のためモデル設定・seed（対応時）・環境event logを保存し、非決定性を報告する。意識や人間同等性の主張はしない。

## 9. 実装ロードマップと受入条件

| Phase | 実装成果物 | Exit criteria |
|---|---|---|
| 0: 調査/設計 | ADR、候補OSS検証、依存・ライセンス表、上流入力契約 | 既存実装の再利用案と比較結果、未検証項目、採否理由、脅威モデルをレビュー |
| 1: Skill + Package | 親SKILL、schema、validator、合成fixture、画像プロンプト、Agent設定、CLI/簡易Web、chibi TTS PoC | 上流出力→パッケージ→対話が再現可能。unknown保持、外部APIなしのモック、日英説明。TTSは対応ブラウザで検証し失敗時にテキストへfallback |
| 2: Avatar web demo | 2D画像、音声入出力、既存VRM、表情、モデル選択 | 合成サンプルで画像・テキスト・音声・3D表示を確認。マイク停止・割込・ローカル音声検証。権利確認済み素材のみ |
| 3: Generation adapters/MCP | 画像/3D/音声生成のTool契約、ジョブ、アセット管理 | 1つ以上の実Providerを接続。予算・同意・失敗・取消・再試行・無権限操作のテスト |
| 4: Portability | VRM / Character Card / AIRI等adapter、import/export | 2種類以上の実行環境へのExport/Import。機能差・欠落項目を明示し、権限は移植しない |
| 5: Evolution | 記憶・内省・長短期状態・fork・差分 | 同一初期人格から2環境へのfork、履歴保存・比較・rollback、無断の外部操作なし |
| 6: Society | 複数合成人格の交流実験 | 研究計画と制約承認後に着手 |

最初のリリースではPhase 1を完了し、Phase 2の小規模デモまでを目標とする。3Dの全自動生成・個別音声学習・常時自律Agentは後続。期間・費用・担当人数は未指定なので固定しない。

### 9.1 テスト/評価（暫定目標、Phase 0で合意）

- Schema: 正常fixture、unknown/null、欠損、破損、未知version、旧版migration、ハッシュ不整合。
- Privacy: public exportに会話原文・evidence・秘密・生録音が入らないことを自動検査。syntheticのみでCIを実行。
- Security: prompt injection、MCP不正引数、権限昇格、パス traversal、ZIP bomb、外部通信、生成コード未承認実行の防止。
- Runtime: no API keyのモック、offline replay、Provider error、timeout/cancel、同時実行、停止、再開、schema不適合出力。
- Voice: 初回/キャッシュ済み起動時間、RTFx、first audio latency、メモリ、読み誤り、自然さ、割込。対応端末ごとの値を報告し、開発者計測値を自プロジェクトの結果としない。
- 3D: VRM validator、骨格・表情・口パク、フレームレート、メモリ、素材ライセンス。メッシュ生成成功とアバター完成を区別する。
- Persona: evidence coverage、unknown保持、反証、創作分離、同一入力での再現性、異なるLLMの差。同意済み研究参加者がいる場合のみ自己回答式IPIPとの比較を別研究として行う。性格から外見を当てる精度は測定対象外。
- UX: ファイル添付から開始できる、欠けた生成能力があっても止まらない、本人が訂正できる、生成・外部送信・公開に同意できる。

## 10. 実装担当への作業指示

1. 上流personality-insightのSKILLを読み、実際の出力形式・制約を確認。勝手に上流変更しない。
2. 別紙OSS_RESEARCH.mdの優先Aを比較し、各候補のcommit SHA/リリース/ライセンス（コード・モデル・素材）/依存/GPU/対応環境/実機結果を記録する。既存OSSのforkかadapterか自作かを決める。
3. ADR-001〜004（package schema、Skill vs MCP、runtime reuse、voice stack）を作成。プライバシー・公開範囲・権限設計を記載。
4. Phase 1のissue/PR単位の実装タスクと受入条件を確定。最小スライスは合成入力→manifest/persona→validate→mock chat→chibiによる日本語読み上げ。
5. 各PRにテスト、実行手順、変更理由、未解決事項を記載。実装/評価/レビューを分離する。根拠のない精度、ライセンス、安全性を保証しない。
6. 完了時にデモ、実行ログ、互換性表、コスト、課題、次フェーズの採否案を提出。自律実行の本番展開・外部Tool許可・個人データ公開は別承認とする。

本書は開発計画であって、実装や採用を完了したものではない。既存の全OSSについて実機検証は未実施。計画中のファイル名・技術選定・バージョン・順序は提案である。
