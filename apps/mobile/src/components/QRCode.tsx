import { memo, useMemo } from "react";
import Svg, { Path, Rect } from "react-native-svg";
import { qrMatrix, qrPath, QUIET_ZONE } from "../lib/keys/qrSvg";

interface Props { value: string; size: number; color?: string; bg?: string; }

export const QRCode = memo(function QRCode({ value, size, color = "#000", bg = "#fff" }: Props) {
  const { d, dim } = useMemo(() => {
    const m = qrMatrix(value);
    return { d: qrPath(m), dim: m.length + QUIET_ZONE * 2 };
  }, [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${dim} ${dim}`}>
      <Rect width={dim} height={dim} fill={bg} />
      <Path d={d} fill={color} />
    </Svg>
  );
});
