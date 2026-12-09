/* Wedding Budget Planner — pure money math + backup validation.
   Loaded by the browser app and by the Node unit tests.
   All money is integer cents. No DOM, no storage, no network.

   Model:
   - A budget ITEM belongs to a category and carries an ESTIMATE, an
     optional QUOTE (the vendor's actual price once known), and the
     amount PAID so far. The committed cost of an item is the quote
     when one exists, otherwise the estimate.
   - An item may be priced PER GUEST (catering is the classic case):
     its estimate/quote are per-person amounts and the line total is
     amount x guest count. Paid is always a whole-line total.
   - PAYMENTS are the vendor payment schedule: dated amounts with a
     paid flag. Their total should track the committed vendor costs;
     the planner reports both so a gap is visible, never hidden. */
(function (global) {
  'use strict';

  var PRODUCT_ID = 'wedding-budget-planner';
  var BACKUP_VERSION = 1;

  var CATEGORIES = [
    { id: 'venue',      label: 'Venue' },
    { id: 'catering',   label: 'Catering' },
    { id: 'attire',     label: 'Attire' },
    { id: 'photo',      label: 'Photo & Video' },
    { id: 'flowers',    label: 'Flowers' },
    { id: 'music',      label: 'Music' },
    { id: 'cake',       label: 'Cake' },
    { id: 'decor',      label: 'Decor & Rentals' },
    { id: 'rings',      label: 'Rings' },
    { id: 'stationery', label: 'Stationery' },
    { id: 'other',      label: 'Other' }
  ];
  var CATEGORY_IDS = {};
  CATEGORIES.forEach(function (c) { CATEGORY_IDS[c.id] = true; });

  function categoryLabel(id) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i].label;
    }
    return 'Other';
  }

  /* ---------------- per-item math ---------------- */
  function guestsOf(settings) {
    var g = settings && settings.guestCount;
    return (typeof g === 'number' && isFinite(g) && g > 0) ? Math.floor(g) : 0;
  }

  /* Estimated line total. Per-guest items multiply by the guest count. */
  function estCents(item, guests) {
    var base = Math.max(0, item.estimatedCents | 0);
    return item.perGuest ? base * guests : base;
  }

  /* Quoted line total, or null when no quote has been entered. */
  function quotedCents(item, guests) {
    if (item.quotedCents === null || item.quotedCents === undefined) return null;
    var base = Math.max(0, item.quotedCents | 0);
    return item.perGuest ? base * guests : base;
  }

  /* Committed line total: the quote when known, else the estimate. */
  function committedCents(item, guests) {
    var q = quotedCents(item, guests);
    return q !== null ? q : estCents(item, guests);
  }

  function paidCents(item) { return Math.max(0, item.paidCents | 0); }

  /* ---------------- rollups ---------------- */
  /* Per-category { estimatedCents, committedCents, paidCents, itemCount }
     for every category (empty categories included, zeroed). */
  function categoryRollups(items, settings) {
    var guests = guestsOf(settings);
    var out = {};
    CATEGORIES.forEach(function (c) {
      out[c.id] = { estimatedCents: 0, committedCents: 0, paidCents: 0, itemCount: 0 };
    });
    (items || []).forEach(function (item) {
      var bucket = out[CATEGORY_IDS[item.category] ? item.category : 'other'];
      bucket.estimatedCents += estCents(item, guests);
      bucket.committedCents += committedCents(item, guests);
      bucket.paidCents += paidCents(item);
      bucket.itemCount += 1;
    });
    return out;
  }

  /* Whole-budget totals.
     remainingCents is measured against COMMITTED cost (what the
     wedding is actually going to cost), not against paid — money
     committed but not yet handed over is still spoken for. */
  function totals(items, settings) {
    var guests = guestsOf(settings);
    var estimated = 0, committed = 0, paid = 0;
    (items || []).forEach(function (item) {
      estimated += estCents(item, guests);
      committed += committedCents(item, guests);
      paid += paidCents(item);
    });
    var budget = Math.max(0, (settings && settings.totalBudgetCents) | 0);
    return {
      estimatedCents: estimated,
      committedCents: committed,
      paidCents: paid,
      stillOwedCents: Math.max(0, committed - paid),
      budgetCents: budget,
      remainingCents: budget - committed,
      overBudget: committed > budget && budget > 0,
      pctUsed: budget > 0 ? Math.round(committed / budget * 1000) / 10 : 0,
      costPerGuestCents: guests > 0 ? Math.round(committed / guests) : null
    };
  }

  /* ---------------- payment schedule ---------------- */
  function paymentTotals(payments, today) {
    var total = 0, paid = 0, overdueCount = 0, nextDue = null;
    (payments || []).forEach(function (p) {
      var amt = Math.max(0, p.amountCents | 0);
      total += amt;
      if (p.paid) { paid += amt; return; }
      if (today && p.dueDate && p.dueDate < today) overdueCount += 1;
      if (p.dueDate && (!nextDue || p.dueDate < nextDue.dueDate)) {
        nextDue = { id: p.id, label: p.label, dueDate: p.dueDate, amountCents: amt };
      }
    });
    return {
      count: (payments || []).length,
      totalCents: total,
      paidCents: paid,
      unpaidCents: total - paid,
      overdueCount: overdueCount,
      nextDue: nextDue
    };
  }

  /* ---------------- dates ---------------- */
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function parseDateUTC(s) {
    if (!DATE_RE.test(s || '')) return null;
    var p = s.split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10) - 1, d = parseInt(p[2], 10);
    var t = Date.UTC(y, m, d);
    if (isNaN(t)) return null;
    var back = new Date(t);
    // Reject rollover dates (Feb 29 in a non-leap year, Apr 31, ...):
    // the components must round-trip exactly.
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m || back.getUTCDate() !== d) return null;
    return t;
  }
  /* Whole days from today until the wedding (negative once it passes). */
  function countdownDays(weddingDate, today) {
    var w = parseDateUTC(weddingDate), t = parseDateUTC(today);
    if (w === null || t === null) return null;
    return Math.round((w - t) / 86400000);
  }
  function todayString(now) {
    var d = now || new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function dateLabel(s) {
    var t = parseDateUTC(s);
    if (t === null) return '';
    var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var d = new Date(t);
    return names[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  }

  /* ---------------- record shape / backup ----------------
     One validator, used for localStorage loads AND backup imports, so
     a malformed file can never reach the renderer. Strict: unknown
     categories, negative or non-numeric money, bad dates, and wrong
     types are all rejected (for imports) or dropped (for the stored
     record, via normalize after a successful shape check). */
  function isNonNegInt(n) { return typeof n === 'number' && isFinite(n) && n >= 0 && Math.floor(n) === n; }

  function validateRecordShape(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
    if (!Array.isArray(r.items) || !Array.isArray(r.payments)) return false;
    if (!r.settings || typeof r.settings !== 'object' || Array.isArray(r.settings)) return false;
    var s = r.settings;
    if (typeof s.coupleNames !== 'string') return false;
    if (!(s.weddingDate === '' || parseDateUTC(s.weddingDate) !== null)) return false;
    if (!isNonNegInt(s.totalBudgetCents)) return false;
    if (!isNonNegInt(s.guestCount) || s.guestCount > 100000) return false;
    if (r.sampleMode !== undefined && typeof r.sampleMode !== 'boolean') return false;
    for (var i = 0; i < r.items.length; i++) {
      var it = r.items[i];
      if (!it || typeof it.id !== 'string' || typeof it.name !== 'string') return false;
      if (!CATEGORY_IDS[it.category]) return false;
      if (!isNonNegInt(it.estimatedCents)) return false;
      if (!(it.quotedCents === null || it.quotedCents === undefined || isNonNegInt(it.quotedCents))) return false;
      if (!isNonNegInt(it.paidCents)) return false;
      if (it.perGuest !== undefined && typeof it.perGuest !== 'boolean') return false;
      if (it.vendor !== undefined && typeof it.vendor !== 'string') return false;
      if (it.note !== undefined && typeof it.note !== 'string') return false;
    }
    for (var j = 0; j < r.payments.length; j++) {
      var p = r.payments[j];
      if (!p || typeof p.id !== 'string' || typeof p.label !== 'string') return false;
      if (!isNonNegInt(p.amountCents)) return false;
      if (parseDateUTC(p.dueDate) === null) return false;
      if (typeof p.paid !== 'boolean') return false;
      if (p.vendor !== undefined && typeof p.vendor !== 'string') return false;
    }
    return true;
  }

  function normalizeRecord(r) {
    return {
      version: BACKUP_VERSION,
      settings: {
        coupleNames: String(r.settings.coupleNames || ''),
        weddingDate: r.settings.weddingDate || '',
        totalBudgetCents: r.settings.totalBudgetCents | 0,
        guestCount: r.settings.guestCount | 0
      },
      items: (r.items || []).map(function (it) {
        return {
          id: String(it.id),
          category: CATEGORY_IDS[it.category] ? it.category : 'other',
          name: String(it.name),
          vendor: String(it.vendor || ''),
          estimatedCents: it.estimatedCents | 0,
          quotedCents: (it.quotedCents === null || it.quotedCents === undefined) ? null : it.quotedCents | 0,
          paidCents: it.paidCents | 0,
          perGuest: it.perGuest === true,
          note: String(it.note || '')
        };
      }),
      payments: (r.payments || []).map(function (p) {
        return {
          id: String(p.id),
          label: String(p.label),
          vendor: String(p.vendor || ''),
          amountCents: p.amountCents | 0,
          dueDate: String(p.dueDate),
          paid: p.paid === true
        };
      }),
      lastBackupAt: (typeof r.lastBackupAt === 'string' && r.lastBackupAt) ? r.lastBackupAt : null,
      sampleMode: r.sampleMode === true
    };
  }

  function buildBackup(record, exportedAtIso) {
    return {
      app: PRODUCT_ID,
      version: BACKUP_VERSION,
      exportedAt: exportedAtIso,
      data: normalizeRecord(record)
    };
  }

  /* Parse + validate a backup envelope (object or JSON string).
     Returns { ok: true, record } or { ok: false, reason } — never throws. */
  function parseBackup(input) {
    var data = input;
    if (typeof input === 'string') {
      try { data = JSON.parse(input); }
      catch (e) { return { ok: false, reason: 'not-json' }; }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, reason: 'not-an-object' };
    }
    if (data.app !== PRODUCT_ID) return { ok: false, reason: 'wrong-app' };
    if (data.version !== BACKUP_VERSION) return { ok: false, reason: 'wrong-version' };
    if (!validateRecordShape(data.data)) return { ok: false, reason: 'bad-record' };
    return { ok: true, record: normalizeRecord(data.data) };
  }

  var api = {
    PRODUCT_ID: PRODUCT_ID,
    BACKUP_VERSION: BACKUP_VERSION,
    CATEGORIES: CATEGORIES,
    categoryLabel: categoryLabel,
    guestsOf: guestsOf,
    estCents: estCents,
    quotedCents: quotedCents,
    committedCents: committedCents,
    paidCents: paidCents,
    categoryRollups: categoryRollups,
    totals: totals,
    paymentTotals: paymentTotals,
    countdownDays: countdownDays,
    todayString: todayString,
    dateLabel: dateLabel,
    validateRecordShape: validateRecordShape,
    normalizeRecord: normalizeRecord,
    buildBackup: buildBackup,
    parseBackup: parseBackup
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.WeddingBudget = api;
})(typeof window !== 'undefined' ? window : globalThis);
