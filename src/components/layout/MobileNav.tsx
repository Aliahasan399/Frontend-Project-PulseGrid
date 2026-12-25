import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Boxes, CandlestickChart, Compass, LayoutDashboard, ListFilter, MoreHorizontal } from 'lucide-react';
import { ALL_NAV_ITEMS } from '../../app/navigation';
import { cx } from '../../utils/cn';
import { SideDrawer } from '../ui/Overlays';
import { useUI } from '../../stores/UIContext';

const PRIMARY_ITEMS = [
  { to: '/command-center', label: 'Overview', icon: LayoutDashboard },
  { to: '/markets', label: 'Markets', icon: CandlestickChart },
  { to: '/infrastructure', label: 'Infra', icon: Boxes },
  { to: '/stream', label: 'Stream', icon: ListFilter },
];

export function MobileNav() {
  const location = useLocation();
  const { openGuide } = useUI();
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (to: string) =>
    location.pathname === to || (to !== '/command-center' && location.pathname.startsWith(`${to}/`));

  return (
    <>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to) || (item.to === '/command-center' && location.pathname === '/');
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cx('mobile-nav-item', active && 'is-active')}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              {item.label}
            </Link>
          );
        })}
        <button type="button" className="mobile-nav-item" onClick={() => setMoreOpen(true)}>
          <MoreHorizontal size={19} strokeWidth={1.9} aria-hidden="true" />
          More
        </button>
      </nav>

      <SideDrawer
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        eyebrow="PulseGrid"
        title="All workspaces"
        description="Monitor, respond, analyse and tune your local workspace."
      >
        <div className="mobile-more-list">
          {ALL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cx('mobile-more-link', active && 'is-active')}
                onClick={() => setMoreOpen(false)}
              >
                <Icon size={17} aria-hidden="true" />
                <span className="grow">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            className="mobile-more-link"
            onClick={() => {
              setMoreOpen(false);
              openGuide();
            }}
            style={{ border: 0, background: 'transparent', width: '100%' }}
          >
            <Compass size={17} aria-hidden="true" />
            <span className="grow" style={{ textAlign: 'left' }}>
              Product tour
            </span>
          </button>
        </div>
      </SideDrawer>
    </>
  );
}
