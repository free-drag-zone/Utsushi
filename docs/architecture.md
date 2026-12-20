# Utsushi アーキテクチャ

**Utsushi（うつし）** は、Google ドキュメント上で日本語の自然な IME 入力経過（ローマ字 → かな → 漢字変換 → 確定）と人間らしい Undo 粒度を再現する、ローカル完結型の Chrome 拡張機能（Manifest V3 + Chrome DevTools Protocol）です。

このドキュメントでは、設計判断・システム構成・入力計画スキーマ・タイミングモデル・安全性機構をまとめます。

---

## 1. 背景とアプローチ

### 1.1 解決したい課題
用意した文章を Google ドキュメントに一括貼り付けすると、単一の貼り付け操作として履歴に記録され、**1 回の Undo で全文が消える**状態になります。また、日本語入力では英語と異なり「ローマ字 → ひらがな（変換中） → 漢字変換 → 確定」という IME 固有の過程が存在します。

実際の OS の IME に変換を委ねると、辞書・学習・文節判定の揺れによって誤変換が生じ、プログラム側からの検出が困難になります。

### 1.2 実機確認から得られた前提（Google ドキュメント）
| 実験 | 結果 | 解釈 |
| --- | --- | --- |
| 「私の名前」を素早く入力 → Undo 1 回 | 全文が消えた | 連続入力は**入力間隔の時間**で 1 つの履歴にまとまる |
| 「わた」→ 間を空ける →「し」→「私」に変換 → Undo | 「わた」に戻った | **変換中テキストも履歴に記録される**。区切りは入力の間（ま） |
| シナリオ S1〜S5 および区切り時間 $T$ の二分探索 | S1〜S5 全項目 PASS、$1800\text{ms} < T \le 1900\text{ms}$（推定 **`1850ms`**） | 既定 CDP プロファイルで二重改行・キャンセル漏れなし。変換戻りの挙動も再現確認済み |

これらを踏まえ、Utsushi は **① 形態素解析＋簡易 IME 状態機械で打鍵列を事前計画し、② 入力の間を $T$ 前後で厳密に制御しながら CDP で送信する** アプローチを採用しています。

---

## 2. 方式の比較と選定

| 方式 | 概要 | Undo 単位制御 | 変換戻り再現 | 対象 | 判断 |
| --- | --- | :---: | :---: | --- | --- |
| OS レベル Unicode 送信 | `SendInput` 等で確定文字を送る | ○ | × | ほぼ全アプリ | 汎用候補（対象外） |
| **Chrome 拡張 + CDP** | `chrome.debugger` で `Input.imeSetComposition` / `Input.insertText` 等を送信 | **○** | **○** | Google ドキュメント | **採用** |
| Office アドイン / COM | `Selection.TypeText` 等 | △ | × | Word | 対象外 |
| 自作 IME（TSF / InputMethodKit） | 確定結果固定のカスタム IME | ○ | ○ | 全アプリ | 実装コストが大きく将来検討 |

> `debugger` 権限を伴うため、現在はローカルで `dist/` をデベロッパーモード読み込みする運用を基本としています。

---

## 3. システム構成

処理を **計画（プランナー）** と **再生（プレイヤー）** に分離し、`chrome.debugger` の所有と再生ループを **Service Worker（SW）** に集約しています。

```mermaid
flowchart LR
    UI["サイドパネル UI (原稿 / 読み確認 / 設定 / 検証)"] <-->|"Web Worker"| P["プランナー (kuromoji / 記号辞書 / 書式解析 / IME状態機械)"]
    P --> PLAN["入力計画 JSON (原子的イベント列)"]
    UI <-->|"chrome.runtime Port"| SW["Service Worker (Debugger 管理 + プレイヤー)"]
    CS["Content Script (IIFE / mousedown 検知)"] -->|"message"| SW
    SW -->|"chrome.debugger CDP"| DOCS["Google ドキュメント"]
```

### ディレクトリと責務

