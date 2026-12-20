// One-time notice shown on /restore when the user's vault already exists on the server.
export const VAULT_EXISTS_NOTICE = "Your vault already exists, so let's restore it instead.";
export const VAULT_EXISTS_PARAM = "exists";

/** The `notice` search param value to route with, or null when nothing should be said. */
export function restoreNoticeParam(vaultExists: boolean): string | null { return vaultExists ? VAULT_EXISTS_PARAM : null; }

/** Maps the `notice` search param to the line shown on Restore. Unknown values show nothing. */
export function restoreNoticeText(param?: string | string[] | null): string | null {
  const p = Array.isArray(param) ? param[0] : param;
  return p === VAULT_EXISTS_PARAM ? VAULT_EXISTS_NOTICE : null;
}
