// Pure-JS QR helpers (no native code). Error correction M, quiet zone 4 modules.
import qrcode from "qrcode-generator";

export const QUIET_ZONE = 4;

/** Boolean module matrix (without quiet zone) for `value`. */
export function qrMatrix(value: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(value, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let r = 0; r < n; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
    rows.push(row);
  }
  return rows;
}

/** SVG path data for dark modules in module units, offset by the quiet zone. */
export function qrPath(matrix: boolean[][]): string {
  let d = "";
  for (let r = 0; r < matrix.length; r++) {
    let c = 0;
    while (c < matrix[r].length) {
      if (!matrix[r][c]) { c++; continue; }
      const start = c;
      while (c < matrix[r].length && matrix[r][c]) c++;
      d += `M${start + QUIET_ZONE} ${r + QUIET_ZONE}h${c - start}v1h${-(c - start)}z`;
    }
  }
  return d;
}

/** Self-contained SVG string, `size` px square, for embedding in HTML. */
export function qrSvgString(value: string, size: number, color = "#000", bg = "#fff"): string {
  const m = qrMatrix(value);
  const dim = m.length + QUIET_ZONE * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="Recovery Kit QR code"><rect width="${dim}" height="${dim}" fill="${bg}"/><path fill="${color}" d="${qrPath(m)}"/></svg>`;
}
