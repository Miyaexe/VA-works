// 表示言語(日本語 / English)。画面に出る日本語を、English のときだけ画面側で英語に置き換える。
// 文字列は DOM(画面)に出た時点で置き換えるので、メッセージ・確認ダイアログ・配線図の文字・出力画像も同じ仕組みで切り替わる。
const I18N_EXACT = {
  "表で登録": "Register in table", "コネクター(クリックして選択)": "Connectors (click to choose)", "＋ コネクターを選ぶ": "+ Choose connectors", "＋ 入力": "+ Input", "＋ 出力": "+ Output", "閉じる": "Close",
  "表で一括登録": "Bulk register (table)", "機材を表で一括登録": "Bulk register equipment (table)", "＋ 行を追加": "+ Add row", "複製": "Copy",
  "登録済みの内容を確認する": "View registered details", "今回の入力内容を確認する": "View what you entered", "製品名": "Product name", "メーカー": "Maker", "カテゴリー": "Category", "定格電圧": "Rated voltage", "定格電流": "Rated current", "消費電力": "Power", "コネクター": "Connectors",
  "一度 .vawk ファイルに保存すると、以降はそのファイルへ自動的に上書き保存します。": "Once saved to a .vawk file, changes are automatically written back to that file.",
  "アップデートがあります": "Update available", "アップデート内容": "What's new", "後で": "Later", "(アップデート内容の記載はありません)": "(No release notes)",
  "名前が重複しています": "Duplicate name", "同じ名前の機材がすでに登録されています。処理方法を選択してください。": "An item with the same name already exists. What would you like to do?",
  "この内容で登録": "Register", "別の機材として新しく登録する": "Register as a new item", "同じ名前の機材が複数登録されます": "There will be several items with the same name",
  "この機材をそのまま保存する": "Save this item as is", "名前を変更せず、現在の機材を更新します": "Update the current item, keeping the same name",
  "VA-works 配線図作成": "VA-works Wiring Diagram",
  "メモ(任意・30字まで)": "Note (optional, max 30 chars)", "例: 配線を修正した": "e.g. Fixed wiring",
  "メモは、この保存の版に付きます。「開く」→「履歴」で見られます。": "The note is attached to this saved version. See it under Open → History.",
  "イベント名": "Event name", "会場名": "Venue", "会場: ": "Venue: ", "作成者": "Author", "● 未保存の変更": "● Unsaved changes",
  "新規": "New", "開く": "Open", "保存": "Save", "出力": "Export", "設定": "Settings",
  "機材ライブラリ": "Equipment library", "＋ 機材登録": "+ Add equipment",
  "製品名・メーカーで検索": "Search by name / maker", "すべてのカテゴリ": "All categories",
  "画面に合わせる": "Fit to screen",
  "丸をドラッグして接続(接続済みの丸は接続先を付け替え) / 選択中のカードは右下をドラッグでサイズ変更 / 線をドラッグで移動・右クリックで削除":
    "Drag a circle to connect (drag a connected circle to re-route) / drag the bottom-right corner of the selected card to resize / drag a wire to move it, right-click to delete",
  "丸をドラッグして接続(接続済みの丸は接続先を付け替え) / 選択中のカードは右下をドラッグでサイズ変更 / ホイール押し込みドラッグでシート移動 / Ctrl+スクロールで拡大縮小":
    "Drag a circle to connect (drag a connected circle to re-route) / drag the bottom-right corner of the selected card to resize / middle-button drag to pan the sheet / Ctrl+scroll to zoom",
  "丸をドラッグして接続(接続済みの丸は接続先を付け替え) / 選択中のカードは右下をドラッグでサイズ変更 / 線をクリックで削除":
    "Drag a circle to connect (drag a connected circle to re-route) / drag the bottom-right corner of the selected card to resize / click a wire to delete",
  "ログイン": "Log in", "新規登録": "Sign up", "半角英数字・_・- の3〜20文字": "3–20 chars: letters, digits, _ and -",
  "6文字以上": "6+ characters", "キャンセル": "Cancel",
  "機材を登録": "Add equipment", "機材を編集": "Edit equipment", "カテゴリ": "Category", "製品名": "Product name", "メーカー": "Maker",
  "定格電圧 (V)": "Rated voltage (V)", "定格電流 (A)": "Rated current (A)", "消費電力 (W)": "Power (W)",
  "電圧×電流で自動計算(手入力も可)": "Auto-calculated from V × A (manual entry OK)",
  "コネクター": "Connectors", "＋ コネクターを追加": "+ Add connector",
  "選択肢を追加": "Add option", "名前": "Name", "追加": "Add",
  "保存したプロジェクト": "Saved projects", "閉じる": "Close",
  "ユーザー名": "Username", "パスワード": "Password",
  "config.js に Supabase の URL と anon key を設定してください(README をご参照ください)。設定が完了するまで、機材の登録・保存はご利用いただけません。":
    "Please set the Supabase URL and anon key in config.js (see README). Equipment registration and saving are unavailable until then.",
  "ファイル保存": "Save file", "パソコンに .vawk ファイルとして保存": "Save to this computer as a .vawk file", "パソコンのファイルから開く(.vawk)": "Open from a file on this computer (.vawk)", "「ファイル保存」で作った .vawk ファイルを、エクスプローラーから選んで開きます。": "Pick a .vawk file made with “Save file” from your file explorer.", "クラウドに保存したプロジェクト": "Projects saved in the cloud", "ログインすると、クラウドに保存したプロジェクトも開けます。": "Sign in to also open projects saved in the cloud.", "ファイルを読み込めませんでした(.vawk ファイルではありません)": "Couldn't read the file (not a .vawk file)",
  "お気に入りだけ表示": "Show favorites only", "お気に入りの機材はありません(♡で追加できます)": "No favorite equipment (add with ♡)", "お気に入り": "Favorite",
  "アカウント": "Account", "出力サイズ": "Export size", "PDF(横向き)": "PDF (landscape)", "A2(594×420mm・横)": "A2 (594×420 mm, landscape)", "A3(420×297mm・横)": "A3 (420×297 mm, landscape)", "A4(297×210mm・横)": "A4 (297×210 mm, landscape)", "PDFの用紙サイズと、PNGの大きさ(画素数)が変わります。配線図の中身は、どのサイズでも同じ配置です。": "Changes the PDF paper size and the PNG pixel size. The layout is the same at every size.", "出力形式": "Export format", "出力先": "Export destination", "保存設定": "Save settings", "自動保存": "Auto-save", "保存先": "Save to", "クラウド": "Cloud", "ファイル(.vawk)": "File (.vawk)",
  "手動保存のみ": "Manual save only", "10分ごとに自動保存": "Auto-save every 10 min", "30分ごとに自動保存": "Auto-save every 30 min",
  "自動保存は、ログイン中で未保存の変更があるときだけ行います。保存のたびにバージョンが +1 されます。":
    "Auto-save runs only while logged in and when there are unsaved changes. Each save increases the version by 1.",
  "PNG(画像)": "PNG (image)", "PDF(A3横)": "PDF (A3 landscape)",
  "上部の「出力」ボタンで、ここで選んだ形式で書き出します。": "The Export button at the top uses the format chosen here.",
  "パソコンのフォルダ": "Folder on this computer",
  "フォルダを選ぶ": "Choose folder", "Google ドライブに保存(現在準備中)": "Save to Google Drive (coming soon)",
  "フォルダ・ドライブへの出力では、PDFは印刷画面を使わず、選んだサイズのPDFファイルとして直接保存します。":
    "When saving to a folder or Drive, PDFs are written directly as PDF files in the chosen size without the print dialog.",
  "設定はアカウントごとに保存されます(ログイン中のみ。フォルダの選択だけはこのパソコンに保存)。": "Settings are saved per account (while signed in; only the folder choice stays on this computer).",
  "合計消費電力:": "Total power:", "Ver. —(未保存)": "Ver. — (unsaved)",
  "のすべてのカテゴリ": " – all categories", "すべて": "All",
  "該当する機材はありません": "No matching equipment", "機材はまだ登録されていません": "No equipment registered yet",
  "その他": "Other", "＋ シートに追加": "+ Add to sheet", "編集": "Edit", "削除": "Delete",
  "このポートはすでに接続されています": "That port is already connected",
  "接続できません(コネクターの種類、または入力/出力の組み合わせが合いません)": "Cannot connect (connector type or input/output combination does not match)",
  "Quad は BNC コネクターのみ対応しています": "Quad is available for BNC connectors only",
  "Quad は、この機材の出力ポートを、重複しないように4つ選択してください": "For Quad, choose 4 different output ports on this equipment",
  "Quad は接続先のポートを、重複しないように4つ選択してください": "For Quad, choose 4 different target ports",
  "この機材のポートは選択できません": "This equipment's port cannot be selected",
  "接続できない組み合わせがあります(同じ種類のコネクター同士を選択してください)": "Some pairs cannot connect (pair ports of the same connector type)",
  "左のライブラリで「＋ シートに追加」を押すと、ここに機材が並びます。カードをクリックすると、解像度・アクセサリー・接続先を登録できます。":
    "Press “+ Add to sheet” in the library to list equipment here. Click a card to set resolution, accessories and connections.",
  "選択": "Selected", "選択解除": "Deselect", "シートから外す": "Remove from sheet",
  "このカードをシートから外してもよろしいですか?(接続も削除されます)": "Remove this card from the sheet? (Its connections will be deleted too)",
  "シート上の名前": "Name on sheet", "解像度": "Resolution", "フレームレート": "Frame rate", "アクセサリー": "Accessories",
  "アクセサリーはありません": "No accessories", "例: Flight case / 吊りフレーム": "e.g. Flight case / Hanging frame",
  "接続先の登録": "Connections", "接続はまだありません": "No connections yet",
  "接続するには、シートにもう1台機材を追加してください。": "Add another equipment to the sheet to connect.",
  "出力に使用できる空きポートがありません。": "No free output ports.",
  "Single(1本)": "Single (1 line)", "Quad(4本・BNCのみ)": "Quad (4 lines, BNC only)",
  "接続を追加": "Add connection", "この機材のポート(出力)": "This equipment's port (output)", "接続先のポート": "Target port",
  "出力ポートは、重複しないように4つ選択してください。": "Choose 4 different output ports.",
  "選択した出力と同じコネクターの空き INPUT を備えた機材が、シート上にありません。": "No equipment on the sheet has a free INPUT of the same connector.",
  "Quad には、空いている BNC 出力ポートが4つ必要です": "Quad needs 4 free BNC output ports",
  "この機材の出力ポートを選択してください": "Choose this equipment's output ports",
  "この機材の出力ポートは、重複しないように選択してください": "Choose different output ports",
  "接続先のポートを選択してください": "Choose the target ports", "接続先のポートは、重複しないように選択してください": "Choose different target ports",
  "接続方法": "Connection type", "接続先の機材": "Target equipment",
  "このポートはすでに接続されています": "That port is already connected",
  "OUTPUT の接続点は、別の OUTPUT の接続点にのみ付け替えできます": "An OUTPUT circle can only be moved to another OUTPUT circle",
  "INPUT の接続点は、別の INPUT の接続点にのみ付け替えできます": "An INPUT circle can only be moved to another INPUT circle",
  "接続相手と同じ機材には付け替えできません": "Cannot move onto the same equipment as the other end",
  "接続を付け替えました": "Connection moved", "この接続を削除してもよろしいですか?": "Delete this connection?",
  "配線を自動ルートに戻しました": "Wire reset to automatic routing",
  "接続を解除しました(Quad は4本とも)": "Connection removed (all 4 Quad lines)", "接続を解除しました": "Connection removed",
  "config.js に Supabase の接続情報を設定してください": "Please set up Supabase in config.js",
  "この操作にはログインが必要です": "You need to log in for this action", "名前を入力してください": "Please enter a name",
  "カードに Dante Primary / Dante Secondary が追加されます(LAN として接続できます)": "Dante Primary / Dante Secondary will be added to the card (connectable as LAN)",
  "選択すると、カードに Dante Primary / Dante Secondary が追加されます": "Press to add Dante Primary / Dante Secondary to the card",
  "新しいカテゴリー": "New category", "大枠": "Group", "＋ 追加": "+ Add", "新しい": "New ", "向き": "Direction",
  "入力として扱う": "Treat as input", "出力として扱う": "Treat as output", "入出力どちらも": "Both input and output",
  "種別なし": "No type", "種別(Loop/AUX/Mix)": "Type (Loop/AUX/Mix)", "コネクター種類": "Connector type",
  "コネクターが未登録です": "No connectors registered", "製品名を入力してください": "Please enter a product name",
  "機材を更新しました": "Equipment updated", "機材を登録しました": "Equipment added", "登録してログイン": "Sign up & log in",
  "ユーザー名は半角英数字・_・- の3〜20文字で入力してください(大文字と小文字は区別されません)": "Username must be 3–20 characters: letters, digits, _ and - (case-insensitive)",
  "パスワードは6文字以上で設定してください": "Password must be at least 6 characters",
  "このユーザー名はすでに使用されています": "This username is already taken",
  "登録は完了しましたが、Supabase の「Confirm email」が有効なためログインできません。README の手順2をご確認ください": "Signed up, but login is blocked because Supabase “Confirm email” is on. See README step 2.",
  "ユーザー名またはパスワードが正しくありません": "Wrong username or password", "ログインしました": "Logged in",
  "ログアウト": "Log out", "ログイン / 新規登録": "Log in / Sign up", "ログアウトしました": "Logged out",
  "このプロジェクトを更新できません。「新規」から作り直してください": "This project can't be updated. Please start again with “New”.",
  "読み込み中...": "Loading...", "保存されたプロジェクトはありません": "No saved projects", "(無題)": "(Untitled)", "無題": "Untitled",
  "履歴": "History", "未保存の変更があります。破棄してファイルを開いてもよろしいですか?": "You have unsaved changes. Discard and open?",
  "この版を読み込む": "Load this version", "未保存の変更があります。破棄して読み込みますか?": "You have unsaved changes. Discard and load?",
  "画像の生成に失敗しました": "Failed to create the image", "PNGの書き出しに失敗しました": "Failed to export PNG",
  "このブラウザではフォルダを指定できません(Chrome / Edge をご利用ください)": "This browser can't pick a folder (use Chrome / Edge)",
  "フォルダを設定できませんでした": "Could not set the folder",
  "出力先のフォルダが未設定です。設定画面で選んでください": "No export folder set. Choose one in Settings.",
  "フォルダへの書き込みが許可されませんでした": "Writing to the folder was not allowed",
  "フォルダは未選択です": "No folder selected",
  "「フォルダを選ぶ」で、パソコンの保存先(エクスプローラーのフォルダ)を指定します。": "Use “Choose folder” to pick where files are saved on this computer.",
  "このブラウザではフォルダの指定ができません。Chrome / Edge をお使いください。": "This browser can't pick a folder. Please use Chrome / Edge.",
  "未保存の変更があります。破棄して新規作成してもよろしいですか?": "You have unsaved changes. Discard and create a new project?",
  "解像度:": "Resolution:", "消費電力:": "Power:", "(未設定)": "(not set)", "イベント名:": "Event:", "作成者:": "Author:",
  // アカウント画面
  "ログインすると、ユーザー名とパスワードを変更できます。": "Log in to change your username and password.",
  "現在のユーザー名": "Current username", "新しいユーザー名": "New username", "ユーザー名を変更": "Change username",
  "ユーザー名の変更": "Change username", "パスワードの変更": "Change password",
  "現在のパスワード": "Current password", "新しいパスワード": "New password", "新しいパスワード(確認)": "New password (confirm)", "パスワードを変更": "Change password",
  "機材リストをExcelで保存": "Save equipment list (Excel)", "シート上の機材をExcelファイルで保存": "Save the equipment on the sheet as an Excel file", "シート上に機材がありません": "There is no equipment on the sheet",
  "出力する内容": "Items to export", "プロジェクトファイル(.vawk)": "Project file (.vawk)", "配線図": "Wiring diagram", "機材リスト(Excel)": "Equipment list (Excel)", "配線図の出力設定": "Wiring diagram export settings", "ZIPで出力": "Export as ZIP",
  "バージョン情報": "Version info", "最新のバージョンです": "You are on the latest version.", "アップデート": "Update", "更新を確認しています...": "Checking for updates...",
  "走査方式": "Scan type", "未選択": "Not set", "プログレッシブ": "Progressive", "インターレース": "Interlaced",
  "カテゴリー": "Categories", "カテゴリーの追加": "Add category", "カテゴリーの編集": "Edit categories", "カテゴリー名": "Category name", "追加": "Add", "削除": "Delete",
  "テーマ": "Theme", "ライト": "Light", "ダーク": "Dark", "端末の設定に合わせる": "Match this device",
  "言語": "Language", "表示する言語を選びます。": "Choose the display language.",
  "お問い合わせ": "Contact", "ヘルプ": "Help", "マニュアル": "Manual", "マニュアルを開く": "Open manual", "アプリの操作方法をご覧いただけます。": "Read how to use the app (Japanese).", "最新の内容を取得できませんでした(前回の内容を表示しています)": "Couldn't get the latest version (showing the previous one)", "マニュアルを読み込めませんでした。インターネット接続をご確認ください": "Couldn't load the manual. Check your internet connection.", "不具合のご報告やご要望は、こちらからお送りください。": "Send bug reports and requests here.",
  "ユーザー名": "Username", "お問い合わせ内容": "Message", "送信": "Send",
  "ユーザー名とお問い合わせ内容を入力してください": "Enter your username and message",
  "送信できませんでした。時間をおいて再度お試しください。": "Could not send. Please try again later",
  "お問い合わせを送信しました。ご連絡ありがとうございます。": "Sent. Thank you.",
  "現在のユーザー名と同じです": "That is already your username",
  "ユーザー名を変更しました": "Username changed", "パスワードを変更しました": "Password changed",
  "現在のパスワードが正しくありません": "Current password is wrong", "新しいパスワードが一致しません": "New passwords don't match",
  "ユーザー名を変更できませんでした": "Could not change the username", "パスワードを変更できませんでした": "Could not change the password",
};

