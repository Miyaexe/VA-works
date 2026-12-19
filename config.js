// Supabase の設定。Project Settings → API からコピーして貼り付けてください。
// anon key は公開前提のキーです(データはRLSで保護されます)。service_role キーは絶対に入れないでください。
const CONFIG = {
  SUPABASE_URL: "https://xaqlxlkwlwgetqgybrrm.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhhcWx4bGt3bHdnZXRxZ3licnJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3OTEwMjAsImV4cCI6MjExMTM2NzAyMH0.7jJ7v68mUcedzt7aXvFnIF81WvOVrXY82GDSSnDcCgI",

  // ユーザー名ログイン用。ユーザー名から「ユーザー名@このドメイン」という内部用メールを作ります。
  // 実際にメールは送られません。登録時にメール形式エラーになる場合だけ変更してください。
  USERNAME_EMAIL_DOMAIN: "gmail.com",

  // Google ドライブへの出力に使う OAuth クライアントID(サイトの管理者が1回だけ設定。利用者の設定は不要)。
  // 空のままなら、設定画面の「Google ドライブ」は選べません。手順は README を参照。
  GOOGLE_CLIENT_ID: "",

  // 公開用サイトのアドレス(ホスト名)。ここに無い *.vercel.app は「開発用」として扱われ、公開ボタンが出ます。
  PROD_HOSTS: ["va-works.vercel.app", "va-works-sw-ad36.vercel.app"],

};
