// SPDX-License-Identifier: MIT
export interface CommandItem {
  id: string;
  group: string;
  label: string;
  sub?: string;
  keywords?: string;
}

export function filterCommandItems<T extends CommandItem>(items: T[], query: string): T[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return items;
  return items.filter((item) => {
    const haystack = `${item.group} ${item.label} ${item.sub ?? ""} ${item.keywords ?? ""}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function safeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
