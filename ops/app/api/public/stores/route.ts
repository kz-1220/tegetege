import { getStore } from "@/lib/store";
import { publicStores } from "@/lib/public-stores";

export const dynamic = "force-dynamic";

/** LP用: 掲載に同意し、管理者が掲載中にした取扱店舗（担当者・連絡先は含めない） */
export async function GET() {
  const store = getStore();
  const [customers, s] = await Promise.all([store.listCustomers(), store.getSettings()]);
  return Response.json({ stores: publicStores(customers, s.publicStoresShowAddress) }, {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=300" },
  });
}
