import Anthropic from "@anthropic-ai/sdk";
import type { OrderItem, ParsedOrder, ProductCode, Settings } from "./types";
import { addDays, weekday } from "./dates";

export const CLAUDE_MODEL = "claude-sonnet-5-5";

function normalize(text: string): string {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[／]/g, "/")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/1\.8\s*[lLＬ]|一升瓶?|千八百/g, "1800")
    .replace(/四合瓶?|七二〇|0\.72\s*[lLＬ]/g, "720")
    .replace(/一/g, "1").replace(/二/g, "2").replace(/三/g, "3").replace(/四/g, "4")
    .replace(/五/g, "5").replace(/六/g, "6").replace(/七/g, "7").replace(/八/g, "8").replace(/九/g, "9")
    .replace(/十/g, "10");
}

const WD = "日月火水木金土";

/** 日本語の希望日表現を YYYY-MM-DD に変換（基準日 today） */
export function parseDesiredDate(raw: string, today: string): string | null {
  const t = normalize(raw);
  const [ty] = today.split("-").map(Number);
  let m = t.match(/(\d{4})[\/\-年](\d{1,2})[\/\-月](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = t.match(/(\d{1,2})(?:\/|月)(\d{1,2})日?/);
  if (m) {
    let d = iso(ty, +m[1], +m[2]);
    if (d < today) d = iso(ty + 1, +m[1], +m[2]);
    return d;
  }
  if (/明後日|あさって/.test(t)) return addDays(today, 2);
  if (/明日|あした/.test(t)) return addDays(today, 1);
  m = t.match(/(\d+)日後/);
  if (m) return addDays(today, +m[1]);
  m = t.match(/(今週|来週|再来週)?\s*の?([日月火水木金土])曜/);
  if (m) {
    const target = WD.indexOf(m[2]);
    const wd = weekday(today);
    if (m[1]) {
      const mondayThisWeek = addDays(today, -((wd + 6) % 7));
      const weeks = m[1] === "今週" ? 0 : m[1] === "来週" ? 1 : 2;
      return addDays(mondayThisWeek, weeks * 7 + ((target + 6) % 7));
    }
    const diff = (target - wd + 7) % 7 || 7;
    return addDays(today, diff);
  }
  return null;
}
function iso(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 正規表現による決定的パーサー（APIキー未設定時のフォールバック） */
export function parseOrderRegex(text: string, today: string, s: Settings): ParsedOrder {
  const t = normalize(text);
  const items: OrderItem[] = [];
  const re = /(1800|720)\s*(?:ml|ｍｌ|ミリ)?\s*(?:の|を|が|は|×|x|\*|:|：)?\s*(\d+)\s*(本|ケース|箱|cs|c\/s)?/gi;
  let m: RegExpExecArray | null;
  const consumed: [number, number][] = [];
  while ((m = re.exec(t))) {
    const product = m[1] as ProductCode;
    const n = +m[2];
    const unit = m[3] ?? "本";
    const qty = /本/.test(unit) ? n : n * s.bottlesPerCase[product];
    if (qty > 0) items.push({ product, quantity: qty });
    consumed.push([m.index, m.index + m[0].length]);
  }
  let genericCases: number | null = null;
  const rest = consumed.reduceRight((acc, [a, b]) => acc.slice(0, a) + " ".repeat(b - a) + acc.slice(b), t);
  const g = rest.match(/(\d+)\s*(ケース|箱|cs)/i);
  if (g) genericCases = +g[1];
  const gb = !g ? rest.match(/(\d+)\s*本/) : null;
  const usual = /いつも|前回|同じ/.test(t);
  if (!usual) {
    if (genericCases) items.push({ product: "720", quantity: genericCases * s.bottlesPerCase["720"] });
    else if (gb) items.push({ product: "720", quantity: +gb[1] });
  }
  return {
    items: merge(items),
    desiredDate: parseDesiredDate(t, today),
    usual,
    genericCases: usual ? genericCases : null,
    confident: items.length > 0 || usual,
  };
}

function merge(items: OrderItem[]): OrderItem[] {
  const map = new Map<ProductCode, number>();
  for (const i of items) map.set(i.product, (map.get(i.product) ?? 0) + i.quantity);
  return [...map].map(([product, quantity]) => ({ product, quantity }));
}

const TOOL: Anthropic.Tool = {
  name: "record_order",
  description: "飲食店からのLINEメッセージを注文データとして記録する",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        description: "注文明細。数量は本数（ケース指定は1ケースの本数を掛けて本数に換算）",
        items: {
          type: "object",
          properties: {
            product: { type: "string", enum: ["720", "1800"], description: "720=TEGETEGE 720ml, 1800=TEGETEGE 1,800ml（一升瓶）" },
            quantity: { type: "integer", minimum: 1 },
          },
          required: ["product", "quantity"],
        },
      },
      desired_date: { type: ["string", "null"], description: "希望納品日 YYYY-MM-DD。指定なしは null" },
      usual: { type: "boolean", description: "「いつもの」「前回と同じ」など定番注文の指定" },
      generic_cases: { type: ["integer", "null"], description: "usual のとき商品指定なしで数量だけあるケース数" },
      is_order: { type: "boolean", description: "注文の意図があるか" },
    },
    required: ["items", "desired_date", "usual", "generic_cases", "is_order"],
  },
};

/** Claude API で解析。キーがない・失敗した場合は正規表現にフォールバック */
export async function parseOrder(
  text: string, today: string, s: Settings,
): Promise<ParsedOrder & { parser: "claude" | "regex" }> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { ...parseOrderRegex(text, today, s), parser: "regex" };
  try {
    const client = new Anthropic({ apiKey: key });
    const res = await client.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 1024,
      tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name },
      system:
        `あなたは焼酎TEGETEGEの受注担当です。今日は${today}（${WD[weekday(today)]}曜）です。` +
        `1ケースは720mlが${s.bottlesPerCase["720"]}本、1,800mlが${s.bottlesPerCase["1800"]}本。` +
        `商品指定のない本数・ケースは720mlとみなす（「いつもの」の場合は generic_cases に入れる）。週は月曜始まり。`,
      messages: [{ role: "user", content: text }],
    });
    const block = res.content.find((b) => b.type === "tool_use");
    if (!block || block.type !== "tool_use") throw new Error("no tool_use");
    const inp = block.input as {
      items: OrderItem[]; desired_date: string | null; usual: boolean; generic_cases: number | null; is_order: boolean;
    };
    const items = merge((inp.items ?? []).filter((i) => (i.product === "720" || i.product === "1800") && i.quantity > 0));
    return {
      items,
      desiredDate: /^\d{4}-\d{2}-\d{2}$/.test(inp.desired_date ?? "") ? inp.desired_date : null,
      usual: !!inp.usual,
      genericCases: inp.generic_cases ?? null,
      confident: inp.is_order && (items.length > 0 || !!inp.usual),
      parser: "claude",
    };
  } catch (e) {
    console.error("Claude parse failed, fallback to regex", e);
    return { ...parseOrderRegex(text, today, s), parser: "regex" };
  }
}
