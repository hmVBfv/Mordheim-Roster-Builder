import { Link } from 'react-router';
import { WarbandStamps } from './WarbandStamps.tsx';
import { Crest } from '../art/Crest.tsx';
import { FLAVOUR } from '../flavour.ts';
import { useCampaignName } from '../campaign/name.ts';
import type { StoredWarband } from '../db/db.ts';
import { removeLabel } from '../roster/RemoveWarband.tsx';
import { FavouritePennant, PlannerPennant } from '../ui/icons.tsx';
import { SwipeRow, type Gone, type Quick } from '../ui/swipe/SwipeRow.tsx';
import ui from '../ui/ui.module.css';

/** Which campaign a warband is entered in – the copy, beside the free one it came from. */
function CampaignMark({ id }: { id: string }) {
  const name = useCampaignName(id);
  return <> · in {name ?? 'a campaign'}</>;
}

/** With `marks` (someone signed in): which are only on this device, and which wait for a decision. With `grid`, a desktop lays them side by side. */
export interface GroupChoice {
  options: { id: string; name: string }[];
  of: (warbandId: string) => string;
  assign: (warbandId: string, groupId: string) => void;
  disabled: boolean;
}

/** With `favourites` (someone signed in): which warbands are favourites, marked by a pennant, and with `toggle` a button to change that. */
export interface FavouriteChoice {
  has: (warbandId: string) => boolean;
  toggle?: (warbandId: string) => void;
  disabled?: boolean;
}

/** With `remove`: a warband can be pulled away to the far left. `asks`: whether `run` asks first; if not, the page offers Undo. */
export interface RemoveChoice {
  run: (w: StoredWarband) => void;
  asks: (w: StoredWarband) => boolean;
}

/** With `groups` (someone signed in): a choice under each warband to put it in one of their groups. */
export function WarbandList({
  warbands,
  marks = false,
  grid = false,
  groups,
  favourites,
  remove,
}: {
  warbands: StoredWarband[];
  marks?: boolean;
  grid?: boolean;
  groups?: GroupChoice;
  favourites?: FavouriteChoice;
  remove?: RemoveChoice;
}) {
  return (
    <ul className={`${ui.list} ${grid ? ui.listGrid : ''}`}>
      {warbands.map((w) => {
        const fav = !!favourites?.has(w.id);
        const tools = !!favourites?.toggle || !!groups;
        // the gestures of the row are short ways to its buttons: none where there is no button, or it cannot be used
        const toggle = favourites?.disabled ? undefined : favourites?.toggle;
        const flip: Quick | undefined = toggle && {
          label: fav ? `Take ${w.name} out of the favourites` : `Favourite ${w.name}`,
          short: fav ? 'Fav off' : 'Fav on',
          run: () => toggle(w.id),
        };
        // entered in a campaign: it leaves the campaign before it can be removed, as on its roster
        const gone: Gone | undefined =
          remove && !(FLAVOUR === 'campaign' && w.campaignId)
            ? { label: removeLabel(w), safe: remove.asks(w) ? 'asks' : 'undo', run: () => remove.run(w) }
            : undefined;
        const head = (
          <Link to={`/warbands/${w.id}`} className={`${ui.listLink} ${ui.listLinkCrest}`}>
            {fav && (
              <span className={`${ui.pennant} ${ui.pennantFavourite}`} aria-hidden="true">
                <FavouritePennant />
              </span>
            )}
            {w.state.planner && (
              <span className={`${ui.pennant} ${ui.pennantPlanner}`} aria-hidden="true">
                <PlannerPennant />
              </span>
            )}
            {/* the crest's column, as wide as the Favourite button under it (#269): the text then starts where the group choice does */}
            <span className={ui.listCrest}>
              <Crest wb={w.wb} subtype={w.state.subtype as string | null | undefined} size={72} />
            </span>
            <span className={ui.listBody}>
              <span>{w.name}</span>
              <small>
                {w.wbName}
                {w.state.planner && ' · Planner'}
                {fav && <span className="visually-hidden"> · Favourite</span>}
                {marks && !w.ownerId && ' · only on this device'}
                {w.campaignId && <CampaignMark id={w.campaignId} />}
                {w.conflict && <strong className={ui.error}> · changed elsewhere too – check</strong>}
              </small>
              {/* when it was made and last changed: two warbands of one name differ by it */}
              <WarbandStamps w={w} />
            </span>
          </Link>
        );
        return (
          <SwipeRow
            key={w.id}
            className={tools ? ui.listEntry : undefined}
            name={w.name}
            more={fav ? undefined : flip}
            less={fav ? flip : undefined}
            gone={gone}
            head={head}
          >
            {tools && (
              <div className={ui.listTools}>
                {favourites?.toggle && (
                  <button
                    type="button"
                    className={ui.buttonQuiet}
                    aria-pressed={fav}
                    disabled={favourites.disabled}
                    aria-label={fav ? `Take ${w.name} out of the favourites` : `Favourite ${w.name}`}
                    onClick={() => favourites.toggle?.(w.id)}
                  >
                    {fav ? 'Favourite ✓' : 'Favourite'}
                  </button>
                )}
                {groups && (
                  <select
                    className={ui.select}
                    aria-label={`Group of ${w.name}`}
                    value={groups.of(w.id)}
                    disabled={groups.disabled}
                    onChange={(e) => groups.assign(w.id, e.target.value)}
                  >
                    <option value="">No group</option>
                    {groups.options.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </SwipeRow>
        );
      })}
    </ul>
  );
}
