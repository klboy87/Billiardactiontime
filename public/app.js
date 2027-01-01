/* Billiard Action Time -- frontend application (vanilla JS, hash router) */
(() => {
  'use strict';

  const GAMES = ['9-Ball', '8-Ball', '10-Ball', 'One Pocket', 'Banks', 'Straight Pool', 'Scotch Doubles', 'Other'];
  const TABLE_SIZES = ['7-ft', '8-ft', '9-ft', 'Other'];
  const app = document.getElementById('app');
  document.getElementById('yr').textContent = new Date().getFullYear();

  // ---------------------------------------------------------------- utils
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => (n == null || n === '' ? null : '$' + Number(n).toLocaleString('en-US'));
  const fmtDate = iso => {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  };
  const fmtTime = t => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM', h12 = ((h + 11) % 12) + 1;
    return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
  };
  const qs = obj => Object.entries(obj).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  function adminToken() { return localStorage.getItem('bat_admin_token') || ''; }

  // ------------------------------------------------- local player data (device-only; no sign-in yet)
  const LS = { saved: 'bat_saved', submissions: 'bat_submissions', claims: 'bat_claims', alerts: 'bat_alerts', recent: 'bat_recent', memberSince: 'bat_member_since' };
  function lsGet(key) { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; } }
  function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage full or unavailable */ } }
  function memberSince() {
    let v = localStorage.getItem(LS.memberSince);
    if (!v) { v = new Date().toISOString(); try { localStorage.setItem(LS.memberSince, v); } catch { /* ignore */ } }
    return v;
  }
  function isSaved(id) { return lsGet(LS.saved).some(t => String(t.id) === String(id)); }
  function toggleSaved(t) {
    const list = lsGet(LS.saved);
    const i = list.findIndex(x => String(x.id) === String(t.id));
    if (i === -1) list.unshift(t); else list.splice(i, 1);
    lsSet(LS.saved, list.slice(0, 100));
    return i === -1;
  }
  function recordSubmission(rec) { const list = lsGet(LS.submissions); list.unshift(rec); lsSet(LS.submissions, list.slice(0, 300)); }
  function recordClaim(rec) { const list = lsGet(LS.claims); list.unshift(rec); lsSet(LS.claims, list.slice(0, 300)); }
  function recordAlert(email) {
    const list = lsGet(LS.alerts);
    if (!list.some(a => a.email === email)) list.unshift({ email, at: new Date().toISOString() });
    lsSet(LS.alerts, list.slice(0, 50));
  }
  function recordRecent(t) {
    const list = lsGet(LS.recent).filter(x => String(x.id) !== String(t.id));
    list.unshift(t);
    lsSet(LS.recent, list.slice(0, 20));
  }

  async function api(path, opts = {}) {
    const headers = Object.assign({}, opts.headers || {});
    if (opts.body) headers['Content-Type'] = 'application/json';
    if (path.startsWith('/api/admin/')) headers.Authorization = 'Bearer ' + adminToken();
    const res = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    let data = null;
    try { data = await res.json(); } catch { /* no body */ }
    if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
    return data;
  }

  // ------------------------------------------------------ places (states/cities)
  let placesPromise = null;
  function loadPlaces() {
    if (!placesPromise) placesPromise = api('/api/places').catch(e => { placesPromise = null; throw e; });
    return placesPromise;
  }
  async function citiesForState(state) {
    if (!state) return [];
    const data = await api('/api/places?state=' + encodeURIComponent(state));
    return data.cities || [];
  }

  // Builds a linked "State" + "City" dropdown pair. Every US state is always listed,
  // even states or cities that have no tournament posted yet -- the city list comes
  // from /api/places, which merges known cities with any real venue cities on file.
  function stateCitySelects({ state = '', city = '', idPrefix = 'sc', onChange } = {}) {
    return `<div class="twosel" data-statecity="${idPrefix}">
      <div class="fg">
        <label for="${idPrefix}State">State</label>
        <select id="${idPrefix}State" data-role="state">
          <option value="">All states</option>
        </select>
      </div>
      <div class="fg">
        <label for="${idPrefix}City">City</label>
        <select id="${idPrefix}City" data-role="city" disabled>
          <option value="">${state ? 'All cities' : 'Choose a state first'}</option>
        </select>
      </div>
    </div>`;
  }

  async function wireStateCitySelects(root, idPrefix, { state = '', city = '', onChange } = {}) {
    const stateSel = root.querySelector(`#${idPrefix}State`);
    const citySel = root.querySelector(`#${idPrefix}City`);
    if (!stateSel || !citySel) return;
    let places;
    try { places = await loadPlaces(); }
    catch { stateSel.insertAdjacentHTML('beforeend', '<option value="">(states unavailable)</option>'); return; }
    for (const s of places.states) stateSel.insertAdjacentHTML('beforeend', `<option value="${esc(s.code)}">${esc(s.name)}</option>`);
    stateSel.value = state || '';

    async function fillCities(st, selected) {
      citySel.innerHTML = '';
      if (!st) {
        citySel.disabled = true;
        citySel.insertAdjacentHTML('beforeend', '<option value="">Choose a state first</option>');
        return;
      }
      citySel.disabled = true;
      citySel.insertAdjacentHTML('beforeend', '<option value="">Loading cities…</option>');
      const cities = places.cities && places.cities[st] ? places.cities[st] : await citiesForState(st).catch(() => []);
      citySel.innerHTML = '<option value="">All cities</option>';
      for (const c of cities) citySel.insertAdjacentHTML('beforeend', `<option value="${esc(c)}">${esc(c)}</option>`);
      citySel.disabled = false;
      if (selected && cities.includes(selected)) citySel.value = selected;
    }

    await fillCities(state, city);

    stateSel.addEventListener('change', async () => {
      await fillCities(stateSel.value, '');
      onChange && onChange({ state: stateSel.value, city: '' });
    });
    citySel.addEventListener('change', () => onChange && onChange({ state: stateSel.value, city: citySel.value }));
  }

  // ------------------------------------------------------------ small parts
  function gameChip(g) {
    const cls = { '8-Ball': 't-blue', '9-Ball': 't-green', '10-Ball': 't-purple' }[g] || 't-orange';
    return `<span class="chip ${cls}">${esc(g)}</span>`;
  }

  function saveButtonHtml(t) {
    const v = t.venue || {};
    const saved = isSaved(t.id);
    const tMini = { id: t.id, name: t.name, date: t.date, game: t.game, venue: { name: v.name, city: v.city, state: v.state } };
    return `<button type="button" class="savebtn${saved ? ' on' : ''}" data-t='${esc(JSON.stringify(tMini))}' aria-label="Save tournament">${saved ? '★' : '☆'}</button>`;
  }

  function tournamentCard(t) {
    const v = t.venue || {};
    return `<a class="tcard tcard-simple" href="#/t/${t.id}">
      ${saveButtonHtml(t)}
      <div class="badges">${gameChip(t.game || 'Other')}${t.entry != null ? `<span class="price-chip">${t.entry > 0 ? esc(money(t.entry)) + ' entry' : 'Free entry'}</span>` : ''}${t.added ? `<span class="added-chip">💰 ${esc(money(t.added))} added</span>` : ''}${t.verified ? '<span class="verified">✓ Verified</span>' : ''}</div>
      <h3>${esc(t.name)}</h3>
      <div class="muted">${esc(fmtDate(t.date))}${t.time ? ' · ' + esc(fmtTime(t.time)) : ''}</div>
      <div class="muted">${esc(v.name || '')}${v.city ? ' — ' + esc(v.city) + ', ' + esc(v.state || '') : ''}</div>
      ${t.format ? `<div class="facts">${t.format ? `<span>${esc(t.format)}</span>` : ''}</div>` : ''}
    </a>`;
  }

  // ------------------------------------------------------------- game balls
  const BALL_META = {
    '9-Ball': { num: 9, color: '#e0ac1f', stripe: true, bgA: '#caa23a', bgB: '#4d3a0c' },
    '8-Ball': { num: 8, color: '#161616', stripe: false, bgA: '#3a3a3a', bgB: '#050505' },
    '10-Ball': { num: 10, color: '#1f5fd1', stripe: true, bgA: '#2b6fe0', bgB: '#0d2a66' },
    'One Pocket': { num: 1, color: '#f0c419', stripe: false, bgA: '#8a55f0', bgB: '#3d1c8a' },
    'Banks': { num: 6, color: '#1e8a3d', stripe: false, bgA: '#22ad4d', bgB: '#0d4f21' },
    'Straight Pool': { num: 15, color: '#7a1f1f', stripe: true, bgA: '#a3312f', bgB: '#4f1414' },
    'Scotch Doubles': { num: 3, color: '#d63a40', stripe: false, bgA: '#1e9c86', bgB: '#0d3f36' },
    'Other': { num: '?', color: '#666', stripe: false, bgA: '#4a5568', bgB: '#1c2431' }
  };
  function ballIcon(meta) {
    const bg = meta.stripe
      ? `linear-gradient(to bottom, ${meta.color} 0%, ${meta.color} 26%, #fff 26%, #fff 74%, ${meta.color} 74%, ${meta.color} 100%)`
      : meta.color;
    return `<div class="ball" style="background:${bg}"><span>${meta.num}</span></div>`;
  }
  function gameTile(game, count) {
    const meta = BALL_META[game] || BALL_META.Other;
    return `<a class="tile gametile" href="#/search?game=${encodeURIComponent(game)}" style="background:linear-gradient(160deg,${meta.bgA},${meta.bgB})">
      ${ballIcon(meta)}
      <h3>${esc(game.toUpperCase())}</h3>
      <span>${count} tournament${count === 1 ? '' : 's'}</span>
    </a>`;
  }

  function loading(msg = 'Loading…') { return `<div class="loadwrap"><p class="muted">${esc(msg)}</p></div>`; }
  function errorBox(msg) { return `<div class="loadwrap"><p class="muted">⚠ ${esc(msg)}</p></div>`; }

  // -------------------------------------------------------------- ROUTES
  const routes = {};

  // The email sign-up pop-up lives in /email-popup.js and runs on every page.

  // Home page: this week's results box (visitor's state when we know it).
  async function fillResultsBox() {
    const box = document.querySelector('.rs-home'); if (!box) return;
    let w; try { w = await api('/api/results-week?near=1'); } catch { return; }
    const st = w.state && w.stateCount ? w.state : null;
    const fmtN = n => Number(n || 0).toLocaleString();
    box.querySelector('[data-rs-title]').textContent = st ? `This week's results in ${w.stateName}` : "This week's tournament results";
    box.querySelector('[data-rs-sub]').innerHTML = st
      ? `<b>${fmtN(w.stateCount)}</b> tournament results in ${esc(w.stateName)} in the last 7 days, and <b>${fmtN(w.count)}</b> across ${fmtN(w.states)} states. See who won, the payouts and the full brackets.`
      : `<b>${fmtN(w.count)}</b> tournament results from ${fmtN(w.states)} states in the last 7 days. Pick your state and see who won, the payouts and the full brackets.`;
    const top = st ? w.stateTop : w.top;
    box.querySelector('[data-rs-list]').innerHTML = top.map(r => `<li>🥇 <b>${esc(r.winner)}</b> won <b>${esc(r.name)}</b><span>${esc(r.venue)}, ${esc(r.city)}, ${esc(r.state)} · ${esc(fmtDate(r.date))}${r.players ? ' · ' + r.players + (/&| and |\//.test(r.winner || '') ? ' teams' : ' players') : ''}</span></li>`).join('');
    const go = box.querySelector('[data-rs-go]');
    if (st) { go.href = '/tournament-results?state=' + encodeURIComponent(st); go.textContent = `See ${w.stateName} results →`; }
  }
  routes['/'] = async () => {
    app.innerHTML = `${Date.now() < Date.UTC(2026, 10, 27, 18) ? '<p class="card mosconi-pick-card" style="margin:12px 0;padding:10px 14px;border:2px solid #1f4fa3;font-weight:700"><a href="/mosconi-cup-2026#pick-the-winner">🏆 Pick the Mosconi Cup winner: Europe or USA? →</a></p>' : ''}
      <section class="ss-promo" aria-labelledby="ssPromoTitle"><p class="ss-promo-kick"><span class="ss-new">NEW</span> Search the whole website</p>
        <h2 id="ssPromoTitle">Find anything on Billiard Action Time</h2>
        <p>Tournaments, pool halls, results and player names, guides, articles and tools, all in one search. It's also in the top right corner of every page.</p>
        <form class="ss-big" action="/site-search" method="get" role="search"><input type="search" name="q" placeholder="Try: 9-ball Michigan, break tips, a player's name…" aria-label="Search the website" maxlength="100"><button type="submit">Search</button></form></section>
      <section class="sl-home" aria-labelledby="slHomeTitle">
        <a class="sl-home-pic" href="/shot-line" aria-hidden="true" tabindex="-1"><img src="/sponsors/shot-line-straight.jpg" width="780" height="610" alt=""></a>
        <div class="sl-home-txt">
          <p class="sl-kicker">🎯 Invite only</p>
          <h2 id="slHomeTitle">Shot Line: aim any shot with your phone</h2>
          <p>Point your camera at the table and see the aim line, ghost ball, cut angle, banks and where the cue ball goes. <b>It's invite only.</b> Join the invite list now and we'll email your invite when it opens, only to people who sign up.</p>
          <form class="sub-form sl-form" data-invite-form data-spot="home"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-gold" type="submit">Join the invite list</button></form>
          <p class="sub-msg" data-invite-msg aria-live="polite"></p>
          <p class="sl-actions"><a class="sl-more" href="/shot-line">See real screenshots →</a> <button type="button" class="btn btn-out btn-sm sl-share-btn" data-sl-share>📤 Share this</button></p>
          <div class="sl-share-menu" data-sl-share-menu hidden>
            <button type="button" data-sl-share-how="facebook">Facebook</button><button type="button" data-sl-share-how="text">Text message</button><button type="button" data-sl-share-how="x">X</button><button type="button" data-sl-share-how="email">Email</button><button type="button" data-sl-share-how="copy">Copy link</button>
          </div>
          <p class="sub-msg" data-sl-share-msg aria-live="polite"></p>
        </div>
      </section>
      <section class="rs-home" aria-labelledby="rsHomeTitle">
        <p class="sl-kicker">🏆 New · Updated every day</p>
        <h2 id="rsHomeTitle" data-rs-title>This week's tournament results</h2>
        <p data-rs-sub>See who won the pool tournaments in your state this week: winners, payouts and full brackets.</p>
        <ul class="rs-list" data-rs-list></ul>
        <p class="rs-actions"><a class="btn btn-gold" data-rs-go href="/tournament-results">See this week's results →</a> <a class="rs-all" href="/tournament-results">All states</a></p>
      </section>
      <section class="hero">
        <div class="hero-in">
          <h1>Find your next pool tournament</h1>
          <p class="lead">Search pool tournaments by date, location, game, entry fee, and more.</p>
          <form class="hsearch" id="homeSearch">
            <input type="text" id="homeQuery" placeholder="Search tournaments, cities, venues, games…">
            <button type="submit" aria-label="Search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></button>
          </form>
          <p class="eg">Example: 9-Ball Battle Creek</p>
          <div class="totalstat" id="totalStat"><span class="ic">🎱</span> <span id="totalStatText">Loading tournament count…</span></div>
          <p style="margin-top:14px;display:flex;flex-wrap:wrap;gap:10px;justify-content:center">${new Date() < new Date('2026-12-01T08:00:00Z') ? '<a class="btn btn-gold" href="/mosconi-cup-2026">🏆 Mosconi Cup Nov 27–30: Teams &amp; How to Watch</a>' : ''}<a class="btn btn-gold" href="/tonight/" id="tonightBtn">🌙 Tournaments Tonight</a><a class="btn btn-gold" href="/this-weekend/">🔥 This Weekend →</a></p>
        </div>
      </section>
      <section class="wr-home" aria-labelledby="wrHomeTitle">
        <div class="wr-paper" aria-hidden="true"><b>THE WEEKLY <span>RACK</span></b><i>5×7 · printed · mailed weekly</i></div>
        <div class="wr-txt">
          <p class="sl-kicker">📬 Printed weekly newsletter · Mailed every week</p>
          <h2 id="wrHomeTitle">Sponsor The Weekly Rack</h2>
          <p><b>The Weekly Rack</b> is our printed 5×7 newsletter, mailed to pool players every week with tournament results, the big finals and local champions. <b>Pool rooms, bars, leagues and businesses:</b> put your name in front of pool players every week as a sponsor.</p>
          <p><a class="btn btn-gold" data-wr-email href="mailto:Billiardactiontime@gmail.com?subject=Sponsoring%20The%20Weekly%20Rack&amp;body=Business%20name%3A%0ACity%20and%20state%3A%0AWhat%20you'd%20like%20to%20promote%3A%0ABest%20way%20to%20reach%20you%3A%0A">✉️ Become a sponsor</a> <span class="wr-addr">Billiardactiontime@gmail.com</span></p>
        </div>
        <form class="wr-mail" data-wr-mail autocomplete="on">
          <p class="wr-mail-h">📮 Get The Weekly Rack in your mailbox. Free.</p>
          <input name="name" required maxlength="80" autocomplete="name" placeholder="Full name" aria-label="Full name">
          <input name="street" required maxlength="120" autocomplete="address-line1" placeholder="Street address" aria-label="Street address">
          <div class="wr-mail-row"><input name="city" required maxlength="60" autocomplete="address-level2" placeholder="City" aria-label="City"><input name="state" required maxlength="20" autocomplete="address-level1" placeholder="State" aria-label="State"><input name="zip" required maxlength="10" inputmode="numeric" autocomplete="postal-code" placeholder="ZIP" aria-label="ZIP code"></div>
          <input name="email" type="email" maxlength="200" autocomplete="email" placeholder="Email (optional)" aria-label="Email (optional)">
          <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-5000px">
          <button class="btn btn-green" type="submit">Mail it to me</button>
          <p class="wr-mail-msg" aria-live="polite"></p>
          <p class="wr-mail-fine">We only use your address to mail The Weekly Rack. Never shared.</p>
        </form>
      </section>
      <section data-near-me hidden></section>
      <p class="muted" style="text-align:center;margin:10px 0 0">🎱 New to pool? <a href="/learn-pool/"><b>Start here → Learn Pool</b></a></p>
      <section class="subtop home-sub" id="homeSub"><div class="subtop-in"><p class="subtop-txt"><b>📬 More tournaments, live streams and results.</b> <span>Sign up for free email notifications: tournaments near you, live stream alerts and the latest results. Unsubscribe any time.</span></p>
        <form class="sub-form subtop-form" id="homeSubForm"><input type="email" name="email" required placeholder="you@email.com" aria-label="Your email" autocomplete="email"><button class="btn btn-green btn-sm" type="submit">Sign up</button></form><p class="sub-msg" id="homeSubMsg" aria-live="polite"></p></div></section>
      <p class="muted" style="text-align:center;margin:10px 0 0">📬 Want real mail? <a href="/mail-club"><b>Get The Weekly Rack newsletter in your mailbox →</b></a></p>
      <section class="sec tiles">
        <a class="tile t-blue" href="#/search"><div class="ic">🔍</div><h3>Find a Tournament</h3></a>
        <a class="tile t-orange" href="#/calendar"><div class="ic">📅</div><h3>Find by Date</h3></a>
        <a class="tile t-pink" href="/tournaments/"><div class="ic">🗺️</div><h3>Browse by State</h3></a>
        <a class="tile t-green" href="#/post"><span class="free">FREE</span><div class="ic">➕</div><h3>Post a Tournament</h3></a>
        <a class="tile t-gold" href="/tournament-results"><span class="free">NEW</span><div class="ic">🏆</div><h3>Tournament Results</h3></a>
        <a class="tile t-blue" href="/pool-halls/"><span class="free">NEW</span><div class="ic">🏠</div><h3>Pool Halls</h3></a>
      </section>
      <section class="sec">
        <h2>This Weekend</h2>
        <div id="weekendStats" class="wk">${loading()}</div>
      </section>
      <section class="sec">
        <div class="sec-head"><h2>Tournaments Near You</h2></div>
        <div id="nearHome" class="loadwrap"><button class="btn btn-out" id="nearHomeBtn">📍 Show Tournaments Near Me</button></div>
      </section>
      <section class="sec">
        <div class="sec-head"><h2>Upcoming Tournaments</h2><a href="#/search">See all →</a></div>
        <div id="homeList" class="results">${loading()}</div>
      </section>
      <section class="sec">
        <div class="sec-head"><h2>Learn the Game &amp; Run Better Events</h2><a href="/guides/">All guides →</a></div>
        <div class="guide-next" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
          <a href="/quizzes/"><small>❓ Quizzes</small><b>Pool trivia: how well do you know the game and its legends?</b></a>
          <a href="/trick-shots/"><small>✨ Trick shots</small><b>15 trick shots with diagrams to try at the table</b></a>
          <a href="/gear/"><small>🛒 Pool gear</small><b>What to buy: cue, case, chalk and more</b></a>
          ${(() => { const md = new Date().getMonth() * 100 + new Date().getDate(); return md >= 915 && md <= 1124 ? '<a href="/gear/gifts-for-pool-players"><small>🎁 Holiday gifts</small><b>15 gift ideas for the pool player in your life</b></a>' : ''; })()}
          <a href="/guides/pool-rules-questions"><small>⚖️ Settle the argument</small><b>Pool rules Q&amp;A: scratches, the 8 on the break and more</b></a>
          <a href="/guides/pool-games-to-play"><small>🎉 Game night</small><b>14 pool games to play with friends</b></a>
          <a href="/tools/pool-rules-quiz"><small>Quiz</small><b>How well do you know the rules? Take the 12-question quiz</b></a>
          <a href="/guides/pool-practice-drills"><small>For players</small><b>7 practice drills that actually make you better</b></a>
          <a href="/guides/fargo-rating-chart"><small>For players</small><b>Fargo rating chart: win odds by rating gap</b></a>
          <a href="/guides/how-to-aim-in-pool"><small>For players</small><b>How to aim: ghost ball, contact points and cut angles</b></a>
          <a href="/tools/brackets/"><small>Free tool</small><b>Printable double-elimination brackets with your players' names</b></a>
          <a href="/tools/payout-calculator"><small>Free tool</small><b>Tournament payout calculator</b></a>
        </div>
      </section>
      <section class="sec featband on-dark">
        <h2>Why Players Use Billiard Action Time</h2>
        <div class="feat">
          <div class="card"><div class="ficon" style="background:var(--purple)">📷</div><h3>Scan, Don't Type</h3><p class="muted">Snap a photo of any flyer. We pull out the date, game, and entry fee so you can check it and post.</p></div>
          <div class="card"><div class="ficon" style="background:var(--blue)">🔔</div><h3>Never Miss a Game</h3><p class="muted">Set an alert for your game and your radius. We tell you the moment a match is posted.</p></div>
          <div class="card"><div class="ficon" style="background:var(--green)">🛡️</div><h3>Free for Directors</h3><p class="muted">Posting is free. Claim your listing to keep the details accurate and promote your event.</p></div>
        </div>
      </section>`;

    if (window.batWireInvite) window.batWireInvite();
    if (window.batNearMe) window.batNearMe();
    (() => {   // home email signup: one step, remembered so subscribers don't see it again
      const box = document.getElementById('homeSub'), form = document.getElementById('homeSubForm'), msg = document.getElementById('homeSubMsg');
      try { if (localStorage.getItem('bat_subscribed')) { box.hidden = true; return; } } catch {}
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const email = new FormData(form).get('email');
        try { await api('/api/subscribe', { method: 'POST', body: { email } }); recordAlert(email); form.hidden = true; msg.textContent = "✓ You're in! Your free 30-Day Practice Program is on its way to your inbox."; try { localStorage.setItem('bat_subscribed', '1'); } catch {} }
        catch (err) { msg.textContent = '⚠ ' + err.message; }
      });
    })();
    document.getElementById('homeSearch').addEventListener('submit', e => {
      e.preventDefault();
      location.hash = '#/search?' + qs({ q: document.getElementById('homeQuery').value.trim() });
    });

    fillResultsBox();
    // The Weekly Rack by mail: name and address straight from the home page box (same list as /mail-club).
    document.querySelector('[data-wr-mail]')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, msg = f.querySelector('.wr-mail-msg'), btn = f.querySelector('button');
      const b = Object.fromEntries(new FormData(f)); b.subscribe = !!b.email;
      btn.disabled = true; msg.textContent = '';
      try {
        await api('/api/mail-club', { method: 'POST', body: b });
        f.querySelectorAll('input,button,.wr-mail-fine').forEach(x => { x.hidden = true; });
        msg.textContent = "✓ You're on the list! The Weekly Rack will come to your mailbox.";
      } catch (err) { msg.textContent = '⚠ ' + err.message; btn.disabled = false; }
    });

    // Tonight's count on the hero button (local date)
    (async () => {
      const d = new Date(), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      try { const r = await api('/api/tournaments?' + qs({ from: iso, to: iso, limit: 1000 })); const n = (r.tournaments || []).length; if (n) document.getElementById('tonightBtn').textContent = `🌙 Tournaments Tonight (${n})`; } catch {}
    })();

    // Total tournaments listed sitewide
    (async () => {
      const el = document.getElementById('totalStatText');
      try {
        const data = await api('/api/tournaments?limit=50000');
        const n = data.tournaments.length;
        el.innerHTML = `<b>${n.toLocaleString('en-US')}</b> tournament${n === 1 ? '' : 's'} listed right now`;
      } catch { el.textContent = 'Tournament count unavailable'; }
    })();

    // This Weekend
    (async () => {
      const wrap = document.getElementById('weekendStats');
      const today = new Date(); const dow = today.getDay();
      const friOffset = (5 - dow + 7) % 7;
      const days = [0, 1, 2].map(n => { const d = new Date(today); d.setDate(today.getDate() + friOffset + n); return d; });
      const iso = d => d.toISOString().slice(0, 10);
      const labels = ['Friday', 'Saturday', 'Sunday'];
      try {
        const data = await api('/api/tournaments?' + qs({ from: iso(days[0]), to: iso(days[2]), limit: 5000 }));
        const counts = [0, 0, 0];
        for (const t of data.tournaments) { const idx = days.findIndex(d => iso(d) === t.date); if (idx !== -1) counts[idx]++; }
        wrap.innerHTML = labels.map((lab, i) => `
          <a href="#/calendar">
            <small>${esc(lab).toUpperCase()}</small>
            <b>${counts[i]}</b>
            <span>Tournament${counts[i] === 1 ? '' : 's'}</span>
          </a>`).join('');
      } catch (e) { wrap.innerHTML = errorBox(e.message); }
    })();

    // Tournaments Near You (opt-in, since it needs location permission)
    document.getElementById('nearHomeBtn').addEventListener('click', () => {
      const box = document.getElementById('nearHome');
      if (!navigator.geolocation) { box.innerHTML = '<p class="muted">Location is not available in this browser.</p>'; return; }
      box.innerHTML = loading('Finding tournaments near you…');
      navigator.geolocation.getCurrentPosition(async pos => {
        const { latitude, longitude } = pos.coords;
        try {
          const data = await api('/api/tournaments?limit=5000');
          const R = 3958.8;
          const withDist = data.tournaments.filter(t => t.venue.lat != null && t.venue.lng != null).map(t => {
            const dLat = (t.venue.lat - latitude) * Math.PI / 180, dLng = (t.venue.lng - longitude) * Math.PI / 180;
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(latitude * Math.PI / 180) * Math.cos(t.venue.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
            return { t, dist: R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) };
          }).sort((a, b) => a.dist - b.dist).slice(0, 3);
          box.className = 'results';
          box.innerHTML = withDist.length ? withDist.map(({ t, dist }) => tournamentCard(t).replace('</h3>', `</h3><div class="dist">${dist.toFixed(1)} mi away</div>`)).join('')
            : '<div class="loadwrap"><p class="muted">No geocoded tournaments nearby yet.</p></div>';
        } catch (e) { box.className = 'loadwrap'; box.innerHTML = errorBox(e.message); }
      }, () => { box.innerHTML = '<p class="muted">Could not get your location. Check your browser\'s location permission and try again.</p>'; });
    });

    try {
      const data = await api('/api/tournaments?limit=9');
      document.getElementById('homeList').innerHTML = data.tournaments.length
        ? data.tournaments.map(tournamentCard).join('')
        : `<div class="loadwrap"><p class="muted">No tournaments posted yet. <a href="#/post">Post one</a> or turn on syncing from your source site.</p></div>`;
    } catch (e) { document.getElementById('homeList').innerHTML = errorBox(e.message); }
  };

  routes['/search'] = async (params) => {
    const state = params.get('state') || '', city = params.get('city') || '', game = params.get('game') || '', q = params.get('q') || '';
    app.innerHTML = `
      <div class="pagehead"><h1>Find Tournaments</h1></div>
      <button type="button" class="btn btn-out ftoggle" id="fToggle" aria-controls="filters" aria-expanded="false">🔍 Search &amp; Filters${[q, city, state, game].filter(Boolean).length ? ': ' + esc([q && '"' + q + '"', city, state, game].filter(Boolean).join(' · ')) : ''}</button>
      <div class="slayout">
        <form class="filters card${[q, city, state, game].some(Boolean) ? '' : ' open'}" id="filters">
          <div class="fg"><label for="fQuery">Search</label><input type="text" id="fQuery" placeholder="Name, city, venue, game…" value="${esc(q)}"></div>
          ${stateCitySelects({ state, city, idPrefix: 'f' })}
          <div class="fg">
            <label for="fGame">Game</label>
            <select id="fGame">
              <option value="">All games</option>
              ${GAMES.map(g => `<option value="${esc(g)}" ${g === game ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select>
          </div>
          <button class="btn btn-blue" type="submit">Apply Filters</button>
        </form>
        <div>
          <div id="results" class="results">${loading()}</div>
        </div>
      </div>`;
    const filtersEl = document.getElementById('filters');
    const fToggle = document.getElementById('fToggle');
    filtersEl.addEventListener('submit', () => {
      const vals = [document.getElementById('fQuery').value.trim(), document.getElementById('fCity')?.value, document.getElementById('fState')?.value, document.getElementById('fGame').value].filter(Boolean);
      fToggle.textContent = '🔍 Search & Filters' + (vals.length ? ': ' + vals.map((v, i) => i === 0 && v === document.getElementById('fQuery').value.trim() ? '"' + v + '"' : v).join(' · ') : '');
      if (matchMedia('(max-width:860px)').matches) { filtersEl.classList.remove('open'); fToggle.setAttribute('aria-expanded', 'false'); }
    });
    fToggle.addEventListener('click', () => { const open = filtersEl.classList.toggle('open'); fToggle.setAttribute('aria-expanded', String(open)); if (open) document.getElementById('fQuery').focus(); });
    await wireStateCitySelects(filtersEl, 'f', { state, city });
    document.getElementById('fGame').value = game;

    async function runSearch() {
      const qv = document.getElementById('fQuery').value.trim();
      const st = document.getElementById('fState').value, ct = document.getElementById('fCity').value, gm = document.getElementById('fGame').value;
      history.replaceState(null, '', '#/search?' + qs({ q: qv, state: st, city: ct, game: gm }));
      const results = document.getElementById('results');
      results.innerHTML = loading();
      try {
        const data = await api('/api/tournaments?' + qs({ state: st }));
        let list = data.tournaments;
        if (ct) list = list.filter(t => t.venue.city.toLowerCase() === ct.toLowerCase());
        if (gm) list = list.filter(t => t.game === gm);
        if (qv) {
          const needle = qv.toLowerCase();
          list = list.filter(t => [t.name, t.venue.name, t.venue.city, t.venue.state, t.game].filter(Boolean).some(v => v.toLowerCase().includes(needle)));
        }
        results.innerHTML = list.length ? list.map(tournamentCard).join('')
          : `<div class="loadwrap"><p class="muted">No tournaments found${qv ? ` for "${esc(qv)}"` : ''}${ct ? ` in ${esc(ct)}, ${esc(st)}` : st ? ` in ${esc(st)}` : ''} yet.
             You can still <a href="#/post">post one</a> so players know it's happening here.</p></div>`;
      } catch (e) { results.innerHTML = errorBox(e.message); }
    }
    filtersEl.addEventListener('submit', e => { e.preventDefault(); runSearch(); });
    runSearch();
  };

  routes['/states'] = async () => {
    app.innerHTML = `<div class="pagehead"><h1>Browse by State</h1></div><div id="stateGrid" class="results">${loading()}</div>`;
    try {
      const [places, data] = await Promise.all([api('/api/places'), api('/api/tournaments?limit=50000')]);
      const counts = {};
      for (const t of data.tournaments) counts[t.venue.state] = (counts[t.venue.state] || 0) + 1;
      const withCounts = places.states.map(s => ({ ...s, count: counts[s.code] || 0 }));
      const active = withCounts.filter(s => s.count > 0).sort((a, b) => b.count - a.count);
      const inactive = withCounts.filter(s => s.count === 0).sort((a, b) => a.name.localeCompare(b.name));
      const tile = s => `<a class="tile t-blue statecard" href="#/search?state=${esc(s.code)}"><h3>${esc(s.name)}</h3><span>${s.count} tournament${s.count === 1 ? '' : 's'}</span></a>`;
      document.getElementById('stateGrid').outerHTML = `
        <div id="stateGrid">
          <div class="tiles statetiles">${active.map(tile).join('')}</div>
          ${inactive.length ? `<h2 style="margin-top:24px">No tournaments posted yet</h2><div class="tiles statetiles">${inactive.map(tile).join('')}</div>` : ''}
        </div>`;
    } catch (e) { document.getElementById('stateGrid').innerHTML = errorBox(e.message); }
  };

  routes['/calendar'] = async (params) => {
    const todayIso = new Date().toISOString().slice(0, 10);
    let view = ['month', 'week', 'day'].includes(params.get('view')) ? params.get('view') : 'month';
    let selected = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') || '') ? params.get('d') : todayIso;
    let [curYear, curMonth] = selected.split('-').map(Number); curMonth -= 1;

    app.innerHTML = `<div class="pagehead"><h1>Calendar</h1><p class="muted">Pick a day to see every tournament on it.</p></div><div id="calWrap">${loading()}</div>`;

    let all;
    try { all = (await api('/api/tournaments?limit=50000')).tournaments; }
    catch (e) { document.getElementById('calWrap').innerHTML = errorBox(e.message); return; }
    const byDate = {};
    for (const t of all) (byDate[t.date] ||= []).push(t);

    const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const monthName = (y, m) => new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
    const isoOf = d => d.toISOString().slice(0, 10);

    function dayCell(iso, label) {
      const has = (byDate[iso] || []).length;
      const cls = ['cday']; if (iso === todayIso) cls.push('today'); if (iso === selected) cls.push('sel');
      return `<button type="button" class="${cls.join(' ')}" data-d="${iso}"><span class="n">${label}</span>${has ? `<small>${has}<span class="cw"> tourney${has === 1 ? '' : 's'}</span></small>` : ''}</button>`;
    }

    function monthBody() {
      const first = new Date(curYear, curMonth, 1), startDow = first.getDay();
      const daysInMonth = new Date(curYear, curMonth + 1, 0).getDate();
      const prevDays = new Date(curYear, curMonth, 0).getDate();
      let cells = '';
      for (let i = startDow - 1; i >= 0; i--) cells += `<div class="cday out">${prevDays - i}</div>`;
      for (let d = 1; d <= daysInMonth; d++) cells += dayCell(`${curYear}-${String(curMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, d);
      const trailing = (7 - ((startDow + daysInMonth) % 7)) % 7;
      for (let n = 1; n <= trailing; n++) cells += `<div class="cday out">${n}</div>`;
      return `
        <div class="calbar">
          <button class="btn btn-out btn-sm" id="calPrev">‹</button>
          <h2>${monthName(curYear, curMonth)}</h2>
          <button class="btn btn-out btn-sm" id="calNext">›</button>
        </div>
        <div class="cgrid">${DOW.map(d => `<div class="dh">${d}</div>`).join('')}${cells}</div>`;
    }

    function weekBody() {
      const d0 = new Date(selected + 'T00:00:00'); const start = new Date(d0); start.setDate(d0.getDate() - d0.getDay());
      const days = [...Array(7)].map((_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
      return `
        <div class="calbar">
          <button class="btn btn-out btn-sm" id="calPrev">‹</button>
          <h2>${days[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</h2>
          <button class="btn btn-out btn-sm" id="calNext">›</button>
        </div>
        <div class="cgrid">${DOW.map(d => `<div class="dh">${d}</div>`).join('')}${days.map(d => dayCell(isoOf(d), d.getDate())).join('')}</div>`;
    }

    function dayBody() {
      const d = new Date(selected + 'T00:00:00');
      return `<div class="calbar">
        <button class="btn btn-out btn-sm" id="calPrev">‹</button>
        <h2>${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
        <button class="btn btn-out btn-sm" id="calNext">›</button>
      </div>`;
    }

    function agendaBody() {
      const list = (byDate[selected] || []).slice().sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      return `<div class="agenda">
        <h3>${new Date(selected + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h3>
        <p class="muted">${list.length} tournament${list.length === 1 ? '' : 's'}</p>
        ${list.length ? list.map(t => `<a class="arow" href="#/t/${t.id}"><span class="tm">${t.time ? esc(fmtTime(t.time)) : 'TBD'}</span><span><b>${esc(t.name)}</b><small>${esc(t.venue.name)}, ${esc(t.venue.city)}, ${esc(t.venue.state)}</small></span></a>`).join('')
          : `<div class="loadwrap"><p class="muted">Nothing listed for this day yet. Know of one? <a href="#/post">Post a tournament</a> for free.</p></div>`}
      </div>`;
    }

    function paint() {
      const body = view === 'month' ? monthBody() : view === 'week' ? weekBody() : dayBody();
      document.getElementById('calWrap').innerHTML = `
        <div class="seg">
          <button data-v="month" class="${view === 'month' ? 'on' : ''}">Month</button>
          <button data-v="week" class="${view === 'week' ? 'on' : ''}">Week</button>
          <button data-v="day" class="${view === 'day' ? 'on' : ''}">Day</button>
        </div>
        ${body}
        ${agendaBody()}`;
      history.replaceState(null, '', '#/calendar?' + qs({ view, d: selected }));
      document.querySelectorAll('.seg button[data-v]').forEach(b => b.addEventListener('click', () => { view = b.dataset.v; paint(); }));
      const prevBtn = document.getElementById('calPrev'), nextBtn = document.getElementById('calNext');
      if (prevBtn) prevBtn.addEventListener('click', () => step(-1));
      if (nextBtn) nextBtn.addEventListener('click', () => step(1));
      document.querySelectorAll('.cday[data-d]').forEach(el => el.addEventListener('click', () => {
        selected = el.dataset.d; const [y, m] = selected.split('-').map(Number); curYear = y; curMonth = m - 1; paint();
      }));
    }

    function step(dir) {
      if (view === 'month') {
        curMonth += dir;
        if (curMonth < 0) { curMonth = 11; curYear--; }
        if (curMonth > 11) { curMonth = 0; curYear++; }
        selected = `${curYear}-${String(curMonth + 1).padStart(2, '0')}-01`;
      } else {
        const d = new Date(selected + 'T00:00:00');
        d.setDate(d.getDate() + dir * (view === 'week' ? 7 : 1));
        selected = isoOf(d);
        const [y, m] = selected.split('-').map(Number); curYear = y; curMonth = m - 1;
      }
      paint();
    }

    paint();
  };

  routes['/near'] = async () => {
    app.innerHTML = `<div class="pagehead"><h1>Tournaments Near Me</h1></div>
      <div class="loadwrap"><p class="muted">Allow location access, or use <a href="#/search">Find Tournaments</a> to search by state and city instead.</p>
      <button class="btn btn-out" id="locBtn">Use My Location</button></div>
      <div id="nearList" class="results"></div>`;
    document.getElementById('locBtn').addEventListener('click', () => {
      if (!navigator.geolocation) return alert('Location is not available in this browser.');
      navigator.geolocation.getCurrentPosition(async pos => {
        const { latitude, longitude } = pos.coords;
        const list = document.getElementById('nearList');
        list.innerHTML = loading('Finding nearby tournaments…');
        try {
          const data = await api('/api/tournaments?limit=5000');
          const R = 3958.8;
          const withDist = data.tournaments.filter(t => t.venue.lat != null && t.venue.lng != null).map(t => {
            const dLat = (t.venue.lat - latitude) * Math.PI / 180, dLng = (t.venue.lng - longitude) * Math.PI / 180;
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(latitude * Math.PI / 180) * Math.cos(t.venue.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
            return { t, dist: R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) };
          }).sort((a, b) => a.dist - b.dist).slice(0, 30);
          list.innerHTML = withDist.length ? withDist.map(({ t, dist }) => tournamentCard(t).replace('</h3>', `</h3><div class="dist">${dist.toFixed(1)} mi away</div>`)).join('')
            : '<div class="loadwrap"><p class="muted">No geocoded tournaments nearby yet.</p></div>';
        } catch (e) { list.innerHTML = errorBox(e.message); }
      }, () => alert('Could not get your location.'));
    });
  };

  function todayLocal() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // "I'm going" (same API and anonymous browser id as the tournament pages)
  function wireGoing(id) {
    const btn = document.getElementById('goingBtn'); if (!btn) return;
    let voter = ''; try { voter = localStorage.getItem('bat_voter') || ''; if (!voter) { voter = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/-/g, ''); localStorage.setItem('bat_voter', voter); } } catch {}
    let mine = false;
    const paint = n => { btn.textContent = (mine ? "✅ You're going" : "👍 I'm going") + (n ? ' · ' + n : ''); btn.classList.toggle('btn-green', mine); btn.classList.toggle('btn-out', !mine); };
    const call = body => fetch(`/api/tournaments/${id}/going`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(voter ? { 'X-Voter': voter } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(r => r.json());
    call().then(j => { mine = !!j.mine; paint(j.count); }).catch(() => {});
    btn.addEventListener('click', () => { if (!voter) return; btn.disabled = true; call({ going: !mine }).then(j => { if (j.error) { btn.textContent = j.error; return; } mine = !!j.mine; paint(j.count); }).catch(() => {}).finally(() => { btn.disabled = false; }); });
  }

  // Notes as text, with "Source: findtourneys.com" turned into a link to the event's page there (or its home page).
  // RackRadar listings link to the event's page there. Line breaks in the organizer's notes are kept.
  function notesHtml(t) {
    const url = /^https:\/\/www\.findtourneys\.com\//.test(t.sourceUrl || '') ? t.sourceUrl : 'https://www.findtourneys.com';
    const rr = /^https:\/\/rackradar\.com\/tournament\//.test(t.sourceUrl || '') ? t.sourceUrl : 'https://rackradar.com';
    void url; void rr;   // sources aren't shown: everything on the site is Billiard Action Time's
    const n = String(t.notes || '').replace(/\.?\s*Source:\s*[\w.-]+\.?/gi, '.').replace(/^\.\s*/, '').replace(/^\s*\.\s*$/gm, '').replace(/\n{2,}/g, '\n').replace(/\.\.+/g, '.').trim();
    return esc(n).replace(/\n/g, '<br>');
  }
  // The organizer's flyer: our uploaded copy, or the picture the listing source links to.
  const flyerImg = t => t.hasFlyer || /^https:\/\/[^\s"']+\.(jpe?g|png|webp)(\?|$)/i.test(t.flyerUrl || '')
    ? `<a href="/flyer/${t.id}" target="_blank"><img class="previewimg" src="/flyer/${t.id}" alt="Flyer for ${esc(t.name)}" loading="lazy"></a>` : '';

  routes['/t'] = async (params, id) => {
    app.innerHTML = loading('Loading tournament…');
    let t;
    try { t = await api('/api/tournaments/' + id); }
    catch (e) { app.innerHTML = errorBox('Tournament not found.'); return; }
    recordRecent(t);
    app.innerHTML = `
      <div class="crumbs"><a href="#/search">Find Tournaments</a> / ${esc(t.name)}</div>
      <div class="card">
        ${saveButtonHtml(t)}
        <div class="badges">${gameChip(t.game)}${t.verified ? '<span class="verified">✓ Verified</span>' : ''}</div>
        <h1 class="dtitle">${esc(t.name)}</h1>
        <table class="t"><tbody>
          <tr><th>Date</th><td>${esc(fmtDate(t.date))}${t.time ? ' at ' + esc(fmtTime(t.time)) : ''}</td></tr>
          <tr><th>Venue</th><td>${esc(t.venue.name)}<br>${esc([t.venue.address, t.venue.city, t.venue.state, t.venue.zip].filter(Boolean).join(', '))}</td></tr>
          ${t.entry != null ? `<tr><th>Entry Fee</th><td>${esc(money(t.entry))}</td></tr>` : ''}
          ${t.added ? `<tr><th>Added Money</th><td>${esc(money(t.added))}</td></tr>` : ''}
          ${t.race ? `<tr><th>Race</th><td>${esc(t.race)}</td></tr>` : ''}
          ${t.format ? `<tr><th>Format</th><td>${esc(t.format)}</td></tr>` : ''}
          ${t.tableSize ? `<tr><th>Table Size</th><td>${esc(t.tableSize)}</td></tr>` : ''}
          ${t.limit ? `<tr><th>Player/Team Limit</th><td>${esc(t.limit)}</td></tr>` : ''}
          ${t.director.name ? `<tr><th>Director</th><td>${esc(t.director.name)} ${t.director.phone ? '· ' + esc(t.director.phone) : ''} ${t.director.email ? '· ' + esc(t.director.email) : ''}</td></tr>` : ''}
        </tbody></table>
        ${flyerImg(t)}
        ${notesHtml(t) ? `<p>${notesHtml(t)}</p>` : ''}
        <div class="actbar">
          ${t.registrationUrl ? `<a class="btn btn-blue" href="${esc(t.registrationUrl)}" target="_blank" rel="noopener">Register</a>` : ''}
          ${t.website ? `<a class="btn btn-out" href="${esc(t.website)}" target="_blank" rel="noopener">Website</a>` : ''}
          ${t.pageUrl ? `<a class="btn btn-green" href="${esc(t.pageUrl)}#share">Share / Get Graphic</a>` : ''}
          <a class="btn btn-out" href="/t/${t.id}/event.ics" download>📅 Add to Calendar</a>
          ${t.date >= todayLocal() ? `<button type="button" class="btn btn-out" id="goingBtn">👍 I'm going</button>` : ''}
          <a class="btn btn-out" href="#/claim/${t.id}">Claim This Tournament</a>
          <a class="btn btn-out" href="#/report/${t.id}">Report a Problem</a>
        </div>
      </div>`;
    wireGoing(t.id);
  };

  routes['/venues'] = async () => {
    app.innerHTML = `<div class="pagehead"><h1>Venue Directory</h1><p class="muted">Want each room's weekly tournament nights? <a href="/pool-halls/">Browse pool halls by state →</a></p></div><div id="vlist" class="vgrid">${loading()}</div>`;
    try {
      const data = await api('/api/tournaments?limit=5000');
      const venues = new Map();
      for (const t of data.tournaments) {
        const v = t.venue;
        if (!venues.has(v.id)) venues.set(v.id, { ...v, count: 0 });
        venues.get(v.id).count++;
      }
      const list = [...venues.values()].sort((a, b) => a.name.localeCompare(b.name));
      document.getElementById('vlist').innerHTML = list.length ? list.map(v => `
        <a class="vcard" href="#/venue/${v.id}">
          <h3>${esc(v.name)}</h3>
          <p class="muted">${esc(v.city)}, ${esc(v.state)}</p>
          <p class="muted">${v.count} upcoming tournament${v.count === 1 ? '' : 's'}</p>
        </a>`).join('') : `<div class="loadwrap"><p class="muted">No venues yet.</p></div>`;
    } catch (e) { document.getElementById('vlist').innerHTML = errorBox(e.message); }
  };

  routes['/venue'] = async (params, id) => {
    app.innerHTML = loading('Loading venue…');
    try {
      const data = await api('/api/tournaments?limit=5000');
      const list = data.tournaments.filter(t => String(t.venue.id) === String(id));
      if (!list.length) { app.innerHTML = errorBox('Venue not found or has no upcoming tournaments.'); return; }
      const v = list[0].venue;
      app.innerHTML = `
        <div class="crumbs"><a href="#/venues">Venues</a> / ${esc(v.name)}</div>
        <div class="vhero card">
          <h1>${esc(v.name)}</h1>
          <p class="muted">${esc([v.address, v.city, v.state, v.zip].filter(Boolean).join(', '))}</p>
          ${v.phone ? `<p>${esc(v.phone)}</p>` : ''}
          ${v.website ? `<a class="btn btn-out" href="${esc(v.website)}" target="_blank" rel="noopener">Website</a>` : ''}
        </div>
        <h2>Upcoming Tournaments</h2>
        <div class="results">${list.map(tournamentCard).join('')}</div>`;
    } catch (e) { app.innerHTML = errorBox(e.message); }
  };

  // Post a Tournament (owner rule, Dec 2026): nobody posts tournaments on their own. This page only offers
  // to email the owner at billiardactiontime@gmail.com, with a ready-made email listing what to include.
  // The posting form, for the owner only: it sits at the bottom of the admin page. What the owner posts goes live right away.
  const postFormPage = async (target = app) => {
    target.innerHTML = `
      <p class="muted" style="margin:0 0 10px">Only you can post here. It goes live on the site right away.</p>
      <form class="card" id="postForm">
        <div class="fg"><label>Tournament Name *</label><input name="name" required maxlength="120"></div>
        <div class="two">
          <div class="fg"><label>Date *</label><input name="date" type="date" required></div>
          <div class="fg"><label>Time</label><input name="time" type="time"></div>
          <div class="fg"><label>Repeats</label><select name="repeat"><option value="0">One time only</option><option value="3">Every week for 4 weeks</option><option value="7">Every week for 8 weeks</option><option value="11">Every week for 12 weeks</option></select></div>
        </div>
        <div class="fg"><label>Game</label><select name="game">${GAMES.map(g => `<option>${esc(g)}</option>`).join('')}</select></div>
        <div class="two">
          <div class="fg"><label>Entry Fee ($)</label><input name="entry" type="number" min="0" step="1"></div>
          <div class="fg"><label>Added Money ($)</label><input name="added" type="number" min="0" step="1"></div>
        </div>
        <div class="fg"><label>Venue Name *</label><input name="venueName" required maxlength="120"></div>
        <div class="fg"><label>Address</label><input name="address" maxlength="120"></div>
        <div class="two">
          <div class="fg"><label>City *</label><input name="city" required maxlength="80"></div>
          <div class="fg"><label>State *</label>
            <select name="state" required id="postState"><option value="">Select a state</option></select>
          </div>
        </div>
        <div class="fg"><label>Zip</label><input name="zip" maxlength="10"></div>
        <div class="two">
          <div class="fg"><label>Table Size</label><select name="tableSize"><option value="">Not specified</option>${TABLE_SIZES.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
          <div class="fg"><label>Player/Team Limit</label><input name="limit" type="number" min="0" step="1"></div>
        </div>
        <div class="fg"><label>Race To</label><input name="race" maxlength="40" placeholder="e.g. Race to 9"></div>
        <div class="fg"><label>Format</label><input name="format" maxlength="60" placeholder="e.g. Double Elimination"></div>
        <div class="fg"><label>Director Name</label><input name="directorName" maxlength="80"></div>
        <div class="two">
          <div class="fg"><label>Director Phone</label><input name="directorPhone" maxlength="30"></div>
          <div class="fg"><label>Director Email</label><input name="directorEmail" type="email" maxlength="120"></div>
        </div>
        <div class="fg"><label>Registration URL</label><input name="registrationUrl" type="url"></div>
        <div class="fg"><label>Description / Rules</label><textarea name="notes" maxlength="1000" rows="4"></textarea></div>
        <div class="fg" id="flyerFg"><label>Flyer Photo (optional)</label>
          <div id="flyerPreviewWrap"></div>
          <input type="file" id="flyerFile" accept="image/png,image/jpeg,image/webp,image/gif">
          <p class="muted" style="font-size:12.5px;margin-top:4px">Shown on the tournament's page once approved. Max 2 MB.</p>
        </div>
        <div id="postMsg"></div>
        <button class="btn btn-blue" type="submit">Submit for Review</button>
      </form>`;
    let flyerDataUrl = null;
    function showFlyerPreview(url) {
      flyerDataUrl = url;
      const wrap = document.getElementById('flyerPreviewWrap');
      wrap.innerHTML = url ? `<img class="previewimg" src="${url}" alt="Flyer preview" style="display:block;margin-bottom:8px">` : '';
    }
    document.getElementById('flyerFile').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2_000_000) { alert('That image is over 2 MB. Choose a smaller photo.'); e.target.value = ''; return; }
      const r = new FileReader();
      r.onload = () => showFlyerPreview(r.result);
      r.readAsDataURL(file);
    });
    loadPlaces().then(places => {
      const sel = document.getElementById('postState');
      for (const s of places.states) sel.insertAdjacentHTML('beforeend', `<option value="${esc(s.code)}">${esc(s.name)}</option>`);
      applyScannedFlyer();
    }).catch(() => { applyScannedFlyer(); });

    function applyScannedFlyer() {
      const raw = sessionStorage.getItem('bat_scanned_flyer');
      if (!raw) return;
      sessionStorage.removeItem('bat_scanned_flyer');
      let f;
      try { f = JSON.parse(raw); } catch { return; }
      const form = document.getElementById('postForm');
      const set = (name, val) => { const el = form.elements[name]; if (el && val != null && val !== '') el.value = val; };
      set('name', f.name);
      set('date', f.date);
      set('time', f.time);
      if (f.game && GAMES.includes(f.game)) set('game', f.game);
      set('entry', f.entry);
      set('added', f.added);
      set('venueName', f.venue);
      set('address', f.address);
      set('city', f.city);
      if (f.state) set('state', f.state);
      set('zip', f.zip);
      set('race', f.race);
      set('format', f.format);
      if (f.tableSize && TABLE_SIZES.includes(f.tableSize)) set('tableSize', f.tableSize);
      set('limit', f.limit);
      set('directorName', f.directorName);
      set('directorPhone', f.directorPhone);
      set('notes', f.notes);
      const img = sessionStorage.getItem('bat_scanned_flyer_image');
      if (img) { sessionStorage.removeItem('bat_scanned_flyer_image'); showFlyerPreview(img); }
      const banner = document.createElement('div');
      banner.className = 'loadwrap';
      banner.innerHTML = '<p class="muted">✓ Filled in from your scanned flyer. Review everything below before submitting.</p>';
      form.prepend(banner);
    }

    document.getElementById('postForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = {
        name: f.get('name'), date: f.get('date'), time: f.get('time') || null, game: f.get('game'),
        entry: f.get('entry') || null, added: f.get('added') || null, notes: f.get('notes') || null,
        race: f.get('race') || null, format: f.get('format') || null,
        tableSize: f.get('tableSize') || null, limit: f.get('limit') || null,
        registrationUrl: f.get('registrationUrl') || null,
        director: { name: f.get('directorName') || null, phone: f.get('directorPhone') || null, email: f.get('directorEmail') || null },
        venue: { name: f.get('venueName'), address: f.get('address') || null, city: f.get('city'), state: f.get('state'), zip: f.get('zip') || null },
        flyer: flyerDataUrl || null,
        repeatWeeks: Number(f.get('repeat')) || 0
      };
      const msg = document.getElementById('postMsg');
      msg.innerHTML = loading('Submitting…');
      try {
        const res = await api('/api/tournaments', { method: 'POST', body, headers: { Authorization: 'Bearer ' + adminToken() } });
        recordSubmission({ id: res.id, name: body.name, date: body.date, venue: body.venue, status: res.status, submittedAt: new Date().toISOString() });
        msg.innerHTML = `<div class="loadwrap"><p class="muted">✓ Posted${res.count > 1 ? ` ${res.count} weekly dates` : ''}! ${res.count > 1 ? "They're" : "It's"} live on the site now. <a href="#/t/${res.id}">View it</a>.</p></div>`;
        e.target.reset();
        showFlyerPreview(null);
      } catch (err) { msg.innerHTML = errorBox(err.message); }
    });
  };

  routes['/post'] = async () => {
    const to = 'billiardactiontime@gmail.com';
    const subject = 'Please post my tournament';
    const body = ['Hi Billiard Action Time,', '', 'Please post this tournament:', '',
      'Tournament name:', 'Date(s) and start time:', 'Weekly? (yes/no):', 'Pool hall name:', 'Address (street, city, state):',
      'Game (8-ball, 9-ball, 10-ball...):', 'Entry fee:', 'Added money:', 'Race / format / handicap:', 'Contact name and phone:', '',
      'I attached the flyer (if there is one).', '', 'Thanks!'].join('\n');
    const mailto = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    app.innerHTML = `
      <div class="pagehead"><h1>Post a Tournament</h1><p class="muted">Want your tournament on Billiard Action Time? Email it to us and we'll post it for you. It's free.</p></div>
      <div class="card" style="padding:20px 22px;line-height:1.6;max-width:640px;text-align:center">
        <div style="font-size:48px;line-height:1">📧</div>
        <h2 style="margin:8px 0 6px">Email us your tournament</h2>
        <p style="margin:0 0 14px">Send the details (and the flyer, if you have one) to<br><a href="${mailto}" style="font-size:1.15em;font-weight:800;word-break:break-all">${to}</a></p>
        <div class="actbar" style="justify-content:center;flex-wrap:wrap">
          <a class="btn btn-green" href="${mailto}">📧 Email Us Your Tournament</a>
          <button type="button" class="btn btn-out" id="copyPostEmail">Copy Email Address</button>
        </div>
        <p class="muted" id="copyPostMsg" style="min-height:1.2em;margin:8px 0 0"></p>
      </div>
      <div class="card" style="padding:16px 22px;line-height:1.6;max-width:640px;margin-top:16px">
        <h2 style="margin-top:0">What to include</h2>
        <ul style="margin:0;padding-left:20px">
          <li>Tournament name, date and start time (and if it's every week)</li>
          <li>Pool hall name and address</li>
          <li>Game, entry fee, added money and format</li>
          <li>A contact name and phone number</li>
          <li>A photo of the flyer, if there is one</li>
        </ul>
        <p class="muted" style="margin:10px 0 0">The button above opens an email with all of this ready to fill in.</p>
      </div>`;
    document.getElementById('copyPostEmail').addEventListener('click', async () => {
      const m = document.getElementById('copyPostMsg');
      try { await navigator.clipboard.writeText(to); m.textContent = '✓ Copied ' + to; } catch { window.prompt('Copy this email address:', to); }
    });
  };

  // The flyer scanner page was retired (Dec 2026): old links open the post form.
  routes['/scan'] = async () => { location.replace('/post'); };

  routes['/claim'] = async (params, id) => {
    app.innerHTML = `<div class="pagehead"><h1>Claim This Tournament</h1></div>
      <form class="card" id="claimForm">
        <div class="fg"><label>Your Name</label><input name="name" maxlength="80"></div>
        <div class="fg"><label>Email *</label><input name="email" type="email" required></div>
        <div id="claimMsg"></div>
        <button class="btn btn-blue" type="submit">Submit Claim</button>
      </form>`;
    document.getElementById('claimForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const msg = document.getElementById('claimMsg');
      try {
        await api('/api/claims', { method: 'POST', body: { tournamentId: Number(id), name: f.get('name'), email: f.get('email') } });
        recordClaim({ tournamentId: Number(id), name: f.get('name'), email: f.get('email'), at: new Date().toISOString() });
        msg.innerHTML = `<div class="loadwrap"><p class="muted">✓ Claim submitted. We'll follow up by email.</p></div>`;
        e.target.reset();
      } catch (err) { msg.innerHTML = errorBox(err.message); }
    });
  };

  routes['/report'] = async (params, id) => {
    app.innerHTML = `<div class="pagehead"><h1>Report a Problem</h1></div>
      <form class="card" id="reportForm">
        <div class="fg"><label>What's wrong? *</label><textarea name="message" required maxlength="1000" rows="4"></textarea></div>
        <div id="reportMsg"></div>
        <button class="btn btn-blue" type="submit">Submit Report</button>
      </form>`;
    document.getElementById('reportForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const msg = document.getElementById('reportMsg');
      try {
        await api('/api/reports', { method: 'POST', body: { tournamentId: Number(id), message: f.get('message') } });
        msg.innerHTML = `<div class="loadwrap"><p class="muted">✓ Thanks, we'll take a look.</p></div>`;
        e.target.reset();
      } catch (err) { msg.innerHTML = errorBox(err.message); }
    });
  };

  routes['/alerts'] = routes['/newsletter'] = async () => {
    app.innerHTML = `
      <div class="nl-band">
        <h1>Get Tournament Alerts</h1>
        <p>One short email a day: a pool tip or new article, plus the best tournaments near you. Free, unsubscribe any time.</p>
        <form class="nl-form" id="nlForm">
          <input name="email" type="email" required placeholder="you@example.com">
          <button class="btn btn-blue" type="submit">Subscribe</button>
        </form>
        <div id="nlMsg"></div>
      </div>`;
    document.getElementById('nlForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const msg = document.getElementById('nlMsg');
      try {
        await api('/api/subscribe', { method: 'POST', body: { email: f.get('email') } });
        recordAlert(f.get('email'));
        msg.innerHTML = `<p>✓ You're subscribed!</p>`;
        e.target.reset();
      } catch (err) { msg.innerHTML = `<p>⚠ ${esc(err.message)}</p>`; }
    });
  };

  // Admin: home mailing addresses for The Weekly Rack printed newsletter (signups from /mail-club).
  async function mailAdmin() {
    const msg = t => { const el = document.getElementById('maMsg'); if (el) el.textContent = t; };
    const box = document.getElementById('maList'), count = document.getElementById('maCount');
    let list = [];
    const label = a => [a.name, a.street + (a.street2 ? ', ' + a.street2 : ''), `${a.city}, ${a.state} ${a.zip}`].join('\n');
    const show = () => {
      count.textContent = list.length;
      box.innerHTML = list.length ? `<table class="t"><thead><tr><th>Name &amp; address</th><th>Email</th><th>Added</th><th></th></tr></thead><tbody>${list.map(a =>
        `<tr><td>${esc(label(a)).replace(/\n/g, '<br>')}</td><td>${esc(a.email || '')}</td><td>${esc((a.createdAt || '').slice(0, 10))}</td><td><button class="btn btn-out btn-sm" data-ma-remove="${a.id}">Remove</button></td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">No addresses yet. Share the signup page: billiardactiontime.com/mail-club</p>';
    };
    try { list = (await api('/api/admin/mail-addresses')).addresses; show(); }
    catch (e) { box.textContent = 'Could not load addresses: ' + e.message; return; }
    document.getElementById('maCopy').addEventListener('click', async () => {
      if (!list.length) return msg('No addresses yet.');
      const text = list.map(label).join('\n\n');
      try { await navigator.clipboard.writeText(text); msg(`✓ Copied ${list.length} addresses, ready to paste into labels.`); }
      catch { window.prompt('Copy this:', text); }
    });
    document.getElementById('maCsv').addEventListener('click', () => {
      if (!list.length) return msg('No addresses yet.');
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = 'name,street,street2,city,state,zip,email,signed_up\n' + list.map(a => [a.name, a.street, a.street2, a.city, a.state, a.zip, a.email, a.createdAt].map(q).join(',')).join('\n') + '\n';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `mailing-addresses-${localIso(new Date())}.csv`; document.body.appendChild(a); a.click(); a.remove();
      msg(`✓ Downloaded ${list.length} addresses.`);
    });
    box.addEventListener('click', async e => {
      const id = e.target.getAttribute && e.target.getAttribute('data-ma-remove');
      if (!id) return;
      const a = list.find(x => String(x.id) === id);
      if (!confirm(`Remove ${a ? a.name : 'this address'} from the mailing list?`)) return;
      try { await api('/api/admin/mail-addresses/remove', { method: 'POST', body: { id: Number(id) } }); list = list.filter(x => String(x.id) !== id); show(); msg('✓ Removed ' + (a ? a.name : 'address')); }
      catch (err) { msg('⚠ ' + err.message); }
    });
  }

  // Admin: phone numbers from the in-person sign-up page (/signup), counted separately from email.
  async function phoneAdmin() {
    const msg = t => { const el = document.getElementById('phMsg'); if (el) el.textContent = t; };
    const box = document.getElementById('phList'), count = document.getElementById('phCount');
    if (!box) return;
    const fmt = d => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
    let list = [];
    const show = () => {
      count.textContent = list.length;
      box.innerHTML = list.length ? `<table class="t"><thead><tr><th>Phone</th><th>Name</th><th>Email</th><th>Added</th><th></th></tr></thead><tbody>${list.map(x =>
        `<tr><td>${esc(fmt(x.phone))}</td><td>${esc(x.name || '')}</td><td>${esc(x.email || '')}</td><td>${esc((x.createdAt || '').slice(0, 10))}</td><td><button class="btn btn-out btn-sm" data-ph-remove="${x.id}">Remove</button></td></tr>`).join('')}</tbody></table>`
        : '<p class="muted">No phone numbers yet. They come from billiardactiontime.com/signup</p>';
    };
    try { list = (await api('/api/admin/phones')).phones; show(); }
    catch (e) { box.textContent = 'Could not load phone numbers: ' + e.message; return; }
    document.getElementById('phCopy').addEventListener('click', async () => {
      if (!list.length) return msg('No phone numbers yet.');
      const text = list.map(x => fmt(x.phone)).join('\n');
      try { await navigator.clipboard.writeText(text); msg(`✓ Copied ${list.length} numbers.`); }
      catch { window.prompt('Copy this:', text); }
    });
    document.getElementById('phCsv').addEventListener('click', () => {
      if (!list.length) return msg('No phone numbers yet.');
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = 'phone,name,email,signed_up\n' + list.map(x => [fmt(x.phone), x.name, x.email, x.createdAt].map(q).join(',')).join('\n') + '\n';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `phone-numbers-${localIso(new Date())}.csv`; document.body.appendChild(a); a.click(); a.remove();
      msg(`✓ Downloaded ${list.length} numbers.`);
    });
    box.addEventListener('click', async e => {
      const id = e.target.getAttribute && e.target.getAttribute('data-ph-remove');
      if (!id) return;
      const x = list.find(r => String(r.id) === id);
      if (!confirm(`Remove ${x ? fmt(x.phone) : 'this number'} from the list?`)) return;
      try { await api('/api/admin/phones/remove', { method: 'POST', body: { id: Number(id) } }); list = list.filter(r => String(r.id) !== id); show(); msg('✓ Removed ' + (x ? fmt(x.phone) : 'number')); }
      catch (err) { msg('⚠ ' + err.message); }
    });
  }

  // Admin: the free 30-Day Practice Program. New subscribers are emailed a one-time link automatically; the owner
  // makes one-time links for people already on the list and sends them personally.
  // Admin: 2026 Year in Review store. Banner and email clicks, email opens, and every order request (email and
  // address are saved when the buyer presses the checkout button, paid or not).
  async function yirAdmin() {
    const box = document.getElementById('yirBox'); if (!box) return;
    let d; try { d = await api('/api/admin/yir'); } catch (e) { box.innerHTML = '<p class="muted">Year in Review stats unavailable.</p>'; return; }
    const when = t => t ? new Date(t.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? '' : 'Z')).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    const row = (l, v) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.clicks}</td><td style="text-align:right">${v.people}</td></tr>`;
    const clickTable = c => `<table class="t"><thead><tr><th></th><th style="text-align:right">Clicks</th><th style="text-align:right">People</th></tr></thead><tbody>${row('Today', c.today)}${row('Last 7 days', c.week)}${row('Last 30 days', c.month)}${row('All time', c.allTime)}</tbody></table>`;
    const st = d.stats;
    const addr = o => [o.line1, o.line2, `${o.city}, ${o.state} ${o.zip}`].filter(Boolean).join(', ');
    const status = o => o.paidAt ? `✅ Paid $${(o.amount / 100).toFixed(2)}${o.promo ? ' (launch deal)' : ''} ${when(o.paidAt)} · ${o.downloads} download${o.downloads === 1 ? '' : 's'}${o.emailedAt ? ' · emailed' : o.emailError ? ' · email failed' : ' · email waiting'}` : o.checkoutAt ? '🟡 Went to payment, not paid' : '⚪ Saved, not paid';
    box.innerHTML = `<h2 style="margin-top:0">📘 2026 Year in Review <span class="muted" style="font-size:.7em;font-weight:400">$19.99 PDF · <a href="/year-in-review" target="_blank" rel="noopener">sales page</a></span></h2>
      <p style="margin:0 0 10px">${d.ready ? '🟢 Payments are on (Stripe connected).' : '🟠 Payments are off until the Stripe key is added in Railway. Buyers can still reserve a copy, and their email and address are saved.'} ${d.pdfReady ? '🟢 PDF ready.' : '🟠 PDF key missing.'} ${d.emailOn ? '🟢 Emails on.' : '🟠 Email service not connected: buyers get their link on the thank-you page.'}</p>
      ${st.deal ? `<p style="margin:0 0 10px">🔥 Launch deal ($${st.deal.price.toFixed(2)}, first ${st.deal.limit} buyers, ends ${esc(st.deal.ends)}): <b>${st.deal.limit - st.deal.left} sold, ${st.deal.left} left</b>${st.deal.open ? '' : ' · closed'}</p>` : ''}
      <div class="stats">
        <div class="stat"><strong>${st.paid}</strong><span>Sold</span></div>
        <div class="stat"><strong>$${st.revenue.toFixed(2)}</strong><span>Sales</span></div>
        <div class="stat"><strong>${st.requests}</strong><span>Order requests saved</span></div>
        <div class="stat"><strong>${d.salesViews.views}</strong><span>Store page views</span></div>
      </div>
      <h3 style="margin:14px 0 6px">Banner clicks: home page <span class="muted" style="font-size:.75em;font-weight:400">the banner on billiardactiontime.com's front page, above Shot Line</span></h3>${clickTable(d.bannerHome)}
      <h3 style="margin:14px 0 6px">Banner clicks: every other page</h3>${clickTable(d.bannerOther)}
      <h3 style="margin:14px 0 6px">Banner clicks: all pages together</h3>${clickTable(d.banner)}
      ${d.banner.byPage.length ? `<details style="margin:6px 0"><summary>Clicks by page</summary><table class="t"><tbody>${d.banner.byPage.map(r => `<tr><td style="word-break:break-all">${esc(r.page === '/' ? 'Home page' : r.page)}</td><td style="text-align:right">${r.clicks}</td></tr>`).join('')}</tbody></table></details>` : ''}
      <h3 style="margin:14px 0 6px">Pop-up</h3>
      <table class="t"><thead><tr><th></th><th style="text-align:right">Shown</th><th style="text-align:right">Clicked</th><th style="text-align:right">Closed</th><th style="text-align:right">Click rate</th></tr></thead><tbody>
        ${[['Today', 'today'], ['Last 7 days', 'week'], ['Last 30 days', 'month'], ['All time', 'allTime']].map(([l, k]) => { const s = d.popup.shown[k].clicks, c = d.popup.clicked[k].clicks; return `<tr><td><b>${l}</b></td><td style="text-align:right">${s}</td><td style="text-align:right">${c}</td><td style="text-align:right">${d.popup.closed[k].clicks}</td><td style="text-align:right">${s ? Math.round(c * 100 / s) + '%' : '–'}</td></tr>`; }).join('')}
      </tbody></table>
      <h3 style="margin:14px 0 6px">Social link clicks <span class="muted" style="font-size:.75em;font-weight:400">billiardactiontime.com/yir links in your posts and bios</span></h3>${clickTable(d.social)}
      ${d.social.byPage.length ? `<table class="t"><thead><tr><th>Platform</th><th style="text-align:right">Clicks</th></tr></thead><tbody>${d.social.byPage.map(r => `<tr><td>${esc(r.page)}</td><td style="text-align:right">${r.clicks}</td></tr>`).join('')}</tbody></table>` : ''}
      <h3 style="margin:14px 0 6px">Email box clicks</h3>${clickTable(d.email)}
      ${d.email.byPage.length ? `<details style="margin:6px 0"><summary>Clicks by email</summary><table class="t"><tbody>${d.email.byPage.map(r => `<tr><td>${esc(r.page)}</td><td style="text-align:right">${r.clicks}</td></tr>`).join('')}</tbody></table></details>` : ''}
      <h3 style="margin:14px 0 6px">Email opens</h3>
      ${d.opens.length ? `<table class="t"><thead><tr><th>Email</th><th>Sent</th><th style="text-align:right">Opens</th><th style="text-align:right">People (about)</th></tr></thead><tbody>${d.opens.map(o => `<tr><td>${esc(o.kind)}</td><td>${esc(o.sent || '')}</td><td style="text-align:right">${o.opens}</td><td style="text-align:right">${o.people}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No opens counted yet. Opens start counting with the next email sent.</p>'}
      <p class="muted" style="font-size:.85em;margin:4px 0 0">Opens are a rough count: some mail apps block pictures (not counted) and some open every email automatically (counted).</p>
      <h3 style="margin:14px 0 6px">Order requests <span class="muted" style="font-size:.75em;font-weight:400">${st.people} people · saved even if they don't pay</span></h3>
      ${d.orders.length ? `<p><button class="btn btn-out btn-sm" id="yirCsv">⬇ Download all (CSV)</button></p><div style="overflow-x:auto"><table class="t"><thead><tr><th>#</th><th>Saved</th><th>Name</th><th>Email</th><th>Address</th><th>Status</th></tr></thead><tbody>${d.orders.map(o => `<tr><td>${o.id}</td><td style="white-space:nowrap">${esc(when(o.createdAt))}</td><td>${esc(o.name)}</td><td>${esc(o.email)}</td><td>${esc(addr(o))}</td><td>${esc(status(o))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No order requests yet.</p>'}`;
    const csv = document.getElementById('yirCsv');
    if (csv) csv.onclick = () => {
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['Order', 'Saved', 'Name', 'Email', 'Street', 'Apt', 'City', 'State', 'ZIP', 'Paid', 'Amount', 'Downloads'].map(q).join(',')]
        .concat(d.orders.map(o => [o.id, o.createdAt, o.name, o.email, o.line1, o.line2, o.city, o.state, o.zip, o.paidAt || '', o.amount ? (o.amount / 100).toFixed(2) : '', o.downloads].map(q).join(',')));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
      a.download = `year-in-review-orders-${localIso(new Date())}.csv`; document.body.appendChild(a); a.click(); a.remove();
    };
  }
  // Admin: how many times each page of the site was looked at (real visitors, last 30 days).
  // Admin: home page fan vote. Totals and every vote with its date and time, at the very bottom of the page.
  async function pollAdmin() {
    const app = document.getElementById('app'); if (!app || document.getElementById('pollBox')) return;
    app.insertAdjacentHTML('beforeend', '<section class="card" id="pollBox" style="padding:14px 16px;margin:16px 0"><p class="muted" style="margin:0">Loading fan vote…</p></section>');
    const box = document.getElementById('pollBox');
    let d; try { d = await api('/api/admin/polls'); } catch { box.innerHTML = '<p class="muted">Fan vote unavailable.</p>'; return; }
    const NAMES = { efren: 'Efren Reyes', filler: 'Joshua Filler' };
    const when = at => { const t = new Date(String(at).replace(' ', 'T') + 'Z'); return isNaN(t) ? esc(at) : t.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
    box.innerHTML = d.polls.map(pl => {
      const pct = c => pl.total ? Math.round(100 * pl.counts[c] / pl.total) : 0;
      return `<h2 style="margin-top:0">🗳️ Fan Vote <span class="muted" style="font-size:.7em;font-weight:400">${esc(pl.question)}</span></h2>
      <div class="stats">${Object.keys(pl.counts).map(c => `<div class="stat"><strong>${pl.counts[c]}</strong><span>${esc(NAMES[c] || c)} (${pct(c)}%)</span></div>`).join('')}<div class="stat"><strong>${pl.total}</strong><span>Total votes</span></div></div>
      ${pl.votes.length ? `<h3 style="margin:14px 0 6px">Every vote, newest first</h3><div style="max-height:420px;overflow:auto"><table class="t"><thead><tr><th>Date and time</th><th>Voted for</th></tr></thead><tbody>${pl.votes.map(v => `<tr><td>${when(v.at)}</td><td>${esc(NAMES[v.choice] || v.choice)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No votes yet.</p>'}
      <p class="muted" style="font-size:.85em;margin:8px 0 0">One vote per person. Times are in your phone's time zone.</p>`;
    }).join('');
  }
  async function pageViewsAdmin() {
    const box = document.getElementById('pvAllBox'); if (!box) return;
    let d; try { d = await api('/api/admin/page-views'); } catch { box.innerHTML = '<p class="muted">Page views unavailable.</p>'; return; }
    const name = pg => pg === '/' ? 'Home page' : pg;
    const draw = filter => {
      const rows = d.pages.filter(r => !filter || r.page.toLowerCase().includes(filter));
      box.querySelector('[data-pv-rows]').innerHTML = rows.map(r => `<tr><td style="word-break:break-all"><a href="${esc(r.page)}" target="_blank" rel="noopener">${esc(name(r.page))}</a></td><td style="text-align:right">${r.today}</td><td style="text-align:right">${r.week}</td><td style="text-align:right"><b>${r.views}</b></td><td style="text-align:right">${r.visitors}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No pages match.</td></tr>';
    };
    box.innerHTML = `<h2 style="margin-top:0">👀 Views of every page <span class="muted" style="font-size:.7em;font-weight:400">real visitors, last 30 days${d.since ? ', counting since ' + esc(d.since) : ''} · ${d.pages.length} pages</span></h2>
      <input type="search" placeholder="Filter pages, e.g. /guides or year-in-review" aria-label="Filter pages" data-pv-filter style="width:100%;max-width:420px;padding:8px 10px;font-size:16px;margin:0 0 8px">
      <div style="overflow-x:auto;max-height:520px;overflow-y:auto"><table class="t"><thead><tr><th>Page</th><th style="text-align:right">Today</th><th style="text-align:right">7 days</th><th style="text-align:right">30 days</th><th style="text-align:right">Visitors</th></tr></thead><tbody data-pv-rows></tbody></table></div>
      <p class="muted" style="font-size:.85em;margin:6px 0 0">Every time a page is opened counts as a view. Bots are ignored.</p>`;
    box.querySelector('[data-pv-filter]').addEventListener('input', e => draw(e.target.value.trim().toLowerCase()));
    draw('');
  }
  async function practiceAdmin() {
    const box = document.getElementById('ppBox'); if (!box) return;
    const when = t => t ? new Date(t.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? '' : 'Z')).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    const SUBJ = 'Your free 30-Day Pool Practice Program 🎱';
    const body = u => `Hi!\n\nThanks for being on the Billiard Action Time list. Here's a gift: our 30-Day Pool Practice Program, 30 days of drills with table diagrams, a test every week to track your progress, and a certificate when you finish.\n\nDownload it here:\n${u}\n\nIMPORTANT: this is a ONE-TIME download link. It works once, so save the PDF to your phone or computer as soon as it opens.\n\nSee you on the table,\nThe Billiard Action Time team\nhttps://billiardactiontime.com`;
    const mailto = (email, u) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(SUBJ)}&body=${encodeURIComponent(body(u))}`;
    const status = l => l.downloadedAt ? `✅ Downloaded ${when(l.downloadedAt)}${l.blocked ? ` · tried again ${l.blocked}×` : ''}` : l.source === 'owner' ? '⏳ Not downloaded yet' : l.emailedAt ? `📧 Emailed ${when(l.emailedAt)}` : l.emailError ? '⚠ Email failed' : '⏳ Email waiting';
    let made = [];
    const draw = d => {
      const st = d.stats || {};
      box.innerHTML = `
        <p class="muted" style="margin-top:0">Everyone who signs up gets an email right away with a <b>one-time</b> download link. Each link downloads the PDF once (a second try in the first 10 minutes still works, for phones that cut a download off). Every download is logged below.</p>
        <p style="margin:6px 0">${d.emailOn ? '✅ Automatic email is on.' : '⚠ <b>Automatic email is off</b> until the email service is connected. Sign-ups still get a link; it sends as soon as email is on.'} ${d.pdfReady ? '✅ PDF ready.' : '⚠ PDF key missing.'}</p>
        <div class="stats"><div class="stat"><strong>${st.links || 0}</strong><span>Links made</span></div><div class="stat"><strong>${st.emailed || 0}</strong><span>Emailed</span></div><div class="stat"><strong>${st.downloaded || 0}</strong><span>Downloaded</span></div><div class="stat"><strong>${st.blocked || 0}</strong><span>Used-link tries</span></div></div>
        <h3 style="margin:14px 0 6px">Send it to people already on the list</h3>
        <p class="muted" style="margin:0 0 8px">Makes one link for each subscriber who doesn't have one yet. Then tap <b>✉️ Write email</b> on each row: your email app opens with their link and a ready message (it says the link is a one-time download).</p>
        <div class="actbar" style="flex-wrap:wrap"><button class="btn btn-blue btn-sm" id="ppMake">Make links for current subscribers</button><button class="btn btn-out btn-sm" id="ppCsv">Download links (CSV)</button><span id="ppMsg" class="muted"></span></div>
        ${made.length ? `<p style="margin:8px 0"><b>${made.length} new links:</b></p>` : ''}
        <div style="max-height:520px;overflow:auto"><table class="t"><thead><tr><th>Email</th><th>From</th><th>Status</th><th></th></tr></thead><tbody>
        ${(d.links || []).map(l => `<tr><td>${esc(l.email)}</td><td>${l.source === 'owner' ? 'You' : 'Sign-up'}</td><td>${esc(status(l))}</td><td style="white-space:nowrap">${l.source === 'owner' && !l.downloadedAt ? `<a class="btn btn-green btn-sm" href="${esc(mailto(l.email, l.url))}">✉️ Write email</a> ` : ''}<button class="btn btn-out btn-sm" data-pp-copy="${esc(l.url)}">Copy link</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No links yet.</td></tr>'}
        </tbody></table></div>`;
      const msg = t => { const el = document.getElementById('ppMsg'); if (el) el.textContent = t; };
      document.getElementById('ppMake').addEventListener('click', async () => {
        if (!confirm('Make a one-time link for every subscriber who doesn\u2019t have one yet?')) return;
        try { made = (await api('/api/admin/practice-links/owner', { method: 'POST', body: {} })).made; load(made.length ? `✓ Made ${made.length} links.` : 'Everyone already has a link.'); }
        catch (e) { msg('⚠ ' + e.message); }
      });
      document.getElementById('ppCsv').addEventListener('click', () => {
        const rows = [['email', 'from', 'link', 'downloaded']].concat((d.links || []).map(l => [l.email, l.source === 'owner' ? 'you' : 'sign-up', l.url, l.downloadedAt || '']));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }));
        a.download = `practice-program-links-${localIso(new Date())}.csv`; document.body.appendChild(a); a.click(); a.remove();
      });
      box.querySelectorAll('[data-pp-copy]').forEach(b => b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.ppCopy); msg('✓ Link copied.'); } catch { window.prompt('Copy this:', b.dataset.ppCopy); }
      }));
    };
    const load = async note => {
      try { draw(await api('/api/admin/practice-links')); if (note) { const el = document.getElementById('ppMsg'); if (el) el.textContent = note; } }
      catch (e) { box.innerHTML = `<p class="muted">Could not load: ${esc(e.message)}</p>`; }
    };
    load();
  }

  // Admin: the weekly email (built by the server from the listings) plus the subscriber list.
  async function newsletterAdmin() {
    const msg = t => { const el = document.getElementById('nlMsg'); if (el) el.textContent = t; };
    let nl = null, subs = null;
    const loadSubs = async () => (subs = subs || (await api('/api/admin/subscribers')).subscribers);
    try {
      nl = await api('/api/admin/newsletter');
      document.getElementById('nlSubj').textContent = nl.subject;
      document.getElementById('nlPreview').innerHTML = nl.html;
    } catch (e) { document.getElementById('nlPreview').textContent = 'Could not build the email: ' + e.message; }
    const copyText = async (text, done) => {
      try { await navigator.clipboard.writeText(text); msg(done); }
      catch { window.prompt('Copy this:', text); }
    };
    document.getElementById('nlEmails').addEventListener('click', async () => {
      try { const list = await loadSubs(); if (!list.length) return msg('No subscribers yet.'); await copyText(list.map(s => s.email).join(', '), `✓ Copied ${list.length} emails. Paste them into BCC.`); }
      catch (e) { msg('⚠ ' + e.message); }
    });
    document.getElementById('nlCsv').addEventListener('click', async () => {
      try {
        const list = await loadSubs();
        const csv = 'email,signed_up\n' + list.map(s => `${s.email},${s.createdAt}`).join('\n') + '\n';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = `subscribers-${localIso(new Date())}.csv`; document.body.appendChild(a); a.click(); a.remove();
        msg(`✓ Downloaded ${list.length} subscribers.`);
      } catch (e) { msg('⚠ ' + e.message); }
    });
    document.getElementById('nlSubject').addEventListener('click', () => nl && copyText(nl.subject, '✓ Subject copied.'));
    document.getElementById('nlCopy').addEventListener('click', async () => {
      if (!nl) return;
      try {   // rich copy keeps the formatting and links when pasted into Gmail
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([nl.html], { type: 'text/html' }), 'text/plain': new Blob([nl.text], { type: 'text/plain' }) })]);
        msg('✓ Email copied. Paste it into the message body.');
      } catch {
        const box = document.getElementById('nlPreview'), r = document.createRange();
        r.selectNodeContents(box); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
        msg(document.execCommand('copy') ? '✓ Email copied. Paste it into the message body.' : 'Select the email below and copy it (Ctrl/Cmd+C).');
        sel.removeAllRanges();
      }
    });
    document.getElementById('nlRemove').addEventListener('submit', async e => {
      e.preventDefault();
      const email = new FormData(e.target).get('email');
      try { await api('/api/admin/subscribers/remove', { method: 'POST', body: { email } }); subs = null; e.target.reset(); const c = document.getElementById('nlCount'); c.textContent = Math.max(0, Number(c.textContent) - 1); msg('✓ Removed ' + email); }
      catch (err) { msg('⚠ ' + err.message); }
    });
  }

  // Admin: automation activity log (server enforces admin; see /api/admin/activity)
  async function adminActivity() {
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.appendChild(robots); }
    robots.content = 'noindex,nofollow';
    if (!adminToken()) { location.hash = '#/admin'; return; }
    app.innerHTML = '<div class="loadwrap"><p class="muted">Loading activity…</p></div>';
    let d;
    try { d = await api('/api/admin/activity'); }
    catch { localStorage.removeItem('bat_admin_token'); location.hash = '#/admin'; return; }
    const tm = iso => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Detroit', hour: 'numeric', minute: '2-digit' });
    const dayName = day => { const [y, m, dd] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); };
    const links = e => e.links.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">link ${i + 1}</a>`).join(' · ');
    const entry = e => `<li style="margin:0 0 10px"><small class="muted">${esc(tm(e.time))} · ${esc(e.type.replace('_', ' '))}${e.routine ? ' · ' + esc(e.routine) : ''}${e.status === 'failed' ? ' · <b style="color:#b00020">FAILED</b>' : ''}</small><br>${esc(e.summary)}${e.links.length ? '<br>' + links(e) : ''}</li>`;
    const box = (title, list, empty) => `<section class="card" style="padding:14px 18px;margin:0 0 16px"><h2 style="margin:0 0 8px;font-size:20px">${title}</h2>${list.length ? `<ul style="list-style:none;padding:0;margin:0">${list.map(e => `<li style="margin:0 0 10px"><small class="muted">${esc(dayName(e.day))} ${esc(tm(e.time))}</small><br>${esc(e.summary)}${e.links.length ? '<br>' + links(e) : ''}</li>`).join('')}</ul>` : `<p class="muted" style="margin:0">${empty}</p>`}</section>`;
    app.innerHTML = `
      <div class="pagehead"><h1>Automation Activity</h1><a class="btn btn-out btn-sm" href="#/admin">← Admin</a></div>
      ${box('💡 Suggestions for you', d.suggestions, 'No suggestions yet.')}
      ${box('⚠️ Problems', d.problems, 'No recent problems.')}
      ${d.days.length ? d.days.map(day => `<section class="card" style="padding:14px 18px;margin:0 0 16px"><h2 style="margin:0;font-size:20px">${esc(dayName(day.day))}</h2><p class="muted" style="margin:4px 0 12px">${esc(day.summary)}</p><ul style="list-style:none;padding:0;margin:0">${day.entries.map(entry).join('')}</ul></section>`).join('') : '<p class="muted">No activity logged yet.</p>'}
      <p class="muted"><small>Times shown in Detroit time. ${d.total} entries total.</small></p>`;
  }

  routes['/admin'] = async (params, sub) => {
    if (sub === 'activity') return adminActivity();
    if (!adminToken()) {
      app.innerHTML = `
        <div class="pagehead"><h1>Admin Login</h1></div>
        <form class="card" id="loginForm" style="max-width:420px">
          <div class="fg"><label>Admin Token</label><input name="token" type="password" required></div>
          <div id="loginMsg"></div>
          <button class="btn btn-blue" type="submit">Log In</button>
        </form>`;
      document.getElementById('loginForm').addEventListener('submit', async e => {
        e.preventDefault();
        const token = new FormData(e.target).get('token');
        localStorage.setItem('bat_admin_token', token);
        try { await api('/api/admin/summary'); location.hash = '#/admin'; render(); }
        catch (err) { localStorage.removeItem('bat_admin_token'); document.getElementById('loginMsg').innerHTML = errorBox('Invalid token.'); }
      });
      return;
    }
    app.innerHTML = loading('Loading dashboard…');
    let summary;
    try { summary = await api('/api/admin/summary'); }
    catch { localStorage.removeItem('bat_admin_token'); app.innerHTML = errorBox('Session expired. Reloading login…'); setTimeout(() => { location.hash = '#/admin'; render(); }, 800); return; }
    let pending;
    try { pending = (await api('/api/admin/pending')).tournaments; } catch { pending = []; }
    let goingTop = []; try { goingTop = (await api('/api/admin/going')).top; } catch {}
    let promos = []; try { promos = (await api('/api/admin/promotions')).promotions; } catch {}
    let wps = []; try { wps = (await api('/api/admin/watch-parties')).parties; } catch {}
    let tres;
    try { tres = await api('/api/admin/tournament-results'); } catch { tres = { pending: [], approved: [], hidden: [] }; }
    let allAuctions;
    try { allAuctions = (await api('/api/admin/auctions')).auctions; } catch { allAuctions = []; }
    let moneyAdmin;
    try { moneyAdmin = (await api('/api/admin/money-matches')).matches; } catch { moneyAdmin = []; }
    let allMatches;
    try { allMatches = (await api('/api/admin/matches')).posts; } catch { allMatches = []; }
    let pv;
    try { pv = await api('/api/admin/pageviews'); } catch { pv = { daily: 0, weekly: 0, monthly: 0, total: 0 }; }
    const tr = pv.traffic || { visitors: 0, sources: [], pages: [], daily: [] };
    const barRows = (rows, labelKey, countKey, extraKey) => {
      const max = Math.max(1, ...rows.map(r => r[countKey]));
      return rows.map(r => `<tr><td>${esc(r[labelKey])}</td><td style="width:45%"><div style="background:currentColor;opacity:.35;height:10px;border-radius:5px;width:${Math.max(2, Math.round(r[countKey] / max * 100))}%"></div></td><td style="text-align:right">${r[countKey]}</td>${extraKey ? `<td style="text-align:right">${r[extraKey] ?? ''}</td>` : ''}</tr>`).join('');
    };
    const dayLabel = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
    const sc = pv.sponsorClicks || { sponsors: [], days: 30, visitors: 0 };
    const sponsorNames = { bridgemates: 'BridgeMates', amazon: 'Amazon gear links' };
    const pct = (a, b) => b ? (a / b * 100).toFixed(a / b < 0.01 ? 2 : 1) + '%' : '–';
    const sponsorHtml = `
      <h2>Sponsor Ad Clicks <span class="muted" style="font-size:.7em;font-weight:400">people who clicked through to a sponsor or to Amazon</span></h2>
      ${sc.sponsors.length ? sc.sponsors.map(x => `
        <h3 style="margin:10px 0 6px">${esc(sponsorNames[x.sponsor] || x.sponsor)}</h3>
        <div class="grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:10px">
          ${[['Today', x.today], ['Last 7 days', x.week], [`Last ${sc.days} days`, x.period], ['All time', x.allTime]].map(([l, v]) => `<div class="card" style="padding:10px 12px"><div class="muted" style="font-size:.8em">${l}</div><div style="font-size:1.6em;font-weight:800">${v.people}</div><div class="muted" style="font-size:.8em">${v.people === 1 ? 'person' : 'people'} · ${v.clicks} click${v.clicks === 1 ? '' : 's'}</div></div>`).join('')}
        </div>
        <p class="muted" style="font-size:.85em">Click rate: ${pct(x.period.people, sc.visitors)} of the ${sc.visitors} site visitors in the last ${sc.days} days clicked ${x.sponsor === 'amazon' ? 'an Amazon gear link' : `the ${esc(sponsorNames[x.sponsor] || x.sponsor)} ad (the banner shows on every page)`}. Counting started ${esc(x.allTime.since || 'today')}.</p>
        <table class="t"><thead><tr><th>Day</th><th></th><th style="text-align:right">People</th></tr></thead><tbody>${barRows(x.daily.slice().reverse().map(d => ({ ...d, label: dayLabel(d.day) })), 'label', 'people')}</tbody></table>
        ${x.pages.length ? `<p class="muted" style="margin:8px 0 4px;font-size:.85em">Pages they clicked from (last ${sc.days} days):</p><table class="t"><tbody>${barRows(x.pages, 'page', 'people')}</tbody></table>` : ''}`).join('')
        : `<p class="muted">No clicks yet. Every click on the BridgeMates banner and on Amazon gear links is counted here from now on (one person counts once a day; bots are ignored).</p>`}`;
    // How long people stay (from public/engage.js), real visitors only.
    const en = pv.engage || null;
    const secs = n => n >= 60 ? Math.floor(n / 60) + 'm ' + String(n % 60).padStart(2, '0') + 's' : n + 's';
    const pageName = pg => pg === '/' ? 'Home page' : pg;
    const engageHtml = en ? `
      <h2>⏱️ How Long People Stay <span class="muted" style="font-size:.7em;font-weight:400">real visitors only${en.since ? ', counting since ' + esc(en.since) : ''}</span></h2>
      <table class="t"><thead><tr><th></th><th style="text-align:right">Visitors</th><th style="text-align:right">Avg time on site</th><th style="text-align:right">Pages per visit</th><th style="text-align:right">Viewed 2+ pages</th></tr></thead><tbody>
        ${[['Today', en.today], ['Last 7 days', en.week], ['Last 30 days', en.month]].map(([l, v]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.visitors}</td><td style="text-align:right"><b>${secs(v.avgSeconds)}</b></td><td style="text-align:right">${v.pagesPerVisit}</td><td style="text-align:right">${v.morePagesPct}%</td></tr>`).join('')}
      </tbody></table>
      ${en.pages.length ? `<h3 style="margin:14px 0 6px">Pages people stay on longest <span class="muted" style="font-size:.75em;font-weight:400">last 30 days, 5+ visitors</span></h3><table class="t"><thead><tr><th>Page</th><th style="text-align:right">Visitors</th><th style="text-align:right">Avg time</th></tr></thead><tbody>${en.pages.map(r => `<tr><td style="word-break:break-all">${esc(pageName(r.page))}</td><td style="text-align:right">${r.visitors}</td><td style="text-align:right">${secs(r.avgSeconds)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${en.exits.length ? `<h3 style="margin:14px 0 6px">Pages people leave from most <span class="muted" style="font-size:.75em;font-weight:400">last 30 days</span></h3><table class="t"><thead><tr><th>Page</th><th style="text-align:right">Left from here</th><th style="text-align:right">Of visitors on it</th></tr></thead><tbody>${en.exits.map(r => `<tr><td style="word-break:break-all">${esc(pageName(r.page))}</td><td style="text-align:right">${r.exits}</td><td style="text-align:right">${r.exitPct}%</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="muted" style="font-size:.85em">Time only counts while the page is open on screen. "Viewed 2+ pages" is the share of visitors who clicked on to a second page; higher is better. Bots and cloud networks are left out.${!en.month.visitors ? ' Numbers start showing as people visit.' : ''}</p>` : '';
    // Shot Line app: banner clicks and invite sign-ups, kept apart from sponsors and from the daily email list.
    const sl = pv.shotLine || null;
    const spotNames = { home: 'Home page box', 'invite-page': 'Invite page (/shot-line)', other: 'Other' };
    const wr = sl && sl.newsletterBiz;
    const er = sl && sl.emailResults;
    const emailResultsHtml = er ? `
      <section class="card" id="erAdmin" style="border:2px solid var(--navy3);padding:14px 16px;margin:16px 0">
        <h2 style="margin-top:0">📧 Email results clicks <span class="muted" style="font-size:.7em;font-weight:400">clicks on any results link in the daily email</span></h2>
        <table class="t"><thead><tr><th></th><th style="text-align:right">Clicks</th><th style="text-align:right">People</th></tr></thead><tbody>
          ${[['Today', er.today], ['Last 7 days', er.week], ['Last 30 days', er.month], ['All time', er.allTime]].map(([l, v]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.clicks}</td><td style="text-align:right">${v.people}</td></tr>`).join('')}
        </tbody></table>
        <p class="muted" style="font-size:.85em;margin:6px 0 0">Every click on a results link in the email counts once, whichever result it was. Bots are ignored.</p>
        ${sl.liveNow ? `<h3 style="margin:14px 0 6px">🔴 LIVE NOW bar clicks</h3><table class="t"><tbody>${[['Today', sl.liveNow.today], ['Last 7 days', sl.liveNow.week], ['Last 30 days', sl.liveNow.month], ['All time', sl.liveNow.allTime]].map(([l, v]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.clicks} clicks</td><td style="text-align:right">${v.people} people</td></tr>`).join('')}</tbody></table>` : ''}
      </section>` : '';
    const weeklyRackHtml = wr ? `
      <section class="card" id="wrAdmin" style="border:2px solid var(--navy3);padding:14px 16px;margin:16px 0">
        <h2 style="margin-top:0">📬 The Weekly Rack <span class="muted" style="font-size:.7em;font-weight:400">businesses who clicked "Email us your tournament" on the home page</span></h2>
        <table class="t"><thead><tr><th></th><th style="text-align:right">People</th><th style="text-align:right">Clicks</th></tr></thead><tbody>
          ${[['Today', wr.today], ['Last 7 days', wr.week], ['Last 30 days', wr.month], ['All time', wr.allTime]].map(([l, v]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.people}</td><td style="text-align:right">${v.clicks}</td></tr>`).join('')}
        </tbody></table>
        <p class="muted" style="font-size:.85em;margin:6px 0 0">A click opens their email app; the actual requests arrive at Billiardactiontime@gmail.com. Bots are ignored.</p>
      </section>` : '';
    const shotLineHtml = sl ? `
      <section class="card" id="slAdmin" style="border:2px solid var(--gold);padding:14px 16px;margin:16px 0">
        <h2 style="margin-top:0">🎯 Shot Line Invites <span class="muted" style="font-size:.7em;font-weight:400">its own list, not on the daily email list</span></h2>
        <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><strong style="font-size:2.6em;line-height:1" id="slCount">${sl.allTime.signups}</strong><span style="font-size:1.1em;font-weight:700">${sl.allTime.signups === 1 ? 'person has' : 'people have'} signed up for the invite</span></div>
        <table class="t" style="margin-top:10px"><thead><tr><th></th><th style="text-align:right">Clicked the banner</th><th style="text-align:right">Visited the invite page</th><th style="text-align:right">Clicked to sign up</th><th style="text-align:right">Signed up</th></tr></thead><tbody>
          ${[['Today', sl.today], ['Last 7 days', sl.week], ['Last 30 days', sl.month], ['All time', sl.allTime]].map(([l, v]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.bannerPeople} <span class="muted" style="font-size:.8em">(${v.bannerClicks} click${v.bannerClicks === 1 ? '' : 's'})</span></td><td style="text-align:right">${v.pageVisitors}</td><td style="text-align:right">${v.signupClickPeople ?? 0} <span class="muted" style="font-size:.8em">(${v.signupClicks ?? 0} click${v.signupClicks === 1 ? '' : 's'})</span></td><td style="text-align:right"><b>${v.signups}</b></td></tr>`).join('')}
        </tbody></table>
        <p class="muted" style="font-size:.85em;margin:6px 0 0">"Clicked to sign up" counts clicks on the Join the invite list button or link and the sign-up buttons, even if they didn't finish signing up. Numbers are people; the number in brackets is total clicks.</p>
        ${(() => { const a = sl.allTime, rows = [['Banner', a.bannerRepeat], ['Sign-up links and buttons', a.signupRepeat]].filter(([, r]) => r);
          return rows.length ? `<h3 style="margin:14px 0 6px">Clicked more than once <span class="muted" style="font-size:.75em;font-weight:400">all time · same person, same day</span></h3>
          <table class="t"><thead><tr><th></th><th style="text-align:right">Clicked once</th><th style="text-align:right">Twice</th><th style="text-align:right">3 or more</th><th style="text-align:right">Most by one person</th></tr></thead><tbody>
          ${rows.map(([l, r]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${r.once}</td><td style="text-align:right">${r.twice}</td><td style="text-align:right">${r.threePlus}</td><td style="text-align:right">${r.most ? r.most + ' click' + (r.most === 1 ? '' : 's') : '–'}</td></tr>`).join('')}</tbody></table>
          <p class="muted" style="font-size:.85em;margin:6px 0 0">${a.bannerRepeat.repeat} ${a.bannerRepeat.repeat === 1 ? 'person' : 'people'} clicked the banner more than once and ${a.signupRepeat.repeat} clicked a sign-up link or button more than once. To protect privacy the site doesn't follow people from one day to the next, so someone who comes back on a different day counts as a new person.</p>` : ''; })()}
        ${sl.shares ? `<h3 style="margin:14px 0 6px">📤 Shares <span class="muted" style="font-size:.75em;font-weight:400">the Share button on the home page</span></h3>
          <table class="t"><thead><tr><th></th><th style="text-align:right">Times shared</th><th style="text-align:right">People who shared</th><th style="text-align:right">People who opened a shared link</th></tr></thead><tbody>
          ${[['Today', sl.shares.today], ['Last 7 days', sl.shares.week], ['Last 30 days', sl.shares.month], ['All time', sl.shares.allTime]].map(([l, v]) => `<tr><td><b>${l}</b></td><td style="text-align:right">${v.shares}</td><td style="text-align:right">${v.people}</td><td style="text-align:right">${v.visits}</td></tr>`).join('')}</tbody></table>
          ${sl.shareBy.length ? `<p class="muted" style="margin:8px 0 4px;font-size:.85em">How they shared (all time):</p><table class="t"><tbody>${sl.shareBy.map(r => `<tr><td>${esc(({ 'phone-share': 'Phone share sheet', facebook: 'Facebook', x: 'X', text: 'Text message', email: 'Email', copy: 'Copied the link' })[r.method] || r.method)}</td><td style="text-align:right">${r.count}</td></tr>`).join('')}</tbody></table>` : ''}
          <p class="muted" style="font-size:.85em;margin:6px 0 0">A share counts when someone finishes the phone's share sheet or picks Facebook, X, Text, Email or Copy link. "Opened a shared link" counts people who arrived through a shared link (one per person per day).</p>` : ''}
        <p class="muted" style="font-size:.85em">${sl.fromBanner} of the sign-ups clicked the banner first (same day). Banner clicks count one person once a day; bots are ignored.${sl.countingSince ? ` Banner counting started ${esc(sl.countingSince)}.` : ''}</p>
        ${sl.bySpot.length ? `<p class="muted" style="margin:8px 0 4px;font-size:.85em">Where they signed up:</p><table class="t"><tbody>${sl.bySpot.map(r => `<tr><td>${esc(spotNames[r.spot] || r.spot)}</td><td style="text-align:right">${r.count}</td></tr>`).join('')}</tbody></table>` : ''}
        <details style="margin-top:8px"><summary><b>Per day (last 14 days)</b></summary><table class="t"><thead><tr><th>Day</th><th style="text-align:right">Banner clicks (people)</th><th style="text-align:right">Clicked to sign up (people)</th><th style="text-align:right">Sign-ups</th></tr></thead><tbody>${sl.daily.slice().reverse().map(d => `<tr><td>${dayLabel(d.day)}</td><td style="text-align:right">${d.bannerPeople}</td><td style="text-align:right">${d.signupClickPeople ?? 0}</td><td style="text-align:right">${d.signups}</td></tr>`).join('')}</tbody></table></details>
        <p style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 6px"><button class="btn btn-green btn-sm" type="button" id="slCsv">⬇ Download the list (CSV)</button><button class="btn btn-out btn-sm" type="button" id="slEmails">Copy all emails (for BCC)</button></p>
        <p class="sub-msg" id="slMsg" aria-live="polite"></p>
        <details><summary><b>See the list (${sl.list.length})</b></summary>
          ${sl.list.length ? `<table class="t"><thead><tr><th>Email</th><th>Signed up</th><th>Where</th><th></th></tr></thead><tbody id="slList">${sl.list.map(r => `<tr><td>${esc(r.email)}</td><td>${esc((r.createdAt || '').slice(0, 16))}</td><td>${esc(spotNames[r.spot] || r.spot || '')}</td><td><button class="btn btn-out btn-sm" type="button" data-sl-remove="${esc(r.email)}">Remove</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nobody yet. Sign-ups from the home page box and the invite page show up here.</p>'}
        </details>
      </section>` : '';
    const trafficHtml = sponsorHtml + `
      <h2>Where Visitors Come From <span class="muted" style="font-size:.7em;font-weight:400">last ${tr.days || 30} days · ${tr.visitors} real people · ${(tr.people || {}).views ?? ''} views</span></h2>
      ${tr.bots ? (() => { const b = tr.bots; return `<p style="margin:-4px 0 8px;font-size:.9em">🙋 <b>Real people:</b> ${tr.people.visitors} visitors, ${tr.people.views} views (every view counted, including people whose source is hidden; before Dec 31, 2026 a person reopening the same page that day counted as one view).<br>
        🤖 <b>Bots, counted separately:</b> ${b.cloud.visitors} data-center bots (${b.cloud.views} views) · ${b.nojs.visitors} no-script bots (${b.nojs.views} views) · ${b.named} hits from named bots and crawlers${b.ours ? `, including ${b.ours} from our own site checks` : ''}. See "Bots and checks" below.</p>`; })() : ''}
      ${tr.sources.length ? `<table class="t"><thead><tr><th>Source (real people)</th><th></th><th style="text-align:right">Visitors</th><th style="text-align:right">Views</th></tr></thead><tbody>${barRows(tr.sources.map(r => ({ ...r, source: r.source === 'Direct / Unknown' ? 'Direct (source hidden: typed, bookmark, text or app link)' : r.source })), 'source', 'visitors', 'views')}</tbody></table>`
        : '<p class="muted">No visits recorded yet. Sources show up here as people visit.</p>'}
      ${(() => {
        const u = tr.unknown; if (!u) return '';
        const pct = x => u.total ? Math.round(x / u.total * 100) + '%' : '';
        const list = rows => rows.length ? rows.map(r => `${esc(r.name)} <span class="muted">(${r.count})</span>`).join(' · ') : '<span class="muted">none</span>';
        const box = (icon, title, n, why, rows, rowsLabel) => `<tr><td style="vertical-align:top;width:34%"><b>${icon} ${title}</b><div class="muted" style="font-size:.85em">${why}</div></td><td style="vertical-align:top;text-align:right;width:14%"><b>${n}</b><div class="muted" style="font-size:.85em">${pct(n)}</div></td><td style="vertical-align:top;font-size:.9em"><span class="muted">${rowsLabel}:</span> ${list(rows)}</td></tr>`;
        const botMax = Math.max(1, ...u.bots.map(b => b.hits));
        return `<h2>🔎 Direct / Unknown, Traced <span class="muted" style="font-size:.7em;font-weight:400">${u.total} visitors since ${esc(u.from || '')}</span></h2>
          <p class="muted" style="font-size:.85em;margin-top:-4px">"Direct / Unknown" means the browser didn't say where it came from. Here's what those visitors really are, sorted by how they behaved on the site.</p>
          ${u.total ? `<table class="t"><tbody>
            ${box('🤖', 'Cloud / data-center bots', u.cloud, 'Came from a server company, not a home or phone connection. These are bots made to look like a browser.', u.cloudOrgs, 'Networks')}
            ${box('👻', 'No-script visits (likely bots)', u.nojs, 'Loaded a page but never ran the page script that every real browser runs. Usually scrapers, link checkers and preview bots.', u.nojsPages, 'Pages hit')}
            ${box('🙋', 'Real people, no referrer', u.real, 'Real browsers on home or phone internet: typed the address, a bookmark, a text or email link, or an app (Messenger, Discord, group chats) that hides where it came from.', u.realPages, 'Landed on')}
          </tbody></table>` : '<p class="muted">Nothing to trace yet.</p>'}
          ${u.untraced ? `<p class="muted" style="font-size:.85em">${u.untraced} more Direct / Unknown visitors came before ${esc(u.from)}, before the site kept the data needed to sort them.</p>` : ''}
          <h3 style="margin:14px 0 6px">Bots and checks <span class="muted" style="font-size:.8em;font-weight:400">page hits from bots that say what they are (never counted as visitors)${u.botsSince ? ' · counting since ' + esc(u.botsSince) : ''}</span></h3>
          ${u.bots.length ? `<table class="t"><thead><tr><th>Bot</th><th style="width:40%"></th><th style="text-align:right">Hits</th></tr></thead><tbody>${u.bots.map(b => `<tr><td>${esc(b.bot)}</td><td><div style="background:currentColor;opacity:.35;height:10px;border-radius:5px;width:${Math.max(2, Math.round(b.hits / botMax * 100))}%"></div></td><td style="text-align:right">${b.hits}</td></tr>`).join('')}</tbody></table>
          <p class="muted" style="font-size:.85em">"Our own site checks" are the automatic checks run after each update to make sure the site works.</p>` : '<p class="muted">Counting starts now. Search engines, AI crawlers, link previews and our own site checks will show here.</p>'}`;
      })()}
      ${(() => {
        const g = pv.geo; if (!g) return '';
        const tbl = (rows, label) => rows.length ? `<table class="t"><thead><tr><th>${label}</th><th style="text-align:right">Today</th><th style="text-align:right">7 days</th><th style="text-align:right">30 days</th><th style="width:30%"></th></tr></thead><tbody>${(() => { const max = Math.max(1, ...rows.map(r => r.month)); return rows.map(r => `<tr><td>${esc(r.name)}</td><td style="text-align:right">${r.today}</td><td style="text-align:right">${r.week}</td><td style="text-align:right"><b>${r.month}</b></td><td><div style="background:currentColor;opacity:.35;height:10px;border-radius:5px;width:${Math.max(2, Math.round(r.month / max * 100))}%"></div></td></tr>`).join(''); })()}</tbody></table>` : '<p class="muted">None yet.</p>';
        const t = g.totals || {}, m = t.month || { located: 0, visitors: 0 };
        return `<h2>🌎 Where Visitors Are From <span class="muted" style="font-size:.7em;font-weight:400">${m.located} real visitors located in the last 30 days</span></h2>
          <p class="muted" style="font-size:.85em;margin-top:-4px">Real people only: visits from cloud and hosting companies (bots that pretend to be a phone or browser) are left out${m.cloud ? ` (${m.cloud} in the last 30 days${(g.cloudOrgs || []).length ? ', mostly ' + g.cloudOrgs.slice(0, 3).map(o => esc(o.org || '?')).join(', ') : ''})` : ''}.</p>
          ${!g.ready && !m.located ? '<p class="muted">Getting the location database ready (it downloads automatically, about a minute after the site starts). Visitor locations will start showing here right after.</p>' : ''}
          <h3 style="margin:10px 0 6px">US states</h3>${tbl(g.states, 'State')}
          <h3 style="margin:16px 0 6px">Countries</h3>${tbl(g.countries, 'Country')}
          <p class="muted" style="font-size:.85em">Each visitor counts once a day. Locations come from the visitor's internet connection, so they're close but not exact (phones sometimes show the carrier's home state). Counting real people started ${esc(g.since || 'today')} (earlier numbers mixed in bots, so they were reset). No addresses are stored. <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a>.</p>`;
      })()}
      <p class="muted" style="font-size:.85em">Tip: add <code>?utm_source=newsletter</code> to links in your newsletter (for example <code>billiardactiontime.com/?utm_source=newsletter</code>) so those visits show as Newsletter instead of Direct.</p>
      ${tr.resultsPage ? (() => { const r = tr.resultsPage, row = (l, x) => `<tr><td><b>${l}</b></td><td style="text-align:right">${x.people}</td><td style="text-align:right">${x.views}</td><td style="text-align:right">${x.emailClicks}</td></tr>`;
        return `<h2>🏆 Tournament Results Page <span class="muted" style="font-size:.7em;font-weight:400">real people only, bots left out</span></h2>
          <table class="t"><thead><tr><th></th><th style="text-align:right">People</th><th style="text-align:right">Views</th><th style="text-align:right">Email link clicks</th></tr></thead><tbody>
          ${row('Today', r.today)}${row('Last 7 days', r.week)}${row('Last 30 days', r.month)}${row('All time', r.all)}</tbody></table>
          <p class="muted" style="font-size:.85em">People who opened the results page on the site (each person counts once a day; views count every time). Email link clicks are taps on the results links in the daily email. Counting since ${esc(r.since || 'today')}.</p>
          ${(() => { const st = (rows, label, key) => rows.length ? `<table class="t"><thead><tr><th>${label}</th><th style="text-align:right">Today</th><th style="text-align:right">7 days</th><th style="text-align:right">30 days</th><th style="width:28%"></th></tr></thead><tbody>${(() => { const max = Math.max(1, ...rows.map(x => x.month)); return rows.map(x => `<tr><td>${esc(x[key])}</td><td style="text-align:right">${x.today}</td><td style="text-align:right">${x.week}</td><td style="text-align:right"><b>${x.month}</b></td><td><div style="background:currentColor;opacity:.35;height:10px;border-radius:5px;width:${Math.max(2, Math.round(x.month / max * 100))}%"></div></td></tr>`).join(''); })()}</tbody></table>` : '<p class="muted">None yet.</p>';
            return `<h3 style="margin:14px 0 6px">States people check results for <span class="muted" style="font-size:.8em;font-weight:400">people per day who picked that state on the results page${r.picksSince ? ' · since ' + esc(r.picksSince) : ' · counting starts now'}</span></h3>${st(r.picks || [], 'State picked', 'name')}
              <h3 style="margin:14px 0 6px">Where results visitors are <span class="muted" style="font-size:.8em;font-weight:400">the state each results-page visitor is in, from their connection</span></h3>${st(r.homes || [], 'Visitor is in', 'home')}
              <p class="muted" style="font-size:.85em">Use these to see where to advertise: states with lots of results visitors are where players already care; states people pick but where few results are posted are where to ask directors for results.</p>`; })()}`; })() : ''}
      ${tr.siteSearch ? (() => { const x = tr.siteSearch;
        return `<h2>🔎 What People Search For <span class="muted" style="font-size:.7em;font-weight:400">site search, last 30 days · ${x.total} searches${x.since ? ' · since ' + esc(x.since) : ''}</span></h2>
          ${(x.daily || []).some(d => d.searches) ? `<h3 style="margin:10px 0 6px">Searches per day</h3><table class="t"><tbody>${barRows(x.daily.slice().reverse().map(d => ({ ...d, label: dayLabel(d.day) })), 'label', 'searches')}</tbody></table>` : ''}
          <p class="muted" style="font-size:.85em">Same numbers, open without the admin login: <a href="/graphing" target="_blank" rel="noopener">billiardactiontime.com/graphing</a></p>
          ${x.top.length ? `<table class="t"><thead><tr><th>They searched</th><th style="text-align:right">Times</th><th style="text-align:right">Results found</th><th>Last</th></tr></thead><tbody>${x.top.map(r => `<tr><td><a href="/site-search?q=${encodeURIComponent(r.q)}" target="_blank" rel="noopener">${esc(r.q)}</a></td><td style="text-align:right">${r.searches}</td><td style="text-align:right">${r.results ? r.results : '<b style="color:#c0392b">none</b>'}</td><td class="muted">${esc(r.last)}</td></tr>`).join('')}</tbody></table>
          <p class="muted" style="font-size:.85em">Searches that found <b>none</b> show what people want that the site doesn't have yet (${x.none.length} so far). Bots and your own searches are left out.</p>` : '<p class="muted">No searches yet. Every search people make with the new "Search the website" box shows up here.</p>'}`; })() : ''}
      <h2>Most Viewed Pages <span class="muted" style="font-size:.7em;font-weight:400">last ${tr.days || 30} days · real people, bots left out</span></h2>
      ${tr.pages.length ? `<table class="t"><thead><tr><th>Page</th><th></th><th style="text-align:right">Views</th><th style="text-align:right">People</th></tr></thead><tbody>${barRows(tr.pages, 'label', 'views', 'people')}</tbody></table>`
        : '<p class="muted">No page views recorded yet.</p>'}
      <h2>Real People Per Day <span class="muted" style="font-size:.7em;font-weight:400">last ${tr.daily.length} days</span></h2>
      <table class="t"><thead><tr><th>Day</th><th></th><th style="text-align:right">People</th><th style="text-align:right">Views</th></tr></thead><tbody>${barRows(tr.daily.slice().reverse().map(d => ({ ...d, label: dayLabel(d.day) })), 'label', 'visitors', 'views')}</tbody></table>
      ${tr.signups ? `<h2>Email Signups Per Day <span class="muted" style="font-size:.7em;font-weight:400">last ${tr.signups.length} days · ${tr.subscribers} on the list${tr.inPerson ? ` · ${tr.inPerson} more signed up in person (not counted here)` : ''}</span></h2>
      <table class="t"><tbody>${barRows(tr.signups.slice().reverse().map(d => ({ ...d, label: dayLabel(d.day) })), 'label', 'signups')}</tbody></table>` : ''}
      <h2>Campaigns <span class="muted" style="font-size:.7em;font-weight:400">last ${tr.days || 30} days, by utm_campaign</span></h2>
      ${(tr.campaigns || []).length ? `<table class="t"><thead><tr><th>Campaign</th><th>Sources</th><th style="text-align:right">Visitors</th><th style="text-align:right">Signups</th></tr></thead><tbody>${tr.campaigns.map(c => `<tr><td><b>${esc(c.campaign)}</b></td><td class="muted">${esc(c.sources || '')}</td><td style="text-align:right">${c.visitors}</td><td style="text-align:right">${c.signups}</td></tr>`).join('')}</tbody></table>
      <p class="muted" style="font-size:.85em">A signup counts for a campaign when the person arrived on a tagged link the same day.</p>`
        : '<p class="muted">No tagged visits yet. Visits from the short links (/tt, /ig, /yt, /fb) and tagged links below show up here.</p>'}
      <h2>Tagged Links for Social Posts</h2>
      <p class="muted" style="font-size:.85em">Use these when you post a link, so the visits show up under the right source above (add the tag to any page, e.g. <code>/tonight/?utm_source=facebook&amp;utm_medium=social</code>).</p>
      <table class="t"><tbody>${[['Instagram bio', 'instagram', 'social', 'bio'], ['Instagram stories', 'instagram', 'story', 'stories'], ['TikTok bio', 'tiktok', 'social', 'bio'], ['YouTube channel', 'youtube', 'social', 'channel'], ['YouTube descriptions', 'youtube', 'social', 'description'], ['Facebook posts', 'facebook', 'social', 'post'], ['Newsletter', 'newsletter', 'email', 'newsletter']].map(([label, src, med, camp]) => { const u = `https://billiardactiontime.com/?utm_source=${src}&utm_medium=${med}&utm_campaign=${camp}`; return `<tr><td>${esc(label)}</td><td><code style="word-break:break-all">${esc(u)}</code></td></tr>`; }).join('')}</tbody></table>
      <p class="muted" style="font-size:.85em">Short links for bios (they keep the tags; until Dec 1 they open the Mosconi Cup page): <code>billiardactiontime.com/tt</code> (TikTok), <code>/ig</code> (Instagram), <code>/yt</code> (YouTube), <code>/fb</code> (Facebook).</p>`;
    app.innerHTML = `
      <div class="pagehead"><h1>Admin Dashboard</h1>
        <span><a class="btn btn-out btn-sm" href="/admin/shotline/">Shot Line</a> <a class="btn btn-out btn-sm" href="#/admin/activity">Automation Activity</a> <button class="btn btn-out btn-sm" id="logoutBtn">Log Out</button></span></div>
      <h2 style="margin-top:0">Site Visitors</h2>
      <div class="stats">
        <div class="stat"><strong>${pv.daily}</strong><span>Today</span></div>
        <div class="stat"><strong>${pv.weekly}</strong><span>Last 7 Days</span></div>
        <div class="stat"><strong>${pv.monthly}</strong><span>Last 30 Days</span></div>
        <div class="stat"><strong>${pv.total}</strong><span>All-Time</span></div>
      </div>
      <section class="card" id="yirBox" style="border:2px solid #1e7b3f;padding:14px 16px;margin:16px 0"><p class="muted" style="margin:0">Loading Year in Review…</p></section>
      ${engageHtml}
      ${shotLineHtml}
      ${emailResultsHtml}
      ${weeklyRackHtml}
      ${trafficHtml}
      <section class="card" id="pvAllBox" style="padding:14px 16px;margin:16px 0"><p class="muted" style="margin:0">Loading page views…</p></section>
      <h2>Listings</h2>
      <div class="stats">
        <div class="stat"><strong>${summary.published}</strong><span>Published</span></div>
        <div class="stat"><strong>${summary.upcoming}</strong><span>Upcoming</span></div>
        <div class="stat"><strong>${summary.pending}</strong><span>Pending Review</span></div>
        <div class="stat"><strong>${summary.venues}</strong><span>Venues</span></div>
        <div class="stat"><strong>${summary.subscribers}</strong><span>Subscribers</span></div>
        <div class="stat"><strong>${summary.inPerson ?? 0}</strong><span>In-Person Sign-ups</span></div>
        <div class="stat"><strong>${summary.mailAddresses ?? 0}</strong><span>Mailing Addresses</span></div>
        <div class="stat"><strong>${summary.phones ?? 0}</strong><span>Phone Numbers</span></div>
      </div>
      <div class="actbar"><button class="btn btn-blue" id="syncBtn">Sync Now</button><span id="syncMsg" class="muted"></span></div>
      <h2>Weekly Email</h2>
      <div class="card" id="nlBox" style="padding:16px">
        <p class="muted" style="margin-top:0">Written automatically from this week's listings. To send it: 1) <b>Copy Emails</b> and paste them into the <b>BCC</b> line of a new Gmail message (BCC keeps everyone's address private). 2) <b>Copy Subject</b> into the subject line. 3) <b>Copy Email</b> and paste it into the message body. 4) Send it to yourself first to check, then to the list.</p>
        <div class="actbar" style="flex-wrap:wrap">
          <button class="btn btn-blue btn-sm" id="nlEmails">Copy Emails (<span id="nlCount">${summary.subscribers + (summary.inPerson ?? 0)}</span>)</button>
          <button class="btn btn-out btn-sm" id="nlCsv">Download Subscribers (CSV)</button>
          <button class="btn btn-out btn-sm" id="nlSubject">Copy Subject</button>
          <button class="btn btn-green btn-sm" id="nlCopy">Copy Email</button>
        </div>
        <div id="nlMsg" class="muted" style="margin:8px 0;min-height:1.2em"></div>
        <p style="margin:6px 0"><b>Subject:</b> <span id="nlSubj" class="muted">Loading…</span></p>
        <div id="nlPreview" style="border:1px solid #ddd;border-radius:8px;background:#fff;color:#222;padding:10px;max-height:520px;overflow:auto">Loading…</div>
        <form id="nlRemove" class="actbar" style="margin-top:12px;flex-wrap:wrap"><input name="email" type="email" required placeholder="Email to unsubscribe" style="max-width:280px"><button class="btn btn-out btn-sm" type="submit">Remove From List</button></form>
      </div>
      <h2>📘 30-Day Practice Program</h2>
      <div class="card" id="ppBox" style="padding:16px"><p class="muted" style="margin:0">Loading…</p></div>
      <h2>📬 Mailing Addresses</h2>
      <div class="card" style="padding:16px">
        <p class="muted" style="margin-top:0">Home addresses people added for The Weekly Rack printed newsletter, newest first, from <a href="/mail-club" target="_blank">billiardactiontime.com/mail-club</a> and the in-person sign-up page <a href="/signup" target="_blank">billiardactiontime.com/signup</a>. These are private: never post or share them.</p>
        <div class="actbar" style="flex-wrap:wrap">
          <button class="btn btn-blue btn-sm" id="maCopy">Copy Addresses (<span id="maCount">${summary.mailAddresses ?? 0}</span>)</button>
          <button class="btn btn-out btn-sm" id="maCsv">Download Addresses (CSV)</button>
        </div>
        <div id="maMsg" class="muted" style="margin:8px 0;min-height:1.2em"></div>
        <div id="maList" style="max-height:480px;overflow:auto">Loading…</div>
      </div>
      <h2>📱 Phone Numbers</h2>
      <div class="card" style="padding:16px">
        <p class="muted" style="margin-top:0">Numbers people added for text alerts on the in-person sign-up page <a href="/signup" target="_blank">billiardactiontime.com/signup</a>, newest first. Counted on their own, not with email subscribers. Private: never post or share them.</p>
        <div class="actbar" style="flex-wrap:wrap">
          <button class="btn btn-blue btn-sm" id="phCopy">Copy Numbers (<span id="phCount">${summary.phones ?? 0}</span>)</button>
          <button class="btn btn-out btn-sm" id="phCsv">Download Numbers (CSV)</button>
        </div>
        <div id="phMsg" class="muted" style="margin:8px 0;min-height:1.2em"></div>
        <div id="phList" style="max-height:480px;overflow:auto">Loading…</div>
      </div>
      <h2>⭐ Featured Listings</h2>
      <div class="card" style="padding:12px 16px;margin-bottom:16px">
        <p class="muted" style="margin:0 0 8px;font-size:14px">Highlight a tournament for free (a big added-money event, a new weekly night). Paste its link and pick how long.</p>
        <form id="promoForm" style="display:grid;gap:8px">
          <input name="ref" required placeholder="Tournament link or id, e.g. https://billiardactiontime.com/tournament/...">
          <select name="plan"><option value="feature">This date only, until it's played</option><option value="weekly">Every weekly date for the next 30 days</option></select>
          <input name="note" placeholder="Note (optional)" maxlength="200">
          <button class="btn btn-green btn-sm" type="submit">Turn on Featured</button>
        </form>
        <p id="promoMsg" class="muted" style="min-height:1.2em;margin:8px 0"></p>
        ${promos.length ? `<table class="t"><tbody>${promos.map(x => `<tr><td>${x.until >= todayLocal() ? '⭐' : '<span class="muted">ended</span>'}</td><td>${x.name ? `<a href="#/t/${x.id}">${esc(x.name)}</a>` : '#' + x.id}<br><small class="muted">${x.date ? esc(fmtDate(x.date)) + ' · ' : ''}${esc([x.venue, x.city, x.state].filter(Boolean).join(', '))}${x.note ? ' · ' + esc(x.note) : ''} · until ${esc(x.until)}</small></td><td><button class="btn btn-out btn-sm promo-off" data-id="${x.id}">Remove</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted" style="margin:0">No featured listings yet.</p>'}
      </div>
      ${wps.length ? `<h2>📺 Mosconi Watch Parties (${wps.filter(w => w.status === 'new').length} new)</h2>
      <div class="card" style="padding:8px 14px;margin-bottom:16px"><p class="muted" style="margin:4px 0 8px;font-size:14px">Halls that want to be listed on the Mosconi Cup page. Nothing shows until you tap Approve.</p>
        <table class="t"><tbody>${wps.map(w => `<tr><td><b>${esc(w.hall)}</b>, ${esc(w.city)}, ${esc(w.state)}<br><small class="muted">${esc(w.days)}${w.link ? ' · <a href="' + esc(w.link) + '" target="_blank" rel="noopener nofollow">link</a>' : ''}${w.email ? ' · ' + esc(w.email) : ''} · ${w.status === 'approved' ? '✅ listed' : w.status === 'hidden' ? 'hidden' : '🆕 new'}</small></td><td style="white-space:nowrap">${w.status !== 'approved' ? `<button class="btn btn-blue btn-sm wp-act" data-id="${w.id}" data-act="approve">Approve</button>` : ''} ${w.status !== 'hidden' ? `<button class="btn btn-out btn-sm wp-act" data-id="${w.id}" data-act="hide">Hide</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <h2>Most Players Going (${goingTop.length})</h2>
      ${goingTop.length ? `<div class="card" style="padding:8px 14px;margin-bottom:16px"><table class="t"><tbody>${goingTop.map(g => `<tr><td style="width:1%;white-space:nowrap"><b>👍 ${g.n}</b></td><td><a href="#/t/${g.id}">${esc(g.name)}</a><br><small class="muted">${esc(fmtDate(g.date))} · ${esc(g.venue)}, ${esc(g.city)}, ${esc(g.state)}</small></td></tr>`).join('')}</tbody></table><p class="muted" style="font-size:13px;margin:6px 0">Good candidates to feature in the newsletter and Facebook posts.</p></div>` : '<p class="muted">No one has tapped "I\'m going" on an upcoming tournament yet.</p>'}
      <h2>Needs Review (${pending.length})</h2>
      ${pending.length > 1 ? `<p class="actbar"><button type="button" class="btn btn-blue btn-sm" id="approveAll">Approve all ${pending.length}</button></p>` : ''}
      <div id="pendingList" class="review">
        ${pending.length ? pending.map(t => { const series = pending.filter(x => x.name === t.name && x.venue.name === t.venue.name).length; return `
          <div class="card" data-id="${t.id}" data-series="${esc(t.name + '|' + t.venue.name)}">
            <h3>${esc(t.name)}</h3>
            <p class="muted">${esc(fmtDate(t.date))} · ${esc(t.venue.name)}, ${esc(t.venue.city)}, ${esc(t.venue.state)}</p>
            <div class="actbar">
              <button class="btn btn-blue btn-sm act-approve">Approve</button>${series > 1 ? `<button class="btn btn-green btn-sm act-approve-series">Approve all ${series} weekly dates</button>` : ''}
              <button class="btn btn-out btn-sm act-reject">Reject</button>
            </div>
          </div>`; }).join('') : '<p class="muted">Nothing waiting on review.</p>'}
      </div>
      <h2>Tournament Results: Needs Review (${tres.pending.length})</h2>
      <div id="tresAdmin">
        ${tres.pending.length ? tres.pending.map(r => adminResultCard(r, ['approve', 'delete'])).join('') : '<p class="muted">No results waiting.</p>'}
        <h2>Tournament Results: Live on the Site (${tres.approved.length})</h2>
        ${tres.approved.length ? tres.approved.map(r => adminResultCard(r, ['hide'])).join('') : '<p class="muted">No approved results yet.</p>'}
        ${tres.hidden.length ? `<h2>Tournament Results: Hidden (${tres.hidden.length})</h2>${tres.hidden.map(r => adminResultCard(r, ['approve', 'delete'])).join('')}` : ''}
      </div>
      ${(() => {
        const live = allAuctions.filter(a => a.status !== 'archived'), gone = allAuctions.filter(a => a.status === 'archived');
        const row = (a, buttons, st) => `<tr class="noline"><td><a href="#/a/${esc(a.code)}">${esc(a.title)}</a><br><small class="muted">${esc(a.code)} · ${a.mode === 'silent' ? 'Silent' : 'Live'}${a.listed ? ' · Public' : ''}</small></td>
          <td>${esc(aStatusLabel[st] || st || '')}</td><td>${a.players}</td><td>${a.bidders}</td><td>${cash(a.pot)}</td></tr>
          <tr><td colspan="5" style="padding-top:0"><div class="actbar">${buttons}</div></td></tr>`;
        const head = '<thead><tr><th>Auction</th><th>Status</th><th>Players</th><th>Bidders</th><th>Pot</th></tr></thead>';
        return `<h2>Calcutta Auctions (${live.length})</h2>
        ${live.length ? `<div class="card" style="overflow-x:auto"><table class="t stakes-t aadmin">${head}<tbody>${live.map(a => row(a,
          `<a class="btn btn-out btn-sm" href="#/a/${esc(a.code)}">Open</a> <button type="button" class="btn btn-out btn-sm" data-aact="delete" data-code="${esc(a.code)}">Delete</button>`, a.status)).join('')}</tbody></table></div>` : '<p class="muted">No auctions yet.</p>'}
        <h2>Calcutta Auctions: Archived (${gone.length})</h2>
        ${gone.length ? `<div class="card" style="overflow-x:auto"><table class="t stakes-t aadmin">${head.replace('Status', 'Was')}<tbody>${gone.map(a => row(a,
          `<button type="button" class="btn btn-green btn-sm" data-aact="restore" data-code="${esc(a.code)}">Restore</button> <a class="btn btn-out btn-sm" href="#/a/${esc(a.code)}">View</a> <button type="button" class="btn btn-out btn-sm" data-aact="purge" data-code="${esc(a.code)}">Delete Forever</button>`, a.prevStatus)).join('')}</tbody></table></div>`
          : '<p class="muted">Nothing archived. Deleted auctions land here so you can restore them.</p>'}`;
      })()}
      ${(() => {
        const live = allMatches.filter(m => m.status !== 'archived'), gone = allMatches.filter(m => m.status === 'archived');
        const when = m => esc(fmtDate(m.date)) + (m.until !== m.date ? ' – ' + esc(fmtDate(m.until)) : '');
        const stOf = m => m.status === 'closed' ? 'Closed' : m.expiresMs > Date.now() ? 'Open' : 'Ended';
        const row = (m, status, buttons) => `<tr class="noline"><td><a href="#/matches/${m.id}">${esc(m.name)}</a><br><small class="muted">${esc(m.game === 'Other' ? 'Any game' : m.game)} · ${esc(stakeLabel(m))}</small></td>
          <td>${esc(m.city)}, ${esc(m.state)}<br><small class="muted">${when(m)}</small></td><td>${status}</td><td>${m.replyCount || 0} in<br><small class="muted">${m.commentCount || 0} cmts</small></td></tr>
          <tr><td colspan="4" style="padding-top:0"><div class="actbar">${buttons}</div></td></tr>`;
        const head = s => `<thead><tr><th>Player</th><th>Start – End</th><th>${s}</th><th>Activity</th></tr></thead>`;
        return `<h2>Match Finder Posts (${live.length})</h2>
        ${live.length ? `<div class="card" style="overflow-x:auto"><table class="t stakes-t madmin">${head('Status')}<tbody>${live.map(m => row(m, stOf(m),
          `<a class="btn btn-out btn-sm" href="#/matches/${m.id}">View</a> <button type="button" class="btn btn-out btn-sm" data-mmact="archive" data-mid="${m.id}">Delete</button>`)).join('')}</tbody></table></div>` : '<p class="muted">No Match Finder posts yet.</p>'}
        <h2>Match Finder: Archived (${gone.length})</h2>
        ${gone.length ? `<div class="card" style="overflow-x:auto"><table class="t stakes-t madmin">${head('Deleted')}<tbody>${gone.map(m => row(m,
          `By ${m.archivedBy === 'admin' ? 'admin' : 'player'}${m.archivedAt ? `<br><small class="muted">${esc(fmtDate(m.archivedAt.slice(0, 10)))}</small>` : ''}`,
          `<button type="button" class="btn btn-green btn-sm" data-mmact="repost" data-mid="${m.id}">Repost</button> <a class="btn btn-out btn-sm" href="#/matches/${m.id}">View</a> <button type="button" class="btn btn-out btn-sm" data-mmact="purge" data-mid="${m.id}">Delete Forever</button>${m.expiresMs <= Date.now() ? '<br><small class="muted">Dates passed: Repost puts it up for today.</small>' : ''}`)).join('')}</tbody></table></div>`
          : '<p class="muted">Nothing archived. Posts players or you delete land here so you can repost them.</p>'}`;
      })()}
      ${moneyAdminHtml(moneyAdmin)}
      <h2>Recent Sync Runs</h2>
      <table class="t"><thead><tr><th>Started</th><th>Status</th><th>Fetched</th><th>Inserted</th><th>Updated</th><th>Removed</th></tr></thead>
      <tbody>${(summary.recentRuns || []).map(r => `<tr><td>${esc((r.started_at || '').replace('T', ' ').slice(0, 19))}</td><td>${esc(r.status)}</td><td>${r.fetched ?? 0}</td><td>${r.inserted ?? 0}</td><td>${r.updated ?? 0}</td><td>${r.removed ?? 0}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No sync runs yet.</td></tr>'}</tbody></table>
      <h2>➕ Post a Tournament</h2>
      <div id="adminPost">${loading('Loading the form…')}</div>`;

    if (sl) {   // Shot Line invite list: download, copy for BCC, remove
      let slList = sl.list.slice();
      const slMsg = t => { const el = document.getElementById('slMsg'); if (el) el.textContent = t; };
      document.getElementById('slCsv').addEventListener('click', () => {
        if (!slList.length) return slMsg('Nobody on the list yet.');
        const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const csv = 'email,signed_up,where\n' + slList.map(r => [r.email, r.createdAt, spotNames[r.spot] || r.spot || ''].map(q).join(',')).join('\n') + '\n';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = `shot-line-invites-${localIso(new Date())}.csv`; document.body.appendChild(a); a.click(); a.remove();
        slMsg(`✓ Downloaded ${slList.length} email${slList.length === 1 ? '' : 's'}.`);
      });
      document.getElementById('slEmails').addEventListener('click', async () => {
        if (!slList.length) return slMsg('Nobody on the list yet.');
        const text = slList.map(r => r.email).join(', ');
        try { await navigator.clipboard.writeText(text); slMsg(`✓ Copied ${slList.length} emails. Paste them into BCC.`); } catch { window.prompt('Copy this:', text); }
      });
      document.getElementById('slAdmin').addEventListener('click', async e => {
        const email = e.target.getAttribute && e.target.getAttribute('data-sl-remove');
        if (!email || !confirm(`Remove ${email} from the Shot Line invite list?`)) return;
        try {
          await api('/api/admin/shotline-invites/remove', { method: 'POST', body: { email } });
          slList = slList.filter(r => r.email !== email); e.target.closest('tr').remove();
          document.getElementById('slCount').textContent = slList.length; slMsg('✓ Removed ' + email);
        } catch (err) { slMsg('⚠ ' + err.message); }
      });
    }

    document.getElementById('logoutBtn').addEventListener('click', () => {
      const finish = () => { localStorage.removeItem('bat_admin_token'); render(); };
      (async () => {
        try { await fetch('/api/admin/logout', { method: 'POST', signal: AbortSignal.timeout(4000) }); } catch { /* still drop the local token */ }
        try {
          if (window.caches) {
            const keys = await caches.keys();
            await Promise.all(keys.filter(k => k.startsWith('shot-line')).map(k => caches.delete(k)));
          }
          if (navigator.serviceWorker) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.filter(r => r.scope.includes('/admin/shotline')).map(r => r.unregister()));
          }
        } catch { /* the server already rejected the cookie */ }
      })().finally(finish);
    });
    newsletterAdmin();
    practiceAdmin();
    yirAdmin();
    pageViewsAdmin();
    pollAdmin();
    mailAdmin();
    phoneAdmin();
    postFormPage(document.getElementById('adminPost'));
    document.getElementById('syncBtn').addEventListener('click', async () => {
      const m = document.getElementById('syncMsg'); m.textContent = 'Syncing…';
      try { const r = await api('/api/admin/sync', { method: 'POST' }); m.textContent = `Done: ${r.status}${r.message ? ' — ' + r.message : ''}`; }
      catch (e) { m.textContent = 'Error: ' + e.message; }
    });
    const approveCards = async cards => { for (const c of cards) { await api(`/api/admin/tournaments/${c.dataset.id}/approve`, { method: 'POST' }).catch(() => {}); c.remove(); } };
    document.getElementById('promoForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target), plan = f.get('plan'), out = document.getElementById('promoMsg');
      try {
        const r = await api('/api/admin/promotions', { method: 'POST', body: { ref: f.get('ref'), series: plan === 'weekly', days: 30, note: [plan, f.get('note')].filter(Boolean).join(': ') } });
        out.textContent = `✓ Featured: ${r.featured.map(x => x.name + ' (' + fmtDate(x.date) + ')').join(', ')}. Live within a minute.`;
        setTimeout(render, 1500);
      } catch (err) { out.textContent = '⚠ ' + err.message; }
    });
    document.querySelectorAll('.wp-act').forEach(b => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await api(`/api/admin/watch-parties/${Number(b.dataset.id)}/${b.dataset.act === 'approve' ? 'approve' : 'hide'}`, { method: 'POST', body: {} }); render(); } catch (err) { alert(err.message); b.disabled = false; }
    }));
    document.querySelectorAll('.promo-off').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Remove Featured from this listing?')) return;
      try { await api('/api/admin/promotions/remove', { method: 'POST', body: { id: Number(b.dataset.id) } }); render(); } catch (err) { alert(err.message); }
    }));
    document.getElementById('approveAll')?.addEventListener('click', async e => {
      const cards = [...document.querySelectorAll('#pendingList [data-id]')];
      if (!cards.length || !confirm(`Approve all ${cards.length} pending tournaments?`)) return;
      e.target.disabled = true; await approveCards(cards); e.target.remove();
    });
    document.getElementById('pendingList').addEventListener('click', async e => {
      const card = e.target.closest('[data-id]'); if (!card) return;
      if (e.target.classList.contains('act-approve-series')) { await approveCards([...document.querySelectorAll('#pendingList [data-series]')].filter(c => c.dataset.series === card.dataset.series)); return; }
      const id = card.dataset.id;
      if (e.target.classList.contains('act-approve')) await api(`/api/admin/tournaments/${id}/approve`, { method: 'POST' }).catch(() => {});
      else if (e.target.classList.contains('act-reject')) await api(`/api/admin/tournaments/${id}/reject`, { method: 'POST' }).catch(() => {});
      else return;
      card.remove();
    });
    document.querySelectorAll('img[data-trphoto]').forEach(async img => {
      try { const r = await api(`/api/admin/tournament-results/${img.dataset.trphoto}/photo`); if (r.photo) { img.src = r.photo; img.style.cursor = 'zoom-in'; img.onclick = () => window.open().document.write(`<img src="${r.photo}" style="max-width:100%">`); } } catch {}
    });
    document.getElementById('tresAdmin').addEventListener('click', async e => {
      const b = e.target.closest('[data-tract]'); if (!b) return;
      const act = b.dataset.tract;
      if (act === 'delete' && !tapTwice(b, 'tr' + b.dataset.trid, 'Tap again: gone for good')) return;
      try { await api(`/api/admin/tournament-results/${b.dataset.trid}/${act}`, { method: 'POST' }); render(); } catch (err) { b.textContent = err.message; }
    });
    document.querySelectorAll('.aadmin').forEach(tbl => tbl.addEventListener('click', async e => {
      const b = e.target.closest('[data-aact]'); if (!b) return;
      const act = b.dataset.aact;
      if (act !== 'restore' && !tapTwice(b, act + b.dataset.code, act === 'purge' ? 'Tap again: gone for good' : 'Tap again to delete')) return;
      try { await api(`/api/admin/auctions/${b.dataset.code}/${act}`, { method: 'POST' }); render(); } catch (err) { b.textContent = err.message; }
    }));
    document.querySelectorAll('.madmin').forEach(tbl => tbl.addEventListener('click', async e => {
      const b = e.target.closest('[data-mmact]'); if (!b) return;
      const act = b.dataset.mmact;
      if (act !== 'repost' && !tapTwice(b, act + 'm' + b.dataset.mid, act === 'purge' ? 'Tap again: gone for good' : 'Tap again to delete')) return;
      try { await api(`/api/admin/matches/${b.dataset.mid}/${act}`, { method: 'POST' }); render(); } catch (err) { b.textContent = err.message; }
    }));
    wireMoneyAdmin();
  };

  // Two-tap confirm for risky buttons. Browser confirm() popups are silently blocked in some
  // browsers and in-app views, which made those buttons look dead, so confirm in the page instead.
  const armedAt = new Map();
  function tapTwice(btn, key, prompt) {
    const t = armedAt.get(key);
    if (t && Date.now() - t < 5000) { armedAt.delete(key); return true; }
    armedAt.set(key, Date.now());
    if (btn) {
      const old = btn.textContent;
      btn.textContent = prompt; btn.classList.add('armed');
      setTimeout(() => { if (btn.isConnected && btn.classList.contains('armed')) { btn.textContent = old; btn.classList.remove('armed'); } }, 5000);
    }
    return false;
  }

  // ------------------------------------------------------------ STAKING BOARD
  // Records only: the site never holds or moves money. Cash is held by the stakeholder named
  // on each match and paid between people directly.
  const STAKE_KEYS = 'bat_stake_keys';
  function stakeKey(id) { try { return JSON.parse(localStorage.getItem(STAKE_KEYS) || '{}')[id] || ''; } catch { return ''; } }
  function saveStakeKey(id, key) {
    try { const all = JSON.parse(localStorage.getItem(STAKE_KEYS) || '{}'); all[id] = key; localStorage.setItem(STAKE_KEYS, JSON.stringify(all)); } catch { /* ignore */ }
  }
  const pct = n => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
  const cash = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const stakeWhere = s => [s.venue, [s.city, s.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const stakeTitle = s => `${esc(s.player)}${s.opponent ? ` <span class="muted">vs</span> ${esc(s.opponent)}` : ''}`;
  const STAKE_NOTE = `<p class="stake-note">Billiard Action Time keeps records only. It never holds or sends money: stakes are held by the stakeholder named on each match and paid between people directly. You must be 18+ and follow the laws where you play.</p>`;

  function stakeCard(s) {
    const settled = s.status === 'settled';
    const soldPct = s.offered ? Math.min(100, Math.round(s.sold / s.offered * 100)) : 0;
    const onePct = cash(s.bet * 0.01 * s.markup);
    return `<a class="card stakecard${settled ? ' done' : ''}" href="#/stakes/${s.id}">
      <div class="stake-top">
        <span class="stake-tag ${settled ? (s.result === 'won' ? 'won' : 'lost') : ''}">${settled ? (s.result === 'won' ? 'Won' : 'Lost') + (s.score ? ' ' + esc(s.score) : '') : 'Open'} · ${esc(s.game)}</span>
        <span class="muted">${esc(fmtDate(s.date))}${s.time ? ' · ' + esc(fmtTime(s.time)) : ''}</span>
      </div>
      <h3>${stakeTitle(s)}</h3>
      <div class="muted">${[s.race, cash(s.bet) + ' a side', stakeWhere(s)].filter(Boolean).map(esc).join(' · ')}</div>
      ${settled ? '' : `<div class="stake-nums">
        <div><small>Selling</small><b>${pct(s.offered)}</b></div>
        <div><small>Markup</small><b>${s.markup}x</b></div>
        <div><small>1% costs</small><b>${onePct}</b></div>
      </div>
      <div class="stake-bar-label"><span>${pct(s.sold)} of ${pct(s.offered)} sold</span><span class="muted">${s.pieces.length} backer${s.pieces.length === 1 ? '' : 's'}</span></div>
      <div class="stake-bar"><div style="width:${soldPct}%"></div></div>`}
      <div class="muted" style="font-size:14px">Stake held by: <b style="color:var(--text)">${esc(s.stakeholder)}</b></div>
    </a>`;
  }

  async function stakesBoard(params) {
    app.innerHTML = `
      <div class="pagehead"><h1>Staking Board</h1>
        <p>Back a player's action, see how much is sold, and keep a clear record of every piece from rack to payout.</p>
        <div class="actbar" style="margin-top:14px"><a class="btn btn-green" href="#/stakes/new">Post Your Action</a>
        <button class="btn btn-out" id="howBtn" type="button">How It Works</button></div>
      </div>
      <div class="card" id="howBox" hidden style="margin-bottom:18px">
        <ol class="steps3">
          <li><b>A player posts a match:</b> the bet a side, what percent of their action is for sale, any markup, and who is holding the stake money.</li>
          <li><b>Backers claim pieces.</b> A 10% piece of a $1,000-a-side match at 1.1x markup costs $110 and pays back $200 if the player wins.</li>
          <li><b>Pay the stakeholder directly</b> before the match, the way you always have.</li>
          <li><b>After the match</b> the player records the result, and the board shows what each backer is owed and who has been paid.</li>
        </ol>
        ${STAKE_NOTE}
      </div>
      <div class="chips" id="gameChips" style="margin-bottom:16px"></div>
      <div id="stakeList">${loading('Loading the board…')}</div>`;
    document.getElementById('howBtn').addEventListener('click', () => { const b = document.getElementById('howBox'); b.hidden = !b.hidden; });
    let board;
    try { board = await api('/api/stakes'); } catch (e) { document.getElementById('stakeList').innerHTML = errorBox(e.message); return; }
    const games = [...new Set(board.open.map(s => s.game))];
    let pick = params.get('game') || '';
    const draw = () => {
      document.getElementById('gameChips').innerHTML = games.length > 1 ? ['', ...games].map(g =>
        `<button type="button" class="chip stake-filter${g === pick ? ' on' : ''}" data-g="${esc(g)}">${esc(g || 'All')}</button>`).join('') : '';
      const open = board.open.filter(s => !pick || s.game === pick);
      document.getElementById('stakeList').innerHTML = `
        <h2 class="stake-h">Open Action</h2>
        ${open.length ? `<div class="stakegrid">${open.map(stakeCard).join('')}</div>`
          : `<div class="card"><p class="muted" style="margin:0">No open action right now. <a href="#/stakes/new">Post yours</a> and it will show here once approved.</p></div>`}
        ${board.settled.length ? `<h2 class="stake-h">Recent Results</h2><div class="stakegrid">${board.settled.map(stakeCard).join('')}</div>` : ''}
        ${STAKE_NOTE}`;
    };
    draw();
    document.getElementById('gameChips').addEventListener('click', e => {
      const b = e.target.closest('[data-g]'); if (!b) return;
      pick = b.dataset.g; draw();
    });
  }

  async function stakePostForm(params = new URLSearchParams()) {
    app.innerHTML = `
      <div class="crumbs"><a href="#/stakes">Staking Board</a> / Post Your Action</div>
      <div class="pagehead"><h1>Post Your Action</h1><p>Offer backers a piece of your match. Posts are reviewed before they go on the board.</p></div>
      <form class="card" id="stakeForm">
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Player (you) *</label><input name="player" required maxlength="60"></div>
          <div class="fg"><label class="f">Opponent</label><input name="opponent" maxlength="60"></div>
        </div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Game</label><select name="game">${GAMES.map(g => `<option>${esc(g)}</option>`).join('')}</select></div>
          <div class="fg"><label class="f">Race</label><input name="race" maxlength="40" placeholder="e.g. Race to 11"></div>
        </div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Date *</label><input name="date" type="date" required></div>
          <div class="fg"><label class="f">Time</label><input name="time" type="time"></div>
        </div>
        <div class="row3">
          <div class="fg"><label class="f">Bet a side ($) *</label><input name="bet" type="number" min="1" step="1" required inputmode="numeric"></div>
          <div class="fg"><label class="f">% for sale *</label><input name="offered" type="number" min="1" max="100" step="1" required inputmode="numeric"></div>
          <div class="fg"><label class="f">Markup</label><input name="markup" type="number" min="1" max="2" step="0.05" value="1"></div>
        </div>
        <p class="muted" id="stakeCalc" style="font-size:14px"></p>
        <div class="fg"><label class="f">Pool hall</label><input name="venue" maxlength="120"></div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">City</label><input name="city" maxlength="80"></div>
          <div class="fg"><label class="f">State</label><select name="state" id="stakeState"><option value="">Select a state</option></select></div>
        </div>
        <div class="fg"><label class="f">Who is holding the stake money? *</label><input name="stakeholder" required maxlength="80" placeholder="e.g. the house man, or a friend both sides trust"></div>
        <div class="fg"><label class="f">How backers can reach you</label><input name="contact" maxlength="120" placeholder="Phone, Facebook, or Instagram handle (shown publicly)"></div>
        <div class="fg"><label class="f">Notes</label><textarea name="notes" maxlength="500" rows="3"></textarea></div>
        <input type="hidden" name="moneyMatchId" id="stakeMm" value="">
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;font-size:14px"><input type="checkbox" required style="margin-top:4px"> I understand this site only keeps records and does not hold or send money. I'm 18+ and follow the laws where I play.</label>
        <div id="stakeMsg"></div>
        <button class="btn btn-green" type="submit">Submit for Review</button>
      </form>`;
    loadPlaces().then(p => {
      const sel = document.getElementById('stakeState');
      if (sel) for (const s of p.states) sel.insertAdjacentHTML('beforeend', `<option value="${esc(s.code)}">${esc(s.name)}</option>`);
    }).catch(() => {});
    const form = document.getElementById('stakeForm');
    // Selling pieces for a Money Match: fill in what we know about the match.
    if (params.get('mm')) api('/api/money-matches/' + encodeURIComponent(params.get('mm'))).then(r => {
      const m = r.match; if (!m || !form.isConnected) return;
      form.moneyMatchId.value = m.id;
      form.insertAdjacentHTML('afterbegin', `<div class="card" style="background:#fff4d6;border-color:#f3c34a;margin-bottom:12px;padding:10px 12px">💰 For the money match <b>${esc(m.player1)} vs ${esc(m.player2)}</b> (${esc(fmtDate(m.date))}). Enter which player you are below.</div>`);
      form.opponent.placeholder = `${m.player1} or ${m.player2}`;
      const set = (n, val) => { if (form.elements[n] && val != null && !form.elements[n].value) form.elements[n].value = val; };
      set('game', m.game); set('race', m.race ? 'Race to ' + m.race : null); set('date', m.date); set('time', m.time); set('venue', m.room); set('city', m.city);
      loadPlaces().then(() => setTimeout(() => { if (form.state) form.state.value = m.state; }, 50)).catch(() => {});
    }).catch(() => {});
    const calc = () => {
      const f = new FormData(form), bet = Number(f.get('bet')), mk = Number(f.get('markup')) || 1;
      document.getElementById('stakeCalc').textContent = bet > 0 ? `Each 1% costs a backer ${cash(bet * 0.01 * mk)} and pays back ${cash(bet * 0.02)} if you win.` : '';
    };
    form.addEventListener('input', calc);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      const msg = document.getElementById('stakeMsg');
      try {
        const r = await api('/api/stakes', { method: 'POST', body });
        saveStakeKey(r.id, r.manageKey);
        const link = `${location.origin}/#/stakes/${r.id}?key=${encodeURIComponent(r.manageKey)}`;
        app.innerHTML = `
          <div class="pagehead"><h1>Submitted</h1><p>Your match goes on the Staking Board as soon as it's approved.</p></div>
          <div class="card">
            <h3 style="margin-bottom:8px">Save your private link</h3>
            <p class="muted">You'll use it to record the result and mark backers paid. It's saved on this phone too, but keep a copy in case you switch devices. Don't share it.</p>
            <input id="mkLink" readonly value="${esc(link)}">
            <div class="actbar" style="margin-top:12px"><button class="btn btn-blue" id="copyLink" type="button">Copy Link</button><a class="btn btn-out" href="#/stakes/${r.id}">View Match</a></div>
          </div>`;
        document.getElementById('copyLink').addEventListener('click', async () => {
          const el = document.getElementById('mkLink'); el.select();
          try { await navigator.clipboard.writeText(link); } catch { document.execCommand && document.execCommand('copy'); }
          document.getElementById('copyLink').textContent = 'Copied';
        });
      } catch (err) { msg.innerHTML = errorBox(err.message); }
    });
  }

  async function stakeDetail(params, id) {
    const fromLink = params.get('key');
    if (fromLink) { saveStakeKey(id, fromLink); history.replaceState(null, '', `#/stakes/${id}`); }
    const key = fromLink || stakeKey(id);
    const headers = {};
    if (key) headers['X-Manage-Key'] = key;
    if (adminToken()) headers.Authorization = 'Bearer ' + adminToken();
    const call = (path, opts = {}) => api(path, { ...opts, headers });
    app.innerHTML = loading('Loading match…');
    let s;
    try { s = await call('/api/stakes/' + id); } catch { app.innerHTML = errorBox('Match not found.'); return; }
    const settled = s.status === 'settled';
    const won = settled && s.result === 'won';
    // One "paid" switch per backer. Before a win it tracks the backer paying for their piece;
    // after a win it tracks the backer's payout being sent.
    const isPaid = p => (won ? p.paid : p.paidIn);
    const paidChip = p => won ? (p.paid ? '<span class="chip g">Paid out</span>' : '<span class="chip gold">Owed</span>')
      : s.canManage ? (p.paidIn ? '<span class="chip g">Paid</span>' : '<span class="chip gold">Not paid yet</span>') : '';
    const pieceRows = s.pieces.map(p => `<tr data-pid="${p.id}">
        <td>${esc(p.backer)}${s.canManage && p.contact ? `<br><small class="muted">${esc(p.contact)}</small>` : ''}</td>
        <td>${pct(p.percent)}</td><td>${cash(p.cost)}</td>
        <td>${settled ? (won ? `<b>${cash(p.returnIfWon)}</b>` : '$0') : cash(p.returnIfWon)} ${paidChip(p)}
          ${s.canManage ? `<div class="actbar" style="margin-top:6px">
            <button type="button" class="btn ${isPaid(p) ? 'btn-out' : 'btn-green'} btn-sm" data-act="${won ? (p.paid ? 'unpaid' : 'paid') : (p.paidIn ? 'unpaidin' : 'paidin')}">${isPaid(p) ? 'Undo Paid' : won ? 'Mark Paid Out' : 'Mark Paid'}</button>
            ${settled ? '' : '<button type="button" class="btn btn-out btn-sm" data-act="remove">Remove</button>'}</div>` : ''}</td>
      </tr>`).join('');
    const allPaid = s.pieces.length && s.pieces.every(isPaid);
    app.innerHTML = `
      <div class="crumbs"><a href="#/stakes">Staking Board</a> / ${esc(s.player)}</div>
      <div class="card">
        <div class="stake-top"><span class="stake-tag ${settled ? (s.result === 'won' ? 'won' : 'lost') : ''}">${
          { pending: 'Waiting for approval', archived: 'Archived: hidden from the board', open: 'Open', settled: (s.result === 'won' ? 'Won' : 'Lost') + (s.score ? ' ' + esc(s.score) : ''), cancelled: 'Cancelled', rejected: 'Not approved' }[s.status] || esc(s.status)} · ${esc(s.game)}</span></div>
        <h1 class="dtitle" style="margin-top:8px">${stakeTitle(s)}</h1>
        <table class="t"><tbody>
          <tr><th>When</th><td>${esc(fmtDate(s.date))}${s.time ? ' at ' + esc(fmtTime(s.time)) : ''}</td></tr>
          ${stakeWhere(s) ? `<tr><th>Where</th><td>${esc(stakeWhere(s))}</td></tr>` : ''}
          ${s.race ? `<tr><th>Race</th><td>${esc(s.race)}</td></tr>` : ''}
          <tr><th>Bet</th><td>${cash(s.bet)} a side</td></tr>
          <tr><th>Selling</th><td>${pct(s.offered)} of the action at ${s.markup}x markup · each 1% costs ${cash(s.bet * 0.01 * s.markup)}</td></tr>
          <tr><th>Sold</th><td>${pct(s.sold)} · ${pct(s.remaining)} left</td></tr>
          <tr><th>Stake held by</th><td>${esc(s.stakeholder)}</td></tr>
          ${s.contact ? `<tr><th>Reach the player</th><td>${esc(s.contact)}</td></tr>` : ''}
        </tbody></table>
        ${s.notes ? `<p style="margin-top:12px">${esc(s.notes)}</p>` : ''}
      </div>

      <h2 class="stake-h">Backers</h2>
      ${s.pieces.length ? `<div class="card" style="overflow-x:auto"><table class="t stakes-t"><thead><tr><th>Backer</th><th>Piece</th><th>Cost</th><th>${settled ? 'Owed' : 'Pays if won'}</th></tr></thead><tbody id="pieceRows">${pieceRows}</tbody></table>
        ${s.canManage ? `<div class="actbar allpaid">${allPaid ? `<span class="chip g">✓ Everyone is paid</span>` : `<button type="button" class="btn btn-green" id="allPaidBtn">Everyone Is Paid</button><small class="muted">${won ? 'Marks every backer\'s payout as sent.' : 'Marks every backer as paid for their piece.'}</small>`}</div>` : ''}</div>`
        : '<div class="card"><p class="muted" style="margin:0">No backers yet.</p></div>'}

      ${s.status === 'open' && s.remaining > 0 ? `
      <h2 class="stake-h">Claim a Piece</h2>
      <form class="card" id="claimPiece">
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Your name *</label><input name="backer" required maxlength="60"></div>
          <div class="fg"><label class="f">Percent (1 to ${s.remaining}) *</label><input name="percent" type="number" min="1" max="${s.remaining}" step="1" required inputmode="numeric"></div>
        </div>
        <div class="fg"><label class="f">Phone or handle (only the player sees this)</label><input name="contact" maxlength="120"></div>
        <p class="muted" id="pieceCalc" style="font-size:14px"></p>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;font-size:14px"><input type="checkbox" required style="margin-top:4px"> I'll pay ${esc(s.stakeholder)} directly. This site doesn't hold or send money. I'm 18+.</label>
        <div id="pieceMsg"></div>
        <button class="btn btn-green" type="submit">Claim Piece</button>
      </form>` : ''}

      ${s.canManage && ['open', 'settled'].includes(s.status) ? `
      <h2 class="stake-h">Record the Result</h2>
      <form class="card" id="resultForm">
        <p class="muted">Only you can see this, because you posted the match${adminToken() ? ' (or you are logged in as Admin)' : ''}.</p>
        <div class="row3">
          <div class="fg"><label class="f">Result</label><select name="result"><option value="won"${s.result === 'won' ? ' selected' : ''}>Won</option><option value="lost"${s.result === 'lost' ? ' selected' : ''}>Lost</option><option value="cancelled">Cancelled / didn't play</option></select></div>
          <div class="fg"><label class="f">Score</label><input name="score" maxlength="20" placeholder="e.g. 11-7" value="${esc(s.score || '')}"></div>
        </div>
        <div id="resultMsg"></div>
        <button class="btn btn-blue" type="submit">Save Result</button>
      </form>` : ''}
      ${STAKE_NOTE}`;

    const claim = document.getElementById('claimPiece');
    if (claim) {
      claim.addEventListener('input', () => {
        const n = Number(new FormData(claim).get('percent'));
        document.getElementById('pieceCalc').textContent = n > 0 ? `${pct(n)} costs ${cash(s.bet * n / 100 * s.markup)} and pays back ${cash(s.bet * 2 * n / 100)} if ${s.player} wins.` : '';
      });
      claim.addEventListener('submit', async e => {
        e.preventDefault();
        try { await api(`/api/stakes/${id}/pieces`, { method: 'POST', body: Object.fromEntries(new FormData(claim)) }); render(); }
        catch (err) { document.getElementById('pieceMsg').innerHTML = errorBox(err.message); }
      });
    }
    const resultForm = document.getElementById('resultForm');
    if (resultForm) resultForm.addEventListener('submit', async e => {
      e.preventDefault();
      try { await call(`/api/stakes/${id}/result`, { method: 'POST', body: Object.fromEntries(new FormData(resultForm)) }); render(); }
      catch (err) { document.getElementById('resultMsg').innerHTML = errorBox(err.message); }
    });
    const allBtn = document.getElementById('allPaidBtn');
    if (allBtn) allBtn.addEventListener('click', async () => {
      if (!tapTwice(allBtn, 'allpaid' + id, 'Tap again to confirm')) return;
      try { await call(`/api/stakes/${id}/allpaid`, { method: 'POST' }); render(); } catch (err) { allBtn.textContent = err.message; }
    });
    const rows = document.getElementById('pieceRows');
    if (rows && s.canManage) rows.addEventListener('click', async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const pid = b.closest('[data-pid]').dataset.pid;
      if (b.dataset.act === 'remove' && !tapTwice(b, 'rm' + pid, 'Tap again to remove')) return;
      try { await call(`/api/stakes/${id}/pieces/${pid}/${b.dataset.act}`, { method: 'POST' }); render(); } catch (err) { alert(err.message); }
    });
  }

  // The Staking Board was replaced by Tournament Results (Dec 2026); old links land on the new page.
  routes['/stakes'] = async () => { history.replaceState(null, '', '/tournament-results'); return resultsBoard(new URLSearchParams()); };

  // ------------------------------------------------------- TOURNAMENT RESULTS
  // People send in results (winners, payouts); they show here once the admin approves them.
  const placeLabel = n => ['1st', '2nd', '3rd'][n - 1] || n + 'th';
  const medal = n => ['🥇', '🥈', '🥉'][n - 1] || '';
  function resultCard(r, { admin = false } = {}) {
    const where = [r.venue, [r.city, r.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
    return `<div class="card result-card" style="margin-bottom:12px">
      <div style="display:flex;gap:12px;align-items:flex-start">
        ${r.hasPhoto ? (admin
          ? `<img data-trphoto="${r.id}" alt="Photo sent with this result" style="width:92px;height:92px;object-fit:cover;border-radius:10px;flex:none;background:#ddd">`
          : `<a href="/tournament-results/photo/${r.id}.img" target="_blank" rel="noopener"><img src="/tournament-results/photo/${r.id}.img" alt="Photo from ${esc(r.name)}" loading="lazy" style="width:92px;height:92px;object-fit:cover;border-radius:10px;flex:none"></a>`) : ''}
        <div style="min-width:0">
          <h3 style="margin:0 0 2px">${esc(r.name)}</h3>
          <p style="margin:0 0 2px;font-size:14px;font-weight:600">📍 ${esc(where)}</p>
          <p class="muted" style="margin:0 0 6px;font-size:14px">${esc(fmtDate(r.date))}${r.game ? ' · ' + esc(r.game) : ''}${r.players ? ` · ${r.players} ${/&| and |\//.test((r.places[0] || {}).name || '') ? 'teams' : 'players'}` : ''}${r.entry ? ` · ${esc(r.entry)} entry` : ''}${r.added ? ` · ${esc(r.added)} added` : ''}</p>
          <ul style="list-style:none;padding:0;margin:0">${r.places.map(p => `<li style="margin:2px 0">${medal(p.place)} <b>${placeLabel(p.place)}:</b> ${esc(p.name)}${p.payout ? ` <span class="muted">(${esc(p.payout)})</span>` : ''}</li>`).join('')}</ul>
          ${r.url ? `<p style="margin:6px 0 0;font-size:13px"><a href="${esc(r.url)}" target="_blank" rel="noopener nofollow">${r.source === 'digitalpool' ? 'Full bracket on DigitalPool' : 'Full results and recap'} ↗</a></p>` : ''}
        </div>
      </div>
    </div>`;
  }
  // Results tab: a tab for each month (newest first), a state picker, results grouped by day (newest first).
  const monthName = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  const dayName = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  async function resultsBoard(params) {
    // A link from the email (?r=<id>): show that result first, then the rest of its state for that month.
    let focus = null;
    if (params.get('r')) {
      try { focus = await api('/api/tournament-result?id=' + encodeURIComponent(params.get('r'))); } catch {}
      if (focus) { const q = new URLSearchParams({ month: focus.date.slice(0, 7), state: focus.state }); history.replaceState(null, '', '/tournament-results?' + q); params = q; }
    }
    const state = (params.get('state') || '').toUpperCase();
    const month = /^\d{4}-\d{2}$/.test(params.get('month') || '') ? params.get('month') : '';
    app.innerHTML = `
      <div class="pagehead"><h1>Tournament Results</h1>
        <p>Winners and payouts from pool tournaments around the country, by month. Pick a month and a state.</p>
        <div class="actbar" style="margin-top:14px"><a class="btn btn-green" href="/tournament-results/new">Post Tournament Results</a></div></div>
      <div class="tr-pick">
        <div class="fg"><label class="f" for="trMonth">Month</label><select id="trMonth"></select></div>
        <div class="fg"><label class="f" for="trState">State</label><select id="trState"><option value="">All states</option></select></div>
      </div>
      ${focus ? `<div class="tr-focus"><p class="tr-focus-lab">🏆 The result you clicked</p>${resultCard(focus)}</div>` : ''}
      <p class="muted" id="trCount" style="margin:4px 0 10px"></p>
      <div id="trList">${loading()}</div>`;
    const go = (m, st) => { const q = new URLSearchParams(); if (m) q.set('month', m); if (st) q.set('state', st); history.pushState(null, '', '/tournament-results' + (q.toString() ? '?' + q : '')); resultsBoard(q); };
    const q = new URLSearchParams({ limit: '60' }); if (month) q.set('month', month); if (state) q.set('state', state);
    let data;
    try { data = await api('/api/tournament-results?' + q); }
    catch (e) { document.getElementById('trList').innerHTML = errorBox(e.message); return; }
    const names = {};
    try { (await loadPlaces()).states.forEach(s => { names[s.code] = s.name; }); } catch {}
    const msel = document.getElementById('trMonth');
    msel.innerHTML = (data.months.length ? data.months : [{ month: data.month, count: 0 }]).map(m => `<option value="${esc(m.month)}">${esc(monthName(m.month))} (${m.count.toLocaleString()})</option>`).join('');
    msel.value = data.month;
    msel.addEventListener('change', () => go(msel.value, state));
    const sel = document.getElementById('trState');
    for (const s of data.states) sel.insertAdjacentHTML('beforeend', `<option value="${esc(s.state)}">${esc(names[s.state] || s.state)} (${s.count.toLocaleString()})</option>`);
    if (state && !data.states.some(s => s.state === state)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(state)}">${esc(names[state] || state)}</option>`);
    sel.value = state;
    sel.addEventListener('change', () => go(data.month, sel.value));
    document.getElementById('trCount').textContent = `${data.total.toLocaleString()} result${data.total === 1 ? '' : 's'} in ${monthName(data.month)}${state ? ' · ' + (names[state] || state) : ''}`;
    const list = document.getElementById('trList');
    if (!data.results.length) {
      list.innerHTML = `<div class="card"><p style="margin:0 0 10px">No results${state ? ' for ' + esc(names[state] || state) : ''} in ${esc(monthName(data.month))} yet. Ran or played in a tournament?</p><a class="btn btn-green" href="/tournament-results/new${state ? '?state=' + encodeURIComponent(state) : ''}">Post the winners free →</a></div>`;
      return;
    }
    let lastDay = '', shown = 0;
    const add = rows => {
      let h = '';
      for (const r of rows) { if (r.date !== lastDay) { lastDay = r.date; h += `<h2 class="tr-day">${esc(dayName(r.date))}</h2>`; } h += resultCard(r); }
      list.querySelector('.tr-more')?.remove();
      list.insertAdjacentHTML('beforeend', h);
      shown += rows.length;
      if (shown < data.total) {
        list.insertAdjacentHTML('beforeend', `<div class="tr-more" style="text-align:center;margin:14px 0"><button type="button" class="btn btn-out">Show more (${(data.total - shown).toLocaleString()} left)</button></div>`);
        list.querySelector('.tr-more button').addEventListener('click', async e => {
          e.target.disabled = true; e.target.textContent = 'Loading…';
          const q2 = new URLSearchParams({ month: data.month, offset: String(shown), limit: '60' }); if (state) q2.set('state', state);
          try { add((await api('/api/tournament-results?' + q2)).results); } catch (err) { e.target.textContent = err.message; }
        });
      }
    };
    list.innerHTML = '';
    add(data.results);
  }
  function resultsForm(params = new URLSearchParams()) {
    const today = new Date().toISOString().slice(0, 10);
    app.innerHTML = `
      <div class="crumbs"><a href="/tournament-results">Tournament Results</a> / Post Results</div>
      <div class="pagehead"><h1>Post Tournament Results</h1><p>Send in the results of a tournament. We check every result before it goes on the site.</p></div>
      <form class="card" id="trForm" novalidate>
        <div class="fg"><label class="f" for="trfState">State *</label><select name="state" id="trfState" required><option value="">Select a state</option></select></div>
        <div class="fg"><label class="f" for="trfVenue">Name of venue *</label><input name="venue" id="trfVenue" required maxlength="120" placeholder="e.g. Eastside Billiards"></div>
        <div class="fg"><label class="f" for="trfCity">City *</label><input name="city" id="trfCity" required maxlength="80"></div>
        <div class="fg"><label class="f" for="trfName">Tournament name *</label><input name="name" id="trfName" required maxlength="150" placeholder="e.g. Saturday Night 9-Ball"></div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f" for="trfDate">Date played *</label><input name="date" id="trfDate" type="date" required max="${today}"></div>
          <div class="fg"><label class="f" for="trfGame">Game *</label><select name="game" id="trfGame" required><option value="">Select</option>${GAMES.map(g => `<option>${esc(g)}</option>`).join('')}</select></div>
        </div>
        <div class="fg"><label class="f" for="trfPlayers">Number of players</label><input name="players" id="trfPlayers" type="number" min="2" max="5000" step="1" inputmode="numeric"></div>
        ${[1, 2, 3].map(n => `<div class="two" style="margin-top:0">
          <div class="fg"><label class="f" for="trf${n}n">${medal(n)} ${placeLabel(n)} place name${n === 1 ? ' *' : ''}</label><input name="${['first', 'second', 'third'][n - 1]}Name" id="trf${n}n" maxlength="300" placeholder="Doubles or teams: list every player" ${n === 1 ? 'required' : ''}></div>
          <div class="fg"><label class="f" for="trf${n}p">${placeLabel(n)} place payout</label><input name="${['first', 'second', 'third'][n - 1]}Pay" id="trf${n}p" maxlength="30" placeholder="e.g. $500"></div>
        </div>`).join('')}
        <div class="fg"><label class="f" for="trfPhoto">Photo of the winner or the payout board (optional)</label><input type="file" id="trfPhoto" accept="image/png,image/jpeg,image/webp">
          <img id="trfPreview" alt="" hidden style="max-width:160px;margin-top:8px;border-radius:8px"></div>
        <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
        <p class="muted" style="font-size:14px;margin:0 0 8px">Your name and email stay private and are never shown on the site. We use your email only to check the result.</p>
        <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><label for="trfWeb">Leave this empty</label><input name="website" id="trfWeb" tabindex="-1" autocomplete="off"></div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f" for="trfSub">Your name *</label><input name="submitterName" id="trfSub" required maxlength="80" autocomplete="name"></div>
          <div class="fg"><label class="f" for="trfEmail">Your email *</label><input name="submitterEmail" id="trfEmail" type="email" required maxlength="200" autocomplete="email"></div>
        </div>
        <div id="trMsg" role="alert" style="margin:8px 0"></div>
        <button class="btn btn-green" type="submit">Submit Results</button>
      </form>`;
    loadPlaces().then(p => {
      const sel = document.getElementById('trfState');
      if (sel) for (const s of p.states) sel.insertAdjacentHTML('beforeend', `<option value="${esc(s.code)}">${esc(s.name)}</option>`);
      if (sel && params.get('state')) sel.value = params.get('state').toUpperCase();
    }).catch(() => {});
    const form = document.getElementById('trForm'), msg = document.getElementById('trMsg');
    for (const k of ['venue', 'city']) if (params.get(k)) form.elements[k].value = params.get(k).slice(0, k === 'venue' ? 120 : 80);
    let photo = null;
    document.getElementById('trfPhoto').addEventListener('change', async e => {
      const f = e.target.files[0], pv = document.getElementById('trfPreview');
      photo = null; pv.hidden = true;
      if (!f) return;
      try { photo = await shrinkImage(f, 1400); pv.src = photo; pv.hidden = false; msg.textContent = ''; }
      catch (err) { msg.textContent = '⚠ ' + err.message; e.target.value = ''; }
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const bad = [...form.elements].find(el => el.required && !String(el.value).trim());
      if (bad) { msg.textContent = '⚠ Please fill in: ' + (form.querySelector(`label[for="${bad.id}"]`)?.textContent || 'the required fields').replace(/[*🥇]/g, '').trim(); bad.focus(); return; }
      const body = Object.fromEntries(new FormData(form));
      if (photo) body.photo = photo;
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true; msg.textContent = 'Sending…';
      try {
        await api('/api/tournament-results', { method: 'POST', body });
        app.innerHTML = `<div class="pagehead"><h1>Thanks, results received!</h1>
          <p>We'll check them and post them on the Tournament Results page, usually within a day.</p></div>
          <div class="actbar"><a class="btn btn-green" href="/tournament-results/new">Post Another</a> <a class="btn btn-out" href="/tournament-results">See Tournament Results</a></div>`;
        window.scrollTo(0, 0);
      } catch (err) { msg.textContent = '⚠ ' + err.message; btn.disabled = false; }
    });
  }
  routes['/tournament-results'] = async (params, id) => (id === 'new' ? resultsForm(params) : resultsBoard(params));

  function adminResultCard(r, actions) {
    const label = { approve: 'Approve', hide: 'Hide', delete: 'Delete' };
    return `<div class="card" style="margin-bottom:10px">
      ${resultCard(r, { admin: true }).replace(/^<div class="card result-card"[^>]*>|<\/div>\s*$/g, '')}
      <p class="muted" style="font-size:13px;margin:8px 0">Sent by ${esc(r.submitterName)} · <a href="mailto:${esc(r.submitterEmail)}">${esc(r.submitterEmail)}</a> · ${esc(r.createdAt)} UTC</p>
      <div class="actbar">${actions.map(a => `<button type="button" class="btn ${a === 'approve' ? 'btn-green' : 'btn-out'} btn-sm" data-tract="${a}" data-trid="${r.id}">${label[a]}</button>`).join(' ')}</div>
    </div>`;
  }
  function adminStakeRow(p, buttons, archived = false) {
    const st = archived ? (p.prevStatus || '') : p.status;
    const today = new Date().toISOString().slice(0, 10);
    const label = p.status === 'settled' || (archived && p.result) ? (p.result === 'won' ? 'Won' : 'Lost') + (p.score ? ' ' + p.score : '')
      : st === 'cancelled' ? 'Cancelled' : p.date < today ? 'Open · date passed' : 'Open';
    const paid = p.pieces.length ? `${p.pieces.filter(x => (p.result === 'won' ? x.paid : x.paidIn)).length}/${p.pieces.length} paid` : '';
    return `<tr class="noline"><td><b>${esc(p.player)}${p.opponent ? ' vs ' + esc(p.opponent) : ''}</b><br><small class="muted">${esc(fmtDate(p.date))} · ${esc(p.game)} · ${cash(p.bet)} a side</small></td>
      <td>${esc(label)}</td><td>${pct(p.sold)} of ${pct(p.offered)}</td><td>${p.pieces.length}${paid ? `<br><small class="muted">${paid}</small>` : ''}</td></tr>
      <tr><td colspan="4" style="padding-top:0"><div class="actbar">${buttons}</div></td></tr>`;
  }

  // ------------------------------------------------------------ MONEY MATCHES
  // Big challenge matches. Each match has its own server page (/money-match/<slug>) with the
  // flyer, fan vote, comments, staking and share graphic; the app has the list, the home-page
  // spotlight, the red banner, the post form (reads the flyer) and the admin tools.
  let moneyCache = null;
  function loadMoney(force) {
    if (force || !moneyCache || Date.now() - moneyCache.at > 60_000) moneyCache = { at: Date.now(), p: api('/api/money-matches').catch(e => { moneyCache = null; throw e; }) };
    return moneyCache.p;
  }
  const mmGame = m => (m.game && m.game !== 'Other' ? m.game : 'Pool');
  const mmShortDate = iso => { const [y, mo, d] = iso.split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
  const mmPoster = m => (m.flyerUrl ? `<img src="${esc(m.flyerUrl)}" alt="Flyer: ${esc(m.player1)} vs ${esc(m.player2)}" loading="lazy">`
    : `<div class="mm-poster"><b>${esc(mmGame(m).toUpperCase())}</b><span>MONEY MATCH</span><i>${esc(m.player1)}</i><em>VS</em><i>${esc(m.player2)}</i></div>`);
  const mmScore = m => { if (!m.winner) return ''; const [w, l, ws, ls] = m.winner === 1 ? [m.player1, m.player2, m.score1, m.score2] : [m.player2, m.player1, m.score2, m.score1]; return `🏆 <b>${esc(w)}</b> beat ${esc(l)} ${ws}–${ls}`; };
  function mmCardHtml(m) {
    return `<a class="card mm-card" href="${esc(m.path)}"><div class="mm-thumb">${mmPoster(m)}</div>
      <div><b class="mm-card-title">${esc(m.player1)} vs ${esc(m.player2)}</b>
      <div class="mm-card-facts">🎱 ${esc(mmGame(m))}${m.race ? ` · Race to ${m.race}` : ''}${m.stakes ? `<br>💰 <b>${esc(m.stakes)}</b> on the line` : ''}<br>📅 ${esc(mmShortDate(m.date))}${m.time ? ' · ' + esc(fmtTime(m.time)) : ''}<br>📍 ${esc(m.city)}, ${esc(m.state)}</div>
      ${m.winner ? `<div class="mm-result-line">${mmScore(m)}</div>` : m.isToday ? '<span class="live">TODAY</span>' : ''}</div></a>`;
  }
  // live countdown boxes; stops by itself once the element leaves the page
  function startCountdown(el, m) {
    const [y, mo, d] = m.date.split('-').map(Number), [h, mi] = (m.time || '19:00').split(':').map(Number);
    const at = new Date(y, mo - 1, d, h, mi).getTime();
    const tick = () => {
      if (!el.isConnected) return clearInterval(timer);
      const ms = at - Date.now();
      if (ms <= 0) { el.innerHTML = ms > -6 * 3600e3 ? '<span class="live">HAPPENING NOW</span>' : ''; return; }
      const s = Math.floor(ms / 1000);
      el.innerHTML = [[Math.floor(s / 86400), 'DAYS'], [Math.floor(s % 86400 / 3600), 'HRS'], [Math.floor(s % 3600 / 60), 'MIN'], [s % 60, 'SEC']]
        .map(([v, l]) => `<div><b>${l === 'DAYS' ? v : String(v).padStart(2, '0')}</b><span>${l}</span></div>`).join('');
    };
    const timer = setInterval(tick, 1000); tick();
  }
  // One-time injected CSS for the home-page money-match slider chrome (arrows/dots/track).
  // Injected from JS rather than added to styles.css so this works regardless of what's
  // already in that file -- the per-slide content below reuses the existing mm-spot/mm-spot-img/
  // mm-spot-body/mm-badge/mm-chips/mm-count classes untouched, so their look doesn't change.
  function ensureMmSpotSliderCss() {
    if (document.getElementById('mmSpotSliderCss')) return;
    const style = document.createElement('style');
    style.id = 'mmSpotSliderCss';
    style.textContent = `
      .mm-spot-wrap{position:relative;overflow:hidden}
      .mm-spot-track{display:flex;transition:transform .45s ease}
      .mm-spot-track.notransition{transition:none}
      .mm-spot-track>.mm-spot{flex:0 0 100%;min-width:0}
      .mm-spot-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:2;background:rgba(0,0,0,.45);
        color:#fff;border:none;width:34px;height:34px;border-radius:50%;font-size:20px;line-height:1;cursor:pointer;
        display:flex;align-items:center;justify-content:center}
      .mm-spot-nav:hover{background:rgba(0,0,0,.65)}
      .mm-spot-nav.prev{left:8px}
      .mm-spot-nav.next{right:8px}
      .mm-spot-dots{display:flex;justify-content:center;gap:6px;margin-top:8px}
      .mm-dot{width:8px;height:8px;border-radius:50%;border:none;background:#d0d5dd;padding:0;cursor:pointer}
      .mm-dot.on{background:#144b2e}
    `;
    document.head.appendChild(style);
  }

  async function homeMoneySpot() {
    const box = document.getElementById('mmSpot');
    if (!box) return;
    let d; try { d = await loadMoney(); } catch { return; }
    if (!box.isConnected) return;
    const list = [];
    if (d.spotlight) list.push(d.spotlight);
    for (const m of d.upcoming || []) if (!list.some(x => x.id === m.id)) list.push(m);
    if (!list.length) return;
    ensureMmSpotSliderCss();

    let idx = 0, rotateTimer = null, touchX = null;

    function slideHtml(m) {
      return `<section class="mm-spot">
        <a class="mm-spot-img" href="${esc(m.path)}">${mmPoster(m)}<span class="mm-badge">💰 ${m.featured ? 'MONEY MATCH OF THE WEEK' : 'NEXT MONEY MATCH'}</span></a>
        <div class="mm-spot-body"><h2>${esc(m.player1)} <em>VS</em> ${esc(m.player2)}</h2>
          <div class="mm-chips"><span>🎱 ${esc(mmGame(m))}</span>${m.race ? `<span>🏁 Race to ${m.race}</span>` : ''}${m.stakes ? `<span>💰 ${esc(m.stakes)}</span>` : ''}<span>📅 ${esc(mmShortDate(m.date))}${m.time ? ' · ' + esc(fmtTime(m.time)) : ''}</span><span>📍 ${esc(m.city)}, ${esc(m.state)}</span></div>
          <div class="mm-count" id="mmSpotCount"></div>
          <div class="actbar"><a class="btn btn-gold" href="${esc(m.path)}" style="flex:1">See the Match</a><a class="btn btn-out" href="${esc(m.path)}#vote" style="flex:1">Who Ya Got?</a></div>
        </div></section>`;
    }

    box.innerHTML = `<div class="mm-spot-wrap">
      <div class="mm-spot-track" id="mmSpotTrack">${list.map(slideHtml).join('')}</div>
      ${list.length > 1 ? `<button type="button" class="mm-spot-nav prev" id="mmSpotPrev" aria-label="Previous money match">‹</button>
      <button type="button" class="mm-spot-nav next" id="mmSpotNext" aria-label="Next money match">›</button>
      <div class="mm-spot-dots" id="mmSpotDots">${list.map((_, i) => `<button type="button" class="mm-dot${i === 0 ? ' on' : ''}" data-i="${i}" aria-label="Go to money match ${i + 1}"></button>`).join('')}</div>` : ''}
    </div>`;

    const track = document.getElementById('mmSpotTrack');

    const startedCountdown = new Set(); // only start each slide's live countdown once; it self-stops when removed from the DOM
    function go(i, { jump = false } = {}) {
      idx = (i + list.length) % list.length;
      if (jump) track.classList.add('notransition');
      track.style.transform = `translateX(-${idx * 100}%)`;
      if (jump) requestAnimationFrame(() => track.classList.remove('notransition'));
      document.querySelectorAll('#mmSpotDots .mm-dot').forEach((d, di) => d.classList.toggle('on', di === idx));
      if (startedCountdown.has(idx)) return;
      startedCountdown.add(idx);
      const m = list[idx], countEl = track.children[idx].querySelector('.mm-count');
      if (/^match canceled/i.test(m.notes || '')) countEl.textContent = 'MATCH CANCELED · NO GAME';
      else startCountdown(countEl, m);
    }
    function next() { go(idx + 1); }
    function prev() { go(idx - 1); }
    function restartTimer() {
      if (rotateTimer) clearInterval(rotateTimer);
      if (list.length < 2) return;
      rotateTimer = setInterval(() => { if (!box.isConnected) { clearInterval(rotateTimer); return; } next(); }, 6000);
    }

    go(0, { jump: true });
    restartTimer();

    if (list.length > 1) {
      document.getElementById('mmSpotNext').addEventListener('click', () => { next(); restartTimer(); });
      document.getElementById('mmSpotPrev').addEventListener('click', () => { prev(); restartTimer(); });
      document.getElementById('mmSpotDots').addEventListener('click', e => {
        const b = e.target.closest('[data-i]'); if (!b) return;
        go(Number(b.dataset.i)); restartTimer();
      });
      // swipe left/right on the track
      track.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
      track.addEventListener('touchend', e => {
        if (touchX == null) return;
        const dx = e.changedTouches[0].clientX - touchX; touchX = null;
        if (Math.abs(dx) < 40) return;
        dx < 0 ? next() : prev();
        restartTimer();
      });
    }
  }
  // red banner under the header on every app page
  async function moneyTicker() {
    const el = document.getElementById('mmTicker');
    if (!el) return;
    let d; try { d = await loadMoney(); } catch { return; }
    const m = d.spotlight; if (!m || !m.path) return;
    const bits = [`${mmShortDate(m.date).split(',')[0].toUpperCase()}: ${m.player1.split(' ').pop().toUpperCase()} vs ${m.player2.split(' ').pop().toUpperCase()}`, mmGame(m).toUpperCase(), m.race ? `RACE TO ${m.race}` : '', m.stakes ? `${m.stakes.toUpperCase()} ON THE LINE` : '', `${m.city.toUpperCase()}, ${m.state}`].filter(Boolean);
    el.href = m.path;
    const canceled = /^match canceled/i.test(m.notes || '');
    el.innerHTML = canceled ? `<span>❌ MATCH CANCELED · ${esc(bits[0])} · NO GAME ❌</span>` : `<span>🔥 ${esc(bits.join(' · '))} 🔥</span>`;
    el.hidden = false;
  }

  async function moneyList(params) {
    const tab = params.get('tab') || 'all';
    app.innerHTML = `<div class="pagehead"><h1>💰 Money Matches</h1><p>Big-money challenge matches across the country.</p></div>
      <div class="actbar" style="margin-bottom:12px"><a class="btn btn-gold" href="#/money/new">Post a Money Match</a><a class="btn btn-out" href="/money-matches/">Open the Full Page</a></div>
      <div class="mm-filterbar" id="mmTabs"></div><div id="mmList" class="mm-grid">${loading()}</div>
      <p class="stake-note">Billiard Action Time lists these matches for fans. It never takes, holds or pays out money. You must be 18+ and follow the laws where you play.</p>`;
    let d; try { d = await loadMoney(true); } catch (e) { document.getElementById('mmList').innerHTML = errorBox(e.message); return; }
    const today = localIso(new Date()), week = addDays(today, 7);
    const games = [...new Set(d.upcoming.map(m => m.game).filter(g => g && g !== 'Other'))];
    const tabs = [['all', 'All Upcoming'], ['week', 'This Week'], ...games.map(g => ['g:' + g, g]), ['results', '🏆 Results']];
    document.getElementById('mmTabs').innerHTML = tabs.map(([k, l]) => `<a class="chip${k === tab ? ' on' : ''}" href="#/money?tab=${encodeURIComponent(k)}" style="${k === tab ? 'background:#0f1b2d;color:#fff;border-color:#0f1b2d' : ''}">${esc(l)}</a>`).join('');
    const list = tab === 'results' ? d.results : tab === 'week' ? d.upcoming.filter(m => m.date <= week) : tab.startsWith('g:') ? d.upcoming.filter(m => m.game === tab.slice(2)) : d.upcoming;
    document.getElementById('mmList').innerHTML = list.map(mmCardHtml).join('') ||
      `<div class="card"><p style="margin:0">${tab === 'results' ? 'Final scores show here after each match.' : 'No money matches posted here yet.'} <a href="#/money/new">Know of one? Post it.</a></p></div>`;
  }

  // Shrinks a photo to a reasonable size (JPEG, 1400px max) so it uploads quickly.
  function shrinkImage(file, max = 1400) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't open that image. Try a JPG or PNG.")); };
      img.src = url;
    });
  }

  async function moneyPostForm(params) {
    const editId = params.get('edit'), admin = !!adminToken();
    let existing = null;
    if (editId) {
      try { existing = (await api(`/api/money-matches/${editId}`, { headers: { Authorization: 'Bearer ' + adminToken() } })).match; }
      catch { app.innerHTML = errorBox("Couldn't load that match."); return; }
    }
    const v = existing || {};
    const f = (name, label, attrs = '', val = v[name]) => `<div class="fg"><label class="f" for="mm_${name}">${label}</label><input id="mm_${name}" name="${name}" value="${esc(val ?? '')}" ${attrs}></div>`;
    app.innerHTML = `
      <div class="crumbs"><a href="#/money">Money Matches</a> / ${existing ? 'Edit' : 'Post a Money Match'}</div>
      <div class="pagehead"><h1>${existing ? 'Edit Money Match' : 'Post a Money Match'}</h1><p>${existing ? 'Change anything and save.' : `Upload the flyer and we'll fill in the details for you. ${admin ? 'You are logged in as admin, so it goes live right away.' : 'The site owner checks it before it goes live.'}`}</p></div>
      <form class="card" id="mmForm">
        <div class="mm-flyerbox empty" id="mmFlyerBox">
          ${v.flyerUrl ? `<img src="${esc(v.flyerUrl)}" alt="">` : '<div style="font-size:40px">🖼️</div>'}
          <div><b id="mmFlyerTitle">${v.flyerUrl ? 'Current flyer' : 'Add the flyer'}</b><div class="muted" id="mmFlyerMsg" style="font-size:13.5px">${v.flyerUrl ? 'Choose a new image to replace it.' : 'A photo or screenshot of the flyer.'}</div>
          <label class="btn btn-green btn-sm" style="margin-top:8px">📷 Choose Flyer<input type="file" id="mmFlyer" accept="image/*" hidden></label></div>
        </div>
        <div class="two" style="margin-top:0">${f('player1', 'Player 1 *', 'required maxlength="60"')}${f('player2', 'Player 2 *', 'required maxlength="60"')}</div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f" for="mm_game">Game</label><select id="mm_game" name="game">${GAMES.map(g => `<option value="${esc(g)}"${(v.game || '9-Ball') === g ? ' selected' : ''}>${esc(g === 'Other' ? 'Other / mixed' : g)}</option>`).join('')}</select></div>
          ${f('race', 'Race to', 'inputmode="numeric" maxlength="3" placeholder="e.g. 21"')}
        </div>
        ${f('stakes', 'Amount on the line', 'maxlength="40" placeholder="e.g. $10,000+"')}
        <div class="two" style="margin-top:0">${f('date', 'Date *', 'type="date" required')}${f('time', 'Start time', 'type="time"')}</div>
        ${f('room', 'Pool room', 'maxlength="120" placeholder="Where it is being played"')}
        ${f('address', 'Street address', 'maxlength="160" placeholder="Optional"')}
        <div class="two" style="margin-top:0">${f('city', 'City *', 'required maxlength="80"')}
          <div class="fg"><label class="f" for="mm_state">State *</label><select id="mm_state" name="state" required><option value="">Select a state</option></select></div></div>
        ${f('streamUrl', 'Livestream link', 'maxlength="300" placeholder="Optional: YouTube, Facebook Live…"')}
        <div class="fg"><label class="f" for="mm_notes">Anything else?</label><textarea id="mm_notes" name="notes" maxlength="600" rows="2">${esc(v.notes || '')}</textarea></div>
        ${existing ? '' : `<p class="muted" style="font-size:13.5px;margin:4px 0 8px">Only the site owner sees these two (in case there's a question about the post):</p>
        <div class="two" style="margin-top:0">${f('submitterName', 'Your name', 'maxlength="80"')}${f('submitterContact', 'Your phone or email', 'maxlength="120"')}</div>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;font-size:14px"><input type="checkbox" required style="margin-top:4px"> I'm 18+. I understand this site only lists the match and never handles money.</label>`}
        <div id="mmMsg"></div>
        <button class="btn btn-green" type="submit">${existing ? 'Save Changes' : admin ? 'Post Money Match' : 'Submit for Review'}</button>
      </form>`;
    const form = document.getElementById('mmForm'), msg = document.getElementById('mmMsg');
    loadPlaces().then(pl => { const s = document.getElementById('mm_state'); if (s) { for (const st of pl.states) s.insertAdjacentHTML('beforeend', `<option value="${esc(st.code)}">${esc(st.name)}</option>`); if (v.state) s.value = v.state; } }).catch(() => {});
    let flyer = null;
    let cfg = { scan: false }; api('/api/config').then(c => { cfg = c; }).catch(() => {});
    document.getElementById('mmFlyer').addEventListener('change', async e => {
      const file = e.target.files[0]; if (!file) return;
      const box = document.getElementById('mmFlyerBox'), m2 = () => document.getElementById('mmFlyerMsg'), title = () => document.getElementById('mmFlyerTitle');
      try { flyer = await shrinkImage(file); } catch (err) { m2().textContent = err.message; return; }
      box.classList.remove('empty'); box.firstElementChild.outerHTML = `<img src="${flyer}" alt="">`;
      if (existing || !cfg.scan) { title().textContent = '✓ Flyer added'; m2().textContent = cfg.scan || existing ? '' : 'Fill in the details below.'; return; }
      title().textContent = 'Reading the flyer…'; m2().textContent = 'This takes a few seconds.';
      try {
        const r = await api('/api/money-matches/scan', { method: 'POST', body: { image: flyer } });
        let n = 0;
        for (const [k, val] of Object.entries(r.fields || {})) {
          const el = form.elements[k];
          if (!el || val == null || val === '' || (el.value && k !== 'game')) continue;
          el.value = val; el.classList.add('mm-scanned'); n++;
        }
        title().textContent = n ? '✓ Flyer read automatically' : '✓ Flyer added';
        m2().textContent = n ? 'Check the highlighted details, fix anything that is off, then post.' : "We couldn't read the details. Fill them in below.";
      } catch { title().textContent = '✓ Flyer added'; m2().textContent = "We couldn't read it automatically. Fill in the details below."; }
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      if (flyer) body.flyer = flyer;
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true; msg.innerHTML = '';
      try {
        if (existing) {
          const r = await api(`/api/admin/money-matches/${existing.id}`, { method: 'PUT', body });
          moneyCache = null; location.href = r.match.status === 'published' ? r.match.path : '/#/admin';
        } else {
          const r = await api('/api/money-matches', { method: 'POST', body });
          moneyCache = null;
          if (r.status === 'published') { location.href = r.path; return; }
          app.innerHTML = `<div class="card" style="max-width:560px;margin:20px auto;text-align:center"><div style="font-size:44px">💰</div><h2>Thanks! Your match was sent in.</h2>
            <p class="muted">The site owner checks it, then it goes up on the Money Matches page with its own page, share graphic and fan vote.</p>
            <div class="actbar" style="justify-content:center"><a class="btn btn-out" href="#/money">See Money Matches</a><a class="btn btn-green" href="#/money/new">Post Another</a></div></div>`;
        }
      } catch (err) { msg.innerHTML = errorBox(err.message); btn.disabled = false; }
    });
  }
  // Money Matches were retired (Dec 2026): old links land on the home page.
  routes['/money'] = async () => { location.replace('/'); };

  // Admin: approve, feature, enter the final score, edit, delete (archive), repost, delete forever.
  function moneyAdminHtml(list) {
    const pending = list.filter(m => m.status === 'pending'), live = list.filter(m => m.status === 'published'), gone = list.filter(m => m.status === 'archived');
    const head = m => `<div style="display:flex;gap:10px;align-items:flex-start"><div class="mm-thumb" style="width:64px;height:84px;flex:none">${mmPoster(m)}</div>
      <div style="min-width:0"><b>${esc(m.player1)} vs ${esc(m.player2)}</b>${m.featured ? ' <span class="chip" style="background:#fff4d6;border-color:#f3c34a">⭐ Featured</span>' : ''}
      <div class="muted" style="font-size:13.5px">${esc(mmGame(m))}${m.race ? ' · Race to ' + m.race : ''}${m.stakes ? ' · ' + esc(m.stakes) : ''}<br>${esc(fmtDate(m.date))}${m.time ? ' ' + esc(fmtTime(m.time)) : ''} · ${esc(m.city)}, ${esc(m.state)}
      ${m.submitterName || m.submitterContact ? `<br>Sent by: ${esc(m.submitterName || '')} ${esc(m.submitterContact || '')}` : ''}${m.status === 'published' ? `<br>${m.votes} vote${m.votes === 1 ? "" : "s"} · ${m.comments} comment${m.comments === 1 ? "" : "s"}` : ''}</div>
      ${m.winner ? `<div style="font-size:14px;color:var(--green)">${mmScore(m)}</div>` : ''}</div></div>`;
    const card = (m, buttons, extra = '') => `<div class="card" style="margin-bottom:10px" data-mmid="${m.id}">${head(m)}${extra}<div class="actbar" style="margin-top:10px">${buttons}</div></div>`;
    const resultForm = m => `<form class="mm-resultf" data-mmid="${m.id}" style="display:flex;gap:6px;align-items:end;flex-wrap:wrap;margin-top:10px">
      <div class="fg" style="margin:0;flex:1;min-width:110px"><label class="f" style="font-size:12px">${esc(m.player1)}</label><input name="score1" inputmode="numeric" value="${m.score1 ?? ''}" placeholder="Score"></div>
      <div class="fg" style="margin:0;flex:1;min-width:110px"><label class="f" style="font-size:12px">${esc(m.player2)}</label><input name="score2" inputmode="numeric" value="${m.score2 ?? ''}" placeholder="Score"></div>
      <button class="btn btn-blue btn-sm" type="submit">${m.winner ? 'Update Score' : 'Save Final Score'}</button>${m.winner ? '<button class="btn btn-out btn-sm" type="button" data-mmact="clear">Clear</button>' : ''}</form>`;
    return `<h2>Money Matches: Needs Review (${pending.length})</h2>
      <div class="mmadmin">${pending.map(m => card(m, `<button type="button" class="btn btn-green btn-sm" data-mmact="publish">Approve</button><a class="btn btn-out btn-sm" href="#/money/new?edit=${m.id}">Edit</a>${m.flyerUrl ? `<a class="btn btn-out btn-sm" href="${esc(m.flyerUrl)}" target="_blank">Flyer</a>` : ''}<button type="button" class="btn btn-out btn-sm" data-mmact="archive">Delete</button>`)).join('') || '<p class="muted">No money matches waiting.</p>'}</div>
      <h2>Money Matches: Live (${live.length})</h2>
      <p class="muted" style="font-size:14px">⭐ Feature puts a match on the home page as Money Match of the Week (otherwise the next upcoming match shows). Enter the final score after the match.</p>
      <div class="mmadmin">${live.map(m => card(m, `<a class="btn btn-out btn-sm" href="${esc(m.path)}">View</a>${m.upcoming ? `<button type="button" class="btn btn-${m.featured ? 'out' : 'gold'} btn-sm" data-mmact="${m.featured ? 'unfeature' : 'feature'}">${m.featured ? 'Unfeature' : '⭐ Feature'}</button>` : ''}<a class="btn btn-out btn-sm" href="#/money/new?edit=${m.id}">Edit</a><button type="button" class="btn btn-out btn-sm" data-mmact="archive">Delete</button>`, resultForm(m))).join('') || '<p class="muted">No live money matches.</p>'}</div>
      <h2>Money Matches: Archived (${gone.length})</h2>
      <div class="mmadmin">${gone.map(m => card(m, `<button type="button" class="btn btn-green btn-sm" data-mmact="repost">Repost</button><button type="button" class="btn btn-out btn-sm" data-mmact="purge">Delete Forever</button>`)).join('') || '<p class="muted">Nothing archived. Deleted money matches land here so you can repost them.</p>'}</div>`;
  }
  function wireMoneyAdmin() {
    document.querySelectorAll('.mmadmin').forEach(el => {
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-mmact]'); if (!b) return;
        const id = b.closest('[data-mmid]').dataset.mmid, act = b.dataset.mmact;
        if ((act === 'archive' || act === 'purge') && !tapTwice(b, 'mm' + act + id, act === 'purge' ? 'Tap again: gone for good' : 'Tap again to delete')) return;
        try {
          if (act === 'clear') await api(`/api/admin/money-matches/${id}/result`, { method: 'POST', body: { clear: true } });
          else await api(`/api/admin/money-matches/${id}/${act}`, { method: 'POST' });
          moneyCache = null; render();
        } catch (err) { b.textContent = err.message; }
      });
      el.addEventListener('submit', async e => {
        const fm = e.target.closest('.mm-resultf'); if (!fm) return;
        e.preventDefault();
        const btn = fm.querySelector('button[type=submit]');
        try { await api(`/api/admin/money-matches/${fm.dataset.mmid}/result`, { method: 'POST', body: Object.fromEntries(new FormData(fm)) }); moneyCache = null; render(); }
        catch (err) { btn.textContent = err.message; }
      });
    });
  }

  // ------------------------------------------------------------ MATCH FINDER
  // Players post that they're looking for action; others tap "I'm In" and the poster gets their
  // contact privately. The site only connects players and never handles money.
  const MATCH_NOTE = `<p class="stake-note">Match Finder only connects players. Billiard Action Time never takes, holds or pays out money, and doesn't check anyone's identity: meet at a public pool room. You must be 18+ and follow the laws where you play.</p>`;
  const localIso = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
  const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return localIso(new Date(y, m - 1, d + n)); };
  const weekday = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
  // This (or next) Friday–Sunday. On Fri/Sat/Sun it's the current weekend.
  function weekendRange(today) {
    const wd = weekday(today);
    if (wd === 5 || wd === 6 || wd === 0) return [today, addDays(today, wd === 0 ? 0 : 7 - wd)];
    const fri = addDays(today, 5 - wd); return [fri, addDays(fri, 2)];
  }
  const endOfLocalDay = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d + 1, 3, 0, 0).getTime(); }; // 3 AM next day: late-night sets count
  function whenLabel(p) {
    const today = localIso(new Date()), tom = addDays(today, 1);
    const one = iso => iso === today ? 'Tonight' : iso === tom ? 'Tomorrow' : new Date(...(a => [a[0], a[1] - 1, a[2]])(iso.split('-').map(Number))).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const start = p.date < today && p.until >= today ? today : p.date;
    let s = start === p.until ? one(start) : `${one(start)} – ${one(p.until)}`;
    if (p.time && start === p.date) s += ' · ' + fmtTime(p.time);
    return s;
  }
  const stakeLabel = p => p.stakeMin != null && p.stakeMax != null ? (p.stakeMin === p.stakeMax ? cash(p.stakeMin) : `${cash(p.stakeMin)}–${cash(p.stakeMax)}`)
    : p.stakeMin != null ? `${cash(p.stakeMin)}+` : p.stakeMax != null ? `Up to ${cash(p.stakeMax)}` : 'Stakes open';
  function matchWhen(p, when) {
    if (!when) return true;
    const today = localIso(new Date());
    if (when === 'tonight') return p.date <= today && p.until >= today;
    if (when === 'tomorrow') { const t = addDays(today, 1); return p.date <= t && p.until >= t; }
    const [a, b] = weekendRange(today); return p.date <= b && p.until >= a;
  }
  function matchKeys() { try { return JSON.parse(localStorage.getItem('bat_match_keys') || '{}'); } catch { return {}; } }
  function saveMatchKey(id, key) { try { const k = matchKeys(); k[id] = key; localStorage.setItem('bat_match_keys', JSON.stringify(k)); } catch { /* ignore */ } }

  function matchCard(p, { full = false } = {}) {
    return `<article class="card matchcard" data-mid="${p.id}">
      <div class="stake-top"><b class="match-name">${esc(p.name)}</b>${p.fargo ? `<span class="chip b">Fargo ${p.fargo}</span>` : ''}</div>
      <ul class="match-facts">
        <li><span aria-hidden="true">📍</span> ${esc(p.city)}, ${esc(p.state)}${p.room ? ` · ${esc(p.room)}` : ''}</li>
        <li><span aria-hidden="true">🎱</span> ${esc(p.game === 'Other' ? 'Any game' : p.game)}</li>
        <li><span aria-hidden="true">💰</span> ${esc(stakeLabel(p))}</li>
        <li><span aria-hidden="true">📅</span> ${esc(whenLabel(p))}</li>
      </ul>
      ${p.note ? `<p class="match-note">“${linkContacts(p.note)}”</p>` : ''}
      ${p.contact ? `<p class="muted" style="margin:0 0 8px;font-size:14px">Reach them: <b style="color:var(--text)">${linkContacts(p.contact)}</b></p>` : ''}
      ${full ? '' : `<p class="match-stats"><a href="#/matches/${p.id}?c=1">💬 ${p.commentCount ? `${p.commentCount} comment${p.commentCount === 1 ? '' : 's'}` : 'Comment'}</a>${p.replyCount ? `<span>🙋 ${p.replyCount} in</span>` : ''}</p>
      <div class="actbar"><button type="button" class="btn btn-green" data-im-in="${p.id}">I'm In</button><a class="btn btn-out" href="#/matches/${p.id}">Details</a><button type="button" class="btn btn-out" data-mshare="${p.id}">Share</button></div>
      <div class="im-in" hidden></div>`}
    </article>`;
  }
  function imInForm(id) {
    return `<form class="im-in-form" data-reply="${id}">
      <p class="muted" style="margin:10px 0 8px;font-size:14px">Only the player who posted sees this.</p>
      <div class="two" style="margin-top:0"><div class="fg"><label class="f">Your name *</label><input name="name" required maxlength="40"></div>
      <div class="fg"><label class="f">Phone or handle *</label><input name="contact" required maxlength="80" placeholder="How they can reach you"></div></div>
      <div class="fg"><label class="f">Message</label><input name="message" maxlength="280" placeholder="e.g. Race to 7, $100 a set?"></div>
      <div class="reply-msg"></div><button class="btn btn-green" type="submit">Send</button></form>`;
  }
  async function sendReply(form) {
    const id = form.dataset.reply, msg = form.querySelector('.reply-msg');
    try {
      await api(`/api/matches/${id}/reply`, { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      form.outerHTML = `<p class="amine" style="margin-top:10px">✓ Sent. They'll reach out to you.</p>`;
    } catch (err) { msg.innerHTML = `<p class="aerr">${esc(err.message)}</p>`; }
  }


  // Turns phone numbers, emails and Facebook/Messenger links in text into tap-to-contact links.
  // Everything else stays plain text (so spam links don't become clickable).
  const CONTACT_RE = /((?:https?:\/\/)?(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com|fb\.me|m\.me|messenger\.com)\/[^\s<>"']+)|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})|((?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b)/gi;
  function linkContacts(text) {
    const s = String(text ?? ''); let out = '', last = 0;
    for (const m of s.matchAll(CONTACT_RE)) {
      out += esc(s.slice(last, m.index)); last = m.index + m[0].length;
      const href = m[1] ? (/^https?:/i.test(m[1]) ? m[1] : 'https://' + m[1]) : m[2] ? 'mailto:' + m[2] : 'tel:' + m[3].replace(/[^\d+]/g, '');
      out += `<a href="${esc(href)}"${m[1] ? ' target="_blank" rel="noopener nofollow ugc"' : ''}>${esc(m[0])}</a>`;
    }
    return out + esc(s.slice(last));
  }
  const matchShareUrl = p => `${location.origin}/match/${p.id}`;
  const matchShareText = p => `${p.name} is looking for ${p.game === 'Other' ? 'a match' : p.game + ' action'} in ${p.city}, ${p.state} (${stakeLabel(p)}, ${whenLabel(p)}). Want it?`;
  // Phone share sheet when there is one (Facebook, Messenger, TikTok, texts…); otherwise copy the link.
  async function shareMatch(p, btn) {
    const url = matchShareUrl(p), text = matchShareText(p);
    try {
      if (navigator.share) return await navigator.share({ title: 'Looking for a match', text, url });
      await navigator.clipboard.writeText(`${text} ${url}`); btn.textContent = 'Link copied';
    } catch (e) { if (e && e.name !== 'AbortError') window.prompt('Copy this link:', url); }
  }
  function matchShareBar(p) {
    const u = encodeURIComponent(matchShareUrl(p)), tx = encodeURIComponent(matchShareText(p));
    return `<section class="card mshare"><h3>Share This Post</h3><p class="muted">More eyes, more action. The link shows the post's details on Facebook, X and in texts.</p>
      <div class="actbar"><button type="button" class="btn btn-green" data-mshare-native>Share…</button>
      <a class="btn btn-blue" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${u}">Facebook</a>
      <a class="btn btn-out" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?url=${u}&text=${tx}">X</a>
      <a class="btn btn-out" href="sms:?&body=${tx}%20${u}">Text</a>
      <button type="button" class="btn btn-out" data-mshare-copy>Copy Link</button></div></section>`;
  }
  function commentHtml(c, canDel) {
    const when = (c.createdAt || '').replace(' ', 'T') + 'Z';
    const d = new Date(when), ago = isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    return `<div class="mcomment" data-cid="${c.id}"><div class="mcomment-top"><b>${esc(c.name)}</b><small class="muted">${esc(ago)}</small>${canDel ? `<button type="button" class="btn btn-out btn-sm" data-cdel="${c.id}">Delete</button>` : ''}</div><p>${linkContacts(c.body)}</p>${c.contact ? `<p class="mcontact">📞 ${linkContacts(c.contact)}</p>` : ''}</div>`;
  }
  function commentSection(p) {
    let saved = '', savedContact = ''; try { saved = localStorage.getItem('bat_match_name') || ''; savedContact = localStorage.getItem('bat_match_contact') || ''; } catch { /* ignore */ }
    const isAdminView = !!adminToken();
    return `<section id="comments" class="mcomments-wrap"><h2 class="stake-h">Comments (<span id="cCount">${p.comments.length}</span>)</h2>
      <div class="mcomments" id="cList">${p.comments.map(c => commentHtml(c, isAdminView)).join('') || '<p class="muted" id="cEmpty">No comments yet. Start the conversation.</p>'}</div>
      <form class="card" id="cForm" style="margin-top:12px">
        <div class="fg"><label class="f">Your name *</label><input name="name" required maxlength="40" value="${esc(saved)}"></div>
        <div class="fg"><label class="f">Comment *</label><textarea name="body" required maxlength="500" rows="3" placeholder="Ask a question, talk some trash, set up the race…"></textarea></div>
        <div class="fg"><label class="f">How to reach you</label><input name="contact" maxlength="120" value="${esc(savedContact)}" placeholder="Optional: phone, email or Facebook link"></div>
        <div id="cMsg"></div><button class="btn btn-green" type="submit">Post Comment</button>
        <p class="muted" style="font-size:13px;margin:8px 0 0">Comments are public, including any contact info you add. Keep it respectful. Want to share your number privately instead? Use I'm In.</p>
      </form></section>`;
  }

  async function matchBoard(params) {
    let f; try { f = JSON.parse(localStorage.getItem('bat_match_filter') || '{}'); } catch { f = {}; }
    if (f.state && !f.where) f.where = f.state;                              // filters saved by the older version
    if (f.stakes != null && !/^\d+$/.test(String(f.stakes))) f.stakes = '';
    delete f.state;
    for (const [k, to] of [['where', 'where'], ['state', 'where'], ['city', 'city'], ['game', 'game'], ['stakes', 'stakes'], ['when', 'when']]) if (params.get(k) != null) f[to] = params.get(k);
    const box = (id, emoji, control, hint) => `<div class="mf"><label class="mf-box" for="${id}"><span aria-hidden="true">${emoji}</span>${control}</label><small class="mf-hint">${hint}</small></div>`;
    app.innerHTML = `
      <section class="match-hero">
        <h1>Looking for a Match?</h1>
        <div class="match-filters">
          ${box('mfWhere', '📍', `<input id="mfWhere" type="search" maxlength="60" placeholder="Anywhere" autocomplete="off" enterkeyhint="search">`, 'Type a state or pool hall (e.g. Michigan, MI or Airway Lanes)')}
          ${box('mfCity', '🏙️', `<input id="mfCity" type="search" maxlength="60" placeholder="Any city" autocomplete="off" enterkeyhint="search">`, 'Type the city you want to play in (e.g. Kalamazoo)')}
          ${box('mfGame', '🎱', `<select id="mfGame"><option value="">Any game</option>${GAMES.filter(g => g !== 'Other').map(g => `<option>${esc(g)}</option>`).join('')}</select><span class="mf-caret" aria-hidden="true">▾</span>`, 'Pick the game you want to play')}
          ${box('mfStakes', '💰', `<input id="mfStakes" type="text" inputmode="numeric" maxlength="9" placeholder="Any stakes" autocomplete="off">`, 'Type how much you want to play for, in dollars (e.g. 100)')}
          ${box('mfWhen', '📅', `<select id="mfWhen"><option value="">Any day</option><option value="tonight">Tonight</option><option value="tomorrow">Tomorrow</option><option value="weekend">This weekend</option></select><span class="mf-caret" aria-hidden="true">▾</span>`, 'Pick the day you want to play')}
        </div>
        <button type="button" class="mf-clear" id="mfClear" hidden>Clear search</button>
        ${params.get('deleted') ? '<p class="match-count">✓ Your post was deleted.</p>' : ''}
        <p class="match-count" id="mfCount">Loading…</p>
        <a class="btn btn-gold btn-lg" href="#/matches/new">Post Your Action</a>
      </section>
      <div id="mfList" class="matchgrid"></div>
      ${MATCH_NOTE}`;
    let posts = [];
    try { posts = (await api('/api/matches')).posts; } catch (e) { document.getElementById('mfList').innerHTML = errorBox(e.message); }
    const sel = id => document.getElementById(id);
    let stateNames = {};
    loadPlaces().then(pl => { for (const st of pl.states || []) stateNames[st.code] = st.name; if (f.where) draw(); }).catch(() => {});
    const norm = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    // "Where" matches a state (code or name) or a pool hall name.
    const whereOk = (p, q) => {
      if (!q) return true;
      const n = norm(q);
      if (n.length === 2 && p.state.toLowerCase() === n) return true;
      return [stateNames[p.state], p.room, p.city].some(v => v && norm(v).includes(n));
    };
    const stakesOk = (p, amt) => { if (!amt) return true; return (p.stakeMin == null || p.stakeMin <= amt) && (p.stakeMax == null || p.stakeMax >= amt); };
    const draw = () => {
      try { localStorage.setItem('bat_match_filter', JSON.stringify(f)); } catch { /* ignore */ }
      const amt = Number(String(f.stakes || '').replace(/[^\d]/g, '')) || 0;
      const list = posts.filter(p => whereOk(p, f.where) && (!f.city || norm(p.city).includes(norm(f.city))) && (!f.game || p.game === f.game || p.game === 'Other') && stakesOk(p, amt) && matchWhen(p, f.when));
      const place = [f.city, f.where].map(v => (v || '').trim()).filter(Boolean).join(', ');
      const where = place ? ` in ${place}` : '';
      sel('mfCount').innerHTML = list.length ? `<b>${list.length}</b> player${list.length === 1 ? '' : 's'} looking for action${esc(where)}` : `Nobody's posted${esc(where)}${amt || f.game || f.when ? ' for that' : ''} yet. Be the first.`;
      sel('mfList').innerHTML = list.map(p => matchCard(p)).join('') || `<div class="card"><p style="margin:0">No matches for this search. <a href="#/matches/new">Post your action</a> and players nearby will see it.</p></div>`;
      sel('mfClear').hidden = !(f.where || f.city || f.game || f.stakes || f.when);
    };
    sel('mfWhere').value = f.where || ''; sel('mfCity').value = f.city || ''; sel('mfStakes').value = f.stakes ? cash(Number(f.stakes)) : '';
    sel('mfGame').value = f.game || ''; sel('mfWhen').value = f.when || '';
    sel('mfWhere').addEventListener('input', e => { f.where = e.target.value.trim(); draw(); });
    sel('mfCity').addEventListener('input', e => { f.city = e.target.value.trim(); draw(); });
    sel('mfStakes').addEventListener('input', e => { const d = e.target.value.replace(/[^\d]/g, '').slice(0, 7); f.stakes = d; draw(); });
    sel('mfStakes').addEventListener('blur', e => { e.target.value = f.stakes ? cash(Number(f.stakes)) : ''; });
    sel('mfStakes').addEventListener('focus', e => { e.target.value = f.stakes || ''; });
    sel('mfGame').addEventListener('change', e => { f.game = e.target.value; draw(); });
    sel('mfWhen').addEventListener('change', e => { f.when = e.target.value; draw(); });
    sel('mfClear').addEventListener('click', () => { f = {}; for (const id of ['mfWhere', 'mfCity', 'mfStakes', 'mfGame', 'mfWhen']) sel(id).value = ''; draw(); });
    for (const id of ['mfWhere', 'mfCity', 'mfStakes']) sel(id).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
    draw();
    sel('mfList').addEventListener('click', e => {
      const sh = e.target.closest('[data-mshare]');
      if (sh) { const p = posts.find(x => String(x.id) === sh.dataset.mshare); if (p) shareMatch(p, sh); return; }
      const b = e.target.closest('[data-im-in]'); if (!b) return;
      const box = b.closest('.matchcard').querySelector('.im-in');
      box.hidden = !box.hidden; if (!box.hidden && !box.innerHTML) { box.innerHTML = imInForm(b.dataset.imIn); box.querySelector('input').focus(); }
    });
    sel('mfList').addEventListener('submit', e => { const fm = e.target.closest('[data-reply]'); if (fm) { e.preventDefault(); sendReply(fm); } });
  }

  async function matchPostForm() {
    const today = localIso(new Date());
    app.innerHTML = `
      <div class="crumbs"><a href="#/matches">Match Finder</a> / Post Your Action</div>
      <div class="pagehead"><h1>Post Your Action</h1><p>Tell players where you'll be, what you play and what you're playing for. Your post goes up right away and comes down by itself after the day you pick.</p></div>
      <form class="card" id="matchForm">
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Name or nickname *</label><input name="name" required maxlength="40"></div>
          <div class="fg"><label class="f">Fargo rating</label><input name="fargo" type="number" min="100" max="900" inputmode="numeric" placeholder="Optional"></div>
        </div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">City *</label><input name="city" required maxlength="60"></div>
          <div class="fg"><label class="f">State *</label><select name="state" id="mpState" required><option value="">Select a state</option></select></div>
        </div>
        <div class="fg"><label class="f">Pool room</label><input name="room" maxlength="80" placeholder="Where you want to play (optional)"></div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Game</label><select name="game">${GAMES.map(g => `<option value="${esc(g)}">${esc(g === 'Other' ? 'Any game' : g)}</option>`).join('')}</select></div>
          <div class="fg"><label class="f">Stakes ($)</label><div style="display:flex;gap:8px;align-items:center"><input name="stakeMin" type="number" min="1" inputmode="numeric" placeholder="50"><span>to</span><input name="stakeMax" type="number" min="1" inputmode="numeric" placeholder="200"></div></div>
        </div>
        <fieldset class="fg when-pick"><legend class="f">When are you looking to play? *</legend>
          <div class="when-quick"><button type="button" class="chipbtn on" data-quick="tonight">Tonight</button><button type="button" class="chipbtn" data-quick="tomorrow">Tomorrow</button><button type="button" class="chipbtn" data-quick="weekend">This weekend</button><button type="button" class="chipbtn" data-quick="week">Next 7 days</button></div>
          <div class="two" style="margin-top:8px">
            <div class="fg"><label class="f" for="mpStart">Start date *</label><input type="date" id="mpStart" name="date" required min="${today}" max="${addDays(today, 60)}" value="${today}"></div>
            <div class="fg"><label class="f" for="mpEnd">End date *</label><input type="date" id="mpEnd" name="until" required min="${today}" max="${addDays(today, 60)}" value="${today}"></div>
          </div>
          <p class="muted" style="font-size:13px;margin:0">Your post shows from the start date and comes down by itself after the end date.</p>
        </fieldset>
        <div class="fg"><label class="f">Around what time? (start day)</label><input name="time" type="time"></div>
        <div class="fg"><label class="f">How players can reach you</label><input name="contact" maxlength="120" placeholder="Optional: phone, email or Facebook link (shown on your post)"></div>
        <div class="fg"><label class="f">Anything else?</label><textarea name="note" maxlength="280" rows="2" placeholder="e.g. Looking for 9-ball, race to 7, will play anybody under 600"></textarea></div>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;font-size:14px"><input type="checkbox" required style="margin-top:4px"> I'm 18+. I understand this site only connects players and never handles money, and I'll follow the laws where I play.</label>
        <div id="matchMsg"></div>
        <button class="btn btn-green" type="submit">Post It</button>
      </form>`;
    loadPlaces().then(p => { const s = document.getElementById('mpState'); if (s) for (const st of p.states) s.insertAdjacentHTML('beforeend', `<option value="${esc(st.code)}">${esc(st.name)}</option>`); }).catch(() => {});
    const form = document.getElementById('matchForm');
    const startEl = document.getElementById('mpStart'), endEl = document.getElementById('mpEnd');
    const chips = [...form.querySelectorAll('[data-quick]')];
    const setDates = (a, b) => { startEl.value = a; endEl.value = b; endEl.min = a; };
    form.querySelector('.when-quick').addEventListener('click', e => {
      const c = e.target.closest('[data-quick]'); if (!c) return;
      chips.forEach(x => x.classList.toggle('on', x === c));
      const q = c.dataset.quick;
      if (q === 'tonight') setDates(today, today);
      else if (q === 'tomorrow') setDates(addDays(today, 1), addDays(today, 1));
      else if (q === 'weekend') setDates(...weekendRange(today));
      else setDates(today, addDays(today, 6));
    });
    startEl.addEventListener('change', () => { chips.forEach(x => x.classList.remove('on')); endEl.min = startEl.value || today; if (!endEl.value || endEl.value < startEl.value) endEl.value = startEl.value; });
    endEl.addEventListener('change', () => chips.forEach(x => x.classList.remove('on')));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(form));
      if (!b.date || !b.until) { document.getElementById('matchMsg').innerHTML = errorBox('Pick a start date and an end date'); return; }
      if (b.until < b.date) { document.getElementById('matchMsg').innerHTML = errorBox('The end date is before the start date'); return; }
      b.expiresMs = endOfLocalDay(b.until);
      try {
        const r = await api('/api/matches', { method: 'POST', body: b });
        saveMatchKey(r.id, r.manageKey);
        location.hash = `#/matches/${r.id}?key=${encodeURIComponent(r.manageKey)}&new=1`;
      } catch (err) { document.getElementById('matchMsg').innerHTML = errorBox(err.message); }
    });
  }

  async function matchDetail(params, id) {
    if (params.get('key')) saveMatchKey(id, params.get('key'));
    const key = params.get('key') || matchKeys()[id];
    const isNew = params.get('new');
    if (params.get('key')) history.replaceState(null, '', `#/matches/${id}`);
    const headers = {};
    if (key) headers['X-Manage-Key'] = key;
    if (adminToken()) headers.Authorization = 'Bearer ' + adminToken();
    app.innerHTML = loading();
    let p;
    try { p = await api(`/api/matches/${id}`, { headers }); } catch { app.innerHTML = errorBox('This post is gone.'); return; }
    const open = p.status === 'open' && p.expiresMs > Date.now();
    const manageUrl = key ? `${location.origin}/#/matches/${p.id}?key=${encodeURIComponent(key)}` : '';
    app.innerHTML = `
      <div class="crumbs"><a href="#/matches">Match Finder</a> / ${esc(p.name)}</div>
      ${isNew ? `<div class="card" style="margin-bottom:14px;border-color:var(--green)"><h3 style="margin-bottom:6px">You're posted ✓</h3><p class="muted" style="margin:0">Players who tap "I'm In" show up below with their contact. This phone remembers your post. To check it from another device, save your private link: <input readonly value="${esc(manageUrl)}" style="margin-top:6px"></p></div>` : ''}
      ${p.status === 'archived' ? `<p class="seo-ended">This post was deleted${p.archivedBy === 'admin' ? ' by the site' : ''}. It's in the admin archive.</p>` : !open ? `<p class="seo-ended">${p.status === 'closed' ? 'This player found a match. The post is closed.' : 'This post has ended.'}</p>` : ''}
      ${matchCard(p, { full: true })}
      ${p.canManage ? `
        <h2 class="stake-h">Players Who Are In (${p.replies.length})</h2>
        ${p.replies.length ? p.replies.map(r => `<div class="card" style="margin-bottom:10px"><b>${esc(r.name)}</b> · <a href="${/^[\d\s()+.-]{7,}$/.test(r.contact) ? 'tel:' + esc(r.contact.replace(/[^\d+]/g, '')) : '#'}">${esc(r.contact)}</a>${r.message ? `<p style="margin:6px 0 0">${esc(r.message)}</p>` : ''}<small class="muted">${esc((r.createdAt || '').replace(' ', ' at ').slice(0, 19))} UTC</small></div>`).join('') : '<div class="card"><p class="muted" style="margin:0">Nobody yet. Share your post to get it in front of more players.</p></div>'}
        <div class="actbar" style="margin-top:14px">${open ? '<button type="button" class="btn btn-blue" data-mact="close">Found a Match (Close Post)</button>' : p.status === 'closed' && p.expiresMs > Date.now() ? '<button type="button" class="btn btn-out" data-mact="reopen">Reopen Post</button>' : ''}${p.status !== 'archived' ? '<button type="button" class="btn btn-red" id="mDelete">Delete Post</button>' : ''}</div>`
      : open ? `<div class="card"><h3 style="margin-bottom:4px">Want this action?</h3>${imInForm(p.id)}</div>` : ''}
      ${p.status !== 'archived' ? matchShareBar(p) + commentSection(p) : ''}
      <div class="actbar" style="margin-top:14px"><a class="btn btn-out" href="#/matches">All Players Looking</a></div>
      ${MATCH_NOTE}`;
    const replyForm = app.querySelector('form[data-reply]');
    if (replyForm) replyForm.addEventListener('submit', e => { e.preventDefault(); sendReply(replyForm); });
    const act = document.querySelector('[data-mact]');
    if (act) act.addEventListener('click', async () => { try { await api(`/api/matches/${id}/${act.dataset.mact}`, { method: 'POST', headers }); render(); } catch (err) { act.textContent = err.message; } });
    const nat = app.querySelector('[data-mshare-native]');
    if (nat) { if (!navigator.share) nat.hidden = true; nat.addEventListener('click', () => shareMatch(p, nat)); }
    const cp = app.querySelector('[data-mshare-copy]');
    if (cp) cp.addEventListener('click', async () => { try { await navigator.clipboard.writeText(matchShareUrl(p)); cp.textContent = 'Link copied'; } catch { window.prompt('Copy this link:', matchShareUrl(p)); } });
    const del = document.getElementById('mDelete');
    if (del) del.addEventListener('click', async () => {
      if (!tapTwice(del, 'mdel' + id, 'Tap again to delete')) return;
      try { await api(`/api/matches/${id}/delete`, { method: 'POST', headers }); location.hash = '#/matches?deleted=1'; } catch (err) { del.textContent = err.message; }
    });
    const cList = document.getElementById('cList'), cForm = document.getElementById('cForm');
    if (!cForm) return;
    const drawComments = list => { document.getElementById('cCount').textContent = list.length; cList.innerHTML = list.map(c => commentHtml(c, !!adminToken())).join('') || '<p class="muted">No comments yet. Start the conversation.</p>'; };
    cForm.addEventListener('submit', async e => {
      e.preventDefault();
      const b = Object.fromEntries(new FormData(cForm)), btn = cForm.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const r = await api(`/api/matches/${id}/comment`, { method: 'POST', body: b });
        try { localStorage.setItem('bat_match_name', b.name); localStorage.setItem('bat_match_contact', b.contact || ''); } catch { /* ignore */ }
        cForm.body.value = ''; document.getElementById('cMsg').innerHTML = ''; drawComments(r.comments);
        cList.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch (err) { document.getElementById('cMsg').innerHTML = errorBox(err.message); }
      btn.disabled = false;
    });
    cList.addEventListener('click', async e => {
      const b = e.target.closest('[data-cdel]'); if (!b) return;
      if (!tapTwice(b, 'cdel' + b.dataset.cdel, 'Tap again to delete')) return;
      try { const r = await api(`/api/matches/${id}/comments/${b.dataset.cdel}/delete`, { method: 'POST', headers }); drawComments(r.comments); } catch (err) { b.textContent = err.message; }
    });
    if (params.get('c')) document.getElementById('comments').scrollIntoView({ block: 'start' });
  }

  // Match Finder was retired (Dec 2026): old links land on the home page.
  routes['/matches'] = async () => { location.replace('/'); };

  // ------------------------------------------------------------ CALCUTTA / LIVE AUCTIONS
  // Records only, like the Staking Board: the site never takes, holds or pays out money.
  const AUCTION_NOTE = `<p class="stake-note">Billiard Action Time runs the auction and keeps the records only. It never takes, holds or pays out money: settle up with the host directly. You must be 18+ and follow the laws where you play.</p>`;
  function aStore(code) { try { return JSON.parse(localStorage.getItem('bat_auction_' + code) || '{}'); } catch { return {}; } }
  function aSave(code, patch) { try { localStorage.setItem('bat_auction_' + code, JSON.stringify({ ...aStore(code), ...patch })); } catch { /* ignore */ } }
  const aStatusLabel = { setup: 'Not started', running: 'Live', paused: 'Paused', done: 'Finished' };
  const fmtWhen = ms => new Date(ms).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const toLocalInput = ms => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const fromLocalInput = v => (v ? new Date(v).getTime() : null);

  async function auctionsHome() {
    app.innerHTML = `
      <div class="pagehead"><h1>Calcutta Auctions</h1>
        <p>Run a live Calcutta for your tournament: bidders buy players on a countdown clock, everyone sees the bids in real time, and the payouts are worked out for you when the tournament ends.</p>
        <div class="actbar" style="margin-top:14px"><a class="btn btn-green" href="#/auctions/new">Create an Auction</a></div>
      </div>
      <form class="card" id="joinCode" style="max-width:460px">
        <label class="f" for="codeIn">Have a code? Join an auction</label>
        <div style="display:flex;gap:8px"><input id="codeIn" maxlength="10" placeholder="e.g. K7PQ2M" autocapitalize="characters" style="text-transform:uppercase"><button class="btn btn-blue" type="submit">Join</button></div>
      </form>
      <div class="card" style="margin-top:18px">
        <h3 style="margin-bottom:8px">How it works</h3>
        <ol class="steps3">
          <li><b>The host creates the auction</b> and lists the players, the opening bid, the bid increment, the clock and the payout split.</li>
          <li><b>Bidders join with the code</b> on their phones. No account needed.</li>
          <li><b>Live mode:</b> one player at a time on a countdown. A late bid adds time back so nobody gets sniped. <b>Silent mode:</b> every player is open at once until the clock runs out.</li>
          <li><b>After the tournament</b> the host enters where each player finished and the site shows what every owner is paid.</li>
        </ol>
      </div>
      <h2 class="stake-h">Auctions</h2>
      <div id="aList">${loading()}</div>
      ${AUCTION_NOTE}`;
    document.getElementById('joinCode').addEventListener('submit', e => {
      e.preventDefault();
      const c = document.getElementById('codeIn').value.trim().toUpperCase();
      if (c) location.hash = '#/a/' + encodeURIComponent(c);
    });
    try {
      const { auctions } = await api('/api/auctions');
      document.getElementById('aList').innerHTML = auctions.length ? `<div class="stakegrid">${auctions.map(a => `
        <a class="card stakecard" href="#/a/${esc(a.code)}">
          <div class="stake-top"><span class="stake-tag ${a.status === 'done' ? 'lost' : ''}">${esc(aStatusLabel[a.status] || a.status)} · ${a.mode === 'silent' ? 'Silent' : 'Live'}</span><span class="muted">Code ${esc(a.code)}</span></div>
          <h3>${esc(a.title)}</h3>
          <div class="muted">${a.players} players${a.pot ? ' · Pot ' + cash(a.pot) : ''}${a.startsMs && a.status === 'setup' ? ' · Opens ' + esc(fmtWhen(a.startsMs)) : a.startsAt && a.status === 'setup' ? ' · ' + esc(a.startsAt.replace('T', ' ')) : ''}${a.mode === 'silent' && a.endsMs && a.status !== 'done' ? ' · Ends ' + esc(fmtWhen(a.endsMs)) : ''}</div>
        </a>`).join('')}</div>` : '<div class="card"><p class="muted" style="margin:0">No public auctions right now. Most hosts share their code directly with bidders.</p></div>';
    } catch (e) { document.getElementById('aList').innerHTML = errorBox(e.message); }
  }

  async function auctionCreate() {
    app.innerHTML = `
      <div class="crumbs"><a href="#/auctions">Calcutta Auctions</a> / Create</div>
      <div class="pagehead"><h1>Create an Auction</h1><p>You'll get a code to share with bidders and a private host link to run it.</p></div>
      <form class="card" id="aForm">
        <div class="fg"><label class="f">Auction name *</label><input name="title" required maxlength="100" placeholder="e.g. Friday 9-Ball Calcutta"></div>
        <div class="two" style="margin-top:0">
          <div class="fg"><label class="f">Starts</label><input name="startsAt" type="datetime-local"><small class="muted" id="startHint">Leave blank and start it yourself from the host screen.</small></div>
          <div class="fg"><label class="f">Type</label><select name="mode" id="aMode"><option value="live">Live: one player at a time</option><option value="silent">Silent: all players at once</option></select></div>
        </div>
        <div class="row3">
          <div class="fg"><label class="f">Opening bid ($)</label><input name="minBid" type="number" min="1" step="1" value="20" inputmode="numeric"></div>
          <div class="fg"><label class="f">Bid increment ($)</label><input name="increment" type="number" min="1" step="1" value="5" inputmode="numeric"></div>
          <div class="fg"><label class="f">House cut (%)</label><input name="houseCut" type="number" min="0" max="50" step="0.5" value="0"></div>
        </div>
        <div class="row3" id="liveOpts">
          <div class="fg"><label class="f">Clock per player (sec)</label><input name="bidSeconds" type="number" min="10" max="300" value="30" inputmode="numeric"></div>
          <div class="fg"><label class="f">Late bid resets to (sec)</label><input name="resetSeconds" type="number" min="5" max="120" value="15" inputmode="numeric"></div>
        </div>
        <div id="silentOpts" hidden>
          <div class="two" style="margin-top:0">
            <div class="fg"><label class="f">Bidding ends *</label><input name="endsAt" type="datetime-local" id="aEnds"><small class="muted">Can be days or weeks away. You can change it later.</small></div>
            <div class="fg"><label class="f">Late bid adds (sec)</label><input name="silentReset" type="number" min="5" max="120" value="60" inputmode="numeric"><small class="muted">A bid in the final moments pushes that player's close back so nobody gets sniped.</small></div>
          </div>
        </div>
        <div class="fg"><label class="f">Payout split by finish (%)</label><input name="payouts" value="50, 25, 15, 10" placeholder="1st, 2nd, 3rd, ..."><small class="muted">1st, 2nd, 3rd… as percentages of the pot after any house cut.</small></div>
        <div class="fg"><label class="f">Players, one per line *</label><textarea name="items" rows="8" required placeholder="Player One&#10;Player Two&#10;Player Three"></textarea></div>
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:12px;font-size:14px"><input type="checkbox" name="listed"> Show this auction on the public Auctions page</label>
        <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:12px;font-size:14px"><input type="checkbox" required style="margin-top:4px"> I understand this site doesn't take, hold or pay out money, and I'm responsible for following the laws where the auction is held.</label>
        <div id="aMsg"></div>
        <button class="btn btn-green" type="submit">Create Auction</button>
      </form>`;
    const mode = document.getElementById('aMode');
    document.getElementById('aEnds').value = toLocalInput(Date.now() + 7 * 86_400_000);
    mode.addEventListener('change', () => {
      const silent = mode.value === 'silent';
      document.getElementById('liveOpts').hidden = silent;
      document.getElementById('silentOpts').hidden = !silent;
      document.getElementById('aEnds').required = silent;
      document.getElementById('startHint').textContent = silent ? 'Bidding opens by itself at this time. Leave blank to open bidding right away.' : 'You start it yourself from the host screen when everyone is ready.';
    });
    document.getElementById('aForm').addEventListener('submit', async e => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      body.listed = !!body.listed;
      body.startsMs = fromLocalInput(body.startsAt);
      if (body.mode === 'silent') { body.endsMs = fromLocalInput(body.endsAt); body.resetSeconds = body.silentReset; }
      delete body.endsAt; delete body.silentReset;
      try {
        const r = await api('/api/auctions', { method: 'POST', body });
        aSave(r.code, { hostKey: r.hostKey });
        const hostLink = `${location.origin}/#/a/${r.code}?host=${encodeURIComponent(r.hostKey)}`;
        app.innerHTML = `
          <div class="pagehead"><h1>Auction Created</h1></div>
          <div class="card">
            <p>Bidders join with this code:</p>
            <div class="acode">${esc(r.code)}</div>
            <p class="muted">Or send them this link: <b>${esc(location.origin)}/#/a/${esc(r.code)}</b></p>
            <hr class="hr">
            <h3 style="margin-bottom:6px">Your private host link</h3>
            <p class="muted">Use it to start the auction and run it from any device. It's saved on this phone too. Don't share it.</p>
            <input id="hostLink" readonly value="${esc(hostLink)}">
            <div class="actbar" style="margin-top:12px"><button class="btn btn-blue" type="button" id="copyHost">Copy Host Link</button><a class="btn btn-green" href="#/a/${esc(r.code)}">Open the Auction Room</a></div>
          </div>`;
        document.getElementById('copyHost').addEventListener('click', async () => {
          document.getElementById('hostLink').select();
          try { await navigator.clipboard.writeText(hostLink); } catch { /* ignore */ }
          document.getElementById('copyHost').textContent = 'Copied';
        });
      } catch (err) { document.getElementById('aMsg').innerHTML = errorBox(err.message); }
    });
  }

  let auctionPoll = null;
  async function auctionRoom(params, rawCode) {
    const code = String(rawCode || '').toUpperCase();
    if (params.get('host')) { aSave(code, { hostKey: params.get('host') }); history.replaceState(null, '', '#/a/' + code); }
    if (auctionPoll) { clearInterval(auctionPoll); auctionPoll = null; }
    const route = '#/a/' + code;
    let st = null, offset = 0, tab = 'room', seenChat = 0, pendingRender = false;
    const creds = () => aStore(code);
    const call = (path, opts = {}) => {
      const c = creds(), headers = {};
      if (c.token) headers['X-Bidder'] = c.token;
      if (c.hostKey) headers['X-Host-Key'] = c.hostKey;
      return api(`/api/auctions/${code}${path}`, { ...opts, headers });
    };
    const now = () => Date.now() + offset;

    app.innerHTML = `
      <div class="crumbs"><a href="#/auctions">Calcutta Auctions</a> / ${esc(code)}</div>
      <div id="aHead">${loading('Loading auction…')}</div>
      <div id="aJoin"></div>
      <div id="aHostBar"></div>
      <div class="atabs" role="tablist">
        <button type="button" data-tab="room" class="on">Auction</button>
        <button type="button" data-tab="results">Results</button>
        <button type="button" data-tab="chat">Chat <span id="chatBadge" class="abadge" hidden></span></button>
      </div>
      <div id="aMain"></div>
      <div id="aChat" hidden>
        <div class="card achat"><div id="chatList" class="chatlist"></div>
          <form id="chatForm" style="display:flex;gap:8px;margin-top:10px"><input name="text" maxlength="300" placeholder="Say something…" autocomplete="off"><button class="btn btn-blue" type="submit">Send</button></form>
          <div id="chatMsg"></div></div>
      </div>
      <div id="aHost"></div>
      ${AUCTION_NOTE}`;

    const focusedIn = el => el && el.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);

    async function refresh(force = false) {
      if (!location.hash.startsWith(route)) { clearInterval(auctionPoll); auctionPoll = null; return; }
      try {
        const r = await call(force || !st ? '' : `?rev=${st.rev}`);
        offset = r.serverNow - Date.now();
        if (r.unchanged) return;
        st = r; draw();
      } catch (e) {
        if (!st) { document.getElementById('aHead').innerHTML = errorBox(e.message); clearInterval(auctionPoll); auctionPoll = null; }
      }
    }

    function secsLeft(endsAt) { return Math.max(0, Math.ceil((endsAt - now()) / 1000)); }
    const clock = s => s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h`
      : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m`
      : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);

    function drawHead() {
      const a = st.auction;
      document.getElementById('aHead').innerHTML = `
        <div class="pagehead" style="margin-bottom:12px">
          <div class="stake-top" style="justify-content:flex-start"><span class="stake-tag ${a.status === 'running' ? 'live' : a.status === 'done' ? 'lost' : ''}">${esc(aStatusLabel[a.status])} · ${a.mode === 'silent' ? 'Silent auction' : 'One player at a time'}</span>
          <button type="button" class="chip" id="shareBtn" style="cursor:pointer">Code ${esc(a.code)} · Share</button></div>
          <h1 style="margin-top:8px">${esc(a.title)}</h1>
        </div>
        <div class="stake-nums" style="margin-bottom:14px">
          <div><small>Pot</small><b>${cash(st.pot)}</b></div>
          <div><small>Sold</small><b>${st.items.filter(i => i.status === 'sold').length}/${st.items.length}</b></div>
          <div><small>Bidders</small><b>${st.bidders}</b></div>
        </div>`;
      document.getElementById('shareBtn').addEventListener('click', async () => {
        const link = `${location.origin}/#/a/${a.code}`;
        try { if (navigator.share) await navigator.share({ title: a.title, text: `Join the ${a.title} Calcutta. Code ${a.code}`, url: link }); else { await navigator.clipboard.writeText(link); document.getElementById('shareBtn').textContent = 'Link copied'; } } catch { /* ignore */ }
      });
    }

    function drawJoin() {
      const el = document.getElementById('aJoin');
      if (st.you || st.auction.status === 'done') { el.innerHTML = st.you ? `<p class="muted" style="margin:-4px 0 12px">Bidding as <b style="color:var(--text)">${esc(st.you.name)}</b></p>` : ''; return; }
      if (focusedIn(el)) return;
      el.innerHTML = `<form class="card" id="joinForm" style="margin-bottom:14px">
          <label class="f">${st.host ? 'Want to bid too? Join with the name everyone will see' : 'Join to bid: pick the name everyone will see'}</label>
          <div style="display:flex;gap:8px"><input name="name" maxlength="30" required placeholder="Your name"><button class="btn btn-green" type="submit">Join</button></div>
          <div id="joinMsg"></div></form>`;
      document.getElementById('joinForm').addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const r = await call('/join', { method: 'POST', body: { name: new FormData(e.target).get('name') } });
          aSave(code, { token: r.token, name: r.bidder.name });
          refresh(true);
        } catch (err) { document.getElementById('joinMsg').innerHTML = errorBox(err.message); }
      });
    }

    function bidButtons(item) {
      const a = st.auction, base = item.minNext;
      const opts = [base, base + a.increment * 2, base + a.increment * 5];
      return `<div class="abids" data-item="${item.id}">
          ${opts.map((v, i) => `<button type="button" class="btn ${i ? 'btn-out' : 'btn-green'}" data-bid="${v}">Bid ${cash(v)}</button>`).join('')}
        </div>
        <form class="abidform" data-item="${item.id}"><input name="amount" type="number" min="${base}" step="1" inputmode="numeric" placeholder="Other amount (${cash(base)}+)"><button class="btn btn-blue" type="submit">Bid</button></form>`;
    }

    function drawRoom() {
      const a = st.auction, main = document.getElementById('aMain');
      if (focusedIn(main)) { pendingRender = true; return; }
      pendingRender = false;
      const waiting = st.items.filter(i => i.status === 'waiting');
      const closed = st.items.filter(i => i.status === 'sold' || i.status === 'unsold');
      const soldList = closed.length ? `<h2 class="stake-h">Sold</h2><div class="card"><table class="t"><tbody>${closed.slice().reverse().map(i =>
        `<tr><td>${esc(i.name)}</td><td>${i.status === 'sold' ? `${esc(i.highBidder)}${i.mine ? ' <span class="chip g">You</span>' : ''}` : '<span class="muted">No sale</span>'}</td><td style="text-align:right">${i.status === 'sold' ? cash(i.highBid) : ''}</td></tr>`).join('')}</tbody></table></div>` : '';

      if (a.mode === 'silent') {
        const list = st.items.filter(i => i.status === 'open' || i.status === 'waiting');
        main.innerHTML = `
          ${a.status === 'setup' ? `<div class="card aup"><p class="muted" style="margin:0">${a.startsMs ? `Bidding opens <b style="color:var(--text)">${esc(fmtWhen(a.startsMs))}</b>.` : 'Waiting for the host to open bidding.'}${a.endsMs ? ` Bidding closes <b style="color:var(--text)">${esc(fmtWhen(a.endsMs))}</b>.` : ''} Every player is open at once. A bid in the last ${a.resetSeconds} seconds adds time to that player.</p></div>` : ''}
          ${a.status === 'running' && a.endsMs ? `<div class="card aup" style="margin-bottom:12px"><p style="margin:0">Bidding closes <b>${esc(fmtWhen(a.endsMs))}</b> <span class="aclock sm" data-ends="${a.endsMs}"></span></p><small class="muted">A bid in the last ${a.resetSeconds} seconds adds time to that player.</small></div>` : ''}
          <div class="silentgrid">${list.map(i => `
            <div class="card aitem${i.mine ? ' mine' : ''}">
              <div class="stake-top"><b style="font-size:18px">${esc(i.name)}</b>${i.status === 'open' ? `<span class="aclock sm" data-ends="${i.endsAt}"></span>` : ''}</div>
              <div class="muted" style="margin:4px 0 8px">${i.highBid != null ? `High bid <b style="color:var(--text)">${cash(i.highBid)}</b> · ${esc(i.highBidder)}${i.mine ? ' <span class="chip g">You</span>' : ''}` : `Opens at ${cash(a.minBid)}`}</div>
              ${i.status === 'open' ? bidButtons(i) : ''}
            </div>`).join('')}</div>
          ${soldList}`;
        return;
      }

      const cur = st.items.find(i => i.id === a.currentItem);
      let stage;
      if (a.status === 'setup') stage = `<div class="card aup"><small class="muted">Up first</small><h2>${esc(waiting[0]?.name || '—')}</h2><p class="muted" style="margin:0">Waiting for the host to start the auction. Opening bid ${cash(a.minBid)}, then ${cash(a.increment)} steps. Each player gets ${a.bidSeconds} seconds; a late bid resets the clock to ${a.resetSeconds}.</p></div>`;
      else if (a.status === 'done') stage = `<div class="card aup"><h2>Auction over</h2><p class="muted" style="margin:0">Pot: <b style="color:var(--text)">${cash(st.pot)}</b>. See the Results tab for owners and payouts.</p></div>`;
      else if (cur) {
        const open = cur.status === 'open';
        stage = `<div class="card aup${open ? ' live' : ''}">
            <div class="stake-top"><small class="muted">${open ? 'Now bidding' : cur.status === 'sold' ? 'Sold' : 'No sale'}</small>
              ${a.status === 'paused' ? '<span class="stake-tag">Paused</span>' : open ? `<span class="aclock" data-ends="${cur.endsAt}"></span>` : a.nextAt ? `<span class="muted">Next player in <b class="acount" data-ends="${a.nextAt}"></b></span>` : ''}</div>
            <h2>${esc(cur.name)}</h2>
            <div class="ahigh">${cur.highBid != null ? cash(cur.highBid) : cash(a.minBid)}</div>
            <div class="muted">${cur.highBid != null ? `${open ? 'High bid' : 'Sold to'}: <b style="color:var(--text)">${esc(cur.highBidder)}</b>${cur.mine ? ' <span class="chip g">You</span>' : ''}` : open ? 'No bids yet: opening bid' : 'Nobody bid on this player'}</div>
            ${open && a.status === 'running' ? `<div style="margin-top:12px">${cur.mine ? '<p class="amine">You have the high bid</p>' : bidButtons(cur)}</div>` : ''}
            <div id="bidErr"></div>
            ${st.currentBids.length ? `<div class="ahist">${st.currentBids.map(b => `<div><span>${esc(b.name)}</span><b>${cash(b.amount)}</b></div>`).join('')}</div>` : ''}
          </div>`;
      } else stage = `<div class="card aup"><p class="muted" style="margin:0">Getting the next player ready…</p></div>`;
      main.innerHTML = `${stage}
        ${waiting.length && a.status !== 'done' ? `<h2 class="stake-h">Up Next (${waiting.length})</h2><div class="card"><ol class="aqueue">${waiting.map(i => `<li>${esc(i.name)}${st.host ? ` <button type="button" class="linkbtn" data-remove="${i.id}">remove</button>` : ''}</li>`).join('')}</ol></div>` : ''}
        ${soldList}`;
    }

    function drawResults() {
      const a = st.auction, main = document.getElementById('aMain');
      if (focusedIn(main)) { pendingRender = true; return; }
      const sold = st.items.filter(i => i.status === 'sold');
      main.innerHTML = `
        <div class="card">
          <div class="stake-nums"><div><small>Pot</small><b>${cash(st.pot)}</b></div><div><small>House cut</small><b>${a.houseCut}%</b></div><div><small>To pay out</small><b>${cash(st.net)}</b></div></div>
          ${a.payouts.length ? `<table class="t" style="margin-top:12px"><thead><tr><th>Finish</th><th>Share</th><th style="text-align:right">Pays</th></tr></thead><tbody>${a.payouts.map((p, i) => `<tr><td>${ordinal(i + 1)}</td><td>${p}%</td><td style="text-align:right">${cash(st.placePay[i])}</td></tr>`).join('')}</tbody></table>` : ''}
        </div>
        <h2 class="stake-h">Players &amp; Owners</h2>
        ${sold.length ? `<div class="card" style="overflow-x:auto"><table class="t stakes-t"><thead><tr><th>Player</th><th>Owner</th><th>Price</th><th>Finish</th><th style="text-align:right">Won</th></tr></thead><tbody>${sold.map(i => `<tr>
            <td>${esc(i.name)}</td><td>${esc(i.highBidder)}${i.mine ? ' <span class="chip g">You</span>' : ''}</td><td>${cash(i.highBid)}</td>
            <td>${st.host ? `<select data-finish="${i.id}" aria-label="Finish for ${esc(i.name)}"><option value="">—</option>${Array.from({ length: Math.max(a.payouts.length, 8) }, (_, k) => `<option value="${k + 1}"${i.finish === k + 1 ? ' selected' : ''}>${ordinal(k + 1)}</option>`).join('')}</select>` : (i.finish ? ordinal(i.finish) : '—')}</td>
            <td style="text-align:right">${i.payout ? `<b>${cash(i.payout)}</b>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card"><p class="muted" style="margin:0">Nobody has been sold yet.</p></div>'}
        ${st.owners.length ? `<h2 class="stake-h">By Owner</h2><div class="card" style="overflow-x:auto"><table class="t stakes-t"><thead><tr><th>Owner</th><th>Players</th><th>Spent</th><th style="text-align:right">Won</th></tr></thead><tbody>${st.owners.map(o => `<tr><td>${esc(o.name)}</td><td>${o.players}</td><td>${cash(o.spent)}</td><td style="text-align:right">${o.won ? `<b>${cash(o.won)}</b>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${st.host ? '<p class="muted" style="font-size:14px">As host, set each player\'s finish after the tournament and the payouts fill in.</p>' : ''}`;
    }

    function drawChat() {
      const list = document.getElementById('chatList');
      const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
      list.innerHTML = st.chat.length ? st.chat.map(c => `<div class="cmsg${c.host ? ' host' : ''}"><b>${esc(c.name)}</b> ${esc(c.text)}</div>`).join('') : '<p class="muted">No messages yet.</p>';
      if (atBottom || tab === 'chat') list.scrollTop = list.scrollHeight;
      const badge = document.getElementById('chatBadge');
      if (tab === 'chat') seenChat = st.chat.length;
      const unread = st.chat.length - seenChat;
      badge.hidden = unread <= 0; badge.textContent = unread > 9 ? '9+' : String(unread);
      document.getElementById('chatForm').hidden = !st.you && !st.host;
    }

    function drawHost() {
      const el = document.getElementById('aHost');
      if (!st.host) { el.innerHTML = ''; document.getElementById('aHostBar').innerHTML = ''; return; }
      if (focusedIn(el) || document.querySelector('#aHost .armed, #aHostBar .armed')) return;
      const a = st.auction, cur = st.items.find(i => i.id === a.currentItem);
      const btn = (act, label, cls = 'btn-out') => `<button type="button" class="btn ${cls} btn-sm" data-host="${act}">${label}</button>`;
      const controls = [];
      if (a.status === 'setup') controls.push(btn('start', a.mode === 'silent' ? 'Open Bidding Now' : 'Start Auction', 'btn-green'));
      if (a.status === 'running' && a.mode === 'live') controls.push(btn('pause', 'Pause'));
      if (a.status === 'paused') controls.push(btn('resume', 'Resume', 'btn-green'));
      if (a.mode === 'live' && cur && cur.status === 'open' && a.status !== 'done') controls.push(btn('sell', 'Sell Now', 'btn-blue'), btn('pass', 'Pass (No Sale)'));
      if (a.mode === 'live' && a.status === 'running' && (!cur || cur.status !== 'open')) controls.push(btn('next', 'Next Player Now'));
      if (a.status === 'running' || a.status === 'paused') controls.push(btn('end', 'End Auction'));
      document.getElementById('aHostBar').innerHTML = `
        <div class="card ahostbar">${a.status === 'setup' ? `<p style="margin:0 0 8px;font-weight:700">Bidding isn't open yet. Tap <span style="color:var(--green)">${a.mode === 'silent' ? 'Open Bidding Now' : 'Start Auction'}</span> when you're ready.</p>` : '<small class="muted">Host controls</small>'}
          <div class="actbar" style="margin-top:6px">${controls.join('') || '<span class="muted">The auction is over. Set finishes on the Results tab.</span>'}</div>
          <div id="hostMsg"></div></div>`;
      el.innerHTML = `
        <h2 class="stake-h">Host Tools</h2>
        <div class="card">
          ${a.mode === 'silent' && a.status !== 'done' ? `<form id="setEnd"><label class="f">Bidding ends</label><div style="display:flex;gap:8px"><input name="endsAt" type="datetime-local" required value="${a.endsMs ? toLocalInput(a.endsMs) : ''}"><button class="btn btn-out btn-sm" type="submit">Save</button></div>${a.endsMs ? `<small class="muted">Now: ${esc(fmtWhen(a.endsMs))}</small>` : ''}</form><hr class="hr">` : ''}
          ${a.status !== 'done' ? `<form id="addPlayers"><label class="f">Add players (one per line)</label><textarea name="items" rows="3"></textarea><button class="btn btn-out btn-sm" type="submit" style="margin-top:8px">Add</button></form><hr class="hr">` : ''}
          <button type="button" class="btn btn-sm btn-out" data-host="delete" style="color:var(--red)">Delete Auction</button>
        </div>`;
      const setEnd = document.getElementById('setEnd');
      if (setEnd) setEnd.addEventListener('submit', async e => {
        e.preventDefault();
        document.activeElement && document.activeElement.blur();
        await hostDo('setend', { endsMs: fromLocalInput(new FormData(setEnd).get('endsAt')) });
      });
      const add = document.getElementById('addPlayers');
      if (add) add.addEventListener('submit', async e => {
        e.preventDefault();
        await hostDo('add', { items: new FormData(add).get('items') });
        add.reset(); refresh(true);
      });
    }

    async function hostDo(action, extra = {}, btn = null) {
      if (action === 'end' && !tapTwice(btn, 'end', 'Tap again to end')) return;
      if (action === 'delete' && !tapTwice(btn, 'delete', 'Tap again to delete')) return;
      try {
        await call('/host', { method: 'POST', body: { action, ...extra } });
        if (action === 'delete') { location.hash = '#/auctions'; return; }
        refresh(true);
      } catch (err) { const m = document.getElementById('hostMsg'); if (m) m.innerHTML = errorBox(err.message); else alert(err.message); }
    }

    function draw() {
      if (!st) return;
      drawHead(); drawJoin();
      if (tab === 'room') drawRoom(); else if (tab === 'results') drawResults();
      drawChat(); drawHost(); tickClocks();
    }

    function tickClocks() {
      document.querySelectorAll('#aMain [data-ends]').forEach(el => {
        const s = secsLeft(Number(el.dataset.ends));
        el.textContent = el.classList.contains('acount') ? `${s}s` : clock(s);
        el.classList.toggle('urgent', !el.classList.contains('acount') && s <= 5);
      });
    }

    async function bid(itemId, amount) {
      const errBox = document.getElementById('bidErr');
      if (!st.you) {
        const input = document.querySelector('#joinForm [name=name]');
        const msg = document.getElementById('joinMsg');
        if (msg) msg.innerHTML = '<p class="aerr">Type your name and tap Join first, then place your bid.</p>';
        if (input) { input.scrollIntoView({ behavior: 'smooth', block: 'center' }); input.focus(); }
        return;
      }
      try { await call('/bid', { method: 'POST', body: { itemId, amount } }); if (errBox) errBox.innerHTML = ''; refresh(true); }
      catch (err) { if (errBox) errBox.innerHTML = `<p class="aerr">${esc(err.message)}</p>`; else alert(err.message); refresh(true); }
    }

    document.querySelector('.atabs').addEventListener('click', e => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      tab = b.dataset.tab;
      document.querySelectorAll('.atabs button').forEach(x => x.classList.toggle('on', x === b));
      document.getElementById('aMain').hidden = tab === 'chat';
      document.getElementById('aChat').hidden = tab !== 'chat';
      draw();
    });
    const main = document.getElementById('aMain');
    main.addEventListener('click', e => {
      const b = e.target.closest('[data-bid]');
      if (b) { bid(Number(b.closest('[data-item]').dataset.item), Number(b.dataset.bid)); return; }
      const r = e.target.closest('[data-remove]');
      if (r) hostDo('remove', { itemId: Number(r.dataset.remove) }, r);
    });
    main.addEventListener('submit', e => {
      const f = e.target.closest('.abidform'); if (!f) return;
      e.preventDefault();
      const amt = Number(new FormData(f).get('amount'));
      document.activeElement && document.activeElement.blur();
      if (amt > 0) bid(Number(f.dataset.item), amt);
    });
    main.addEventListener('change', e => {
      const s = e.target.closest('[data-finish]');
      if (s) { s.blur(); hostDo('finish', { itemId: Number(s.dataset.finish), finish: s.value }); }
    });
    main.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !focusedIn(main)) draw(); }, 50));
    for (const id of ['aHost', 'aHostBar']) document.getElementById(id).addEventListener('click', e => { const b = e.target.closest('[data-host]'); if (b) hostDo(b.dataset.host, {}, b); });
    document.getElementById('chatForm').addEventListener('submit', async e => {
      e.preventDefault();
      const input = e.target.elements.text;
      try { await call('/chat', { method: 'POST', body: { text: input.value } }); input.value = ''; refresh(true); }
      catch (err) { document.getElementById('chatMsg').innerHTML = errorBox(err.message); }
    });

    await refresh(true);
    auctionPoll = setInterval(() => { refresh(); tickClocks(); }, 1500);
    const clockTimer = setInterval(() => { if (!location.hash.startsWith(route)) clearInterval(clockTimer); else tickClocks(); }, 250);
  }
  const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');

  // Calcutta auctions were retired (Dec 2026): old links land on the home page.
  routes['/auctions'] = routes['/a'] = async () => { location.replace('/'); };

  routes['/account'] = async () => {
    const since = memberSince();
    const sinceLabel = new Date(since).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const saved = lsGet(LS.saved), submissions = lsGet(LS.submissions), claims = lsGet(LS.claims), alerts = lsGet(LS.alerts), recent = lsGet(LS.recent);
    app.innerHTML = `
      <div class="pagehead"><h1>Welcome back, Player!</h1>
        <p class="muted">Member since ${esc(sinceLabel)}. Sign-in isn't connected yet, so saves live on this device.</p></div>
      <div class="stats">
        <div class="stat"><b>${saved.length}</b><span>Saved tournaments</span></div>
        <div class="stat"><b>${submissions.length}</b><span>Submissions</span></div>
        <div class="stat"><b>${alerts.length}</b><span>Active alerts</span></div>
        <div class="stat"><b>${claims.length}</b><span>Claims</span></div>
      </div>
      <h2 style="margin-top:26px">Quick Actions</h2>
      <div class="qa">
        <a href="#/search"><span>🔍</span>Find a tournament</a>
        <a href="#/calendar"><span>📅</span>View calendar</a>
        <a href="#/alerts"><span>🔔</span>Manage alerts</a>
        <a href="#/post"><span>➕</span>Post a tournament</a>
      </div>
      <div class="tabs" id="acctTabs">
        <button class="on" data-tab="saved">Saved</button>
        <button data-tab="posts">My posts</button>
        <button data-tab="venues">My venues</button>
        <button data-tab="alerts">My alerts</button>
      </div>
      <div id="acctBody"></div>
      <h2 style="margin-top:26px">Recently Viewed</h2>
      <div id="acctRecent" class="results">
        ${recent.length ? recent.map(tournamentCard).join('') : '<div class="loadwrap"><p class="muted">Tournaments you open will show up here.</p></div>'}
      </div>`;

    function renderTab(tab) {
      const body = document.getElementById('acctBody');
      if (tab === 'saved') {
        body.innerHTML = saved.length ? `<div class="results">${saved.map(tournamentCard).join('')}</div>`
          : `<div class="loadwrap"><p class="muted">No saved tournaments yet. Tap the ☆ on any tournament to save it.</p></div>`;
      } else if (tab === 'posts') {
        body.innerHTML = submissions.length ? `<div class="results">${submissions.map(s => `
          <a class="tcard tcard-simple" href="#/t/${s.id}">
            <h3>${esc(s.name)}</h3>
            <div class="muted">${esc(fmtDate(s.date))}</div>
            <div class="muted">${esc(s.venue?.name || '')}${s.venue?.city ? ' — ' + esc(s.venue.city) + ', ' + esc(s.venue.state || '') : ''}</div>
            <div class="facts"><span>${s.status === 'pending' ? 'Pending review' : 'Submitted'}</span></div>
          </a>`).join('')}</div>`
          : `<div class="loadwrap"><p class="muted">Nothing posted yet. <a href="#/post">Post a tournament</a> for free.</p></div>`;
      } else if (tab === 'venues') {
        const uniq = new Map();
        for (const c of claims) if (!uniq.has(c.tournamentId)) uniq.set(c.tournamentId, c);
        body.innerHTML = uniq.size ? `<div class="results">${[...uniq.values()].map(c => `
          <a class="tcard tcard-simple" href="#/t/${c.tournamentId}"><h3>Claimed Tournament #${esc(c.tournamentId)}</h3>
          <div class="muted">Claimed ${esc(fmtDate((c.at || '').slice(0, 10)))}</div></a>`).join('')}</div>`
          : `<div class="loadwrap"><p class="muted">No claimed venues yet. Run a tournament? <a href="#/claim">Claim your listing</a>.</p></div>`;
      } else {
        body.innerHTML = alerts.length ? `<ul class="statelist">${alerts.map(a => `<li>${esc(a.email)}</li>`).join('')}</ul>`
          : `<div class="loadwrap"><p class="muted">No alerts set up on this device yet. <a href="#/alerts">Get alerts</a>.</p></div>`;
      }
    }
    document.getElementById('acctTabs').addEventListener('click', e => {
      const btn = e.target.closest('button[data-tab]'); if (!btn) return;
      document.querySelectorAll('#acctTabs button').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
      renderTab(btn.dataset.tab);
    });
    renderTab('saved');
  };

  routes['/games'] = async () => {
    app.innerHTML = `<div class="pagehead"><h1>Browse by Game</h1></div><div id="gameGrid" class="tiles gametiles">${loading()}</div>`;
    try {
      const data = await api('/api/tournaments?limit=50000');
      const counts = {};
      for (const t of data.tournaments) counts[t.game] = (counts[t.game] || 0) + 1;
      const order = GAMES.filter(g => g !== 'Other').concat('Other');
      document.getElementById('gameGrid').innerHTML = order.map(g => gameTile(g, counts[g] || 0)).join('');
    } catch (e) { document.getElementById('gameGrid').innerHTML = errorBox(e.message); }
  };

  routes['/results'] = async () => {
    app.innerHTML = `
      <div class="pagehead"><h1>Past Tournaments</h1>
        <p class="muted">A running archive of tournaments that have already happened.</p></div>
      <div id="pastList" class="results">${loading()}</div>
      <div class="actbar" id="pastMoreWrap" style="display:none">
        <button class="btn btn-out" id="pastMoreBtn">Load more</button>
      </div>`;
    let offset = 0;
    const limit = 30;
    let total = 0;
    const listEl = document.getElementById('pastList');
    const moreWrap = document.getElementById('pastMoreWrap');
    const moreBtn = document.getElementById('pastMoreBtn');
    async function loadMore() {
      try {
        const data = await api(`/api/tournaments/past?limit=${limit}&offset=${offset}`);
        total = data.total;
        if (offset === 0) listEl.innerHTML = data.tournaments.length ? '' : '<div class="loadwrap"><p class="muted">No past tournaments yet — check back once some have happened.</p></div>';
        listEl.insertAdjacentHTML('beforeend', data.tournaments.map(tournamentCard).join(''));
        offset += data.tournaments.length;
        moreWrap.style.display = offset < total ? '' : 'none';
      } catch (e) { listEl.innerHTML = errorBox(e.message); }
    }
    moreBtn.addEventListener('click', loadMore);
    await loadMore();
  };

  routes['/scout'] = async () => {
    const submissions = lsGet(LS.submissions);
    app.innerHTML = `
      <div class="pagehead"><h1>Tournament Scout</h1>
        <p class="muted">Report a tournament you spotted. Help Billiard Action Time keep the database growing.</p></div>
      <div class="card">
        <h2>How It Works</h2>
        <ol class="steps3">
          <li>Take a photo or screenshot of the flyer.</li>
          <li>Email it to billiardactiontime@gmail.com.</li>
          <li>We review and post it.</li>
        </ol>
        <div class="actbar">
          <a class="btn btn-blue" href="#/post">📧 Email Us a Flyer</a>
          <a class="btn btn-out" href="#/account">View my scouts</a>
        </div>
        <input type="file" id="scoutFlyerInput" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none">
        <p class="muted" id="scoutStatus"></p>
      </div>
      <div class="card" style="margin-top:16px">
        <h2>Scout Badges</h2>
        <p class="muted">You have posted ${submissions.length} tournament${submissions.length === 1 ? '' : 's'}.</p>
        <div id="badgeGrid" class="badgegrid">${loading('Checking verified count…')}</div>
      </div>`;

    document.getElementById('scoutUploadBtn')?.addEventListener('click', () => document.getElementById('scoutFlyerInput').click());
    document.getElementById('scoutFlyerInput').addEventListener('change', async e => {
      const file = e.target.files[0];
      const status = document.getElementById('scoutStatus');
      if (!file) return;
      let cfg;
      try { cfg = await api('/api/config'); } catch { cfg = { scan: false }; }
      if (!cfg.scan) { status.textContent = "Flyer scanning isn't turned on for this site yet. You can still post manually."; e.target.value = ''; return; }
      status.textContent = 'Reading flyer…';
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const data = await api('/api/scan', { method: 'POST', body: { image: reader.result } });
          sessionStorage.setItem('bat_scanned_flyer', JSON.stringify(data.fields || {}));
          try { sessionStorage.setItem('bat_scanned_flyer_image', reader.result); } catch { /* too big, skip */ }
          status.textContent = 'Got it! Opening the post form…';
          location.hash = '#/post';
        } catch (err) { status.textContent = 'Could not read that flyer: ' + err.message; e.target.value = ''; }
      };
      reader.readAsDataURL(file);
    });

    (async () => {
      const grid = document.getElementById('badgeGrid');
      let verified = 0;
      const toCheck = submissions.slice(0, 100);
      await Promise.all(toCheck.map(async s => {
        try { const t = await api('/api/tournaments/' + s.id); if (t.status === 'published') verified++; } catch { /* not visible / removed */ }
      }));
      const tiers = [1, 10, 25, 50, 100];
      grid.innerHTML = `
        <div class="badge on"><div class="hex">★</div><small>Tournament Scout</small></div>
        ${tiers.map(n => `<div class="badge${verified >= n ? ' on' : ''}"><div class="hex">${n}</div><small>${n} Verified</small></div>`).join('')}`;
    })();
  };

  function notFound() { app.innerHTML = `<div class="pagehead"><h1>Page not found</h1></div><a class="btn btn-out" href="#/">Go home</a>`; }

  // -------------------------------------------------------------- router
  // Sections also live at real addresses (/calendar, /matches, …) so search engines can list them.
  // A "#/…" link still wins when present; otherwise the address itself picks the page.
  const APP_PATHS = new Set(['search', 'calendar', 'games', 'venues', 'near', 'results', 'stakes', 'tournament-results', 'post', 'alerts', 'newsletter', 'scout', 'account', 'claim', 'report']);
  function pathRoute() {
    const seg = location.pathname.split('/')[1] || '';
    return APP_PATHS.has(seg) ? location.pathname.replace(/\/+$/, '') + location.search : '/';
  }
  function parseHash() {
    const raw = location.hash.slice(1) || pathRoute();
    const [pathPart, queryPart] = raw.split('?');
    const params = new URLSearchParams(queryPart || '');
    const segs = pathPart.split('/').filter(Boolean);
    return { pathPart, params, segs };
  }

  // Tells the server which page was shown and where the visitor came from (the referring site
  // and any ?utm_source= tag on the link). Skipped on devices logged into Admin so the owner's
  // own browsing doesn't count. Never blocks or breaks the page if it fails.
  const landing = (() => {
    const fromSearch = new URLSearchParams(location.search).get('utm_source');
    const hashQ = new URLSearchParams((location.hash.split('?')[1]) || '');
    const fromHash = hashQ.get('utm_source');
    const campaign = new URLSearchParams(location.search).get('utm_campaign') || hashQ.get('utm_campaign') || '';
    return { ref: document.referrer || '', utm: fromSearch || fromHash || '', campaign };
  })();
  function trackPage(pathPart) {
    if (adminToken() || pathPart.startsWith('/admin')) return;
    try {
      fetch('/api/track', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ page: pathPart, ref: landing.ref, utm: landing.utm, campaign: landing.campaign }) }).catch(() => {});
    } catch { /* ignore */ }
  }

  async function render() {
    const { pathPart, params, segs } = parseHash();
    window.scrollTo(0, 0);
    trackPage(pathPart);
    try { window.dispatchEvent(new Event('bat:route')); } catch {}
    const shorts = document.getElementById('homeShorts');
    if (shorts) shorts.hidden = !(segs.length === 0 || pathPart === '/');
    // exact match first
    if (routes[pathPart]) return routes[pathPart](params);
    // /prefix/:id style
    if (segs.length === 2 && routes['/' + segs[0]]) return routes['/' + segs[0]](params, segs[1]);
    if (segs.length === 0) return routes['/'](params);
    notFound();
  }

  app.addEventListener('click', e => {
    const btn = e.target.closest('.savebtn');
    if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    let t; try { t = JSON.parse(btn.dataset.t); } catch { return; }
    const nowSaved = toggleSaved(t);
    btn.classList.toggle('on', nowSaved);
    btn.textContent = nowSaved ? '★' : '☆';
  });

  const ftrNlForm = document.getElementById('ftrNlForm');
  if (ftrNlForm) ftrNlForm.addEventListener('submit', async e => {
    e.preventDefault();
    const email = new FormData(e.target).get('email');
    const msg = document.getElementById('ftrNlMsg');
    try {
      await api('/api/subscribe', { method: 'POST', body: { email } });
      recordAlert(email);
      msg.textContent = "✓ You're subscribed!";
      e.target.reset();
    } catch (err) { msg.textContent = '⚠ ' + err.message; }
  });

  memberSince();
  window.addEventListener('hashchange', render);
  window.addEventListener('popstate', render);
  // Same-page navigation for links to the app's own sections: no full reload, just draw the new page.
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.hash) return;
    const seg = url.pathname.split('/')[1] || '';
    if (url.pathname !== '/' && !(APP_PATHS.has(seg) && (url.pathname.split('/').filter(Boolean).length === 1 || /^\/tournament-results\/new\/?$/.test(url.pathname)))) return;
    e.preventDefault();
    history.pushState(null, '', url.pathname + url.search);
    render();
  });
  document.getElementById('menuBtn').addEventListener('click', () => document.getElementById('nav').classList.toggle('open'));
  document.getElementById('nav').addEventListener('click', e => { if (e.target.closest('a')) e.currentTarget.classList.remove('open'); });
  render();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  }
})();
