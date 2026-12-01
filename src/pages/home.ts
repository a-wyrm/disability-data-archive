import { getDevRevision } from "../app.js";
export type HomeStats = {
  rescuedDatasets: number;
  volunteers: number;
};

export function HomePage({ rescuedDatasets, volunteers }: HomeStats) {
  return `
    <link rel="stylesheet" href="/static/css/home.css?v=${getDevRevision()}">
    <section class="home-hero" aria-labelledby="home-title">
      <div class="home-hero-copy">
        <h1 id="home-title">Preserving vulnerable disability data.</h1>
        <p class="home-lede">
          Explore rescued artifacts, help us identify data at risk, and keep disability data open and available for everyone.
        </p>
        <div class="home-actions">
          <a class="contrast" role="button" href="/datasets">Browse artifacts</a>
          <a href="/submit">Help rescue data</a>
        </div>
      </div>

    </section>

    <section class="home-stats" aria-label="Archive statistics">
      <div class="home-stat">
        <strong>${rescuedDatasets.toLocaleString()}</strong>
        <span>rescued artifacts</span>
      </div>
      <div class="home-stat">
        <strong>${volunteers.toLocaleString()}</strong>
        <span>volunteers</span>
      </div>
    </section>

    <section class="home-browse" aria-labelledby="browse-title">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Explore the archive</p>
        </div>
      </div>
      <div class="home-browse-grid">
        <a class="home-browse-card home-browse-card-featured" href="/datasets">
          <div>
            <h3>Browse artifacts</h3>
            <p>Search the rescued disability data currently available in the archive.</p>
          </div>
          <span class="home-card-arrow" aria-hidden="true">↗</span>
        </a>
        <a class="home-browse-card home-browse-card-featured" href="/offices">
          <div>
            <h3 id="offices-title">Browse federal offices</h3>
            <p>Explore data by federal agency or office.</p>
          </div>
          <span class="home-card-arrow" aria-hidden="true">↗</span>
        </a>
        <a class="home-browse-card home-browse-card-featured" href="/non-federal-offices">
          <div>
            <h3 id="offices-title">Browse non-federal offices</h3>
            <p>Explore data by any non-federal agency or office.</p>
          </div>
          <span class="home-card-arrow" aria-hidden="true">↗</span>
        </a>
      </div>
    </section>

    <section class="home-callout" aria-labelledby="home-callout-title">
      <div>
        <h2 id="home-callout-title">Want to get involved?</h2>
      </div>
      <a href="/signup">Sign up to volunteer</a>
    </section>
  `;
}
