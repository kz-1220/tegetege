"use client";
export function PrintButton() {
  return <button className="no-print" onClick={() => window.print()}>印刷 / PDFで保存</button>;
}
