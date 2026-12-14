import { Injectable } from "@nestjs/common";
import { type PasswordStrength } from "@umd/schemas";
import { ZxcvbnFactory } from "@zxcvbn-ts/core";
import * as common from "@zxcvbn-ts/language-common";
import * as en from "@zxcvbn-ts/language-en";
import argon2 from "argon2";

const zxcvbn = new ZxcvbnFactory({
  dictionary: { ...common.dictionary, ...en.dictionary },
  graphs: common.adjacencyGraphs,
  translations: en.translations,
});

/** Score zxcvbn must reach for a new password (0-4). */
export const MIN_PASSWORD_SCORE = 3;

/** argon2id with the OWASP parameters (19 MiB, 2 iterations), and the zxcvbn strength check. */
@Injectable()
export class PasswordService {
  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2 });
  }

  async verify(hash: string | null, password: string): Promise<boolean> {
    if (!hash) {
      // Same work as a real check, so a missing account does not answer faster.
      await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2 });
      return false;
    }
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  strength(password: string, userInputs: string[] = []): PasswordStrength {
    const inputs = userInputs
      .flatMap((input) => input.toLowerCase().split(/[^a-z0-9]+/))
      .filter((part) => part.length > 2);
    const result = zxcvbn.check(password.slice(0, 128), inputs);
    return {
      score: result.score,
      acceptable: password.length >= 12 && result.score >= MIN_PASSWORD_SCORE,
      warning: result.feedback.warning || null,
      suggestions: result.feedback.suggestions,
    };
  }
}
