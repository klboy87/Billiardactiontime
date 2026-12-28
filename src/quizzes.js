// Pool quizzes (/quizzes/): quick true-or-false games that keep visitors clicking from one page to the next.
// Ad spaces sit between every few questions (src/ads.js). Answers and the score run in public/quiz.js.
import { layout } from './seo.js';
import { adSlot } from './ads.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// [statement, true/false, why]
export const QUIZZES = [
  { slug: 'pool-trivia-true-or-false', title: 'Pool Trivia: True or False?', short: 'True or false: 15 pool facts',
    desc: 'Think you know pool? 15 true-or-false questions about tables, balls, racks and the rules of 8-ball, 9-ball and more. See your score at the end.',
    intro: 'Fifteen statements about the game. Tap True or False, see the answer, and get your score at the end.',
    qs: [
      ['A standard pool table has six pockets.', true, 'Four corner pockets and two side pockets.'],
      ['A full set of pool balls has 15 numbered balls plus the cue ball.', true, 'Balls 1 to 15, plus the white cue ball.'],
      ['The solid balls are numbered 1 through 8.', false, 'Solids are 1 through 7. The 8-ball is black and belongs to neither group.'],
      ['9-ball is racked in a diamond shape.', true, 'The 1-ball goes on the foot spot and the 9-ball in the middle of the diamond.'],
      ['In 9-ball, you must hit the lowest-numbered ball on the table first.', true, 'The lowest ball must be hit first, but any ball can go in after that.'],
      ['Pocketing the 9-ball on a legal break wins the game in 9-ball.', true, 'A legal break that drops the 9 is an instant win.'],
      ['A "scratch" means the cue ball went into a pocket.', true, 'Scratching is a foul, and your opponent usually gets ball in hand.'],
      ['The diamonds on the rails are just decoration.', false, 'They are aiming marks. Players use them to plan bank and kick shots.'],
      ['Tournament pool tables are usually 9 feet long.', true, 'The 9-foot table is the pro and big-tournament standard. Bars usually have 7-foot tables.'],
      ['Three-cushion billiards is played on a table with pockets.', false, 'Carom tables have no pockets. You score by hitting both object balls and three rails.'],
      ['Hitting the cue ball twice on one stroke is legal.', false, 'That is a double hit, and it is a foul.'],
      ['In one pocket, each player needs 8 balls in their own pocket to win.', true, 'Each player picks one corner pocket at the foot of the table, and the first to 8 balls wins.'],
      ['Straight pool is also called 14.1 continuous.', true, 'Fourteen balls are re-racked and one is left on the table, so you can keep running balls.'],
      ['A snooker table is smaller than a pool table.', false, 'A full-size snooker table is 12 feet long, bigger than any pool table.'],
      ['The head string is the line you break from behind.', true, 'The cue ball starts behind the head string, the imaginary line through the second diamonds.']
    ] },
  { slug: 'pool-legends-true-or-false', title: 'Pool Legends Quiz: True or False?', short: 'Legends of the game: 12 questions',
    desc: 'How well do you know the legends of pool? 12 true-or-false questions about Mosconi, Efren Reyes, Minnesota Fats, The Hustler and more.',
    intro: 'Twelve statements about the greatest players and the most famous moments in pool. How many can you get?',
    qs: [
      ['Efren Reyes is nicknamed "The Magician."', true, 'Reyes, from the Philippines, earned the name with shots nobody else would try.'],
      ['Willie Mosconi\'s famous record run in straight pool was 526 balls in a row.', true, 'He ran 526 balls without a miss at an exhibition in Springfield, Ohio, in 1954.'],
      ['Paul Newman played "Fast Eddie" Felson in The Hustler.', true, 'The Hustler came out in 1961, and Newman played Fast Eddie again in The Color of Money.'],
      ['Tom Cruise starred in The Color of Money.', true, 'He played Vincent, the young player Fast Eddie takes on the road, in the 1986 film.'],
      ['"Minnesota Fats" was a made-up character with no real-life player behind him.', false, 'Rudolf Wanderone claimed the name after The Hustler and became famous as Minnesota Fats.'],
      ['The Mosconi Cup is a team event between the USA and Europe.', true, 'It started in 1994 and is pool\'s answer to golf\'s Ryder Cup.'],
      ['Jeanette Lee is known as "The Black Widow."', true, 'Lee was one of the most famous players in the world in the 1990s.'],
      ['Allison Fisher grew up in the United States.', false, 'Fisher is from England. She was a snooker champion before moving to pool in the U.S.'],
      ['Earl Strickland\'s nickname is "The Pearl."', true, 'Strickland is a multiple world 9-ball champion known for his fiery temper.'],
      ['Shane Van Boening is from South Dakota.', true, 'The "South Dakota Kid" is one of the best American players of his era.'],
      ['Fargo Ratings are a rating system for pool players\' skill.', true, 'FargoRate, created by Mike Page, gives players a number based on their game results.'],
      ['Willie Mosconi was the technical adviser on The Hustler.', true, 'Mosconi worked with Paul Newman on his game for the film and even appears in it.']
    ] }
];
export const RULES_QUIZ = { href: '/tools/pool-rules-quiz', title: 'Pool Rules Quiz', short: 'Rules of 8-ball, 9-ball and more: 12 questions' };
const READS = [['/blog/oldest-pool-halls-in-america-you-can-still-play', "4 of America's oldest pool halls you can still play in"], ['/guides/8-ball-rules', '8-ball rules, explained'], ['/learn', 'New to pool? Start here']];

