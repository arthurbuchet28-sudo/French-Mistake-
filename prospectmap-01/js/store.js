/* =========================================================================
   Store : état de l'application, persistance localStorage, événements.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;

  const KEY = 'prospectmap01:data:v1';
  const DEFAULT_START = { label: 'Bourg-en-Bresse (Hôtel de ville)', lat: 46.2049, lng: 5.2253 };

  const listeners = {};

  const S = (PM.store = {
    data: { companies: [], settings: {} },

    /* État d'interface (non sauvegardé, sauf indication) */
    ui: {
      filters: { q: '', statuses: [], sector: '', size: '', city: '', offer: '', thisWeek: false },
      sort: 'nextAction',
      tour: [], // ids des entreprises sélectionnées pour la tournée
      heatmap: false
    },

    on(evt, fn) {
      (listeners[evt] = listeners[evt] || []).push(fn);
    },
    emit(evt, payload) {
      (listeners[evt] || []).forEach((fn) => {
        try {
          fn(payload);
        } catch (e) {
          console.error('[ProspectMap] listener', evt, e);
        }
      });
    },

    defaultSettings() {
      return { offers: [], start: Object.assign({}, DEFAULT_START), confidential: false, dashboardCollapsed: false };
    },

    load() {
      let raw = null;
      try {
        raw = JSON.parse(localStorage.getItem(KEY));
      } catch (e) {
        console.warn('Sauvegarde illisible, réinitialisation', e);
      }
      if (raw && Array.isArray(raw.companies)) {
        S.data = { companies: raw.companies.map(S.sanitize), settings: Object.assign(S.defaultSettings(), raw.settings || {}) };
        S.firstRun = false;
      } else {
        const demo = PM.buildDemoData();
        S.data = { companies: demo.companies, settings: Object.assign(S.defaultSettings(), { offers: demo.offers }) };
        S.firstRun = true;
        S.save();
      }
    },

    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(S.data));
        return true;
      } catch (e) {
        U.toast('Impossible de sauvegarder (stockage du navigateur plein ou bloqué).', 'error');
        return false;
      }
    },

    /** Complète une fiche avec les champs manquants (données importées, anciennes versions). */
    sanitize(c) {
      const out = Object.assign(
        {
          id: U.uid(), name: '', address: '', postcode: '', city: '', sector: '', size: '',
          lat: null, lng: null, status: 'todo', lastContact: '', notes: '', offers: [], history: [],
          createdAt: U.today()
        },
        c
      );
      out.contact = Object.assign({ name: '', role: '', phone: '', email: '' }, c.contact || {});
      out.nextAction = Object.assign({ date: '', label: '' }, c.nextAction || {});
      if (!PM.STATUS[out.status]) out.status = 'todo';
      out.lat = out.lat == null || out.lat === '' ? null : +out.lat;
      out.lng = out.lng == null || out.lng === '' ? null : +out.lng;
      if (!Array.isArray(out.offers)) out.offers = [];
      if (!Array.isArray(out.history)) out.history = [];
      return out;
    },

    get companies() {
      return S.data.companies;
    },
    get settings() {
      return S.data.settings;
    },

    byId(id) {
      return S.data.companies.find((c) => c.id === id);
    },

    offerById(id) {
      return S.data.settings.offers.find((o) => o.id === id);
    },

    addCompany(c) {
      const comp = S.sanitize(Object.assign({ id: U.uid(), createdAt: U.today() }, c));
      S.data.companies.push(comp);
      S.save();
      S.emit('companies', { type: 'add', id: comp.id });
      return comp;
    },

    /** Met à jour une fiche. Un changement de statut ajoute automatiquement une entrée d'historique. */
    updateCompany(id, patch) {
      const c = S.byId(id);
      if (!c) return null;
      const prevStatus = c.status;
      Object.assign(c, patch);
      if (patch.contact) c.contact = Object.assign({}, c.contact, patch.contact);
      if (patch.nextAction) c.nextAction = Object.assign({}, patch.nextAction);
      if (patch.status && patch.status !== prevStatus) {
        const type = { contacted: 'contact', meeting: 'rdv', client: 'signature' }[patch.status] || 'note';
        c.history.unshift({
          id: U.uid(),
          date: U.today(),
          type,
          text: 'Statut : ' + PM.STATUS[prevStatus].label + ' → ' + PM.STATUS[patch.status].label
        });
        if (patch.status !== 'todo' && !patch.lastContact) c.lastContact = U.today();
      }
      S.save();
      S.emit('companies', { type: 'update', id });
      return c;
    },

    logActivity(id, type, text, date) {
      const c = S.byId(id);
      if (!c) return;
      const d = date || U.today();
      c.history.unshift({ id: U.uid(), date: d, type, text });
      c.history.sort((a, b) => b.date.localeCompare(a.date));
      if (type !== 'note' && (!c.lastContact || d > c.lastContact)) c.lastContact = d;
      if (type === 'contact' && c.status === 'todo') c.status = 'contacted';
      S.save();
      S.emit('companies', { type: 'update', id });
    },

    deleteCompany(id) {
      S.data.companies = S.data.companies.filter((c) => c.id !== id);
      S.ui.tour = S.ui.tour.filter((t) => t !== id);
      S.save();
      S.emit('companies', { type: 'delete', id });
      S.emit('tour');
    },

    replaceAll(companies, settings) {
      S.data.companies = companies.map(S.sanitize);
      if (settings) S.data.settings = Object.assign(S.defaultSettings(), settings);
      S.ui.tour = [];
      S.save();
      S.emit('settings');
      S.emit('companies', { type: 'reset' });
      S.emit('tour');
    },

    addMany(companies) {
      companies.forEach((c) => S.data.companies.push(S.sanitize(c)));
      S.save();
      S.emit('companies', { type: 'reset' });
    },

    clearDemo() {
      const before = S.data.companies.length;
      S.data.companies = S.data.companies.filter((c) => !c.demo);
      const demoIds = new Set(PM.DEMO_OFFERS.map((o) => o.id));
      const used = new Set(S.data.companies.flatMap((c) => c.offers));
      // On retire les offres de démo inutilisées
      S.data.settings.offers = S.data.settings.offers.filter((o) => !demoIds.has(o.id) || used.has(o.id));
      S.ui.tour = S.ui.tour.filter((id) => S.byId(id));
      S.save();
      S.emit('settings');
      S.emit('companies', { type: 'reset' });
      S.emit('tour');
      return before - S.data.companies.length;
    },

    reloadDemo() {
      const demo = PM.buildDemoData();
      const own = S.data.companies.filter((c) => !c.demo);
      S.data.companies = own.concat(demo.companies);
      demo.offers.forEach((o) => {
        if (!S.offerById(o.id)) S.data.settings.offers.push(o);
      });
      S.save();
      S.emit('settings');
      S.emit('companies', { type: 'reset' });
    },

    hasDemo() {
      return S.data.companies.some((c) => c.demo);
    },

    updateSettings(patch) {
      Object.assign(S.data.settings, patch);
      S.save();
      S.emit('settings', patch);
    },

    /* ---------- Filtres ---------- */
    setFilters(patch) {
      Object.assign(S.ui.filters, patch);
      S.emit('filters');
    },
    resetFilters() {
      S.ui.filters = { q: '', statuses: [], sector: '', size: '', city: '', offer: '', thisWeek: false };
      S.emit('filters');
    },
    activeFilterCount() {
      const f = S.ui.filters;
      return (f.q ? 1 : 0) + (f.statuses.length ? 1 : 0) + ['sector', 'size', 'city', 'offer'].filter((k) => f[k]).length + (f.thisWeek ? 1 : 0);
    },

    matches(c, f) {
      f = f || S.ui.filters;
      if (f.statuses.length && !f.statuses.includes(c.status)) return false;
      if (f.sector && c.sector !== f.sector) return false;
      if (f.size && c.size !== f.size) return false;
      if (f.city && c.city !== f.city) return false;
      if (f.offer && !c.offers.includes(f.offer)) return false;
      if (f.thisWeek && !U.isThisWeek(c.nextAction.date)) return false;
      if (f.q) {
        const q = U.normalize(f.q);
        const hay = U.normalize([c.name, c.city, c.sector, c.address, c.postcode, c.notes, c.nextAction.label, S.settings.confidential ? '' : c.contact.name].join(' '));
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    },

    filtered() {
      return S.data.companies.filter((c) => S.matches(c));
    },

    /* ---------- Tournée ---------- */
    toggleTour(id, force) {
      const has = S.ui.tour.includes(id);
      const want = force == null ? !has : force;
      if (want && !has) S.ui.tour.push(id);
      if (!want && has) S.ui.tour = S.ui.tour.filter((t) => t !== id);
      S.emit('tour');
    },
    clearTour() {
      S.ui.tour = [];
      S.emit('tour');
    }
  });
})();
