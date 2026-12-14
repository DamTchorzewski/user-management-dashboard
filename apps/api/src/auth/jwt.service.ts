import { Inject, Injectable } from "@nestjs/common";
import { jwtVerify, SignJWT } from "jose";
import { AUTH_KEYS, type AuthKeys } from "./secrets.js";

export const ACCESS_TOKEN_SECONDS = 15 * 60;
export const CHALLENGE_SECONDS = 5 * 60;

export interface AccessClaims {
  sub: string;
  /** Session id; absent for an impersonation token. */
  sid?: string;
  /** Impersonator's user id. */
  imp?: string;
}

/** HS256 tokens: `access` for API calls, `2fa` between the password and the code step. */
@Injectable()
export class JwtService {
  constructor(@Inject(AUTH_KEYS) private readonly keys: AuthKeys) {}

  signAccess(claims: AccessClaims): Promise<string> {
    const jwt = new SignJWT({
      typ: "access",
      ...(claims.sid && { sid: claims.sid }),
      ...(claims.imp && { imp: claims.imp }),
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(claims.sub)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`);
    return jwt.sign(this.keys.jwt);
  }

  async verifyAccess(token: string): Promise<AccessClaims | null> {
    const payload = await this.verify(token, "access");
    if (!payload?.sub) return null;
    return {
      sub: payload.sub,
      ...(typeof payload.sid === "string" && { sid: payload.sid }),
      ...(typeof payload.imp === "string" && { imp: payload.imp }),
    };
  }

  signChallenge(userId: string): Promise<string> {
    return new SignJWT({ typ: "2fa" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(`${CHALLENGE_SECONDS}s`)
      .sign(this.keys.jwt);
  }

  async verifyChallenge(token: string): Promise<string | null> {
    return (await this.verify(token, "2fa"))?.sub ?? null;
  }

  private async verify(token: string, typ: string) {
    try {
      const { payload } = await jwtVerify(token, this.keys.jwt, { algorithms: ["HS256"] });
      return payload.typ === typ ? payload : null;
    } catch {
      return null;
    }
  }
}