const others = slug => [...QUIZZES.filter(q => q.slug !== slug).map(q => ({ href: `/quizzes/${q.slug}`, title: q.title, short: q.short })), RULES_QUIZ];
const card = q => `<a class="card" href="${q.href}" style="display:block;padding:14px 18px;text-decoration:none"><b style="font-size:18px">${esc(q.title)}</b><br><span class="muted">${esc(q.short)}</span></a>`;

export function quizIndexPage(cfg) {
  const all = [...QUIZZES.map(q => ({ href: `/quizzes/${q.slug}`, title: q.title, short: q.short })), RULES_QUIZ];
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <span>Quizzes</span></nav>
  <div class="pagehead"><h1>Pool Quizzes</h1><p>Quick, free quizzes about the rules, the history and the legends of pool. Share your score with your league team.</p></div>
  <div style="display:grid;gap:12px">${all.map(card).join('')}</div>${adSlot(cfg)}
  <section class="sec seo-sec"><h2>More to read</h2><ul class="seo-list">${READS.map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}</ul></section>`;
  return layout(cfg, { title: 'Pool Quizzes: Trivia, Rules and Legends | Billiard Action Time', description: 'Free pool quizzes: true-or-false pool trivia, the legends of the game and a rules quiz for 8-ball and 9-ball.', path: '/quizzes/', body });
}

export function quizPage(cfg, slug) {
  const q = QUIZZES.find(x => x.slug === slug);
  if (!q) return null;
  const ad = adSlot(cfg);
  const items = q.qs.map(([s, ok, why], i) => `<li class="card qz" data-ok="${ok ? 1 : 0}" style="padding:14px 18px;margin:0 0 12px">
    <p style="margin:0 0 10px;font-size:18px;font-weight:700">${i + 1}. ${esc(s)}</p>
    <div style="display:flex;gap:10px"><button type="button" class="btn btn-out" data-a="1">True</button><button type="button" class="btn btn-out" data-a="0">False</button></div>
    <p class="qz-why" hidden style="margin:10px 0 0"></p><noscript><p style="margin:10px 0 0"><b>${ok ? 'True' : 'False'}.</b> ${esc(why)}</p></noscript>
    <template>${esc(why)}</template></li>${ad && (i + 1) % 5 === 0 && i + 1 < q.qs.length ? `</ol>${ad}<ol class="qz-list" start="${i + 2}" style="list-style:none;padding:0;margin:0">` : ''}`).join('');
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/quizzes/">Quizzes</a> <span>/</span> <span>${esc(q.title)}</span></nav>
  <article class="card guide"><h1>${esc(q.title)}</h1><p class="lead-muted">${esc(q.intro)}</p></article>
  <div id="quiz" data-total="${q.qs.length}" style="margin-top:14px"><ol class="qz-list" style="list-style:none;padding:0;margin:0">${items}</ol></div>
  <div id="quizScore" class="card" style="padding:16px 18px;margin-top:4px" aria-live="polite"><p class="muted" style="margin:0">Answer all ${q.qs.length} to see your score.</p></div>
  <section class="sec seo-sec"><h2>Play another quiz</h2><div style="display:grid;gap:12px">${others(q.slug).map(card).join('')}</div></section>
  <section class="sec seo-sec"><h2>More to read</h2><ul class="seo-list">${READS.map(([h, t]) => `<li><a href="${h}">${esc(t)}</a></li>`).join('')}</ul></section>`;
  const ld = { '@context': 'https://schema.org', '@type': 'Quiz', name: q.title, description: q.desc, url: `${cfg.publicUrl}/quizzes/${q.slug}`, about: 'Pool and billiards',
    hasPart: q.qs.map(([s, ok, why]) => ({ '@type': 'Question', name: s, acceptedAnswer: { '@type': 'Answer', text: `${ok ? 'True' : 'False'}. ${why}` } })) };
  return layout(cfg, { title: `${q.title} | Billiard Action Time`, description: q.desc, path: `/quizzes/${q.slug}`, body, jsonld: [ld], scripts: ['/quiz.js'] });
}
