/* =========================================================================
   Données de démonstration — 30 entreprises 100 % FICTIVES
   Noms, contacts, téléphones (plages ARCEP réservées à la fiction)
   et e-mails (domaine .example réservé) sont inventés.
   Les dates sont calculées par rapport au jour du premier lancement,
   pour que le tableau de bord reste parlant quel que soit le jour.
   ========================================================================= */
(function () {
  'use strict';
  const PM = (window.PM = window.PM || {});

  const CITIES = {
    'Bourg-en-Bresse': { cp: '01000', ll: [46.2049, 5.2411] },
    'Oyonnax': { cp: '01100', ll: [46.2556, 5.6514] },
    'Ambérieu-en-Bugey': { cp: '01500', ll: [45.9584, 5.3689] },
    'Bellegarde-sur-Valserine': { cp: '01200', ll: [46.1080, 5.8255] },
    'Belley': { cp: '01300', ll: [45.7594, 5.6884] },
    'Gex': { cp: '01170', ll: [46.3332, 6.0577] },
    'Saint-Genis-Pouilly': { cp: '01630', ll: [46.2434, 6.0252] },
    'Miribel': { cp: '01700', ll: [45.8257, 4.9536] },
    'Montluel': { cp: '01120', ll: [45.8509, 5.0570] },
    'Villars-les-Dombes': { cp: '01330', ll: [46.0027, 5.0355] },
    'Péronnas': { cp: '01960', ll: [46.1760, 5.2073] },
    'Viriat': { cp: '01440', ll: [46.2485, 5.2271] },
    'Trévoux': { cp: '01600', ll: [45.9424, 4.7741] },
    'Châtillon-sur-Chalaronne': { cp: '01400', ll: [46.1184, 4.9585] },
    'Ferney-Voltaire': { cp: '01210', ll: [46.2546, 6.1083] },
    'Divonne-les-Bains': { cp: '01220', ll: [46.3576, 6.1371] },
    'Lagnieu': { cp: '01150', ll: [45.9022, 5.3440] }
  };

  PM.DEMO_OFFERS = [
    { id: 'off-audit', name: 'Audit & diagnostic', color: '#a78bfa' },
    { id: 'off-maint', name: 'Maintenance Premium', color: '#22d3ee' },
    { id: 'off-form', name: 'Formation des équipes', color: '#f472b6' },
    { id: 'off-cloud', name: 'Pack Cloud & Sécurité', color: '#a3e635' }
  ];

  /* Colonnes :
     nom, secteur, effectif, ville, adresse, statut,
     contact, fonction, offres (index), dernier contact (jours écoulés),
     prochaine action (décalage en jours, null = aucune), libellé action, notes */
  const RAW = [
    ['Plastalis Injection', 'Plasturgie', '50-249', 'Oyonnax', '14 rue des Mouleurs', 'client', 'Claire Vuillod', 'Directrice des achats', [1, 3], 12, 5, 'Point trimestriel de satisfaction', 'Client depuis le printemps. Très satisfaits de la maintenance, intéressés par le volet cybersécurité.'],
    ['Oyoplast Technic', 'Plasturgie', '10-49', 'Oyonnax', '3 impasse de la Forge', 'meeting', 'Damien Collet', 'Gérant', [0], 6, 2, 'RDV présentation audit sur site', 'Atelier de 30 presses. Décideur unique, budget validé pour le T1.'],
    ['Moules & Formes du Haut-Bugey', 'Industrie mécanique', '10-49', 'Oyonnax', '27 avenue du Lac Génin', 'contacted', 'Sandrine Perret', 'Responsable maintenance', [1], 21, 9, 'Relance téléphonique', 'A reçu la plaquette. Attend un retour du directeur industriel.'],
    ['Polymères du Jura Sud', 'Plasturgie', '250+', 'Oyonnax', '8 route de Bellignat', 'todo', 'Marc Andréoli', 'Directeur industriel', [], null, 1, 'Premier appel de qualification', 'Gros site, 3 lignes d\'extrusion. Passer par l\'accueil puis demander M. Andréoli.'],
    ['Bresse Volailles Tradition', 'Agroalimentaire', '50-249', 'Bourg-en-Bresse', '112 boulevard de Brou', 'client', 'Hélène Gauthier', 'Directrice qualité', [0, 2], 40, 18, 'Bilan de la formation HACCP', 'Signé en septembre. Recommandation possible vers deux confrères.'],
    ['Comptoir Bressan Distribution', 'Commerce', '10-49', 'Bourg-en-Bresse', '45 rue Charles Robin', 'meeting', 'Julien Morel', 'Gérant', [3], 4, 3, 'Démonstration Pack Cloud', 'Trois magasins à équiper. Sensible au prix, préparer un devis dégressif.'],
    ['Revermont Construction', 'BTP', '50-249', 'Bourg-en-Bresse', '2 allée des Compagnons', 'contacted', 'Nicolas Berthet', 'Conducteur de travaux', [0], 30, 6, 'Envoyer la proposition chiffrée', 'Intéressé par l\'audit énergétique de leur dépôt.'],
    ['Datalpes Conseil', 'Services aux entreprises', '1-9', 'Bourg-en-Bresse', '9 place Bernard', 'lost', 'Aurélie Fontaine', 'Associée', [3], 75, null, '', 'Déjà équipés chez un concurrent jusqu\'en 2028. Recontacter à l\'échéance.'],
    ['Imprimerie de la Reyssouze', 'Services aux entreprises', '10-49', 'Bourg-en-Bresse', '18 rue du Stade', 'todo', 'Patrick Dumont', 'Directeur', [], null, null, '', 'Repéré au salon des entreprises de l\'Ain.'],
    ['Bourg Fluides Énergie', 'Énergie', '10-49', 'Bourg-en-Bresse', '61 avenue de Jasseron', 'client', 'Karine Lacroix', 'Responsable administrative', [1, 3], 95, 25, 'Renouvellement du contrat', 'Client fidèle, paiement à 30 jours sans incident.'],
    ['Logistique Ambarroise', 'Logistique & transport', '50-249', 'Ambérieu-en-Bugey', '5 rue de la Plaine de l\'Ain', 'meeting', 'Thomas Girard', 'Responsable d\'exploitation', [1, 2], 9, 4, 'RDV avec la direction', 'Plateforme de 12 000 m². Deux interlocuteurs : exploitation et DAF.'],
    ['Bugey Rail Services', 'Logistique & transport', '10-49', 'Ambérieu-en-Bugey', '33 avenue Roger Salengro', 'contacted', 'Émilie Rochet', 'Assistante de direction', [], 14, null, '', 'Barrage secrétaire. Demander un créneau avec le gérant.'],
    ['Valserine Logistique', 'Logistique & transport', '50-249', 'Bellegarde-sur-Valserine', '7 zone d\'activités de Musinens', 'client', 'Laurent Chappuis', 'Directeur de site', [0, 1, 3], 150, 40, 'Visite annuelle', 'Premier client signé sur le secteur Valserine.'],
    ['Métallerie du Pays de Gex Sud', 'Industrie mécanique', '1-9', 'Bellegarde-sur-Valserine', '22 rue de la Perte du Rhône', 'todo', 'Sébastien Mermet', 'Artisan gérant', [], null, 2, 'Passage en porte-à-porte', 'Petite structure, privilégier la visite directe.'],
    ['Belley Bois Concept', 'BTP', '10-49', 'Belley', '16 route de Virignin', 'contacted', 'François Brunet', 'Co-gérant', [2], 45, null, '', 'Intéressé par la formation sécurité, à relancer après l\'hiver.'],
    ['Fromagerie des Monts du Bugey', 'Agroalimentaire', '10-49', 'Belley', '4 chemin de la Laiterie', 'meeting', 'Isabelle Pernet', 'Directrice', [0, 2], 2, 1, 'RDV visite de l\'atelier', 'Projet d\'extension de la cave d\'affinage en 2027.'],
    ['Gessienne de Services', 'Services aux entreprises', '50-249', 'Gex', '10 rue de Genève', 'lost', 'Pascal Rey', 'DAF', [3], 120, null, '', 'Décision groupe, pas de marge de manœuvre locale.'],
    ['Pouilly Tech Solutions', 'Informatique & numérique', '10-49', 'Saint-Genis-Pouilly', '1 rue des Hautains', 'client', 'Céline Martin', 'CEO', [3], 210, 12, 'Proposer l\'extension à 50 postes', 'Croissance forte (+15 personnes en un an). Upsell possible.'],
    ['Léman Facility Management', 'Services aux entreprises', '250+', 'Saint-Genis-Pouilly', '54 avenue de la Faucille', 'contacted', 'Olivier Dupraz', 'Responsable achats', [1], 8, 3, 'Envoyer les références clients', 'Appel d\'offres possible au printemps. Demande des références.'],
    ['Côtière Matériaux', 'Commerce', '10-49', 'Miribel', '29 chemin du Bois', 'todo', 'Nathalie Bonnet', 'Gérante', [], null, null, '', 'Négoce de matériaux. Fichier CCI.'],
    ['Transports Grandval & Fils', 'Logistique & transport', '50-249', 'Miribel', '3 route de Lyon', 'meeting', 'Antoine Grandval', 'Directeur général', [0, 1], 16, 6, 'Restitution de l\'audit', 'Entreprise familiale, 3e génération. Très attaché au service de proximité.'],
    ['Montluel Agro Conditionnement', 'Agroalimentaire', '50-249', 'Montluel', '11 rue de la Sereine', 'contacted', 'Valérie Joly', 'Responsable RH', [2], 60, null, '', 'Besoin de formation identifié, budget à confirmer.'],
    ['Dombes Saveurs', 'Agroalimentaire', '1-9', 'Villars-les-Dombes', '6 place de l\'Église', 'todo', 'Christophe Perrin', 'Fondateur', [], null, 4, 'Appel de découverte', 'Producteur de spécialités locales, en forte croissance sur le web.'],
    ['Péronnas Mécanique de Précision', 'Industrie mécanique', '10-49', 'Péronnas', '19 rue du Mollard', 'lost', 'Jérôme Faure', 'Gérant', [1], 180, null, '', 'Trop cher pour leur taille actuelle.'],
    ['Viriat Agri Services', 'Agriculture', '1-9', 'Viriat', '8 route de Fleyriat', 'todo', 'Mathilde Guillot', 'Gérante', [], null, null, '', 'Coopérative de matériel. Voir avec la chambre d\'agriculture.'],
    ['Trévoux Optique Industrie', 'Industrie mécanique', '50-249', 'Trévoux', '24 avenue de Saint-Didier', 'client', 'Bruno Chevalier', 'Directeur technique', [1, 2], 65, 30, 'Planifier la formation niveau 2', 'Client exigeant mais rentable.'],
    ['Chalaronne Habitat', 'BTP', '10-49', 'Châtillon-sur-Chalaronne', '13 rue Pasteur', 'contacted', 'Stéphane Roux', 'Gérant', [0], 25, 5, 'Relance après envoi de devis', 'Devis envoyé, en attente de validation.'],
    ['Ferney Numérique', 'Informatique & numérique', '1-9', 'Ferney-Voltaire', '2 grand rue', 'todo', 'Lucie Moreau', 'Fondatrice', [], null, null, '', 'Start-up, contact pris via LinkedIn.'],
    ['Thermes & Séminaires de Divonne', 'Hôtellerie-restauration', '50-249', 'Divonne-les-Bains', '15 avenue des Thermes', 'contacted', 'Arnaud Vincent', 'Directeur', [2, 3], 35, 10, 'Proposer une démo sur site', 'Organise des séminaires : potentiel de prescription.'],
    ['Granulats du Bas-Bugey', 'BTP', '10-49', 'Lagnieu', '7 chemin des Carrières', 'todo', 'Michel Ravier', 'Responsable de site', [], null, 0, 'Appeler en début d\'après-midi', 'Ne répond pas le matin (sur chantier).']
  ];

  // Générateur pseudo-aléatoire déterministe (positions stables).
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function isoDaysFrom(base, days) {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return PM.utils.toISODate(d);
  }

  function slug(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  const FIRST_CALL = ['Premier appel, présentation de l\'offre', 'Appel de qualification', 'Prise de contact au salon', 'Envoi de la plaquette par e-mail'];

  PM.buildDemoData = function (today) {
    const base = today ? new Date(today) : new Date();
    base.setHours(12, 0, 0, 0);
    const r = rng(2026);
    const offers = PM.DEMO_OFFERS.map((o) => Object.assign({}, o));

    const companies = RAW.map((row, i) => {
      const [name, sector, size, city, address, status, cName, cRole, offerIdx, lc, next, nextLabel, notes] = row;
      const c = CITIES[city];
      // Décalage de 300 m à 1,6 km autour du centre-ville
      const ang = r() * Math.PI * 2;
      const dist = 0.003 + r() * 0.012;
      const lat = +(c.ll[0] + Math.sin(ang) * dist).toFixed(5);
      const lng = +(c.ll[1] + Math.cos(ang) * dist * 1.4).toFixed(5);

      const first = cName.split(' ')[0];
      const last = cName.split(' ').slice(1).join(' ');
      const domain = slug(name).split('-').slice(0, 2).join('') + '.example';
      const fixed = '04 65 71 ' + String(10 + i * 3).padStart(2, '0') + ' ' + String(20 + ((i * 7) % 70)).padStart(2, '0');
      const mobile = '06 39 98 ' + String(11 + i * 2).padStart(2, '0') + ' ' + String(30 + ((i * 5) % 60)).padStart(2, '0');

      // Historique cohérent avec le statut
      const history = [];
      const add = (daysAgo, type, text) => history.push({ id: PM.utils.uid(), date: isoDaysFrom(base, -daysAgo), type, text });
      if (lc != null) {
        const intro = FIRST_CALL[i % FIRST_CALL.length];
        if (status === 'contacted') {
          if (lc > 20) add(lc + 18, 'contact', intro);
          add(lc, 'contact', 'Échange avec ' + cName + ', intérêt confirmé');
        } else if (status === 'meeting') {
          add(lc + 24, 'contact', intro);
          add(lc + 10, 'contact', 'Relance et qualification du besoin');
          add(lc, 'rdv', 'Rendez-vous fixé avec ' + cName);
        } else if (status === 'client') {
          add(lc + 70, 'contact', intro);
          add(lc + 45, 'rdv', 'Rendez-vous de découverte');
          add(lc + 20, 'rdv', 'Présentation de la proposition commerciale');
          add(lc, 'signature', 'Signature du contrat');
        } else if (status === 'lost') {
          add(lc + 20, 'contact', intro);
          add(lc, 'contact', 'Refus : ' + notes.split('.')[0].toLowerCase());
        }
      }
      history.sort((a, b) => b.date.localeCompare(a.date));

      return {
        id: 'demo-' + String(i + 1).padStart(2, '0'),
        demo: true,
        name,
        address,
        postcode: c.cp,
        city,
        sector,
        size,
        lat,
        lng,
        contact: {
          name: cName,
          role: cRole,
          phone: size === '1-9' ? mobile : fixed,
          email: slug(first).replace(/-/g, '') + '.' + slug(last).replace(/-/g, '') + '@' + domain
        },
        status,
        lastContact: lc == null ? '' : isoDaysFrom(base, -lc),
        nextAction: next == null ? { date: '', label: '' } : { date: isoDaysFrom(base, next), label: nextLabel },
        notes,
        offers: offerIdx.map((k) => offers[k].id),
        history,
        createdAt: isoDaysFrom(base, -((lc || 5) + 30))
      };
    });

    return { companies, offers };
  };
})();
