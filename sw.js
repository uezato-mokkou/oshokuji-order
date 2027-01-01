/* ===== お食事注文：アプリの部品を端末にしまっておく（サービスワーカー） =====
   押したらすぐ起動できるように、画面のファイル（index.html）・アイコン・文字の形（フォント）を端末にしまう。
   ・ふだん開いたとき：しまってある画面をすぐ出す。うしろで新しい画面を取りにいき、しまい直す（次に開いたときに新しくなる）
   ・新しい版に切り替えるとき（アドレスに ?v= が付く。アプリの「新しい版があります」から）：ネットから取り直す
   ・データ（Supabase の注文・献立など）と version.json は、しまわない。いつも最新を取りにいく
   ・同じサイトにあるほかのアプリ（/bento-order/ など）には、さわらない
   ・しまってあるものが消えていても（ほかのアプリが消すことがある）、ネットから取りにいくので動く */
const VERSION = '20270101-2';
const SHELL = 'osk-shell-' + VERSION;
const FONTS = 'osk-fonts-1';
const SCOPE = self.registration.scope;                 /* 例：https://uezato-mokkou.github.io/oshokuji-order/ */
const HOME = SCOPE;                                    /* 画面のファイルは、この1つの名前でしまう */
const SCOPE_PATH = new URL(SCOPE).pathname;
const PRE = ['manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png', 'favicon-32.png', 'shop-taira.png', 'shop-kako.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    /* 画面のファイルと部品をしまう。ネットに「変わったか」を確かめてから（変わっていなければ、ブラウザが持っているものを使う。
       電波のむだ使いをしない）。取れなかったものは、あとで使うときに取る */
    await Promise.all([HOME].concat(PRE.map((u) => SCOPE + u)).map(async (u) => {
      try { const r = await fetch(new Request(u, { cache: 'no-cache' })); if (r.ok) await c.put(u, r); } catch (err) { /* あとで取る */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    /* 前の版の「しまったもの」だけ消す（ほかのアプリのものは消さない） */
    await Promise.all(keys.filter((k) => k.indexOf('osk-shell-') === 0 && k !== SHELL).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (url.pathname.indexOf(SCOPE_PATH) !== 0) return;              /* ほかのアプリ */
    const rel = url.pathname.slice(SCOPE_PATH.length);
    if (rel === 'version.json' || rel === 'sw.js') return;             /* いつもネット */
    if (req.mode === 'navigate') { e.respondWith(page(e, url)); return; }
    if (PRE.indexOf(rel) >= 0 || /\.(png|ico)$/.test(rel)) { e.respondWith(kept(req, SHELL, true)); return; }
    return;
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') { e.respondWith(kept(req, FONTS, false)); }
});

/* 画面のファイル */
async function page(e, url) {
  const fresh = url.searchParams.has('v');                            /* 新しい版への切り替え */
  const c = await caches.open(SHELL);
  /* ネットから取る：切り替えのときは、アドレスごと（?v= 付き）取りにいき、途中の置き場の古いものを使わない */
  const net = fetch(new Request(fresh ? url.href : HOME, { cache: fresh ? 'reload' : 'no-cache', credentials: 'same-origin' }))
    .then(async (r) => { if (r.ok && r.type === 'basic') await c.put(HOME, r.clone()); return r; });
  if (!fresh) {
    const hit = (await c.match(HOME)) || (await caches.match(HOME));
    if (hit) { e.waitUntil(net.catch(() => null)); return hit; }       /* しまってあるものをすぐ出す。新しいものは、うしろでしまう */
  }
  try {
    return await net;
  } catch (err) {
    const hit = await caches.match(HOME);                              /* 電波がないとき：しまってあるもの */
    if (hit) return hit;
    throw err;
  }
}

/* アイコン・文字の形：しまってあればそれを、なければ取ってしまう */
async function kept(req, name, ignoreSearch) {
  const c = await caches.open(name);
  const hit = await c.match(req, { ignoreSearch });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok && (r.type === 'basic' || r.type === 'cors')) { try { await c.put(req, r.clone()); } catch (err) { /* しまえなくても使える */ } }
  return r;
}
