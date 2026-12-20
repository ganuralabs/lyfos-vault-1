// Empty-vault shape (goes with the old passphrase vault).

export function createEmptyVault() {
  return {
    version: 1,
    items: [],
    releaseSettings: { mainNominee: "", keyHolders: ["","","","",""], emergencyOnly: true }
  };
}
