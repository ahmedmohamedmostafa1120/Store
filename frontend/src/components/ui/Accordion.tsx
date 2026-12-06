import { Minus, Plus } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

export function Accordion({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="border-b border-line">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center justify-between py-4 text-left text-sm font-semibold tracking-tight"
        >
          {title}
          {open ? <Minus size={16} strokeWidth={1.5} /> : <Plus size={16} strokeWidth={1.5} />}
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-5 text-sm leading-relaxed text-muted">
        {children}
      </div>
    </div>
  );
}
