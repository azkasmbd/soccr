import {
  describeArcWedgePath,
  getWedgeAngles,
  getWheelOptions,
  type RadialWheelType,
} from '../game/radialControls';

interface RadialWheelOverlayProps {
  wheel: RadialWheelType;
  selectedIndex: number;
  /** Center position in viewport px. If omitted, centers on viewport. */
  centerX?: number;
  centerY?: number;
  outerRadius?: number;
  innerRadius?: number;
  hintText?: string;
  mode?: 'touch' | 'desktop';
  /** Wheel opacity multiplier (0.25..1.0). */
  opacity?: number;
  /** Highlights center hub as CANCEL when dragging onto the cancel target. */
  cancelHovered?: boolean;
}

export function RadialWheelOverlay({
  wheel,
  selectedIndex,
  centerX,
  centerY,
  outerRadius = 112,
  innerRadius = 42,
  hintText,
  mode = 'touch',
  opacity = 0.92,
  cancelHovered = false,
}: RadialWheelOverlayProps) {
  const options = getWheelOptions(wheel);
  const count = options.length;
  const pad = 18;
  const size = (outerRadius + pad) * 2;
  const cx = size / 2;
  const cy = size / 2;
  const selectedOpt = selectedIndex >= 0 && selectedIndex < count ? options[selectedIndex] : null;
  const hubDefaultLabel = wheel === 'pass' ? 'SMART' : 'AUTO';
  const accentColor =
    wheel === 'pass' ? '#34d399' : wheel === 'shoot' ? '#f59e0b' : '#e879f9';

  const posStyle =
    centerX !== undefined && centerY !== undefined
      ? {
          left: `${Math.max(size / 2 + 4, Math.min(window.innerWidth - size / 2 - 4, centerX))}px`,
          top: `${Math.max(size / 2 + 4, Math.min(window.innerHeight - size / 2 - 4, centerY))}px`,
        }
      : {
          left: '50%',
          top: '54%',
        };

  const safeOpacity = Math.min(1, Math.max(0.25, opacity));

  return (
    <div
      data-testid={`radial-wheel-${wheel}`}
      className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 select-none"
      style={{ ...posStyle, opacity: safeOpacity }}
    >
      <div className="relative flex items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="drop-shadow-[0_14px_34px_rgba(0,0,0,0.72)]"
        >
          {/* Outer subtle ring backdrop */}
          <circle
            cx={cx}
            cy={cy}
            r={outerRadius + 4}
            fill="rgba(5, 10, 18, 0.84)"
            stroke="rgba(255, 255, 255, 0.16)"
            strokeWidth={1.5}
          />

          {/* Segmented wedges (Roblox emote wheel style) */}
          {options.map((opt, i) => {
            const { startRad, endRad, midRad } = getWedgeAngles(i, count);
            const isSel = i === selectedIndex;
            const segOuter = isSel ? outerRadius + 8 : outerRadius;
            const segInner = innerRadius;
            const pathD = describeArcWedgePath(cx, cy, segInner, segOuter, startRad, endRad);
            const labelR = (segInner + segOuter) * 0.52;
            const lx = cx + Math.cos(midRad) * labelR;
            const ly = cy + Math.sin(midRad) * labelR;
            return (
              <g key={opt.id}>
                <path
                  d={pathD}
                  fill={isSel ? opt.color : 'rgba(15, 26, 43, 0.92)'}
                  fillOpacity={isSel ? 0.92 : 0.88}
                  stroke="#050a12"
                  strokeWidth={2.6}
                />
                {/* Highlight rim for selected segment */}
                {isSel && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={1.8}
                    strokeOpacity={0.9}
                  />
                )}
                <text
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={isSel ? '#041018' : '#e2e8f0'}
                  fontSize={count <= 3 ? 12 : 9.5}
                  fontWeight={900}
                  letterSpacing="0.06em"
                  className="font-display uppercase"
                >
                  {opt.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Crisp radial divider lines from inner to outer edge */}
          {options.map((opt, i) => {
            const { startRad } = getWedgeAngles(i, count);
            const x1 = cx + Math.cos(startRad) * innerRadius;
            const y1 = cy + Math.sin(startRad) * innerRadius;
            const x2 = cx + Math.cos(startRad) * outerRadius;
            const y2 = cy + Math.sin(startRad) * outerRadius;
            return (
              <line
                key={`div-${opt.id}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.45)"
                strokeWidth={1.6}
              />
            );
          })}

          {/* Inner hub circle */}
          <circle
            cx={cx}
            cy={cy}
            r={innerRadius - 2}
            fill={cancelHovered ? 'rgba(136, 19, 55, 0.95)' : 'rgba(6, 12, 21, 0.96)'}
            stroke={cancelHovered ? '#f43f5e' : selectedOpt ? selectedOpt.color : accentColor}
            strokeWidth={2.4}
          />
          <text
            x={cx}
            y={cy - 4}
            textAnchor="middle"
            dominantBaseline="central"
            fill={cancelHovered ? '#ffe4e6' : selectedOpt ? selectedOpt.color : '#f8fafc'}
            fontSize={10.5}
            fontWeight={900}
            letterSpacing="0.08em"
            className="font-display uppercase"
          >
            {cancelHovered ? 'CANCEL' : selectedOpt ? selectedOpt.shortLabel : hubDefaultLabel}
          </text>
          <text
            x={cx}
            y={cy + 9}
            textAnchor="middle"
            dominantBaseline="central"
            fill={cancelHovered ? '#fda4af' : '#94a3b8'}
            fontSize={7.5}
            fontWeight={700}
            letterSpacing="0.08em"
          >
            {cancelHovered ? 'RELEASE' : wheel.toUpperCase()}
          </text>
        </svg>

        {/* Bottom hint caption for desktop cursor slide or touch drag */}
        <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#060c15]/92 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase text-slate-200 shadow-lg">
          {hintText ??
            (cancelHovered
              ? 'Release to Cancel'
              : mode === 'desktop'
                ? 'Slide ← → · Esc / RMB Cancel · Release to Fire'
                : 'Drag to Select · Drag to ✕ Cancel')}
        </div>
      </div>
    </div>
  );
}
