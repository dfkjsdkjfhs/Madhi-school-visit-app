import { createHash, timingSafeEqual } from "node:crypto";

function safeEqual(a: string, b: string) {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * KoboToolbox REST Services support HTTP Basic authentication. The webhook is
 * rejected unless credentials are configured and match.
 */
export function isAuthorizedWebhook(authorization: string | null, user: string, password: string): boolean {
  if (!user || !password) return false;
  if (!authorization?.startsWith("Basic ")) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(authorization.slice(6).trim(), "base64").toString("utf8");
  } catch {
    return false;
  }
  const i = decoded.indexOf(":");
  if (i < 0) return false;
  const okUser = safeEqual(decoded.slice(0, i), user);
  const okPass = safeEqual(decoded.slice(i + 1), password);
  return okUser && okPass;
}
