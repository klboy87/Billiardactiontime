import { layout } from './seo.js';

export const SHOT_LAB_PATH = '/shot-lab';

export function shotLabPage(cfg) {
  const body = `<link rel="stylesheet" href="/shot-lab.css">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/play/">Play</a> <span>/</span> <span>Shot Lab</span></nav>
  <section class="shotlab" id="shotlab">
    <div class="sl-top">
      <h1>Shot Lab</h1>
      <div class="sl-tabs" role="tablist" aria-label="Shot Lab mode">
        <button type="button" data-mode="practice" aria-pressed="true">Practice</button>
        <button type="button" data-mode="puzzle" aria-pressed="false">Daily Puzzle</button>
      </div>
    </div>
    <div class="sl-row">
      <div class="sl-sizes" role="radiogroup" aria-label="Table size">
        <button type="button" data-size="7ft" aria-pressed="false">7 ft</button>
        <button type="button" data-size="8ft" aria-pressed="false">8 ft</button>
        <button type="button" data-size="9ft" aria-pressed="true">9 ft</button>
      </div>
    </div>
    <p class="sl-read" data-read>Loading the table…</p>
    <div class="sl-stage"><canvas aria-label="Pool table"></canvas></div>
    <div class="sl-spin">
      <div class="sl-spin-btns" role="radiogroup" aria-label="Cue spin">
        <button type="button" data-spin="1">Follow</button>
        <button type="button" data-spin="0">Stun</button>
        <button type="button" data-spin="-1">Draw</button>
      </div>
      <div class="sl-pad" data-pad role="slider" aria-label="Spin dot" aria-valuemin="-1" aria-valuemax="1" tabindex="0">
        <i data-dot></i>
      </div>
    </div>
    <label class="sl-power">Power
      <input data-power type="range" min="0" max="3" step="1" value="1" aria-label="Shot power">
      <span data-power-name>Medium</span>
    </label>
    <label class="sl-check"><input data-throw type="checkbox"> Cut throw</label>
    <div class="sl-fine">
      <button type="button" data-nudge="-1" aria-label="Aim 0.1 degrees less">−0.1°</button>
      <input data-fine type="range" min="-150" max="150" step="1" value="0" aria-label="Fine tune aim in tenths of a degree">
      <button type="button" data-nudge="1" aria-label="Aim 0.1 degrees more">+0.1°</button>
      <output data-aim>0.0°</output>
    </div>
    <div class="sl-actions">
      <button type="button" class="primary" data-shoot>Shoot</button>
      <button type="button" data-reset>Reset</button>
      <button type="button" data-share>Copy share link</button>
      <button type="button" data-export-open>Export image</button>
    </div>
    <p class="sl-note" data-note>Drag the cloth to aim. The slider fine-tunes by 0.1°.</p>
    <div class="sl-export" data-export-box>
      <figure>
        <img alt="Shareable Shot Lab diagram" data-export-img>
        <figcaption>billiardactiontime.com/shot-lab</figcaption>
        <div class="sl-actions">
          <a class="primary" data-download download="shot-lab.png" href="">Save PNG</a>
          <button type="button" data-export-close>Close</button>
        </div>
      </figure>
    </div>
  </section>
  <article class="card sl-about"><h2>Ghost ball, cut angle, and cue-ball path</h2>
  <p>Shot Lab draws a cut on a 7-, 8-, or 9-foot table. The ghost ball is where the cue ball has to be at contact. The gold line is the object ball, the blue line is where the cue ball runs with draw, stun, or follow, and a stop ring means a dead-straight stun.</p>
  <p>Drag anywhere on the cloth for a rough aim, then use the fine-tune control so your thumb never covers the ghost ball. Copy a share link to send the same layout, including the daily puzzle, with no account. Nothing is stored on a server.</p>
  <p><a href="/guides/how-to-aim-in-pool">How to aim in pool</a> · <a href="/play/aim-trainer">Aim trainer</a> · <a href="/guides/pool-table-sizes-explained-7-8-9-foot">7-, 8-, and 9-foot tables</a></p></article>
  <script type="module" src="/shot-lab.js"></script>`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Shot Lab',
    url: `${cfg.publicUrl}${SHOT_LAB_PATH}`,
    applicationCategory: 'SportsApplication',
    operatingSystem: 'Web',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    description: 'Phone-friendly pool aiming lab with ghost ball, cut angle, draw, stun, follow, and a daily shot puzzle.',
  };
  return layout(cfg, {
    title: 'Shot Lab: Ghost Ball, Cut Angle, and Cue Ball Path | Billiard Action Time',
    description: 'A free phone-friendly pool aiming lab. Switch 7-, 8-, and 9-foot tables, read the cut, and see draw, stun, and follow. Daily puzzle and share links, no account.',
    path: SHOT_LAB_PATH,
    body,
    jsonld: [ld],
  });
}