// 文字列の一部が変わるもの(名前・数字などを含む)
const I18N_PATTERNS = [
  [/^最終更新: (.*)$/, "Last updated: $1"],
  [/^シート上の機材 \((\d+)台\)$/, "Equipment on sheet ($1)"],
  [/^合計消費電力: (.*)$/, "Total power: $1"],
  [/^解像度: (.*)$/, "Resolution: $1"], [/^消費電力: (.*)$/, "Power: $1"],
  [/^イベント名: (.*)$/, "Event: $1"], [/^作成者: (.*)$/, "Author: $1"],
  [/^…ほか(\d+)件$/, "…and $1 more"],
  [/^機材の読み込みに失敗しました: (.*)$/, "Failed to load equipment: $1"],
  [/^「(.*)」をライブラリから削除してもよろしいですか\?\(シート上のカードは残ります\)$/, "Delete “$1” from the library? (Cards on the sheet remain)"],
  [/^削除に失敗しました: (.*)$/, "Failed to delete: $1"],
  [/^コネクターの種類が違います\((.*)\)$/, "Connector types differ ($1)"],
  [/^「(.*)」はすでにあります$/, "“$1” already exists"],
  [/^追加できませんでした: (.*)$/, "Could not add: $1"],
  [/^「(.*)」を追加しました$/, "Added “$1”"],
  [/^保存に失敗しました: (.*)$/, "Failed to save: $1"],
  [/^自動保存に失敗しました: (.*)$/, "Auto-save failed: $1"],
  [/^履歴の保存に失敗しました: (.*)$/, "Failed to save history: $1"],
  [/^自動保存しました\(Ver\.(\d+)\)$/, "Auto-saved (Ver.$1)"],
  [/^Ver\.(\d+) を保存しました$/, "Saved Ver.$1"],
  [/^読み込みに失敗しました: (.*)$/, "Failed to load: $1"],
  [/^「(.*)」を開きました$/, "Opened “$1”"],
  [/^「(.*)」を履歴ごと削除しますか\?\(元に戻せません\)$/, "Delete “$1” with all its history? (Cannot be undone)"],
  [/^Ver\.(\d+) を読み込みました。保存すると Ver\.(\d+) になります$/, "Loaded Ver.$1. Saving will make it Ver.$2"],
  [/^出力先のフォルダ「(.*)」を設定しました$/, "Export folder set to “$1”"],
  [/^「(.*)」に保存しました: (.*)$/, "Saved to “$1”: $2"],
  [/^Google ドライブの「VA-works」フォルダに保存しました: (.*)$/, "Saved to the “VA-works” folder in Google Drive: $1"],
  [/^出力に失敗しました: (.*)$/, "Export failed: $1"],
  [/^自動保存: (\d+)分ごと$/, "Auto-save: every $1 min"],
  [/^選択中: (.*)$/, "Selected: $1"],
  [/^(.*)の接続$/, "$1 connections"],
  [/^新しい(.*)$/, "New $1"],
  [/^この機材のポート\(出力\) (\d)$/, "This equipment's port (output) $1"],
  [/^接続先のポート (\d)$/, "Target port $1"],
  [/^(.*) → Quad (.*) \/ (.*)$/, "$1 → Quad $2 / $3"],
];

