// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { LedgerRead } from '../src/shared/lantern-facts';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';

const mounted: LedgerView[] = [];

function readOf(id: string): LedgerRead {
  const res = parseFacts(fs.readFileSync(path.join(__dirname, 'fixtures', `${id}.facts`), 'utf8'));
  if (!res.doc) throw new Error(res.error);
  return { present: true, ok: true, doc: res.doc };
}

const identity = (url?: string) => ({ state: 'open', stateClass: 'pr-open', title: 'A pull request', url });
const link = (view: LedgerView) => view.el.querySelector<HTMLAnchorElement>('.lt-ledger-id .pr-open-link');

function shown(url?: string) {
  const view = createLedgerView({
    pr: '117',
    project: '/demo',
    readDiff: async () => ({ ok: true, diff: '', truncated: false, binary: false }),
    readFile: async () => ({ ok: true, text: '', truncated: false, binary: false, version: 'branch' }),
  });
  mounted.push(view);
  document.body.append(view.el);
  view.show(readOf('117'), identity(url));
  return view;
}

afterEach(() => {
  mounted.splice(0).forEach((v) => { v.dispose(); });
  document.body.replaceChildren();
});

describe('the View PR button in the Ledger header', () => {
  it.each([
    ['github', 'https://github.com/acme/app/pull/7'],
    ['bitbucket', 'https://bitbucket.org/acme/app/pull-requests/7'],
  ])('opens a %s pull request from the first row of the header', (provider, url) => {
    const a = link(shown(url));
    expect(a?.getAttribute('href')).toBe(url);
    expect(a?.target).toBe('_blank');
    expect(a?.rel).toBe('noopener noreferrer');
    expect(a?.textContent).toBe('View PR');
    expect(a?.querySelector(`.prov-logo-${provider}`)).not.toBeNull();
  });

  it.each([undefined, '', 'http://example.com/pull/7', 'git@github.com:acme/app.git'])('draws no button for the url %j', (url) => {
    const view = shown(url);
    expect(link(view)).toBeNull();
    expect(view.el.querySelectorAll('.lt-ledger-id > *')).toHaveLength(2);
  });

  it('follows the url when it appears or changes after a refresh', () => {
    const view = shown();
    expect(link(view)).toBeNull();
    view.show(readOf('117'), identity('https://github.com/acme/app/pull/7'));
    expect(link(view)?.getAttribute('href')).toBe('https://github.com/acme/app/pull/7');
    view.show(readOf('117'), identity('https://bitbucket.org/acme/app/pull-requests/7'));
    expect(view.el.querySelectorAll('.pr-open-link')).toHaveLength(1);
    expect(link(view)?.getAttribute('href')).toBe('https://bitbucket.org/acme/app/pull-requests/7');
  });
});
