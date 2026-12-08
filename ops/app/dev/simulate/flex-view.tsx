/* eslint-disable @typescript-eslint/no-explicit-any */
/** LINE Flex Message（bubble）の簡易レンダラー。シミュレーター専用 */
function Node({ n, user, action }: { n: any; user: string; action: (f: FormData) => Promise<void> }): React.ReactNode {
  if (!n) return null;
  if (n.type === "text") return <div style={{ fontWeight: n.weight === "bold" ? 700 : 400, fontSize: n.size === "xl" ? 18 : n.size === "lg" ? 15 : n.size?.startsWith("x") ? 11 : 12, color: n.color, flex: n.flex, textAlign: n.align, whiteSpace: "pre-wrap" }}>{n.text}</div>;
  if (n.type === "separator") return <hr />;
  if (n.type === "button" && n.action.type === "uri") return <a className="btn" style={{ flex: 1, textAlign: "center" }} href={n.action.uri} target="_blank">{n.action.label}</a>;
  if (n.type === "button") return (
    <form action={action} style={{ flex: 1 }}>
      <input type="hidden" name="user" value={user} /><input type="hidden" name="data" value={n.action.data} />
      <button className={n.style === "primary" ? "" : "secondary"} style={{ width: "100%" }}>{n.action.label}</button>
    </form>
  );
  if (n.type === "box") return (
    <div style={{ display: "flex", flexDirection: n.layout === "horizontal" ? "row" : "column", gap: 6, justifyContent: "space-between", background: n.backgroundColor, padding: n.paddingAll }}>
      {n.contents.map((c: any, i: number) => <Node key={i} n={c} user={user} action={action} />)}
    </div>
  );
  return null;
}
export function FlexView({ contents, user, action }: { contents: any; user: string; action: (f: FormData) => Promise<void> }) {
  return (
    <div className="flex-card">
      {contents.header && <Node n={contents.header} user={user} action={action} />}
      <div className="fb"><Node n={contents.body} user={user} action={action} /></div>
      {contents.footer && <div className="ff"><Node n={contents.footer} user={user} action={action} /></div>}
    </div>
  );
}