let I18N_LANG = "ja";
const I18N_ORIG = new WeakMap(); // 日本語の元の文字(ノード → 元の文字)

function tr(s) {
  return I18N_LANG === "en" ? trEn(s) : s;
}

function trEn(s) {
  if (typeof s !== "string") return s;
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
  const core = m[2];
  if (!core) return s;
  let out = I18N_EXACT[core];
  if (out === undefined) {
    for (const [re, rep] of I18N_PATTERNS) {
      if (re.test(core)) { out = core.replace(re, rep); break; }
    }
  }
  if (out === undefined) return s;
  out = out.replace(/\(未設定\)/g, "(not set)");
  return m[1] + out + m[3];
}

const I18N_ATTRS = ["placeholder", "title", "aria-label"];

function i18nNode(node) {
  if (node.nodeType === 3) {
    const orig = I18N_ORIG.has(node) ? I18N_ORIG.get(node) : node.nodeValue;
    // 値が変わっていたら(画面側が書き換えた)、新しい文字を元の文字として扱う
    const cur = node.nodeValue;
    const prevTr = I18N_ORIG.has(node) ? trEn(I18N_ORIG.get(node)) : null;
    const base = prevTr !== null && cur === prevTr ? orig : cur;
    const out = I18N_LANG === "en" ? tr(base) : base;
    if (out !== cur) node.nodeValue = out;
    if (I18N_LANG === "en" && out !== base) I18N_ORIG.set(node, base);
    else I18N_ORIG.delete(node);
  } else if (node.nodeType === 1) {
    I18N_ATTRS.forEach((a) => {
      if (!node.hasAttribute(a)) return;
      const k = "i18n" + a.replace(/-/g, "");
      const cur = node.getAttribute(a);
      const base = node.dataset && node.dataset[k] !== undefined && trEn(node.dataset[k]) === cur ? node.dataset[k] : cur;
      const out = I18N_LANG === "en" ? tr(base) : base;
      if (out !== cur) node.setAttribute(a, out);
      if (I18N_LANG === "en" && out !== base) node.dataset[k] = base;
      else if (node.dataset) delete node.dataset[k];
    });
    node.childNodes.forEach(i18nNode);
  }
}

