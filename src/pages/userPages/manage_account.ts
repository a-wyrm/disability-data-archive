import { escapeHtml } from '../../utilities/escape_html.js';
import { hasFlags, reputationProgress } from '../../utilities/reputation.js';

export interface AccountUser {
  username: string;
  email: string;
  reputation: number;
  flag_amount: number;
  is_locked: boolean;
  created_at: Date;
}

export function ManageAccountPage(user: AccountUser, error = '') {
  const progress = reputationProgress(user.reputation);
  const nextTierText = progress.nextTier
    ? `${progress.reputationToNextTier} reputation to ${escapeHtml(progress.nextTier.label)}`
    : 'Highest tier reached';
  const flagsText = hasFlags(user)
    ? `<p class="form-message error">Your account has ${user.flag_amount} flag${user.flag_amount === 1 ? '' : 's'}. Flagged accounts cannot make admin-level changes until the flags are cleared.</p>`
    : '<p>No flags on this account.</p>';

  return `
  <link rel="stylesheet" href="/static/css/user_pages.css">
  <section class="page-intro">
    <div>
      <h1>My account</h1>
      <p><strong>${escapeHtml(user.username)}</strong> <span class="user-label">${escapeHtml(progress.tier.label)}</span></p>
      <p>${escapeHtml(user.email)}</p>
      <p>Reputation: ${user.reputation} &middot; ${nextTierText} (${progress.progressPercent}% of the way through ${escapeHtml(progress.tier.label)})</p>
      ${flagsText}
      <p>Member since ${user.created_at.toLocaleDateString()}</p>
    </div>
  </section>
  ${error ? `<p class="form-message error">${escapeHtml(error)}</p>` : ''}
  <section class="submit-page" aria-labelledby="profile-heading">
    <h2 id="profile-heading">Update username and email</h2>
    <form class="submit-form" method="post" action="/account/profile">
      <label for="username">Username<input id="username" name="username" value="${escapeHtml(user.username)}" required maxlength="100"></label>
      <label for="email">Email<input id="email" name="email" type="email" value="${escapeHtml(user.email)}" required></label>
      <button type="submit">Save profile changes</button>
    </form>
  </section>
  <section class="submit-page" aria-labelledby="password-heading">
    <h2 id="password-heading">Change password</h2>
    <form class="submit-form" method="post" action="/account/password">
      <label for="current-password">Current password<input id="current-password" name="current_password" type="password" required autocomplete="current-password"></label>
      <label for="new-password">New password<input id="new-password" name="new_password" type="password" required minlength="12" autocomplete="new-password"></label>
      <button type="submit">Change password</button>
    </form>
  </section>`;
}
