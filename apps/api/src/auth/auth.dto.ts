import {
  acceptInvitationSchema,
  accessTokenListSchema,
  accessTokenUseListSchema,
  passkeyListSchema,
  passkeyLoginSchema,
  passkeyOptionsSchema,
  passkeySchema,
  registerPasskeySchema,
  renamePasskeySchema,
  changePasswordSchema,
  createAccessTokenSchema,
  createdAccessTokenSchema,
  forgotPasswordSchema,
  invitationInfoSchema,
  loginResultSchema,
  loginSchema,
  loginTwoFactorSchema,
  meSchema,
  passwordCheckSchema,
  passwordStrengthSchema,
  recoveryCodesSchema,
  resetPasswordSchema,
  sessionListSchema,
  sessionTokenSchema,
  twoFactorConfirmSchema,
  twoFactorDisableSchema,
  twoFactorSetupSchema,
  updateProfileSchema,
} from "@umd/schemas";
import { createZodDto } from "nestjs-zod";

export class LoginDto extends createZodDto(loginSchema) {}
export class LoginTwoFactorDto extends createZodDto(loginTwoFactorSchema) {}
// A union cannot be a class base: the DTO is the value createZodDto returns.
export const LoginResultDto = createZodDto(loginResultSchema);
export class SessionTokenDto extends createZodDto(sessionTokenSchema) {}
export class MeDto extends createZodDto(meSchema) {}
export class SessionListDto extends createZodDto(sessionListSchema) {}
export class ForgotPasswordDto extends createZodDto(forgotPasswordSchema) {}
export class ResetPasswordDto extends createZodDto(resetPasswordSchema) {}
export class InvitationInfoDto extends createZodDto(invitationInfoSchema) {}
export class AcceptInvitationDto extends createZodDto(acceptInvitationSchema) {}
export class ChangePasswordDto extends createZodDto(changePasswordSchema) {}
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
export class TwoFactorSetupDto extends createZodDto(twoFactorSetupSchema) {}
export class TwoFactorConfirmDto extends createZodDto(twoFactorConfirmSchema) {}
export class TwoFactorDisableDto extends createZodDto(twoFactorDisableSchema) {}
export class RecoveryCodesDto extends createZodDto(recoveryCodesSchema) {}
export class PasswordCheckDto extends createZodDto(passwordCheckSchema) {}
export class PasswordStrengthDto extends createZodDto(passwordStrengthSchema) {}
export class AccessTokenListDto extends createZodDto(accessTokenListSchema) {}
export class CreateAccessTokenDto extends createZodDto(createAccessTokenSchema) {}
export class CreatedAccessTokenDto extends createZodDto(createdAccessTokenSchema) {}
export class AccessTokenUseListDto extends createZodDto(accessTokenUseListSchema) {}
export class PasskeyDto extends createZodDto(passkeySchema) {}
export class PasskeyListDto extends createZodDto(passkeyListSchema) {}
export class PasskeyOptionsDto extends createZodDto(passkeyOptionsSchema) {}
export class RegisterPasskeyDto extends createZodDto(registerPasskeySchema) {}
export class RenamePasskeyDto extends createZodDto(renamePasskeySchema) {}
export class PasskeyLoginDto extends createZodDto(passkeyLoginSchema) {}
