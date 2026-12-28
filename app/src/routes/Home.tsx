/* The start: what waits for the player, their warbands and – in the campaign app – their campaigns, then what is new in the app
   (docs/ui.md §1.5, §2). Every section is a card with its title inside. */
import { Link, useNavigate } from 'react-router';
import { FLAVOUR } from '../flavour.ts';
import { useWarbands } from '../sync/local.ts';
import { accountOf, useSession } from '../account/session.ts';
import { useSideNav } from '../app/navChildren.ts';
import { HomeCampaigns } from '../campaign/HomeCampaigns.tsx';
import { HomeOpen } from '../open/HomeOpen.tsx';
import { NOTHING_YET } from '../share/Incoming.tsx';
import { Empty } from '../art/Pixels.tsx';
import ui from '../ui/ui.module.css';
import { ImportSheet } from './ImportSheet.tsx';
import { WhatsNewCard } from '../changelog/WhatsNew.tsx';
import styles from './Home.module.css';
import { WarbandList } from './WarbandList.tsx';
import { useFavourites } from './useFavourites.ts';

/** How many warbands Home shows: a phone three, a desktop has room for more. */
const ON_PHONE = 3;
const ON_DESKTOP = 6;

export function Home() {
  const wide = useSideNav();
  const recent = useWarbands(wide ? ON_DESKTOP : ON_PHONE);
  const session = useSession();
  // signed in, or last signed in here while the server is out of reach or still being asked
  const me = accountOf(session);
  const navigate = useNavigate();
  const campaigns = FLAVOUR === 'campaign';
  // the pennant of a favourite shows here too; changing it is done on the Warbands screen
  const fav = useFavourites(campaigns && session.status === 'in');
  return (
    <section className={`${ui.page} ${styles.home} ${campaigns ? '' : styles.solo}`}>
      <div className={ui.page}>
        {campaigns && (
          <section className={`${ui.card} ${ui.stack}`} aria-labelledby="home-open">
            <h2 id="home-open">Open for you</h2>
            {me ? <HomeOpen me={me} /> : <p className={ui.muted}>{NOTHING_YET}</p>}
          </section>
        )}
        <section className={`${ui.card} ${ui.stack} ${styles.warbands}`} aria-labelledby="home-warbands">
          <h2 id="home-warbands">Your latest warbands</h2>
          {recent && recent.length > 0 ? (
            <WarbandList warbands={recent} grid favourites={session.status === 'in' ? { has: fav.has } : undefined} />
          ) : (
            recent && (
              <Empty scene="camp" title="No warband yet.">
                Start one below, or bring one in from the Roster Builder.
              </Empty>
            )
          )}
          <div className={ui.row}>
            <Link to="/warbands/new" className={ui.button}>
              New warband
            </Link>
            <ImportSheet
              quiet
              onImported={(id) => {
                void navigate(`/warbands/${id}`);
              }}
            />
            {recent && recent.length > 0 && (
              <Link to="/warbands" className={ui.buttonQuiet}>
                All warbands
              </Link>
            )}
          </div>
        </section>
      </div>
      <div className={ui.page}>
        {campaigns && <HomeCampaigns />}
        <WhatsNewCard />
      </div>
    </section>
  );
}
