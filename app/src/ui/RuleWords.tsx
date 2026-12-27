/* A rules text cut at the diseases it names (core splitByAffliction), each a word that opens its rule. */
import type { TextPart } from '@mordheim/core';
import { TipWord } from './Tip.tsx';

export function RuleWords({ parts }: { parts: readonly TextPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          p
        ) : (
          <TipWord key={i} label={p.word} tips={[{ name: p.info.name, line: p.info.line ?? '', text: p.info.text }]} />
        ),
      )}
    </>
  );
}
