/* Wedding Budget Planner — app logic.
   Plain JS, localStorage only, no accounts, no tracking, no network.
   All money is integer cents; all math + backup validation lives in
   budget.js (window.WeddingBudget). */
(function () {
  'use strict';

  var LS_KEY = 'weddingBudgetPlanner.v1';
  var B = window.WeddingBudget;

  /* ---------------- state ---------------- */
  function blankRecord() {
    return {
      version: 1,
      settings: { coupleNames: '', weddingDate: '', totalBudgetCents: 0, guestCount: 0 },
      items: [],
      payments: [],
      lastBackupAt: null,
      sampleMode: false
    };
  }

  var record = load();

  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return blankRecord();
      var parsed = JSON.parse(raw);
      if (!B.validateRecordShape(parsed)) return blankRecord();
      return B.normalizeRecord(parsed);
    } catch (e) { return blankRecord(); }
  }

  function save() {
    var el = document.getElementById('save-status');
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(record));
      if (el) { el.textContent = 'Saved on this device'; el.classList.remove('warn'); }
    } catch (e) {
      if (el) {
        el.textContent = 'Could not save — browser storage is full or blocked. Export a backup now.';
        el.classList.add('warn');
      }
    }
  }

  function recordHasContent() {
    return record.items.length > 0 || record.payments.length > 0 ||
      record.settings.totalBudgetCents > 0 || !!record.settings.weddingDate;
  }

  /* ---------------- helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(cents) {
    return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }

  /* ---------------- iconography (inline SVG, offline) ---------------- */
  var ICON_PATHS = {
    venue: '<path d="M4 21V10.5L12 4l8 6.5V21"/><path d="M2.5 21h19"/><path d="M10 21v-5.2a2 2 0 0 1 4 0V21"/>',
    catering: '<path d="M4 17a8 8 0 0 1 16 0"/><path d="M2.5 20.5h19"/><path d="M12 9V7.6"/><circle cx="12" cy="6" r="1.1"/>',
    attire: '<path d="M9.2 3.5c0 1.9 1.2 2.9 2.8 2.9s2.8-1 2.8-2.9"/><path d="M9.6 6.4 7.2 12.8 5.2 20.5h13.6l-2-7.7L14.4 6.4"/><path d="M7.2 12.8h9.6"/>',
    photo: '<rect x="3" y="7.5" width="18" height="12.5" rx="2"/><circle cx="12" cy="13.7" r="3.4"/><path d="M9 7.5 10.2 5h3.6L15 7.5"/>',
    flowers: '<circle cx="12" cy="11.6" r="2.1"/><circle cx="12" cy="6.2" r="2.3"/><circle cx="16.9" cy="9.4" r="2.3"/><circle cx="15.3" cy="15.4" r="2.3"/><circle cx="8.7" cy="15.4" r="2.3"/><circle cx="7.1" cy="9.4" r="2.3"/><path d="M12 18.6c0 1.2-.4 2-.9 2.9"/>',
    music: '<path d="M9.5 18.3V6.2L19.5 4v11.3"/><circle cx="6.8" cy="18.3" r="2.7"/><circle cx="16.8" cy="15.3" r="2.7"/>',
    cake: '<path d="M4 20.5h16"/><path d="M5.2 20.5v-4h13.6v4"/><path d="M8.2 16.5V13h7.6v3.5"/><path d="M12 13v-2.4"/><path d="M12 8.4c.95-1.05.95-2 0-3.1-.95 1.1-.95 2.05 0 3.1Z"/>',
    decor: '<path d="M12 3.2 13.7 8.4 19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.6Z"/><path d="M18.6 15.6l.75 2.1 2.1.75-2.1.75-.75 2.1-.75-2.1-2.1-.75 2.1-.75Z"/>',
    rings: '<circle cx="9.3" cy="14.6" r="5.4"/><circle cx="14.7" cy="14.6" r="5.4"/><path d="M12 3.4 9.8 6.4 12 8l2.2-1.6Z"/>',
    stationery: '<rect x="3" y="6" width="18" height="12.5" rx="2"/><path d="M3.6 7.6 12 13.2l8.4-5.6"/>',
    other: '<path d="M12 20.2S5 15.7 3.2 11.4C1.9 8.1 3.7 4.9 6.8 4.9c1.9 0 3.3 1 5.2 3.2 1.9-2.2 3.3-3.2 5.2-3.2 3.1 0 4.9 3.2 3.6 6.5C19 15.7 12 20.2 12 20.2Z"/>',
    calendar: '<rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M3.5 10h17"/><path d="M8 3.5v4M16 3.5v4"/><path d="M8.6 15.1l2.2 2.2 4.1-4.2"/>'
  };
  function icon(name) {
    return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      (ICON_PATHS[name] || ICON_PATHS.other) + '</g></svg>';
  }
  /* Segment colors for the composition bar, in palette order. */
  var COMP_COLORS = ['#b23a5b', '#c9a24b', '#8e2a46', '#d98ca6', '#856a22', '#e0b184', '#7a4a5e', '#d9a441', '#a86b7d', '#5f1f33', '#c47b93'];

  /* ---------------- motion ---------------- */
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /* Count-up: animate a numeric value on an element, always landing
     exactly on the formatter's final string. Short (220ms) and
     ease-out; instant under prefers-reduced-motion. */
  function animateNumber(el, to, format) {
    if (!el) return;
    var from = (typeof el._shownVal === 'number') ? el._shownVal : 0;
    if (reduceMotion || from === to) {
      if (el._raf) cancelAnimationFrame(el._raf);
      el._raf = null;
      el.textContent = format(to);
      el._shownVal = to;
      return;
    }
    if (el._raf) cancelAnimationFrame(el._raf);
    var start = null, dur = 220;
    function step(ts) {
      if (start === null) start = ts;
      var k = Math.min(1, (ts - start) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      var val = from + (to - from) * e;
      el.textContent = format(val);
      el._shownVal = val;
      if (k < 1) { el._raf = requestAnimationFrame(step); }
      else { el.textContent = format(to); el._shownVal = to; el._raf = null; }
    }
    el._raf = requestAnimationFrame(step);
  }
  function animateMoney(el, cents) {
    animateNumber(el, cents, function (v) { return fmt(Math.round(v)); });
  }
  function toCents(v) {
    if (v === '' || v === null || v === undefined) return null;
    var n = parseFloat(v);
    return isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3400);
  }
  function uid() {
    return 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  }
  function isoPlusDays(baseIso, days) {
    var p = baseIso.split('-');
    var t = Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)) + days * 86400000;
    var d = new Date(t);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  /* ---------------- dashboard ---------------- */
  function renderDashboard() {
    var has = recordHasContent();
    $('dash-empty').hidden = has;
    $('dash-body').hidden = !has;
    if (!has) return;
    var s = record.settings;
    var t = B.totals(record.items, s);
    var today = B.todayString();
    var days = B.countdownDays(s.weddingDate, today);

    $('cd-names').textContent = s.coupleNames || 'Your wedding';
    if (days === null) {
      $('cd-days').textContent = '—';
      $('cd-label').textContent = 'set your date in Setup';
      $('cd-date').textContent = '';
    } else if (days > 1) {
      $('cd-days').textContent = days;
      $('cd-label').textContent = 'days to go';
      $('cd-date').textContent = B.dateLabel(s.weddingDate) + ' · ' + s.guestCount + ' guests planned';
    } else if (days === 1) {
      $('cd-days').textContent = '1';
      $('cd-label').textContent = 'day to go — tomorrow!';
      $('cd-date').textContent = B.dateLabel(s.weddingDate);
    } else if (days === 0) {
      $('cd-days').textContent = '♥';
      $('cd-label').textContent = 'today is the day!';
      $('cd-date').textContent = B.dateLabel(s.weddingDate);
    } else {
      $('cd-days').textContent = '♥';
      $('cd-label').textContent = 'married — congratulations!';
      $('cd-date').textContent = B.dateLabel(s.weddingDate);
    }

    animateMoney($('dash-budget'), t.budgetCents);
    animateMoney($('dash-committed'), t.committedCents);
    animateMoney($('dash-paid'), t.paidCents);
    animateMoney($('dash-owed'), t.stillOwedCents);
    animateMoney($('dash-remaining'), t.remainingCents);
    $('dash-remaining').classList.toggle('over', t.remainingCents < 0);
    if (t.costPerGuestCents !== null) {
      animateMoney($('dash-perguest'), t.costPerGuestCents);
    } else {
      $('dash-perguest').textContent = '—';
      $('dash-perguest')._shownVal = undefined;
    }
    var pct = Math.max(0, Math.min(100, t.pctUsed));
    $('ring-fill').style.strokeDashoffset = (326.7 * (1 - pct / 100)).toFixed(1);
    $('ring-cover').style.strokeDashoffset = (-pct).toFixed(1);
    animateNumber($('dash-pct'), t.pctUsed, function (v) { return (Math.round(v * 10) / 10) + '%'; });
    $('dash-bar').style.width = pct + '%';
    $('dash-bar').classList.toggle('over', t.overBudget);

    /* Countdown ring: fills as the day approaches (365-day horizon),
       with a petal at every twelfth that lights as it is passed. */
    var cdFrac = days === null ? 0 : (days <= 0 ? 1 : 1 - Math.min(days, 365) / 365);
    $('cd-ring-fill').style.strokeDashoffset = (100 * (1 - cdFrac)).toFixed(1);
    var petalHost = $('cd-petals');
    if (petalHost && !petalHost.childNodes.length) {
      var petalSvg = '';
      for (var pi = 0; pi < 12; pi++) {
        petalSvg += '<path d="M0 -4.2 C 2.1 -1.6, 2.1 2.1, 0 4.6 C -2.1 2.1, -2.1 -1.6, 0 -4.2 Z" transform="rotate(' + (pi * 30) + ' 52 52) translate(52 6)"/>';
      }
      petalHost.innerHTML = petalSvg;
    }
    if (petalHost) {
      Array.prototype.forEach.call(petalHost.childNodes, function (p, i) {
        p.setAttribute('opacity', (i + 1) / 12 <= cdFrac ? '0.95' : '0.22');
      });
    }

    /* Per-guest gauge: cost per guest vs the per-guest share of budget. */
    var guestsN = B.guestsOf(s);
    var budgetPerGuest = (guestsN > 0 && t.budgetCents > 0) ? t.budgetCents / guestsN : null;
    var gaugeFill = $('gauge-fill');
    if (t.costPerGuestCents !== null && budgetPerGuest) {
      var ratio = t.costPerGuestCents / budgetPerGuest;
      gaugeFill.style.strokeDashoffset = (100 * (1 - Math.min(1, ratio))).toFixed(1);
      gaugeFill.classList.toggle('over', ratio > 1);
      animateMoney($('gauge-val'), t.costPerGuestCents);
      $('gauge-of').textContent = fmt(Math.round(budgetPerGuest));
    } else {
      gaugeFill.style.strokeDashoffset = 100;
      gaugeFill.classList.remove('over');
      $('gauge-val').textContent = '—';
      $('gauge-val')._shownVal = undefined;
      $('gauge-of').textContent = '—';
    }

    /* Composition bar: where the committed money goes, by category. */
    var rollD = B.categoryRollups(record.items, s);
    var bar = $('comp-bar'), legend = $('comp-legend');
    if (!t.committedCents) {
      bar.innerHTML = '';
      legend.innerHTML = '<p class="comp-empty">Add budget lines and the mix appears here.</p>';
    } else {
      var segs = [], chips = [], ci = 0;
      B.CATEGORIES.forEach(function (c) {
        var r = rollD[c.id];
        if (!r.committedCents) return;
        var color = COMP_COLORS[ci++ % COMP_COLORS.length];
        var w = r.committedCents / t.committedCents * 100;
        segs.push('<div class="comp-seg" data-w="' + w.toFixed(2) + '" style="background:' + color + '"></div>');
        chips.push('<span class="comp-chip"><span class="chip-ic" style="background:' + color + '">' + icon(c.id) + '</span>' +
          esc(c.label) + ' <span class="chip-amt">' + fmt(r.committedCents) + ' · ' + Math.round(w) + '%</span></span>');
      });
      bar.innerHTML = segs.join('');
      legend.innerHTML = chips.join('');
      var segEls = bar.querySelectorAll('.comp-seg');
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          Array.prototype.forEach.call(segEls, function (el) {
            el.style.width = el.getAttribute('data-w') + '%';
          });
        });
      });
    }

    var over = $('dash-over');
    over.hidden = !t.overBudget;
    over.textContent = t.overBudget
      ? 'Over budget by ' + fmt(-t.remainingCents) + ' — trim a line, raise the total, or move a "want" to the wish list.'
      : '';

    var pt = B.paymentTotals(record.payments, today);
    $('dash-next').textContent = pt.nextDue
      ? 'Next payment due: ' + pt.nextDue.label + ' — ' + fmt(pt.nextDue.amountCents) + ' on ' + B.dateLabel(pt.nextDue.dueDate) + '.'
      : (record.payments.length ? 'Every scheduled payment is marked paid.' : '');
    var od = $('dash-overdue');
    od.hidden = pt.overdueCount === 0;
    od.textContent = pt.overdueCount
      ? pt.overdueCount + (pt.overdueCount === 1 ? ' payment is' : ' payments are') + ' past due — check the schedule below.'
      : '';
    renderBackupLine($('dash-backup-line'));
  }

  function renderBackupLine(el) {
    if (!el) return;
    var when = record.lastBackupAt ? new Date(record.lastBackupAt) : null;
    var label = when && !isNaN(when.getTime())
      ? when.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
    el.textContent = label
      ? 'Last backup: ' + label + '.'
      : 'No backup yet — your plan lives only in this browser.';
    el.classList.toggle('warn', !label);
  }

  /* ---------------- budget (categories + items) ---------------- */
  function renderBudget() {
    var guests = B.guestsOf(record.settings);
    var roll = B.categoryRollups(record.items, record.settings);
    $('budget-empty').hidden = record.items.length > 0;
    $('category-list').innerHTML = B.CATEGORIES.map(function (cat) {
      var r = roll[cat.id];
      if (!r.itemCount) return '';
      var rows = record.items.filter(function (it) { return it.category === cat.id; }).map(function (it) {
        var est = B.estCents(it, guests);
        var committed = B.committedCents(it, guests);
        var paid = B.paidCents(it);
        var owed = Math.max(0, committed - paid);
        var meta = [];
        if (it.vendor) meta.push(esc(it.vendor));
        if (it.perGuest) meta.push('per guest × ' + guests);
        var money = 'Est. ' + fmt(est);
        if (it.quotedCents !== null && it.quotedCents !== undefined) {
          money += ' · Quoted ' + fmt(B.quotedCents(it, guests));
        }
        money += ' · Paid ' + fmt(paid);
        if (owed > 0) money += ' · Owed ' + fmt(owed);
        return '<div class="item-row">' +
          '<div class="item-main"><div class="item-name">' + esc(it.name) + '</div>' +
          (meta.length ? '<div class="item-meta">' + meta.join(' · ') + '</div>' : '') +
          (it.note ? '<div class="item-meta">' + esc(it.note) + '</div>' : '') +
          '<div class="item-meta money">' + money + '</div></div>' +
          '<div class="item-side"><strong>' + fmt(committed) + '</strong>' +
          '<div class="item-actions">' +
          '<button type="button" class="btn-mini" data-edit-item="' + it.id + '">Edit</button>' +
          '<button type="button" class="btn-mini" data-delete-item="' + it.id + '">Delete</button>' +
          '</div></div></div>';
      }).join('');
      return '<div class="cat-block">' +
        '<div class="cat-head"><span class="cat-title"><span class="cat-ic" aria-hidden="true">' + icon(cat.id) + '</span><h3>' + esc(cat.label) + '</h3></span>' +
        '<span class="cat-rule" aria-hidden="true"></span>' +
        '<span class="cat-total">' + fmt(r.committedCents) + ' committed · ' + fmt(r.paidCents) + ' paid</span></div>' +
        rows + '</div>';
    }).join('');
  }

  /* ---------------- payments ---------------- */
  function renderPayments() {
    var today = B.todayString();
    var pt = B.paymentTotals(record.payments, today);
    $('payment-empty').hidden = record.payments.length > 0;
    $('pay-summary').innerHTML = record.payments.length
      ? '<strong>' + fmt(pt.totalCents) + '</strong> scheduled · <strong>' + fmt(pt.paidCents) + '</strong> paid · <strong>' +
        fmt(pt.unpaidCents) + '</strong> still to pay' +
        (pt.overdueCount ? ' · <span class="overdue-text">' + pt.overdueCount + ' overdue</span>' : '')
      : '';
    var sorted = record.payments.slice().sort(function (a, b) {
      if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
      return a.label < b.label ? -1 : 1;
    });
    $('payment-list').innerHTML = sorted.map(function (p) {
      var overdue = !p.paid && p.dueDate < today;
      var cls = p.paid ? 'paid' : (overdue ? 'overdue' : '');
      var when = overdue ? ' — OVERDUE' : '';
      return '<div class="pay-row ' + cls + '">' +
        '<label class="pay-check"><input type="checkbox" data-pay-toggle="' + p.id + '"' +
        (p.paid ? ' checked' : '') + '><span class="sr-only">Mark paid</span></label>' +
        '<div class="item-main"><div class="item-name">' + esc(p.label) + '</div>' +
        '<div class="item-meta">' + B.dateLabel(p.dueDate) + when +
        (p.vendor ? ' · ' + esc(p.vendor) : '') + '</div></div>' +
        '<div class="item-side"><strong>' + fmt(p.amountCents) + '</strong>' +
        '<div class="item-actions">' +
        '<button type="button" class="btn-mini" data-edit-payment="' + p.id + '">Edit</button>' +
        '<button type="button" class="btn-mini" data-delete-payment="' + p.id + '">Delete</button>' +
        '</div></div></div>';
    }).join('');
  }

  /* ---------------- backup panel ---------------- */
  function renderBackup() {
    renderBackupLine(null); // dashboard line handled in renderDashboard
    var when = record.lastBackupAt ? new Date(record.lastBackupAt) : null;
    var label = when && !isNaN(when.getTime())
      ? when.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
    var panel = $('backup-panel');
    if (panel) {
      panel.classList.toggle('none', !label);
      $('backup-status-title').textContent = label ? 'Last backup: ' + label : 'No backup yet';
      $('backup-status-text').textContent = label
        ? 'Good — that file can restore this plan on a new phone or browser. Export a fresh one whenever the plan changes.'
        : 'Your plan lives only in this browser. Export a backup file so a cleared browser or a new phone can\u2019t take it with it.';
    }
  }

  /* ---------------- print sheet ---------------- */
  function buildPrintSheet() {
    var s = record.settings;
    var t = B.totals(record.items, s);
    var roll = B.categoryRollups(record.items, s);
    var today = B.todayString();
    var pt = B.paymentTotals(record.payments, today);
    var catRows = B.CATEGORIES.filter(function (c) { return roll[c.id].itemCount > 0; }).map(function (c) {
      var r = roll[c.id];
      return '<tr><td>' + esc(c.label) + '</td><td>' + fmt(r.estimatedCents) + '</td><td>' +
        fmt(r.committedCents) + '</td><td>' + fmt(r.paidCents) + '</td><td>' +
        fmt(Math.max(0, r.committedCents - r.paidCents)) + '</td></tr>';
    }).join('');
    var payRows = record.payments.slice().sort(function (a, b) {
      return a.dueDate < b.dueDate ? -1 : 1;
    }).map(function (p) {
      return '<tr><td>' + B.dateLabel(p.dueDate) + '</td><td>' + esc(p.label) + '</td><td>' +
        esc(p.vendor || '—') + '</td><td>' + fmt(p.amountCents) + '</td><td>' +
        (p.paid ? 'Paid' : 'Due') + '</td></tr>';
    }).join('');
    $('print-sheet').innerHTML =
      '<div class="ps-orn" aria-hidden="true"><svg viewBox="0 0 116 60">' +
      '<g fill="none" stroke="#b23a5b" stroke-width="3"><circle cx="48" cy="38" r="15"/><circle cx="68" cy="38" r="15"/></g>' +
      '<path d="M58 4 L51 14 L58 19 L65 14 Z" fill="none" stroke="#856a22" stroke-width="2.4" stroke-linejoin="round"/>' +
      '<path d="M6 30 h26 M84 30 h26" stroke="#c9a24b" stroke-width="2"/></svg></div>' +
      '<h1>Wedding Budget' + (s.coupleNames ? ' — ' + esc(s.coupleNames) : '') + '</h1>' +
      '<p class="ps-sub">' + (s.weddingDate ? 'Wedding date: ' + B.dateLabel(s.weddingDate) + ' · ' : '') +
      s.guestCount + ' guests · Printed ' + new Date().toLocaleDateString('en-US') + '</p>' +
      '<div class="ps-band">' +
      '<div><span>Total budget</span><strong>' + fmt(t.budgetCents) + '</strong></div>' +
      '<div><span>Committed</span><strong>' + fmt(t.committedCents) + '</strong></div>' +
      '<div><span>Paid</span><strong>' + fmt(t.paidCents) + '</strong></div>' +
      '<div><span>Still owed</span><strong>' + fmt(t.stillOwedCents) + '</strong></div>' +
      '<div><span>Remaining</span><strong>' + fmt(t.remainingCents) + '</strong></div>' +
      (t.costPerGuestCents !== null ? '<div><span>Per guest</span><strong>' + fmt(t.costPerGuestCents) + '</strong></div>' : '') +
      '</div>' +
      '<h2>By category</h2><table><thead><tr><th>Category</th><th>Estimated</th><th>Committed</th><th>Paid</th><th>Owed</th></tr></thead>' +
      '<tbody>' + catRows + '</tbody></table>' +
      (payRows ? '<h2>Payment schedule</h2><table><thead><tr><th>Due</th><th>Payment</th><th>Vendor</th><th>Amount</th><th>Status</th></tr></thead><tbody>' + payRows + '</tbody></table>' +
        '<p>Scheduled total ' + fmt(pt.totalCents) + ' · paid ' + fmt(pt.paidCents) + ' · still to pay ' + fmt(pt.unpaidCents) + '.</p>' : '') +
      '<p class="ps-note">Estimates from the numbers entered in the Wedding Budget Planner. Committed cost is the vendor quote where one is entered, otherwise the estimate; per-guest lines use the planning guest count. A planning tool, not financial advice.</p>';
  }

  /* ---------------- render all ---------------- */
  function render() {
    renderDashboard();
    renderBudget();
    renderPayments();
    renderBackup();
    buildPrintSheet();
  }

  /* ---------------- category select ---------------- */
  $('f-category').innerHTML = B.CATEGORIES.map(function (c) {
    return '<option value="' + c.id + '">' + esc(c.label) + '</option>';
  }).join('');

  /* ---------------- item form ---------------- */
  var itemForm = $('item-form');
  function resetItemForm() {
    itemForm.reset();
    $('f-id').value = '';
    $('item-form-title').textContent = 'Add a budget line';
    $('item-submit').textContent = 'Add line';
    $('item-cancel').hidden = true;
  }
  itemForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var name = $('f-name').value.trim();
    var est = toCents($('f-est').value);
    var quoted = toCents($('f-quoted').value);
    var paid = toCents($('f-paid').value);
    if (!name || est === null) { toast('Please fill in the name and an estimated cost.'); return; }
    var data = {
      category: $('f-category').value,
      name: name,
      vendor: $('f-vendor').value.trim(),
      estimatedCents: est,
      quotedCents: quoted,
      paidCents: paid === null ? 0 : paid,
      perGuest: $('f-perguest').checked,
      note: $('f-note').value.trim()
    };
    var id = $('f-id').value;
    if (id) {
      record.items.forEach(function (it) { if (it.id === id) Object.assign(it, data); });
      toast('Budget line updated.');
    } else {
      data.id = uid();
      record.items.push(data);
      if (record.sampleMode) record.sampleMode = false;
      toast('Budget line added.');
    }
    save(); resetItemForm(); render();
  });
  $('item-cancel').addEventListener('click', resetItemForm);

  /* ---------------- payment form ---------------- */
  var payForm = $('payment-form');
  function resetPayForm() {
    payForm.reset();
    $('p-id').value = '';
    $('payment-form-title').textContent = 'Add a payment';
    $('payment-submit').textContent = 'Add payment';
    $('payment-cancel').hidden = true;
  }
  payForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var label = $('p-label').value.trim();
    var amount = toCents($('p-amount').value);
    var due = $('p-due').value;
    if (!label || amount === null || !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      toast('Please fill in the payment, amount, and due date.');
      return;
    }
    var data = {
      label: label, vendor: $('p-vendor').value.trim(),
      amountCents: amount, dueDate: due, paid: $('p-paid').checked
    };
    var id = $('p-id').value;
    if (id) {
      record.payments.forEach(function (p) { if (p.id === id) Object.assign(p, data); });
      toast('Payment updated.');
    } else {
      data.id = uid();
      record.payments.push(data);
      if (record.sampleMode) record.sampleMode = false;
      toast('Payment added.');
    }
    save(); resetPayForm(); render();
  });
  $('payment-cancel').addEventListener('click', resetPayForm);

  /* ---------------- delegated clicks / changes ---------------- */
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t.getAttribute) return;
    var scroll = t.getAttribute('data-scrollto');
    if (scroll) {
      var target = document.querySelector(scroll);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    }
    var editItem = t.getAttribute('data-edit-item');
    if (editItem) {
      record.items.forEach(function (it) {
        if (it.id === editItem) {
          $('f-id').value = it.id;
          $('f-name').value = it.name;
          $('f-category').value = it.category;
          $('f-vendor').value = it.vendor;
          $('f-est').value = (it.estimatedCents / 100).toFixed(2);
          $('f-quoted').value = it.quotedCents === null ? '' : (it.quotedCents / 100).toFixed(2);
          $('f-paid').value = (it.paidCents / 100).toFixed(2);
          $('f-perguest').checked = it.perGuest;
          $('f-note').value = it.note;
          $('item-form-title').textContent = 'Edit budget line';
          $('item-submit').textContent = 'Save changes';
          $('item-cancel').hidden = false;
          itemForm.scrollIntoView({ behavior: 'smooth' });
        }
      });
    }
    var delItem = t.getAttribute('data-delete-item');
    if (delItem && window.confirm('Delete this budget line? This cannot be undone.')) {
      record.items = record.items.filter(function (it) { return it.id !== delItem; });
      save(); render();
    }
    var editPay = t.getAttribute('data-edit-payment');
    if (editPay) {
      record.payments.forEach(function (p) {
        if (p.id === editPay) {
          $('p-id').value = p.id;
          $('p-label').value = p.label;
          $('p-vendor').value = p.vendor;
          $('p-amount').value = (p.amountCents / 100).toFixed(2);
          $('p-due').value = p.dueDate;
          $('p-paid').checked = p.paid;
          $('payment-form-title').textContent = 'Edit payment';
          $('payment-submit').textContent = 'Save changes';
          $('payment-cancel').hidden = false;
          payForm.scrollIntoView({ behavior: 'smooth' });
        }
      });
    }
    var delPay = t.getAttribute('data-delete-payment');
    if (delPay && window.confirm('Delete this scheduled payment? This cannot be undone.')) {
      record.payments = record.payments.filter(function (p) { return p.id !== delPay; });
      save(); render();
    }
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t.getAttribute) return;
    var toggle = t.getAttribute('data-pay-toggle');
    if (toggle) {
      record.payments.forEach(function (p) { if (p.id === toggle) p.paid = t.checked; });
      save(); render();
      toast(t.checked ? 'Payment marked paid.' : 'Payment marked unpaid.');
    }
  });

  /* ---------------- setup form ---------------- */
  function fillSetup() {
    $('s-names').value = record.settings.coupleNames;
    $('s-date').value = record.settings.weddingDate;
    $('s-budget').value = record.settings.totalBudgetCents ? (record.settings.totalBudgetCents / 100) : '';
    $('s-guests').value = record.settings.guestCount || '';
  }
  $('setup-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var budget = toCents($('s-budget').value);
    var guests = parseInt($('s-guests').value, 10);
    record.settings.coupleNames = $('s-names').value.trim();
    record.settings.weddingDate = $('s-date').value || '';
    record.settings.totalBudgetCents = budget === null ? 0 : budget;
    record.settings.guestCount = isFinite(guests) && guests > 0 ? guests : 0;
    if (record.sampleMode) record.sampleMode = false;
    save(); fillSetup(); render();
    toast('Setup saved.');
  });

  /* ---------------- backup / sample / clear ---------------- */
  function download(filename, blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function doExport() {
    // Stamp first so the file and the stored record agree.
    record.lastBackupAt = new Date().toISOString();
    save();
    var envelope = B.buildBackup(record, record.lastBackupAt);
    download('wedding-budget-planner-backup.json',
      new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' }));
    render();
    toast('Backup downloaded. Keep it somewhere safe.');
  }
  $('btn-export').addEventListener('click', doExport);
  $('btn-export-2').addEventListener('click', doExport);

  $('btn-import').addEventListener('click', function () { $('file-import').click(); });
  $('file-import').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var result = B.parseBackup(String(reader.result));
      if (!result.ok) {
        var why = result.reason === 'wrong-app'
          ? 'That backup belongs to a different app.'
          : 'That file is not a compatible Wedding Budget Planner backup.';
        toast(why + ' Nothing was changed.');
        return;
      }
      if (window.confirm('Replace everything in this app with the backup? Your current data will be overwritten.')) {
        record = result.record;
        save(); resetItemForm(); resetPayForm(); fillSetup(); render();
        toast('Backup restored.');
      }
    };
    reader.readAsText(file);
  });

  /* Sample wedding dates sit a fixed span out (next Saturday) so the
     countdown and due dates read live whenever a sample is loaded. */
  function sampleWeddingDate(daysOut) {
    var target = new Date(Date.now() + daysOut * 86400000);
    target.setDate(target.getDate() + ((6 - target.getDay() + 7) % 7)); // next Saturday
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return target.getFullYear() + '-' + pad(target.getMonth() + 1) + '-' + pad(target.getDate());
  }

  /* Fictional sample — June & Alex's $28,000 garden wedding for 120
     guests, from the Tuckory Wedding Planner's worked example. */
  function sampleRecord() {
    var wedding = sampleWeddingDate(185);
    function item(category, name, vendor, est, quoted, paid, perGuest, note) {
      return {
        id: uid() + category, category: category, name: name, vendor: vendor,
        estimatedCents: est, quotedCents: quoted, paidCents: paid,
        perGuest: !!perGuest, note: note || ''
      };
    }
    function pay(label, vendor, amount, dueInDays, paid) {
      return { id: uid() + label.replace(/\W/g, ''), label: label, vendor: vendor, amountCents: amount, dueDate: isoPlusDays(wedding, dueInDays), paid: !!paid };
    }
    return {
      version: 1,
      settings: { coupleNames: 'June & Alex', weddingDate: wedding, totalBudgetCents: 2800000, guestCount: 120 },
      items: [
        item('venue', 'Garden venue rental', 'Rosewood Gardens', 560000, 560000, 140000, false, 'Ceremony + reception, until 10 PM'),
        item('catering', 'Catering', 'Fig & Fern Catering', 5500, null, 100000, true, '$55 a head'),
        item('cake', 'Wedding cake', 'Fig & Fern Catering', 60000, 58000, 0),
        item('attire', 'Attire & alterations', '', 240000, null, 0),
        item('photo', 'Photography', 'Harbor Light Photo', 320000, 320000, 80000),
        item('flowers', 'Flowers', 'Petal & Stem', 180000, null, 45000),
        item('music', 'DJ & sound', 'Northline DJ', 150000, null, 30000),
        item('decor', 'Decor & rentals', '', 110000, null, 0),
        item('rings', 'The rings', '', 200000, null, 0),
        item('stationery', 'Invitations & postage', '', 64000, 64000, 64000, false, '130 suites'),
        item('other', 'Officiant & marriage license', '', 35000, null, 0),
        item('other', 'Favors & party gifts', '', 88000, null, 0)
      ],
      payments: [
        pay('Venue deposit', 'Rosewood Gardens', 140000, -210, true),
        pay('Catering deposit', 'Fig & Fern Catering', 100000, -180, true),
        pay('Photographer deposit', 'Harbor Light Photo', 80000, -180, true),
        pay('Florist deposit', 'Petal & Stem', 45000, -150, true),
        pay('Stationery (paid in full)', '', 64000, -120, true),
        pay('DJ deposit', 'Northline DJ', 30000, -120, true),
        pay('Photographer balance', 'Harbor Light Photo', 240000, -30, false),
        pay('Venue balance', 'Rosewood Gardens', 420000, -14, false),
        pay('Catering balance', 'Fig & Fern Catering', 560000, -7, false),
        pay('Florist balance', 'Petal & Stem', 135000, -7, false),
        pay('Cake balance', 'Fig & Fern Catering', 58000, -3, false),
        pay('DJ balance (day of, cash envelope)', 'Northline DJ', 120000, 0, false)
      ],
      lastBackupAt: null,
      sampleMode: true
    };
  }

  /* Second fictional sample — Sam & Riley's $8,000 micro wedding for
     30 guests, so smaller weddings see their own scale in the planner.
     Figures (verified in verify-micro-sample.js): committed $5,560,
     paid $925 — the deposits — with $2,440 of the budget still free. */
  function microSampleRecord() {
    var wedding = sampleWeddingDate(120);
    function item(category, name, vendor, est, quoted, paid, perGuest, note) {
      return {
        id: uid() + category, category: category, name: name, vendor: vendor,
        estimatedCents: est, quotedCents: quoted, paidCents: paid,
        perGuest: !!perGuest, note: note || ''
      };
    }
    function pay(label, vendor, amount, dueInDays, paid) {
      return { id: uid() + label.replace(/\W/g, ''), label: label, vendor: vendor, amountCents: amount, dueDate: isoPlusDays(wedding, dueInDays), paid: !!paid };
    }
    return {
      version: 1,
      settings: { coupleNames: 'Sam & Riley', weddingDate: wedding, totalBudgetCents: 800000, guestCount: 30 },
      items: [
        item('venue', 'Community hall rental', 'Maple Street Hall', 150000, 140000, 35000, false, 'Friday evening + Saturday; tables & chairs included'),
        item('catering', 'Catering', 'Olive & Thyme Kitchen', 4500, 4200, 30000, true, '$42 a head'),
        item('attire', 'Attire & alterations', '', 90000, null, 0),
        item('photo', 'Photography (4 hours)', 'Harbor Light Photo', 120000, 110000, 27500),
        item('cake', 'Bakery cake', 'Sugar Pine Bakery', 35000, null, 0),
        item('music', 'Speaker rental & playlist', '', 15000, null, 0),
        item('decor', 'Decor & rentals (DIY)', '', 40000, null, 0)
      ],
      payments: [
        pay('Venue deposit', 'Maple Street Hall', 35000, -120, true),
        pay('Catering deposit', 'Olive & Thyme Kitchen', 30000, -90, true),
        pay('Photographer deposit', 'Harbor Light Photo', 27500, -90, true),
        pay('Venue balance', 'Maple Street Hall', 105000, -14, false)
      ],
      lastBackupAt: null,
      sampleMode: true
    };
  }

  function loadSample(kind) {
    if (recordHasContent() &&
        !window.confirm('Load the fictional sample wedding? This replaces what you have entered.')) return;
    record = kind === 'micro' ? microSampleRecord() : sampleRecord();
    save(); resetItemForm(); resetPayForm(); fillSetup(); render();
    toast(kind === 'micro'
      ? 'Sample loaded — Sam & Riley, $8,000, 30 guests.'
      : 'Sample loaded — June & Alex, $28,000, 120 guests.');
  }
  $('btn-sample').addEventListener('click', function () { loadSample('classic'); });
  $('btn-sample-top').addEventListener('click', function () { loadSample('classic'); });
  $('btn-sample-micro').addEventListener('click', function () { loadSample('micro'); });
  $('btn-sample-micro-top').addEventListener('click', function () { loadSample('micro'); });

  $('btn-clear').addEventListener('click', function () {
    if (!recordHasContent()) { toast('Nothing to clear.'); return; }
    if (window.confirm('Clear EVERYTHING — setup, all budget lines, and the whole payment schedule? This cannot be undone. Export a backup first if you might want it back.')) {
      record = blankRecord();
      save(); resetItemForm(); resetPayForm(); fillSetup(); render();
      toast('Everything cleared.');
    }
  });

  /* ---------------- print ---------------- */
  $('btn-print').addEventListener('click', function () {
    buildPrintSheet();
    window.print();
  });
  window.addEventListener('beforeprint', buildPrintSheet);

  /* ---------------- service worker ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline install is a bonus, not a requirement */ });
    });
  }

  /* Entrance: cards fade/slide in as they enter the viewport.
     Progressive enhancement only — without IntersectionObserver, or
     under prefers-reduced-motion, cards are simply visible. */
  if (!reduceMotion && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('fx');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('inview'); io.unobserve(en.target); }
      });
    }, { threshold: 0.08 });
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (c) { io.observe(c); });
  }

  fillSetup();
  render();
})();
