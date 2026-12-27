/**
 * The Outpost mark: a compass star. It follows the theme's accent in the app; public/favicon.svg is
 * the same drawing on a dark tile. The facets are shaded with black, so they work on any accent.
 */
export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`text-accent-400 ${className}`} role="img" aria-label="Outpost">
      <circle cx="16" cy="16" r="9.2" fill="none" stroke="currentColor" strokeWidth="1.3" opacity="0.55" />
      <path d="M16 1.5l2.6 11.9L30.5 16l-11.9 2.6L16 30.5l-2.6-11.9L1.5 16l11.9-2.6z" fill="currentColor" />
      <path d="M16 1.5V16L13.4 13.4zM30.5 16H16l2.6-2.6zM16 30.5V16l2.6 2.6zM1.5 16H16l-2.6 2.6z" fill="#000" opacity="0.32" />
    </svg>
  );
}
