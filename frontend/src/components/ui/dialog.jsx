import { createContext, useContext, useState } from 'react';

const DialogContext = createContext(null);

export function Dialog({ open: controlledOpen, onOpenChange, children }) {
  const [internal, setInternal] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internal;
  const setOpen = (v) => {
    if (controlledOpen === undefined) setInternal(v);
    onOpenChange?.(v);
  };
  return (
    <DialogContext.Provider value={{ open, setOpen }}>
      {children}
    </DialogContext.Provider>
  );
}

export function DialogTrigger({ asChild, children }) {
  const ctx = useContext(DialogContext);
  if (asChild && typeof children === 'function') return children({ onClick: () => ctx?.setOpen(true) });
  return <button type="button" onClick={() => ctx?.setOpen(true)}>{children}</button>;
}

export function DialogContent({ className = '', onClose, children }) {
  const ctx = useContext(DialogContext);
  if (!ctx?.open) return null;
  const close = () => {
    ctx.setOpen(false);
    onClose?.();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/50" aria-hidden onClick={close} />
      <div
        role="dialog"
        className={`relative z-50 grid w-full max-w-lg max-h-[90vh] overflow-auto gap-4 border border-border bg-background p-6 shadow-lg rounded-lg ${className}`}
      >
        {children}
        <button
          type="button"
          className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none"
          onClick={close}
          aria-label="Close"
        >
          ×
        </button>
      </div>
    </div>
  );
}

export function DialogHeader({ className = '', children }) {
  return <div className={`flex flex-col space-y-1.5 text-center sm:text-left ${className}`}>{children}</div>;
}

export function DialogTitle({ className = '', children }) {
  return <h2 className={`text-lg font-semibold leading-none tracking-tight ${className}`}>{children}</h2>;
}
