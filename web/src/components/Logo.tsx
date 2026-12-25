/** A comment that turns into a sent message. */
export const Mark = ({ className = "size-7" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 32 32" className={`shrink-0 ${className}`}>
    <rect width="32" height="32" rx="9" className="fill-accent" />
    <path d="M8 9.5h11a4 4 0 0 1 4 4V19a4 4 0 0 1-4 4h-6.2L8 26z" fill="#fff" />
    <path d="m12.2 16.4 2.5 2.5 4.6-5" fill="none" className="stroke-accent" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const Logo = () => <span className="flex items-center gap-2.5 font-display text-xl font-semibold"><Mark />InstaDM</span>;
