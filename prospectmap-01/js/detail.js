/* =========================================================================
   Fiche entreprise (panneau de droite) + formulaire d'ajout / modification.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  const ICON = {
    phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    route: '<svg viewBox="0 0 24 24"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/></svg>',
    tour: '<svg viewBox="0 0 24 24"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>'
  };
  PM.ICON = ICON;

  const DT = (PM.detail = {
    currentId: null,

    init() {
      U.$('#drawer').addEventListener('click', DT.onDrawerClick);
      U.$('#drawer').addEventListener('submit', DT.onDrawerSubmit);
      S.on('companies', (e) => {
        if (!DT.currentId) return;
        if (e && e.type === 'delete' && e.id === DT.currentId) return DT.close();
        if (S.byId(DT.currentId)) DT.render();
      });
      S.on('tour', () => DT.currentId && DT.render());
      S.on('settings', () => DT.currentId && DT.render());
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (U.$('#form-modal').classList.contains('open')) DT.closeForm();
          else if (DT.currentId) DT.close();
        }
      });
      DT.initForm();
    },

    open(id, opts) {
      opts = opts || {};
      DT.currentId = id;
      DT.render();
      document.body.classList.add('drawer-open');
      U.$('#drawer').classList.add('open');
      U.$('#drawer').scrollTop = 0;
      PM.map.highlight(id);
      U.$$('.company-item').forEach((el) => el.classList.toggle('selected', el.dataset.id === id));
      const item = U.$(`.company-item[data-id="${id}"]`);
      if (item) {
        // Défilement de la liste uniquement (scrollIntoView ferait défiler toute la page)
        const list = U.$('#company-list');
        const top = item.offsetTop - list.offsetTop;
        if (top < list.scrollTop || top + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTo({ top: top - 60, behavior: 'smooth' });
      }
      if (opts.fly) PM.map.flyTo(id);
      if (window.innerWidth <= 900) document.body.classList.add('sidebar-hidden');
    },

    close() {
      DT.currentId = null;
      document.body.classList.remove('drawer-open');
      U.$('#drawer').classList.remove('open');
      PM.map.highlight(null);
      U.$$('.company-item.selected').forEach((el) => el.classList.remove('selected'));
    },

    render() {
      const c = S.byId(DT.currentId);
      if (!c) return;
      const st = PM.STATUS[c.status];
      const na = c.nextAction;
      const inTour = S.ui.tour.includes(c.id);
      const offers = S.settings.offers;
      const late = na.date && U.isOverdue(na.date);
      const gmaps = c.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}` : '#';

      U.$('#drawer-content').innerHTML = `
        <header class="dr-head" style="--c:${st.color}">
          <div class="dr-avatar">${U.escape(U.initials(c.name))}</div>
          <div class="dr-title">
            <h2>${U.escape(c.name)}</h2>
            <p>${U.escape([c.sector, c.city].filter(Boolean).join(' · ') || '—')}${c.demo ? ' <span class="demo-tag">démo</span>' : ''}</p>
          </div>
          <button class="icon-btn" data-act="close" aria-label="Fermer la fiche">${ICON.close}</button>
        </header>

        <div class="status-seg" role="radiogroup" aria-label="Statut">
          ${PM.STATUSES.map((s) => `<button role="radio" aria-checked="${s.id === c.status}" class="${s.id === c.status ? 'on' : ''}" data-status="${s.id}" style="--c:${s.color}">${s.label}</button>`).join('')}
        </div>

        <div class="quick-actions">
          <a class="qa ${c.contact.phone ? '' : 'disabled'}" href="${c.contact.phone ? 'tel:' + c.contact.phone.replace(/\s/g, '') : '#'}">${ICON.phone}<span>Appeler</span></a>
          <a class="qa ${c.contact.email ? '' : 'disabled'}" href="${c.contact.email ? 'mailto:' + U.escape(c.contact.email) : '#'}">${ICON.mail}<span>E-mail</span></a>
          <a class="qa ${c.lat != null ? '' : 'disabled'}" href="${gmaps}" target="_blank" rel="noopener">${ICON.route}<span>Y aller</span></a>
          <button class="qa ${inTour ? 'on' : ''}" data-act="tour" ${c.lat == null ? 'disabled' : ''}>${ICON.tour}<span>${inTour ? 'Étape ' + (S.ui.tour.indexOf(c.id) + 1) : 'Tournée'}</span></button>
        </div>

        <section class="card next-card ${na.date ? (late ? 'late' : U.isThisWeek(na.date) ? 'week' : '') : 'empty'}">
          <div class="card-label">Prochaine action</div>
          ${
            na.date || na.label
              ? `<div class="next-row">
                   <div><div class="next-when">${na.date ? U.formatDate(na.date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date à définir'}${na.date ? ` <em>(${U.relativeDay(na.date)})</em>` : ''}</div>
                   <div class="next-what">${U.escape(na.label || '—')}</div></div>
                   <button class="btn btn-sm btn-success" data-act="done" title="Marquer comme fait et l'ajouter à l'historique">${ICON.check} Fait</button>
                 </div>`
              : '<div class="muted">Aucune action planifiée. <button class="link" data-act="edit">Planifier</button></div>'
          }
        </section>

        <section class="card">
          <div class="info-grid">
            <div><span class="card-label">Adresse</span><p>${U.escape(c.address || '—')}<br>${U.escape([c.postcode, c.city].filter(Boolean).join(' '))}${c.lat == null ? '<br><span class="warn">Non localisée sur la carte</span>' : ''}</p></div>
            <div><span class="card-label">Effectif</span><p>${c.size ? U.escape(c.size) + ' salariés' : '—'}</p></div>
            <div><span class="card-label">Secteur</span><p>${U.escape(c.sector || '—')}</p></div>
            <div><span class="card-label">Dernier contact</span><p>${c.lastContact ? U.formatDate(c.lastContact) + `<br><em class="muted">${U.relativeDay(c.lastContact)}</em>` : 'Jamais'}</p></div>
          </div>
        </section>

        <section class="card contact-card">
          <div class="card-label">Contact</div>
          <div class="contact-row">
            <div class="contact-avatar sensitive">${U.escape(U.initials(c.contact.name))}</div>
            <div>
              <div class="contact-name"><span class="sensitive">${U.escape(c.contact.name || '—')}</span></div>
              <div class="muted">${U.escape(c.contact.role || '')}</div>
            </div>
          </div>
          <div class="contact-lines">
            <div>${ICON.phone}<span class="sensitive">${U.escape(c.contact.phone || '—')}</span></div>
            <div>${ICON.mail}<span class="sensitive">${U.escape(c.contact.email || '—')}</span></div>
          </div>
        </section>

        <section class="card">
          <div class="card-label">Offres présentées</div>
          <div class="offer-toggles">
            ${offers.length ? offers.map((o) => `<button class="offer-chip ${c.offers.includes(o.id) ? 'on' : ''}" data-offer="${o.id}" style="--c:${o.color}"><i></i>${U.escape(o.name)}</button>`).join('') : '<span class="muted">Définissez vos offres dans les paramètres.</span>'}
          </div>
        </section>

        ${c.notes ? `<section class="card"><div class="card-label">Notes</div><p class="notes">${U.escape(c.notes)}</p></section>` : ''}

        <section class="card">
          <div class="card-label">Historique <span class="muted">(${c.history.length})</span></div>
          <form class="log-form" data-form="log">
            <select name="type" aria-label="Type">
              <option value="contact">Contact</option><option value="rdv">Rendez-vous</option><option value="signature">Signature</option><option value="note">Note</option>
            </select>
            <input name="text" placeholder="Ex. : appel, devis envoyé…" aria-label="Description" required>
            <input name="date" type="date" value="${U.today()}" aria-label="Date">
            <button class="btn btn-primary btn-sm" type="submit">Ajouter</button>
          </form>
          <ol class="timeline">
            ${
              c.history.length
                ? c.history
                    .map((h) => {
                      const t = PM.HISTORY_TYPES[h.type] || PM.HISTORY_TYPES.note;
                      return `<li style="--c:${t.color}"><span class="tl-dot"></span><div><div class="tl-head"><b>${t.label}</b><span>${U.formatDate(h.date)}</span></div><p>${U.escape(h.text)}</p></div></li>`;
                    })
                    .join('')
                : '<li class="muted empty-tl">Aucun échange enregistré.</li>'
            }
          </ol>
        </section>

        <footer class="dr-foot">
          <button class="btn btn-ghost" data-act="delete">${ICON.trash} Supprimer</button>
          <button class="btn btn-primary" data-act="edit">${ICON.edit} Modifier</button>
        </footer>`;
    },

    onDrawerClick(e) {
      const c = S.byId(DT.currentId);
      const st = e.target.closest('[data-status]');
      if (st && c) {
        if (st.dataset.status !== c.status) {
          S.updateCompany(c.id, { status: st.dataset.status });
          U.toast(c.name + ' → ' + PM.STATUS[st.dataset.status].label, 'success');
        }
        return;
      }
      const off = e.target.closest('[data-offer]');
      if (off && c) {
        const id = off.dataset.offer;
        S.updateCompany(c.id, { offers: c.offers.includes(id) ? c.offers.filter((x) => x !== id) : c.offers.concat(id) });
        return;
      }
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.classList.contains('disabled')) return e.preventDefault();
      switch (a.dataset.act) {
        case 'close':
          DT.close();
          break;
        case 'tour':
          S.toggleTour(c.id);
          break;
        case 'edit':
          DT.openForm(c.id);
          break;
        case 'done': {
          const label = c.nextAction.label || 'Action réalisée';
          S.logActivity(c.id, /rdv|rendez/i.test(label) ? 'rdv' : 'contact', label);
          S.updateCompany(c.id, { nextAction: { date: '', label: '' } });
          U.toast('Action enregistrée dans l\'historique', 'success');
          break;
        }
        case 'delete':
          U.confirm('Supprimer définitivement « ' + c.name + ' » ?', 'Supprimer').then((ok) => {
            if (ok) {
              S.deleteCompany(c.id);
              U.toast('Entreprise supprimée', 'info');
            }
          });
          break;
      }
    },

    onDrawerSubmit(e) {
      if (e.target.dataset.form !== 'log') return;
      e.preventDefault();
      const fd = new FormData(e.target);
      const text = String(fd.get('text') || '').trim();
      if (!text) return;
      S.logActivity(DT.currentId, fd.get('type'), text, fd.get('date') || U.today());
      U.toast('Échange ajouté à l\'historique', 'success');
    },

    /* =================== Formulaire =================== */
    initForm() {
      const form = U.$('#company-form');
      U.$('#f-status-radios').innerHTML = PM.STATUSES.map(
        (s) => `<label class="radio-chip" style="--c:${s.color}"><input type="radio" name="status" value="${s.id}"><span><i></i>${s.label}</span></label>`
      ).join('');
      U.$('#f-size-radios').innerHTML = PM.SIZES.map((s) => `<label class="radio-chip"><input type="radio" name="size" value="${s}"><span>${s}</span></label>`).join('');

      U.$('#form-modal').addEventListener('click', (e) => {
        if (e.target.id === 'form-modal' || e.target.closest('[data-act="cancel"]')) DT.closeForm();
      });
      form.addEventListener('submit', DT.submitForm);

      const addr = form.elements.address;
      const sug = U.$('#addr-suggest');
      let reqId = 0;
      const doSuggest = U.debounce(async () => {
        const q = [addr.value, form.elements.postcode.value, form.elements.city.value].filter(Boolean).join(' ');
        if (addr.value.trim().length < 3) return (sug.innerHTML = '');
        const my = ++reqId;
        try {
          const res = await PM.geocode.search(q, 6);
          if (my !== reqId) return;
          sug.innerHTML = res
            .map((r, i) => `<button type="button" data-i="${i}" class="${r.depcode === '01' ? '' : 'out'}">${ICON.pin}<span>${U.escape(r.label)}</span>${r.depcode !== '01' ? '<em>hors Ain</em>' : ''}</button>`)
            .join('');
          sug._results = res;
        } catch (err) {
          sug.innerHTML = '';
        }
      }, 250);
      addr.addEventListener('input', () => {
        DT.setGeo(null);
        doSuggest();
      });
      addr.addEventListener('blur', () => setTimeout(() => (sug.innerHTML = ''), 200));
      sug.addEventListener('mousedown', (e) => e.preventDefault());
      sug.addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]');
        if (!b) return;
        DT.applyGeo(sug._results[+b.dataset.i]);
        sug.innerHTML = '';
      });
      ['postcode', 'city'].forEach((n) => form.elements[n].addEventListener('input', () => DT.setGeo(null)));

      U.$('#geo-locate').addEventListener('click', () => DT.geocodeForm(true));
      U.$('#geo-pick').addEventListener('click', () => {
        const modal = U.$('#form-modal');
        modal.classList.add('picking-hidden');
        U.toast('Cliquez sur la carte pour placer l\'entreprise', 'info');
        PM.map.startPick(async (ll) => {
          modal.classList.remove('picking-hidden');
          DT.setGeo(ll, 'Position choisie sur la carte');
          DT.reverseFill(ll);
        });
      });
      U.$('#f-offers').addEventListener('click', (e) => {
        const b = e.target.closest('[data-offer]');
        if (b) b.classList.toggle('on');
      });
    },

    setGeo(ll, label) {
      const form = U.$('#company-form');
      form.elements.lat.value = ll ? ll.lat : '';
      form.elements.lng.value = ll ? ll.lng : '';
      const el = U.$('#geo-status');
      if (ll) {
        el.className = 'geo-status ok';
        el.innerHTML = `${ICON.check}<span>${U.escape(label || 'Localisée')} <em>${(+ll.lat).toFixed(4)}, ${(+ll.lng).toFixed(4)}</em></span>`;
      } else {
        el.className = 'geo-status';
        el.innerHTML = '<span>Adresse non encore localisée : elle le sera automatiquement à l\'enregistrement.</span>';
      }
    },

    applyGeo(r) {
      const form = U.$('#company-form');
      if (r.address) form.elements.address.value = r.address;
      form.elements.postcode.value = r.postcode;
      form.elements.city.value = r.city;
      DT.setGeo({ lat: r.lat, lng: r.lng }, r.label);
      if (r.depcode && r.depcode !== '01') U.toast('Attention : cette adresse est hors du département de l\'Ain.', 'info');
    },

    async reverseFill(ll) {
      const form = U.$('#company-form');
      try {
        const r = await PM.geocode.reverse(ll.lat, ll.lng);
        if (!r) return DT.setGeo(ll, 'Position choisie (aucune adresse connue à proximité)');
        if (!form.elements.address.value && r.address) form.elements.address.value = r.address;
        if (!form.elements.postcode.value) form.elements.postcode.value = r.postcode;
        if (!form.elements.city.value) form.elements.city.value = r.city;
        DT.setGeo(ll, 'Près de : ' + r.label);
      } catch (e) {
        /* hors ligne : on garde les coordonnées */
      }
    },

    async geocodeForm(interactive) {
      const form = U.$('#company-form');
      const q = [form.elements.address.value, form.elements.postcode.value, form.elements.city.value].filter((s) => s && s.trim()).join(' ');
      if (q.trim().length < 3) {
        if (interactive) U.toast('Saisissez une adresse ou une ville', 'info');
        return null;
      }
      const btn = U.$('#geo-locate');
      btn.classList.add('loading');
      try {
        const r = await PM.geocode.best(q);
        if (!r) {
          if (interactive) U.toast('Adresse introuvable. Précisez-la ou placez l\'entreprise sur la carte.', 'error');
          return null;
        }
        DT.applyGeo(r);
        return r;
      } catch (e) {
        if (interactive) U.toast('Service de géocodage injoignable (connexion ?).', 'error');
        return null;
      } finally {
        btn.classList.remove('loading');
      }
    },

    openForm(id, opts) {
      opts = opts || {};
      const c = id ? S.byId(id) : null;
      const form = U.$('#company-form');
      form.reset();
      form.dataset.id = id || '';
      U.$('#form-title').textContent = c ? 'Modifier la fiche' : 'Nouvelle entreprise';
      U.$('#form-submit').textContent = c ? 'Enregistrer' : 'Ajouter à la carte';
      const v = c || { status: 'todo', contact: {}, nextAction: {}, offers: [] };
      const set = (n, val) => (form.elements[n].value = val == null ? '' : val);
      set('name', v.name);
      set('address', v.address);
      set('postcode', v.postcode);
      set('city', v.city);
      set('sector', v.sector);
      set('contactName', v.contact.name);
      set('contactRole', v.contact.role);
      set('phone', v.contact.phone);
      set('email', v.contact.email);
      set('lastContact', v.lastContact);
      set('nextDate', v.nextAction.date);
      set('nextLabel', v.nextAction.label);
      set('notes', v.notes);
      form.querySelector(`input[name="status"][value="${v.status}"]`).checked = true;
      const sz = form.querySelector(`input[name="size"][value="${v.size}"]`);
      if (sz) sz.checked = true;
      U.$('#f-offers').innerHTML = S.settings.offers.length
        ? S.settings.offers.map((o) => `<button type="button" class="offer-chip ${v.offers.includes(o.id) ? 'on' : ''}" data-offer="${o.id}" style="--c:${o.color}"><i></i>${U.escape(o.name)}</button>`).join('')
        : '<span class="muted">Aucune offre : ajoutez-en dans les paramètres.</span>';
      DT.setGeo(c && c.lat != null ? { lat: c.lat, lng: c.lng } : null, c ? 'Position actuelle' : '');
      if (opts.at) {
        DT.setGeo(opts.at, 'Position choisie sur la carte');
        DT.reverseFill(opts.at);
      }
      U.$('#addr-suggest').innerHTML = '';
      U.$('#form-modal').classList.add('open');
      setTimeout(() => form.elements.name.focus(), 120);
    },

    closeForm() {
      U.$('#form-modal').classList.remove('open', 'picking-hidden');
      PM.map.stopPick();
    },

    async submitForm(e) {
      e.preventDefault();
      const form = e.target;
      const el = form.elements;
      if (!el.name.value.trim()) {
        el.name.focus();
        return U.toast('Le nom de l\'entreprise est obligatoire', 'error');
      }
      if (el.email.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.email.value.trim())) {
        el.email.focus();
        return U.toast('Adresse e-mail invalide', 'error');
      }
      const btn = U.$('#form-submit');
      btn.disabled = true;
      try {
        if (!el.lat.value && (el.address.value || el.city.value)) await DT.geocodeForm(false);
        const data = {
          name: el.name.value.trim(),
          address: el.address.value.trim(),
          postcode: el.postcode.value.trim(),
          city: el.city.value.trim(),
          sector: el.sector.value.trim(),
          size: (form.querySelector('input[name="size"]:checked') || {}).value || '',
          status: form.querySelector('input[name="status"]:checked').value,
          lat: el.lat.value ? +el.lat.value : null,
          lng: el.lng.value ? +el.lng.value : null,
          contact: { name: el.contactName.value.trim(), role: el.contactRole.value.trim(), phone: el.phone.value.trim(), email: el.email.value.trim() },
          lastContact: el.lastContact.value,
          nextAction: { date: el.nextDate.value, label: el.nextLabel.value.trim() },
          notes: el.notes.value.trim(),
          offers: U.$$('#f-offers .offer-chip.on').map((b) => b.dataset.offer)
        };
        const id = form.dataset.id;
        let comp;
        if (id) {
          comp = S.updateCompany(id, data);
          U.toast('Fiche mise à jour', 'success');
        } else {
          if (data.status !== 'todo') data.history = [{ id: U.uid(), date: data.lastContact || U.today(), type: { contacted: 'contact', meeting: 'rdv', client: 'signature' }[data.status] || 'note', text: 'Fiche créée (' + PM.STATUS[data.status].label + ')' }];
          comp = S.addCompany(data);
          U.toast(data.lat != null ? 'Entreprise ajoutée sur la carte' : 'Entreprise ajoutée (non localisée)', data.lat != null ? 'success' : 'info');
        }
        DT.closeForm();
        DT.open(comp.id, { fly: comp.lat != null });
      } finally {
        btn.disabled = false;
      }
    }
  });
})();
