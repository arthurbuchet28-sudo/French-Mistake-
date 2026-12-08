/* =========================================================================
   Import / export CSV (compatible Excel) et JSON (sauvegarde complète).
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  /* Colonnes d'export (et reconnues à l'import). Les alias permettent
     d'importer des fichiers aux en-têtes variés. */
  const COLUMNS = [
    { key: 'name', label: 'Entreprise', aliases: ['nom', 'raison sociale', 'societe', 'entreprise', 'nom entreprise', 'company', 'denomination'] },
    { key: 'address', label: 'Adresse', aliases: ['adresse', 'rue', 'adresse postale', 'address', 'voie'] },
    { key: 'postcode', label: 'Code postal', aliases: ['cp', 'code postal', 'codepostal', 'postcode', 'zip'] },
    { key: 'city', label: 'Ville', aliases: ['ville', 'commune', 'localite', 'city'] },
    { key: 'sector', label: 'Secteur', aliases: ['secteur', "secteur d'activite", 'activite', 'naf', 'libelle naf', 'sector'] },
    { key: 'size', label: 'Effectif', aliases: ['effectif', 'effectifs', 'salaries', 'nb salaries', 'tranche effectif', 'taille'] },
    { key: 'contactName', label: 'Contact', aliases: ['contact', 'nom contact', 'interlocuteur', 'nom du contact'] },
    { key: 'contactRole', label: 'Fonction', aliases: ['fonction', 'poste', 'role', 'titre'] },
    { key: 'phone', label: 'Téléphone', aliases: ['telephone', 'tel', 'tél', 'portable', 'mobile', 'phone'] },
    { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail', 'mail', 'courriel'] },
    { key: 'status', label: 'Statut', aliases: ['statut', 'etat', 'status'] },
    { key: 'lastContact', label: 'Dernier contact', aliases: ['dernier contact', 'date dernier contact', 'date contact'] },
    { key: 'nextDate', label: 'Date prochaine action', aliases: ['date prochaine action', 'prochaine action date', 'date relance', 'relance'] },
    { key: 'nextLabel', label: 'Prochaine action', aliases: ['prochaine action', 'action', 'a faire'] },
    { key: 'offers', label: 'Offres présentées', aliases: ['offres', 'offres presentees', 'produits', 'offre'] },
    { key: 'notes', label: 'Notes', aliases: ['notes', 'note', 'commentaire', 'commentaires', 'remarques'] },
    { key: 'lat', label: 'Latitude', aliases: ['latitude', 'lat'] },
    { key: 'lng', label: 'Longitude', aliases: ['longitude', 'lng', 'lon', 'long'] }
  ];
  const keyFor = (h) => {
    const n = U.normalize(h).replace(/[_.]/g, ' ').replace(/\s+/g, ' ');
    const col = COLUMNS.find((c) => U.normalize(c.label) === n || c.aliases.some((a) => U.normalize(a) === n));
    return col ? col.key : null;
  };

  /** Analyseur CSV : séparateur auto (; , tabulation), guillemets, retours ligne. */
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/)[0] || '';
    const delim = [';', ',', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [];
    let field = '';
    let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else q = false;
        } else field += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else field += ch;
    }
    if (field !== '' || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toSize(v) {
    const s = String(v || '').trim();
    if (!s) return '';
    if (PM.SIZES.includes(s)) return s;
    const n = parseInt(s.replace(/\s/g, ''), 10);
    if (isNaN(n)) {
      const m = s.match(/(\d+)/);
      return m ? toSize(m[1]) : '';
    }
    if (n < 10) return '1-9';
    if (n < 50) return '10-49';
    if (n < 250) return '50-249';
    return '250+';
  }

  function toStatus(v) {
    const n = U.normalize(v);
    if (!n) return 'todo';
    const direct = PM.STATUSES.find((s) => s.id === n || U.normalize(s.label) === n);
    if (direct) return direct.id;
    if (/client|signe|gagne/.test(n)) return 'client';
    if (/rdv|rendez/.test(n)) return 'meeting';
    if (/pas inter|refus|perdu|non inter/.test(n)) return 'lost';
    if (/contacte|appele|relance/.test(n)) return 'contacted';
    return 'todo';
  }

  function toNumber(v) {
    if (v == null || v === '') return null;
    const n = parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  /** Transforme les lignes CSV en fiches (et crée les offres inconnues). */
  function rowsToCompanies(rows) {
    const header = rows[0].map(keyFor);
    const newOffers = [];
    const offerByName = (name) => {
      const n = U.normalize(name);
      if (!n) return null;
      let o = S.settings.offers.concat(newOffers).find((x) => U.normalize(x.name) === n);
      if (!o) {
        const palette = ['#a78bfa', '#22d3ee', '#f472b6', '#a3e635', '#fb923c', '#38bdf8', '#e879f9', '#facc15'];
        o = { id: 'off-' + U.uid(), name: name.trim(), color: palette[(S.settings.offers.length + newOffers.length) % palette.length] };
        newOffers.push(o);
      }
      return o.id;
    };
    const companies = rows.slice(1).map((r) => {
      const v = {};
      header.forEach((k, i) => {
        if (k) v[k] = (r[i] || '').trim();
      });
      const status = toStatus(v.status);
      const lastContact = U.parseAnyDate(v.lastContact);
      return {
        id: U.uid(),
        name: v.name || '',
        address: v.address || '',
        postcode: (v.postcode || '').replace(/\.0$/, '').padStart(v.postcode && v.postcode.length === 4 ? 5 : 0, '0'),
        city: v.city || '',
        sector: v.sector || '',
        size: toSize(v.size),
        contact: { name: v.contactName || '', role: v.contactRole || '', phone: v.phone || '', email: v.email || '' },
        status,
        lastContact,
        nextAction: { date: U.parseAnyDate(v.nextDate), label: v.nextLabel || '' },
        offers: (v.offers || '').split(/[|,/+]/).map(offerByName).filter(Boolean),
        notes: v.notes || '',
        lat: toNumber(v.lat),
        lng: toNumber(v.lng),
        history: lastContact && status !== 'todo' ? [{ id: U.uid(), date: lastContact, type: { contacted: 'contact', meeting: 'rdv', client: 'signature' }[status] || 'contact', text: 'Importé (' + PM.STATUS[status].label + ')' }] : [],
        createdAt: U.today()
      };
    }).filter((c) => c.name);
    return { companies, newOffers, mapped: header.filter(Boolean).length, unknown: rows[0].filter((h, i) => !header[i]) };
  }

  const IO = (PM.io = {
    COLUMNS,
    parseCSV,
    rowsToCompanies,

    exportCSV(list) {
      list = list || S.companies;
      const lines = [COLUMNS.map((c) => c.label).join(';')];
      list.forEach((c) => {
        const vals = {
          name: c.name, address: c.address, postcode: c.postcode, city: c.city, sector: c.sector, size: c.size,
          contactName: c.contact.name, contactRole: c.contact.role, phone: c.contact.phone, email: c.contact.email,
          status: PM.STATUS[c.status].label,
          lastContact: c.lastContact ? U.formatDate(c.lastContact, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '',
          nextDate: c.nextAction.date ? U.formatDate(c.nextAction.date, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '',
          nextLabel: c.nextAction.label,
          offers: c.offers.map((id) => (S.offerById(id) || {}).name).filter(Boolean).join(' | '),
          notes: c.notes,
          lat: c.lat == null ? '' : String(c.lat).replace('.', ','),
          lng: c.lng == null ? '' : String(c.lng).replace('.', ',')
        };
        lines.push(COLUMNS.map((col) => csvCell(vals[col.key])).join(';'));
      });
      U.download('prospectmap01-entreprises-' + U.today() + '.csv', '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
      U.toast(list.length + ' entreprise(s) exportée(s) en CSV', 'success');
    },

    exportJSON() {
      const payload = { app: 'ProspectMap 01', version: 1, exportedAt: new Date().toISOString(), companies: S.companies, settings: S.settings };
      U.download('prospectmap01-sauvegarde-' + U.today() + '.json', JSON.stringify(payload, null, 2), 'application/json');
      U.toast('Sauvegarde JSON téléchargée', 'success');
    },

    downloadTemplate() {
      const head = COLUMNS.filter((c) => !['lat', 'lng'].includes(c.key)).map((c) => c.label);
      const ex = ['Exemple SARL', '12 rue de la République', '01000', 'Bourg-en-Bresse', 'Commerce', '12', 'Jean Exemple', 'Gérant', '04 65 71 00 00', 'contact@exemple.example', 'À contacter', '', '15/01/2027', 'Premier appel', 'Audit & diagnostic', 'Trouvé via la CCI'];
      U.download('modele-import-prospectmap01.csv', '﻿' + head.join(';') + '\r\n' + ex.map(csvCell).join(';') + '\r\n', 'text/csv;charset=utf-8');
    },

    /** Lecture d'un fichier choisi par l'utilisateur (CSV ou JSON). */
    async readFile(file) {
      const text = await file.text();
      if (/\.json$/i.test(file.name) || /^\s*[{[]/.test(text)) {
        const json = JSON.parse(text);
        const companies = Array.isArray(json) ? json : json.companies;
        if (!Array.isArray(companies)) throw new Error('Fichier JSON non reconnu');
        return { kind: 'json', companies: companies.map(S.sanitize), settings: Array.isArray(json) ? null : json.settings, newOffers: [] };
      }
      if (/\.xlsx?$/i.test(file.name)) throw new Error('Fichier Excel : enregistrez-le d\'abord au format « CSV UTF-8 » (Fichier › Enregistrer sous).');
      const rows = parseCSV(text);
      if (rows.length < 2) throw new Error('Le fichier ne contient aucune ligne de données');
      const res = rowsToCompanies(rows);
      if (!res.mapped || !rows[0].map(keyFor).includes('name')) throw new Error('Colonne « Entreprise » (ou « Nom ») introuvable dans l\'en-tête');
      return Object.assign({ kind: 'csv' }, res);
    },

    /** Géocode les fiches sans coordonnées, avec progression. */
    async geocodeMissing(companies, onProgress) {
      const todo = companies.filter((c) => c.lat == null && (c.address || c.city || c.postcode));
      let ok = 0;
      for (let i = 0; i < todo.length; i++) {
        const c = todo[i];
        try {
          const r = await PM.geocode.best([c.address, c.postcode, c.city].filter(Boolean).join(' '));
          if (r) {
            c.lat = r.lat;
            c.lng = r.lng;
            if (!c.city) c.city = r.city;
            if (!c.postcode) c.postcode = r.postcode;
            ok++;
          }
        } catch (e) {
          /* on continue */
        }
        onProgress && onProgress(i + 1, todo.length);
        await new Promise((r) => setTimeout(r, 60)); // respect du service public
      }
      return { total: todo.length, ok };
    },

    /* ------------ Interface d'import ------------ */
    pending: null,

    init() {
      const input = U.$('#import-file');
      input.addEventListener('change', async () => {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        try {
          IO.pending = await IO.readFile(file);
          IO.showPreview(file.name);
        } catch (e) {
          U.toast(e.message || 'Fichier illisible', 'error');
        }
      });
      U.$('#import-modal').addEventListener('click', async (e) => {
        if (e.target.id === 'import-modal' || e.target.closest('[data-act="cancel"]')) return IO.closeModal();
        const a = e.target.closest('[data-import]');
        if (a) IO.run(a.dataset.import);
      });
    },

    pick() {
      U.$('#import-file').click();
    },

    showPreview(name) {
      const p = IO.pending;
      const noGeo = p.companies.filter((c) => c.lat == null).length;
      U.$('#import-body').innerHTML = `
        <p class="import-file">${U.escape(name)}</p>
        <div class="import-stats">
          <div><b>${p.companies.length}</b><span>entreprises</span></div>
          <div><b>${noGeo}</b><span>à géocoder</span></div>
          <div><b>${p.newOffers.length}</b><span>nouvelle(s) offre(s)</span></div>
        </div>
        ${p.unknown && p.unknown.length ? `<p class="muted small">Colonnes ignorées : ${p.unknown.map(U.escape).join(', ')}</p>` : ''}
        <div class="import-preview">${p.companies.slice(0, 5).map((c) => `<div><span class="dot" style="background:${PM.STATUS[c.status].color}"></span><b>${U.escape(c.name)}</b><span>${U.escape(c.city || '—')}</span></div>`).join('')}${p.companies.length > 5 ? `<div class="muted">… et ${p.companies.length - 5} autre(s)</div>` : ''}</div>
        <div class="progress" hidden><div class="progress-bar"><span></span></div><p class="muted small progress-text"></p></div>`;
      U.$('#import-actions').hidden = false;
      U.$('#import-modal').classList.add('open');
    },

    async run(mode) {
      const p = IO.pending;
      if (!p) return;
      if (mode === 'replace') {
        const ok = await U.confirm('Remplacer toutes vos entreprises actuelles par celles du fichier ?', 'Remplacer');
        if (!ok) return;
      }
      U.$('#import-actions').hidden = true;
      const prog = U.$('#import-body .progress');
      prog.hidden = false;
      const bar = prog.querySelector('.progress-bar span');
      const txt = prog.querySelector('.progress-text');
      const res = await IO.geocodeMissing(p.companies, (i, n) => {
        bar.style.width = (i / n) * 100 + '%';
        txt.textContent = 'Géocodage des adresses : ' + i + ' / ' + n;
      });
      bar.style.width = '100%';
      if (p.newOffers.length) S.data.settings.offers.push(...p.newOffers);
      if (mode === 'replace') S.replaceAll(p.companies, p.kind === 'json' ? p.settings : S.settings);
      else S.addMany(p.companies);
      S.emit('settings');
      const miss = res.total - res.ok;
      U.toast(p.companies.length + ' entreprise(s) importée(s)' + (miss ? ' — ' + miss + ' adresse(s) non localisée(s)' : ''), miss ? 'info' : 'success');
      IO.pending = null;
      IO.closeModal();
      PM.map.fitAin();
    },

    closeModal() {
      U.$('#import-modal').classList.remove('open');
      IO.pending = null;
    }
  });
})();
