// SPDX-License-Identifier: MIT
export function safeExternalHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function formatAssistantLaunchUrl(
  template: string | null | undefined,
  botName: string,
  prompt: string,
): string | null {
  if (!template) return null;
  const filled = template
    .replace(/\{bot\}/g, encodeURIComponent(botName))
    .replace(/\{prompt\}/g, encodeURIComponent(prompt));
  return safeExternalHref(filled);
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
): Promise<{ response: Response; payload: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    let payload: T | null = null;
    try {
      payload = (await response.json()) as T;
    } catch {
      payload = null;
    }
    return { response, payload };
  } finally {
    clearTimeout(timer);
  }
}

export function describeFetchError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === "AbortError") return "Request timed out";
    return err.message;
  }
  return "Unexpected network error";
}
