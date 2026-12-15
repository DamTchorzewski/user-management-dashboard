import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  type AccessToken,
  type AccessTokenUse,
  type CreatedAccessToken,
  type Passkey,
  type PasskeyOptions,
  type Me,
  type RecoveryCodes,
  type Session,
  type TwoFactorSetup,
} from "@umd/schemas";
import { eq } from "drizzle-orm";
import { ZodSerializerDto } from "nestjs-zod";
import { AuditService } from "../audit/audit.service.js";
import { type AuthContext } from "../auth/auth-context.js";
import {
  AccessTokenListDto,
  AccessTokenUseListDto,
  ChangePasswordDto,
  PasskeyDto,
  PasskeyListDto,
  PasskeyOptionsDto,
  RegisterPasskeyDto,
  RenamePasskeyDto,
  CreateAccessTokenDto,
  CreatedAccessTokenDto,
  MeDto,
  RecoveryCodesDto,
  SessionListDto,
  TwoFactorConfirmDto,
  TwoFactorDisableDto,
  TwoFactorSetupDto,
  UpdateProfileDto,
} from "../auth/auth.dto.js";
import { AuthService } from "../auth/auth.service.js";
import { CurrentAuth, SessionOnly } from "../auth/decorators.js";
import { PasskeysService } from "../auth/passkeys.service.js";
import { TwoFactorService } from "../auth/two-factor.service.js";
import { DATABASE, type Database } from "../db/database.js";
import { users } from "../db/schema.js";
import { AccessTokensService } from "../tokens/access-tokens.service.js";

/** The signed-in user's own account: profile, password, 2FA, passkeys, sessions and access tokens. */
@ApiTags("account")
@ApiBearerAuth()
@SessionOnly()
@Controller("account")
export class AccountController {
  constructor(
    private readonly auth: AuthService,
    private readonly twoFactor: TwoFactorService,
    private readonly tokens: AccessTokensService,
    private readonly passkeys: PasskeysService,
    private readonly audit: AuditService,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  @Patch("profile")
  @ApiOkResponse({ type: MeDto })
  @ZodSerializerDto(MeDto)
  async updateProfile(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UpdateProfileDto,
  ): Promise<Me> {
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ name: body.name }).where(eq(users.id, auth.user.id));
      await this.audit.record(
        {
          action: "user.updated",
          resourceType: "user",
          resourceId: auth.user.id,
          resourceLabel: auth.user.email,
          before: { name: auth.user.name },
          after: { name: body.name },
        },
        tx,
      );
    });
    return this.auth.me({ ...auth, user: { ...auth.user, name: body.name } });
  }

  @Post("password")
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Changed; other devices are signed out." })
  async changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ChangePasswordDto,
  ): Promise<void> {
    await this.auth.changePassword(auth, body);
  }

  @Get("sessions")
  @ApiOkResponse({ type: SessionListDto })
  @ZodSerializerDto(SessionListDto)
  sessions(@CurrentAuth() auth: AuthContext): Promise<Session[]> {
    return this.auth.listSessions(auth);
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  @ApiNoContentResponse()
  async revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.auth.revokeSession(auth, id);
  }

  @Post("sessions/revoke-all")
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Signs out everywhere, this device included." })
  async signOutEverywhere(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.auth.logoutEverywhere(auth);
  }

  @Post("two-factor/setup")
  @ApiCreatedResponse({ type: TwoFactorSetupDto })
  @ZodSerializerDto(TwoFactorSetupDto)
  setupTwoFactor(@CurrentAuth() auth: AuthContext): Promise<TwoFactorSetup> {
    return this.twoFactor.setup(auth.user);
  }

  @Post("two-factor/confirm")
  @ApiCreatedResponse({
    type: RecoveryCodesDto,
    description: "2FA is on; the recovery codes are shown once.",
  })
  @ZodSerializerDto(RecoveryCodesDto)
  confirmTwoFactor(
    @CurrentAuth() auth: AuthContext,
    @Body() body: TwoFactorConfirmDto,
  ): Promise<RecoveryCodes> {
    return this.twoFactor.confirm(auth.user, body.code);
  }

  @Post("two-factor/disable")
  @HttpCode(204)
  @ApiNoContentResponse()
  async disableTwoFactor(
    @CurrentAuth() auth: AuthContext,
    @Body() body: TwoFactorDisableDto,
  ): Promise<void> {
    await this.twoFactor.disable(auth.user, body.password, body.code);
  }

  @Post("two-factor/recovery-codes")
  @ApiCreatedResponse({
    type: RecoveryCodesDto,
    description: "New codes; the old ones stop working.",
  })
  @ZodSerializerDto(RecoveryCodesDto)
  regenerateRecoveryCodes(
    @CurrentAuth() auth: AuthContext,
    @Body() body: TwoFactorConfirmDto,
  ): Promise<RecoveryCodes> {
    return this.twoFactor.regenerate(auth.user, body.code);
  }

  @Get("tokens")
  @ApiOkResponse({ type: AccessTokenListDto })
  @ZodSerializerDto(AccessTokenListDto)
  listTokens(@CurrentAuth() auth: AuthContext): Promise<AccessToken[]> {
    return this.tokens.list(auth.user.id);
  }

  @Post("tokens")
  @ApiCreatedResponse({ type: CreatedAccessTokenDto, description: "The secret is shown once." })
  @ZodSerializerDto(CreatedAccessTokenDto)
  createToken(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateAccessTokenDto,
  ): Promise<CreatedAccessToken> {
    return this.tokens.create(auth, body);
  }

  @Delete("tokens/:id")
  @HttpCode(204)
  @ApiNoContentResponse()
  async revokeToken(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tokens.revoke(auth.user.id, id);
  }

  @Get("tokens/:id/uses")
  @ApiOkResponse({
    type: AccessTokenUseListDto,
    description: "The last 100 requests, newest first.",
  })
  @ZodSerializerDto(AccessTokenUseListDto)
  tokenUses(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<AccessTokenUse[]> {
    return this.tokens.uses(auth.user.id, id);
  }

  @Get("passkeys")
  @ApiOkResponse({ type: PasskeyListDto })
  @ZodSerializerDto(PasskeyListDto)
  listPasskeys(@CurrentAuth() auth: AuthContext): Promise<Passkey[]> {
    return this.passkeys.list(auth.user.id);
  }

  @Post("passkeys/options")
  @HttpCode(200)
  @ApiOkResponse({ type: PasskeyOptionsDto, description: "For navigator.credentials.create()." })
  @ZodSerializerDto(PasskeyOptionsDto)
  passkeyOptions(@CurrentAuth() auth: AuthContext): Promise<PasskeyOptions> {
    return this.passkeys.registrationOptions(auth.user);
  }

  @Post("passkeys")
  @ApiCreatedResponse({ type: PasskeyDto })
  @ZodSerializerDto(PasskeyDto)
  registerPasskey(
    @CurrentAuth() auth: AuthContext,
    @Body() body: RegisterPasskeyDto,
  ): Promise<Passkey> {
    return this.passkeys.register(auth.user.id, body);
  }

  @Patch("passkeys/:id")
  @ApiOkResponse({ type: PasskeyDto })
  @ZodSerializerDto(PasskeyDto)
  renamePasskey(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: RenamePasskeyDto,
  ): Promise<Passkey> {
    return this.passkeys.rename(auth.user.id, id, body.name);
  }

  @Delete("passkeys/:id")
  @HttpCode(204)
  @ApiNoContentResponse()
  async removePasskey(
    @CurrentAuth() auth: AuthContext,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.passkeys.remove(auth.user.id, id);
  }
}
