<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg" />
    <img src="docs/assets/logo-light.svg" alt="Utsushi ロゴ" width="64" />
  </picture>

  <h1>Utsushi for Google Docs</h1>

  <p>日本語 IME での入力の流れと書式を再現しながら、Google ドキュメントに原稿を自動入力する Chrome 拡張機能</p>

  <p>
    <img src="https://img.shields.io/badge/Chrome-118%2B-1C1C1B?style=flat" alt="Chrome 118+" />
    <img src="https://img.shields.io/badge/Manifest_V3-CDP-4A4945?style=flat" alt="Manifest V3 + CDP" />
    <img src="https://img.shields.io/badge/Node.js-22.12%2B-4A4945?style=flat" alt="Node.js 22.12+" />
    <img src="https://img.shields.io/badge/Privacy-Local--First-D94A1E?style=flat" alt="Local-First" />
    <img src="https://img.shields.io/badge/License-MIT-1C1C1B?style=flat" alt="License: MIT" />
  </p>

  <p>
    <a href="#特徴">特徴</a> &middot;
    <a href="#クイックスタート">クイックスタート</a> &middot;
    <a href="#ai-に原稿を変換してもらう">AI で変換</a> &middot;
    <a href="#対応記法">対応記法</a> &middot;
    <a href="#プライバシー">プライバシー</a> &middot;
    <a href="#仕組み">仕組み</a> &middot;
    <a href="#免責事項">免責事項</a>
  </p>
</div>

---

Utsushi（うつし）は、用意した原稿を Google ドキュメントに自動で入力する Chrome 拡張機能です。

貼り付けとは違い、人がキーボードで打つのと同じ流れで入力します。ローマ字を打ってかなにし、漢字に変換して確定します。見出しや太字、表、リンクなどの書式も、入力しながらその都度付けていきます。

![Google ドキュメントと Utsushi のサイドパネルを並べた画面](docs/assets/screenshots/1.png)

| | 貼り付け | Utsushi |
| :--- | :--- | :--- |
| 入力のされ方 | 全文が一度に現れる | ローマ字 → かな → 漢字変換 → 確定 の順に入力される |
| 元に戻す（`Ctrl+Z`） | 1 回で全文が消える | 文や段落ごとに少しずつ戻る |
| 書式 | 崩れたり、手で直したりする必要がある | 見出し・表・画像・リンク・コメントまで自動で付く |

原稿の解析も入力も、すべてブラウザの中で行います。原稿を外部のサーバーに送ることはありません。

> [!NOTE]
> **English Summary**  
> Utsushi is a local-first Chrome extension (Manifest V3 + Chrome DevTools Protocol) that types formatted drafts into Google Docs with realistic Japanese IME composition, conversion rhythm, and natural undo granularity. All morphological analysis (kuromoji.js + IPADIC) and typing run entirely inside your browser, with no external servers and no telemetry. Utsushi is an unofficial project, not affiliated with or endorsed by Google LLC, and is provided "as is" without warranty of any kind. The Google Docs UI language should be set to Japanese (English labels are included but untested).

## 特徴

![原稿が日本語 IME の変換経過と書式つきで入力されていく様子](docs/assets/screenshots/2.gif)

> [!NOTE]
> この GIF は画面録画をコマ数を落として（毎秒 10 コマ）変換したものです。そのため、実際には 1 文字ずつ入力されている部分が数文字まとめて現れたり、動きがカクついて見えたりすることがあります。実際の入力のリズムは、お手元の Google ドキュメントでお確かめください。

