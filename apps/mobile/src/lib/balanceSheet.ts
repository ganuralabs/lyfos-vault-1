// Empty-vault shape and the old local audit helper (both go with the old passphrase vault).

export function createEmptyVault() {
  return {
    version: 1,
    items: [],
    releaseSettings: { mainNominee: "", keyHolders: ["","","","",""], emergencyOnly: true },
    audit: [{ id: makeId(), event: "Vault created", at: new Date().toISOString() }]
  };
}

export function appendAuditEvent(vault: any, event: string) {
  const audit = vault?.audit ?? [];
  return { ...vault, audit: [{ id: makeId(), event, at: new Date().toISOString() }, ...audit] };
}

function makeId() {
  return (globalThis as any).crypto?.randomUUID?.() ?? `id_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
}
