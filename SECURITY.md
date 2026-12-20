# セキュリティポリシー

## 脆弱性の報告

脆弱性を見つけた場合は、公開 Issue には書かず、GitHub の **Security → Report a vulnerability**（Private vulnerability reporting）から非公開で報告してください。

報告には、影響、再現手順、確認した Chrome / Utsushi のバージョンを含めてください。原稿本文やドキュメント ID など個人の情報は含めないでください。

## 対象バージョン

修正は最新の `main` ブランチに対して行います。

## 権限について

Utsushi は Google ドキュメントへの入力を再現するため、強い権限を使います。

| 権限 | 用途 |
| --- | --- |
| `debugger` | Chrome DevTools Protocol 経由でキー入力・IME 変換・書式操作を送るため。対象は `https://docs.google.com/document/*` のタブに限定し、拡張機能のコードで URL を検証してからアタッチします。 |
| `tabs` | 入力対象タブの URL を確認するため。 |
| `storage` | 設定と原稿を端末内（`chrome.storage.local`）に保存するため。 |
| `sidePanel` | 操作 UI をサイドパネルに表示するため。 |
| ホスト権限（`docs.google.com` / `*.googleusercontent.com` / `*.usercontent.google.com`） | 入力後の検証で、対象ドキュメント自身のテキスト書き出し（`/export?format=txt`、リダイレクト先を含む）を取得するため。 |

- 原稿・設定・検証レポートを開発者や第三者のサーバーへ送信することはありません。通信先は Google ドキュメント（入力対象のドキュメント）のみです。
- 入力中は Chrome 上部に「デバッグ中」バナーが表示されます。これは `debugger` 権限の仕様です。
- 第三者が改変した配布物（`.crx` / `.zip`）はこれらの権限を悪用できるため、ソースから自分でビルドしたものだけを読み込んでください。
