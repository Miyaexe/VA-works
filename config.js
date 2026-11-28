// Supabase の設定。Project Settings → API からコピーして貼り付けてください。
// anon key は公開前提のキーです(データはRLSで保護されます)。service_role キーは絶対に入れないでください。
const CONFIG = {
  SUPABASE_URL: "https://xaqlxlkwlwgetqgybrrm.supabase.co",
  SUPABASE_ANON_KEY: "YOUR_ANON_KEY",

  // ユーザー名ログイン用。ユーザー名から「ユーザー名@このドメイン」という内部用メールを作ります。
  // 実際にメールは送られません。登録時にメール形式エラーになる場合だけ変更してください。
  USERNAME_EMAIL_DOMAIN: "example.com",
};
