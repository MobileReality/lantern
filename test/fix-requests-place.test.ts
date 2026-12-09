import { describe, expect, it } from 'vitest';
import { formatFixRequests } from '../src/renderer/lib/fixrequests/format';
import type { FixItem } from '../src/renderer/lib/fixrequests/model';
import { parseItems } from '../src/renderer/lib/fixrequests/model';
import { createFixStores, memoryFixBackend } from '../src/renderer/lib/fixrequests/store';

const PR = { id: '7', title: 'Add repo caching', branch: 'feat/repo-cache' };
const FIX_LINE = 'Intent: Fix. Change the code to address this comment.';
const group: FixItem = { id: 'g', path: 'Ledger', comment: 'Too broad.', place: { kind: 'group', grouping: 'where', group: 'app', label: 'App' } };
const fact: FixItem = { id: 'f', path: 'Ledger', comment: 'Why?', place: { kind: 'fact', fact: 'cache.ttl', say: 'Entries\nexpire after a minute.' } };
const diff: FixItem = { id: 'd', path: 'src/a.ts', start: 4, end: 5, code: 'a()\nb()', comment: 'Name it.', place: { kind: 'diff', fact: 'cache.ttl', say: 'Entries expire.' } };
const drawer: FixItem = { id: 'w', path: 'src/b.ts', start: 9, end: 9, code: 'c()', comment: 'Test it.', place: { kind: 'drawer', fact: 'cache.hit', say: 'A hit skips the read.' } };

describe('the place of a Ledger comment', () => {
  it('is written after the code for a line comment and in place of the path for a group or a fact', () => {
    const text = formatFixRequests(PR, [group, fact, diff, drawer], { order: ['src/a.ts', 'src/b.ts'] });
    const blocks = text.split('\n\n').slice(1);

    expect(blocks).toEqual([
      `src/a.ts:4-5\n\`\`\`\na()\nb()\n\`\`\`\nPlace: Ledger diff of fact cache.ttl: Entries expire.\nComment: Name it.\n${FIX_LINE}`,
      `src/b.ts:9-9\n\`\`\`\nc()\n\`\`\`\nPlace: Ledger code drawer of fact cache.hit: A hit skips the read.\nComment: Test it.\n${FIX_LINE}`,
      `Ledger group App (where grouping, id app)\nComment: Too broad.\n${FIX_LINE}`,
      `Ledger fact cache.ttl: Entries expire after a minute.\nComment: Why?\n${FIX_LINE}`,
    ]);
  });

  it('leaves a comment without a place exactly as it was', () => {
    const plain: FixItem = { id: 'p', path: 'src/a.ts', start: 1, end: 2, code: 'x', comment: 'Plain.' };

    expect(formatFixRequests(PR, [plain]).split('\n\n')[1]).toBe(`src/a.ts:1-2\n\`\`\`\nx\n\`\`\`\nComment: Plain.\n${FIX_LINE}`);
  });

  it('survives a save and a load, and a broken place is dropped without losing the comment', () => {
    const raw = JSON.stringify([group, diff, { id: 'x', path: 'src/c.ts', comment: 'Kept.', place: { kind: 'diff', fact: '' } }, { id: 'y', path: 'src/c.ts', comment: 'Also kept.', place: 'nowhere' }]);

    const items = parseItems(raw);

    expect(items.map((item) => [item.id, item.place?.kind])).toEqual([['g', 'group'], ['d', 'diff'], ['x', undefined], ['y', undefined]]);
    expect(items[0].place).toEqual(group.place);
  });
});

describe('the comment stores shared by the review and the Ledger', () => {
  it('hands out one store per project and pull request, so both panes see each other', () => {
    const backends = new Map<string, ReturnType<typeof memoryFixBackend>>();
    const stores = createFixStores((project, pr) => {
      const key = `${project}|${pr}`;
      const backend = backends.get(key) ?? memoryFixBackend();
      backends.set(key, backend);
      return backend;
    });
    const review = stores.forPr('/p', '7');
    const ledger = stores.forPr('/p', '7');
    let heard = 0;
    review.onChange(() => {
      heard += 1;
    });

    ledger.add({ path: 'Ledger', comment: 'from the Ledger', place: group.place });

    expect(ledger).toBe(review);
    expect(heard).toBe(1);
    expect(review.items().map((item) => item.comment)).toEqual(['from the Ledger']);
    expect(stores.forPr('/p', '8').items()).toEqual([]);
    expect(stores.forPr('/other', '7').items()).toEqual([]);
  });
});
