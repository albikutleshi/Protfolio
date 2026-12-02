/* Hardened portfolio demo; original repository source remains unchanged. */
(() => {
  'use strict';
  const STORE = 'albi.portfolio.debt-manager.demo.v1';
  const VERSION = 1;
  const MAX_CENTS = 99999999999;
  const $ = id => document.getElementById(id);
  const money = cents => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 }).format(cents / 100);
  const typeLabel = type => type === 'borxh' ? 'Debt' : 'Payment';
  let clients = new Map();
  let lastRaw = null;
  let blocked = false;
  let recoveryRaw = null;
  let statusTimer;

  function el(tag, text, className, owner = document) {
    const node = owner.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function announce(message) {
    clearTimeout(statusTimer);
    $('status').textContent = '';
    statusTimer = setTimeout(() => { $('status').textContent = message; }, 20);
  }
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  function amountToCents(value) {
    const clean = value.trim().replace(',', '.');
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(clean)) return null;
    const [whole, fraction = ''] = clean.split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_CENTS ? cents : null;
  }
  function validTotal(entries) {
    let total = 0;
    for (const entry of entries) {
      total += entry.amountCents;
      if (!Number.isSafeInteger(total)) return false;
    }
    return true;
  }
  function decode(raw) {
    if (raw === null) return new Map();
    const data = JSON.parse(raw);
    if (!data || data.version !== VERSION || !Array.isArray(data.clients)) throw new Error('Unrecognized data format or version.');
    const result = new Map();
    const ids = new Set();
    for (const client of data.clients) {
      if (!client || typeof client.name !== 'string' || !client.name.trim() || client.name !== client.name.trim() || client.name.length > 100 || result.has(client.name) || !Array.isArray(client.transactions) || !client.transactions.length) throw new Error('Invalid client.');
      const entries = client.transactions.map(t => {
        if (!t || typeof t.id !== 'string' || !t.id || ids.has(t.id) || !['borxh', 'pages'].includes(t.type) || !Number.isSafeInteger(t.amountCents) || t.amountCents <= 0 || t.amountCents > MAX_CENTS || !validDate(t.date)) throw new Error('Invalid transaction.');
        ids.add(t.id);
        return { id: t.id, type: t.type, amountCents: t.amountCents, date: t.date };
      });
      if (!validTotal(entries)) throw new Error('Total exceeds the supported precision.');
      result.set(client.name, entries);
    }
    return result;
  }
  function setWarning(message, raw = null) {
    $('storage-warning').hidden = false;
    $('storage-detail').textContent = message;
    recoveryRaw = raw;
    $('download-recovery').hidden = raw === null;
  }
  function syncControls() {
    $('save-transaction').disabled = blocked;
    $('load-sample').disabled = blocked || clients.size > 0;
  }
  function readStore() {
    try {
      const raw = localStorage.getItem(STORE);
      lastRaw = raw;
      try {
        clients = decode(raw);
        blocked = false;
        recoveryRaw = null;
        $('storage-warning').hidden = true;
      } catch (_) {
        clients = new Map();
        blocked = true;
        setWarning('This demo’s data is damaged or uses an unrecognized format. It has not been changed. Download an unchanged copy for recovery. New entries are disabled to prevent overwriting it.', raw);
      }
    } catch (_) {
      blocked = true;
      setWarning('The browser does not allow access to local storage. Changes will not be saved. Allow storage for this site, then reload the page.');
    }
    syncControls();
  }
  function save(next, success) {
    if (blocked) return false;
    try {
      // Refuse stale writes from another tab, including newly corrupted values.
      if (localStorage.getItem(STORE) !== lastRaw) {
        readStore();
        render();
        announce('The data changed in another tab. This action was not saved; check the list and try again.');
        return false;
      }
      const raw = JSON.stringify({ version: VERSION, clients: Array.from(next, ([name, transactions]) => ({ name, transactions })) });
      localStorage.setItem(STORE, raw);
      clients = next;
      lastRaw = raw;
      $('storage-warning').hidden = true;
      render();
      announce(success);
      return true;
    } catch (_) {
      setWarning('The change was not saved. Local storage may be full or access may be blocked. The list still shows the last saved data; resolve the issue and try again.');
      announce('Could not save. No change was added.');
      return false;
    }
  }
  function balance(entries) {
    return entries.reduce((sum, t) => sum + (t.type === 'borxh' ? t.amountCents : -t.amountCents), 0);
  }
  function fileName(name, extension) {
    const safe = name.replace(/[^\p{L}\p{N} _-]/gu, '_').slice(0, 70) || 'client';
    return `demo-statement-${safe}.${extension}`;
  }
  function download(content, filename, mime) {
    let url;
    let link;
    try {
      url = URL.createObjectURL(new Blob([content], { type: mime }));
      link = el('a');
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      announce('Download started. Check your browser’s downloads folder.');
    } catch (_) {
      announce('The download could not be started. Check your browser permissions.');
    } finally {
      if (link) link.remove();
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  }
  function csvCell(value) {
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function exportCSV(name, entries) {
    const rows = [['Date', 'Type', 'Amount (EUR)'], ...entries.map(t => [t.date, typeLabel(t.type), (t.amountCents / 100).toFixed(2)])];
    download('\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n', fileName(name, 'csv'), 'text/csv;charset=utf-8');
  }
  function exportPDF(name, entries) {
    if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
      announce('The PDF library could not be loaded. Reload the page or use CSV / Print.');
      return;
    }
    try {
      const doc = new window.jspdf.jsPDF();
      let y = 0;
      let page = 0;
      function header() {
        page += 1;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text('DEBT REGISTER - DEMO ONLY', 16, 16);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(`Page ${page} | Statement, not a tax invoice`, 16, 23);
        y = 35;
      }
      function line(text, bold = false) {
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(11);
        const lines = doc.splitTextToSize(text, 176);
        for (const part of lines) {
          if (y > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); header(); doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(11); }
          doc.text(part, 16, y);
          y += 7;
        }
      }
      header();
      line(`Client: ${name}`, true);
      y += 4;
      entries.forEach(t => line(`${t.date} | ${typeLabel(t.type)} | ${(t.amountCents / 100).toFixed(2)} EUR`));
      y += 5;
      line(`Total balance: ${(balance(entries) / 100).toFixed(2)} EUR`, true);
      doc.save(fileName(name, 'pdf'));
      announce('PDF created. Check your downloads.');
    } catch (_) {
      announce('Could not create the PDF. Try again or use CSV / Print.');
    }
  }
  function printStatement(name, entries) {
    let popup;
    try { popup = window.open('', '_blank', 'width=900,height=700'); } catch (_) { /* handled below */ }
    if (!popup) { announce('The print window was blocked. Allow pop-ups for this site and try again.'); return; }
    try {
      popup.opener = null;
      const owner = popup.document;
      owner.documentElement.lang = 'en';
      const title = el('title', `Demo statement - ${name}`, '', owner);
      const style = el('style', 'body{font:15px/1.5 Arial,sans-serif;margin:32px;color:#111;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}th,td{border:1px solid #aaa;padding:8px;text-align:left}thead{display:table-header-group}tr{break-inside:avoid}h1{font-size:24px}button{padding:10px}@media print{button{display:none}body{margin:10mm}}', '', owner);
      owner.head.replaceChildren(title, style);
      owner.body.replaceChildren(el('h1', `Client statement: ${name}`, '', owner), el('p', 'DEMO ONLY — Fictional data. Not a tax invoice.', '', owner));
      const table = el('table', undefined, '', owner);
      const thead = el('thead', undefined, '', owner);
      const headers = el('tr', undefined, '', owner);
      ['Date', 'Type', 'Amount'].forEach(label => { const th = el('th', label, '', owner); th.scope = 'col'; headers.append(th); });
      thead.append(headers);
      const tbody = el('tbody', undefined, '', owner);
      entries.forEach(t => { const row = el('tr', undefined, '', owner); [t.date, typeLabel(t.type), money(t.amountCents)].forEach(value => row.append(el('td', value, '', owner))); tbody.append(row); });
      table.append(thead, tbody);
      const retry = el('button', 'Print this statement', '', owner);
      retry.type = 'button';
      retry.addEventListener('click', () => { try { popup.print(); } catch (_) { announce('Printing is not available in this context.'); } });
      owner.body.append(table, el('h2', `Total balance: ${money(balance(entries))}`, '', owner), retry, el('p', 'Close this window when you are finished.', '', owner));
      // Keep the window open after cancel/print, avoiding premature close and data loss.
      setTimeout(() => { try { if (!popup.closed) { popup.focus(); popup.print(); } } catch (_) { announce('Use the button in the new window to print, or check your browser permissions.'); } }, 150);
      announce('Statement opened in a new window.');
    } catch (_) {
      announce('The print window is not available. Check your browser permissions or use CSV / PDF.');
    }
  }
  function action(label, handler, className) {
    const button = el('button', label, className);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }
  function render() {
    const list = $('clients-list');
    list.replaceChildren();
    const filter = $('search-client').value.trim().toLocaleLowerCase('en');
    const visible = [...clients].sort(([a], [b]) => a.localeCompare(b, 'en')).filter(([name]) => name.toLocaleLowerCase('en').includes(filter));
    $('result-count').textContent = `${visible.length} of ${clients.size} clients`;
    if (!visible.length) {
      const empty = el('div', undefined, 'empty');
      empty.append(el('strong', blocked ? 'Storage is unavailable.' : clients.size ? 'No clients found.' : 'A clean slate to get started.'), el('span', blocked ? 'Read the notice above.' : clients.size ? 'Try another search term.' : 'Add a transaction or load the fictional sample.'));
      list.append(empty);
    }
    visible.forEach(([name, entries]) => {
      const card = el('article', undefined, 'client-box');
      const head = el('div', undefined, 'client-head');
      const sum = balance(entries);
      const amount = el('div', undefined, 'balance' + (sum < 0 ? ' negative' : ''));
      amount.append(el('small', 'Balance'), el('strong', money(sum)));
      head.append(el('h3', name, 'client-name'), amount);
      const actions = el('div', undefined, 'client-actions');
      actions.setAttribute('role', 'group');
      actions.setAttribute('aria-label', `Exports for ${name}`);
      actions.append(action('Print statement', () => printStatement(name, entries)), action('Export PDF', () => exportPDF(name, entries)), action('Export CSV', () => exportCSV(name, entries)));
      const history = el('ul', undefined, 'transactions');
      entries.forEach(t => {
        const row = el('li', undefined, 'transaction');
        const info = el('div');
        const date = el('time', t.date); date.dateTime = t.date;
        info.append(el('span', typeLabel(t.type)), date);
        const remove = action('Delete', () => {
          if (!window.confirm(`Are you sure you want to delete this transaction for ${name}?`)) return;
          const next = new Map(clients);
          const remaining = (next.get(name) || []).filter(item => item.id !== t.id);
          if (remaining.length) next.set(name, remaining); else next.delete(name);
          if (save(next, 'Transaction deleted and change saved.')) $('search-client').focus();
        }, 'delete');
        remove.setAttribute('aria-label', `Delete ${typeLabel(t.type).toLocaleLowerCase('en')} ${money(t.amountCents)}, ${t.date}, for ${name}`);
        remove.disabled = blocked;
        row.append(info, el('strong', money(t.amountCents), 'transaction-amount'), remove);
        history.append(row);
      });
      card.append(head, actions, history);
      list.append(card);
    });
    syncControls();
  }
  function newId() { return window.crypto && typeof window.crypto.randomUUID === 'function' ? window.crypto.randomUUID() : `demo-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
  function error(message, field) {
    $('form-error').textContent = message;
    $('form-error').hidden = false;
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
  }
  $('transaction-form').addEventListener('submit', event => {
    event.preventDefault();
    if (blocked) return;
    $('form-error').hidden = true;
    ['client-name', 'amount', 'date', 'transaction-type'].forEach(id => $(id).removeAttribute('aria-invalid'));
    const name = $('client-name').value.trim();
    const type = $('transaction-type').value;
    const cents = amountToCents($('amount').value);
    const date = $('date').value;
    if (!name || name.length > 100) return error('Enter a client name of up to 100 characters.', $('client-name'));
    if (!['borxh', 'pages'].includes(type)) return error('Choose Debt or Payment.', $('transaction-type'));
    if (cents === null) return error('Enter a positive amount up to €999,999,999.99 with no more than 2 decimal places.', $('amount'));
    if (!validDate(date)) return error('Choose a valid date.', $('date'));
    const next = new Map(clients);
    const entries = [...(next.get(name) || []), { id: newId(), type, amountCents: cents, date }];
    if (!validTotal(entries)) return error('The total for this client exceeds the supported precision.', $('amount'));
    next.set(name, entries);
    if (save(next, 'Transaction added and saved only in this browser.')) {
      $('transaction-form').reset();
      $('client-name').focus();
    }
  });
  $('search-client').addEventListener('input', render);
  $('load-sample').addEventListener('click', () => {
    if (blocked || clients.size) return;
    const next = new Map([
      ['Demo Client A', [{ id: newId(), type: 'borxh', amountCents: 12550, date: '2026-01-10' }, { id: newId(), type: 'pages', amountCents: 4000, date: '2026-01-12' }]],
      ['Demo Client B', [{ id: newId(), type: 'borxh', amountCents: 7200, date: '2026-01-11' }]]
    ]);
    save(next, 'Fictional sample loaded at your request.');
  });
  $('download-recovery').addEventListener('click', () => {
    if (recoveryRaw !== null) download(recoveryRaw, 'debt-register-demo-recovery.txt', 'text/plain;charset=utf-8');
  });
  window.addEventListener('storage', event => {
    if (event.key === STORE || event.key === null) { readStore(); render(); announce('List updated from local storage.'); }
  });
  readStore();
  render();
})();
