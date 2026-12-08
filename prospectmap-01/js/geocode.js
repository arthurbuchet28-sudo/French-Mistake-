/* =========================================================================
   Géocodage — API Adresse (Base Adresse Nationale), gratuite et sans clé.
   L'API historique api-adresse.data.gouv.fr est reprise par l'IGN sur
   data.geopf.fr/geocodage (même format). On essaie les deux.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});

  const ENDPOINTS = ['https://data.geopf.fr/geocodage', 'https://api-adresse.data.gouv.fr'];
  const AIN_CENTER = { lat: 46.08, lng: 5.35 };
  let preferred = 0;

  async function call(path, params) {
    const qs = new URLSearchParams(params).toString();
    let lastErr;
    for (let k = 0; k < ENDPOINTS.length; k++) {
      const i = (preferred + k) % ENDPOINTS.length;
      const url = ENDPOINTS[i] + path + '?' + qs;
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        preferred = i;
        return json;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Géocodage indisponible');
  }

  function toResult(f) {
    const p = f.properties;
    return {
      label: p.label,
      name: p.name,
      address: p.type === 'municipality' ? '' : p.name,
      postcode: p.postcode || '',
      city: p.city || '',
      depcode: (p.context || '').split(',')[0].trim(),
      score: p.score,
      type: p.type,
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0]
    };
  }

  PM.geocode = {
    /** Recherche d'adresses, résultats de l'Ain privilégiés. */
    async search(q, limit) {
      if (!q || q.trim().length < 3) return [];
      const json = await call('/search/', { q: q.trim(), limit: limit || 6, lat: AIN_CENTER.lat, lon: AIN_CENTER.lng, autocomplete: 1 });
      const results = (json.features || []).map(toResult);
      // Les adresses de l'Ain en premier
      return results.sort((a, b) => (b.depcode === '01') - (a.depcode === '01'));
    },

    /** Meilleur résultat pour une adresse complète (import, formulaire). */
    async best(q) {
      const json = await call('/search/', { q: q.trim(), limit: 5, lat: AIN_CENTER.lat, lon: AIN_CENTER.lng });
      const results = (json.features || []).map(toResult);
      if (!results.length) return null;
      return results.find((r) => r.depcode === '01' && r.score > 0.4) || results[0];
    },

    async reverse(lat, lng) {
      const json = await call('/reverse/', { lat, lon: lng, limit: 1 });
      const f = (json.features || [])[0];
      return f ? toResult(f) : null;
    }
  };
})();
