import { Global, Module } from "@nestjs/common";
import { AccountController } from "../account/account.controller.js";
import { loadEnv } from "../config/env.js";
import { AccessTokensService } from "../tokens/access-tokens.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { AuthService } from "./auth.service.js";
import { JwtService } from "./jwt.service.js";
import { PasskeysService } from "./passkeys.service.js";
import { PasswordService } from "./password.service.js";
import { AUTH_KEYS, loadAuthKeys } from "./secrets.js";
import { TwoFactorService } from "./two-factor.service.js";

@Global()
@Module({
  controllers: [AuthController, AccountController],
  providers: [
    { provide: AUTH_KEYS, useFactory: () => loadAuthKeys(loadEnv()) },
    JwtService,
    PasswordService,
    TwoFactorService,
    AuthService,
    PasskeysService,
    AccessTokensService,
    AuthGuard,
  ],
  exports: [AUTH_KEYS, AuthService, AccessTokensService, JwtService, PasswordService, AuthGuard],
})
export class AuthModule {}
