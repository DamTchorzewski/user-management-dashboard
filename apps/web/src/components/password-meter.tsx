import { passwordStrengthSchema } from "@umd/schemas";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const labels = ["Very weak", "Weak", "Fair", "Strong", "Very strong"];

/** Asks the API (zxcvbn) how strong the password is, 300 ms after the last key. */
export function PasswordMeter({
  password,
  email,
  name,
}: {
  password: string;
  email?: string;
  name?: string;
}) {
  const [debounced, setDebounced] = useState(password);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(password), 300);
    return () => clearTimeout(timer);
  }, [password]);
  const strength = useQuery({
    queryKey: ["password-strength", debounced, email, name],
    queryFn: () =>
      api("/auth/password-strength", passwordStrengthSchema, {
        method: "POST",
        body: { password: debounced, email, name },
      }),
    enabled: debounced.length > 0,
    staleTime: Infinity,
  });
  if (!password) return null;
  const score = strength.data?.score ?? 0;
  return (
    <div className="flex flex-col gap-1" aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className={cn(
              "h-1.5 flex-1 rounded-full bg-muted",
              strength.data &&
                index < Math.max(score, 1) &&
                (score >= 3 ? "bg-success" : score === 2 ? "bg-amber-500" : "bg-destructive"),
            )}
          />
        ))}
      </div>
      {strength.data && (
        <p className="text-xs text-muted-foreground">
          {labels[score]}
          {password.length < 12 && " · use at least 12 characters"}
          {strength.data.warning && ` · ${strength.data.warning}`}
        </p>
      )}
    </div>
  );
}
