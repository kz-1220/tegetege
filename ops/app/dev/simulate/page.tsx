import { notFound } from "next/navigation";
import { getStore, isDemoMode } from "@/lib/store";
import { simulateTextAction, simulatePostbackAction, resetDemoAction } from "../../actions";
import { ErrorBox } from "../../ui";
import { FlexView } from "./flex-view";

const EXAMPLES = ["720を6本、来週金曜までに", "いつもの1ケース", "1800を2ケースと720を12本", "720を36本 12/25着で", "720を8ケース"];

export default async function Simulate({ searchParams }: { searchParams: Promise<{ user?: string; error?: string }> }) {
  if (!isDemoMode()) notFound();
  const { user: u, error } = await searchParams;
  const store = getStore();
  const [customers, outbox, settings] = await Promise.all([store.listCustomers(), store.listOutbox(100), store.getSettings()]);
  const user = u ?? customers[0]?.lineUserId ?? "U-demo-new";
  const msgs = outbox.filter((m) => m.to === user);
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: 16 }}>
      <h1>LINE注文シミュレーター <span className="badge b-sample">デモ</span></h1>
      <p className="small muted">LINEに届いたメッセージとして、本番と同じ解析・振り分け・注文処理を実行します（LINEへは送信しません）。
        解析: {process.env.ANTHROPIC_API_KEY ? "Claude API" : "正規表現フォールバック（ANTHROPIC_API_KEY 未設定）"}</p>
      <ErrorBox error={error} />
      <div className="grid cols-2">
        <div>
          <form action={simulateTextAction} className="card">
            <div className="field"><label>送信者（LINEユーザー）</label>
              <select name="user" defaultValue={user} style={{ width: "100%" }}>
                {customers.map((c) => <option key={c.id} value={c.lineUserId ?? ""}>{c.storeName}{c.approved ? "" : "（審査中）"} — {c.address.slice(0, 8)}…</option>)}
                <option value="U-demo-new">未登録の新しいユーザー</option>
              </select>
            </div>
            <div className="field"><label>メッセージ</label><textarea name="text" rows={3} required defaultValue={EXAMPLES[0]} /></div>
            <label style={{ display: "flex", gap: 6, alignItems: "center", color: "var(--ink)" }}>
              <input type="checkbox" name="bypass" defaultChecked /> 販売停止中（sales_enabled={String(settings.salesEnabled)}）でも注文処理を試す
            </label>
            <p><button>送信</button></p>
            <div className="small muted">例: {EXAMPLES.map((e) => <code key={e} style={{ marginRight: 8 }}>{e}</code>)}</div>
            <div className="small muted" style={{ marginTop: 8 }}>新規登録の例: <code>登録 店名：〇〇 住所：〒530-0001 大阪府大阪市北区… 電話：06-… ご担当：…</code>（各項目は改行区切り）</div>
          </form>
          <form action={resetDemoAction}><button className="secondary">デモデータを初期化</button></form>
        </div>
        <div className="chat">
          {msgs.map((m) => m.flex ? (
            <FlexView key={m.id} contents={m.flex} user={user} action={simulatePostbackAction} />
          ) : (
            <div key={m.id} className={`bubble ${m.kind === "incoming" ? "me" : "bot"}`}>
              {m.text}<div className="meta">{m.kind === "push" ? "プッシュ通知" : m.kind === "reply" ? "返信" : ""}</div>
            </div>
          ))}
          {!msgs.length && <div className="bubble bot">メッセージを送ってみてください</div>}
        </div>
      </div>
    </div>
  );
}