| パス | 役割 |
| --- | --- |
| [`src/planner/`](../src/planner) | 純粋 TypeScript（Chrome API 非依存）。正規化・危険パターン警告（`normalize.ts`）、文節結合（`bunsetsu.ts`）、書式・表・リスト・画像・リンク・コメント解析（`formatting.ts`）、IME 記号辞書（`symbols.ts`）、ローマ字変換（`romaji.ts`）、簡易 IME 状態機械（`imeMachine.ts`）、シード付き乱数（`rng.ts`）、タイミングモデル（`timing.ts`）、Zod スキーマ検証（`schema.ts`） |
| [`src/dict/`](../src/dict) | ブラウザ向け IPADIC ローダー（`fetch` + `DecompressionStream('gzip')`）、Node テスト用ローダー、Web Worker（`tokenizer.worker.ts`、メモリ解放対応） |
| [`src/player/`](../src/player) | `Player`、絶対時刻基準スケジューラ、`Transport` 抽象 IF、`CdpTransport`（IME 入力・書式ツールバー操作・表／画像／リンク／コメント操作）、`MockTransport` |
| [`src/background/`](../src/background) | Service Worker。`chrome.debugger` の唯一の管理者、再生ループ、`chrome.commands` ショートカット、タブ監視（文書 ID 変化検知）、SW 側 `/export?format=txt` 取得（429 バックオフリトライ対応）、停止・切断時のクリーンアップ |
| [`src/content/`](../src/content) | IIFE 別ビルド。実行中のユーザー `mousedown` を検知して自動一時停止を通知 |
| [`src/sidepanel/`](../src/sidepanel) | React 製の 4 タブ操作 UI（**原稿** `RunView` / **読み確認** `PreviewView` / **設定** `SettingsView` / 開発者向け **検証** `LabView`）、ライト／ダーク／自動テーマ切替、AI 用プロンプトのコピー（[`aiPrompt.ts`](../src/sidepanel/aiPrompt.ts)） |
| [`src/lab/`](../src/lab) | 段階 0 検証シナリオ群（S1〜S5、入力計画と同一 JSON 形式）、export 自動照合、区切り時間 $T$ の自動二分探索 |
| [`src/shared/`](../src/shared) | サイドパネルと SW 間の型定義・メッセージプロトコル（`protocol.ts`） |

### Service Worker にデバッガと再生を集約する理由
- サイドパネルを閉じても SW 側で確実に `cancel` → `detach` の後始末を実行し、変換中テキストの残留・誤確定を防げる。
- Chrome 118 以降は `chrome.debugger` アタッチ中は SW が維持され、パネル最小化時のタイマー抑制を受けにくい。
- `chrome.commands`（`Alt+Shift+U` / `Alt+Shift+X`）を SW で直接処理できるため、Google ドキュメントからフォーカスを奪わずに開始・一時停止・停止できる。
- `attachedTabId` 等の状態は `chrome.storage.session` に保持し、主要リスナー（`onDetach` / `onCommand` / `onConnect` / `tabs.onRemoved` / `tabs.onUpdated`）は SW トップレベルで同期登録する。

---

## 4. 日本語入力と書式適用の再現

### 4.1 変換単位の処理フロー（例: 「私の」）
1. kuromoji の **`reading`** フィールド（`pronunciation` ではない。例: 東京→トウキョウ、助詞ハ/ヲ→は/を）から読みを取得する。
2. 読みをローマ字列（訓令式／ヘボン式を選択可）へ変換し、1 打鍵ずつ **簡易 IME 状態機械** へ投入して各打鍵時点の `compose` 文字列を生成する（`ん` の確定遅延、`っ` の促音重ね、`kya` / `vu` / `xtu` などに対応）。
3. 変換前の小休止後、`compose` を原稿の表層文字列（漢字かな交じり・カタカナ・記号）へ置換する。
4. 候補確認の間を置いて `commit`（`Input.insertText`）で確定する。
5. ひらがなのみの単位は変換ステップを省略し、そのまま確定する。

### 4.2 入力経路の使い分け

