/* Angell Bëlger — shared behaviour for every page.
   Progressive: every page reads and works without this file. */
(function () {
  'use strict';
  var doc = document, root = doc.documentElement, body = doc.body;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  function $(s, r) { return (r || doc).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || doc).querySelectorAll(s)); }

  /* ---------- 1. Navigation ---------- */
  var nav = $('.nav'), toggle = $('.nav__toggle'), menu = $('.nav__menu');
  var hasHero = !!$('.hero');

  function setOpen(open) {
    body.classList.toggle('nav-open', open);
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.querySelector('span').textContent = open ? 'Close' : 'Menu';
    }
    if (open) { setTimeout(function () { var first = $('a', menu); if (first) first.focus(); }, 60); }
  }
  if (toggle && menu) {
    toggle.addEventListener('click', function () { setOpen(!body.classList.contains('nav-open')); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    doc.addEventListener('keydown', function (e) {
      if (!body.classList.contains('nav-open')) return;
      if (e.key === 'Escape') { setOpen(false); toggle.focus(); }
      if (e.key === 'Tab') { // keep focus inside the open menu
        var f = [toggle].concat($$('a', menu)), i = f.indexOf(doc.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > 960 && body.classList.contains('nav-open')) setOpen(false); });
  }

  /* scroll state: solid after the hero, hides on the way down, returns on the way up */
  var lastY = window.scrollY, ticking = false, bar = $('#bar'), story = $('.story'), toTop = $('#toTop');
  function onScroll() {
    var y = window.scrollY;
    if (nav) {
      var limit = hasHero ? Math.max(80, ($('.hero__stage') || {}).offsetHeight - 80 || 400) : 10;
      nav.classList.toggle('is-solid', y > limit || !hasHero);
      var hide = y > lastY && y > 600 && !body.classList.contains('nav-open');
      nav.classList.toggle('is-hidden', hide);
    }
    if (bar && story) {
      var start = story.offsetTop, end = start + story.offsetHeight - window.innerHeight;
      var p = Math.min(1, Math.max(0, (y - start) / Math.max(1, end - start)));
      bar.style.width = (p * 100) + '%';
    }
    if (toTop) toTop.classList.toggle('on', y > 900);
    spy();
    lastY = y; ticking = false;
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });

  /* ---------- 2. Scroll-spy (home chapters and article table of contents) ---------- */
  /* only the home page spies; subpages mark their section in the HTML */
  var spyLinks = body.getAttribute('data-page') === 'home' ? $$('.nav__list a[href*="#"]') : [];
  var tocLinks = $$('.toc a[href^="#"]');
  function current(links) {
    var pos = window.scrollY + window.innerHeight * 0.3, cur = null;
    links.forEach(function (a) {
      var id = a.getAttribute('href').split('#')[1], el = id && doc.getElementById(id);
      if (el && el.getBoundingClientRect().top + window.scrollY <= pos) cur = a;
    });
    return cur;
  }
  function spy() {
    if (spyLinks.length) {
      var c = current(spyLinks);
      spyLinks.forEach(function (a) { if (a === c) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
    }
    if (tocLinks.length) {
      var t = current(tocLinks);
      tocLinks.forEach(function (a) { a.classList.toggle('current', a === t); });
    }
  }

  /* ---------- 3. Gentle reveal ---------- */
  var reveal = $$('[data-reveal]');
  if ('IntersectionObserver' in window && !reduce.matches) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveal.forEach(function (el) { io.observe(el); });
  } else {
    reveal.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* ---------- 4. Images that are not there yet keep their labelled frame ---------- */
  $$('img[data-optional]').forEach(function (img) {
    function gone() { img.remove(); }
    img.addEventListener('error', gone);
    if (img.complete && img.naturalWidth === 0) gone();
  });

  /* ---------- 5. Contact form (Formspree) ---------- */
  var form = $('#contactForm'), msg = $('#formMsg');
  if (form && window.fetch && window.FormData) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', form);
      btn.disabled = true; msg.textContent = 'Sending…';
      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error(r.status); form.reset(); msg.textContent = 'Thank you — your message has been sent.'; })
        .catch(function () { msg.textContent = 'Something went wrong. Please write to angellbelger@hotmail.com directly.'; })
        .then(function () { btn.disabled = false; });
    });
  }

  /* ---------- 6. Footer year ---------- */
  $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  onScroll();
})();
