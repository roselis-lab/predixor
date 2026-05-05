export function Badge({ variant = 'secondary', className = '', children }) {
  const base = 'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors';
  const variants = {
    default: 'border-transparent bg-primary text-primary-foreground',
    secondary: 'border-transparent bg-secondary text-secondary-foreground',
    destructive: 'border-transparent bg-destructive/15 text-destructive',
    outline: 'text-foreground',
  };
  return <span className={`${base} ${variants[variant] || variants.secondary} ${className}`}>{children}</span>;
}
