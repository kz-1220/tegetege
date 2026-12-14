"use client";
import type { SelectHTMLAttributes } from "react";
/** 選んだらすぐ送信する選択欄（「選択」ボタンを押さなくてよいように） */
export function AutoSubmitSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
