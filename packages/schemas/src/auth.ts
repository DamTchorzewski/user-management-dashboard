import { z } from "zod";
import { isoDateTimeSchema } from "./common";
import { permissionSchema } from "./roles";
import { emailSchema, nameSchema, userSchema } from "./users";

/** Length rules of a new password; the API also asks for a zxcvbn score of 3 or more. */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, { message: `Use at least ${PASSWORD_MIN} characters.` })
  .max(PASSWORD_MAX, { message: `Use at most ${PASSWORD_MAX} characters.` });

export const loginSchema = z
  .object({ email: emailSchema, password: z.string().min(1).max(PASSWORD_MAX) })
  .meta({ id: "Login" });

export type Login = z.infer<typeof loginSchema>;

/** A six-digit code from the authenticator app. */
export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, { message: "Enter the 6-digit code." });

/** A recovery code as shown: `xxxxx-xxxxx`, any case, dashes optional. */
export const recoveryCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((value) => value.replace(/[^a-z0-9]/g, ""))
  .pipe(z.string().length(10, { message: "Enter a recovery code." }));

export const loginTwoFactorSchema = z
  .object({
    challenge: z.string().min(1),
    code: totpCodeSchema.optional(),
    recoveryCode: recoveryCodeSchema.optional(),
  })
  .refine((value) => Boolean(value.code) !== Boolean(value.recoveryCode), {
    message: "Enter a code or a recovery code.",
    path: ["code"],
  })
  .meta({ id: "LoginTwoFactor" });

export type LoginTwoFactor = z.infer<typeof loginTwoFactorSchema>;

/** The signed-in user, their permissions, and who impersonates them, if anyone. */
export const meSchema = z
  .object({
    user: userSchema,
    roleName: z.string(),
    permissions: z.array(permissionSchema),
    canImpersonate: z.boolean(),
    impersonator: z.object({ id: z.uuid(), name: z.string(), email: z.email() }).nullable(),
  })
  .meta({ id: "Me" });

export type Me = z.infer<typeof meSchema>;

/** Answer of a sign-in step: a session (token + `me`), or the 2FA step. */
export const sessionTokenSchema = z
  .object({
    status: z.literal("signed_in"),
    accessToken: z.string(),
    expiresIn: z.number().int().describe("Seconds until the access token expires."),
    me: meSchema,
  })
  .meta({ id: "SessionToken" });

export type SessionToken = z.infer<typeof sessionTokenSchema>;

export const loginResultSchema = z
  .discriminatedUnion("status", [
    sessionTokenSchema,
    z.object({
      status: z.literal("two_factor_required"),
      challenge: z.string().describe("Send it back with the code within 5 minutes."),
    }),
  ])
  .meta({ id: "LoginResult" });

export type LoginResult = z.infer<typeof loginResultSchema>;

export const sessionSchema = z
  .object({
    id: z.uuid(),
    device: z.string().describe("Browser and system read from the User-Agent."),
    userAgent: z.string(),
    ip: z.string(),
    createdAt: isoDateTimeSchema,
    lastUsedAt: isoDateTimeSchema,
    expiresAt: isoDateTimeSchema,
    current: z.boolean(),
  })
  .meta({ id: "Session" });

export type Session = z.infer<typeof sessionSchema>;

export const sessionListSchema = z.array(sessionSchema).meta({ id: "SessionList" });

export const forgotPasswordSchema = z.object({ email: emailSchema }).meta({ id: "ForgotPassword" });

export const resetPasswordSchema = z
  .object({ token: z.string().min(20).max(200), password: newPasswordSchema })
  .meta({ id: "ResetPassword" });

export type ResetPassword = z.infer<typeof resetPasswordSchema>;

export const invitationInfoSchema = z
  .object({ email: z.email(), name: z.string(), expiresAt: isoDateTimeSchema })
  .meta({ id: "InvitationInfo" });

export type InvitationInfo = z.infer<typeof invitationInfoSchema>;

