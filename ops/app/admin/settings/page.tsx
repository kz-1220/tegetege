import { getStore } from "@/lib/store";
import { saveSettingsAction } from "../../actions";
import { ErrorBox } from "../../ui";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { saved, error } = await searchParams;
  const s = await getStore().getSettings();
  const N = ({ name, label, v, unit }: { name: string; label: string; v: number; unit: string }) => (
    <label>{label}<span style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="number" name={name} defaultValue={v} style={{ width: 120 }} />{unit}</span></label>
  );
  return (
    <>
      <h1>設定</h1>
      <ErrorBox error={error} />
      {saved && <div className="notice">保存しました。</div>}
      <form action={saveSettingsAction}>
        <div className="card" style={{ borderColor: s.salesEnabled ? "var(--green)" : "var(--red)" }}>
          <h2 style={{ marginTop: 0 }}>販売受付（sales_enabled）</h2>
          <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--ink)", fontSize: 14 }}>
            <input type="checkbox" name="salesEnabled" defaultChecked={s.salesEnabled} /> LINEからの注文受付を有効にする
          </label>
          <p className="small muted">酒類販売業免許の取得（2027年2〜3月予定）までは必ずオフのままにしてください。オフの間、LINEには受付開始予定の案内のみ返信します。</p>
        </div>
        <div className="grid cols-2">
          <div className="card">
            <h2 style={{ marginTop: 0 }}>価格・送料 <span className="badge b-sample">初期値はサンプル</span></h2>
            <div className="grid cols-2">
              <N name="price720" label="720ml 単価（税込）" v={s.priceByProduct["720"]} unit="円" />
              <N name="price1800" label="1,800ml 単価（税込）" v={s.priceByProduct["1800"]} unit="円" />
              <N name="ttShippingFee" label="TT直送 送料（1注文）" v={s.ttShippingFee} unit="円" />
              <N name="kuraShippingFeePerCase" label="酒造直送 送料（1ケース）" v={s.kuraShippingFeePerCase} unit="円" />
              <N name="freeShippingThreshold" label="送料無料（小計以上）" v={s.freeShippingThreshold} unit="円" />
            </div>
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
        <button>設定を保存</button>
      </form>
    </>
  );
}
