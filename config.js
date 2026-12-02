// Supabase の設定。Project Settings → API からコピーして貼り付けてください。
// anon key は公開前提のキーです(データはRLSで保護されます)。service_role キーは絶対に入れないでください。
const CONFIG = {
  SUPABASE_URL: "https://xaqlxlkwlwgetqgybrrm.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhhcWx4bGt3bHdnZXRxZ3licnJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3OTEwMjAsImV4cCI6MjExMTM2NzAyMH0.7jJ7v68mUcedzt7aXvFnIF81WvOVrXY82GDSSnDcCgI",

  // ユーザー名ログイン用。ユーザー名から「ユーザー名@このドメイン」という内部用メールを作ります。
  // 実際にメールは送られません。登録時にメール形式エラーになる場合だけ変更してください。
  USERNAME_EMAIL_DOMAIN: "gmail.com",

  // Google ドライブへの出力に使う OAuth クライアントID(任意)。空のままならドライブ出力は使えません。
  // Google Cloud で「ウェブ アプリケーション」の OAuth クライアントを作り、承認済みの JavaScript 生成元にサイトのURLを入れます。
  GOOGLE_CLIENT_ID: "",
};
