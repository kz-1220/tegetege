import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { deliveryShops, fullAddress } from "@/lib/shops";
import { DELIVERY_TIMES } from "@/lib/types";
import { todayJST } from "@/lib/dates";
import { createAdminOrderAction } from "../../actions";
import { AutoSubmitSelect } from "../../auto-submit";

/** 注文一覧の上の「注文を入力」（電話・FAX・対面で受けた注文） */
export async function NewOrderPanel({ customer, open }: { customer?: string; open: boolean }) {
  const store = getStore();
  const [customers, s] = await Promise.all([store.listCustomers(), store.getSettings()]);
  const approved = customers.filter((c) => c.approved).sort((a, b) => a.storeName.localeCompare(b.storeName, "ja"));
  const c = approved.find((x) => x.id === customer);
  return (
    <details className="card new-order" open={open} id="new">
      <summary><b>＋ 注文を入力</b> <span className="small muted">電話・FAX・対面で受けた注文。価格・送料・振り分け・振込期限はLINE注文と同じルールで計算します</span></summary>
      {!s.salesEnabled && <div className="notice" style={{ marginTop: 10 }}>販売受付がオフのため、注文は作成できません（設定 &gt; LINEからの注文受付）。免許取得後にオンにしてください。</div>}
      <form method="get" action="/admin#new" className="inline" style={{ marginTop: 10 }}>
        <input type="hidden" name="new" value="1" />
        <label>取引先
          <AutoSubmitSelect name="customer" defaultValue={c?.id ?? ""}>
            <option value="">選んでください</option>
            {approved.map((x) => <option key={x.id} value={x.id}>{x.storeName}{x.lineUserId ? "" : "（LINE未連携）"}</option>)}
          </AutoSubmitSelect>
        </label>
        <noscript><button className="secondary">選択</button></noscript>
        {approved.length === 0 && <span className="small muted">取引承認済みの取引先がありません。<a href="/admin/customers/new">取引先を登録</a></span>}
      </form>
      {c && (
        <ActionForm action={createAdminOrderAction} style={{ marginTop: 12, paddingTop: 12, borderTop: "1px dashed var(--line)" }}>
          <input type="hidden" name="customerId" value={c.id} />
          <h2 style={{ marginTop: 0 }}>{c.storeName}</h2>
          <div className="grid cols-2">
            <label>配送先店舗
              <select name="shopId" defaultValue={deliveryShops(c)[0]?.id}>
                {deliveryShops(c).map((sh) => <option key={sh.id} value={sh.id}>{sh.name}（{fullAddress(sh)}）</option>)}
              </select>
            </label>
            <div className="grid cols-2" style={{ gap: 8 }}>
              <label>希望お届け日（任意）<input type="date" name="desiredDate" min={todayJST()} /></label>
              <label>時間帯（任意）<select name="desiredTime" defaultValue=""><option value="">指定なし</option>{DELIVERY_TIMES.map((t) => <option key={t}>{t}</option>)}</select></label>
            </div>
            <label>720ml（本）<input type="number" name="q720" min={0} max={9999} defaultValue={0} /></label>
            <label>1,800ml（本）<input type="number" name="q1800" min={0} max={9999} defaultValue={0} /></label>
            <label>TT直送の出荷元
              <select name="shipFrom" defaultValue=""><option value="">配送先に近い倉庫（九州・沖縄・山口は福岡、ほかは大阪）</option><option value="福岡">福岡</option><option value="大阪">大阪</option></select>
            </label>
          </div>
          <p className="small muted" style={{ margin: "4px 0 8px" }}>お届け日・時間帯の指定は仮の受付です。配送方法によっては希望に添えない場合があります。</p>
          <div className="field"><label>社内メモ<textarea name="adminNote" rows={2} placeholder="例: 12/20 電話で受注" /></label></div>
          <div className="field">
            <label className="check"><input type="radio" name="mode" value="confirm" defaultChecked /> その場で確定して請求する（請求書メール・LINE連携済みならLINEにも請求内容を送信）</label>
            <label className="check"><input type="radio" name="mode" value="ask" disabled={!c.lineUserId} /> LINEで注文書を送り、お客様に承認してもらう{!c.lineUserId && "（LINE未連携のため選べません）"}</label>
          </div>
          <button disabled={!s.salesEnabled}>注文を作成</button>
        </ActionForm>
      )}
    </details>
  );
}
