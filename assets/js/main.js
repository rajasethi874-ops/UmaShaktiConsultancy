/*
 * Uma Shakti Consultancy: page behaviour.
 * No dependencies. Everything here is an enhancement: the page reads and links work without it.
 * The WhatsApp number used by the enquiry form is read from #site-config in index.html.
 */
(function () {
  'use strict';

  var FALLBACK_NUMBER = '919782158198';

  var root = document.documentElement;
  var reducedMotion = media('(prefers-reduced-motion: reduce)');
  var desktop = media('(min-width: 960px)');
  var finePointer = media('(hover: hover) and (pointer: fine)');

  /* ---------- helpers ---------- */

  function $(selector, scope) { return (scope || document).querySelector(selector); }
  function $$(selector, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(selector)); }
  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
  function tidy(text) { return String(text || '').replace(/\s+/g, ' ').trim(); }

  function media(query) {
    return window.matchMedia ? window.matchMedia(query) : { matches: false };
  }

  function onMediaChange(mq, fn) {
    if (mq.addEventListener) mq.addEventListener('change', fn);
    else if (mq.addListener) mq.addListener(fn);
  }

  function setVar(el, name, value) {
    if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
  }

  // One failing feature must never take the others down.
  function run(name, init, recover) {
    try {
      init();
    } catch (error) {
      if (window.console) console.error('[site] ' + name + ' failed', error);
      if (recover) recover();
    }
  }

  /* ---------- shared scroll and resize loop ----------
   * measure(view) callbacks read layout, only on load, resize and content height changes.
   * update(view) callbacks run on scroll and only write.
   */

  var frame = (function () {
    var tasks = [];
    var view = { y: 0, height: 0, max: 0 };
    var stale = true;
    var queued = false;

    function each(method) {
      tasks.forEach(function (task) {
        if (!task[method] || task.dead) return;
        try {
          task[method](view);
        } catch (error) {
          task.dead = true;
          if (window.console) console.error('[site] scroll task failed', error);
        }
      });
    }

    function tick() {
      queued = false;
      view.y = Math.max(0, window.pageYOffset);
      if (stale) {
        stale = false;
        view.height = window.innerHeight;
        view.max = Math.max(0, root.scrollHeight - view.height);
        each('measure');
      }
      each('update');
    }

    function request() {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(tick);
    }

    function remeasure() {
      stale = true;
      request();
    }

    return {
      add: function (task) { tasks.push(task); remeasure(); },
      request: request,
      remeasure: remeasure,
      start: function () {
        window.addEventListener('scroll', request, { passive: true });
        window.addEventListener('resize', remeasure);
        window.addEventListener('load', remeasure);
        window.addEventListener('pageshow', remeasure);
        // Fonts, images, open FAQ answers and filtered lists all move things.
        if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe(document.body);
      }
    };
  })();

  // Document position of an element, for use inside measure() only.
  function box(el, view) {
    var rect = el.getBoundingClientRect();
    var top = rect.top + view.y;
    return { top: top, height: rect.height, bottom: top + rect.height };
  }

  /* ---------- reveals ---------- */

  var REVEAL = '[data-reveal], [data-reveal-group]';

  function reveal(el) {
    el.classList.add('is-in');
    if (!el.hasAttribute('data-reveal-group')) return;
    Array.prototype.forEach.call(el.children, function (child) {
      // Children with their own data-reveal are observed separately.
      if (!child.hasAttribute('data-reveal')) child.classList.add('is-in');
    });
  }

  function revealAll() { $$(REVEAL).forEach(reveal); }

  function initReveals() {
    var pending = $$(REVEAL);
    if (!pending.length) return;

    $$('[data-reveal-group]').forEach(function (group) {
      Array.prototype.forEach.call(group.children, function (child, i) {
        child.style.setProperty('--i', String(i));
      });
    });

    if (!('IntersectionObserver' in window) || reducedMotion.matches) {
      revealAll();
      return;
    }

    // The root reaches far above the viewport, so anything already scrolled past
    // (deep link, reload mid-page, fast jump) counts as seen. Threshold 0 means
    // elements taller than the viewport qualify too. The side margins cover
    // elements that start off to the left or right.
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) show(entry.target);
      });
    }, { rootMargin: '1000000px 400px -8% 400px', threshold: 0 });

    function show(el) {
      observer.unobserve(el);
      reveal(el);
      pending = pending.filter(function (item) { return item !== el; });
    }
    function showRest() { pending.slice().forEach(show); }

    // A masked photo does not count as visible, so the browser would only start a
    // lazy download once it is revealed. Fetch each one before it is reached.
    var loader = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        loader.unobserve(entry.target);
        $$('img[loading="lazy"]', entry.target).forEach(function (img) { img.loading = 'eager'; });
      });
    }, { rootMargin: '1200px 400px', threshold: 0 });
    $$('[data-reveal="clip"]').forEach(function (el) { loader.observe(el); });

    pending.forEach(function (el) { observer.observe(el); });

    // The last strip of the page can never rise above the bottom margin.
    frame.add({
      update: function (view) {
        if (pending.length && view.y >= view.max - 2) showRest();
      }
    });
    onMediaChange(reducedMotion, function () { if (reducedMotion.matches) showRest(); });
    window.addEventListener('beforeprint', showRest);
  }

  /* ---------- header, progress bar, steps line, parallax ---------- */

  function initHeader() {
    var header = $('.site-header');
    if (!header) return;
    var scrolled = false;
    frame.add({
      update: function (view) {
        // Two thresholds, so a header that changes height cannot flicker.
        scrolled = view.y > (scrolled ? 4 : 12);
        header.classList.toggle('is-scrolled', scrolled);
      }
    });
  }

  function initProgress() {
    var bar = $('.scroll-progress span');
    if (!bar) return;
    frame.add({
      update: function (view) {
        var progress = view.max ? clamp(view.y / view.max, 0, 1) : 0;
        setVar(bar, '--progress', progress.toFixed(4));
      }
    });
  }

  function initStepsLine() {
    var line = $('.steps-line span');
    if (!line) return;
    var area = line.closest('.steps-wrap') || $('.steps') || line.parentNode;
    var start = 0;
    var end = 1;
    frame.add({
      measure: function (view) {
        var b = box(area, view);
        start = b.top - view.height * 0.8;
        end = Math.max(start + 1, Math.min(b.bottom - view.height * 0.55, view.max));
      },
      update: function (view) {
        var value = reducedMotion.matches ? 1 : clamp((view.y - start) / (end - start), 0, 1);
        setVar(line, '--line', value.toFixed(4));
      }
    });
    onMediaChange(reducedMotion, frame.remeasure);
  }

  function initParallax() {
    var LIMIT = 24;
    var items = $$('[data-parallax]').map(function (el) { return { el: el, center: 0 }; });
    if (!items.length) return;

    frame.add({
      measure: function (view) {
        items.forEach(function (item) {
          // Measure the parent: the element itself is moved by --py.
          var b = box(item.el.parentElement, view);
          item.center = b.top + b.height / 2;
        });
      },
      update: function (view) {
        var on = desktop.matches && finePointer.matches && !reducedMotion.matches;
        items.forEach(function (item) {
          if (!on) {
            item.el.style.removeProperty('--py');
            return;
          }
          var offset = (view.y + view.height / 2 - item.center) / view.height;
          setVar(item.el, '--py', clamp(offset * LIMIT, -LIMIT, LIMIT).toFixed(1) + 'px');
        });
      }
    });
    [reducedMotion, desktop, finePointer].forEach(function (mq) { onMediaChange(mq, frame.remeasure); });
  }

  /* ---------- mobile navigation ---------- */

  function initNav() {
    var toggle = $('.nav-toggle');
    var nav = $('#site-nav');
    if (!toggle || !nav) return;

    var openLabel = toggle.getAttribute('aria-label') || 'Open menu';
    var open = false;

    function links() { return $$('a[href], button:not([disabled])', nav); }

    // The menu can still be visibility:hidden for a frame or two while it transitions in.
    function focusFirst(triesLeft) {
      var active = document.activeElement;
      if (!open || (active !== toggle && active !== document.body)) return;
      var first = links()[0];
      if (!first) return;
      first.focus({ preventScroll: true });
      if (document.activeElement !== first && triesLeft > 0) {
        window.requestAnimationFrame(function () { focusFirst(triesLeft - 1); });
      }
    }

    function setOpen(next, restoreFocus) {
      if (next === open) return;
      open = next;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : openLabel);
      document.body.classList.toggle('nav-open', open);
      frame.request(); // the floating buttons step aside while the menu is open
      if (open) focusFirst(40);
      else if (restoreFocus) toggle.focus({ preventScroll: true });
    }

    toggle.addEventListener('click', function () { setOpen(!open, true); });

    document.addEventListener('keydown', function (event) {
      if (!open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false, true);
        return;
      }
      if (event.key !== 'Tab') return;
      var stops = [toggle].concat(links());
      var at = stops.indexOf(document.activeElement);
      var next = event.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : (at + 1) % stops.length;
      event.preventDefault();
      stops[next].focus();
    });

    document.addEventListener('click', function (event) {
      if (!open || toggle.contains(event.target)) return;
      if (nav.contains(event.target)) {
        // Closing first releases any scroll lock; the browser then follows the link itself.
        if (event.target.closest('a')) setOpen(false, false);
        return;
      }
      var active = document.activeElement;
      setOpen(false, !active || active === document.body || nav.contains(active));
    });

    // Close when a resize brings back the desktop header, whatever its breakpoint.
    frame.add({
      measure: function () {
        if (open && !toggle.getClientRects().length) setOpen(false, false);
      }
    });
  }

  /* ---------- scroll spy ---------- */

  function initScrollSpy() {
    var header = $('.site-header');
    var items = $$('.site-nav .nav-link[href^="#"]').map(function (link) {
      var id = link.getAttribute('href').slice(1);
      return { id: id, link: link, section: id && document.getElementById(id), top: 0, bottom: 0 };
    }).filter(function (item) { return item.section; });
    if (!items.length) return;

    var preferred = location.hash.slice(1);
    var line = 0;

    function pick(list) {
      return list.filter(function (item) { return item.id === preferred; })[0];
    }

    frame.add({
      measure: function (view) {
        line = Math.max(view.height * 0.35, (header ? header.offsetHeight : 0) + 40);
        items.forEach(function (item) {
          var b = box(item.section, view);
          item.top = b.top;
          item.bottom = b.bottom;
        });
      },
      update: function (view) {
        var probe = view.y + line;
        var under = items.filter(function (item) { return item.top <= probe && item.bottom > probe; });
        // Two cards can share a row: prefer the one the visitor asked for.
        var current = pick(under) || under[0];
        // At the very end a short section may never reach the line.
        if (!current && view.max && view.y >= view.max - 2) {
          current = pick(items.filter(function (item) {
            return item.bottom > view.y && item.top < view.y + view.height;
          }));
        }
        items.forEach(function (item) {
          if (item === current) {
            if (item.link.getAttribute('aria-current') !== 'true') item.link.setAttribute('aria-current', 'true');
          } else if (item.link.hasAttribute('aria-current')) {
            item.link.removeAttribute('aria-current');
          }
        });
      }
    });

    function prefer(id) {
      preferred = id;
      frame.request();
    }
    items.forEach(function (item) {
      item.link.addEventListener('click', function () { prefer(item.id); });
    });
    window.addEventListener('hashchange', function () { prefer(location.hash.slice(1)); });
  }

  /* ---------- departments ---------- */

  // Extra words people type for each department. Matched from the start of a word.
  var ALIASES = [
    [/\banatomy/, 'anatomist'],
    [/\bphysiology/, 'physiologist'],
    [/\bbiochem/, 'biochemist'],
    [/\bpathology/, 'pathologist histopathology'],
    [/\bpharmacology/, 'pharmacologist'],
    [/\bmicrobiology/, 'microbiologist bacteriology virology'],
    [/\bforensic/, 'fmt toxicology'],
    [/\bcommunity/, 'psm spm preventive and social medicine public health'],
    [/\bgeneral medicine/, 'internal medicine physician'],
    [/\bgeneral surgery/, 'surgeon'],
    [/\bobstetric/, 'obg obgyn ob gyn obs gynae gynaecologist gynecology gynecologist obstetrician maternity'],
    [/\bpa?ediatric/, 'paeds peds pediatrics paediatrics pediatrician paediatrician child children'],
    [/\borthop/, 'ortho orthopedics orthopaedics orthopedic surgeon bone bones joint'],
    [/\bana?esth/, 'anesthesia anaesthesia anesthesiology anaesthesiology anesthetist anaesthetist'],
    [/\bradio/, 'radiodiagnosis radiologist imaging x ray xray'],
    [/\bent\b/, 'ear nose throat otorhinolaryngology otolaryngology'],
    [/\bophthal/, 'eye eyes ophthalmologist'],
    [/\bdermat/, 'skin dermatologist dvl venereology'],
    [/\bpsychiatry/, 'mental health psychiatrist']
  ];
  var IGNORED_WORDS = /^(and|of|the|dept|depts|department|departments)$/;

  function words(text) {
    var list = String(text).toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter(function (word) { return word && !IGNORED_WORDS.test(word); });
    // "E.N.T." and "O.B.G." arrive as single letters.
    var initials = list.length > 2 && list.every(function (word) { return word.length === 1; });
    return initials ? [list.join('')] : list;
  }

  function departmentName(el) {
    var copy = el.cloneNode(true);
    $$('svg, .sr-only, .visually-hidden, [aria-hidden="true"]', copy).forEach(function (part) { part.remove(); });
    // Keep the text of neighbouring elements apart ("01", "Anatomy").
    $$('*', copy).forEach(function (part) { part.appendChild(document.createTextNode(' ')); });
    return copy.textContent;
  }

  function initDepartments() {
    var section = $('.departments') || document;
    var items = $$('.dept', section).map(function (el) {
      var name = words(departmentName(el)).join(' ');
      var extra = ALIASES.filter(function (alias) { return alias[0].test(name); })
        .map(function (alias) { return alias[1]; }).join(' ');
      return { el: el, name: name, words: words(name + ' ' + extra), group: el.getAttribute('data-group') };
    });
    if (!items.length) return;

    var buttons = $$('.dept-filter', section);
    var search = $('.dept-search', section);
    var status = $('.dept-status', section);
    var empty = $('.dept-empty', section);
    var pressed = buttons.filter(function (b) { return b.getAttribute('aria-pressed') === 'true'; })[0];
    var filter = pressed ? pressed.getAttribute('data-filter') : 'all';

    function matching(query) {
      if (!query.length) return items;
      var found = items.filter(function (item) {
        return query.every(function (term) {
          return item.words.some(function (word) { return word.indexOf(term) === 0; });
        });
      });
      if (found.length) return found;
      // Nothing starts with it, so accept a match inside the name ("thesiology").
      var phrase = query.join(' ');
      return phrase.length < 4 ? found : items.filter(function (item) { return item.name.indexOf(phrase) > -1; });
    }

    function apply(animate) {
      var found = matching(words(search ? search.value : ''));
      var count = 0;
      items.forEach(function (item) {
        var show = found.indexOf(item) > -1 && (filter === 'all' || item.group === filter);
        var appearing = show && item.el.hidden;
        if (show) count += 1;
        item.el.hidden = !show;
        if (animate && appearing && !reducedMotion.matches && item.el.animate) {
          item.el.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 400, easing: 'cubic-bezier(.22,1,.36,1)' }
          );
        }
      });
      if (empty) empty.hidden = count > 0;
      if (status) {
        var text = count ? 'Showing ' + count + (count === 1 ? ' department' : ' departments') : 'No departments found';
        if (status.textContent !== text) status.textContent = text;
      }
    }

    buttons.forEach(function (button) {
      button.addEventListener('click', function () {
        filter = button.getAttribute('data-filter') || 'all';
        buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b === button)); });
        apply(true);
      });
    });
    if (search) search.addEventListener('input', function () { apply(true); });
    // Browsers may restore a typed search on back or reload.
    window.addEventListener('pageshow', function () { apply(false); });
    apply(false);
  }

  /* ---------- enquiry form ---------- */

  function whatsappNumber() {
    try {
      var digits = String(JSON.parse($('#site-config').textContent).whatsapp).replace(/\D/g, '');
      if (digits.length >= 8) return digits;
    } catch (error) { /* fall through to the default */ }
    return FALLBACK_NUMBER;
  }

  // HOD is read letter by letter, so it takes "an".
  function withArticle(level) {
    return (/^([aeiou]|HOD\b)/i.test(level) ? 'an ' : 'a ') + level;
  }

  /* data: { type, department, level, name, place }. Empty strings are left out of the message.
   * With nothing filled in, the college message must equal the preview text in index.html. */
  function composeMessage(data) {
    var college = data.type !== 'doctor';
    var level = data.level;
    var department = data.department;
    var principal = level === 'Principal'; // leads the college, not one department
    var out = [];
    var need;

    if (college) {
      need = 'we are a medical college looking to hire ' + (level ? withArticle(level) : 'faculty');
      if (department) need += principal ? ' with a background in ' + department : ' for our ' + department + ' department';
    } else {
      need = 'I am a doctor looking for ' + (level ? withArticle(level) + ' role' : 'a faculty role');
      if (department && !principal) need += ' in ' + department;
    }
    out.push('Hello Uma Shakti Consultancy, ' + need + '.');
    if (!college && principal && department) out.push('My background is in ' + department + '.');

    if (data.name && data.place) out.push('My name is ' + data.name + ' and I am writing from ' + data.place + '.');
    else if (data.name) out.push('My name is ' + data.name + '.');
    else if (data.place) out.push((college ? 'We are' : 'I am') + ' writing from ' + data.place + '.');

    out.push('Please could you help?');
    return out.join(' ');
  }

  function initEnquiry() {
    var form = $('#enquiry-form');
    if (!form) return;
    var preview = $('#enq-preview-text');
    var number = whatsappNumber();
    var timer = 0;

    function typed(id) {
      var input = document.getElementById(id);
      // The sentence adds its own full stop.
      return input ? tidy(input.value).replace(/[\s.,;:]+$/, '') : '';
    }

    function chosen(id) {
      var select = document.getElementById(id);
      var option = select && select.options[select.selectedIndex];
      if (!option || !option.value) return '';
      var text = tidy(option.text);
      return /^not sure/i.test(text) ? '' : text;
    }

    function message() {
      var type = $('input[name="type"]:checked', form);
      return composeMessage({
        type: type ? type.value : 'college',
        department: chosen('enq-dept'),
        level: chosen('enq-level'),
        name: typed('enq-name'),
        place: typed('enq-place')
      });
    }

    function render() {
      window.clearTimeout(timer);
      if (!preview) return;
      var text = message();
      if (preview.textContent !== text) preview.textContent = text;
    }

    // The preview is a live region, so wait for a pause in typing before changing it.
    form.addEventListener('input', function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(render, 450);
    });
    // Radios, selects and leaving a text field update it straight away.
    form.addEventListener('change', render);
    window.addEventListener('pageshow', render);

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      render();
      // With noopener, window.open always returns null, so null does not mean "blocked".
      window.open('https://wa.me/' + number + '?text=' + encodeURIComponent(message()), '_blank', 'noopener');
    });

    render();
  }

  /* ---------- FAQ ----------
   * <details> does all the work; the answer just eases in when opened.
   */
  function initFaq() {
    $$('.faq-item').forEach(function (item) {
      var body = $('.faq-body', item);
      if (!body || !body.animate) return;
      item.addEventListener('toggle', function () {
        if (!item.open || reducedMotion.matches) return;
        body.animate(
          [{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }],
          { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' }
        );
      });
    });
  }

  /* ---------- floating Call and WhatsApp buttons ---------- */

  function initFab() {
    var fabs = $$('.fab-stack, .fab');
    if (!fabs.length) return;
    var hero = $('.hero');
    var blockers = ['contact', 'enquiry'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
    var heroBottom = 0;
    var zones = [];
    frame.add({
      measure: function (view) {
        heroBottom = hero ? box(hero, view).bottom : 0;
        zones = blockers.map(function (el) { return box(el, view); });
      },
      update: function (view) {
        var blocked = document.body.classList.contains('nav-open') || zones.some(function (zone) {
          return zone.top < view.y + view.height && zone.bottom > view.y;
        });
        var visible = view.y >= heroBottom && !blocked;
        fabs.forEach(function (el) { el.classList.toggle('is-visible', visible); });
      }
    });
  }

  function initYear() {
    var year = $('#yr');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  /* ---------- start ---------- */

  run('reveals', initReveals, revealAll);
  run('header', initHeader);
  run('progress', initProgress);
  run('steps line', initStepsLine);
  run('parallax', initParallax);
  run('navigation', initNav);
  run('scroll spy', initScrollSpy);
  run('departments', initDepartments);
  run('enquiry', initEnquiry);
  run('faq', initFaq);
  run('floating buttons', initFab);
  run('year', initYear);
  run('scroll loop', frame.start);
})();
