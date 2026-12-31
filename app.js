'use strict';

const SCHEMA_VERSION = 1;
const STORAGE_KEY = 'bpLogbook.entries.v1';
const PREF_KEY = 'bpLogbook.language';

const BOUNDS = {
  sysMin: 40, sysMax: 280, sysDefault: 120,
  diaMin: 25, diaMax: 200, diaDefault: 80,
  pulseMin: 30, pulseMax: 220, pulseDefault: 72
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function localDateKey(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '1970-01-01';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function defaultPeriod(date = new Date()) {
  const h = date.getHours();
  return h >= 4 && h < 16 ? 'am' : 'pm';
}

function parseIntField(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (!/^\d{1,4}$/.test(s)) return NaN;
  return Number(s);
}

function isPartialTyping(raw, num, min, max, isActiveTyping) {
  if (!isActiveTyping || num === null || Number.isNaN(num)) return false;
  const s = String(raw ?? '').trim();
  return s.length > 0 && s.length < 3 && num < min && num * 10 <= max;
}

function validateReading(input, options = {}) {
  const typingField = options && options.typingField ? options.typingField : null;
  const sys = parseIntField(input?.sys);
  const dia = parseIntField(input?.dia);
  const pulse = parseIntField(input?.pulse);

  if (sys === null && dia === null && pulse === null) {
    return { ok: false, status: 'empty', canSave: false, swappedSuggestion: null, messageKey: '' };
  }
  if (Number.isNaN(sys) || Number.isNaN(dia) || Number.isNaN(pulse)) {
    return { ok: false, status: 'outOfRange', canSave: false, swappedSuggestion: null, messageKey: 'warnOutOfRange' };
  }

  const sysPartial = isPartialTyping(input?.sys, sys, BOUNDS.sysMin, BOUNDS.sysMax, typingField === 'sys');
  const diaPartial = isPartialTyping(input?.dia, dia, BOUNDS.diaMin, BOUNDS.diaMax, typingField === 'dia');
  const pulsePartial = isPartialTyping(input?.pulse, pulse, BOUNDS.pulseMin, BOUNDS.pulseMax, typingField === 'pulse');

  if (sys !== null && !sysPartial && (sys < BOUNDS.sysMin || sys > BOUNDS.sysMax)) {
    return { ok: false, status: 'outOfRange', canSave: false, swappedSuggestion: null, messageKey: 'warnOutOfRange' };
  }
  if (dia !== null && !diaPartial && (dia < BOUNDS.diaMin || dia > BOUNDS.diaMax)) {
    return { ok: false, status: 'outOfRange', canSave: false, swappedSuggestion: null, messageKey: 'warnOutOfRange' };
  }
  if (pulse !== null && !pulsePartial && (pulse < BOUNDS.pulseMin || pulse > BOUNDS.pulseMax)) {
    return { ok: false, status: 'outOfRange', canSave: false, swappedSuggestion: null, messageKey: 'warnOutOfRange' };
  }
  if (sys === null || dia === null || sysPartial || diaPartial || pulsePartial) {
    return { ok: false, status: 'incomplete', canSave: false, swappedSuggestion: null, messageKey: '' };
  }
  if (sys <= dia) {
    const canSwap = dia >= BOUNDS.sysMin && dia <= BOUNDS.sysMax && sys >= BOUNDS.diaMin && sys <= BOUNDS.diaMax && dia > sys;
    if (canSwap) {
      return {
        ok: false,
        status: 'swapped',
        canSave: false,
        swappedSuggestion: { sys: dia, dia: sys },
        messageKey: 'warnSwapped'
      };
    }
    return { ok: false, status: 'invalidOrder', canSave: false, swappedSuggestion: null, messageKey: 'warnOrder' };
  }
  if (sys >= 140 || dia >= 90) {
    return { ok: true, status: 'elevated', canSave: true, swappedSuggestion: null, messageKey: 'noticeElevated' };
  }
  return { ok: true, status: 'normal', canSave: true, swappedSuggestion: null, messageKey: 'noticeNormal' };
}

function normalizeEntry(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const ts = Number(item.ts);
  const sys = Number(item.sys);
  const dia = Number(item.dia);
  const pulse = item.pulse === null || item.pulse === undefined || item.pulse === '' ? null : Number(item.pulse);
  const period = item.period === 'am' || item.period === 'pm' ? item.period : null;
  if (!Number.isSafeInteger(ts) || ts <= 0) return null;
  if (!Number.isInteger(sys) || sys < BOUNDS.sysMin || sys > BOUNDS.sysMax) return null;
  if (!Number.isInteger(dia) || dia < BOUNDS.diaMin || dia > BOUNDS.diaMax) return null;
  if (sys <= dia) return null;
  if (pulse !== null && (!Number.isInteger(pulse) || pulse < BOUNDS.pulseMin || pulse > BOUNDS.pulseMax)) return null;
  if (!period) return null;
  const date = typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    ? item.date
    : localDateKey(ts);
  const id = typeof item.id === 'string' && item.id.trim()
    ? item.id.trim().slice(0, 64)
    : `${ts}-${sys}-${dia}-${period}`;
  return { id, ts, date, period, sys, dia, pulse };
}

function restoreEntries(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return [];
  }
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray(parsed.entries) ? parsed.entries : null);
  if (!list) return [];
  const seen = new Set();
  const valid = [];
  for (const rawItem of list) {
    const item = normalizeEntry(rawItem);
    if (!item) continue;
    const dedup = `${item.id}|${item.ts}|${item.sys}|${item.dia}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    valid.push(item);
  }
  valid.sort((a, b) => b.ts - a.ts);
  return valid;
}

function buildBackupPayload(entries, now = new Date()) {
  return {
    app: 'bp-logbook',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    entries: restoreEntries(entries)
  };
}

function parseBackupPayload(raw, existingEntries = []) {
  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { ok: false, entries: existingEntries, added: 0, skipped: 0 };
  }
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray(parsed.entries) ? parsed.entries : null);
  if (!list) {
    return { ok: false, entries: existingEntries, added: 0, skipped: 0 };
  }
  const incoming = [];
  for (const row of list) {
    const item = normalizeEntry(row);
    if (item) incoming.push(item);
  }
  if (list.length > 0 && incoming.length === 0) {
    return { ok: false, entries: existingEntries, added: 0, skipped: 0 };
  }

  const base = restoreEntries(existingEntries);
  const sig = item => `${item.date}|${item.period}|${item.sys}|${item.dia}|${item.pulse ?? ''}|${Math.floor(item.ts / 60000)}`;
  const seenSig = new Set(base.map(sig));
  const seenId = new Set(base.map(e => e.id));
  let added = 0;
  let skipped = 0;
  const merged = [...base];

  for (const item of incoming) {
    if (seenId.has(item.id) || seenSig.has(sig(item))) {
      skipped++;
      continue;
    }
    seenId.add(item.id);
    seenSig.add(sig(item));
    merged.push(item);
    added++;
  }
  merged.sort((a, b) => b.ts - a.ts);
  return { ok: true, entries: merged, added, skipped };
}

function computeAverage(items) {
  if (!items.length) return { count: 0, sys: null, dia: null, pulse: null };
  let sysSum = 0;
  let diaSum = 0;
  let pulseSum = 0;
  let pulseCount = 0;
  for (const item of items) {
    sysSum += item.sys;
    diaSum += item.dia;
    if (item.pulse !== null) {
      pulseSum += item.pulse;
      pulseCount++;
    }
  }
  return {
    count: items.length,
    sys: Math.round(sysSum / items.length),
    dia: Math.round(diaSum / items.length),
    pulse: pulseCount ? Math.round(pulseSum / pulseCount) : null
  };
}

function computeDaySummary(entries, daysCount = 14, referenceDate = new Date()) {
  const count = Math.max(1, Number(daysCount) || 14);
  const ref = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const days = [];
  const dayMap = new Map();
  for (let offset = 0; offset < count; offset++) {
    const d = new Date(ref);
    d.setDate(ref.getDate() - offset);
    const key = localDateKey(d);
    const row = { date: key, amEntries: [], pmEntries: [] };
    days.push(row);
    dayMap.set(key, row);
  }

  const amAll = [];
  const pmAll = [];
  for (const entry of entries) {
    const bucket = dayMap.get(entry.date);
    if (!bucket) continue;
    if (entry.period === 'am') {
      bucket.amEntries.push(entry);
      amAll.push(entry);
    } else {
      bucket.pmEntries.push(entry);
      pmAll.push(entry);
    }
  }

  return {
    days,
    amAvg: computeAverage(amAll),
    pmAvg: computeAverage(pmAll),
    totalCount: amAll.length + pmAll.length,
    activeDays: days.filter(d => d.amEntries.length || d.pmEntries.length).length
  };
}

function compute14DaySummary(entries, referenceDate = new Date()) {
  return computeDaySummary(entries, 14, referenceDate);
}

if (typeof module !== 'undefined') {
  module.exports = {
    SCHEMA_VERSION,
    STORAGE_KEY,
    PREF_KEY,
    BOUNDS,
    localDateKey,
    defaultPeriod,
    validateReading,
    restoreEntries,
    buildBackupPayload,
    parseBackupPayload,
    computeDaySummary,
    compute14DaySummary
  };
}

let draft = { sys: '', dia: '', pulse: '' };
function hasUnsavedInput() {
  return Boolean(draft.sys || draft.dia || draft.pulse);
}

if (typeof document !== 'undefined') {
  const el = id => document.getElementById(id);
  const language = el('language');
  const dialog = document.querySelector('dialog');
  const storageKey = STORAGE_KEY + (location.protocol === 'file:' ? ':' + location.pathname : '');

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(PREF_KEY)); } catch {}

  el('version').textContent = RELEASE + ' · Beta';
  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

  let entries = [];
  try {
    entries = restoreEntries(localStorage.getItem(storageKey));
  } catch {
    entries = [];
  }

  let activeMode = 'record';
  let activePeriod = defaultPeriod(new Date());
  let lastActiveDate = localDateKey(new Date());
  let periodManual = false;
  let activeField = 'sys';
  let isTyping = false;
  let activeRangeDays = 14;
  let lastSavedId = null;
  let lastDeletedEntry = null;
  let manageMode = false;
  let statusMessage = '';
  let exportTimer = null;
  let backupTimer = null;
  let toastTimer = null;
  let toastUndoHandler = null;

  // Keep a short-lived revision marker while other tabs receive the storage
  // event. An out-of-date tab must never overwrite a more recent revision.
  function serialized(key, action) {
    if (!navigator.locks?.request) return Promise.resolve().then(action);
    const marker = key + ':saved:';
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    return navigator.locks.request(key, async () => {
      const { held } = await navigator.locks.query();
      const latest = Math.max(0, ...held.filter(l => l.name.startsWith(marker))
        .map(l => Number(l.name.slice(marker.length))));
      if (latest) {
        for (let i = 0; i < 10; i++) {
          let current;
          try { current = JSON.parse(localStorage.getItem(key)); }
          catch { return null; }
          if (current?.revision >= latest) break;
          if (i === 9) return null;
          await delay(10);
        }
      }
      const result = action();
      if (result) {
        await new Promise(resolve => {
          navigator.locks.request(marker + result.revision, {mode:'shared'}, () => {
            resolve();
            return delay(1000);
          }).catch(resolve);
        });
      }
      return result;
    });
  }

  // Re-read inside the lock. Never replace another tab's log with our view.
  let writing = false;
  async function persistEntries(update) {
    if (writing) return false;
    writing = true;
    try {
      const saved = await serialized(storageKey, () => {
        const raw = localStorage.getItem(storageKey);
        const parsed = raw === null ? [] : JSON.parse(raw);
        const rows = Array.isArray(parsed) ? parsed : parsed.entries;
        const latest = restoreEntries(parsed);
        if (!Array.isArray(rows) || rows.length !== latest.length) return null;
        const next = update(latest);
        if (!next) return null;
        const revision = (Number.isSafeInteger(parsed.revision) ? parsed.revision : 0) + 1;
        localStorage.setItem(storageKey, JSON.stringify({ schemaVersion: SCHEMA_VERSION, revision, entries: next }));
        return { revision, next };
      });
      if (saved) {
        entries = saved.next;
        return true;
      }
    } catch {
      // A failed write must leave the draft and undo state intact.
    } finally {
      writing = false;
    }
    statusMessage = currentDict().writeConflict;
    showToast(statusMessage);
    return false;
  }

  function insertReading(item) {
    return persistEntries(rows => rows.some(e => e.id === item.id)
      ? null : [item, ...rows].sort((a, b) => b.ts - a.ts));
  }

  function removeReading(item) {
    return persistEntries(rows => {
      const index = rows.findIndex(e => JSON.stringify(e) === JSON.stringify(item));
      if (index < 0) return null;
      rows.splice(index, 1);
      return rows;
    });
  }

  function currentDict() {
    return messages[document.documentElement.lang] || messages.en;
  }

  function formatTemplate(tpl, vars) {
    let out = String(tpl || '');
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll('{' + k + '}', String(v));
    }
    return out;
  }

  function formatClock(date = new Date()) {
    const lang = document.documentElement.lang || 'en';
    try {
      return new Intl.DateTimeFormat(lang, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(date);
    } catch {
      return localDateKey(date) + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    }
  }

  function formatShortDate(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const lang = document.documentElement.lang || 'en';
    try {
      return new Intl.DateTimeFormat(lang, { month: 'numeric', day: 'numeric', weekday: 'short' }).format(dt);
    } catch {
      return `${m}/${d}`;
    }
  }

  function formatTimeOnly(ts) {
    const lang = document.documentElement.lang || 'en';
    try {
      return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch {
      const d = new Date(ts);
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
  }

  function updateClock() {
    const clock = el('recordClock');
    if (clock) clock.textContent = formatClock(new Date());
  }

  function renderSlots() {
    const fields = [
      { key: 'sys', row: 'slotRowSys', btn: 'slotSys', out: 'valSys' },
      { key: 'dia', row: 'slotRowDia', btn: 'slotDia', out: 'valDia' },
      { key: 'pulse', row: 'slotRowPulse', btn: 'slotPulse', out: 'valPulse' }
    ];
    for (const f of fields) {
      const isFocused = activeField === f.key;
      el(f.row).classList.toggle('is-active', isFocused);
      el(f.btn).setAttribute('aria-pressed', String(isFocused));
      const val = draft[f.key];
      const outEl = el(f.out);
      outEl.textContent = val || '---';
      outEl.classList.toggle('is-empty', !val);
    }
  }

  function renderGuardAndSave() {
    const t = currentDict();
    const check = validateReading(draft, { typingField: isTyping ? activeField : null });
    const notice = el('guardNotice');
    const guardText = el('guardText');
    const swapBtn = el('swapBtn');
    const saveBtn = el('saveBtn');

    if (check.messageKey && t[check.messageKey]) {
      notice.hidden = false;
      guardText.textContent = t[check.messageKey];
    } else {
      notice.hidden = true;
      guardText.textContent = '';
    }
    swapBtn.hidden = !check.swappedSuggestion;
    saveBtn.disabled = !check.canSave;
  }

  function renderTodayStrip() {
    const t = currentDict();
    const today = localDateKey(new Date());
    const todayRows = entries.filter(e => e.date === today);
    const amLatest = todayRows.find(e => e.period === 'am');
    const pmLatest = todayRows.find(e => e.period === 'pm');
    const fmt = row => row ? `${row.sys}/${row.dia}` : t.notLogged;
    const summaryEl = el('todaySummary');
    if (statusMessage) {
      summaryEl.textContent = statusMessage;
    } else {
      summaryEl.textContent = formatTemplate(t.todaySummary, {
        am: fmt(amLatest),
        pm: fmt(pmLatest)
      });
    }
    el('undoSaveBtn').hidden = !lastSavedId || !entries.some(e => e.id === lastSavedId);
  }

  function renderDoctorCell(cell, items, t) {
    if (!items.length) {
      const dash = document.createElement('span');
      dash.className = 'cell-dash';
      dash.textContent = '—';
      cell.append(dash);
      return;
    }
    for (const item of items) {
      const wrap = document.createElement('div');
      wrap.className = 'reading-item';

      const bp = document.createElement('div');
      bp.className = 'reading-bp';
      bp.dir = 'ltr';
      bp.textContent = `${item.sys}/${item.dia}`;
      wrap.append(bp);

      const meta = document.createElement('div');
      meta.className = 'reading-meta';
      const bits = [formatTimeOnly(item.ts)];
      if (item.pulse !== null) bits.push(`${item.pulse} ${t.bpmUnit}`);
      const metaText = document.createElement('span');
      metaText.textContent = bits.join(' · ');
      meta.append(metaText);

      if (item.sys >= 140 || item.dia >= 90) {
        const pill = document.createElement('span');
        pill.className = 'elevated-pill';
        pill.textContent = t.elevatedTag;
        meta.append(pill);
      }
      wrap.append(meta);

      if (manageMode) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'del-entry-btn';
        delBtn.textContent = t.deleteBtn;
        delBtn.onclick = async () => {
          const removed = item;
          if (!await removeReading(item)) return;
          if (lastSavedId === item.id) lastSavedId = null;
          lastDeletedEntry = removed;
          setExportStatus(t.deletedToast);
          showToast(t.deletedToast, async () => {
            if (!lastDeletedEntry || !await insertReading(lastDeletedEntry)) return;

            lastDeletedEntry = null;
            showToast(currentDict().restoredToast);
            renderAll();
          });
          renderAll();
        };
        wrap.append(delBtn);
      }
      cell.append(wrap);
    }
  }

  function renderDoctorView() {
    const t = currentDict();
    const is30 = activeRangeDays === 30;
    const summary = computeDaySummary(entries, activeRangeDays, new Date());

    el('doctorTitle').textContent = is30 ? t.doctorTitle30 : t.doctorTitle;
    el('avgAmTitle').textContent = is30 ? t.avgAmTitle30 : t.avgAmTitle;
    el('avgPmTitle').textContent = is30 ? t.avgPmTitle30 : t.avgPmTitle;
    el('doctorSpan').textContent = formatTemplate(is30 ? t.daysSpan30 : t.daysSpan, { n: summary.totalCount });

    el('range14Btn').classList.toggle('is-active', !is30);
    el('range14Btn').setAttribute('aria-pressed', String(!is30));
    el('range30Btn').classList.toggle('is-active', is30);
    el('range30Btn').setAttribute('aria-pressed', String(is30));

    const manageBtn = el('toggleManageBtn');
    manageBtn.classList.toggle('is-active', manageMode);
    manageBtn.textContent = manageMode ? t.manageDoneBtn : t.manageBtn;

    const renderAvg = (bpId, subId, avg) => {
      const bpEl = el(bpId);
      const subEl = el(subId);
      if (avg.count === 0) {
        bpEl.innerHTML = '-- / -- <small>mmHg</small>';
        subEl.textContent = t.notLogged;
        return;
      }
      bpEl.textContent = `${avg.sys} / ${avg.dia} `;
      const unit = document.createElement('small');
      unit.textContent = 'mmHg';
      bpEl.append(unit);
      const parts = [formatTemplate(t.countUnit, { n: avg.count })];
      if (avg.pulse !== null) parts.push(`${t.pulseLabel} ${avg.pulse} ${t.bpmUnit}`);
      subEl.textContent = parts.join(' · ');
    };
    renderAvg('avgAmBp', 'avgAmSub', summary.amAvg);
    renderAvg('avgPmBp', 'avgPmSub', summary.pmAvg);

    const tbody = el('doctorRows');
    tbody.replaceChildren();
    const emptyMsg = el('emptyTableMsg');
    emptyMsg.textContent = is30 ? t.emptyTable30 : t.emptyTable;

    if (summary.totalCount === 0) {
      emptyMsg.hidden = false;
      return;
    }
    emptyMsg.hidden = true;

    for (const day of summary.days) {
      if (!day.amEntries.length && !day.pmEntries.length) continue;
      const tr = document.createElement('tr');
      const tdDate = document.createElement('td');
      tdDate.className = 'date-cell';
      tdDate.textContent = formatShortDate(day.date);

      const tdAm = document.createElement('td');
      renderDoctorCell(tdAm, day.amEntries, t);

      const tdPm = document.createElement('td');
      renderDoctorCell(tdPm, day.pmEntries, t);

      tr.append(tdDate, tdAm, tdPm);
      tbody.append(tr);
    }
  }

  function renderPeriod() {
    el('periodAm').classList.toggle('is-active', activePeriod === 'am');
    el('periodAm').setAttribute('aria-pressed', String(activePeriod === 'am'));
    el('periodPm').classList.toggle('is-active', activePeriod === 'pm');
    el('periodPm').setAttribute('aria-pressed', String(activePeriod === 'pm'));
  }

  function renderMode() {
    const isRecord = activeMode === 'record';
    el('tabRecord').classList.toggle('is-active', isRecord);
    el('tabRecord').setAttribute('aria-selected', String(isRecord));
    el('tabDoctor').classList.toggle('is-active', !isRecord);
    el('tabDoctor').setAttribute('aria-selected', String(!isRecord));
    el('recordView').hidden = !isRecord;
    el('doctorView').hidden = isRecord;
  }

  function renderAll() {
    renderMode();
    renderPeriod();
    updateClock();
    renderSlots();
    renderGuardAndSave();
    renderTodayStrip();
    if (activeMode === 'doctor') renderDoctorView();
  }

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    toastUndoHandler = null;
    const toast = el('appToast');
    if (!toast) return;
    try {
      if (typeof toast.hidePopover === 'function' && toast.matches(':popover-open')) {
        toast.hidePopover();
      }
    } catch {}
    toast.hidden = true;
  }

  function showToast(msg, undoFn = null) {
    const toast = el('appToast');
    if (!toast || !msg) return;
    clearTimeout(toastTimer);
    toastUndoHandler = typeof undoFn === 'function' ? undoFn : null;
    el('toastText').textContent = msg;
    const undoBtn = el('toastUndoBtn');
    undoBtn.hidden = !toastUndoHandler;
    undoBtn.textContent = currentDict().undoDeleteBtn;
    toast.hidden = false;
    try {
      if (typeof toast.showPopover === 'function') {
        if (!toast.matches(':popover-open')) toast.showPopover();
      }
    } catch {}
    toastTimer = setTimeout(hideToast, toastUndoHandler ? 6500 : 4000);
  }

  function setExportStatus(msg) {
    clearTimeout(exportTimer);
    const node = el('exportStatus');
    if (!node) return;
    node.textContent = msg;
    if (msg) {
      exportTimer = setTimeout(() => {
        node.textContent = '';
      }, 4500);
    }
  }

  function setBackupStatus(msg) {
    clearTimeout(backupTimer);
    const node = el('backupStatus');
    if (node) {
      node.textContent = msg;
      if (msg) {
        backupTimer = setTimeout(() => {
          node.textContent = '';
        }, 5000);
      }
    }
    if (msg) showToast(msg);
  }

  function triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', filename);
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
  }

  async function export14DayPng() {
    const t = currentDict();
    const is30 = activeRangeDays === 30;
    const summary = computeDaySummary(entries, activeRangeDays, new Date());
    const activeRows = summary.days.filter(d => d.amEntries.length || d.pmEntries.length);
    const rowCount = Math.max(1, activeRows.length);

    const width = 1080;
    const headerH = 260;
    const tableHeadH = 62;
    const rowH = 88;
    const footerH = 92;
    const height = headerH + tableHeadH + rowCount * rowH + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setExportStatus(t.pngFailed);
      return;
    }

    ctx.fillStyle = '#fffefb';
    ctx.fillRect(0, 0, width, height);

    const pad = 48;
    const headerTitle = is30 ? t.pngHeaderTitle30 : t.pngHeaderTitle;
    ctx.fillStyle = '#1c2620';
    ctx.font = 'bold 38px system-ui, sans-serif';
    ctx.fillText(headerTitle, pad, 72, width - pad * 2);

    ctx.fillStyle = '#4e5b53';
    ctx.font = '600 24px system-ui, sans-serif';
    const spanText = formatTemplate(is30 ? t.daysSpan30 : t.daysSpan, { n: summary.totalCount });
    ctx.fillText(spanText + ' · ' + localDateKey(new Date()), pad, 114, width - pad * 2);

    // AM & PM Average Boxes
    const boxY = 140;
    const boxW = (width - pad * 2 - 24) / 2;
    const boxH = 96;
    const drawAvgBox = (x, label, avg) => {
      ctx.fillStyle = '#f6f4ee';
      ctx.strokeStyle = '#d8d4c8';
      ctx.lineWidth = 2;
      ctx.fillRect(x, boxY, boxW, boxH);
      ctx.strokeRect(x, boxY, boxW, boxH);

      ctx.fillStyle = '#4e5b53';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillText(label, x + 20, boxY + 34, boxW - 40);

      ctx.fillStyle = '#1c2620';
      ctx.font = 'bold 34px monospace';
      const bpStr = avg.count ? `${avg.sys} / ${avg.dia} mmHg` : '-- / -- mmHg';
      ctx.fillText(bpStr, x + 20, boxY + 78, 270);

      if (avg.count) {
        ctx.save();
        ctx.fillStyle = '#4e5b53';
        ctx.font = '600 20px system-ui, sans-serif';
        ctx.textAlign = 'right';
        const sub = formatTemplate(t.countUnit, { n: avg.count }) + (avg.pulse !== null ? ` · ${avg.pulse}` : '');
        ctx.fillText(sub, x + boxW - 18, boxY + 76, Math.max(80, boxW - 306));
        ctx.restore();
      }
    };
    drawAvgBox(pad, t.pngAvgAm, summary.amAvg);
    drawAvgBox(pad + boxW + 24, t.pngAvgPm, summary.pmAvg);

    // Table header
    const col1 = pad;
    const col2 = 280;
    const col3 = 660;
    let y = headerH;
    ctx.fillStyle = '#ece9df';
    ctx.fillRect(pad, y, width - pad * 2, tableHeadH);
    ctx.fillStyle = '#1c2620';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(t.colDate, col1 + 16, y + 40, col2 - col1 - 24);
    ctx.fillText(t.colAm, col2 + 16, y + 40, col3 - col2 - 24);
    ctx.fillText(t.colPm, col3 + 16, y + 40, width - pad - col3 - 24);
    y += tableHeadH;

    if (!activeRows.length) {
      ctx.fillStyle = '#4e5b53';
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText(is30 ? t.emptyTable30 : t.emptyTable, col1 + 16, y + 54, width - pad * 2 - 32);
    } else {
      for (const day of activeRows) {
        ctx.strokeStyle = '#d8d4c8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pad, y + rowH);
        ctx.lineTo(width - pad, y + rowH);
        ctx.stroke();

        ctx.fillStyle = '#1c2620';
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.fillText(formatShortDate(day.date), col1 + 16, y + 52, col2 - col1 - 24);

        const drawCellText = (x, maxW, list) => {
          if (!list.length) {
            ctx.fillStyle = '#8b938d';
            ctx.font = '600 26px monospace';
            ctx.fillText('—', x + 16, y + 52);
            return;
          }
          const top = list[0];
          const isHigh = top.sys >= 140 || top.dia >= 90;
          ctx.fillStyle = isHigh ? '#573e14' : '#1c2620';
          ctx.font = 'bold 30px monospace';
          ctx.fillText(`${top.sys}/${top.dia}` + (isHigh ? ' *' : ''), x + 16, y + 44, maxW);

          ctx.fillStyle = '#4e5b53';
          ctx.font = '600 20px system-ui, sans-serif';
          const meta = [formatTimeOnly(top.ts)];
          if (top.pulse !== null) meta.push(`${top.pulse} ${t.bpmUnit}`);
          if (list.length > 1) meta.push(`(+${list.length - 1})`);
          ctx.fillText(meta.join(' · '), x + 16, y + 73, maxW);
        };
        drawCellText(col2, col3 - col2 - 24, day.amEntries);
        drawCellText(col3, width - pad - col3 - 24, day.pmEntries);
        y += rowH;
      }
    }

    ctx.fillStyle = '#4e5b53';
    ctx.font = '500 20px system-ui, sans-serif';
    ctx.fillText(t.pngFooter, pad, height - 34, width - pad * 2);

    const filename = `bp-logbook-${activeRangeDays}days-${localDateKey(new Date())}.png`;
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (blob && typeof File !== 'undefined' && navigator.share && navigator.canShare) {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title: headerTitle });
            setExportStatus(t.pngShared);
            showToast(t.pngShared);
            return;
          } catch (err) {
            if (err && err.name === 'AbortError') return;
          }
        }
      }
      const dataUrl = canvas.toDataURL('image/png');
      triggerDownload(dataUrl, filename);
      setExportStatus(t.pngSuccess);
      showToast(t.pngSuccess);
    } catch {
      setExportStatus(t.pngFailed);
      showToast(t.pngFailed);
    }
  }

  function exportJsonBackup() {
    const t = currentDict();
    const payload = buildBackupPayload(entries, new Date());
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `bp-logbook-backup-${localDateKey(new Date())}.json`);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setBackupStatus(t.jsonExported);
  }

  function pushDigit(d) {
    statusMessage = '';
    const cur = draft[activeField];
    if (cur.length >= 3) return;
    const next = cur === '0' ? d : cur + d;
    draft[activeField] = next;
    isTyping = true;
    if (next.length === 3) {
      isTyping = false;
      if (activeField === 'sys') activeField = 'dia';
      else if (activeField === 'dia') activeField = 'pulse';
    }
    renderSlots();
    renderGuardAndSave();
    renderTodayStrip();
  }

  function backspaceField() {
    statusMessage = '';
    const cur = draft[activeField];
    if (cur.length > 0) {
      draft[activeField] = cur.slice(0, -1);
      isTyping = draft[activeField].length > 0;
    } else if (activeField === 'pulse') {
      activeField = 'dia';
      isTyping = false;
    } else if (activeField === 'dia') {
      activeField = 'sys';
      isTyping = false;
    }
    renderSlots();
    renderGuardAndSave();
    renderTodayStrip();
  }

  function nextField() {
    isTyping = false;
    if (activeField === 'sys') activeField = 'dia';
    else if (activeField === 'dia') activeField = 'pulse';
    else activeField = 'sys';
    renderSlots();
    renderGuardAndSave();
  }

  function prevField() {
    isTyping = false;
    if (activeField === 'pulse') activeField = 'dia';
    else if (activeField === 'dia') activeField = 'sys';
    else activeField = 'pulse';
    renderSlots();
    renderGuardAndSave();
  }

  async function saveCurrentReading() {
    isTyping = false;
    const check = validateReading(draft);
    if (!check.canSave) {
      renderGuardAndSave();
      return;
    }
    const now = new Date();
    const entry = {
      id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
      ts: now.getTime(),
      date: localDateKey(now),
      period: activePeriod,
      sys: Number(draft.sys),
      dia: Number(draft.dia),
      pulse: draft.pulse ? Number(draft.pulse) : null
    };
    const input = JSON.stringify(draft);
    if (!await insertReading(entry)) return;
    lastSavedId = entry.id;
    if (JSON.stringify(draft) === input) {
      draft = { sys: '', dia: '', pulse: '' };
      activeField = 'sys';
    }

    statusMessage = currentDict().savedToast;
    showToast(statusMessage);
    renderAll();
  }

  function translate() {
    const code = choice || detectLanguage(navigator.languages, navigator.language);
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appTitle || 'BP Logbook';
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', document.title);
    const appNameMeta = document.querySelector('meta[name="application-name"]');
    if (appNameMeta) appNameMeta.setAttribute('content', document.title);
    language.options[0].textContent = t.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      el(id).setAttribute('aria-label', t[id]);
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key] !== undefined) node.textContent = t[key];
    }
    renderAll();
  }

  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(PREF_KEY, choice);
      else localStorage.removeItem(PREF_KEY);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  el('help').onclick = () => dialog.showModal();
  el('tabRecord').onclick = () => { activeMode = 'record'; renderAll(); };
  el('tabDoctor').onclick = () => { activeMode = 'doctor'; manageMode = false; renderAll(); };
  el('periodAm').onclick = () => { activePeriod = 'am'; periodManual = true; renderPeriod(); };
  el('periodPm').onclick = () => { activePeriod = 'pm'; periodManual = true; renderPeriod(); };

  el('slotSys').onclick = () => { activeField = 'sys'; isTyping = false; renderSlots(); renderGuardAndSave(); };
  el('slotDia').onclick = () => { activeField = 'dia'; isTyping = false; renderSlots(); renderGuardAndSave(); };
  el('slotPulse').onclick = () => { activeField = 'pulse'; isTyping = false; renderSlots(); renderGuardAndSave(); };

  for (const btn of document.querySelectorAll('.key-btn[data-digit]')) {
    btn.onclick = () => pushDigit(btn.dataset.digit);
  }
  el('keyBack').onclick = backspaceField;
  el('keyNext').onclick = nextField;

  el('swapBtn').onclick = () => {
    isTyping = false;
    const check = validateReading(draft);
    if (!check.swappedSuggestion) return;
    draft.sys = String(check.swappedSuggestion.sys);
    draft.dia = String(check.swappedSuggestion.dia);
    renderSlots();
    renderGuardAndSave();
  };

  el('saveBtn').onclick = saveCurrentReading;

  el('undoSaveBtn').onclick = async () => {
    if (!lastSavedId) return;
    if (!await removeReading(entries.find(e => e.id === lastSavedId))) return;
    lastSavedId = null;

    statusMessage = currentDict().undoneToast;
    showToast(statusMessage);
    renderAll();
  };

  el('toastUndoBtn').onclick = () => {
    const fn = toastUndoHandler;
    hideToast();
    if (fn) fn();
  };

  el('range14Btn').onclick = () => { activeRangeDays = 14; renderDoctorView(); };
  el('range30Btn').onclick = () => { activeRangeDays = 30; renderDoctorView(); };

  el('toggleManageBtn').onclick = () => {
    manageMode = !manageMode;
    renderDoctorView();
  };

  el('exportPngBtn').onclick = export14DayPng;
  el('exportJsonBtn').onclick = exportJsonBackup;
  el('importJsonBtn').onclick = () => el('importFile').click();
  el('importFile').onchange = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const t = currentDict();
    try {
      const text = await file.text();
      let res = parseBackupPayload(text, entries);
      if (!res.ok) {
        setBackupStatus(t.jsonInvalid);
      } else {
        if (!await persistEntries(rows => {
          res = parseBackupPayload(text, rows);
          return res.ok ? res.entries : null;
        })) {
          setBackupStatus(t.writeConflict);
          return;
        }
        setBackupStatus(formatTemplate(t.jsonImported, { added: res.added, skipped: res.skipped }));
        renderAll();
      }
    } catch {
      setBackupStatus(t.jsonInvalid);
    } finally {
      el('importFile').value = '';
    }
  };

  window.addEventListener('keydown', event => {
    if (dialog.open) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName || '')) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '?' && !event.repeat) {
      event.preventDefault();
      dialog.showModal();
      return;
    }
    if (activeMode !== 'record') return;
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      pushDigit(event.key);
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      backspaceField();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      nextField();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      prevField();
    } else if (event.key === 'Enter' && !event.repeat && !el('saveBtn').disabled) {
      event.preventDefault();
      saveCurrentReading();
    }
  });

  function syncPeriodOnWake() {
    const now = new Date();
    const todayKey = localDateKey(now);
    const freshPeriod = defaultPeriod(now);
    if (todayKey !== lastActiveDate) {
      lastActiveDate = todayKey;
      periodManual = false;
      activePeriod = freshPeriod;
      renderPeriod();
      renderTodayStrip();
      if (activeMode === 'doctor') renderDoctorView();
    } else if (!periodManual && freshPeriod !== activePeriod) {
      activePeriod = freshPeriod;
      renderPeriod();
    }
  }

  let clockTimer = setInterval(updateClock, 30000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearInterval(clockTimer);
      clockTimer = null;
    } else {
      updateClock();
      syncPeriodOnWake();
      if (!clockTimer) clockTimer = setInterval(updateClock, 30000);
    }
  });

  translate();
}

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
