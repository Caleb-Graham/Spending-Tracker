import type { VercelRequest, VercelResponse } from "@vercel/node";
import { get } from "@vercel/blob";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// Call only after the feature has authorized access to this specific record.
export async function sendPrivateBlob(
  req: VercelRequest,
  res: VercelResponse,
  pathname: string,
  name: string,
  disposition: "inline" | "attachment",
) {
  const result = await get(pathname, {
    access: "private",
    ifNoneMatch:
      disposition === "inline" ? req.headers["if-none-match"] : undefined,
  });
  if (!result) return res.status(404).json({ error: "Receipt file not found" });
  if (result.statusCode === 304) return res.status(304).end();
  res.setHeader("Content-Type", result.blob.contentType);
  res.setHeader(
    "Content-Disposition",
    `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`,
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("ETag", result.blob.etag);
  res.setHeader(
    "Cache-Control",
    disposition === "inline" ? "private, no-cache" : "private, no-store",
  );
  await pipeline(Readable.fromWeb(result.stream as any), res);
  return;
}
