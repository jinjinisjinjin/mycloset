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
  // viewBox 调整为 24×26，给柜脚留空间
  return (
    <svg
      width={s * (24 / 26)}
      height={s}
      viewBox="0 0 24 26"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {/* 衣柜主体 */}
      <rect x="3" y="2" width="18" height="18" rx="1" />
      {/* 顶部分隔线 */}
      <line x1="3" y1="8" x2="21" y2="8" />
      {/* 中缝 */}
      <line x1="12" y1="8" x2="12" y2="20" />
      {/* 左把手 — 竖条 */}
      <line x1="8.5" y1="11" x2="8.5" y2="14" />
      {/* 左把手 — 横条 */}
      <line x1="7.5" y1="12.5" x2="9.5" y2="12.5" />
      {/* 右把手 — 竖条 */}
      <line x1="15.5" y1="11" x2="15.5" y2="14" />
      {/* 右把手 — 横条 */}
      <line x1="14.5" y1="12.5" x2="16.5" y2="12.5" />
      {/* 柜脚 */}
      <line x1="7" y1="20" x2="7" y2="22" />
      <line x1="17" y1="20" x2="17" y2="22" />
    </svg>
  );
}
