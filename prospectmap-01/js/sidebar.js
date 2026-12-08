/* =========================================================================
   Panneau latéral : recherche, filtres, tri et liste des entreprises.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  const SORTS = {
    nextAction: (a, b) => (a.nextAction.date || '9999').localeCompare(b.nextAction.date || '9999') || a.name.localeCompare(b.name),
    name: (a, b) => a.name.localeCompare(b.name, 'fr'),
    status: (a, b) => PM.STATUSES.findIndex((s) => s.id === a.status) - PM.STATUSES.findIndex((s) => s.id === b.status) || a.name.localeCompare(b.name),
    lastContact: (a, b) => (b.lastContact || '').localeCompare(a.lastContact || ''),
    city: (a, b) => a.city.localeCompare(b.city, 'fr') || a.name.localeCompare(b.name)
  };

  const SB = (PM.sidebar = {
    init() {
      const search = U.$('#search');
      search.addEventListener('input', U.debounce(() => S.setFilters({ q: search.value }), 120));

      U.$('#status-chips').innerHTML = PM.STATUSES.map(
        (s) => `<button class="chip" data-st="${s.id}" style="--c:${s.color}" aria-pressed="false"><span class="dot"></span>${s.label}<b class="chip-count"></b></button>`
      ).join('');
      U.$('#status-chips').addEventListener('click', (e) => {
        const b = e.target.closest('[data-st]');
        if (!b) return;
        const st = b.dataset.st;
        const cur = S.ui.filters.statuses;
        S.setFilters({ statuses: cur.includes(st) ? cur.filter((x) => x !== st) : cur.concat(st) });
      });

      ['sector', 'size', 'city', 'offer'].forEach((k) => {
        U.$('#f-' + k).addEventListener('change', (e) => S.setFilters({ [k]: e.target.value }));
      });
      U.$('#f-week').addEventListener('click', () => S.setFilters({ thisWeek: !S.ui.filters.thisWeek }));
      U.$('#f-reset').addEventListener('click', () => {
        search.value = '';
        S.resetFilters();
      });
      U.$('#f-toggle').addEventListener('click', () => U.$('#filters').classList.toggle('open'));
      U.$('#sort').addEventListener('change', (e) => {
        S.ui.sort = e.target.value;
        SB.renderList();
      });
      U.$('#tour-add-all').addEventListener('click', () => {
        const ids = S.filtered().filter((c) => c.lat != null).map((c) => c.id);
        if (ids.length > 25) return U.toast('Maximum 25 étapes par tournée : affinez vos filtres.', 'info');
        ids.forEach((id) => S.toggleTour(id, true));
        U.toast(ids.length + ' entreprise(s) ajoutée(s) à la tournée', 'success');
      });

      const list = U.$('#company-list');
      list.addEventListener('click', (e) => {
        const cb = e.target.closest('.tour-check');
        if (cb) {
          e.stopPropagation();
          S.toggleTour(cb.dataset.id);
          return;
        }
        const item = e.target.closest('.company-item');
        if (item) PM.detail.open(item.dataset.id, { fly: true });
      });
      list.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.classList.contains('company-item')) PM.detail.open(e.target.dataset.id, { fly: true });
      });

      U.$('#sidebar-toggle').addEventListener('click', () => {
        document.body.classList.toggle('sidebar-hidden');
        PM.map.invalidate();
      });

      S.on('companies', () => {
        SB.renderOptions();
        SB.renderList();
      });
      S.on('settings', () => {
        SB.renderOptions();
        SB.renderList();
      });
      S.on('filters', () => {
        SB.syncControls();
        SB.renderList(true);
      });
      S.on('tour', () => SB.renderList());
      S.on('selected', () => SB.renderList());

      SB.renderOptions();
      SB.syncControls();
      SB.renderList(true);
    },

    renderOptions() {
      const cs = S.companies;
      const fill = (sel, values, label, fmt) => {
        const el = U.$(sel);
        const cur = el.value;
        el.innerHTML = `<option value="">${label}</option>` + values.map((v) => `<option value="${U.escape(v.value)}">${U.escape(fmt ? fmt(v) : v.label)}</option>`).join('');
        el.value = values.some((v) => v.value === cur) ? cur : '';
      };
      const uniq = (arr) => Array.from(new Set(arr.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr'));
      const countBy = (key, v) => cs.filter((c) => c[key] === v).length;
      fill('#f-sector', uniq(cs.map((c) => c.sector)).map((v) => ({ value: v, label: `${v} (${countBy('sector', v)})` })), 'Tous les secteurs');
      fill('#f-size', PM.SIZES.map((v) => ({ value: v, label: `${v} salariés (${countBy('size', v)})` })), 'Tous les effectifs');
      fill('#f-city', uniq(cs.map((c) => c.city)).map((v) => ({ value: v, label: `${v} (${countBy('city', v)})` })), 'Toutes les villes');
      fill('#f-offer', S.settings.offers.map((o) => ({ value: o.id, label: `${o.name} (${cs.filter((c) => c.offers.includes(o.id)).length})` })), 'Toutes les offres');
      const dl = U.$('#sector-list');
      if (dl) dl.innerHTML = uniq(PM.SECTORS.concat(cs.map((c) => c.sector))).map((s) => `<option value="${U.escape(s)}">`).join('');
      const cl = U.$('#city-list');
      if (cl) cl.innerHTML = uniq(cs.map((c) => c.city)).map((s) => `<option value="${U.escape(s)}">`).join('');
    },

    syncControls() {
      const f = S.ui.filters;
      U.$$('#status-chips .chip').forEach((b) => {
        const on = f.statuses.includes(b.dataset.st);
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on);
      });
      ['sector', 'size', 'city', 'offer'].forEach((k) => (U.$('#f-' + k).value = f[k]));
      U.$('#f-week').classList.toggle('active', f.thisWeek);
      U.$('#f-week').setAttribute('aria-pressed', f.thisWeek);
      if (U.$('#search').value !== f.q) U.$('#search').value = f.q;
      const n = S.activeFilterCount();
      U.$('#f-count').textContent = n;
      U.$('#f-count').classList.toggle('show', n > 0);
      U.$('#f-reset').disabled = n === 0;
    },

    renderList(stagger) {
      const list = S.filtered().sort(SORTS[S.ui.sort] || SORTS.nextAction);
      const all = S.companies;
      U.$('#list-count').innerHTML = `<b>${list.length}</b> / ${all.length} entreprise${all.length > 1 ? 's' : ''}`;

      // Compteurs des puces de statut (sans le filtre de statut lui-même)
      const f = Object.assign({}, S.ui.filters, { statuses: [] });
      const base = all.filter((c) => S.matches(c, f));
      U.$$('#status-chips .chip').forEach((b) => (b.querySelector('.chip-count').textContent = base.filter((c) => c.status === b.dataset.st).length));

      const el = U.$('#company-list');
      if (!list.length) {
        el.innerHTML = `<div class="empty">
          <div class="empty-icon">⌕</div>
          <p>${all.length ? 'Aucune entreprise ne correspond aux filtres.' : 'Aucune entreprise pour le moment.'}</p>
          ${all.length ? '<button class="btn btn-ghost btn-sm" onclick="PM.store.resetFilters()">Réinitialiser les filtres</button>' : '<button class="btn btn-primary btn-sm" onclick="PM.detail.openForm()">Ajouter une entreprise</button>'}
        </div>`;
        return;
      }
      const selected = PM.detail && PM.detail.currentId;
      el.innerHTML = list
        .map((c, i) => {
          const st = PM.STATUS[c.status];
          const na = c.nextAction;
          const week = na.date && U.isThisWeek(na.date) && c.status !== 'lost';
          const late = na.date && U.isOverdue(na.date) && c.status !== 'lost';
          const inTour = S.ui.tour.includes(c.id);
          const offers = c.offers.map((id) => S.offerById(id)).filter(Boolean);
          return `<div class="company-item ${selected === c.id ? 'selected' : ''} ${stagger ? 'stagger' : ''}" data-id="${c.id}" tabindex="0" style="--c:${st.color};--i:${Math.min(i, 20)}">
            <div class="ci-avatar">${U.escape(U.initials(c.name))}</div>
            <div class="ci-main">
              <div class="ci-top"><span class="ci-name">${U.escape(c.name)}</span>${c.lat == null ? '<span class="ci-nogeo" title="Non localisée">⚠</span>' : ''}</div>
              <div class="ci-sub">${U.escape(c.city || '—')}${c.sector ? ' · ' + U.escape(c.sector) : ''}</div>
              <div class="ci-meta">
                <span class="status-pill" style="--c:${st.color}">${st.label}</span>
                ${na.date ? `<span class="ci-next ${week ? 'week' : ''} ${late ? 'late' : ''}" title="${U.escape(na.label)}">${late ? 'En retard · ' : ''}${U.relativeDay(na.date)}</span>` : ''}
                <span class="ci-offers">${offers.map((o) => `<i style="background:${o.color}" title="${U.escape(o.name)}"></i>`).join('')}</span>
              </div>
            </div>
            <button class="tour-check ${inTour ? 'on' : ''}" data-id="${c.id}" title="${inTour ? 'Retirer de la tournée' : 'Ajouter à la tournée'}" aria-pressed="${inTour}" ${c.lat == null ? 'disabled' : ''}>
              ${inTour ? S.ui.tour.indexOf(c.id) + 1 : '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'}
            </button>
          </div>`;
        })
        .join('');
    }
  });
})();
