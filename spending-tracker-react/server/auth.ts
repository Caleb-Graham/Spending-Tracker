import type { HexclaveServerApp as HexclaveServerAppInstance } from "@hexclave/react";
import type { VercelRequest } from "@vercel/node";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { HexclaveServerApp } =
  require("@hexclave/react") as typeof import("@hexclave/react");

let serverApp: HexclaveServerAppInstance | null = null;

export function getHexclaveConfig() {
  const projectId = process.env.VITE_HEXCLAVE_PROJECT_ID;
  const secretServerKey = process.env.HEXCLAVE_SECRET_KEY;
  if (!projectId || !secretServerKey)
    throw new Error("Missing Hexclave server configuration");
  return { projectId, secretServerKey };
}

function getServerApp(): HexclaveServerAppInstance {
  if (!serverApp) {
    const { projectId, secretServerKey } = getHexclaveConfig();
    serverApp = new HexclaveServerApp({
      projectId,
      secretServerKey,
      tokenStore: "cookie",
      noAutomaticPrefetch: true,
    });
  }
  return serverApp;
}

export async function getAuthenticatedUserId(
  req: VercelRequest,
): Promise<string | null> {
  const user = await getServerApp().getUser({ tokenStore: req as any });
  return user?.id || null;
}
