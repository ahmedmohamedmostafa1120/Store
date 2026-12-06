import { Link } from 'react-router';
import { useUi } from '@/app/ui-state';
import { Drawer } from '@/components/ui/Drawer';
import { cn } from '@/lib/cn';
import { categoryLinks } from './Header';

export function MobileNav() {
  const { panel, close } = useUi();
  return (
    <Drawer open={panel === 'nav'} onClose={close} title="Menu" side="left" widthClass="max-w-xs">
      <ul className="divide-y divide-line border-b border-line">
        {categoryLinks.map((c) => (
          <li key={c.label}>
            <Link to={c.to} onClick={close} className={cn('block px-5 py-4 text-base font-semibold tracking-tight hover:bg-studio', c.accent && 'text-accent')}>
              {c.label}
            </Link>
          </li>
        ))}
        <li>
          <Link to="/account" onClick={close} className="block px-5 py-4 text-base font-semibold tracking-tight hover:bg-studio">
            Account
          </Link>
        </li>
      </ul>
    </Drawer>
  );
}
