import type { VercelRequest } from "@vercel/node";

export function parsePositiveInt(
  value: string | string[] | undefined,
): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 2147483647
    ? parsed
    : null;
}

export function isSameOriginRequest(req: VercelRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = req.headers["x-forwarded-host"];
  const host = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
