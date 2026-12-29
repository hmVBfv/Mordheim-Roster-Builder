/* A rare item of a list: its line (RareLine), and under it the way to the whole of what it does where the line cuts it (#272).
   `children` wraps the line in what the list makes of a row – a button, or a plain box. */
import type { ReactNode } from 'react';
import type { RareItem } from '../roster/equipment.ts';
import { effectLine, oneLine } from '../roster/rareFilter.ts';
import { CutText } from '../ui/CutText.tsx';
import { RareLine } from './RareLine.tsx';

export function RareRow({
  it,
  target,
  children,
}: {
  it: RareItem;
  target?: number;
  children: (line: ReactNode) => ReactNode;
}) {
  return (
    <CutText full={oneLine(it.text)} short={effectLine(it.text)} name={it.name}>
      {(text) => children(<RareLine it={it} text={text} target={target} />)}
    </CutText>
  );
}
