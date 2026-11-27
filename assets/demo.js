/*
 * VolunteerFlow DEMO backend. Runs only when a page is opened with ?demo=1.
 * It imitates the real Apps Script API in this browser (localStorage), so
 * visitors can try every page. Nothing leaves the browser and no email is sent.
 */
(function () {
  const KEY = 'vf_demo_v2';
  const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const iso = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const dayOff = (n) => iso(new Date(Date.now() + n * 86400000));
  const at = (dayIso, hhmm) => { const p = hhmm.split(':'); const d = new Date(dayIso + 'T00:00:00'); d.setHours(+p[0], +p[1], 0, 0); return d.toISOString(); };
  const rid = (p) => p + Math.random().toString(36).slice(2, 12);
  const lc = (s) => String(s || '').trim().toLowerCase();
  const round2 = (n) => Math.round(n * 100) / 100;
  const label = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const STALE = 'This list is out of date. Refresh and try again.';
  const DEF = { autoConfirm: false, hoursLimit: null, signupOpen: true, stationAddShift: true, stationAddPeople: true, collectPhone: false };

  function seed() {
    const Y = dayOff(-1), T = dayOff(0), M = dayOff(1);
    const ev = {
      id: 'demo', status: 'Live', name: 'Riverside Robotics Fest', org: 'Riverside High Robotics Club', tz: TZ,
      location: 'Riverside High School Gym', description: 'Three days of robot matches, workshops and a community science fair. Help us run check-in, the pit area and the snack table.',
      contactEmail: 'coach@riverside-robotics.org', days: [Y, T, M],
      slots: [{ id: 's1', label: 'Morning', start: '08:00', end: '12:00', capacity: 6 }, { id: 's2', label: 'Afternoon', start: '12:00', end: '16:00', capacity: 6 }, { id: 's3', label: 'Teardown', start: '16:00', end: '18:00', capacity: 4 }],
      questions: [{ id: 'q1', label: 'T-shirt size', required: true }, { id: 'q2', label: 'Anything we should know?', required: false }],
      settings: Object.assign({}, DEF, { hoursLimit: 5 }), station: 'demo', org_pass: 'demo-organizer'
    };
    const P = (id, name, email, code) => ({ id: id, eventId: 'demo', name: name, email: email, phone: '', code: code || '', answers: { q1: 'M' }, created: new Date(Date.now() - 5 * 86400000).toISOString() });
    const S = (pid, day, slot, status, inT, outT, hours, emailed, source) => ({ id: rid('s'), eventId: 'demo', personId: pid, day: day, slot: slot, status: status, checkIn: inT || null, checkOut: outT || null, hours: hours == null ? null : hours, hoursEmailed: !!emailed, source: source || 'signup', note: '' });
    const now = Date.now(), ago = (h) => new Date(now - h * 3600000).toISOString();
    const people = [
      P('p_ada', 'Ada Lovelace', 'ada@example.org', 'V4821'), P('p_marcus', 'Marcus Chen', 'marcus@example.org', 'V3307'),
      P('p_priya', 'Priya Patel', 'priya@example.org'), P('p_jordan', 'Jordan Kim', 'jordan@example.org'),
      P('p_sofia', 'Sofia Garcia', 'sofia@example.org', 'V5190'), P('p_liam', "Liam O'Brien", 'liam@example.org', 'V6642'),
      P('p_noah', 'Noah Williams', 'noah@example.org', 'V7015'), P('p_emma', 'Emma Johnson', 'emma@example.org')
    ];
    const shifts = [
      S('p_ada', Y, 's1', 'Confirmed', at(Y, '08:02'), at(Y, '11:32'), 3.5, true),
      S('p_ada', T, 's1', 'Confirmed'), S('p_ada', M, 's2', 'Confirmed'),
      S('p_marcus', Y, 's2', 'Confirmed', at(Y, '12:05'), at(Y, '16:11'), 4.1),
      S('p_marcus', T, 's2', 'Confirmed', ago(1.2)),
      S('p_priya', T, 's1', 'Requested'), S('p_priya', M, 's1', 'Requested'),
      S('p_jordan', T, 's2', 'Requested'), S('p_emma', M, 's2', 'Requested'),
      S('p_sofia', M, 's1', 'Confirmed'),
      S('p_liam', Y, 's1', 'Confirmed', at(Y, '08:10'), at(Y, '12:08'), 3.97),
      S('p_noah', T, 's1', 'Confirmed', ago(2.1))
    ];
    return { events: { demo: ev }, people: people, shifts: shifts, requests: [], outbox: [] };
  }

  let db;
  function load() { try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; } if (!db || !db.events) { db = seed(); save(); } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* private mode: keep in memory */ } }
  load();

  function mail(to, subject, body) {
    db.outbox.push({ at: new Date().toISOString(), to: to, subject: subject, body: body });
    if (window.VF && window.VF.toast) window.VF.toast('Demo email to ' + to, subject);
  }

  const slotLabel = (ev, id) => (ev.slots.find(s => s.id === id) || { label: id }).label;
  const shiftLabel = (ev, s) => label(s.day) + ' · ' + slotLabel(ev, s.slot);
  const live = (s) => s.status === 'Requested' || s.status === 'Confirmed';
  const evShifts = (ev) => db.shifts.filter(s => s.eventId === ev.id);
  const evPeople = (ev) => db.people.filter(p => p.eventId === ev.id);
  const today = (ev) => new Intl.DateTimeFormat('en-CA', { timeZone: ev.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const shiftOut = (ev, s) => Object.assign({}, s, { dayLabel: label(s.day), slotLabel: slotLabel(ev, s.slot) });

  function publicInfo(ev) {
    const taken = {};
    evShifts(ev).forEach(s => { if (live(s)) { const k = s.day + '|' + s.slot; taken[k] = (taken[k] || 0) + 1; } });
    return {
      id: ev.id, name: ev.name, org: ev.org, location: ev.location, description: ev.description, tz: ev.tz, days: ev.days,
      slots: ev.slots.map(s => { const left = {}; if (s.capacity) ev.days.forEach(d => { left[d] = Math.max(0, s.capacity - (taken[d + '|' + s.id] || 0)); }); return Object.assign({}, s, { left: s.capacity ? left : null }); }),
      questions: ev.questions, signupOpen: ev.settings.signupOpen, collectPhone: ev.settings.collectPhone, autoConfirm: ev.settings.autoConfirm
    };
  }

  function ensureCode(ev, p) {
    if (p.code) return p.code;
    const used = new Set(evPeople(ev).map(x => x.code));
    let c; do { c = 'V' + (1000 + Math.floor(Math.random() * 9000)); } while (used.has(c));
    p.code = c; return c;
  }
  function confirmedMail(ev, p, code, labels) {
    mail(p.email, 'Your check-in code for ' + ev.name, 'Hi ' + p.name + ", you're confirmed for:\n" + labels.map(l => '  - ' + l).join('\n') + '\n\nYour check-in code is ' + code + '. Use it every day you volunteer.');
  }

  function cleanPicks(ev, picks) {
    if (!Array.isArray(picks)) return null;
    const out = [];
    for (const p of picks) {
      if (!ev.days.includes(p.day) || !ev.slots.some(s => s.id === p.slot)) return null;
      if (!out.some(o => o.day === p.day && o.slot === p.slot)) out.push({ day: p.day, slot: p.slot });
    }
    return out;
  }

  function addShifts(ev, p, picks, status, source) {
    const added = [], already = [], full = [];
    picks.forEach(pk => {
      const lab = { day: pk.day, slot: pk.slot, label: label(pk.day) + ' · ' + slotLabel(ev, pk.slot) };
      if (evShifts(ev).some(s => s.personId === p.id && live(s) && s.day === pk.day && s.slot === pk.slot)) { already.push(lab); return; }
      const slot = ev.slots.find(s => s.id === pk.slot);
      if (source === 'signup' && slot.capacity && evShifts(ev).filter(s => live(s) && s.day === pk.day && s.slot === pk.slot).length >= slot.capacity) { full.push(lab); return; }
      db.shifts.push({ id: rid('s'), eventId: ev.id, personId: p.id, day: pk.day, slot: pk.slot, status: status, checkIn: null, checkOut: null, hours: null, hoursEmailed: false, source: source, note: '' });
      added.push(lab);
    });
    return { added: added, already: already, full: full };
  }

  function finish(ev, s, out) {
    const inT = new Date(s.checkIn);
    let h = round2((out - inT) / 3600000), capped = false;
    if (ev.settings.hoursLimit && h > ev.settings.hoursLimit) { h = ev.settings.hoursLimit; out = new Date(inT.getTime() + h * 3600000); capped = true; }
    s.checkOut = out.toISOString(); s.hours = Math.max(0, h);
    if (capped) s.note = 'Capped at the ' + ev.settings.hoursLimit + '-hour limit.';
    return { hours: s.hours, capped: capped };
  }

  function stationView(ev, p) {
    const mine = evShifts(ev).filter(s => s.personId === p.id && s.status === 'Confirmed').sort((a, b) => (a.day + a.slot) < (b.day + b.slot) ? -1 : 1);
    const t = today(ev);
    return { ok: true, person: { name: p.name, code: p.code }, shifts: mine.map(s => shiftOut(ev, s)), today: t, todayLabel: label(t), todayIsEventDay: ev.days.includes(t),
      slots: ev.slots.map(s => ({ id: s.id, label: s.label })), canAddShift: ev.settings.stationAddShift && ev.days.includes(t) };
  }
  const byCode = (ev, c) => evPeople(ev).find(p => p.code && p.code.toUpperCase() === String(c || '').trim().toUpperCase());

  function station(ev, a, b) {
    if (a === 'auth') { const t = today(ev); return { ok: true, event: { id: ev.id, name: ev.name, org: ev.org, tz: ev.tz }, today: t, todayLabel: label(t), todayIsEventDay: ev.days.includes(t), canAddPeople: ev.settings.stationAddPeople !== false && ev.days.includes(t), slots: ev.slots.map(s => ({ id: s.id, label: s.label })) }; }
    if (a === 'addVolunteer') {
      if (ev.settings.stationAddPeople === false) return { ok: false, message: 'Adding volunteers at the station is turned off for this event.' };
      const t = today(ev); if (!ev.days.includes(t)) return { ok: false, message: "Today isn't one of this event's days." };
      const v = b.volunteer || {};
      if (!String(v.name || '').trim()) return { ok: false, field: 'name', message: 'Add their name.' };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email || '').trim())) return { ok: false, field: 'email', message: 'Add a valid email. Their code and hours are sent there.' };
      const slot = ev.slots.find(s => s.id === b.slot); if (!slot) return { ok: false, field: 'slot', message: "Choose today's time slot." };
      let p = evPeople(ev).find(x => lc(x.email) === lc(v.email)); const existed = !!p;
      if (!p) { p = { id: rid('p'), eventId: ev.id, name: v.name.trim(), email: v.email.trim(), phone: '', code: '', answers: {}, created: new Date().toISOString() }; db.people.push(p); }
      const mine = evShifts(ev).find(s => s.personId === p.id && s.day === t && s.slot === slot.id && live(s));
      if (mine) mine.status = 'Confirmed'; else db.shifts.push({ id: rid('s'), eventId: ev.id, personId: p.id, day: t, slot: slot.id, status: 'Confirmed', checkIn: null, checkOut: null, hours: null, hoursEmailed: false, source: 'station', note: '' });
      const code = ensureCode(ev, p); confirmedMail(ev, p, code, [label(t) + ' · ' + slot.label]); save();
      const vw = stationView(ev, p); vw.existed = existed; vw.message = (existed ? 'They were already signed up, so today was added to their record. ' : 'Added ' + p.name + '. ') + 'Their code is ' + code + ' (also emailed).'; return vw;
    }
    if (a === 'search') {
      const q = lc(b.query); if (!q) return { ok: true, results: [] };
      return { ok: true, results: evPeople(ev).filter(p => p.code && lc(p.name).includes(q) && evShifts(ev).some(s => s.personId === p.id && s.status === 'Confirmed')).slice(0, 8).map(p => {
        const list = evShifts(ev).filter(s => s.personId === p.id && s.status === 'Confirmed');
        const act = list.find(s => s.checkIn && !s.checkOut), td = list.filter(s => s.day === today(ev));
        return { code: p.code, name: p.name, onShift: !!act, summary: act ? 'On shift: ' + slotLabel(ev, act.slot) : td.length ? 'Today: ' + td.map(s => slotLabel(ev, s.slot)).join(', ') : list.length + (list.length === 1 ? ' shift' : ' shifts') + ', none today' };
      }) };
    }
    const p = byCode(ev, b.code);
    if (!p) return { ok: false, message: 'Code not found. Double-check and try again.' };
    if (a === 'lookup') { const v = stationView(ev, p); return v.shifts.length ? v : { ok: false, message: 'This volunteer has no confirmed shifts yet. Check with the organizer.' }; }
    if (a === 'addShift') {
      if (!ev.settings.stationAddShift) return { ok: false, message: 'Adding shifts at the station is turned off for this event.' };
      const t = today(ev); if (!ev.days.includes(t)) return { ok: false, message: "Today isn't one of this event's days." };
      const slot = ev.slots.find(s => s.id === b.slot); if (!slot) return { ok: false, message: 'Choose a time slot.' };
      const mine = evShifts(ev).find(s => s.personId === p.id && s.day === t && s.slot === slot.id && live(s));
      if (mine && mine.status === 'Confirmed') return { ok: false, message: 'They already have that shift today.' };
      if (mine) { mine.status = 'Confirmed'; mine.source = 'station'; }
      else db.shifts.push({ id: rid('s'), eventId: ev.id, personId: p.id, day: t, slot: slot.id, status: 'Confirmed', checkIn: null, checkOut: null, hours: null, hoursEmailed: false, source: 'station', note: '' });
      save(); const v = stationView(ev, p); v.message = 'Added today: ' + slot.label + '. Their earlier days are unchanged.'; return v;
    }
    const all = evShifts(ev).filter(s => s.personId === p.id);
    const s = all.find(x => x.id === b.shiftId);
    if (!s || s.status !== 'Confirmed') return { ok: false, message: STALE };
    if (a === 'checkIn') {
      if (s.checkIn) return { ok: false, message: 'Already checked in for this shift.' };
      const act = all.find(x => x.checkIn && !x.checkOut);
      if (act) return { ok: false, message: 'Still checked in for ' + shiftLabel(ev, act) + '. Check out of that shift first.' };
      if (s.day !== today(ev) && !b.anyDay) return { ok: false, needsConfirm: true, message: 'This shift is for ' + label(s.day) + ', not today (' + label(today(ev)) + '). Check in anyway?' };
      s.checkIn = new Date().toISOString(); save();
      const v = stationView(ev, p); v.message = 'Checked in: ' + p.name + ' · ' + slotLabel(ev, s.slot); return v;
    }
    if (a === 'checkOut') {
      if (!s.checkIn) return { ok: false, message: "This shift hasn't been checked in yet." };
      if (s.checkOut) return { ok: false, message: 'This shift is already checked out.' };
      // In the demo, make a fresh check-in look like a real shift so the hours aren't 0.
      let out = new Date(); if (out - new Date(s.checkIn) < 10 * 60000) out = new Date(new Date(s.checkIn).getTime() + 3.25 * 3600000);
      const r = finish(ev, s, out); save();
      const v = stationView(ev, p); v.message = 'Checked out: ' + p.name + ' · ' + r.hours + ' hours' + (r.capped ? ' (capped at the limit)' : ''); return v;
    }
    return { ok: false, message: 'Unknown action.' };
  }

  function org(ev, a, b) {
    const shifts = evShifts(ev), people = evPeople(ev);
    const findS = (id) => shifts.find(s => s.id === id);
    const evOut = () => ({ id: ev.id, name: ev.name, org: ev.org, location: ev.location, description: ev.description, tz: ev.tz, days: ev.days, slots: ev.slots, questions: ev.questions, settings: ev.settings, contactEmail: ev.contactEmail });
    switch (a) {
      case 'orgAuth': return { ok: true };
      case 'orgList': return { ok: true, event: evOut(), today: today(ev), people: people.map(p => Object.assign({}, p)), shifts: shifts.filter(s => s.status !== 'Cancelled').map(s => shiftOut(ev, s)) };
      case 'orgConfirm': {
        const newly = {};
        const results = (b.ids || []).map(id => {
          const s = findS(id); if (!s || s.status === 'Cancelled') return { id: id, ok: false, message: STALE };
          if (s.status === 'Confirmed') return { id: id, ok: false, message: 'Already confirmed.' };
          s.status = 'Confirmed'; (newly[s.personId] = newly[s.personId] || []).push(s); return { id: id, ok: true };
        });
        Object.keys(newly).forEach(pid => { const p = people.find(x => x.id === pid); const code = ensureCode(ev, p); confirmedMail(ev, p, code, newly[pid].map(s => shiftLabel(ev, s))); results.forEach(r => { if (r.ok && newly[pid].some(s => s.id === r.id)) r.code = code; }); });
        save(); return { ok: true, results: results };
      }
      case 'orgUpdateShift': {
        const s = findS(b.id); if (!s || s.status === 'Cancelled') return { ok: false, message: STALE };
        if (s.checkIn) return { ok: false, message: 'This shift has started, so its day and slot are locked.' };
        const day = b.day || s.day, slot = b.slot || s.slot;
        if (shifts.some(x => x.id !== s.id && x.personId === s.personId && live(x) && x.day === day && x.slot === slot)) return { ok: false, message: 'They already have that day and slot.' };
        s.day = day; s.slot = slot; save(); return { ok: true };
      }
      case 'orgAddShifts': case 'orgAddPerson': {
        let p;
        if (a === 'orgAddShifts') { p = people.find(x => x.id === b.personId); if (!p) return { ok: false, message: STALE }; }
        else {
          const v = b.volunteer || {};
          if (!String(v.name || '').trim()) return { ok: false, message: 'Add their name.' };
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email || '').trim())) return { ok: false, message: 'Add a valid email.' };
          p = people.find(x => lc(x.email) === lc(v.email));
          if (!p) { p = { id: rid('p'), eventId: ev.id, name: v.name.trim(), email: v.email.trim(), phone: v.phone || '', code: '', answers: {}, created: new Date().toISOString() }; db.people.push(p); }
        }
        const picks = cleanPicks(ev, b.picks); if (!picks || !picks.length) return { ok: false, message: 'Pick at least one day and slot from this event.' };
        const r = addShifts(ev, p, picks, b.confirm ? 'Confirmed' : 'Requested', 'organizer');
        if (b.confirm && r.added.length) confirmedMail(ev, p, ensureCode(ev, p), r.added.map(x => x.label));
        save(); return { ok: true, added: r.added.map(x => x.label), skipped: r.already.map(x => x.label), personId: p.id };
      }
      case 'orgCancel': { const res = (b.ids || []).map(id => { const s = findS(id); if (!s || s.status === 'Cancelled') return { id: id, ok: false, message: STALE }; if (s.checkIn) return { id: id, ok: false, message: "This shift has started, so it can't be removed." }; s.status = 'Cancelled'; return { id: id, ok: true }; }); save(); return { ok: true, results: res }; }
      case 'orgApprove': {
        const res = (b.ids || []).map(id => {
          const s = findS(id); if (!s || s.status !== 'Confirmed') return { id: id, ok: false, message: STALE };
          if (s.hoursEmailed) return { id: id, ok: false, message: 'Their hours for this shift were already emailed.' };
          if (!s.checkOut) return { id: id, ok: false, message: "This shift isn't finished yet." };
          s.hoursEmailed = true; const p = people.find(x => x.id === s.personId);
          const tot = round2(shifts.filter(x => x.personId === p.id && x.hoursEmailed).reduce((n, x) => n + x.hours, 0));
          mail(p.email, 'Your volunteer hours: ' + ev.name + ', ' + label(s.day), 'Hours: ' + s.hours + '. Approved total so far: ' + tot);
          return { id: id, ok: true };
        });
        save(); return { ok: true, results: res };
      }
      case 'orgEditTimes': {
        const s = findS(b.id); if (!s || s.status !== 'Confirmed') return { ok: false, message: STALE };
        if (s.hoursEmailed) return { ok: false, message: 'Their hours for this shift were already emailed, so the times are locked.' };
        const inT = new Date(b.checkIn); if (!b.checkIn || isNaN(inT)) return { ok: false, message: 'Enter a check-in time.' };
        if (b.checkOut) { const o = new Date(b.checkOut); if (isNaN(o) || o <= inT) return { ok: false, message: 'Check-out has to be after check-in.' }; if (o - inT > 864e5) return { ok: false, message: 'A shift can be at most 24 hours.' }; s.checkIn = inT.toISOString(); finish(ev, s, o); }
        else { s.checkIn = inT.toISOString(); s.checkOut = null; s.hours = null; }
        s.note = 'Times edited by the organizer.'; save(); return { ok: true };
      }
      case 'orgRoundPreview': case 'orgRoundApply': {
        const step = parseFloat(b.step); if (![0.25, 0.5, 1].includes(step)) return { ok: false, message: 'Pick 0.25, 0.5, or 1.' };
        const ch = shifts.filter(s => s.status === 'Confirmed' && s.hours > 0 && !s.hoursEmailed).map(s => { let r = round2(Math.ceil(s.hours / step - 1e-9) * step); if (ev.settings.hoursLimit && r > ev.settings.hoursLimit) r = ev.settings.hoursLimit; return { s: s, from: s.hours, to: r }; }).filter(c => c.to > c.from + 1e-9);
        if (a === 'orgRoundPreview') return { ok: true, step: step, count: ch.length, limit: ev.settings.hoursLimit, changes: ch.map(c => ({ name: (people.find(p => p.id === c.s.personId) || {}).name, shift: shiftLabel(ev, c.s), from: c.from, to: c.to })) };
        ch.forEach(c => { c.s.hours = c.to; c.s.note = 'Rounded up from ' + c.from + '.'; }); save(); return { ok: true, step: step, done: ch.length };
      }
      case 'orgReport': {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email || '').trim())) return { ok: false, message: 'Enter a valid email address.' };
        const done = shifts.filter(s => s.status === 'Confirmed' && s.checkOut); if (!done.length) return { ok: false, message: 'No finished shifts yet.' };
        const tot = round2(done.reduce((n, s) => n + s.hours, 0)); const n = new Set(done.map(s => s.personId)).size;
        mail(b.email, 'Volunteer hours report: ' + ev.name, n + ' volunteers, ' + tot + ' hours');
        return { ok: true, message: 'Report sent to ' + b.email + ' (' + n + ' volunteers, ' + done.length + ' shifts, ' + tot + ' hours).' };
      }
      case 'orgNewStationPass': { ev.station = 'maple' + (1000 + Math.floor(Math.random() * 9000)); save(); return { ok: true, stationPasscode: ev.station }; }
      case 'orgSettings': {
        const st = Object.assign({}, ev.settings);
        const s = b.settings || {};
        ['autoConfirm', 'signupOpen', 'stationAddShift', 'stationAddPeople', 'collectPhone'].forEach(k => { if (k in s) st[k] = !!s[k]; });
        if ('hoursLimit' in s) { const n = parseFloat(s.hoursLimit); st.hoursLimit = n > 0 && n <= 24 ? round2(n) : null; }
        let days = ev.days.slice(); (b.addDays || []).forEach(d => { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && !days.includes(d)) days.push(d); });
        for (const d of (b.removeDays || [])) { if (shifts.some(x => live(x) && x.day === d)) return { ok: false, message: label(d) + " has volunteers on it, so it can't be removed." }; days = days.filter(x => x !== d); }
        days.sort(); if (!days.length) return { ok: false, message: 'An event needs at least one day.' };
        let slots = ev.slots.map(x => Object.assign({}, x));
        (b.slotEdits || []).forEach(e => { const x = slots.find(y => y.id === e.id); if (x && 'capacity' in e) { const c = parseInt(e.capacity, 10); x.capacity = c >= 1 && c <= 999 ? c : null; } });
        for (const id of (b.removeSlots || [])) { if (shifts.some(x => live(x) && x.slot === id)) return { ok: false, message: "That time slot has volunteers in it, so it can't be removed." }; slots = slots.filter(x => x.id !== id); }
        let next = 1 + Math.max(0, ...ev.slots.concat(slots).map(x => parseInt(String(x.id).slice(1), 10) || 0));
        (b.addSlots || []).forEach(x => { const l = String(x.label || '').trim(); if (l && !slots.some(y => lc(y.label) === lc(l))) { slots.push({ id: 's' + next++, label: l, start: x.start || '', end: x.end || '', capacity: parseInt(x.capacity, 10) || null }); } });
        if (!slots.length) return { ok: false, message: 'An event needs at least one time slot.' };
        ev.settings = st; ev.days = days; ev.slots = slots; save(); return { ok: true, event: evOut() };
      }
    }
    return { ok: false, message: 'Unknown action.' };
  }

  function handle(b) {
    const a = String(b.action || '');
    if (a === 'ping') return { ok: true, version: 'demo', selfServe: true };
    if (a === 'bookRequest') {
      const k = b.booking || {};
      if (!String(k.name || '').trim()) return { ok: false, field: 'name', message: 'Add your name.' };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(k.email || '').trim())) return { ok: false, field: 'email', message: 'Add a valid email so we can reply.' };
      for (const f of [['eventName', 'Give the event a name.'], ['dates', 'Add the event dates.'], ['slots', 'List the time slots you need.'], ['details', 'Tell us what we should know.']]) if (!String(k[f[0]] || '').trim()) return { ok: false, field: f[0], message: f[1] };
      db.requests.push(k); save(); return { ok: true, price: '$3' };
    }
    if (a === 'createEvent') {
      const e = b.event || {};
      if (!String(e.name || '').trim()) return { ok: false, field: 'name', message: 'Give the event a name.' };
      if (!String(e.contactName || '').trim()) return { ok: false, field: 'contactName', message: 'Add your name.' };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e.contactEmail || '').trim())) return { ok: false, field: 'contactEmail', message: 'Add a valid email. We send your links and passcodes there.' };
      const days = Array.from(new Set((e.days || []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort();
      if (!days.length) return { ok: false, field: 'days', message: 'Pick at least one date.' };
      if (!(e.slots || []).length) return { ok: false, field: 'slots', message: 'Add at least one time slot.' };
      const id = rid('e');
      const ev = { id: id, status: 'Live', name: e.name.trim(), org: e.org || '', tz: e.tz || TZ, location: e.location || '', description: e.description || '', contactEmail: e.contactEmail,
        days: days, slots: e.slots.map((s, i) => ({ id: 's' + (i + 1), label: s.label, start: s.start || '', end: s.end || '', capacity: parseInt(s.capacity, 10) || null })),
        questions: (e.questions || []).filter(q => q.label).map((q, i) => ({ id: 'q' + (i + 1), label: q.label, required: !!q.required })),
        settings: Object.assign({}, DEF, e.settings || {}, { signupOpen: true }), station: 'maple' + (1000 + Math.floor(Math.random() * 9000)), org_pass: 'river-cedar-' + (1000 + Math.floor(Math.random() * 9000)) };
      db.events[id] = ev; save();
      const base = location.origin;
      mail(e.contactEmail, 'Your VolunteerFlow event is live: ' + ev.name, 'Links and passcodes');
      return { ok: true, eventId: id, stationPasscode: ev.station, organizerPasscode: ev.org_pass,
        links: { signup: base + '/e/?id=' + id + '&demo=1', station: base + '/station/?e=' + id + '&demo=1', organizer: base + '/organizer/?e=' + id + '&demo=1' } };
    }
    const ev = db.events[b.eventId];
    if (!ev) return { ok: false, auth: false, noEvent: true, message: "We couldn't find that event. Check the link." };
    if (a === 'event') return { ok: true, event: publicInfo(ev) };
    if (a === 'signup') {
      if (!ev.settings.signupOpen) return { ok: false, message: 'Sign-ups for this event are closed.' };
      const v = b.volunteer || {};
      if (!String(v.name || '').trim()) return { ok: false, field: 'name', message: 'Add your name.' };
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email || '').trim())) return { ok: false, field: 'email', message: 'Add a valid email. Your check-in code is sent there.' };
      for (const q of ev.questions) if (q.required && !String((v.answers || {})[q.id] || '').trim()) return { ok: false, field: q.id, message: 'Please answer: ' + q.label };
      const picks = cleanPicks(ev, b.picks); if (!picks) return { ok: false, message: 'One of those shifts is no longer offered. Refresh and pick again.' };
      if (!picks.length) return { ok: false, field: 'picks', message: 'Pick at least one day and time slot.' };
      let p = evPeople(ev).find(x => lc(x.email) === lc(v.email)); const returning = !!p;
      if (!p) { p = { id: rid('p'), eventId: ev.id, name: v.name.trim(), email: v.email.trim(), phone: v.phone || '', code: '', answers: v.answers || {}, created: new Date().toISOString() }; db.people.push(p); }
      const r = addShifts(ev, p, picks, ev.settings.autoConfirm ? 'Confirmed' : 'Requested', 'signup');
      if (ev.settings.autoConfirm && r.added.length) confirmedMail(ev, p, ensureCode(ev, p), r.added.map(x => x.label));
      save(); return { ok: true, returning: returning, added: r.added, already: r.already, full: r.full, confirmed: ev.settings.autoConfirm && r.added.length > 0 };
    }
    const isOrg = a.indexOf('org') === 0;
    const want = isOrg ? ev.org_pass : ev.station;
    if (String(b.passcode || '').trim() !== want) return { ok: false, auth: false, message: 'Incorrect passcode.' };
    return isOrg ? org(ev, a, b) : station(ev, a, b);
  }

  window.VFDemo = {
    handle: handle,
    reset: function () { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } load(); },
    passcodes: function (id) { const ev = db.events[id || 'demo']; return ev ? { station: ev.station, organizer: ev.org_pass } : null; },
    outbox: function () { return db.outbox.slice(); }
  };
})();