export const acceptInvitationSchema = z
  .object({ token: z.string().min(20).max(200), name: nameSchema, password: newPasswordSchema })
  .meta({ id: "AcceptInvitation" });

export type AcceptInvitation = z.infer<typeof acceptInvitationSchema>;

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1).max(PASSWORD_MAX), newPassword: newPasswordSchema })
  .meta({ id: "ChangePassword" });

export type ChangePassword = z.infer<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({ name: nameSchema }).meta({ id: "UpdateProfile" });

export const twoFactorSetupSchema = z
  .object({
    secret: z.string().describe("Base32, for typing into the app by hand."),
    otpauthUrl: z.string(),
    qrCode: z.string().describe("The otpauth URL as a PNG data URL."),
  })
  .meta({ id: "TwoFactorSetup" });

export type TwoFactorSetup = z.infer<typeof twoFactorSetupSchema>;

export const twoFactorConfirmSchema = z
  .object({ code: totpCodeSchema })
  .meta({ id: "TwoFactorConfirm" });

export const twoFactorDisableSchema = z
  .object({ password: z.string().min(1).max(PASSWORD_MAX), code: totpCodeSchema })
  .meta({ id: "TwoFactorDisable" });

export const recoveryCodesSchema = z
  .object({ codes: z.array(z.string()).describe("Shown once; each works one time.") })
  .meta({ id: "RecoveryCodes" });

export type RecoveryCodes = z.infer<typeof recoveryCodesSchema>;

export const passwordCheckSchema = z
  .object({
    password: z.string().max(PASSWORD_MAX),
    email: z.string().optional(),
    name: z.string().optional(),
  })
  .meta({ id: "PasswordCheck" });

export const passwordStrengthSchema = z
  .object({
    score: z.number().int().min(0).max(4),
    acceptable: z.boolean(),
    warning: z.string().nullable(),
    suggestions: z.array(z.string()),
  })
  .meta({ id: "PasswordStrength" });

export type PasswordStrength = z.infer<typeof passwordStrengthSchema>;

/** WebAuthn JSON from the browser or for it (SimpleWebAuthn checks the content). */
const webAuthnJsonSchema = z.record(z.string(), z.unknown());

export const passkeySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    deviceType: z.enum(["singleDevice", "multiDevice"]),
    backedUp: z.boolean().describe("Synced by a password manager or platform (multi-device)."),
    transports: z.array(z.string()),
    createdAt: isoDateTimeSchema,
    lastUsedAt: isoDateTimeSchema.nullable(),
  })
  .meta({ id: "Passkey" });

export type Passkey = z.infer<typeof passkeySchema>;

export const passkeyListSchema = z.array(passkeySchema).meta({ id: "PasskeyList" });

export const passkeyNameSchema = z
  .string()
  .trim()
  .min(1, { message: "Enter a name." })
  .max(60, { message: "Use at most 60 characters." });

/** Options for `navigator.credentials.create()`/`get()` and a signed challenge to send back within 5 minutes. */
export const passkeyOptionsSchema = z
  .object({ challenge: z.string(), options: webAuthnJsonSchema })
  .meta({ id: "PasskeyOptions" });

export type PasskeyOptions = z.infer<typeof passkeyOptionsSchema>;

export const registerPasskeySchema = z
  .object({ challenge: z.string().min(1), name: passkeyNameSchema, response: webAuthnJsonSchema })
  .meta({ id: "RegisterPasskey" });

export type RegisterPasskey = z.infer<typeof registerPasskeySchema>;

export const renamePasskeySchema = z
  .object({ name: passkeyNameSchema })
  .meta({ id: "RenamePasskey" });

export const passkeyLoginSchema = z
  .object({ challenge: z.string().min(1), response: webAuthnJsonSchema })
  .meta({ id: "PasskeyLogin" });

export type PasskeyLogin = z.infer<typeof passkeyLoginSchema>;
