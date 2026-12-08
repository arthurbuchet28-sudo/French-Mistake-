/* =========================================================================
   Carte : fond sombre, contour de l'Ain, marqueurs, clusters, heatmap.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  let map, cluster, heat, maskLayer, outline, startMarker, tourLayer, pickHandler = null;
  const markers = new Map();
  let ainBounds;

  function markerIcon(c) {
    const tourIdx = S.ui.tour.indexOf(c.id);
    const pulse = c.nextAction.date && U.isThisWeek(c.nextAction.date) && c.status !== 'lost';
    const cls = ['pm-marker', 'st-' + c.status, pulse ? 'pulse' : '', tourIdx >= 0 ? 'in-tour' : '', PM.detail && PM.detail.currentId === c.id ? 'selected' : ''].join(' ');
    return L.divIcon({
      className: 'pm-marker-wrap',
      html: `<div class="${cls}" style="--c:${PM.STATUS[c.status].color}">
               ${pulse ? '<span class="ring"></span><span class="ring r2"></span>' : ''}
               <span class="pin"><span class="pin-label">${U.escape(U.initials(c.name))}</span></span>
               ${tourIdx >= 0 ? `<span class="tour-badge">${tourIdx + 1}</span>` : ''}
             </div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17]
    });
  }

  /** Icône de cluster : anneau coloré par répartition des statuts. */
  function clusterIcon(cl) {
    const children = cl.getAllChildMarkers();
    const counts = {};
    children.forEach((m) => {
      const st = m.options.status;
      counts[st] = (counts[st] || 0) + 1;
    });
    let acc = 0;
    const stops = [];
    PM.STATUSES.forEach((s) => {
      const n = counts[s.id] || 0;
      if (!n) return;
      const a0 = (acc / children.length) * 360;
      acc += n;
      const a1 = (acc / children.length) * 360;
      stops.push(`${s.color} ${a0}deg ${a1}deg`);
    });
    const n = children.length;
    const size = n < 5 ? 44 : n < 15 ? 52 : 60;
    const hasPulse = children.some((m) => m.options.pulse);
    return L.divIcon({
      className: 'pm-cluster-wrap',
      html: `<div class="pm-cluster ${hasPulse ? 'has-pulse' : ''}" style="width:${size}px;height:${size}px;background:conic-gradient(${stops.join(',')})"><span>${n}</span></div>`,
      iconSize: [size, size]
    });
  }

  function ainLatLngs() {
    return PM_AIN_RING.map(([lng, lat]) => [lat, lng]);
  }
  let PM_AIN_RING;

  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  const ESRI_ATTR = 'Tuiles &copy; <a href="https://www.esri.com">Esri</a>, HERE, Garmin, &copy; OpenStreetMap';
  const OTHER_ATTR = ' · Contour : IGN / france-geojson · Géocodage : BAN / IGN';

  /** Fonds de carte disponibles (aucun ne nécessite de clé). */
  function basemaps() {
    return {
      'Sombre (Esri)': L.layerGroup([
        L.tileLayer(ESRI + 'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: ESRI_ATTR + OTHER_ATTR }),
        L.tileLayer(ESRI + 'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, pane: 'labelsPane' })
      ]),
      'CARTO Dark Matter': L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        subdomains: 'abcd', maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' + OTHER_ATTR
      }),
      'Plan détaillé (OSM)': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, className: 'tiles-dimmed',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' + OTHER_ATTR
      }),
      'Satellite (Esri)': L.layerGroup([
        L.tileLayer(ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 19, attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics' + OTHER_ATTR }),
        L.tileLayer(ESRI + 'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, pane: 'labelsPane' })
      ])
    };
  }

  const M = (PM.map = {
    initBasemaps() {
      map.createPane('labelsPane');
      map.getPane('labelsPane').style.zIndex = 380;
      map.getPane('labelsPane').style.pointerEvents = 'none';
      const layers = basemaps();
      const saved = S.settings.basemap;
      const name = layers[saved] ? saved : 'Sombre (Esri)';
      layers[name].addTo(map);
      L.control.layers(layers, null, { position: 'bottomright', collapsed: true }).addTo(map);
      map.on('baselayerchange', (e) => S.updateSettings({ basemap: e.name }));
    },

    init() {
      PM_AIN_RING = window.AIN_GEOJSON.geometry.coordinates[0];
      map = L.map('map', {
        zoomControl: false,
        attributionControl: true,
        minZoom: 7,
        maxZoom: 18,
        zoomSnap: 0.25,
        wheelPxPerZoomLevel: 90,
        tapHold: true,
        maxBounds: [[44.6, 3.2], [47.6, 7.6]]
      }).setView([46.6, 4.2], 7);
      M.leaflet = map;

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      M.initBasemaps();

      // Masque assombrissant tout ce qui est hors du département
      map.createPane('maskPane');
      map.getPane('maskPane').style.zIndex = 350;
      map.getPane('maskPane').style.pointerEvents = 'none';
      const world = [[-89, -179], [-89, 179], [89, 179], [89, -179]];
      maskLayer = L.polygon([world, ainLatLngs()], {
        pane: 'maskPane', stroke: false, fillColor: '#05070d', fillOpacity: 0.55, interactive: false
      }).addTo(map);

      // Contour lumineux (halo + trait)
      map.createPane('outlinePane');
      map.getPane('outlinePane').style.zIndex = 360;
      map.getPane('outlinePane').style.pointerEvents = 'none';
      L.polygon(ainLatLngs(), { pane: 'outlinePane', className: 'ain-glow', weight: 10, color: '#818cf8', opacity: 0.25, fill: false, interactive: false }).addTo(map);
      outline = L.polygon(ainLatLngs(), { pane: 'outlinePane', className: 'ain-outline', weight: 2, color: '#a5b4fc', opacity: 0.95, fillColor: '#6366f1', fillOpacity: 0.04, interactive: false }).addTo(map);
      ainBounds = outline.getBounds();

      cluster = L.markerClusterGroup({
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        maxClusterRadius: 48,
        disableClusteringAtZoom: 14,
        iconCreateFunction: clusterIcon,
        animate: true
      });
      map.addLayer(cluster);

      tourLayer = L.layerGroup().addTo(map);
      map.createPane('startPane');
      map.getPane('startPane').style.zIndex = 590; // sous les marqueurs d'entreprises

      map.on('contextmenu', (e) => M.onPick(e.latlng));
      map.on('click', (e) => {
        if (pickHandler) M.onPick(e.latlng);
      });

      S.on('companies', () => M.render());
      S.on('filters', () => M.render());
      S.on('tour', () => M.render());
      S.on('settings', () => {
        M.renderStart();
        M.render();
      });

      M.render();
      M.renderStart();

      // Animation d'arrivée : zoom sur l'Ain puis tracé progressif du contour
      const path = outline.getElement();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (path && !reduce) path.style.strokeOpacity = '0';
      setTimeout(() => {
        M.fitAin(true);
        map.once('moveend', () => {
          if (!path || reduce) return;
          const len = path.getTotalLength();
          path.style.strokeDasharray = len;
          path.style.strokeDashoffset = len;
          path.style.strokeOpacity = '';
          path.getBoundingClientRect();
          path.style.transition = 'stroke-dashoffset 2.4s cubic-bezier(0.65, 0, 0.35, 1)';
          path.style.strokeDashoffset = '0';
          setTimeout(() => {
            path.style.transition = '';
            path.style.strokeDasharray = '';
            path.style.strokeDashoffset = '';
          }, 2600);
        });
      }, 350);
    },

    fitAin(animated) {
      const pad = window.innerWidth < 900 ? [20, 20] : [40, 40];
      const opts = { paddingTopLeft: M.leftPadding(), paddingBottomRight: pad, duration: animated ? 2.2 : 0.8 };
      map.flyToBounds(ainBounds, opts);
    },

    leftPadding() {
      const sb = document.getElementById('sidebar');
      const w = sb && !document.body.classList.contains('sidebar-hidden') && window.innerWidth > 900 ? sb.offsetWidth + 20 : 20;
      return [w, 20];
    },

    render() {
      const list = S.filtered();
      cluster.clearLayers();
      markers.clear();
      const toAdd = [];
      list.forEach((c) => {
        if (c.lat == null || c.lng == null) return;
        const pulse = c.nextAction.date && U.isThisWeek(c.nextAction.date) && c.status !== 'lost';
        const m = L.marker([c.lat, c.lng], { icon: markerIcon(c), status: c.status, pulse, riseOnHover: true, keyboard: true, title: c.name });
        m.bindTooltip(
          `<div class="tt-name">${U.escape(c.name)}</div><div class="tt-sub"><span class="dot" style="background:${PM.STATUS[c.status].color}"></span>${PM.STATUS[c.status].label} · ${U.escape(c.city)}</div>`,
          { direction: 'top', offset: [0, -16], className: 'pm-tooltip', opacity: 1 }
        );
        m.on('click', () => PM.detail.open(c.id, { fly: false }));
        markers.set(c.id, m);
        toAdd.push(m);
      });
      cluster.addLayers(toAdd);
      if (S.ui.heatmap) M.renderHeat(list);
      if (PM.tour && PM.tour.hasRoute()) PM.tour.redraw();
    },

    refreshMarker(id) {
      const m = markers.get(id);
      const c = S.byId(id);
      if (m && c) m.setIcon(markerIcon(c));
    },

    renderHeat(list) {
      const pts = (list || S.filtered())
        .filter((c) => c.lat != null)
        .map((c) => [c.lat, c.lng, { todo: 0.6, contacted: 0.8, meeting: 1, client: 1.2, lost: 0.5 }[c.status]]);
      if (heat) map.removeLayer(heat);
      heat = L.heatLayer(pts, {
        radius: 38,
        blur: 30,
        maxZoom: 11,
        minOpacity: 0.3,
        max: 1.6,
        gradient: { 0.2: '#312e81', 0.4: '#6366f1', 0.6: '#22d3ee', 0.8: '#fbbf24', 1.0: '#f43f5e' }
      });
      map.addLayer(heat);
    },

    setHeatmap(on) {
      S.ui.heatmap = on;
      document.body.classList.toggle('heat-on', on);
      if (on) {
        M.renderHeat();
        map.removeLayer(cluster);
      } else {
        if (heat) map.removeLayer(heat);
        heat = null;
        map.addLayer(cluster);
        M.render();
      }
    },

    renderStart() {
      const st = S.settings.start;
      if (startMarker) map.removeLayer(startMarker);
      if (!st || st.lat == null) return;
      startMarker = L.marker([st.lat, st.lng], {
        icon: L.divIcon({ className: 'pm-start-wrap', html: '<div class="pm-start" title="Point de départ"><svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg></div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
        pane: 'startPane',
        keyboard: false
      })
        .bindTooltip('Point de départ : ' + U.escape(st.label), { direction: 'top', offset: [0, -14], className: 'pm-tooltip' })
        .addTo(map);
    },

    /** Vole jusqu'à une entreprise et la rend visible (même dans un cluster). */
    flyTo(id) {
      const c = S.byId(id);
      if (!c || c.lat == null) {
        if (c) U.toast("Cette entreprise n'est pas encore localisée sur la carte.", 'info');
        return;
      }
      const target = [c.lat, c.lng];
      const zoom = Math.max(map.getZoom(), 15);
      // Décale le centre pour ne pas être caché par la fiche à droite
      const drawerW = window.innerWidth > 900 ? 210 : 0;
      const pt = map.project(target, zoom).add([drawerW - M.leftPadding()[0] / 2, 0]);
      map.flyTo(map.unproject(pt, zoom), zoom, { duration: 1.4, easeLinearity: 0.2 });
      map.once('moveend', () => {
        const m = markers.get(id);
        if (m && !S.ui.heatmap) {
          cluster.zoomToShowLayer(m, () => {
            const el = m.getElement();
            if (el) {
              el.classList.remove('bounce');
              void el.offsetWidth;
              el.classList.add('bounce');
            }
          });
        }
      });
    },

    /** Met en évidence le marqueur sélectionné (l'icône est régénérée pour survivre au clustering). */
    highlight(id) {
      const prev = M._highlighted;
      M._highlighted = id;
      [prev, id].forEach((x) => x && M.refreshMarker(x));
    },

    /** Mode « placer sur la carte » (alternative au clic droit sur tablette). */
    startPick(cb) {
      pickHandler = cb;
      document.body.classList.add('picking');
    },
    stopPick() {
      pickHandler = null;
      document.body.classList.remove('picking');
    },

    onPick(latlng) {
      const cb = pickHandler;
      M.stopPick();
      const ll = { lat: +latlng.lat.toFixed(6), lng: +latlng.lng.toFixed(6) };
      if (cb) cb(ll);
      else PM.detail.openForm(null, { at: ll });
    },

    get tourLayer() {
      return tourLayer;
    },
    invalidate() {
      setTimeout(() => map && map.invalidateSize(), 320);
    }
  });
})();
