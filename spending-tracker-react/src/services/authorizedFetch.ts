import { hexclaveApp } from "../utils/auth";

export async function authorizedFetch(
  url: `/api/${string}`,
  init: RequestInit = {},
): Promise<Response> {
  const authorization = await hexclaveApp.getAuthorizationHeader();
  const headers = new Headers(init.headers);
  if (authorization) headers.set("Authorization", authorization);
  return fetch(url, { ...init, headers });
}
