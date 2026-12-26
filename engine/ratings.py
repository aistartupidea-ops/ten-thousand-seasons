"""Elo ratings: tuned on past seasons, tested once on the last complete one."""
from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd
from numba import njit


@dataclass
class Params:
    k: float = 20.0          # how fast ratings move
    home: float = 50.0       # home edge in rating points
    carry: float = 0.7       # share of a rating kept into the next season
    mov: bool = True         # bigger wins move ratings more
    new: float = 1500.0      # rating for a team's first season
    draw: float = 0.0        # chance of a draw between equal teams (soccer only)
    sigma_start: float = 60  # how unsure ratings are at the start of a season
    sigma_mid: float = 40    # and by mid-season

    def dict(self):
        return asdict(self)


@njit(cache=True)
def _run(h, a, hs, as_, neutral, season, group, n_teams, k, home, carry, mov, new):
    """Walk through games in time order. Returns the pre-game home win chance and both ratings.

    group[s, t] is the team's conference in that season or -1. Between seasons ratings
    move back toward the conference average when there is one, else toward 1500.
    """
    r = np.full(n_teams, np.nan)
    n = len(h)
    p, rh, ra = np.empty(n), np.empty(n), np.empty(n)
    mult_sum, mult_n = 0.0, 0
    last = season[0]
    n_groups = group.max() + 1
    for i in range(n):
        s = season[i]
        if s != last:
            g = group[s]
            tot, cnt = np.zeros(max(n_groups, 1)), np.zeros(max(n_groups, 1))
            for t in range(n_teams):
                if g[t] >= 0 and not np.isnan(r[t]):
                    tot[g[t]] += r[t]
                    cnt[g[t]] += 1
            for t in range(n_teams):
                if not np.isnan(r[t]):
                    base = tot[g[t]] / cnt[g[t]] if g[t] >= 0 and cnt[g[t]] > 2 else 1500.0
                    if n_groups > 0 and g[t] < 0:
                        base = r[t]
                    r[t] = base + carry * (r[t] - base)
            last = s
        if np.isnan(r[h[i]]):
            r[h[i]] = new
        if np.isnan(r[a[i]]):
            r[a[i]] = new
        rh[i], ra[i] = r[h[i]], r[a[i]]
        d = rh[i] - ra[i] + (0.0 if neutral[i] else home)
        p[i] = 1.0 / (1.0 + 10 ** (-d / 400))
        if np.isnan(hs[i]):
            continue
        m = hs[i] - as_[i]
        res = 1.0 if m > 0 else (0.0 if m < 0 else 0.5)
        mult = 1.0
        if mov:
            wd = d if m > 0 else -d
            mult = np.log(abs(m) + 1.0) * 2.2 / (0.001 * wd + 2.2) if m != 0 else 0.7
            mult_sum += mult
            mult_n += 1
        step = k * mult * (res - p[i])
        r[h[i]] += step
        r[a[i]] -= step
    return p, rh, ra, r, (mult_sum / mult_n if mult_n else 1.0)


class Book:
    """Games of one league as arrays, ready to rate."""

    def __init__(self, games: pd.DataFrame, conf_by_season: dict | None = None):
        self.g = games.sort_values(["start", "game_id"]).reset_index(drop=True)
        self.g.attrs = {}          # pandas deep-copies attrs on every column read
        self.teams = sorted(set(self.g["home"]) | set(self.g["away"]))
        ix = {t: i for i, t in enumerate(self.teams)}
        self.ix = ix
        self.h = self.g["home"].map(ix).to_numpy(np.int64)
        self.a = self.g["away"].map(ix).to_numpy(np.int64)
        self.hs, self.as_ = self.g["hs"].to_numpy(float), self.g["as"].to_numpy(float)
        self.neutral = self.g["neutral"].to_numpy(bool)
        self.seasons = sorted(self.g["season"].unique())
        sx = {s: i for i, s in enumerate(self.seasons)}
        self.s = self.g["season"].map(sx).to_numpy(np.int64)
        self.group = np.full((len(self.seasons), len(self.teams)), -1, np.int64)
        if conf_by_season:
            names = sorted({c for m in conf_by_season.values() for c in m.values()})
            cx = {c: i for i, c in enumerate(names)}
            for s, m in conf_by_season.items():
                if s in sx:
                    for t, c in m.items():
                        if t in ix:
                            self.group[sx[s], ix[t]] = cx[c]
        self.season_label = self.g["season"].to_numpy()

    def run(self, p: Params, upto: np.ndarray | None = None):
        hs = self.hs if upto is None else np.where(upto, self.hs, np.nan)
        return _run(self.h, self.a, hs, self.as_, self.neutral, self.s, self.group, len(self.teams),
                    float(p.k), float(p.home), float(p.carry), bool(p.mov), float(p.new))

    @property
    def result(self):
        m = self.hs - self.as_
        return np.where(np.isnan(m), np.nan, np.where(m > 0, 1.0, np.where(m < 0, 0.0, 0.5)))


def brier(p, y):
    return float(np.mean((p - y) ** 2))


def score(book: Book, p: Params, seasons) -> float:
    pr = book.run(p)[0]
    y = book.result
    use = np.isin(book.season_label, list(seasons)) & ~np.isnan(y)
    return brier(pr[use], y[use])


def tune(book: Book, seasons, start: Params, grid: dict) -> Params:
    """Coordinate descent over the grid, judged only on the given seasons."""
    best, best_s = start, score(book, start, seasons)
    for _ in range(3):
        moved = False
        for name, values in grid.items():
            for v in values:
                q = Params(**{**best.dict(), name: v})
                s = score(book, q, seasons)
                if s < best_s - 1e-7:
                    best, best_s, moved = q, s, True
        if not moved:
            break
    return best


GRID = {"k": [2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 26, 30, 36, 44, 52, 60], "home": [0, 10, 15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 95, 110],
        "carry": [0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 1.0], "mov": [True, False],
        "new": [1300, 1350, 1400, 1450, 1500]}


def soccer_probs(p_exp, draw):
    """Turn an expected score into (win, draw, loss). Draws are likeliest between equal teams."""
    d = draw * 4 * p_exp * (1 - p_exp)
    d = np.minimum(d, 2 * np.minimum(p_exp, 1 - p_exp))
    return p_exp - d / 2, d, 1 - p_exp - d / 2


def fit_draw(p_exp, y):
    best, best_ll = 0.0, 1e9
    for d0 in np.arange(0.2, 0.36, 0.005):
        w, d, l = soccer_probs(p_exp, d0)
        ll = -np.mean(np.log(np.clip(np.where(y == 1, w, np.where(y == 0, l, d)), 1e-6, 1)))
        if ll < best_ll:
            best, best_ll = float(d0), ll
    return round(best, 3)
