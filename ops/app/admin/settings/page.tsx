import { requireRole } from "@/lib/auth";
import { ActionForm } from "../../action-form";
import { getStore } from "@/lib/store";
import { saveSettingsAction, setupRichMenuAction } from "../../actions";
import { ErrorBox } from "../../ui";
import { PROVIDERS } from "@/lib/payments/provider";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireRole("admin"); // 管理者だけの画面（酒造のアカウントは「酒造と共有」の画面へ）
  const { error } = await searchParams;
  const s = await getStore().getSettings();
  const N = ({ name, label, v, unit }: { name: string; label: string; v: number; unit: string }) => (
    <label>{label}<span style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="number" name={name} defaultValue={v} required min={0} step="any" style={{ width: 120 }} />{unit}</span></label>
  );
  return (
    <>
      <h1>設定</h1>
      <ErrorBox error={error} />
      <ActionForm action={saveSettingsAction}>
        <div className="card" style={{ borderColor: s.salesEnabled ? "var(--green)" : "var(--red)" }}>
          <h2 style={{ marginTop: 0 }}>販売受付</h2>
          <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--ink)", fontSize: 14 }}>
            <input type="checkbox" name="salesEnabled" defaultChecked={s.salesEnabled} /> LINEからの注文受付を有効にする
          </label>
          <p className="small muted">酒類販売業免許の取得（2027年2〜3月予定）までは必ずオフのままにしてください。オフの間、LINEには受付開始予定の案内のみ返信します。</p>
        </div>
        <div className="grid cols-2">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>価格・送料（税抜）</h2>
            <div className="grid cols-2">
              <N name="price720" label="720ml 単価（税抜）" v={s.priceByProduct["720"]} unit="円" />
              <N name="price1800" label="1,800ml 単価（税抜・サンプル）" v={s.priceByProduct["1800"]} unit="円" />
              <N name="taxRatePct" label="消費税率" v={Math.round(s.taxRate * 100)} unit="%" />
              <N name="discountRatePct" label="まとめ買い割引率" v={Math.round(s.discountRate * 100)} unit="%" />
              <N name="discountMinCases" label="割引の条件（以上）" v={s.discountMinCases} unit="ケース" />
              <N name="freeShippingMinCases" label="送料無料（以上）" v={s.freeShippingMinCases} unit="ケース" />
              <N name="ttShippingFee" label="TT直送 送料（1注文・サンプル）" v={s.ttShippingFee} unit="円" />
              <N name="kuraShippingFeePerCase" label="酒造直送 送料（1ケース・サンプル）" v={s.kuraShippingFeePerCase} unit="円" />
            </div>
            <p className="small muted">ケース数は商品ごとの「1ケースの本数」で換算（1,800ml 6本 = 1ケース = 720ml 6本と同じ扱い）。消費税は請求書ごとに税率別で1回計算し、円未満切り捨て。</p>
          </div>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>振り分け・リードタイム</h2>
            <div className="grid cols-2">
              <N name="ttMaxCases" label="TT直送の上限（未満）" v={s.ttMaxCases} unit="ケース" />
              <label>TT直送の対象府県<input name="ttPrefectures" defaultValue={s.ttPrefectures.join("、")} style={{ width: "100%" }} /></label>
              <N name="bpc720" label="1ケース = 720ml" v={s.bottlesPerCase["720"]} unit="本" />
              <N name="bpc1800" label="1ケース = 1,800ml" v={s.bottlesPerCase["1800"]} unit="本" />
              <N name="ttLeadDays" label="TT直送リードタイム" v={s.ttLeadDays} unit="日" />
              <N name="kuraLeadDays" label="酒造直送リードタイム（契約）" v={s.kuraLeadDays} unit="日" />
            </div>
          </div>
        </div>
        <div className="grid cols-2">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>お支払い（前払い・銀行振込）</h2>
            <label>入金消込の方式
              <select name="paymentProvider" defaultValue={s.paymentProvider} style={{ width: "100%" }}>
                {Object.values(PROVIDERS).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select></label>
            <div className="grid cols-2" style={{ marginTop: 10 }}>
              <N name="paymentLeadDays" label="振込期限（お届け日の何日前）" v={s.paymentLeadDays} unit="日" />
              <N name="reminderDaysBefore" label="リマインド（期限の何日前）" v={s.reminderDaysBefore} unit="日" />
            </div>
            <label>振込先（共通口座）<input name="bankAccountText" defaultValue={s.bankAccountText} style={{ width: "100%" }} /></label>
          </div>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>適格請求書（インボイス）</h2>
            <label>発行事業者名<input name="issuerName" defaultValue={s.issuerName} style={{ width: "100%" }} /></label>
            <label>住所<input name="issuerAddress" defaultValue={s.issuerAddress} style={{ width: "100%" }} /></label>
            <label>登録番号<input name="invoiceRegNo" defaultValue={s.invoiceRegNo} style={{ width: "100%" }} /></label>
          </div>
        </div>
        <div className="grid cols-2">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>試飲</h2>
            <label className="check"><input type="checkbox" name="tastingEnabled" defaultChecked={s.tastingEnabled} /> LINEで試飲の申込を受け付ける（1店舗1回・承認してから発送）</label>
            <p className="small muted">1回の試飲で送る本数（TTの倉庫から発送）。到着から7日間お客様から連絡がなければ、フォローのLINEを自動で送ります。</p>
            <div className="grid cols-2">
              <N name="tasting720" label="試飲 720ml" v={s.tastingItems.find((i) => i.product === "720")?.quantity ?? 0} unit="本" />
              <N name="tasting1800" label="試飲 1,800ml" v={s.tastingItems.find((i) => i.product === "1800")?.quantity ?? 0} unit="本" />
            </div>
            <label>取引条件ページURL<input name="termsUrl" defaultValue={s.termsUrl} style={{ width: "100%" }} /></label>
          </div>
          <div className="card">
            <h2 style={{ marginTop: 0 }}>仕込み計画</h2>
            <div className="grid cols-2">
              <N name="realisationRatePct" label="月間予定の実現率" v={Math.round(s.realisationRate * 100)} unit="%" />
              <N name="safetyRatePct" label="安全在庫（確定需要に上乗せ）" v={Math.round(s.safetyRate * 100)} unit="%" />
              <N name="safetyStock" label="安全在庫の固定分（720ml換算）" v={s.safetyStock} unit="本" />
              <N name="productionLeadMonths" label="仕込みリードタイム" v={s.productionLeadMonths} unit="か月" />
              <N name="minBatchBottles" label="最小ロット" v={s.minBatchBottles} unit="本" />
              <N name="takeBackMonths" label="引取期限（完成から）" v={s.takeBackMonths} unit="か月" />
              <N name="takeBackWarnDays" label="引取期限の警告" v={s.takeBackWarnDays} unit="日前" />
            </div>
          </div>
        </div>
        <button>設定を保存</button>
      </ActionForm>
      <div className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginTop: 0 }}>LINEのメニュー（リッチメニュー）</h2>
        <div className="grid cols-2">
          <div><img src="/richmenu/general.png" alt="全員用メニュー" style={{ width: "100%", borderRadius: 6, border: "1px solid var(--line)" }} /><div className="small muted">全員用（友だち追加した方すべて）: TEGETEGEとは／飲めるお店／事業者の方</div></div>
          <div><img src="/richmenu/business.png" alt="取引先用メニュー" style={{ width: "100%", borderRadius: 6, border: "1px solid var(--line)" }} /><div className="small muted">取引先用（取引承認した方に自動で切り替え）: 注文する／注文履歴／試飲／お問い合わせ</div></div>
        </div>
        <p className="small">状態: {s.richMenuGeneralId ? <b style={{ color: "var(--green)" }}>反映済み</b> : <b style={{ color: "var(--red)" }}>まだ反映していません</b>}</p>
        <p className="small muted">LINE Official Account Manager 側の「リッチメニュー」と「あいさつメッセージ」はオフにしてください（こちらと二重に出ないように）。友だち追加のあいさつはこのシステムが送ります。</p>
        <ActionForm action={setupRichMenuAction} confirm="LINEのメニューを作成して反映します（作り直す場合は古いメニューを置き換えます）。よろしいですか？">
          <button>{s.richMenuGeneralId ? "メニューを作り直して反映" : "メニューをLINEに反映"}</button>
        </ActionForm>
      </div>
    </>
  );
}
