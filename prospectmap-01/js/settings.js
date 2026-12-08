/* =========================================================================
   Paramètres : offres personnalisables, point de départ, gestion des données.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  const PALETTE = ['#a78bfa', '#22d3ee', '#f472b6', '#a3e635', '#fb923c', '#38bdf8', '#e879f9', '#facc15', '#2dd4bf', '#f87171'];

  const ST = (PM.settingsUI = {
    init() {
      U.$('#settings-btn').addEventListener('click', () => ST.open());
      const modal = U.$('#settings-modal');
      modal.addEventListener('click', ST.onClick);
      modal.addEventListener('input', ST.onInput);
      modal.addEventListener('change', ST.onChange);
      U.$('#offer-add').addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = e.target.elements.name;
        const name = inp.value.trim();
        if (!name) return;
        if (S.settings.offers.some((o) => U.normalize(o.name) === U.normalize(name))) return U.toast('Cette offre existe déjà', 'error');
        const offers = S.settings.offers.concat({ id: 'off-' + U.uid(), name, color: e.target.elements.color.value });
        S.updateSettings({ offers });
        inp.value = '';
        e.target.elements.color.value = PALETTE[offers.length % PALETTE.length];
        ST.renderOffers();
        U.toast('Offre « ' + name + ' » ajoutée', 'success');
      });

      const sIn = U.$('#start-input');
      const sug = U.$('#start-suggest');
      sIn.addEventListener(
        'input',
        U.debounce(async () => {
          if (sIn.value.trim().length < 3) return (sug.innerHTML = '');
          try {
            const res = await PM.geocode.search(sIn.value, 5);
            sug._results = res;
            sug.innerHTML = res.map((r, i) => `<button type="button" data-si="${i}">${PM.ICON.pin}<span>${U.escape(r.label)}</span></button>`).join('');
          } catch (e) {
            sug.innerHTML = '<p class="muted small">Géocodage indisponible</p>';
          }
        }, 250)
      );
      sug.addEventListener('click', (e) => {
        const b = e.target.closest('[data-si]');
        if (!b) return;
        const r = sug._results[+b.dataset.si];
        S.updateSettings({ start: { label: r.label, lat: r.lat, lng: r.lng } });
        sug.innerHTML = '';
        sIn.value = '';
        ST.renderStart();
        U.toast('Point de départ mis à jour', 'success');
      });
      S.on('companies', () => modal.classList.contains('open') && ST.renderData());
    },

    open(tab) {
      ST.renderOffers();
      ST.renderStart();
      ST.renderData();
      ST.tab(tab || 'offers');
      U.$('#settings-modal').classList.add('open');
    },
    close() {
      U.$('#settings-modal').classList.remove('open');
    },

    tab(name) {
      U.$$('#settings-modal [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
      U.$$('#settings-modal [data-pane]').forEach((p) => p.classList.toggle('on', p.dataset.pane === name));
    },

    renderOffers() {
      const offers = S.settings.offers;
      U.$('#offer-list').innerHTML = offers.length
        ? offers
            .map((o) => {
              const n = S.companies.filter((c) => c.offers.includes(o.id)).length;
              return `<li data-oid="${o.id}" style="--c:${o.color}">
                <label class="color-swatch" title="Changer la couleur"><input type="color" value="${o.color}" data-color></label>
                <input class="offer-name" value="${U.escape(o.name)}" data-name aria-label="Nom de l'offre">
                <span class="muted small">${n} fiche${n > 1 ? 's' : ''}</span>
                <button class="icon-btn sm" data-del-offer aria-label="Supprimer l'offre">${PM.ICON.trash}</button>
              </li>`;
            })
            .join('')
        : '<li class="muted">Aucune offre. Ajoutez votre première offre ci-dessous.</li>';
      const color = U.$('#offer-add').elements.color;
      if (!color.dataset.touched) color.value = PALETTE[offers.length % PALETTE.length];
    },

    renderStart() {
      const st = S.settings.start;
      U.$('#start-current').innerHTML = `${PM.ICON.pin}<div><b>${U.escape(st.label)}</b><span class="muted small">${(+st.lat).toFixed(4)}, ${(+st.lng).toFixed(4)}</span></div>`;
    },

    renderData() {
      const n = S.companies.length;
      const d = S.companies.filter((c) => c.demo).length;
      U.$('#data-stats').innerHTML = `<b>${n}</b> entreprise${n > 1 ? 's' : ''} enregistrée${n > 1 ? 's' : ''} dans ce navigateur, dont <b>${d}</b> de démonstration.`;
      U.$('#clear-demo').disabled = d === 0;
      U.$('#clear-demo-top').hidden = d === 0;
    },

    onInput(e) {
      const li = e.target.closest('[data-oid]');
      if (!li) return;
      const id = li.dataset.oid;
      if (e.target.matches('[data-color]')) {
        li.style.setProperty('--c', e.target.value);
        ST.patchOffer(id, { color: e.target.value });
      }
    },

    onChange(e) {
      const li = e.target.closest('[data-oid]');
      if (li && e.target.matches('[data-name]')) {
        const name = e.target.value.trim();
        if (!name) return ST.renderOffers();
        ST.patchOffer(li.dataset.oid, { name });
      }
      if (e.target.name === 'color' && e.target.closest('#offer-add')) e.target.dataset.touched = '1';
    },

    patchOffer(id, patch) {
      const offers = S.settings.offers.map((o) => (o.id === id ? Object.assign({}, o, patch) : o));
      S.updateSettings({ offers });
      S.emit('companies', { type: 'offers' });
    },

    async onClick(e) {
      if (e.target.id === 'settings-modal' || e.target.closest('[data-act="close"]')) return ST.close();
      const t = e.target.closest('[data-tab]');
      if (t) return ST.tab(t.dataset.tab);
      const del = e.target.closest('[data-del-offer]');
      if (del) {
        const id = del.closest('[data-oid]').dataset.oid;
        const o = S.offerById(id);
        const used = S.companies.filter((c) => c.offers.includes(id)).length;
        if (used && !(await U.confirm(`L'offre « ${o.name} » est utilisée dans ${used} fiche(s). La supprimer quand même ?`, 'Supprimer'))) return;
        S.companies.forEach((c) => (c.offers = c.offers.filter((x) => x !== id)));
        S.updateSettings({ offers: S.settings.offers.filter((x) => x.id !== id) });
        S.emit('companies', { type: 'offers' });
        ST.renderOffers();
        return;
      }
      const a = e.target.closest('[data-act]');
      if (!a) return;
      switch (a.dataset.act) {
        case 'geoloc':
          if (!navigator.geolocation) return U.toast('Géolocalisation non disponible', 'error');
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              const ll = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) };
              let label = 'Ma position';
              try {
                const r = await PM.geocode.reverse(ll.lat, ll.lng);
                if (r) label = r.label;
              } catch (err) { /* ignore */ }
              S.updateSettings({ start: Object.assign({ label }, ll) });
              ST.renderStart();
              U.toast('Point de départ : ' + label, 'success');
            },
            () => U.toast('Position refusée ou indisponible', 'error')
          );
          break;
        case 'start-default':
          S.updateSettings({ start: S.defaultSettings().start });
          ST.renderStart();
          break;
        case 'export-csv':
          PM.io.exportCSV();
          break;
        case 'export-csv-filtered':
          PM.io.exportCSV(S.filtered());
          break;
        case 'export-json':
          PM.io.exportJSON();
          break;
        case 'import':
          PM.io.pick();
          break;
        case 'template':
          PM.io.downloadTemplate();
          break;
        case 'clear-demo':
          ST.clearDemo();
          break;
        case 'reload-demo':
          S.reloadDemo();
          U.toast('Données de démonstration rechargées', 'success');
          ST.renderOffers();
          break;
        case 'wipe':
          if (await U.confirm('Effacer TOUTES les entreprises (démo et personnelles) ? Pensez à exporter une sauvegarde avant.', 'Tout effacer')) {
            PM.detail.close();
            S.replaceAll([], S.settings);
            U.toast('Toutes les entreprises ont été effacées', 'info');
          }
          break;
      }
    },

    async clearDemo() {
      if (!(await U.confirm('Effacer les 30 entreprises de démonstration ? Vos propres fiches sont conservées.', 'Effacer la démo'))) return;
      PM.detail.close();
      const n = S.clearDemo();
      U.toast(n + ' fiche(s) de démonstration effacée(s)', 'success');
      ST.renderOffers();
      ST.renderData();
    }
  });
})();
