import type { OrderItem, OrderStatus, Route } from "@/lib/types";
import { PRODUCTS, ROUTE_LABEL } from "@/lib/types";

export const StatusBadge = ({ s }: { s: OrderStatus }) => <span className={`badge b-${s}`}>{s}</span>;
export const RouteBadge = ({ r }: { r: Route }) => <span className={`badge b-${r}`}>{ROUTE_LABEL[r]}</span>;
export const Sample = ({ on }: { on?: boolean }) => (on ? <span className="badge b-sample">サンプル</span> : null);
export const itemsText = (items: OrderItem[]) =>
  items.map((i) => `${PRODUCTS[i.product].replace("TEGETEGE ", "")}×${i.quantity}本`).join("、");
export function ErrorBox({ error }: { error?: string }) {
  return error ? <div className="error">{error}</div> : null;
}
