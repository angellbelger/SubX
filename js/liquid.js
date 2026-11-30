/* =====================================================================
   LIQUID — home page interactions
   - layered parallax background + hero + image bands
   - Liquid Glass specular highlight
   - software hover previews (local video, YouTube, or screenshot sequence)
   - scroll reveals, nav toggle, back-to-top
   No dependencies. Respects prefers-reduced-motion and hover capability.
   ===================================================================== */
(function () {
  'use strict';

  var doc = document, win = window;
  var mqReduce = win.matchMedia('(prefers-reduced-motion: reduce)');
  var mqHover  = win.matchMedia('(hover: hover) and (pointer: fine)');
  var reduce = mqReduce.matches, canHover = mqHover.matches;
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', function (e) { reduce = e.matches; });
  if (mqHover.addEventListener)  mqHover.addEventListener('change',  function (e) { canHover = e.matches; });

  function $(s, c) { return (c || doc).querySelector(s); }
  function $$(s, c) { return [].slice.call((c || doc).querySelectorAll(s)); }

  /* ------------------------------------------------------------------
     Nav toggle + back to top (js/article.js is not present in the repo)
     ------------------------------------------------------------------ */
  var toggle = $('#navToggle'), links = $('#navLinks'), toTop = $('#toTop');
  if (toggle && links && !toggle.dataset.bound) {
    toggle.dataset.bound = '1';
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    links.addEventListener('click', function (e) {
      if (e.target.closest('a')) { links.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }
    });
  }

  /* ------------------------------------------------------------------
     Scroll-driven motion (single rAF loop)
     ------------------------------------------------------------------ */
  var stage = $('.stage'),
      grid  = stage && $('.grid', stage),
      dust  = stage && $('.dust', stage),
      orbs  = stage ? $$('.orb', stage) : [],
      heroMedia = $('.hero-media'),
      hero = $('.hero'),
      bar = $('#bar'),
      plx = $$('.plx > .plx-img');

  var visiblePlx = new Set();
  if ('IntersectionObserver' in win) {
    var plxIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var img = en.target.querySelector('.plx-img');
        if (!img) return;
        en.isIntersecting ? visiblePlx.add(img) : visiblePlx.delete(img);
      });
    }, { rootMargin: '20% 0px' });
    plx.forEach(function (el) { plxIO.observe(el.parentNode); });
  } else {
    plx.forEach(function (el) { visiblePlx.add(el); });
  }

  var ticking = false, vh = win.innerHeight;
  // orbs drift on slow sine waves so they never scroll away on long pages
  var ORB = [ { amp: .10, ax: .03, f: 1500, p: 0 },
              { amp: .16, ax: .05, f: 1150, p: 2.1 },
              { amp: .22, ax: .04, f: 900,  p: 4.0 } ];

  function frame() {
    ticking = false;
    var sy = win.scrollY || win.pageYOffset;

    if (toTop) toTop.classList.toggle('on', sy > vh * .9);
    if (bar) {
      var max = doc.documentElement.scrollHeight - vh;
      bar.style.width = (max > 0 ? Math.min(100, sy / max * 100) : 0).toFixed(2) + '%';
    }

    if (reduce) return;

    if (grid) grid.style.transform = 'translate3d(0,' + (-(sy * .12) % 72).toFixed(2) + 'px,0)';
    if (dust) dust.style.transform = 'translate3d(0,' + (-(sy * .3) % 48).toFixed(2) + 'px,0)';
    for (var i = 0; i < orbs.length; i++) {
      var o = ORB[i] || ORB[0];
      var y = Math.sin(sy / o.f + o.p) * o.amp * vh;
      var x = Math.cos(sy / (o.f * 1.3) + o.p) * o.ax * vh;
      orbs[i].style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    }

    if (heroMedia && hero && sy < hero.offsetHeight * 1.1) {
      heroMedia.style.transform = 'translate3d(0,' + (sy * .32).toFixed(1) + 'px,0) scale(' + (1 + sy / 9000).toFixed(4) + ')';
    }

    visiblePlx.forEach(function (img) {
      var r = img.parentNode.getBoundingClientRect();
      var p = (r.top + r.height / 2 - vh / 2) / (vh + r.height);   // -0.5 … 0.5
      img.style.transform = 'translate3d(0,' + (p * r.height * .28).toFixed(1) + 'px,0)';
    });
  }
  function onScroll() { if (!ticking) { ticking = true; win.requestAnimationFrame(frame); } }
  win.addEventListener('scroll', onScroll, { passive: true });
  win.addEventListener('resize', function () { vh = win.innerHeight; onScroll(); }, { passive: true });
  frame();

  /* ------------------------------------------------------------------
     Scroll reveals
     ------------------------------------------------------------------ */
  var rv = $$('.rv');
  if (reduce || !('IntersectionObserver' in win)) {
    rv.forEach(function (el) { el.classList.add('in'); });
  } else {
    var rvIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); rvIO.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    rv.forEach(function (el) { rvIO.observe(el); });
  }

  /* ------------------------------------------------------------------
     Liquid Glass — specular highlight follows the pointer
     ------------------------------------------------------------------ */
  var gPending = null;
  doc.addEventListener('pointermove', function (e) {
    if (!canHover || reduce) return;
    var g = e.target.closest && e.target.closest('.glass');
    if (!g) return;
    gPending = { g: g, x: e.clientX, y: e.clientY };
    win.requestAnimationFrame(function () {
      if (!gPending) return;
      var r = gPending.g.getBoundingClientRect();
      gPending.g.style.setProperty('--gx', (gPending.x - r.left) + 'px');
      gPending.g.style.setProperty('--gy', (gPending.y - r.top) + 'px');
      gPending = null;
    });
  }, { passive: true });

  /* ------------------------------------------------------------------
     Software previews
     data-video="video/x.webm, video/x.mp4"  → local muted loop (preferred)
     data-yt="YOUTUBE_ID"                     → muted YouTube embed
     data-frames="a.webp, b.webp"             → screenshot sequence
     Several may be set; the first that works is used.
     ------------------------------------------------------------------ */
  var tiles = $$('.tile');

  function list(v) { return (v || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean); }

  function ytCmd(iframe, func) {
    try { iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: [] }), '*'); } catch (e) {}
  }

  function pickSource(srcs) {
    var probe = doc.createElement('video');
    for (var i = 0; i < srcs.length; i++) {
      var ext = srcs[i].split('.').pop().toLowerCase();
      var type = ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4';
      if (probe.canPlayType(type)) return srcs[i];
    }
    return srcs[0];
  }

  function reveal(t) {
    if (!t._hover) return;
    t._pv.classList.add('on');
    t.classList.add('playing');
  }

  function startVideo(t) {
    if (!t._video) {
      var v = doc.createElement('video');
      v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
      v.preload = 'auto';
      v.src = pickSource(list(t.dataset.video));
      v.addEventListener('playing', function () { reveal(t); });
      v.addEventListener('error', function () { t._videoFailed = true; t._video = null; v.remove(); if (t._hover) start(t); });
      t._pv.appendChild(v);
      t._video = v;
    }
    var p = t._video.play();
    if (p && p.catch) p.catch(function () {});
  }

  function startYT(t) {
    var id = t.dataset.yt;
    if (!t._yt) {
      var f = doc.createElement('iframe');
      f.title = ''; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
      f.allow = 'autoplay; encrypted-media; picture-in-picture';
      f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) +
              '?autoplay=1&mute=1&controls=0&loop=1&playlist=' + encodeURIComponent(id) +
              '&playsinline=1&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&enablejsapi=1';
      f.addEventListener('load', function () {
        t._ytReady = true;
        // give the player a moment to start so the fade-in never shows a spinner
        setTimeout(function () { if (t._hover) { ytCmd(f, 'playVideo'); reveal(t); } else ytCmd(f, 'pauseVideo'); }, 900);
      });
      t._pv.appendChild(f);
      t._yt = f;
    } else if (t._ytReady) {
      ytCmd(t._yt, 'playVideo');
      setTimeout(function () { reveal(t); }, 250);
    }
  }

  function startFrames(t) {
    if (!t._frames) {
      t._frames = list(t.dataset.frames).map(function (src) {
        var img = doc.createElement('img');
        img.className = 'frame'; img.alt = ''; img.decoding = 'async'; img.src = src;
        t._pv.appendChild(img);
        return img;
      });
    }
    var fr = t._frames, k = 0;
    if (!fr.length) return;
    fr.forEach(function (f) { f.classList.remove('on'); });
    fr[0].classList.add('on');
    reveal(t);
    clearInterval(t._timer);
    if (fr.length > 1) {
      t._timer = setInterval(function () {
        fr[k].classList.remove('on');
        k = (k + 1) % fr.length;
        void fr[k].offsetWidth;          // restart Ken Burns
        fr[k].classList.add('on');
      }, 1900);
    }
  }

  function start(t) {
    if (!canHover || reduce) return;
    t._hover = true;
    clearTimeout(t._stopT);
    if (t.dataset.video && !t._videoFailed) return startVideo(t);
    if (t.dataset.yt) return startYT(t);
    if (t.dataset.frames) return startFrames(t);
  }

  function stop(t) {
    if (!t._hover) return;
    t._hover = false;
    t._pv.classList.remove('on');
    t.classList.remove('playing');
    clearInterval(t._timer);
    // pause after the fade-out so the transition stays smooth
    t._stopT = setTimeout(function () {
      if (t._hover) return;
      if (t._video) { t._video.pause(); try { t._video.currentTime = 0; } catch (e) {} }
      if (t._yt && t._ytReady) ytCmd(t._yt, 'pauseVideo');
    }, 700);
  }

  var tileIO = 'IntersectionObserver' in win ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (!en.isIntersecting) stop(en.target); });
  }) : null;

  tiles.forEach(function (t) {
    if (!(t.dataset.video || t.dataset.yt || t.dataset.frames)) return;
    var pv = doc.createElement('div');
    pv.className = 'pv'; pv.setAttribute('aria-hidden', 'true');
    var media = $('.media', t);
    (media || t).appendChild(pv);
    t._pv = pv;
    t.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') start(t); });
    t.addEventListener('pointerleave', function () { stop(t); });
    t.addEventListener('focus', function () { start(t); });
    t.addEventListener('blur', function () { stop(t); });
    if (tileIO) tileIO.observe(t);
  });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) tiles.forEach(stop); });

  /* ------------------------------------------------------------------
     Gallery — keyboard access to the lightbox
     ------------------------------------------------------------------ */
  $$('#gal figure').forEach(function (f) {
    f.tabIndex = 0;
    f.setAttribute('role', 'button');
    f.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.click(); }
    });
  });
})();
