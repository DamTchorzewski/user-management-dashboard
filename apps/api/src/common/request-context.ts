import { AsyncLocalStorage } from "node:async_hooks";
import { type NextFunction, type Request, type Response } from "express";
import { type AuthContext } from "../auth/auth-context.js";

/** What every service may need about the current request without passing it around (ADR 0006). */
export interface RequestContext {
  ip: string;
  userAgent: string;
  auth?: AuthContext;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Express middleware: opens the context for the rest of the request. */
export function requestContextMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const context: RequestContext = {
    ip: req.ip ?? req.socket.remoteAddress ?? "",
    userAgent: String(req.headers["user-agent"] ?? "").slice(0, 500),
  };
  storage.run(context, next);
}

/** The current request's context; outside a request (seed, start-up) an empty one. */
export function requestContext(): RequestContext {
  return storage.getStore() ?? { ip: "", userAgent: "" };
}

/** Runs `fn` with `context`, for code outside HTTP (seed) and tests. */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}
