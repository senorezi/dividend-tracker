// What an account may be called, for the page's form and the API alike, and how requests
// name an account. Plain zod, no React.
import { z } from "zod";
import { normalizeAccountName } from "@/core/domain/dividends";

/** The longest name, so five tabs stay readable. */
export const MAX_ACCOUNT_NAME = 30;

const NAME = `Use 1 to ${MAX_ACCOUNT_NAME} characters.`;
const GONE = "That account can\u2019t be found. Reload the page.";

// Control characters and invisible direction marks could make one name look like another.
const INVISIBLE = /[\p{Cc}\p{Cf}]/u;

const name = z
  .string(NAME)
  .transform(normalizeAccountName)
  .pipe(
    z
      .string()
      .min(1, NAME)
      .max(MAX_ACCOUNT_NAME, NAME)
      .refine((value) => !INVISIBLE.test(value), "Use only visible characters."),
  );

/** An account's id: a number in a JSON body, digits in a query. */
export const accountId = z.preprocess(
  (value) => (typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : value),
  z.number(GONE).int(GONE).positive(GONE),
);

/** The body of POST /api/accounts. */
export const NewAccountBody = z.object({ name });

/** The body of PUT /api/accounts. */
export const AccountBody = z.object({ id: accountId, name });

/** The query of DELETE /api/accounts?id=2. */
export const AccountQuery = z.object({ id: accountId });

/** The form's check before it sends: the tidied name, or what's wrong with it. */
export function checkAccountName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const parsed = name.safeParse(raw);
  return parsed.success ? { ok: true, name: parsed.data } : { ok: false, error: parsed.error.issues[0].message };
}
