"use client";
import { useActionState, useEffect, useRef, type FormHTMLAttributes, type ReactNode } from "react";

export type ActionResult = { error: string } | undefined | void;
type State = { error: string | null; data: FormData | null; n: number };

/** 送信内容をフォームに書き戻す（エラー時に入力が消えないように） */
function restore(form: HTMLFormElement, data: FormData) {
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) || !el.name) continue;
    if (el instanceof HTMLInputElement) {
      if (el.type === "hidden" || el.type === "file" || el.type === "submit") continue;
      if (el.type === "checkbox" || el.type === "radio") { el.checked = data.getAll(el.name).includes(el.value || "on"); continue; }
    }
    const v = data.get(el.name);
    if (typeof v === "string") el.value = v;
  }
}

/**
 * サーバーアクションのフォーム。失敗したらフォームの上にエラーを出し、入力内容はそのまま残す。
 * 成功時はアクション側の redirect で画面が切り替わる。送信中はボタンを押せない。
 */
export function ActionForm({ action, children, confirm, confirmWhen, ...rest }: {
  action: (f: FormData) => Promise<ActionResult>; children: ReactNode;
  /** 送信前に確認する文言（取り消せない操作用） */
  confirm?: string;
  /** 指定した項目がこの値のときだけ確認する（例: ステータスが「キャンセル」） */
  confirmWhen?: { name: string; value: string };
} & Omit<FormHTMLAttributes<HTMLFormElement>, "action">) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<State, FormData>(async (prev, f) => {
    const r = await action(f);
    return r && "error" in r ? { error: r.error, data: f, n: prev.n + 1 } : { error: null, data: null, n: prev.n + 1 };
  }, { error: null, data: null, n: 0 });
  useEffect(() => {
    if (state.data && ref.current) restore(ref.current, state.data);
    if (state.error) ref.current?.querySelector(".error")?.scrollIntoView({ block: "nearest" });
  }, [state]);
  return (
    <form ref={ref} action={formAction} {...rest} onSubmit={(e) => {
      if (!confirm) return;
      if (confirmWhen && new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter).get(confirmWhen.name) !== confirmWhen.value) return;
      if (!window.confirm(confirm)) e.preventDefault();
    }}>
      {state.error && <div className="error" role="alert">{state.error.split(" ／ ").map((e) => <div key={e}>・{e}</div>)}</div>}
      <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>{children}</fieldset>
    </form>
  );
}