| 入力種別 | `unit.kind` | 扱い |
| --- | --- | --- |
| 日本語（漢字・ひらがな・カタカナ） | `ime` | ローマ字 → IME 状態機械で `compose` 更新し、原文どおり `commit` |
| IME 変換記号（`θ`/`σ`/`α` 等、`±`/`×`/`÷`/`≠`/`≦`/`∞`/`√` 等、`→`/`←`/`⇔` 等、`※`/`①`〜`⑳` 等） | `ime` | [`symbols.ts`](../src/planner/symbols.ts) に基づき独立した変換単位としてひらがな入力 → 変換 → 確定 |
| 日本語句読点・長音（`、` `。` `ー` `「」` `・`） | `ime` / `punct` | IME キー打鍵（`,` `.` `-` `[` `]` `/`）として送信。長音 `ー` はカタカナ語と一体入力 |
| 全角キーボード記号（`＝` `：` `＋` `－` `（）` `！？` `＃` `＠` 等） | `fallback` | 直接入力として 1 文字ずつ `commit`（`needsReview: false`） |
| 改行 | `newline` | `key: "Enter"`（送信方式は CDP プロファイルに従う）。連続改行（空行）は 2 回目以降を短くし、段落休止は 1 回のみ挿入 |
| 英単語・半角数字・ASCII 記号 | `direct` | 1 文字ずつ `char` イベントとして送信 |
| 空白・タブ | `space` | 半角スペース／タブは `char` / `key`、全角スペースは `commit` |
| 未知語・絵文字等 | `fallback` | 読みが `*` または未定義の場合は安全に `commit` へフォールバックし `needsReview: true` を付与 |
| 書式操作（見出し・配置・文字色・装飾・リスト・表・画像・リンク・コメント） | `format` | `FormatAction` として再生し、`CdpTransport` が Google ドキュメントのツールバー・ショートカット・挿入 UI・クリップボード経由で適用 |

### 4.3 テキスト正規化と文節まとめ
- 改行は `\r\n` / `\r` を `\n` に統一する。
- 読みの判定には NFC 正規化を用いるが、確定文字列（`expected`）は原文を保持し、文字反復には `Intl.Segmenter`（grapheme）を使う。
- 文節まとめ規則:
  - 接頭詞（お／ご等）は**後ろ**の語に結合する。
  - 助詞・助動詞・接尾辞・非自立名詞・非自立動詞は**前**の語に結合する。
  - 連続する名詞複合語や数字＋助数詞はまとめる。
  - 既定で 1〜3 文節（最大読み長 24 文字）を 1 単位に束ね、句読点・括弧・改行・英数境界・IME 変換記号で必ず区切る。

---

## 5. タイミングモデルと速度プリセット

### 5.1 対数正規分布と双方向クランプ
- 打鍵間隔は対数正規分布からサンプリングし、`Math.random` は使用せず `hash(seed, unitId)` に基づく単位別のシード付き PRNG を利用する。このため「読み確認」で 1 単位の読みを修正しても他単位のタイミングは変化しない。
- Undo 区切り時間 $T$（既定 **`1850ms`**）に対して双方向クランプを適用し、高速プリセットでも低速プリセットでも Undo 境界の一貫性を保つ。
  - `intra` / `boundary`（Undo を区切らない箇所）: 必ず $\le T \times \text{intraMaxRatio}$（既定 `0.7` → `1295ms`）
  - `undoBoundary`（Undo を区切る箇所）: 必ず $\ge T \times \text{boundaryMinRatio}$（既定 `1.2` → `2220ms`）
- 変換前・確定前・非区切り境界の間も、プリセット速度および `speedMultiplier`（0.25〜4.0）に連動してスケーリングする。
- 基本打鍵間隔の中央値が `T * intraMaxRatio` を超える場合は UI 上で警告を表示する。

### 5.2 速度プリセット

