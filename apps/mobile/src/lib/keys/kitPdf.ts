// Printable Recovery Kit: one A4 page, self-contained HTML (no network, system fonts).
import { qrSvgString } from "./qrSvg";

export interface KitPdfArgs { phrase: string; ownerName: string; dateISO: string; appName: "Lyfos" | string; }

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function formatKitDate(dateISO: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateISO);
  if (!m) return dateISO;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

export function kitPayload(phrase: string): string {
  return `lyfos-kit:1:${phrase.trim().split(/\s+/).join(" ")}`;
}

export function buildKitHtml({ phrase, ownerName, dateISO, appName }: KitPdfArgs): string {
  const words = phrase.trim().split(/\s+/);
  const groups: string[] = [];
  for (let g = 0; g < 6; g++) {
    const items = words.slice(g * 4, g * 4 + 4).map((w, i) =>
      `<li><span class="n">${g * 4 + i + 1}</span><span class="w">${esc(w)}</span></li>`).join("");
    groups.push(`<ol class="group">${items}</ol>`);
  }
  const qr = qrSvgString(kitPayload(phrase), 190);
  const app = esc(appName);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${app} Recovery Page</title>
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #111; }
body { font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Helvetica, Arial, sans-serif; width: 210mm; height: 297mm; padding: 18mm 18mm 14mm; display: flex; flex-direction: column; }
h1 { font-size: 26pt; font-weight: 600; margin: 0 0 2mm; letter-spacing: -0.01em; }
.sub { font-size: 11pt; color: #555; margin: 0 0 10mm; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; }
.group { list-style: none; margin: 0; padding: 4mm 4mm; border: 0.3mm solid #bbb; border-radius: 3mm; }
.group li { display: flex; align-items: baseline; padding: 1.6mm 0; }
.n { width: 9mm; font-size: 11pt; color: #666; font-variant-numeric: tabular-nums; }
.w { font-size: 18pt; font-weight: 600; }
.row { display: flex; gap: 10mm; align-items: center; margin-top: 10mm; }
.meta { font-size: 12pt; line-height: 1.55; max-width: 95mm; }
.meta b { display: block; font-size: 14pt; margin-bottom: 1.5mm; }
.notes { margin-top: 10mm; font-size: 11.5pt; line-height: 1.55; }
.notes p { margin: 0 0 3mm; }
.warn { font-weight: 600; }
.foot { margin-top: auto; font-size: 9pt; color: #888; }
</style></head><body>
<h1>${app} Recovery Page</h1>
<p class="sub">For ${esc(ownerName) || "the owner"} · ${esc(formatKitDate(dateISO))}. Your 24 words, in this order.</p>
<div class="grid">${groups.join("")}</div>
<div class="row">${qr}<div class="meta"><b>Opening your vault on a new phone</b>Install ${app}, choose Restore, then scan this code with the camera. Or type the 24 words above, in order.</div></div>
<div class="notes">
<p>Keep this page with your will and property papers.</p>
<p>If you lose your phone, this page is how you open your vault on a new one. ${app} cannot open it for you. That is what keeps it private.</p>
<p class="warn">Anyone who holds this page can open your vault. Do not photograph or share it.</p>
</div>
<div class="foot">${app}</div>
</body></html>`;
}

export async function makeKitPdf(args: KitPdfArgs): Promise<string> {
  const Print = await import("expo-print");
  const { uri } = await Print.printToFileAsync({ html: buildKitHtml(args), width: 595, height: 842 });
  return uri;
}

export async function shareKitPdf(uri: string): Promise<void> {
  const Sharing = await import("expo-sharing");
  await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Save your Recovery Page" });
}
