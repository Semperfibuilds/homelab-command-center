// SPDX-License-Identifier: MIT
import { createPrivateKey, createSign, generateKeyPairSync } from "node:crypto";
import path from "node:path";
import { pinnedHttpsRequest, validateOutboundUrl } from "./ssrf";
import { atomicWriteJson, getDataDir, readJsonWithRecovery } from "./storage";

interface VapidKeyFile {
  privatePem: string;
  publicKeyB64Url: string;
  createdAt: string;
}

interface PushSubFile {
  enabled: boolean;
  subscriptions: { endpoint: string; addedAt: string }[];
}

const MAX_SUBSCRIPTIONS = 10;

function vapidPath(): string {
  return path.join(getDataDir(), "webpush-vapid.json");
}

function subsPath(): string {
  return path.join(getDataDir(), "webpush-subs.json");
}

function base64Url(buf: Buffer): string {
  return buf.toString("base64url");
}

function extractUncompressedP256PublicKey(spkiDer: Buffer): Buffer {
  // For prime256v1 SPKI DER, the 65-byte uncompressed EC point (0x04 || X || Y) is the final 65 bytes.
  const point = spkiDer.subarray(spkiDer.length - 65);
  if (point.length !== 65 || point[0] !== 0x04) {
    throw new Error("Unexpected P-256 SPKI encoding");
  }
  return point;
}

export function ensureVapidKeypair(): VapidKeyFile {
  const existing = readJsonWithRecovery<VapidKeyFile | null>(vapidPath(), null);
  if (existing?.privatePem && existing?.publicKeyB64Url) {
    return existing;
  }
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const privatePem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  const spkiDer = publicKey.export({ format: "der", type: "spki" }) as Buffer;
  const publicKeyB64Url = base64Url(extractUncompressedP256PublicKey(spkiDer));
  const record: VapidKeyFile = {
    privatePem,
    publicKeyB64Url,
    createdAt: new Date().toISOString(),
  };
  atomicWriteJson(vapidPath(), record, { privateFile: true });
  return record;
}

export function getWebPushStatus(): {
  available: boolean;
  enabled: boolean;
  publicKey: string;
  subscriptionCount: number;
} {
  const vapid = ensureVapidKeypair();
  const subs = readJsonWithRecovery<PushSubFile>(subsPath(), {
    enabled: false,
    subscriptions: [],
  });
  return {
    available: true,
    enabled: Boolean(subs.enabled),
    publicKey: vapid.publicKeyB64Url,
    subscriptionCount: Array.isArray(subs.subscriptions) ? subs.subscriptions.length : 0,
  };
}

export async function subscribeWebPush(
  endpoint: string,
  lookupFn?: (hostname: string) => Promise<{ address: string }[]>,
): Promise<{ ok: true; status: ReturnType<typeof getWebPushStatus> } | { ok: false; error: string }> {
  const check = await validateOutboundUrl(endpoint, {
    requirePushAllowlist: true,
    lookupFn,
  });
  if (!check.ok || !check.url) {
    return { ok: false, error: check.error || "Invalid push endpoint" };
  }
  ensureVapidKeypair();
  const subs = readJsonWithRecovery<PushSubFile>(subsPath(), {
    enabled: false,
    subscriptions: [],
  });
  const filtered = (subs.subscriptions || []).filter((s) => s.endpoint !== check.url!.toString());
  filtered.push({ endpoint: check.url.toString(), addedAt: new Date().toISOString() });
  atomicWriteJson(
    subsPath(),
    { enabled: true, subscriptions: filtered.slice(-MAX_SUBSCRIPTIONS) },
    { privateFile: true },
  );
  return { ok: true, status: getWebPushStatus() };
}

export function unsubscribeWebPush(endpoint?: string) {
  const subs = readJsonWithRecovery<PushSubFile>(subsPath(), {
    enabled: false,
    subscriptions: [],
  });
  const remaining = endpoint
    ? (subs.subscriptions || []).filter((s) => s.endpoint !== endpoint)
    : [];
  atomicWriteJson(
    subsPath(),
    { enabled: remaining.length > 0 ? subs.enabled : false, subscriptions: remaining },
    { privateFile: true },
  );
  return getWebPushStatus();
}

function buildVapidAuthHeader(endpointUrl: URL, vapid: VapidKeyFile): string {
  const header = base64Url(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = base64Url(
    Buffer.from(
      JSON.stringify({
        aud: `${endpointUrl.protocol}//${endpointUrl.host}`,
        exp,
        sub: "mailto:admin@example.invalid",
      }),
    ),
  );
  const signingInput = `${header}.${payload}`;
  const key = createPrivateKey(vapid.privatePem);
  const signer = createSign("SHA256");
  signer.update(signingInput);
  const sig = signer.sign({ key, dsaEncoding: "ieee-p1363" });
  const jwt = `${signingInput}.${base64Url(sig)}`;
  return `vapid t=${jwt}, k=${vapid.publicKeyB64Url}`;
}

/**
 * Send zero-payload push wakeups with fail-closed SSRF revalidation and redirect blocking.
 */
export async function sendZeroPayloadPushWakeup(): Promise<{ sent: number; failed: number }> {
  const subs = readJsonWithRecovery<PushSubFile>(subsPath(), {
    enabled: false,
    subscriptions: [],
  });
  if (!subs.enabled || !subs.subscriptions?.length) {
    return { sent: 0, failed: 0 };
  }
  const vapid = ensureVapidKeypair();
  let sent = 0;
  let failed = 0;
  const kept: PushSubFile["subscriptions"] = [];

  for (const sub of subs.subscriptions) {
    const check = await validateOutboundUrl(sub.endpoint, { requirePushAllowlist: true });
    if (!check.ok || !check.url || !check.resolvedIps?.length) {
      failed += 1;
      continue;
    }
    try {
      const res = await pinnedHttpsRequest(check.url, check.resolvedIps, {
        method: "POST",
        headers: {
          TTL: "120",
          Urgency: "normal",
          Authorization: buildVapidAuthHeader(check.url, vapid),
          "Content-Length": "0",
        },
        timeoutMs: 6000,
      });
      if (res.status === 404 || res.status === 410) {
        failed += 1;
        continue;
      }
      if (res.status >= 200 && res.status < 300) {
        sent += 1;
      } else {
        failed += 1;
      }
      kept.push(sub);
    } catch {
      failed += 1;
      kept.push(sub);
    }
  }

  if (kept.length !== subs.subscriptions.length) {
    atomicWriteJson(subsPath(), { enabled: subs.enabled, subscriptions: kept }, { privateFile: true });
  }
  return { sent, failed };
}
