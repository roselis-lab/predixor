import { useState } from 'react';

export function Accordion({ type = 'single', collapsible = true, className = '', children }) {
  return (
    <div className={className} data-accordion>
      {children}
    </div>
  );
}

export function AccordionItem({ value, className = '', children }) {
  return <div className={`border-b border-border ${className}`} data-value={value}>{children}</div>;
}

export function AccordionTrigger({ children, className = '', ...props }) {
  return (
    <button
      type="button"
      className={`flex flex-1 items-center justify-between py-4 font-medium transition-all hover:underline [&[data-state=open]>svg]:rotate-180 ${className}`}
      data-state="closed"
      {...props}
    >
      {children}
      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 transition-transform duration-200">
        <path d="m6 9 6 6 6-6"/>
      </svg>
    </button>
  );
}

export function AccordionContent({ className = '', children }) {
  return <div className={`overflow-hidden text-sm ${className}`}>{children}</div>;
}

// Simple collapsible implementation
export function AccordionSingle({ items }) {
  const [open, setOpen] = useState(null);
  return (
    <div className="border border-border rounded-lg divide-y divide-border">
      {items.map(({ value, trigger, content }) => (
        <div key={value}>
          <button
            type="button"
            className="flex w-full items-center justify-between px-4 py-3 text-left font-medium hover:bg-muted/50"
            onClick={() => setOpen(open === value ? null : value)}
          >
            {trigger}
            <span className={open === value ? 'rotate-180' : ''}>▼</span>
          </button>
          {open === value && <div className="px-4 pb-3 text-sm text-muted-foreground">{content}</div>}
        </div>
      ))}
    </div>
  );
}