- **日本語の入力を再現**：原稿の読みを形態素解析（kuromoji.js）で調べ、1 キーずつローマ字で打って変換します。ローマ字は訓令式とヘボン式から選べます。
- **記号も変換で入力**：`θ`、`±`、`→`、`①`、`※` などは、読みを打ってから変換します。キーボードにある全角記号は、そのまま打ちます。
- **書式を自動で付ける**：タイトル、見出し 1〜4、配置（左・中央・右・両端）、太字、斜体、下線、取り消し線、文字色、ハイライト、文字サイズに対応しています。見出しの種類ごとに文字色を決めておくこともできます。
- **リスト・表・画像・リンク・コメント**：リストは 5 段階まで入れ子にできます。表は Google ドキュメントの表として作り、列の揃えや背景色も設定します。画像は「画像」パネルで追加し、原稿の中で `img:1` のように番号で指定します。
- **AI で原稿を用意する**：「AI用プロンプトをコピー」で、ChatGPT・Claude・Gemini などに渡すプロンプトをコピーできます。手元の下書きを、AI に Utsushi の書き方へ変換してもらえます（[使い方](#ai-に原稿を変換してもらう)）。
- **読みの確認と修正**：変換を間違えやすい箇所は「読み確認」タブにまとめて表示され、読みを直せます。1 か所直しても、ほかの部分の入力リズムは変わりません。入力の計画は JSON で保存・読み込みできます。
- **途中で止めても安全**：入力中にドキュメントをクリックしたり、別のタブに切り替えたりすると自動で一時停止します。止めるときは、変換途中の文字を取り消してから止まります。
- **テーマ**：ライト、ダーク、システム設定に合わせる、の 3 つから選べます。

### 入力の速さ

| 速さ | 1 キーの間隔（中央値） | 1 分あたりのキー数（目安） | 向いている使い方 |
| :--- | :---: | :---: | :--- |
| ゆっくり | 約 280ms | 約 210 | 確かめながら入力したいとき |
| 普通（既定） | 約 160ms | 約 375 | ふつうのタッチタイピング程度 |
| 速い | 約 105ms | 約 570 | タイピングに慣れた人程度 |
| 超速 | 約 35ms | 約 1,700 | とにかく早く入れたいとき |

Google ドキュメントは、入力の間がおよそ 1.85 秒あくと、`Ctrl+Z` で戻す単位を区切ります。Utsushi は文や段落の切れ目で必ずこの間をあけるので、「超速」でも文ごとに戻せます。区切る単位（文ごと・読点ごと・変換ごと）と速さの倍率は「設定」タブで変えられます。

## クイックスタート

### 動作要件

| 項目 | 要件 |
| :--- | :--- |
| ブラウザ | デスクトップ版 Google Chrome 118 以降（Windows 11 / Chrome 159 で動作確認） |
| ビルド環境 | Node.js 22.12 以降 |
| Google ドキュメントの表示言語 | 日本語（動作確認済み・推奨）。英語 UI 用のボタン名も登録してありますが、動作は未確認です |

> [!NOTE]
> 書式は、Google ドキュメントのボタンやメニューの表示名を手がかりに付けています。日本語・英語以外の表示言語では書式の適用に失敗することがあるため、Google アカウントの言語設定を日本語にしてお使いください。また、Google ドキュメントの画面が変わると、予告なく動かなくなることがあります。

### 1. ビルドして Chrome に読み込む

```bash
npm install
npm run build
```

1. Chrome で `chrome://extensions` を開き、右上の「デベロッパー モード」をオンにします。
2. 「パッケージ化されていない拡張機能を読み込む」を押し、できあがった `dist/` フォルダを選びます。

### 2. Google ドキュメントの設定

> [!IMPORTANT]
> Google ドキュメントの自動修正が働くと、書式が崩れることがあります。入力先のドキュメントで「ツール → 設定」を開き、次の 6 つをオフにしてください。
>
> - 自動的にリストを検出
> - マークダウンを有効にする
> - スマート クォートを使用
> - リンクを自動的に検出する
> - 自動的にスペルを修正する
> - スマート作成の候補を表示する

### 3. 入力する

1. Google ドキュメントを開き、サイドパネル上部の「ドキュメントにつなぐ」を押します。
2. 画面の上に「デバッグを開始しました」というバナーが出たら、入力したい位置にカーソルを置きます。白紙ならそのままで構いません。
3. 「原稿」タブに文章を貼り付けます。書式や画像は「書式を挿入」「画像」から追加できます。速さを選んで「入力の準備をする」を押します。
4. 「自動入力をはじめる」（または `Alt+Shift+U`）を押すと、カウントダウンのあと入力が始まります。

> [!TIP]
> カウントダウン中にドキュメントをクリックする必要はありません。`Alt+Shift+U` と `Alt+Shift+X` を使えば、ドキュメントにカーソルを置いたまま、開始・一時停止・停止ができます。

## AI に原稿を変換してもらう

手元の下書きを、ChatGPT・Claude・Gemini などの AI で Utsushi の書き方に変換できます。

1. サイドパネルの「AI用プロンプトをコピー」を押します。プロンプトの全文は [docs/ai-prompt.md](docs/ai-prompt.md) でも読めます。
2. AI のチャットに、プロンプトと下書きを貼り付けて送ります。
3. 返ってきたコードブロックの中身をコピーし、「原稿」タブに貼り付けて「入力の準備をする」を押します。

## 対応記法

Markdown に近い書き方で書式を指定します。

| 種類 | 書き方 | 説明 |
| :--- | :--- | :--- |
| 見出し | `#! ` / `##! ` / `# `〜`#### ` | 行頭に書きます。タイトル / サブタイトル / 見出し 1〜4 |
| 配置 | `{align:left\|center\|right\|justify}` | 左・中央・右・両端揃え。見出しでは記号の直後に書きます。次の段落は自動で左揃えに戻ります |
| 太字 / 斜体 / 太字斜体 | `**文字**` / `*文字*` / `***文字***` | 記号のすぐ内側にスペースを入れないでください |
| 下線 / 取り消し線 | `++文字++` / `~~文字~~` | ほかの装飾と組み合わせられます |
| 文字色 | `{color:#cc0000}文字{/color}` | `#` から始まる 6 桁のカラーコード、または色名（`black`、`red`、`blue`、`green`、`orange`、`purple` など） |
| ハイライト | `{hl:#fff2cc}文字{/hl}` | `{highlight:...}...{/highlight}` とも書けます（`#fff2cc`、`#ffff00`、`#d9ead3`、`#cfe2f3` など） |
| 文字サイズ | `{size:16}文字{/size}` | 6〜96 の整数（pt） |
| リスト | `- 項目` / `* 項目` / `1. 項目` | 半角スペース 2 つかタブ 1 つで 1 段下がります（5 段階まで） |
| 表 | `\| 列1 \| 列2 \|` | 2 行目で列の揃えを指定します（`:---` / `:---:` / `---:`）。見出し行は自動で太字になります |
| 表の背景色 | `{bg:#hex}` / `{rowbg:#hex}` / `{colbg:#hex}` | セルの中に書きます。そのセル / 行全体 / 列全体の背景色 |
| 画像 | `![説明](img:1)` | 1 行に単独で書きます。中央揃えは `{align:center}![説明](img:1)` |
| リンク | `[表示名](https://example.com)` | `https://`、`http://`、`mailto:` に対応。表示名に装飾も付けられます |
| コメント | `{comment:メモ}対象テキスト{/comment}` | 対象テキストにコメントを付けます |

<details>
<summary>試し用のサンプル原稿</summary>

```markdown
#! {align:center}Utsushi 動作確認メモ
##! {align:center}日本語 IME と書式のテスト

# 概要
これは**自然な日本語入力**と{hl:#fff2cc}書式自動適用{/hl}を試すサンプルです。
誤差は ±0.5%、詳細は[公式サイト](https://example.com)と{comment:要確認}付帯資料{/comment}を参照してください。

## 主な項目
- 箇条書き 1
  - ネストされた項目
- 箇条書き 2

| 項目 | 状態 | メモ |
| :--- | :---: | ---: |
| {rowbg:#efefef}日本語 IME | 完了 | 約 160ms |
| ネイティブ表 | 完了 | 背景色対応 |
```

</details>

上のサンプルを入力し終えた画面です（撮影のため、コメントは外しています）。

![ミニ原稿サンプルを入力し終えた Google ドキュメント](docs/assets/screenshots/3.png)

## ショートカット

| キー | 動作 |
| :--- | :--- |
| `Alt+Shift+U` | 入力の開始 / 一時停止 / 再開 |
| `Alt+Shift+X` | 入力をすぐに止める（変換途中の文字は取り消します） |

ほかのショートカットとぶつかる場合は、`chrome://extensions/shortcuts` で変更できます。

## プライバシー

原稿の解析も入力も、すべてお使いのブラウザの中で行います。原稿を外部のサーバーに送ることはなく、利用状況の収集（テレメトリー）もしていません。通信するのは入力先の Google ドキュメントだけです。

| 権限 | 使う理由 |
| :--- | :--- |
| `debugger` | キー入力・IME の変換・画像の貼り付けを Chrome DevTools Protocol（CDP）で送るため。使用中は画面の上にデバッグ中のバナーが出ます |
| `sidePanel` | Google ドキュメントの横に操作パネルを出すため |
| `storage` | 設定・テーマ・書きかけの原稿を、ブラウザの中（`chrome.storage.local`）に保存するため |
| `tabs` | 入力先のタブを確かめ、別のタブに切り替えたときに一時停止するため |
| `host_permissions`（`docs.google.com`、`*.googleusercontent.com`、`*.usercontent.google.com`） | Google ドキュメントの画面を操作するため。また、開発者向けの検証機能で、入力後の本文を書き出して照合するため |

## 仕組み

原稿から「何を、どの順番で、どのくらいの間隔で打つか」という計画を作る部分と、その計画どおりにキーを送る部分を分けています。

```mermaid
flowchart LR
    A["原稿"] --> B["プランナー (kuromoji + IME状態機械)"]
    B --> C["Service Worker (CDP)"]
    C --> D["Google ドキュメント"]
```

- **プランナー**（Web Worker）：原稿を解析して読みと文節を決め、書式の操作に分け、キーごとの間隔を決めて、入力の計画（JSON）を作ります。
- **Service Worker**（`chrome.debugger`）：計画どおりにキーを送ります。ショートカットやタブの切り替えもここで見ているので、サイドパネルを閉じても安全に止められます。

設計の詳細やデータ形式は [docs/architecture.md](docs/architecture.md) にまとめています。

## 開発

```bash
npm run typecheck   # TypeScript の型チェック
npm test            # Vitest のテスト
npm run build       # 辞書のコピーとビルド
```

<details>
<summary>開発者向けの検証タブ</summary>

「設定」タブの「開発者向け」で「開発者向け検証タブを表示」をオンにすると、「検証」タブが追加されます。

- 用意したシナリオ（S1〜S5）を入力し、入力後の本文が期待どおりかを自動で照合します。
- Enter キーや英数字の送り方、変換の取り消し方など、CDP での送り方を切り替えられます。
- Google ドキュメントが `Ctrl+Z` の単位を区切る間隔を測り直し、設定に反映できます。
- CDP の送受信ログと検証結果を JSON で保存できます。この JSON には入力した文章とドキュメント ID が含まれるので、人に渡すときは注意してください。

</details>

## 免責事項

本ソフトウェアは [MIT License](LICENSE) で公開しており、動作や結果についての保証はありません。本ソフトウェアを使ったこと、または使えなかったことによって生じた損害や不利益、トラブル（ドキュメントの内容が壊れたり消えたりすること、第三者との争いなどを含みます）について、作者およびコントリビューターは一切の責任を負いません。

利用方法は特に制限しませんが、本ソフトウェアをどのように使うか、またその結果については利用者ご自身の判断と責任でお願いします。Google のサービス利用規約や、所属する組織・学校などのルールとの関係も、利用者ご自身でご確認ください。

## 商標

Google、Google ドキュメント（Google Docs）、Google Chrome は Google LLC の商標です。本プロジェクトは個人による非公式のオープンソースソフトウェアであり、Google LLC とは関係がなく、同社による承認・提携・後援を受けたものではありません。その他、本文中に記載されている会社名・製品名（ChatGPT、Claude、Gemini など）は、各社の商標または登録商標です。

## ライセンス

- 本体: [MIT License](LICENSE)
- 同梱しているライブラリと辞書の表示: [NOTICE](NOTICE)（kuromoji.js / MeCab IPADIC / React / Zod）