| プリセット | キー | 打鍵間隔の中央値 | 打鍵/分（目安） | 特徴 |
| --- | --- | :---: | :---: | --- |
| ゆっくり | `slow` | 約 `280ms` | 約 210 | 確認しながらの入力に近いリズム |
| 普通（既定） | `normal` | 約 `160ms` | 約 375 | 一般的なタッチタイピング相当 |
| 速い | `fast` | 約 `105ms` | 約 570 | 慣れた高速タイピング相当 |
| 超速 | `turbo` | 約 `35ms` | 約 1,700 | 短時間での入力向け（文・段落単位の Undo 区切りは維持） |

> `turbo` は打鍵・変換・非区切り境界を大幅に短縮しますが、`undoBoundary` には `T * boundaryMinRatio`（既定 `2220ms`）の下限クランプがそのまま効くため、Undo 粒度は維持されます。

---

## 6. 入力計画（JSON）スキーマ

CDP 固有の送信手順は計画 JSON に含めず抽象イベントとして保持し、送信方式はプレイヤー側の **CDP プロファイル** に分離しています。スキーマ定義は [`src/planner/schema.ts`](../src/planner/schema.ts) が単一情報源です。

### トップレベル
`schemaVersion`, `plannerVersion`, `sourceHash`, `settings`, `totalDurationMs`, `units[]`, `events[]`

### `units[]`
`{ id, surface, expected, reading, readingSource: 'dict' | 'user' | 'unknown' | 'none', needsReview, kind, action? }`

- `kind`: `'ime' | 'punct' | 'newline' | 'direct' | 'space' | 'fallback' | 'format'`

### `events[]`
`{ t, dt, unitId, type, text?, key?, action?, pause: 'intra' | 'boundary' | 'undoBoundary', resumable?: boolean }`

- `type`: `'compose' | 'commit' | 'cancel' | 'key' | 'char' | 'format'`
- 読み込み時は `parseAndNormalizePlan()` で Zod 検証を行い、`dt` から累積時刻 `t` と `totalDurationMs` を再計算して整合性を保証する。

### `FormatAction`（書式アクション種別）
| `action.kind` | 用途 |
| --- | --- |
| `paragraphStyle` | タイトル / サブタイトル / 見出し 1〜4 / 標準テキスト |
| `textAlign` | 左・中央・右・両端揃え |
| `textColor` | 文字色（`backwardChars` / `paragraph` / `cursor`） |
| `bold` | 表ヘッダー等の太字適用 |
| `inlineFormat` | `bold` / `italic` / `underline` / `strike` |
| `highlightColor` | ハイライト（蛍光）色または解除 |
| `fontSize` | 文字サイズ（6〜96pt） |
| `listStart` / `listIndent` / `listExit` | 箇条書き・番号付きリスト開始、ネスト変更（最大 5 段階）、脱出 |
| `insertTable` / `tableNextCell` / `exitTable` | ネイティブ表挿入、セル移動、表の脱出 |
| `cellBgColor` | セル・行・列の背景色適用 |
| `insertImage` | 登録画像（`img:N`）の貼り付け挿入 |
| `insertLink` | リンク（`https://`, `http://`, `mailto:`）適用 |
| `addComment` | インラインコメント追加 |

---

## 7. サイドパネル UI 構成

サイドパネル（[`src/sidepanel/App.tsx`](../src/sidepanel/App.tsx)）は 4 タブ構成です。

| タブ | コンポーネント | 主な機能 |
| --- | --- | --- |
| **原稿** | `RunView` | 接続／切断、AI 用プロンプトのコピー、書式挿入ドロワー、画像管理（PNG リサイズ・SW 同期）、原稿警告表示、速度プリセット選択、計画生成・再生制御 |
| **読み確認** | `PreviewView` | 要確認単位の絞り込み、読みの個別編集・再計画（他単位のタイミング維持）、計画 JSON のエクスポート／インポート |
| **設定** | `SettingsView` | Undo 区切り単位、別タブ切替時の自動一時停止、速度倍率・$T$・ローマ字綴り・乱数シード、見出し／表／画像の既定書式、スタイル別文字色、テーマ切替（ライト／ダーク／自動）、辞書メモリ解放、開発者モード切替 |
| **検証**（開発者向け） | `LabView` | S1〜S5 シナリオ実行、export 自動照合、CDP プロファイル切替、$T$ 二分探索、CDP 送受信ログ JSON 保存 |

