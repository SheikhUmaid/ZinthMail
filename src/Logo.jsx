export default function Logo({ size = "md" }) {
  return (
    <div className={`logo logo-${size}`}>
      <span className="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <path d="M18 20h28L20 44h26" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="square" />
        </svg>
      </span>
      <span className="logo-text">
        ZINTH<em>MAIL</em>
      </span>
    </div>
  );
}
