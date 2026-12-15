import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import {
  type InvitationInfo,
  type LoginResult,
  type Me,
  type PasskeyOptions,
  type PasswordStrength,
  type SessionToken,
} from "@umd/schemas";
import { type Request, type Response } from "express";
import { ZodSerializerDto } from "nestjs-zod";
import { ErrorResponseDto } from "../common/error.dto.js";
import { type AuthContext } from "./auth-context.js";
import {
  AcceptInvitationDto,
  ForgotPasswordDto,
  InvitationInfoDto,
  LoginDto,
  LoginResultDto,
  LoginTwoFactorDto,
  MeDto,
  PasskeyLoginDto,
  PasskeyOptionsDto,
  PasswordCheckDto,
  PasswordStrengthDto,
  ResetPasswordDto,
  SessionTokenDto,
} from "./auth.dto.js";
import { ACCESS_TOKEN_SECONDS, AuthService, type IssuedSession } from "./auth.service.js";
import { CurrentAuth, Public } from "./decorators.js";
import { PasskeysService } from "./passkeys.service.js";
import {
  assertSameOrigin,
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} from "./refresh-cookie.js";
import { AuthThrottle } from "./throttle.js";

function signedIn(response: Response, session: IssuedSession): SessionToken {
  setRefreshCookie(response, session.refreshToken);
  return {
    status: "signed_in",
    accessToken: session.accessToken,
    expiresIn: ACCESS_TOKEN_SECONDS,
    me: session.me,
  };
}

@ApiTags("auth")
@ApiTooManyRequestsResponse({ type: ErrorResponseDto })
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passkeys: PasskeysService,
  ) {}

  @Public()
  @AuthThrottle()
  @Post("login")
  @HttpCode(200)
  @ApiOkResponse({
    type: LoginResultDto,
    description: "Signed in (refresh cookie set), or the 2FA step.",
  })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(LoginResultDto)
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResult> {
    const outcome = await this.auth.login(body);
    if (outcome.status === "two_factor_required") return outcome;
    return signedIn(response, outcome);
  }

  @Public()
  @AuthThrottle()
  @Post("login/two-factor")
  @HttpCode(200)
  @ApiOkResponse({ type: SessionTokenDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(SessionTokenDto)
  async loginTwoFactor(
    @Body() body: LoginTwoFactorDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionToken> {
    return signedIn(response, await this.auth.loginTwoFactor(body));
  }

  @Public()
  @AuthThrottle()
  @Post("passkey/options")
  @HttpCode(200)
  @ApiOkResponse({ type: PasskeyOptionsDto, description: "For navigator.credentials.get()." })
  @ZodSerializerDto(PasskeyOptionsDto)
  passkeyOptions(): Promise<PasskeyOptions> {
    return this.passkeys.loginOptions();
  }

  @Public()
  @AuthThrottle()
  @Post("passkey")
  @HttpCode(200)
  @ApiOkResponse({
    type: SessionTokenDto,
    description: "Signed in with a passkey (no password or code).",
  })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(SessionTokenDto)
  async loginPasskey(
    @Body() body: PasskeyLoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionToken> {
    return signedIn(response, await this.passkeys.login(body));
  }

  @Public()
  @Post("refresh")
  @HttpCode(200)
  @ApiCookieAuth()
  @ApiOkResponse({
    type: SessionTokenDto,
    description: "A new access token; the refresh cookie is rotated.",
  })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(SessionTokenDto)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionToken> {
    assertSameOrigin(request);
    const token = readRefreshCookie(request);
    if (!token) throw new UnauthorizedException("Sign in first.");
    try {
      return signedIn(response, await this.auth.refresh(token));
    } catch (error) {
      clearRefreshCookie(response);
      throw error;
    }
  }

  @Public()
  @Post("logout")
  @HttpCode(204)
  @ApiCookieAuth()
  @ApiNoContentResponse({ description: "This session ends; the cookie is cleared." })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    assertSameOrigin(request);
    await this.auth.logout(readRefreshCookie(request));
    clearRefreshCookie(response);
  }

  @Get("me")
  @ApiBearerAuth()
  @ApiOkResponse({ type: MeDto })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(MeDto)
  me(@CurrentAuth() auth: AuthContext): Promise<Me> {
    return this.auth.me(auth);
  }

  @Public()
  @Post("password-strength")
  @HttpCode(200)
  @ApiOkResponse({
    type: PasswordStrengthDto,
    description: "zxcvbn score; acceptable from 3 with 12+ characters.",
  })
  @ZodSerializerDto(PasswordStrengthDto)
  passwordStrength(@Body() body: PasswordCheckDto): PasswordStrength {
    return this.auth.checkStrength(body.password, body.email, body.name);
  }

  @Public()
  @AuthThrottle()
  @Post("forgot-password")
  @HttpCode(202)
  @ApiAcceptedResponse({
    description: "Always the same answer; an e-mail goes out if the account exists.",
  })
  async forgotPassword(@Body() body: ForgotPasswordDto): Promise<void> {
    await this.auth.forgotPassword(body.email);
  }

  @Public()
  @AuthThrottle()
  @Post("reset-password")
  @HttpCode(204)
  @ApiNoContentResponse({ description: "Password changed; every session of the account ends." })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async resetPassword(@Body() body: ResetPasswordDto): Promise<void> {
    await this.auth.resetPassword(body);
  }

  @Public()
  @AuthThrottle()
  @Get("invitations/:token")
  @ApiOkResponse({ type: InvitationInfoDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(InvitationInfoDto)
  invitation(@Param("token") token: string): Promise<InvitationInfo> {
    return this.auth.invitationInfo(token);
  }

  @Public()
  @AuthThrottle()
  @Post("invitations/accept")
  @HttpCode(200)
  @ApiOkResponse({ type: SessionTokenDto, description: "The account is active and signed in." })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ZodSerializerDto(SessionTokenDto)
  async acceptInvitation(
    @Body() body: AcceptInvitationDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionToken> {
    return signedIn(response, await this.auth.acceptInvitation(body));
  }
}
