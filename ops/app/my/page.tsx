import { DELIVERY_TIMES } from "@/lib/types";
import { getStore } from "@/lib/store";
import { readMyToken } from "@/lib/regtoken";
import { deliveryShops, fullAddress } from "@/lib/shops";
import { formatJa, todayJST, addDays } from "@/lib/dates";
import { yen } from "@/lib/pricing";
import { invoiceUrl } from "@/lib/invoice";
import { PRODUCTS, ROUTE_LABEL } from "@/lib/types";
import { AGE_NOTICE } from "@/lib/settings";
import { ActionForm } from "../action-form";
import { myOrderAction } from "./actions";

export const metadata = { title: "マイページ | TEGETEGE", robots: { index: false } };

/** お客様に見せる状態の言い方 */
const STATUS_FOR_CUSTOMER: Record<string, string> = {
  下書き: "受付中", 承認待ち: "ご確認待ち", 要確認: "在庫を確認中", 入金待ち: "お振込待ち", 期限切れ: "振込期限切れ",
  入金確認済: "ご入金確認済み（発送準備中）", 出荷待ち: "発送準備中", 発送済み: "発送済み", 納品済み: "お届け済み", キャンセル: "キャンセル",
};

/** 取引先マイページ（LINEのメニューから開く。ログイン不要・署名付きリンク） */
export default async function MyPage({ searchParams }: { searchParams: Promise<{ token?: string; ordered?: string }> }) {
  const { token, ordered } = await searchParams;
  const user = readMyToken(token);
  const store = getStore();
  const c = user ? await store.getCustomerByLine(user) : null;
  if (!user || !c || !c.approved) {
    return (
      <div className="kura"><header><b>TEGETEGE</b> マイページ</header>
        <section style={{ paddingTop: 12 }}><div className="error">{!user ? "リンクの有効期限が切れているか、正しくありません。LINEのメニュー「注文履歴」からもう一度開いてください。" : "お取引登録の確認が済んでいません。承認されましたらLINEでお知らせします。"}</div></section>
      </div>
    );
  }
  const [orders, s] = await Promise.all([store.listOrders(), store.getSettings()]);
  const mine = orders.filter((o) => o.customerId === c.id && !["下書き"].includes(o.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shops = deliveryShops(c);
  const usual = (p: "720" | "1800") => c.usualItems.find((i) => i.product === p)?.quantity ?? 0;
  return (
    <div className="kura">
      <header><b>TEGETEGE</b> マイページ</header>
      <section style={{ paddingTop: 12 }}>
        <p style={{ margin: "0 0 12px" }}><b>{c.storeName}</b> 様</p>
        {ordered && <div className="notice">ご注文（{ordered}）を承りました。ご請求額・お振込先をLINEでお送りしました。</div>}

        <div className="ship">
          <div className="to">ご注文</div>
          {!s.salesEnabled ? <p>ご注文の受付は <b>2027年4月開始予定</b> です。開始の際はLINEでお知らせします。</p> : (
            <ActionForm action={myOrderAction} className="stack" confirm="この内容で注文します。よろしいですか？（前払い・お振込のご案内をLINEでお送りします）">
              <input type="hidden" name="token" value={token} />
              <div className="field"><label>お届け先<select name="shopId" defaultValue={shops[0]?.id} style={{ width: "100%" }}>
                {shops.map((sh) => <option key={sh.id} value={sh.id}>{sh.name}（{fullAddress(sh)}）</option>)}</select></label></div>
              <div className="grid cols-2">
                <label>720ml（本）<input type="number" name="q720" min={0} max={9999} defaultValue={usual("720")} inputMode="numeric" style={{ width: "100%" }} /></label>
                <label>1,800ml（本）<input type="number" name="q1800" min={0} max={9999} defaultValue={usual("1800")} inputMode="numeric" style={{ width: "100%" }} /></label>
              </div>
              <div className="field"><label>お届け希望日（任意）<input type="date" name="desiredDate" min={addDays(todayJST(), 1)} style={{ width: "100%" }} /></label></div>
              <div className="field"><label>お届け時間帯（任意）<select name="desiredTime" defaultValue="" style={{ width: "100%" }}><option value="">指定なし</option>{DELIVERY_TIMES.map((t) => <option key={t}>{t}</option>)}</select></label>
                <div className="small muted">配送の状況により、ご希望に添えない場合があります。</div></div>
              <div className="field"><label>ご要望（任意）<textarea name="note" rows={2} style={{ width: "100%" }} /></label></div>
              <p className="small muted">価格・送料はご注文時に計算し、ご請求額をLINEでお送りします。前払い（銀行振込）です。{s.freeShippingMinCases}ケース以上で送料無料。</p>
              <button style={{ width: "100%", padding: 12 }}>注文する</button>
            </ActionForm>
          )}
        </div>

        <div className="to" style={{ margin: "16px 0 8px" }}>注文履歴</div>
        {mine.length ? mine.map((o) => (
          <div className="ship" key={o.id}>
            <div className="small muted">{o.orderNo} ／ {formatJa(o.createdAt.slice(0, 10))}</div>
            <div className="to" style={{ fontSize: 15 }}>{o.items.map((i) => `${PRODUCTS[i.product]} × ${i.quantity}本`).join("、")}</div>
            <dl>
              <dt>状況</dt><dd><b>{STATUS_FOR_CUSTOMER[o.status] ?? o.status}</b></dd>
              {o.total > 0 && <><dt>ご請求額</dt><dd>{yen(o.total)}（税込）</dd></>}
              {o.paymentDeadline && !o.paidAt && o.status !== "キャンセル" && <><dt>振込期限</dt><dd>{formatJa(o.paymentDeadline)}</dd></>}
              <dt>お届け</dt><dd>{o.shipDate ? `${formatJa(o.shipDate)} 発送（${ROUTE_LABEL[o.route]}）` : o.estimatedDate ? `${formatJa(o.estimatedDate)} ごろ（予定）` : "—"}</dd>
              {o.trackingNo && <><dt>伝票番号</dt><dd>{o.trackingNo}</dd></>}
            </dl>
            {o.total > 0 && o.status !== "キャンセル" && <a className="btn secondary" href={invoiceUrl(o.id)} target="_blank">請求書を見る</a>}
          </div>
        )) : <p className="muted">まだご注文はありません。</p>}
        <p className="small muted" style={{ marginTop: 16 }}>{AGE_NOTICE}</p>
      </section>
    </div>
  );
}
