import { redirect } from "next/navigation";

/** 旧「酒造ポータル」。管理画面の共通サイドバー（酒造と共有の画面）に統合したため転送する */
export default function Kura() {
  redirect("/admin/shipping");
}
