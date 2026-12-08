/* =========================================================================
   Tableau de bord : compteurs animés, anneau par statut, activité mensuelle.
   Les chiffres suivent les filtres actifs.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  const R = 15.9155; // rayon pour une circonférence de 100
  const ACTIVITY = ['contact', 'rdv', 'signature'];

  const D = (PM.dashboard = {
    init() {
      D.renderDonutSkeleton();
      S.on('companies', D.render);
      S.on('filters', D.render);
      U.$('#dash-toggle').addEventListener('click', () => {
        const collapsed = !document.body.classList.contains('dash-collapsed');
        document.body.classList.toggle('dash-collapsed', collapsed);
        S.updateSettings({ dashboardCollapsed: collapsed });
        PM.map.invalidate();
      });
      if (S.settings.dashboardCollapsed) document.body.classList.add('dash-collapsed');
      D.render();
    },

    render() {
      const list = S.filtered();
      const total = list.length;
      const count = (st) => list.filter((c) => c.status === st).length;
      const clients = count('client');
      const meetings = count('meeting');
      const contacted = list.filter((c) => c.status !== 'todo').length;
      const rate = contacted ? (clients / contacted) * 100 : 0;
      const week = list.filter((c) => c.nextAction.date && U.isThisWeek(c.nextAction.date) && c.status !== 'lost').length;

      U.animateNumber(U.$('#kpi-total'), total);
      U.animateNumber(U.$('#kpi-meetings'), meetings);
      U.animateNumber(U.$('#kpi-clients'), clients);
      U.animateNumber(U.$('#kpi-rate'), rate, { decimals: 1, suffix: ' %' });
      U.$('#kpi-total-sub').textContent = week + ' action' + (week > 1 ? 's' : '') + ' cette semaine';
      U.$('#kpi-rate-sub').textContent = clients + ' client' + (clients > 1 ? 's' : '') + ' / ' + contacted + ' contacté' + (contacted > 1 ? 's' : '');
      U.$('#kpi-meetings-sub').textContent = total ? Math.round((meetings / total) * 100) + ' % du portefeuille' : '—';
      const ca = list.filter((c) => c.status === 'client').flatMap((c) => c.offers).length;
      U.$('#kpi-clients-sub').textContent = ca + ' offre' + (ca > 1 ? 's' : '') + ' souscrite' + (ca > 1 ? 's' : '');
      U.$('#kpi-rate-bar').style.width = Math.min(100, rate) + '%';

      U.$('#dash-filtered').classList.toggle('show', S.activeFilterCount() > 0);

      D.renderDonut(list);
      D.renderBars(list);
    },

    renderDonutSkeleton() {
      const svg = U.$('#donut');
      svg.innerHTML =
        `<circle class="donut-track" cx="21" cy="21" r="${R}"/>` +
        PM.STATUSES.map((s) => `<circle class="donut-seg" data-st="${s.id}" cx="21" cy="21" r="${R}" stroke="${s.color}" stroke-dasharray="0 100" stroke-dashoffset="25"/>`).join('');
      const legend = U.$('#donut-legend');
      legend.innerHTML = PM.STATUSES.map(
        (s) => `<button class="legend-item" data-st="${s.id}" title="Filtrer : ${s.label}">
                  <span class="dot" style="background:${s.color}"></span><span class="legend-label">${s.label}</span><b data-count="${s.id}">0</b>
                </button>`
      ).join('');
      legend.addEventListener('click', (e) => {
        const b = e.target.closest('[data-st]');
        if (!b) return;
        const st = b.dataset.st;
        const cur = S.ui.filters.statuses;
        S.setFilters({ statuses: cur.length === 1 && cur[0] === st ? [] : [st] });
      });
      svg.addEventListener('click', (e) => {
        const seg = e.target.closest('.donut-seg');
        if (seg) legend.querySelector(`[data-st="${seg.dataset.st}"]`).click();
      });
    },

    renderDonut(list) {
      const total = list.length || 1;
      let offset = 25; // départ à 12 h
      const gap = list.length > 0 ? 0.6 : 0;
      PM.STATUSES.forEach((s) => {
        const n = list.filter((c) => c.status === s.id).length;
        const pct = (n / total) * 100;
        const seg = U.$(`.donut-seg[data-st="${s.id}"]`);
        const len = Math.max(0, pct - (n ? gap : 0));
        seg.setAttribute('stroke-dasharray', `${len} ${100 - len}`);
        seg.setAttribute('stroke-dashoffset', String(offset));
        seg.innerHTML = `<title>${s.label} : ${n}</title>`;
        offset -= pct;
        const b = U.$(`[data-count="${s.id}"]`);
        U.animateNumber(b, n, { duration: 800 });
        const item = b.closest('.legend-item');
        item.classList.toggle('active', S.ui.filters.statuses.includes(s.id));
        item.classList.toggle('dim', S.ui.filters.statuses.length > 0 && !S.ui.filters.statuses.includes(s.id));
      });
      U.animateNumber(U.$('#donut-total'), list.length, { duration: 900 });
    },

    renderBars(list) {
      const months = [];
      const now = new Date();
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        months.push({ key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), label: d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''), year: d.getFullYear(), counts: { contact: 0, rdv: 0, signature: 0 } });
      }
      const idx = Object.fromEntries(months.map((m, i) => [m.key, i]));
      list.forEach((c) =>
        c.history.forEach((h) => {
          const k = (h.date || '').slice(0, 7);
          if (idx[k] != null && ACTIVITY.includes(h.type)) months[idx[k]].counts[h.type]++;
        })
      );
      const max = Math.max(4, ...months.map((m) => m.counts.contact + m.counts.rdv + m.counts.signature));
      const totalActs = months.reduce((a, m) => a + m.counts.contact + m.counts.rdv + m.counts.signature, 0);
      U.$('#bars-total').textContent = totalActs + ' action' + (totalActs > 1 ? 's' : '') + ' sur 12 mois';

      const wrap = U.$('#bars');
      const isNew = !wrap.children.length;
      if (isNew) {
        wrap.innerHTML = months
          .map(
            (m) => `<div class="bar-col" tabindex="0">
                      <div class="bar-stack">${ACTIVITY.map((t) => `<span class="bar-seg seg-${t}" style="height:0"></span>`).join('')}</div>
                      <span class="bar-label">${m.label}</span>
                      <div class="bar-tip"></div>
                    </div>`
          )
          .join('');
      }
      Array.from(wrap.children).forEach((col, i) => {
        const m = months[i];
        const segs = col.querySelectorAll('.bar-seg');
        ACTIVITY.forEach((t, k) => {
          const h = (m.counts[t] / max) * 100;
          setTimeout(() => (segs[k].style.height = h + '%'), isNew ? 300 + i * 45 : 0);
        });
        const sum = m.counts.contact + m.counts.rdv + m.counts.signature;
        col.querySelector('.bar-label').textContent = m.label;
        col.querySelector('.bar-tip').innerHTML = `<b>${m.label} ${m.year}</b><span>${m.counts.contact} contact(s)</span><span>${m.counts.rdv} RDV</span><span>${m.counts.signature} signature(s)</span>`;
        col.classList.toggle('current', i === 11);
        col.setAttribute('aria-label', `${m.label} ${m.year} : ${sum} actions`);
      });
    }
  });
})();