let i18nObserver = null;
function i18nStart() {
  if (i18nObserver || typeof MutationObserver === "undefined") return;
  i18nObserver = new MutationObserver((muts) => {
    if (I18N_LANG !== "en") return;
    i18nObserver.disconnect();
    muts.forEach((m) => {
      if (m.type === "characterData") i18nNode(m.target);
      else if (m.type === "attributes") i18nNode(m.target);
      else m.addedNodes.forEach(i18nNode);
    });
    i18nObserver.observe(document.body, I18N_OPTS);
    fitButtonsSoon();
  });
  i18nObserver.observe(document.body, I18N_OPTS);
}
const I18N_OPTS = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS };

function setLanguage(lang) {
  I18N_LANG = lang === "en" ? "en" : "ja";
  document.documentElement.lang = I18N_LANG;
  if (i18nObserver) i18nObserver.disconnect();
  i18nNode(document.body);
  document.title = I18N_LANG === "en" ? tr("VA-works 配線図作成") : "VA-works 配線図作成";
  if (i18nObserver) i18nObserver.observe(document.body, I18N_OPTS);
  fitButtonsSoon();
}

// 確認ダイアログの文言も切り替える
const i18nConfirm = window.confirm.bind(window);
window.confirm = (m) => i18nConfirm(tr(m));

