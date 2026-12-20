// In-memory holder for the just-created Recovery Kit phrase, so the first-save gate can
// reopen the kit in the same app session. Never persisted: a restart loses it by design.
let pending: string | null = null;
export function holdKitPhrase(p: string): void { pending = p; }
export function peekKitPhrase(): string | null { return pending; }
export function clearKitPhrase(): void { pending = null; }
