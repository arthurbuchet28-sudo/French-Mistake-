"""Filtre One Euro pour lisser le curseur.

Référence : Casiez, Roussel, Vogel — « 1€ Filter: A Simple Speed-based Low-pass
Filter for Noisy Input in Interactive Systems » (CHI 2012).

Principe : quand la main bouge lentement, on lisse beaucoup (pas de
tremblement) ; quand elle bouge vite, on lisse peu (pas de retard).
"""

from __future__ import annotations

import math


def _alpha(frequence_coupure: float, dt: float) -> float:
    """Coefficient du filtre passe-bas pour une fréquence de coupure donnée."""
    tau = 1.0 / (2.0 * math.pi * frequence_coupure)
    return 1.0 / (1.0 + tau / dt)


class OneEuroFilter:
    """Filtre One Euro pour une seule valeur (x ou y)."""

    def __init__(self, min_cutoff: float = 1.2, beta: float = 0.02, d_cutoff: float = 1.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.reinitialiser()

    def reinitialiser(self) -> None:
        self._x_prec: float | None = None
        self._dx_prec = 0.0
        self._t_prec: float | None = None

    def __call__(self, x: float, t: float) -> float:
        if self._x_prec is None or self._t_prec is None:
            # Première valeur : rien à lisser.
            self._x_prec, self._t_prec, self._dx_prec = x, t, 0.0
            return x
        dt = t - self._t_prec
        if dt <= 0:
            dt = 1e-3  # horodatage identique : on évite la division par zéro
        # Vitesse (dérivée) lissée.
        dx = (x - self._x_prec) / dt
        a_d = _alpha(self.d_cutoff, dt)
        dx_lisse = a_d * dx + (1 - a_d) * self._dx_prec
        # Fréquence de coupure adaptée à la vitesse.
        coupure = self.min_cutoff + self.beta * abs(dx_lisse)
        a = _alpha(coupure, dt)
        x_lisse = a * x + (1 - a) * self._x_prec
        self._x_prec, self._dx_prec, self._t_prec = x_lisse, dx_lisse, t
        return x_lisse


class OneEuroFilter2D:
    """Deux filtres One Euro, un par axe."""

    def __init__(self, min_cutoff: float = 1.2, beta: float = 0.02, d_cutoff: float = 1.0):
        self.fx = OneEuroFilter(min_cutoff, beta, d_cutoff)
        self.fy = OneEuroFilter(min_cutoff, beta, d_cutoff)

    def reinitialiser(self) -> None:
        self.fx.reinitialiser()
        self.fy.reinitialiser()

    def regler(self, min_cutoff: float, beta: float, d_cutoff: float) -> None:
        for f in (self.fx, self.fy):
            f.min_cutoff, f.beta, f.d_cutoff = min_cutoff, beta, d_cutoff

    def __call__(self, x: float, y: float, t: float) -> tuple[float, float]:
        return self.fx(x, t), self.fy(y, t)


class AmortisseurCritique:
    """Fait glisser une position vers une cible, sans à-coups ni dépassement.

    La caméra ne donne que ~30 positions par seconde : déplacer le curseur
    directement le ferait avancer par petits sauts. Cet amortisseur (ressort
    « critiquement amorti ») est appelé beaucoup plus souvent (~200 fois par
    seconde) et fait glisser le curseur en continu, avec une vitesse qui varie
    en douceur. `temps_lissage` (secondes) règle la douceur : plus grand = plus
    fluide mais un peu plus de retard.
    """

    def __init__(self, temps_lissage: float = 0.05):
        self.temps_lissage = temps_lissage
        self.position: list[float] | None = None
        self.vitesse = [0.0, 0.0]

    def placer(self, x: float, y: float) -> None:
        """Saut immédiat (avant un clic, ou quand la vraie souris a bougé)."""
        self.position = [float(x), float(y)]
        self.vitesse = [0.0, 0.0]

    def avancer(self, cible_x: float, cible_y: float, dt: float) -> tuple[float, float]:
        if self.position is None:
            self.placer(cible_x, cible_y)
            return cible_x, cible_y
        if self.temps_lissage <= 0 or dt <= 0:
            if self.temps_lissage <= 0:
                self.placer(cible_x, cible_y)
            return self.position[0], self.position[1]
        omega = 2.0 / self.temps_lissage
        x = omega * dt
        amorti = 1.0 / (1.0 + x + 0.48 * x * x + 0.235 * x * x * x)
        for i, cible in enumerate((cible_x, cible_y)):
            ecart = self.position[i] - cible
            temp = (self.vitesse[i] + omega * ecart) * dt
            self.vitesse[i] = (self.vitesse[i] - omega * temp) * amorti
            self.position[i] = cible + (ecart + temp) * amorti
        return self.position[0], self.position[1]
