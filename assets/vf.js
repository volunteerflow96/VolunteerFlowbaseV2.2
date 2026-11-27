/* VolunteerFlow shared client: API calls, small DOM helpers, formatting, demo mode. */
(function () {
  const CFG = window.VF_CONFIG || {};
  const API_URL = CFG.API_URL || '';
  const params = new URLSearchParams(location.search);
  const DEMO = params.get('demo') === '1' || params.get('e') === 'demo' || params.get('id') === 'demo';

  const VF = {
    cfg: CFG,
    params: params,
    demo: DEMO,
    configured: !!API_URL && API_URL.indexOf('PASTE_YOUR') !== 0,
  };

  /** Builds an internal link, carrying demo mode along. */
  VF.link = function (path, q) {
    const u = new URLSearchParams(q || {});
    if (DEMO) u.set('demo', '1');
    const s = u.toString();
    return path + (s ? '?' + s : '');
  };
  /** Absolute link to a page of this site (for sharing). */
  VF.abs = function (path, q) { return location.origin + VF.link(path, q); };

  /**
   * One request to the backend. text/plain keeps it a "simple" request (no
   * CORS preflight, which Apps Script can't answer). Always resolves to an
   * object; failures become { ok:false, message }.
   */
  VF.api = async function (action, payload, timeoutMs) {
    const body = Object.assign({ action: action }, payload || {});
    if (DEMO) {
      if (!window.VFDemo) return { ok: false, message: 'The demo failed to load. Reload the page.' };
      await new Promise(function (r) { setTimeout(r, 260 + Math.random() * 240); });
      try { return window.VFDemo.handle(JSON.parse(JSON.stringify(body))); }
      catch (e) { return { ok: false, message: 'Demo error: ' + e.message }; }
    }
    if (!VF.configured) return { ok: false, message: 'This site is not connected yet: paste the Apps Script /exec link into config.js and redeploy.' };
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 30000);
    try {
      const res = await fetch(API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body), signal: ctrl.signal
      });
      const text = await res.text();
      try { return JSON.parse(text); }
      catch (e) { return { ok: false, message: "Couldn't read the server's reply. The Apps Script deployment must be Execute as: Me, Who has access: Anyone." }; }
    } catch (e) {
      if (e && e.name === 'AbortError') return { ok: false, timeout: true, message: 'The server took too long to answer. Refresh to see what went through before trying again.' };
      return { ok: false, message: "Couldn't reach the server. Check the internet connection." };
    } finally { clearTimeout(timer); }
  };

  /** el('div', {class, text, onclick, ...attrs}, ...children). Text is never parsed as HTML. */
  VF.el = function (tag, props) {
    const n = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      const v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v; // only ever used with our own static markup
      else if (k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    for (let i = 2; i < arguments.length; i++) {
      [].concat(arguments[i]).forEach(function (c) {
        if (c == null || c === false) return;
        n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return n;
  };
  VF.$ = function (id) { return document.getElementById(id); };
  VF.plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); };
  VF.hours = function (h) { return h == null ? '-' : String(Math.round(h * 100) / 100); };

  VF.dayLabel = function (iso, long) {
    const d = new Date(iso + 'T12:00:00Z');
    return d.toLocaleDateString('en-US', long ? { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' } : { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  };
  VF.dayParts = function (iso) {
    const d = new Date(iso + 'T12:00:00Z');
    return {
      wd: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }),
      mon: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
      day: d.getUTCDate()
    };
  };
  VF.time = function (iso, tz) {
    return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz || undefined }).replace(/\s(AM|PM)/, '\u00a0$1');
  };
  VF.todayIn = function (tz) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  };
  VF.hm = function (t) { // "13:30" -> "1:30 PM"
    if (!t) return '';
    const p = t.split(':'); let h = parseInt(p[0], 10); const m = p[1];
    const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12;
    return h + (m === '00' ? '' : ':' + m) + '\u00a0' + ap;
  };

  VF.setLoading = function (btn, on) { if (!btn) return; btn.classList.toggle('loading', !!on); btn.setAttribute('aria-busy', on ? 'true' : 'false'); };
  VF.shake = function (n) { n.classList.remove('shake'); void n.offsetWidth; n.classList.add('shake'); };

  let toastBox = null;
  VF.toast = function (text, kind, sub, ms) {
    if (!toastBox) { toastBox = VF.el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
    const t = VF.el('div', { class: 'toast ' + (kind || '') }, text, sub ? VF.el('small', { text: sub }) : null);
    toastBox.appendChild(t);
    setTimeout(function () { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 320); }, ms || 4200);
  };

  VF.copy = async function (text, btn) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = VF.el('textarea', { value: text }); document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* ignore */ } ta.remove();
    }
    if (btn) { const old = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = old; }, 1400); }
  };

  /** Draws a QR code into `box` using qrcode-generator (loaded from cdnjs). Falls back to nothing. */
  VF.qr = function (box, text, size) {
    box.textContent = '';
    if (typeof window.qrcode !== 'function') return false;
    try {
      const q = window.qrcode(0, 'M'); q.addData(text); q.make();
      box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      const svg = box.querySelector('svg'); if (svg) { svg.setAttribute('width', size || 180); svg.setAttribute('height', size || 180); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code for ' + text); }
      return true;
    } catch (e) { return false; }
  };

  /** Shows the demo banner at the top of the page. */
  VF.demoBanner = function (extra) {
    if (!DEMO) return;
    const bar = VF.el('div', { class: 'demoBar' }, VF.el('b', { text: 'Demo mode' }), VF.el('span', { class: 'demoTxt', text: 'Nothing is saved or emailed.' }), extra || null,
      VF.el('button', { type: 'button', text: 'Reset demo', onclick: function () { if (window.VFDemo) window.VFDemo.reset(); location.reload(); } }));
    document.body.insertBefore(bar, document.body.firstChild);
  };

  VF.mark = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="vfm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3B82F6"/><stop offset="1" stop-color="#1D4ED8"/></linearGradient></defs><rect x="1" y="2" width="30" height="29" rx="9" fill="#1E3A8A"/><rect x="1" y="1" width="30" height="28" rx="9" fill="url(#vfm)"/><path d="M9 15.5l4.6 4.6L23 10.7" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  window.VF = VF;
})();
