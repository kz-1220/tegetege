import { redirect } from "next/navigation";

/** 注文の入力は注文一覧の上に統合した */
export default async function NewOrder({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { customer } = await searchParams;
  redirect(`/admin?new=1${customer ? `&customer=${encodeURIComponent(customer)}` : ""}#new`);
}
