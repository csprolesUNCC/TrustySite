import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanNote, noteHref, REPORTS } from '../scripts/core/notifications.js';

// Issue #157: admins hear about reports in their mail, and the admin panel counts new accounts and requests.

test('a report notification is checked and links to its admin panel tab', () => {
  const at = new Date().toISOString();
  for (const [what, { tab }] of Object.entries(REPORTS)) {
    const note = cleanNote({ kind: 'report', id: 'x', at, what, name: 'neigh_sayer' });
    assert.equal(note.what, what);
    assert.equal(note.name, 'neigh_sayer');
    assert.equal(note.hidden, false);
    assert.equal(noteHref(note), `/pages/admin.html#${tab}`);
  }
  assert.equal(cleanNote({ kind: 'report', what: 'picture', name: 'x', hidden: true }).hidden, true);
  assert.equal(cleanNote({ kind: 'report', what: 'picture', name: { $ne: null } }).name, '');
  assert.equal(cleanNote({ kind: 'report', what: 'bio', name: 'x' }), null);
});

test('every report tab is a panel on the admin page, and the bubbled tabs are too', () => {
  const page = readFileSync(new URL('../pages/admin.html', import.meta.url), 'utf8');
  for (const { tab } of Object.values(REPORTS)) assert.match(page, new RegExp(`data-tab="${tab}"`));
  for (const tab of ['users', 'requests']) assert.match(page, new RegExp(`href="#${tab}" data-tab="${tab}"`));
});
