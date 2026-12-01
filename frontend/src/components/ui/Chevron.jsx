// The thin stroke chevron PACK uses in place of text arrows, for icon-only
// buttons and inline hints. Same stroke as BackLink and ForwardLink.
const ROTATION = { right: 0, down: 90, left: 180, up: 270 }

export default function Chevron({ direction = 'right', size = 14, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ transform: `rotate(${ROTATION[direction]}deg)`, flexShrink: 0 }}
    >
      <path d="M5.5 3L9.5 7l-4 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
