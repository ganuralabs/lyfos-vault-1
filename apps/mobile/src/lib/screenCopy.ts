// Copy for the entry, recovery, add and restore screens (UNSLOP-REPORT table 3.4).
// Sentence case; no trailing period on short strings (headlines, labels, buttons);
// paragraphs keep their periods; no exclamation marks. Pure data, tested.

export const NBSP = "\u00A0";

/**
 * Balanced headline lines without a hard break. Words inside one clause are
 * bound with no-break spaces, so the line can only wrap between clauses.
 * A comma splits clauses; with no comma the text is split near its middle word.
 * Short text (three words or fewer) is returned unchanged.
 */
export function balanceHeadline(text: string): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= 3) return text;
  let cut = -1;
  const comma = words.findIndex((w, i) => i < words.length - 1 && /,$/.test(w));
  if (comma >= 0) cut = comma + 1;
  else {
    const half = text.length / 2;
    let run = 0, best = Infinity;
    for (let i = 0; i < words.length - 1; i++) {
      run += words[i].length + (i ? 1 : 0);
      const d = Math.abs(run - half);
      if (d < best) { best = d; cut = i + 1; }
    }
  }
  return `${words.slice(0, cut).join(NBSP)} ${words.slice(cut).join(NBSP)}`;
}

export const welcome = {
  headline: "Keep what matters, then pass it on",
  sub: "Sign in with your mobile number. We'll text you a code.",
  phoneLabel: "Your mobile number",
  codeTitle: "Enter the code",
  phonePlaceholder: "Mobile number",
  sendCode: "Send code",
  sendAgain: "Send again",
  useEmail: "Use email instead"
} as const;

/** Email sign-in (the path behind "Use email instead"). Sign-up never says "Welcome back". */
export const emailAuth = {
  signInTitle: "Welcome back",
  signUpTitle: "Create your account",
  magicTitle: "Sign in with a link",
  signInSub: "Sign in to sync your vault across devices. Your encrypted vault stays unreadable to Lyfos.",
  signUpSub: "Your account lets you open your vault on more than one device. Lyfos never sees your vault contents.",
  magicSub: "We'll email you a link. Open it on this phone to sign in.",
  emailLabel: "Email",
  passwordLabel: "Account password",
  newPasswordLabel: "Account password (at least 12 characters)",
  signIn: "Sign in",
  createAccount: "Create account",
  sendLink: "Email me a link",
  toSignUp: "Create an account",
  toSignIn: "Sign in instead",
  toMagic: "Email me a link instead",
  toPassword: "Use a password instead",
  agree: "By continuing you agree to the Terms, Privacy and Product disclaimer."
} as const;

export function emailTitle(mode: "sign-in" | "sign-up" | "magic"): string {
  return mode === "sign-up" ? emailAuth.signUpTitle : mode === "magic" ? emailAuth.magicTitle : emailAuth.signInTitle;
}

export const vaultChoice = {
  headline: "Everything your family will one day need",
  bullets: ["Encrypted before it's saved", "Works offline, on this device", "Released only to people you choose"] as const,
  create: "Create my vault",
  restore: "Restore my vault",
  invited: "I was invited"
} as const;

export const unlock = {
  open: "Welcome back",
  working: "Opening your vault",
  sealed: "Your vault is sealed",
  forgot: "Forgot passphrase?",
  usePassphrase: "Use passphrase",
  faceId: "Use Face ID",
  button: "Unlock"
} as const;

export const recovery = {
  introTitle: "Your recovery page",
  introBody: "If you lose this phone, this page is how you open your vault on a new one. Lyfos can't open it for you. That is what keeps it private.",
  introCaption: "Keep it with your will and property papers",
  saveTitle: "Your page is ready",
  wordsTitle: "Write these down",
  checkTitle: "Check your page",
  sheetTitle: "Recovery page",
  screenshotNote: "Don't take a screenshot of this page",
  savedTitle: "Page saved",
  savedBody: "Your vault can come back on any phone, as long as this page is safe",
  printCta: "Print or save my recovery page",
  handCta: "Write the words by hand instead"
} as const;

export const restore = {
  title: "Restore your vault",
  doneTitle: "Welcome back",
  doneBody: "Your vault is open on this phone"
} as const;

export const add = {
  title: "Add document",
  chooseSub: "Choose how to bring it in",
  camera: "Scan with camera",
  cameraSub: "The clearest way for paper",
  photo: "Choose a photo",
  photoSub: "From your library",
  file: "Choose a file",
  fileSub: "PDF or image from Files",
  nameTitle: "Name this document",
  nameLabel: "Name",
  areaLabel: "Area",
  namePlaceholder: "Document name",
  shareTitle: "Share with your trusted people",
  shareSub: "Off until you turn it on. Opens only after 90 days of no sign of you",
  seal: "Seal it",
  opening: "Opening your document",
  sealing: "Sealing",
  sealed: "Sealed",
  edit: "Edit details"
} as const;

/** Every short string above (headlines, labels, buttons): exported for the sentence-case test. */
export const shortStrings: readonly string[] = [
  welcome.headline, welcome.phoneLabel, welcome.codeTitle, welcome.sendCode, welcome.sendAgain, welcome.useEmail,
  vaultChoice.headline, ...vaultChoice.bullets, vaultChoice.create, vaultChoice.restore, vaultChoice.invited,
  unlock.open, unlock.working, unlock.sealed, unlock.usePassphrase, unlock.faceId, unlock.button,
  recovery.introTitle, recovery.introCaption, recovery.saveTitle, recovery.wordsTitle, recovery.checkTitle, recovery.sheetTitle,
  recovery.screenshotNote, recovery.savedTitle, recovery.savedBody, recovery.printCta, recovery.handCta,
  emailAuth.signInTitle, emailAuth.signUpTitle, emailAuth.magicTitle, emailAuth.emailLabel, emailAuth.passwordLabel,
  emailAuth.signIn, emailAuth.createAccount, emailAuth.sendLink, emailAuth.toSignUp, emailAuth.toSignIn, emailAuth.toMagic, emailAuth.toPassword,
  restore.title, restore.doneTitle, restore.doneBody,
  add.title, add.chooseSub, add.camera, add.cameraSub, add.photo, add.photoSub, add.file, add.fileSub,
  add.nameTitle, add.nameLabel, add.areaLabel, add.shareTitle, add.seal, add.opening, add.sealing, add.sealed, add.edit
];