設定値・テーマ・開発者モード・編集中原稿は `chrome.storage.local` に自動保存されます。画像アセットは計画 JSON を軽量に保つため SW 側へ同期して管理します。

---

## 8. 安全性と検証機構

### 操作順序と自動一時停止
- `chrome.debugger` アタッチ時はブラウザ上部にデバッグバナーが表示されて画面位置が変わるため、**① 接続（アタッチ）→ ② ドキュメント上でカーソル配置 → ③ 開始（カウントダウン中にクリック不要、または `Alt+Shift+U`）** の手順を基本とする。
- 再生中に Content Script が `mousedown` を検知した場合、または対象タブが非アクティブになった場合（設定可）に自動で一時停止する。
- 停止・一時停止時は送信中の `sendCommand` 完了を待ってから `cancel`（変換キャンセル）を実行する。再開は `resumable: true`（変換単位先頭）から行う。
- ユーザーがデバッグバナーで強制切断した場合（予期しない `onDetach`）は `cancel` を送れないため、変換中文字が残る可能性を UI に明示する。

### 事前警告
- Google ドキュメントの自動変換機能（自動リスト・Markdown・スマートクォート・リンク自動検出・スペル自動修正・スマート作成）のオフ案内を表示する。
- 原稿内の意図しない変換を招きやすいパターンを検出して警告する（ただし対応済みリンク記法など安全に扱うパターンは抑制）。

### 検証パネル（開発者向け）と既定 CDP プロファイル
- S1〜S5 シナリオを通常再生と同一の計画 JSON / `Player` / `CdpTransport` で実行し、SW 経由の `/export?format=txt` 取得（HTTP 429 時の自動バックオフリトライ対応）で本文一致を確認できる。
- 既定 CDP プロファイル（`DEFAULT_CDP_PROFILE`）:
  - `enterMode: rawKeyDown_char_keyUp`
  - `charMode: dispatchKeyEvent`
  - `cancelMode: emptyComposition`
  - `focusMode: both`
  - `sendKey229: false`
  - `clearBeforeCommit: false`
  - `autoThrottleThresholdMs: 200`

---

## 9. 開発の歩み / 実装スコープ

| フェーズ | 主な実装内容 | 状態 |
| --- | --- | --- |
| **検証基盤** | 検証パネル（`LabView`）、CDP プロファイル切替、S1〜S5 シナリオ、SW 経由 export 照合、$T$ 自動二分探索、CDP ログ出力（既定値 `T = 1850ms` を確定） | 完了 |
| **コア入力エンジン** | プランナー（kuromoji + Web Worker、文節結合、ローマ字、IME 状態機械、双方向クランプ付きタイミングモデル）、SW プレイヤー、サイドパネル UI、読み確認・個別編集、自動テスト | 完了 |
| **精度・UX 改善** | 計画 JSON 入出力、事前警告強化、IME 記号辞書、4 段階速度プリセット（`超速` 追加）、設定永続化、ライト／ダーク／自動テーマ、AI 用プロンプト | 完了 |
| **書式フルスイート** | 見出し・配置・スタイル別文字色、ネイティブ表（列揃え・ヘッダー書式・セル／行／列背景色）、画像貼り付け（PNG 変換・`img:N`）、インライン装飾＆ネスト（太字・斜体・下線・取消線・文字色・ハイライト・サイズ）、ネスト対応リスト（最大 5 段階）、リンク、インラインコメント | 完了 |

---

## 10. 対象外と利用上の前提

- 対象環境は Chrome 上の Google ドキュメントのみです。
- 引用ブロック・コードブロックなど、上記書式フルスイート以外の高度なレイアウト操作は対象外としています。
- 作成過程を偽ることが禁止されている場面での利用は想定していません。
