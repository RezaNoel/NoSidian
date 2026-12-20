import { describe, expect, it } from 'vitest';
import { adoptionPlan, similarity } from './srsAdopt';
import type { Flashcard, SRSCardState } from './types';

const card = (id: string, question: string, lineNumber: number, sourcePath = 'a.md'): Flashcard =>
  ({ id, question, answer: 'x', lineNumber, sourcePath, kind: 'basic', tags: [], folder: '', dependencies: [] } as unknown as Flashcard);
const state = (extra: Partial<SRSCardState>): SRSCardState =>
  ({ reps: 3, ease: 2.5, interval: 10, dueAt: 0, lapses: 0, ...extra } as SRSCardState);

describe('keeping history when a card is edited', () => {
  it('scores similar texts high and different ones low', () => {
    expect(similarity('What is the capital of France?', 'What is the capital of france')).toBeGreaterThan(0.9);
    expect(similarity('Mitochondria', 'Photosynthesis')).toBeLessThan(0.3);
  });

  it('moves a gone card state to its edited card in the same note', () => {
    const states = { old: state({ path: 'a.md', line: 4, q: 'What is the powerhouse of a cell?' }) };
    const cards = [card('new', 'What is the powerhouse of the cell?', 4), card('other', 'Something else', 9)];
    expect(adoptionPlan(states, cards).moves).toEqual([{ from: 'old', to: 'new' }]);
  });

  it('keeps sibling suffixes apart and ignores other notes', () => {
    const states = { 'old:rev': state({ path: 'a.md', line: 2, q: 'perro' }) };
    const cards = [card('new', 'perros', 2), card('new2:rev', 'perros', 2, 'b.md'), card('new3:rev', 'perros', 2)];
    expect(adoptionPlan(states, cards).moves).toEqual([{ from: 'old:rev', to: 'new3:rev' }]);
  });

  it('asks for anchors on states that do not know their place yet', () => {
    const plan = adoptionPlan({ c1: state({}) }, [card('c1', 'Q', 7)]);
    expect(plan.anchors).toEqual([{ id: 'c1', path: 'a.md', line: 7, q: 'Q' }]);
    expect(plan.moves).toEqual([]);
  });
});
