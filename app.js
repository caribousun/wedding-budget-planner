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

    $('dash-budget').textContent = fmt(t.budgetCents);
    $('dash-committed').textContent = fmt(t.committedCents);
    $('dash-paid').textContent = fmt(t.paidCents);
    $('dash-owed').textContent = fmt(t.stillOwedCents);
    $('dash-remaining').textContent = fmt(t.remainingCents);
    $('dash-remaining').classList.toggle('over', t.remainingCents < 0);
    $('dash-perguest').textContent = t.costPerGuestCents !== null ? fmt(t.costPerGuestCents) : '—';
    var pct = Math.max(0, Math.min(100, t.pctUsed));
    $('ring-fill').style.strokeDashoffset = (326.7 * (1 - pct / 100)).toFixed(1);
    $('dash-pct').textContent = (Math.round(t.pctUsed * 10) / 10) + '%';
    $('dash-bar').style.width = pct + '%';
    $('dash-bar').classList.toggle('over', t.overBudget);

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
        '<div class="cat-head"><h3>' + esc(cat.label) + '</h3>' +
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
      '<h1>Wedding Budget' + (s.coupleNames ? ' — ' + esc(s.coupleNames) : '') + '</h1>' +
      '<p>' + (s.weddingDate ? 'Wedding date: ' + B.dateLabel(s.weddingDate) + ' · ' : '') +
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

  fillSetup();
  render();
})();
