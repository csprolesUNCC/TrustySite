// The "Request a feature" dialog, opened from the header's 💡 button or the menu (scripts/core/site.js, which only
// imports this when one is pressed). Sends a request to ?action=requests (utils/feature-requests.js) and lists the
// player's own with where each one is; the rules are in scripts/core/feature-requests.js.
import { h, fmt, toast, sessionExpired } from '/scripts/core/site.js';
import { REQUEST, STATUSES } from '/scripts/core/feature-requests.js';

const API = '/api/leaderboard?action=requests';
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

let dialog = null;

function build() {
  const title = h('input', { type: 'text', id: 'feature-title', maxlength: REQUEST.titleMax, required: true, autocomplete: 'off', placeholder: 'A Trusty bowling game', 'aria-describedby': 'feature-title-hint' });
  const text = h('textarea', { id: 'feature-text', rows: 5, maxlength: REQUEST.textMax, placeholder: 'What should it do? Where would it go?', 'aria-describedby': 'feature-text-hint' });
  const textHint = h('span', { class: 'hint', id: 'feature-text-hint' });
  const status = h('p', { class: 'form-status', role: 'status' });
  const send = h('button', { class: 'btn', type: 'submit' }, 'Send request');
  const close = () => dialog.close();
  const list = h('ul', { class: 'feature-list', 'aria-label': 'Your feature requests, newest first' });
  const listNote = h('p', { class: 'muted feature-list-note' }, 'Loading…');

  const countText = () => { textHint.textContent = `Optional. ${fmt(text.value.length)} / ${fmt(REQUEST.textMax)} characters.`; };
  text.addEventListener('input', countText);
  countText();

  const form = h('form', { class: 'modal-body', novalidate: true },
    h('p', null, `Got an idea for the site? Tell the Trusty team. You’ll get a notification each time it’s looked at, and if it’s approved, a click payout once it’s built.`),
    h('div', { class: 'field' },
      h('label', { for: 'feature-title' }, 'Your idea'),
      title,
      h('span', { class: 'hint', id: 'feature-title-hint' }, `${REQUEST.titleMin} to ${REQUEST.titleMax} characters.`)),
    h('div', { class: 'field' }, h('label', { for: 'feature-text' }, 'Details'), text, textHint),
    status,
    h('div', { class: 'btn-row' }, send, h('button', { class: 'btn btn-ghost', type: 'button', onclick: close }, 'Close')),
    h('h3', { class: 'feature-list-title' }, 'Your requests'),
    listNote,
    list);

  const item = (r) => h('li', { class: 'feature-item' },
    h('span', { class: 'feature-item-title' }, r.title),
    h('span', { class: 'tag feature-status', dataset: { status: r.status } }, STATUSES[r.status] || r.status),
    h('span', { class: 'feature-item-when' }, dateFormat.format(new Date(r.at)),
      r.status === 'done' && r.payout > 0 ? ` · paid ${fmt(r.payout)} clicks` : ''));

  let requests = [];
  const render = () => {
    listNote.hidden = requests.length > 0;
    if (!requests.length) listNote.textContent = 'You haven’t sent any yet.';
    list.replaceChildren(...requests.map(item));
  };

  const load = async () => {
    try {
      const res = await fetch(API);
      if (res.status === 401) { sessionExpired(); close(); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      requests = (Array.isArray(data.requests) ? data.requests : [])
        .filter((r) => r && typeof r.title === 'string' && Object.hasOwn(STATUSES, r.status) && !Number.isNaN(Date.parse(r.at)));
      render();
    } catch {
      listNote.hidden = false;
      listNote.textContent = 'Couldn’t load your requests. Try again in a bit.';
    }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = title.value.trim();
    status.dataset.tone = 'error';
    if (t.length < REQUEST.titleMin || t.length > REQUEST.titleMax) {
      status.textContent = `Give it a title of ${REQUEST.titleMin} to ${REQUEST.titleMax} characters.`;
      title.setAttribute('aria-invalid', 'true');
      title.focus();
      return;
    }
    title.removeAttribute('aria-invalid');
    send.disabled = true;
    status.dataset.tone = 'info';
    status.textContent = 'Sending…';
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: t, text: text.value }),
      });
      if (res.status === 401) { sessionExpired(); close(); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Couldn’t send it. Try again?');
      title.value = '';
      text.value = '';
      countText();
      status.dataset.tone = 'success';
      status.textContent = 'Sent! Trusty will take a look.';
      toast('Feature request sent!', 'success');
      if (data.request) { requests = [data.request, ...requests]; render(); }
    } catch (error) {
      status.dataset.tone = 'error';
      status.textContent = error.message;
    } finally {
      send.disabled = false;
    }
  });

  dialog = h('dialog', { class: 'modal feature-dialog', 'aria-labelledby': 'feature-dialog-title' },
    h('div', { class: 'modal-head' },
      h('h2', { id: 'feature-dialog-title' }, 'Request a feature'),
      h('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': 'Close', onclick: close }, '✕')),
    form);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.load = load;
  dialog.reset = () => { status.textContent = ''; title.removeAttribute('aria-invalid'); };
  document.body.append(dialog);
}

export function openFeatureRequest() {
  if (!dialog) build();
  dialog.reset();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('#feature-title').focus();
  dialog.load();
}
