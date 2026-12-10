// The emails the site sends (utils/email.js's notebook page, the password reset in utils/reset-email.js):
// what goes in is escaped, the links are there, and the fonts and pictures they load from the site exist and
// can be loaded from an email app (vercel.json lets anyone load the fonts).
import './setup-env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { notebookEmail, paragraphs, button, stickyNote } from '../utils/email.js';
import { resetEmail } from '../utils/reset-email.js';

const root = new URL('../', import.meta.url);
const origin = 'https://trustydahorse.com';

test('the notebook email escapes its title, message and preheader', () => {
  const html = notebookEmail({ origin, title: '<b>Hi</b> & "you"', preheader: '<script>x</script>', body: paragraphs('a <i>b</i>\nc\n\n\nd') });
  assert.ok(html.includes('&lt;b&gt;Hi&lt;/b&gt; &amp; &quot;you&quot;'));
  assert.ok(!html.includes('<script>x'));
  assert.ok(!html.includes('<i>b</i>'));
  assert.equal((html.match(/<p style/g) || []).length, 3, 'two paragraphs and the sign-off');
  assert.ok(html.includes('a &lt;i&gt;b&lt;/i&gt;<br>c'), 'a line break stays a line break');
  assert.ok(html.includes('— Trusty da Horse'));
});

test('buttons and sticky notes escape what they are given', () => {
  assert.ok(button('https://x.test/?a=1&b="2"', 'Go <now>').includes('href="https://x.test/?a=1&amp;b=&quot;2&quot;"'));
  assert.ok(button('https://x.test/', 'Go <now>').includes('Go &lt;now&gt;'));
  assert.ok(stickyNote('Hi').includes('Hi'));
});

test('the password reset email has the link in its button, its fallback and its text', () => {
  const link = `${origin}/pages/auth/reset-password.html?token=abc123`;
  const { subject, html, text } = resetEmail(origin, link);
  assert.equal(subject, 'Reset Your Password - Trusty da Horse');
  assert.equal(html.split(`href="${link}"`).length - 1, 2, 'the button and the copy-this-link fallback');
  assert.ok(text.includes(link));
  assert.ok(/1 hour/.test(html) && /1 hour/.test(text));
});

test('the fonts and pictures an email loads exist, and email apps may load the fonts', () => {
  const html = notebookEmail({ origin, title: 'x', body: '' });
  const paths = [...html.matchAll(new RegExp(`${origin}(/(?:fonts|images)/[\\w./-]+)`, 'g'))].map((m) => m[1]);
  assert.ok(paths.some((p) => p.startsWith('/fonts/')) && paths.some((p) => p.startsWith('/images/')));
  for (const path of paths) assert.ok(fs.existsSync(new URL(path.slice(1), root)), `${path} isn't there`);

  const { headers } = JSON.parse(fs.readFileSync(new URL('vercel.json', root), 'utf8'));
  const fonts = headers.find((rule) => rule.source === '/fonts/(.*)');
  assert.ok(fonts.headers.some(({ key, value }) => key === 'Access-Control-Allow-Origin' && value === '*'));
});
