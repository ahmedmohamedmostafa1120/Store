import { Link } from 'react-router';
import { Wordmark } from './Header';

const cols = [
  { title: 'Shop', links: [['New Releases', '/shop?sort=release_date'], ['Jordan', '/shop?brand=Jordan'], ['Running', '/shop?category=running'], ['Under Retail', '/shop?deal=under-retail']] },
  { title: 'Account', links: [['Orders', '/account'], ['Saved sizes', '/account?tab=sizes'], ['Addresses', '/account?tab=addresses'], ['Checkout', '/checkout']] },
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-6 py-14 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <Wordmark />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">
            A marketplace for sneakers, with every pair inspected by hand before it leaves our facility.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="font-mono text-[11px] uppercase tracking-wider text-subtle">{c.title}</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {c.links.map(([label, to]) => (
                <li key={label}>
                  <Link to={to!} className="hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-5 font-mono text-[11px] text-subtle">
          <span>© {new Date().getFullYear()} Sole Index</span>
          <span>Prices in USD</span>
        </div>
      </div>
    </footer>
  );
}
