// SPDX-License-Identifier: MIT
import { getRuntimeConfig } from "./config-store";
import { pinnedHttpsRequest, validateOutboundUrl } from "./ssrf";
import { sendZeroPayloadPushWakeup } from "./web-push";

export interface AlertDispatchPayload {
  source: "network" | "bots";
  title: string;
  summary: string;
  count: number;
  items: { id: string; title: string; severity?: string }[];
}

/**
 * Dispatch zero-payload Web Push wakeups and optional SSRF-validated HTTPS webhook
 * notifications whenever new unacknowledged alerts appear.
 */
export async function dispatchAlertNotifications(
  payload: AlertDispatchPayload,
): Promise<{ pushSent: number; webhookSent: boolean }> {
  let pushSent = 0;
  let webhookSent = false;

  try {
    const pushRes = await sendZeroPayloadPushWakeup();
    pushSent = pushRes.sent;
  } catch {
    // Non-fatal: push failure must never break polling or ingest
  }

  const webhookUrl = getRuntimeConfig().webhookUrl?.trim();
  if (webhookUrl) {
    try {
      const check = await validateOutboundUrl(webhookUrl);
      if (check.ok && check.url && check.resolvedIps?.length) {
        const res = await pinnedHttpsRequest(check.url, check.resolvedIps, {
          method: "POST",
          timeoutMs: 5000,
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "HomelabCommandCenter/1.0",
          },
          body: JSON.stringify({
            event: "command_center.alert",
            source: payload.source,
            title: payload.title,
            summary: payload.summary,
            count: payload.count,
            items: payload.items.slice(0, 10),
            timestamp: new Date().toISOString(),
          }),
        });
        webhookSent = res.status >= 200 && res.status < 300;
      }
    } catch {
      // Non-fatal outbound webhook error
    }
  }

  return { pushSent, webhookSent };
}
