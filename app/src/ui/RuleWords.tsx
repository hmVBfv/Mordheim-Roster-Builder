/* A rules text cut at the names with rules of their own (core splitByNamedRule), each a word that opens them. */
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
