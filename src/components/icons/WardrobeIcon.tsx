/** 衣柜图标 — 双门闭合、带把手 */
export default function WardrobeIcon({
  size = 22,
  strokeWidth = 2,
  className,
}: {
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const s = size;
  const sw = strokeWidth;
  // viewBox 26×24，柜脚在底部
  return (
    <svg
      width={s * (26 / 24)}
      height={s}
      viewBox="0 0 26 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {/* 衣柜主体 */}
      <rect x="4" y="1" width="18" height="19" rx="1" />
      {/* 中缝 */}
      <line x1="13" y1="1" x2="13" y2="20" />
      {/* 左把手 */}
      <line x1="9.5" y1="11" x2="9.5" y2="14" />
      <line x1="8.5" y1="12.5" x2="10.5" y2="12.5" />
      {/* 右把手 */}
      <line x1="16.5" y1="11" x2="16.5" y2="14" />
      <line x1="15.5" y1="12.5" x2="17.5" y2="12.5" />
      {/* 柜脚 */}
      <line x1="8" y1="20" x2="8" y2="22" />
      <line x1="18" y1="20" x2="18" y2="22" />
    </svg>
  );
}
