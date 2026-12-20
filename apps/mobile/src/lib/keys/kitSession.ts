// In-memory holder for the just-created Recovery Kit phrase, so the first-save gate can
// reopen the kit in the same app session. Never persisted: a restart loses it by design.
let pending: string | null = null;
export function holdKitPhrase(p: string): void { pending = p; }
export function peekKitPhrase(): string | null { return pending; }
export function clearKitPhrase(): void { pending = null; }

// A rotated kit stays here, unuploaded, until the user passes the check step. Abandoning the
// screen therefore leaves the old kit working on the server.
export interface PendingRotation { kitBlob: string; identityPublicKey: string; devicePublicKey: string; e2eeBackup: boolean }
let rotation: PendingRotation | null = null;
export function holdRotation(r: PendingRotation): void { rotation = r; }
export function takeRotation(): PendingRotation | null { const r = rotation; rotation = null; return r; }
export function dropRotation(): void { rotation = null; }
