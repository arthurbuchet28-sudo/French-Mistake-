/* =========================================================================
   Démarrage de l'application et commandes de la barre supérieure.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});
  const U = PM.utils;
  const S = PM.store;

  function setConfidential(on, silent) {
    document.body.classList.toggle('confidential', on);
    const b = U.$('#confidential-btn');
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
    b.querySelector('.btn-text').textContent = on ? 'Confidentiel activé' : 'Mode confidentiel';
    if (!silent) {
      S.updateSettings({ confidential: on });
      U.toast(on ? 'Données de contact masquées' : 'Données de contact visibles', 'info');
      PM.sidebar.renderList();
    }
  }

  function setHeat(on) {
    PM.map.setHeatmap(on);
    const b = U.$('#heat-btn');
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on);
    U.$('#heat-legend').classList.toggle('show', on);
  }

  function updateDemoButton() {
    U.$('#clear-demo-top').hidden = !S.hasDemo();
  }

  function boot() {
    if (!window.L) {
      document.body.innerHTML = '<p style="padding:2rem;color:#fff;font-family:sans-serif">Impossible de charger la carte (fichiers vendor manquants).</p>';
      return;
    }
    S.load();
    setConfidential(!!S.settings.confidential, true);

    PM.map.init();
    PM.dashboard.init();
    PM.sidebar.init();
    PM.detail.init();
    PM.tour.init();
    PM.io.init();
    PM.settingsUI.init();

    U.$('#add-btn').addEventListener('click', () => PM.detail.openForm());
    U.$('#heat-btn').addEventListener('click', () => setHeat(!S.ui.heatmap));
    U.$('#confidential-btn').addEventListener('click', () => setConfidential(!document.body.classList.contains('confidential')));
    U.$('#data-btn').addEventListener('click', () => PM.settingsUI.open('data'));
    U.$('#recenter-btn').addEventListener('click', () => PM.map.fitAin());
    U.$('#clear-demo-top').addEventListener('click', () => PM.settingsUI.clearDemo());
    S.on('companies', updateDemoButton);
    updateDemoButton();

    // Raccourcis clavier
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.modal-backdrop.open')) return;
      const k = e.key.toLowerCase();
      if (k === '/') {
        e.preventDefault();
        if (document.body.classList.contains('sidebar-hidden')) U.$('#sidebar-toggle').click();
        U.$('#search').focus();
      } else if (k === 'n') PM.detail.openForm();
      else if (k === 'h') setHeat(!S.ui.heatmap);
      else if (k === 'c') setConfidential(!document.body.classList.contains('confidential'));
      else if (k === 't') PM.tour.togglePanel();
    });

    if (window.innerWidth <= 900) document.body.classList.add('sidebar-hidden');

    requestAnimationFrame(() => document.body.classList.add('ready'));
    if (S.firstRun) setTimeout(() => U.toast('Bienvenue ! 30 entreprises fictives sont chargées pour la démonstration.', 'info'), 1600);
  }

  PM.app = { setConfidential, setHeat };
  document.addEventListener('DOMContentLoaded', boot);
})();