// ---------- 言語を切り替えてもボタンの大きさが変わらないようにする ----------
// English のときは、日本語のときと同じ幅にそろえ、入りきらない文字は大きさ(font-size)を小さくして収める。
function jaTextOf(el) {
  let ja = "", changed = false;
  const walk = (n) => {
    if (n.nodeType === 3) {
      if (I18N_ORIG.has(n)) { ja += I18N_ORIG.get(n); changed = true; } else ja += n.nodeValue;
    } else if (n.nodeType === 1) n.childNodes.forEach(walk);
  };
  walk(el);
  return changed ? ja : null;
}

function fitButtons() {
  const btns = [...document.querySelectorAll("button")].filter((b) => b.offsetParent !== null);
  // 1) 前回の調整を戻し、日本語での幅を測る(読み取りだけをまとめて行う)
  btns.forEach((b) => { b.style.width = ""; b.style.fontSize = ""; b.style.whiteSpace = ""; b.style.overflow = ""; b.style.height = ""; b.style.paddingLeft = ""; b.style.paddingRight = ""; });
  const jobs = [];
  if (I18N_LANG === "en") {
    btns.forEach((b) => {
      const ja = jaTextOf(b);
      if (ja === null) return;
      const c = b.cloneNode(false);
      c.removeAttribute("id");
      c.style.cssText = "position:absolute;visibility:hidden;width:auto;white-space:nowrap;left:0;top:0;";
      c.textContent = ja;
      b.parentNode.insertBefore(c, b);
      const cr = c.getBoundingClientRect();
      const cs = getComputedStyle(b), ps = getComputedStyle(b.parentNode);
      // 幅が周りの配置で決まるボタン(横いっぱいに広がる・等分される)は幅を固定せず、文字だけ収める
      const layoutWidth = parseFloat(cs.flexGrow) > 0 || ps.flexDirection === "column" || ps.display === "grid";
      jobs.push({ b, c, w: cr.width, h: cr.height, grow: layoutWidth });
    });
    jobs.forEach((j) => j.c.remove());
    // 2) 幅をそろえてから、はみ出す分だけ文字を小さくする
    jobs.forEach((j) => {
      j.b.style.whiteSpace = "nowrap"; j.b.style.overflow = "hidden";
      if (!j.grow) j.b.style.width = j.w + "px";
      j.b.style.height = j.h + "px";
    });
    // 文字がはみ出す分だけ、まず左右の余白を詰め、それでも足りなければ文字を小さくする
    jobs.forEach((j) => {
      if (j.b.scrollWidth > j.b.clientWidth + 0.5) { j.b.style.paddingLeft = "4px"; j.b.style.paddingRight = "4px"; }
    });
    jobs.forEach((j) => {
      let fs = parseFloat(getComputedStyle(j.b).fontSize);
      while (j.b.scrollWidth > j.b.clientWidth + 0.5 && fs > 9) { fs -= 0.5; j.b.style.fontSize = fs + "px"; }
    });
  }
}

let fitQueued = false;
function fitButtonsSoon() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    if (i18nObserver) i18nObserver.disconnect();
    try { fitButtons(); } finally { if (i18nObserver) i18nObserver.observe(document.body, I18N_OPTS); }
  });
}
(function () {
  const sm = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { const r = sm.apply(this, arguments); fitButtonsSoon(); return r; };
})();
