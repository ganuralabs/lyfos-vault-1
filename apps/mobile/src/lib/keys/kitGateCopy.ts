// Words for the recovery page screen when the 24 words are no longer in memory.
// The state must agree with Settings, which reads the same kit-confirmed flag.

export interface KitGateCopy { title: string; body: string; cta: string }

export function kitGateCopy(confirmed: boolean | null): KitGateCopy {
  if (confirmed === true) {
    return {
      title: "Your recovery page is saved",
      body: "For your safety, Lyfos shows the 24 words only once, so they can't be shown again here. If you lost your page, you can make a new one. The old page will stop working.",
      cta: "Make a new recovery page"
    };
  }
  return {
    title: "Your recovery page isn't confirmed yet",
    body: "For your safety, Lyfos shows the 24 words only once. They are no longer on this phone, so this page can't be reopened here. You can make a new one. The old page will stop working.",
    cta: "Make a new recovery page"
  };
}
