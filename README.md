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

このアプリはユーザー名とパスワードだけで登録できるようにするため、内部で「ユーザー名@example.com」というメールを作っています(実際にメールは送りません)。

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
2. 「＋ 機材登録」でカテゴリ・製品名・メーカー・消費電力(電圧×電流で自動計算)・コネクターを登録
3. ライブラリの「＋ シートに追加」で機材をカードとして呼び出し、ドラッグで配置
4. カードを選ぶと右パネルで解像度・アクセサリー・接続先を登録(ポートの丸をドラッグしても接続できます)
5. イベント名・作成者を入力して「保存」(保存のたびにバージョンが +1 され、履歴に残ります)
6. 「A3印刷 / PDF」または「PNG」で出力

## 仕組みのメモ

- 機材ライブラリはだれでも閲覧できます。登録はログインが必要で、編集・削除は登録した本人のみです。
- プロジェクトはログインしたユーザーごとに個別保存されます(他の人からは見えません)。
- 接続できるのは「同じコネクター種類」の「出力 → 入力」です。BNC の規格違い(例: 12G と 3G)などは破線で警告表示されます。
- シートに置いたカードは、置いた時点の機材情報のコピーです。ライブラリ側を後から編集しても、既存の配線図は変わりません。
