import { createClient } from "npm:@supabase/supabase-js@2";

// 開発用(dev)から公開用(main)への反映・履歴・ロールバック。管理者(admins)だけが使える。
const OWNER = "Miyaexe";
const REPO = "va-works";
const GH = `https://api.github.com/repos/${OWNER}/${REPO}`;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Fail extends Error {
  constructor(public code: string, msg: string, public status = 400) { super(msg); }
}

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function gh(path: string, init: RequestInit = {}) {
  const token = Deno.env.get("GITHUB_TOKEN");
  if (!token) throw new Fail("no_token", "GitHub のトークン(GITHUB_TOKEN)がまだ設定されていません", 500);
  const res = await fetch(GH + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "va-works-publish",
      "Content-Type": "application/json",
    },
  });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { message: text }; }
  if (!res.ok) throw new Fail("github", `GitHub: ${res.status} ${body?.message || ""}`, 502);
  return body;
}

const refSha = async (branch: string) => (await gh(`/git/ref/heads/${branch}`)).object.sha as string;
const treeOf = async (sha: string) => (await gh(`/git/commits/${sha}`)).tree.sha as string;

async function compare(base: string, head: string) {
  if (base === head) return { commits: [], files: [], total: 0 };
  const c = await gh(`/compare/${base}...${head}`);
  return {
    total: c.total_commits ?? (c.commits || []).length,
    commits: (c.commits || []).slice(-100).map((x: any) => ({
      sha: x.sha.slice(0, 7),
      message: String(x.commit.message).split("\n")[0],
      date: x.commit.author?.date,
    })),
    files: (c.files || []).slice(0, 300).map((f: any) => ({
      name: f.filename, status: f.status, add: f.additions, del: f.deletions,
    })),
  };
}

async function latestRelease() {
  const { data } = await db.from("releases").select("id,kind,version,dev_sha,main_sha,created_at").order("created_at", { ascending: false }).limit(1);
  return data && data[0] ? data[0] : null;
}

async function nextVersion() {
  const { count } = await db.from("releases").select("id", { count: "exact", head: true }).eq("kind", "publish");
  return `v1.${count ?? 0}`;
}

async function previewUrlFor(sha: string): Promise<string | null> {
  try {
    const ds = await gh(`/deployments?sha=${sha}&per_page=10`);
    for (const d of ds) {
      const ss = await gh(`/deployments/${d.id}/statuses?per_page=5`);
      const ok = ss.find((s: any) => s.state === "success" && (s.environment_url || s.target_url));
      if (ok) return ok.environment_url || ok.target_url;
    }
  } catch { /* プレビューURLが取れなくても公開は続ける */ }
  return null;
}

