/**
 * Small markdown helpers so every tool returns output a PM can paste straight
 * into Slack, a status doc, or a stakeholder email.
 */

export function pct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** ASCII progress bar, e.g. ███████░░░░░░░░░░░░░░ 35% */
export function bar(fraction: number, width = 20): string {
  const clamped = Math.max(0, Math.min(1, fraction));
  const filled = Math.round(clamped * width);
  return `${"█".repeat(filled)}${"░".repeat(width - filled)} ${pct(clamped)}`;
}

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function fmtDate(iso?: string): string {
  if (!iso) return "n/a";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "n/a";
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Whole days between two ISO timestamps (b - a), never negative. */
export function daysBetween(aIso: string, bIso: string): number {
  const a = Date.parse(aIso);
  const b = Date.parse(bIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function bullets(items: string[]): string {
  return items.length ? items.map((i) => `- ${i}`).join("\n") : "_none_";
}

export function heading(level: number, text: string): string {
  return `${"#".repeat(level)} ${text}`;
}

/** Round to at most one decimal, dropping a trailing ".0". */
export function num(n: number): string {
  return (Math.round(n * 10) / 10).toString();
}

/**
 * Render a GitHub-flavored markdown table.
 * `rows` cells are used verbatim, so escape pipes upstream if needed.
 */
export function table(headers: string[], rows: string[][]): string {
  const head = `| ${headers.join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.join(" | ")} |`).join("\n");
  return `${head}\n${sep}\n${body}`;
}
