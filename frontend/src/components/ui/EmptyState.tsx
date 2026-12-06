import type { ReactNode } from 'react';

export function EmptyState({ title, body, action, icon }: { title: string; body?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center border border-dashed border-line-strong bg-surface px-6 py-16 text-center">
      {icon ? <div className="mb-4 text-subtle">{icon}</div> : null}
      <p className="text-base font-semibold tracking-tight">{title}</p>
      {body ? <div className="mt-1.5 max-w-sm text-sm text-muted">{body}</div> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
