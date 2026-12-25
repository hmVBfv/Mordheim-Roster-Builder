/* A warband's pixel crest as a small tile. Decorative (the name stands beside it), loaded when it scrolls near. */
import type { ReactElement } from 'react';
import { crestFor } from './crests.ts';
import styles from './art.module.css';

export function Crest({
  wb,
  subtype,
  size = 48,
}: {
  wb: string | undefined | null;
  subtype?: string | null;
  size?: number;
}): ReactElement | null {
  const slug = crestFor(wb, subtype);
  return slug ? <CrestImage slug={slug} size={size} /> : null;
}

/** a crest by its picture (the lore names crests that no warband of the data owns) */
export function CrestImage({ slug, size = 48 }: { slug: string; size?: number }): ReactElement {
  return (
    <img
      className={styles.crest}
      src={`${import.meta.env.BASE_URL}crests/${slug}.png`}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}
