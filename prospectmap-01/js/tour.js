/* =========================================================================
   Planification de tournée.
   1) Ordre optimisé via le service OSRM (problème du voyageur de commerce,
      distances routières réelles) ;
   2) repli hors ligne : plus proche voisin + amélioration 2-opt à vol
      d'oiseau, tracé en lignes droites.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  let route = null; // { order:[ids], legs:[{distance,duration}], geometry:[[lat,lng]], distance, duration, mode }

  function points() {
    const st = S.settings.start;
    const stops = S.ui.tour.map((id) => S.byId(id)).filter((c) => c && c.lat != null);
    return { start: { lat: st.lat, lng: st.lng, name: st.label }, stops };
  }

  /** Repli local : plus proche voisin puis 2-opt. */
  function localOrder(start, stops, roundtrip) {
    const pts = [start].concat(stops);
    const d = (i, j) => U.distanceKm(pts[i], pts[j]);
    const remaining = stops.map((_, i) => i + 1);
    const order = [0];
    while (remaining.length) {
      const last = order[order.length - 1];
      let best = 0;
      remaining.forEach((r, k) => {
        if (d(last, r) < d(last, remaining[best])) best = k;
      });
      order.push(remaining.splice(best, 1)[0]);
    }
    const len = (o) => {
      let s = 0;
      for (let i = 0; i < o.length - 1; i++) s += d(o[i], o[i + 1]);
      return s + (roundtrip ? d(o[o.length - 1], 0) : 0);
    };
    let improved = true;
    let guard = 0;
    while (improved && guard++ < 200) {
      improved = false;
      for (let i = 1; i < order.length - 1; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const cand = order.slice(0, i).concat(order.slice(i, j + 1).reverse(), order.slice(j + 1));
          if (len(cand) + 1e-9 < len(order)) {
            order.splice(0, order.length, ...cand);
            improved = true;
          }
        }
      }
    }
    const seq = order.slice(1).map((i) => pts[i]);
    const legs = [];
    let prev = start;
    seq.concat(roundtrip ? [start] : []).forEach((p) => {
      const km = U.distanceKm(prev, p) * 1.3; // facteur route / vol d'oiseau
      legs.push({ distance: km * 1000, duration: (km / 60) * 3600 });
      prev = p;
    });
    const geometry = [start].concat(seq, roundtrip ? [start] : []).map((p) => [p.lat, p.lng]);
    return { stops: seq, legs, geometry, mode: 'estimation' };
  }

  async function osrmOrder(start, stops, roundtrip) {
    const pts = [start].concat(stops);
    const coords = pts.map((p) => p.lng.toFixed(6) + ',' + p.lat.toFixed(6)).join(';');
    const url = `https://router.project-osrm.org/trip/v1/driving/${coords}?source=first&roundtrip=${roundtrip}${roundtrip ? '' : '&destination=any'}&overview=full&geometries=geojson`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (json.code !== 'Ok') throw new Error(json.code);
    const trip = json.trips[0];
    const seq = new Array(pts.length);
    json.waypoints.forEach((w, i) => (seq[w.waypoint_index] = i));
    const ordered = seq.slice(1).map((i) => pts[i]);
    return {
      stops: ordered,
      legs: trip.legs.map((l) => ({ distance: l.distance, duration: l.duration })),
      geometry: trip.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      mode: 'route'
    };
  }

  const T = (PM.tour = {
    init() {
      U.$('#tour-btn').addEventListener('click', T.togglePanel);
      U.$('#tour-panel').addEventListener('click', T.onClick);
      U.$('#tour-roundtrip').addEventListener('change', () => route && T.compute());
      S.on('tour', () => {
        T.renderBadge();
        if (route) {
          const same = route.stops.length === S.ui.tour.length && route.stops.every((s) => S.ui.tour.includes(s.id));
          if (!same) T.clearRoute(true);
        }
        T.renderPanel();
      });
      S.on('settings', () => route && T.compute());
      T.renderBadge();
      T.renderPanel();
    },

    togglePanel(force) {
      const p = U.$('#tour-panel');
      const open = typeof force === 'boolean' ? force : !p.classList.contains('open');
      p.classList.toggle('open', open);
      document.body.classList.toggle('tour-open', open);
      U.$('#tour-btn').classList.toggle('active', open);
    },

    renderBadge() {
      const n = S.ui.tour.length;
      const b = U.$('#tour-count');
      b.textContent = n;
      b.classList.toggle('show', n > 0);
    },

    renderPanel() {
      const { start, stops } = points();
      const body = U.$('#tour-body');
      const list = route ? route.stops : stops;
      let html = `<ol class="tour-list">
        <li class="tour-start"><span class="tl-num home">${'<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>'}</span><div><b>Départ</b><span>${U.escape(start.name)}</span></div></li>`;
      list.forEach((c, i) => {
        const leg = route && route.legs[i];
        html += `<li style="--c:${PM.STATUS[c.status].color}">
          <span class="tl-num">${i + 1}</span>
          <div><b>${U.escape(c.name)}</b><span>${U.escape(c.city)}${leg ? ` · ${(leg.distance / 1000).toFixed(1).replace('.', ',')} km · ${U.formatDuration(leg.duration)}` : ''}</span></div>
          <button class="icon-btn sm" data-remove="${c.id}" aria-label="Retirer">${PM.ICON.close}</button>
        </li>`;
      });
      if (route && U.$('#tour-roundtrip').checked) {
        const leg = route.legs[route.legs.length - 1];
        html += `<li class="tour-start"><span class="tl-num home">↩</span><div><b>Retour</b><span>${(leg.distance / 1000).toFixed(1).replace('.', ',')} km · ${U.formatDuration(leg.duration)}</span></div></li>`;
      }
      html += '</ol>';
      if (!stops.length) {
        html = `<div class="empty"><div class="empty-icon">${PM.ICON.tour}</div><p>Ajoutez des entreprises avec le bouton <b>+</b> de la liste ou depuis leur fiche.</p></div>`;
      }
      body.innerHTML = html;

      const sum = U.$('#tour-summary');
      if (route) {
        const dist = route.legs.reduce((a, l) => a + l.distance, 0);
        const dur = route.legs.reduce((a, l) => a + l.duration, 0);
        const visit = stops.length * 45 * 60;
        sum.innerHTML = `<div><b>${(dist / 1000).toFixed(0)} km</b><span>distance</span></div>
          <div><b>${U.formatDuration(dur)}</b><span>de route</span></div>
          <div><b>${U.formatDuration(dur + visit)}</b><span>avec visites (45 min)</span></div>
          ${route.mode === 'estimation' ? '<p class="muted small">Estimation à vol d\'oiseau (service d\'itinéraire injoignable).</p>' : ''}`;
        sum.classList.add('show');
      } else {
        sum.innerHTML = '';
        sum.classList.remove('show');
      }
      U.$('#tour-compute').disabled = !stops.length;
      U.$('#tour-gmaps').classList.toggle('disabled', !route);
      U.$('#tour-clear').disabled = !stops.length;
    },

    onClick(e) {
      const rm = e.target.closest('[data-remove]');
      if (rm) return S.toggleTour(rm.dataset.remove, false);
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'close') T.togglePanel(false);
      if (a.dataset.act === 'compute') T.compute();
      if (a.dataset.act === 'clear') {
        T.clearRoute();
        S.clearTour();
      }
      if (a.dataset.act === 'gmaps') {
        if (!route) return e.preventDefault();
        const st = S.settings.start;
        const rt = U.$('#tour-roundtrip').checked;
        const stops = route.stops.map((c) => c.lat + ',' + c.lng);
        const dest = rt ? st.lat + ',' + st.lng : stops.pop();
        a.href = `https://www.google.com/maps/dir/?api=1&origin=${st.lat},${st.lng}&destination=${dest}&travelmode=driving${stops.length ? '&waypoints=' + encodeURIComponent(stops.join('|')) : ''}`;
      }
    },

    async compute() {
      const { start, stops } = points();
      if (!stops.length) return;
      if (stops.length > 25) return U.toast('Maximum 25 étapes', 'error');
      const roundtrip = U.$('#tour-roundtrip').checked;
      const btn = U.$('#tour-compute');
      btn.classList.add('loading');
      btn.disabled = true;
      try {
        route = await osrmOrder(start, stops, roundtrip);
      } catch (e) {
        route = localOrder(start, stops, roundtrip);
      } finally {
        btn.classList.remove('loading');
        btn.disabled = false;
      }
      // Réordonne la sélection selon l'itinéraire optimisé
      S.ui.tour = route.stops.map((c) => c.id);
      S.emit('tour');
      T.redraw(true);
      T.renderPanel();
    },

    hasRoute() {
      return !!route;
    },

    redraw(fit) {
      const layer = PM.map.tourLayer;
      layer.clearLayers();
      if (!route) return;
      L.polyline(route.geometry, { color: '#818cf8', weight: 10, opacity: 0.18, className: 'route-glow', interactive: false }).addTo(layer);
      const line = L.polyline(route.geometry, { color: '#a5b4fc', weight: 4, opacity: 0.95, className: 'route-line', interactive: false }).addTo(layer);
      if (fit) {
        const b = line.getBounds();
        PM.map.leaflet.flyToBounds(b, { paddingTopLeft: [PM.map.leftPadding()[0] + 20, 60], paddingBottomRight: [window.innerWidth > 900 ? 380 : 30, 60], duration: 1.2 });
      }
    },

    clearRoute(silent) {
      route = null;
      PM.map.tourLayer && PM.map.tourLayer.clearLayers();
      if (!silent) T.renderPanel();
    }
  });
})();
