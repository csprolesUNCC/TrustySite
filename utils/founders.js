// The site's founding members (issue #138): Carson, Luke, Matthew and Flint Nogood. Their names get a founder badge
// wherever they're shown (styleName() in scripts/core/site.js), from the name styles the shop API sends
// (`founder: true`, styles() in utils/shop.js) and, for your own name, `GET /api/clicks` (`shop.founder`).
// Founders are listed by account id (the users db's `_id`, which `click_game` keeps as `userId`), never by name:
// names can change, and anyone could then sign up with a founder's old one. The admin panel's Usernames list shows
// each account's id.
export const FOUNDERS = new Set([
  // '<24-character account id>', // carson
  // '<24-character account id>', // luke
  // '<24-character account id>', // Matthew
  // '<24-character account id>', // Flint Nogood
]);

export const isFounder = (userId) => userId != null && FOUNDERS.has(String(userId));
