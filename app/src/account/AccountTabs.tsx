/* The tabs under the heading of the Account screens, on a phone; from tablet width on the side navigation carries them. */
import { NavLink } from 'react-router';
import { useTabLine } from '../ui/useTabLine.ts';
import tabsCss from '../ui/Tabs.module.css';
import { ACCOUNT_TABS } from './accountTabs.ts';

export function AccountTabs() {
  const tabLine = useTabLine();
  return (
    <nav ref={tabLine} className={`${tabsCss.tabs} ${tabsCss.sideTabs}`} aria-label="Account">
      {ACCOUNT_TABS.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end}>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
