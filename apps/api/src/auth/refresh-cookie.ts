import { ForbiddenException } from "@nestjs/common";
import { type Request, type Response } from "express";
import { loadEnv } from "../config/env.js";
import { SESSION_DAYS } from "./auth.service.js";

const env = loadEnv();
const secure = env.APP_URL.startsWith("https://");

/**
 * `__Host-umd_refresh` over HTTPS (`Secure`, `Path=/`, no `Domain`, ADR 0004); plain `umd_refresh` on an HTTP
 * address such as `http://localhost:3000`, where browsers drop `Secure` cookies.
 */
export const REFRESH_COOKIE = secure ? "__Host-umd_refresh" : "umd_refresh";

export function setRefreshCookie(response: Response, token: string): void {
  response.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DAYS * 86_400_000,
  });
}

export function clearRefreshCookie(response: Response): void {
  response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure, sameSite: "strict", path: "/" });
}

export function readRefreshCookie(request: Request): string | undefined {
  const value = (request.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
  return value || undefined;
}

/** Cookie-authenticated writes accept no foreign `Origin` (a second line behind `SameSite=Strict`). */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.origin;
  if (!origin) return;
  const allowed = new Set([
    new URL(env.APP_URL).origin,
    `${request.protocol}://${request.headers.host}`,
  ]);
  if (!allowed.has(origin)) throw new ForbiddenException("Cross-site request refused.");
}
