# VA-works(配線図作成アプリ)

映像・音響機材を登録し、シート上に並べて接続先を決めると、A3の配線図を作れるアプリです。
HTML / CSS / JavaScript だけの静的サイトで、データは Supabase に保存します。

## ファイル構成

| ファイル | 内容 |
| --- | --- |
| `index.html` / `style.css` | 画面とデザイン |
| `config.js` | Supabase の接続設定(**ここを書き換える**) |
| `constants.js` | カテゴリ・コネクター定義など |
| `diagram.js` | A3アートボード(SVG)の描画 |
| `script.js` | アプリ本体(機材登録、接続、ログイン、保存) |
| `schema.sql` | Supabase 用のテーブル定義 |

## セットアップ

### 1. Supabase でテーブルを作る

1. https://supabase.com でプロジェクトを作成
2. 左メニュー「SQL Editor」を開き、`schema.sql` の中身を貼り付けて実行

### 2. メール確認をオフにする(重要)

このアプリはユーザー名とパスワードだけで登録できるようにするため、内部で「ユーザー名@gmail.com」というメールを作っています(実際にメールは送りません)。

- Supabase の「Authentication」→「Sign In / Providers」→「Email」で **Confirm email をオフ**にして保存

### 3. config.js に接続情報を入れる

「Project Settings」→「API」の **Project URL** と **anon public key** を `config.js` に貼り付けます。
`service_role` キーは絶対に入れないでください。

> 登録時にメール形式のエラーが出る場合は、`config.js` の `USERNAME_EMAIL_DOMAIN` を別のドメインに変えてください。

### 4. GitHub にプッシュ

```bash
git init
git add .
git commit -m "VA-works"
git branch -M main
git remote add origin https://github.com/<ユーザー名>/<リポジトリ名>.git
git push -u origin main
```

### 5. Vercel でデプロイ

1. https://vercel.com にGitHubでログイン
2. 「Add New...」→「Project」でリポジトリを選ぶ
3. 設定はそのまま「Deploy」(ビルド設定は不要)

## 使い方

1. 右上の「ログイン / 新規登録」でユーザー登録(ユーザー名は半角英数字・_・- の3〜20文字、重複不可)
2. 「＋ 機材登録」でカテゴリ・製品名・メーカー・消費電力(電圧×電流で自動計算)・コネクター(種類・INPUT/OUTPUT・数)を登録
3. ライブラリの「＋ シートに追加」で機材をカードとして呼び出し、ドラッグで配置
4. カードを選ぶと右パネルで名前の変更・解像度・アクセサリー・接続先を登録(ポートの丸をドラッグしても接続できます)
   - 接続方法は **Single(1本)** と **Quad(4本)**。Quad は、この機材の出力ポート1つから、接続先機材の別々の INPUT ポート4つを選んで接続します。
   - シート上のカードを選ぶと右下にサイズ変更のつまみが出ます。ドラッグで幅と高さを変えられます。
   - 接続済みの丸をドラッグして別のポートに落とすと、つかんだ側が移ります。INPUT の丸はほかの INPUT に、OUTPUT の丸はほかの OUTPUT にだけ付け替えできます(相手側は動きません)。Quad の出力側の丸を移すと4本まとめて移ります。
   - 接続先の機材は、選んだコネクターの INPUT を持つ機材だけが候補に出ます(Quad は4ポート以上空いている機材のみ)。
5. イベント名・作成者を入力して「保存」(保存のたびにバージョンが +1 され、履歴に残ります)
6. 「出力」ボタンで出力(形式は「設定」で PNG / PDF を選択。PDF はブラウザの印刷画面から保存)
7. 「設定」→「出力先」で、ダウンロード / パソコンのフォルダ(エクスプローラー。Chrome・Edge) / Google ドライブ を選べます。フォルダ・ドライブへの出力ではPDFもA3横のPDFファイルとして直接保存されます
8. 「設定」で保存方法(手動 / 10分ごと自動 / 30分ごと自動)を変更。自動保存はログイン中で変更があるときだけ新しい版として保存します。設定はこのブラウザに保存されます

機材登録のコネクター欄は「INPUT/OUTPUT・種別(Loop/AUX/Mix)・コネクター種類」。各プルダウンの「＋ 追加」と、カテゴリの「＋ NewCategory」で選択肢を追加でき、全員が今後使えるよう Supabase(custom_options)に保存されます(schema.sql の④を実行済みであること)。

カテゴリは Visual(LED Screen〜Visual Accessories)と Audio(Console〜Audio Accessories)の2つの大枠に分かれ、ライブラリで大枠ごとに絞り込めます。

## 仕組みのメモ

- 機材ライブラリはだれでも閲覧できます。登録はログインが必要で、編集・削除は登録した本人のみです。
- プロジェクトはログインしたユーザーごとに個別保存されます(他の人からは見えません)。
- 接続できるのは「同じコネクター種類」の「出力 → 入力」です。線はすべて実線で、説明タグは付きません。
- 線はカードを避けて、直角に曲がる最短のルートで自動的に引かれます。線どうしは重ならないようにし(交差はします)、同じ出力ポートから出る Quad の線だけは、途中まで束ねて通ります。
- カードの位置と大きさは6px刻みに揃い、常にシートの内側に収まります。
- シートに置いたカードは、置いた時点の機材情報のコピーです。ライブラリ側を後から編集しても、既存の配線図は変わりません。


## Google ドライブへの出力を使うには(任意)

ブラウザだけではドライブに書き込めないため、自分用の小さな受け口(Google Apps Script)を1つ作ります。

1. https://script.google.com で新しいプロジェクトを作り、次のコードを貼る

```js
function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    var blob = Utilities.newBlob(Utilities.base64Decode(p.data), p.mimeType, p.name);
    var f = DriveApp.getFolderById(p.folderId).createFile(blob);
    return out({ ok: true, name: f.getName(), url: f.getUrl() });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}
function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
```

2. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」。実行ユーザー「自分」、アクセスできるユーザー「全員」でデプロイし、権限を承認する
3. 表示された「ウェブアプリのURL」(`https://script.google.com/macros/s/.../exec`)をコピー
4. アプリの「設定」→「出力先」→「Google ドライブ」を選び、**保存先フォルダのURL**(ドライブでフォルダを開いたときのURL)と**連携用URL**(手順3)を貼る

連携用URLは他人に教えないでください(知っている人は、あなたのドライブのフォルダにファイルを置けてしまいます)。
