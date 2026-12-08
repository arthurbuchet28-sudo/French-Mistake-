/* Utilitaires partagés : dates, formatage, DOM, notifications */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});

  PM.STATUSES = [
    { id: 'todo', label: 'À contacter', color: '#94a3b8' },
    { id: 'contacted', label: 'Contacté', color: '#3b82f6' },
    { id: 'meeting', label: 'RDV pris', color: '#f59e0b' },
    { id: 'client', label: 'Client', color: '#22c55e' },
    { id: 'lost', label: 'Pas intéressé', color: '#ef4444' }
  ];
  PM.STATUS = Object.fromEntries(PM.STATUSES.map((s) => [s.id, s]));

  PM.SIZES = ['1-9', '10-49', '50-249', '250+'];

  PM.SECTORS = [
    'Plasturgie', 'Industrie mécanique', 'BTP', 'Agroalimentaire', 'Logistique & transport',
    'Commerce', 'Services aux entreprises', 'Informatique & numérique', 'Énergie',
    'Hôtellerie-restauration', 'Santé', 'Agriculture'
  ];

  PM.HISTORY_TYPES = {
    contact: { label: 'Contact', color: '#3b82f6' },
    rdv: { label: 'Rendez-vous', color: '#f59e0b' },
    signature: { label: 'Signature', color: '#22c55e' },
    note: { label: 'Note', color: '#94a3b8' }
  };

  const pad = (n) => String(n).padStart(2, '0');

  const U = (PM.utils = {
    uid() {
      return 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    },

    toISODate(d) {
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },

    today() {
      return U.toISODate(new Date());
    },

    parseISO(s) {
      if (!s) return null;
      const [y, m, d] = s.split('-').map(Number);
      if (!y || !m || !d) return null;
      return new Date(y, m - 1, d, 12);
    },

    /** Nombre de jours entre aujourd'hui et la date (positif = futur). */
    daysFromToday(iso) {
      const d = U.parseISO(iso);
      if (!d) return null;
      const t = U.parseISO(U.today());
      return Math.round((d - t) / 86400000);
    },

    /** Action prévue dans la semaine (du lundi courant à J+7), retards inclus. */
    isThisWeek(iso) {
      const n = U.daysFromToday(iso);
      if (n == null) return false;
      const dow = (new Date().getDay() + 6) % 7; // 0 = lundi
      return n >= -dow && n <= 7;
    },

    isOverdue(iso) {
      const n = U.daysFromToday(iso);
      return n != null && n < 0;
    },

    formatDate(iso, opts) {
      const d = U.parseISO(iso);
      if (!d) return '—';
      return d.toLocaleDateString('fr-FR', opts || { day: 'numeric', month: 'short', year: 'numeric' });
    },

    relativeDay(iso) {
      const n = U.daysFromToday(iso);
      if (n == null) return '';
      if (n === 0) return "aujourd'hui";
      if (n === 1) return 'demain';
      if (n === -1) return 'hier';
      if (n > 1 && n < 7) return U.parseISO(iso).toLocaleDateString('fr-FR', { weekday: 'long' });
      if (n < 0) return 'il y a ' + -n + ' j';
      return 'dans ' + n + ' j';
    },

    /** Accepte AAAA-MM-JJ, JJ/MM/AAAA, JJ-MM-AAAA, JJ/MM/AA et les numéros de série Excel. */
    parseAnyDate(v) {
      if (v == null) return '';
      const s = String(v).trim();
      if (!s) return '';
      let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
      m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
      if (m) {
        let y = +m[3];
        if (y < 100) y += 2000;
        return y + '-' + pad(+m[2]) + '-' + pad(+m[1]);
      }
      if (/^\d{5}$/.test(s)) {
        const d = new Date(Math.round((+s - 25569) * 86400000));
        return U.toISODate(new Date(d.getTime() + d.getTimezoneOffset() * 60000));
      }
      return '';
    },

    escape(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    normalize(s) {
      return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    },

    initials(name) {
      return String(name || '?').split(/[\s&\-']+/).filter((w) => w.length > 1 || /[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
    },

    $(sel, root) {
      return (root || document).querySelector(sel);
    },
    $$(sel, root) {
      return Array.from((root || document).querySelectorAll(sel));
    },

    html(str) {
      const t = document.createElement('template');
      t.innerHTML = str.trim();
      return t.content.firstElementChild;
    },

    debounce(fn, ms) {
      let t;
      return function (...a) {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, a), ms);
      };
    },

    /** Compteur animé (easeOutExpo). */
    animateNumber(el, to, opts) {
      opts = opts || {};
      const from = parseFloat(el.dataset.value || '0') || 0;
      const dur = opts.duration || 1100;
      const dec = opts.decimals || 0;
      const suffix = opts.suffix || '';
      el.dataset.value = to;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.textContent = to.toFixed(dec).replace('.', ',') + suffix;
        return;
      }
      const t0 = performance.now();
      cancelAnimationFrame(el._raf);
      const step = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        const e = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
        const v = from + (to - from) * e;
        el.textContent = v.toFixed(dec).replace('.', ',') + suffix;
        if (p < 1) el._raf = requestAnimationFrame(step);
      };
      el._raf = requestAnimationFrame(step);
    },

    toast(msg, type) {
      const wrap = U.$('#toasts');
      if (!wrap) return;
      const icon = { success: '✓', error: '!', info: 'i' }[type || 'info'];
      const el = U.html(`<div class="toast toast-${type || 'info'}"><span class="toast-icon">${icon}</span><span>${U.escape(msg)}</span></div>`);
      wrap.appendChild(el);
      setTimeout(() => {
        el.classList.add('leaving');
        setTimeout(() => el.remove(), 350);
      }, 3200);
    },

    confirm(message, okLabel) {
      return new Promise((resolve) => {
        const el = U.html(`
          <div class="modal-backdrop open" role="dialog" aria-modal="true">
            <div class="modal glass modal-sm">
              <p class="confirm-text">${U.escape(message)}</p>
              <div class="modal-actions">
                <button class="btn btn-ghost" data-r="0">Annuler</button>
                <button class="btn btn-danger" data-r="1">${U.escape(okLabel || 'Confirmer')}</button>
              </div>
            </div>
          </div>`);
        document.body.appendChild(el);
        const done = (v) => {
          el.classList.remove('open');
          setTimeout(() => el.remove(), 250);
          resolve(v);
        };
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-r]');
          if (b) done(b.dataset.r === '1');
          else if (e.target === el) done(false);
        });
        el.querySelector('[data-r="1"]').focus();
      });
    },

    download(filename, content, mime) {
      const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
    },

    /** Distance en km (formule de haversine). */
    distanceKm(a, b) {
      const R = 6371;
      const toR = (x) => (x * Math.PI) / 180;
      const dLat = toR(b.lat - a.lat);
      const dLng = toR(b.lng - a.lng);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(h));
    },

    formatDuration(sec) {
      const m = Math.round(sec / 60);
      if (m < 60) return m + ' min';
      return Math.floor(m / 60) + ' h ' + pad(m % 60);
    }
  });
})();
