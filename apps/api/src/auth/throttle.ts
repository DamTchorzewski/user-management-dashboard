import { Throttle } from "@nestjs/throttler";
import { loadEnv } from "../config/env.js";

const limit = loadEnv().AUTH_RATE_LIMIT;

/** Sign-in and link routes: `AUTH_RATE_LIMIT` requests per IP and minute (default 10). */
export const AuthThrottle = () => Throttle({ default: { limit: () => limit, ttl: 60_000 } });
