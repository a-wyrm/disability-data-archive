import { themeSwitcherScript } from "../utilities/change_theme.js";
import { SearchBar } from "./searchbar.js";
import { getDevRevision } from "../app.js";

export function Header(isAuthenticated: boolean) {
  return `
        <link rel="stylesheet" href="/static/css/header_styles.css">
        <header class="container">
            <nav>
                <ul>
                    <li><strong><a href="/">Disability Data Archive</a></strong></li>
                </ul>
                <ul>
                    <li><a href="/submit">Submit a Dataset</a></li>
                    <li><a href="/about">About</a></li>
                    <li>
                        <details class="dropdown">
                            <summary style="color: var(--pico-primary);">Datasets</summary>
                                <fieldset class="dropdown-content">
                                    <div class="account-controls">
                                        <a href="/datasets">Home</a>
                                    </div>
                                    <div class="account-controls">
                                        <a href="/offices">Federal Offices</a>
                                    </div>
                                    <div class="account-controls">
                                        <a href="/non-federal-offices">Other Sources</a>
                                    </div>
                                </fieldset>
                        </details>
                    </li>
                    <li>
                        <details class="dropdown">
                            <summary style="color: var(--pico-primary);">Account</summary>
                            <fieldset class="dropdown-content">
                                <div class="account-controls">
                                    <a href="${isAuthenticated ? '/userPages/review_list' : '/login'}" role="menuitem">${isAuthenticated ? 'Reviews' : 'Log in'}</a>
                                </div>
                                ${isAuthenticated ? '<div class="account-controls"><a href="/suggestions" role="menuitem">Suggestions</a></div>' : ''}
                                ${isAuthenticated ? '<div class="account-controls"><a href="/account" role="menuitem">My account</a></div>' : ''}
                                <div class="account-controls">
                                    ${isAuthenticated ? '<a href="/logout" role="menuitem">Log out</a>' : '<a href="/signup" role="menuitem">Sign up</a>'}
                                </div>
                            </fieldset>
                        </details>
                    </li>
                    <li>
                        ${SearchBar()}
                    </li>
                    <li>
                        <a href="https://github.com/a-wyrm/disability-data-archive" target="_blank">
                            <img src="/static/github.png" alt="Github logo" width="30" height="30" />
                        </a>
                    </li>
                    <li>
                        <a class="contrast theme-toggle" aria-label="Switch themes" title="Switch themes" data-theme-toggle href="#">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 32 32" fill="currentColor" class="icon-theme-toggle moon">
                                <clipPath id="theme-toggle-cutout"><path d="M0-11h25a1 1 0 0017 13v30H0Z"></path></clipPath>
                                <g clip-path="url(#theme-toggle-cutout)"><circle cx="16" cy="16" r="8.4"></circle>
                                    <path d="M18.3 3.2c0 1.3-1 2.3-2.3 2.3s-2.3-1-2.3-2.3S14.7.9 16 .9s2.3 1 2.3 2.3zm-4.6 25.6c0-1.3 1-2.3 2.3-2.3s2.3 1 2.3 2.3-1 2.3-2.3 2.3-2.3-1-2.3-2.3zm15.1-10.5c-1.3 0-2.3-1-2.3-2.3s1-2.3 2.3-2.3 2.3 1 2.3 2.3-1 2.3-2.3 2.3zM3.2 13.7c1.3 0 2.3 1 2.3 2.3s-1 2.3-2.3 2.3S.9 17.3.9 16s1-2.3 2.3-2.3zm5.8-7C9 7.9 7.9 9 6.7 9S4.4 8 4.4 6.7s1-2.3 2.3-2.3S9 5.4 9 6.7zm16.3 21c-1.3 0-2.3-1-2.3-2.3s1-2.3 2.3-2.3 2.3 1 2.3 2.3-1 2.3-2.3 2.3zm2.4-21c0 1.3-1 2.3-2.3 2.3S23 7.9 23 6.7s1-2.3 2.3-2.3 2.4 1 2.4 2.3zM6.7 23C8 23 9 24 9 25.3s-1 2.3-2.3 2.3-2.3-1-2.3-2.3 1-2.3 2.3-2.3z">
                                    </path>
                                </g>
                            </svg>
                        </a>
                    </li>
                </ul>

            </nav>
        </header>
        <script>${themeSwitcherScript}</script>
    `;
}