async function moveMain(parent: string, tree: string, message: string, tagBase: string) {
  const commit = await gh("/git/commits", { method: "POST", body: JSON.stringify({ message, tree, parents: [parent] }) });
  await gh("/git/refs/heads/main", { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  let tag = "release-" + tagBase.replace(/[^\w.\-]+/g, "-").slice(0, 50);
  try {
    await gh("/git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/tags/${tag}`, sha: commit.sha }) });
  } catch {
    tag = `${tag}-${Date.now()}`;
    await gh("/git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/tags/${tag}`, sha: commit.sha }) });
  }
  return { sha: commit.sha as string, tag };
}

async function handle(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u, error: ue } = await db.auth.getUser(jwt);
  if (ue || !u?.user) throw new Fail("auth", "ログインしてください", 401);
  const { data: adm } = await db.from("admins").select("user_id").eq("user_id", u.user.id).maybeSingle();
  if (!adm) throw new Fail("forbidden", "公開できるのは管理者だけです", 403);

  const body = await req.json().catch(() => ({}));
  const action = body.action;

  if (action === "status") {
    const latest = await latestRelease();
    const [devSha, mainSha] = await Promise.all([refSha("dev"), refSha("main")]);
    const base = latest ? latest.dev_sha : mainSha;
    const changes = await compare(base, devSha);
    const same = (await treeOf(devSha)) === (await treeOf(mainSha));
    return { ok: true, devSha: devSha.slice(0, 7), mainSha: mainSha.slice(0, 7), changes, sameAsLive: same, nextVersion: await nextVersion(), live: latest ? { id: latest.id, version: latest.version, kind: latest.kind } : null };
  }

  if (action === "publish") {
    const version = String(body.version || "").trim();
    const notes = String(body.notes || "").trim().slice(0, 1000);
    if (!/^[\w.\-+() ぁ-んァ-ヶ一-龠]{1,40}$/.test(version)) throw new Fail("bad_version", "バージョンは40文字までの英数字・日本語・. - + ( ) で入力してください");
    // アップデート内容は必ず書く(PCアプリの更新通知と、Releases の説明文に使う)
    if (!notes) throw new Fail("no_notes", "アップデート内容を入力してください(PCアプリの更新通知に表示されます)");
    const screenshot = typeof body.screenshot === "string" && body.screenshot.startsWith("data:image/") && body.screenshot.length < 600000 ? body.screenshot : null;
    const { data: dup } = await db.from("releases").select("id").eq("version", version).maybeSingle();
    if (dup) throw new Fail("dup", `「${version}」はすでに使われています`);
    const latest = await latestRelease();
    const [devSha, mainSha] = await Promise.all([refSha("dev"), refSha("main")]);
    const devTree = await treeOf(devSha);
    if (devTree === (await treeOf(mainSha))) throw new Fail("nochange", "公開用と同じ内容です(公開する変更がありません)");
    const changes = await compare(latest ? latest.dev_sha : mainSha, devSha);
    const preview = await previewUrlFor(devSha);
    // コミットの説明に「【アップデート内容】」として全文を入れる(Windows 版の作成ワークフローが Releases の説明文に使う)
    const moved = await moveMain(mainSha, devTree, `公開 ${version}: ${notes.split("\n")[0]}\n\n【アップデート内容】\n${notes}\n\n開発用 ${devSha} から反映`, version);
    const { data: row, error } = await db.from("releases").insert({
      kind: "publish", version, notes, changes, dev_sha: devSha, main_sha: moved.sha, tag: moved.tag,
      preview_url: preview, screenshot, created_by: u.user.id,
    }).select("id,version").single();
    if (error) throw new Fail("db", "公開は完了しましたが、履歴の保存に失敗しました: " + error.message, 500);
    return { ok: true, release: row, tag: moved.tag };
  }

  if (action === "rollback") {
    const { data: target } = await db.from("releases").select("*").eq("id", String(body.release_id || "")).maybeSingle();
    if (!target) throw new Fail("notfound", "その履歴が見つかりません", 404);
    const mainSha = await refSha("main");
    const tTree = await treeOf(target.main_sha);
    if (tTree === (await treeOf(mainSha))) throw new Fail("nochange", "すでにその版が公開されています");
    const label = `${target.version} へロールバック`;
    const moved = await moveMain(mainSha, tTree, `ロールバック: ${target.version}\n\n公開用を ${target.version} の内容に戻しました`, "rollback-" + target.version + "-" + Date.now());
    const { data: row, error } = await db.from("releases").insert({
      kind: "rollback", version: label + " (" + new Date().toISOString().slice(0, 16).replace("T", " ") + ")",
      notes: String(body.notes || "").slice(0, 1000), changes: { rollbackTo: target.version },
      dev_sha: target.dev_sha, main_sha: moved.sha, tag: moved.tag, preview_url: target.preview_url,
      screenshot: target.screenshot, rollback_of: target.id, created_by: u.user.id,
    }).select("id,version").single();
    if (error) throw new Fail("db", "ロールバックは完了しましたが、履歴の保存に失敗しました: " + error.message, 500);
    return { ok: true, release: row };
  }

  throw new Fail("bad_action", "不明な操作です");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    return json(await handle(req));
  } catch (e) {
    if (e instanceof Fail) return json({ ok: false, code: e.code, error: e.message }, e.status);
    return json({ ok: false, code: "error", error: String((e as Error)?.message || e) }, 500);
  }
});
