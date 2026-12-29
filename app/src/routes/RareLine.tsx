/* One rare item as a line of the Trading Post's lists and of the search sheet (wishes #24, #26): its name, then rarity,
   chance and price as cells that never break in the middle – on a phone under the name, from tablet width as columns –
   and the first sentence of what it does (`text` replaces it, when the list shows the whole). */
import * as core from '@mordheim/core';
import { priceSpread } from '../roster/rarePrice.ts';
import { effectLine, releasedWith } from '../roster/rareFilter.ts';
import type { RareItem } from '../roster/equipment.ts';
import styles from '../roster/Trade.module.css';

/** `target`: what is needed on 2D6 with the warband's modifiers; the printed rarity where none is given. */
export function RareLine({ it, text, target = it.rarity }: { it: RareItem; text?: string; target?: number }) {
  return (
    <>
      <span className={styles.rn}>
        {it.name}
        {releasedWith(it).length > 0 && (
          <>
            {' '}
            <small className={styles.src}>· {releasedWith(it).join(', ')}</small>
          </>
        )}
        {!it.usable && (
          <>
            {' '}
            <small className={styles.no}>· nobody here may use it</small>
          </>
        )}
      </span>
      <span className={styles.rr}>Rare {it.rarity}</span>
      <span className={styles.rc}>{Math.round(core.chance2d6(target) * 100)} %</span>
      <span className={styles.rp}>
        <span className={styles.pv}>{it.price}</span>
        {it.range && (
          <small className={styles.rs}>{priceSpread(it.range, it.avg ?? (it.range[0] + it.range[1]) / 2)}</small>
        )}
      </span>
      {it.text && <small className={styles.re}>{text ?? effectLine(it.text)}</small>}
    </>
  );
}
