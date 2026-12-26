"""Turn a league's games into a season forecast."""
from __future__ import annotations

import numpy as np
import pandas as pd

import ratings as rt
import sim
from leagues import League


def params_for_sim(p: rt.Params, mult: float) -> float:
    return p.k * mult


class Season:
    """One season of one league at a moment in time."""

    def __init__(self, lg: League, book: rt.Book, teams: dict, p: rt.Params, season: int, asof: pd.Timestamp,
                 stand_in: bool = False):
        self.lg, self.book, self.p, self.season = lg, book, p, season
        g = book.g
        self.keys = [k for k in teams]
        self.pos = {k: i for i, k in enumerate(self.keys)}
        # "lower" collects lower-division opponents. It gets a slot after the real teams.
        self.T = len(self.keys)
        done = (~np.isnan(book.hs)) & (g["start"] < asof).to_numpy()
        _, _, _, final, self.mult = book.run(p, upto=done)
        self.done = done
        in_season = (g["season"] == season).to_numpy()
        reg = in_season & (g["phase"] == "reg").to_numpy()
        self.stand_in = stand_in
        r = np.array([final[book.ix[k]] if k in book.ix and not np.isnan(final[book.ix[k]]) else p.new for k in self.keys])
        low = final[book.ix["lower"]] if "lower" in book.ix and not np.isnan(final[book.ix["lower"]]) else 1200.0
        if stand_in:      # next season: carry ratings over the break and replay last season's schedule
            r = 1500 + p.carry * (r - 1500)
            played, left = np.zeros(len(g), bool), reg
        else:
            played, left = reg & done, reg & ~done
        self.r0 = np.append(r, low)
        slot = lambda s: s.map(self.pos).fillna(self.T).to_numpy(np.int64)
        self.home, self.away = slot(g["home"]), slot(g["away"])
        n = self.T + 1
        w, l, t, cw, cl, gd = (np.zeros(n, np.int64) for _ in range(6))
        ot, conf_game = g["ot"].to_numpy(), g["conf_game"].to_numpy()
        for i in np.where(played)[0]:
            h, a, m = self.home[i], self.away[i], book.hs[i] - book.as_[i]
            gd[h] += int(m); gd[a] -= int(m)
            if m == 0:
                t[h] += 1; t[a] += 1
                continue
            x, y = (h, a) if m > 0 else (a, h)
            w[x] += 1
            if lg.mode == sim.MODE_NHL and ot[i]:
                t[y] += 1
            else:
                l[y] += 1
            if conf_game[i]:
                cw[x] += 1; cl[y] += 1
        self.w0, self.l0, self.t0, self.cw0, self.cl0, self.gd0 = w, l, t, cw, cl, gd
        self.left = np.where(left)[0]
        self.reg_total, self.reg_played = int(reg.sum()), int(played.sum())
        self.frac = self.reg_played / max(self.reg_total, 1)
        self.sigma = p.sigma_start + (p.sigma_mid - p.sigma_start) * min(self.frac * 2, 1.0)
        # Real playoff results so far: pw[x, y] is x's wins over y.
        self.pw = np.zeros((n + 0, n + 0), np.int64) if n > 41 else np.zeros((self.T + 1, self.T + 1), np.int64)
        self.post = np.where(in_season & done & g["phase"].isin(["post", "playin"]).to_numpy())[0]
        if not stand_in and lg.fmt != sim.MARCH:
            for i in self.post:
                if lg.fmt == sim.CFB and not g["label"].iat[i].startswith("CFP|"):
                    continue
                h, a = self.home[i], self.away[i]
                x, y = (h, a) if book.hs[i] > book.as_[i] else (a, h)
                self.pw[x, y] += 1
        cx = {c: i for i, c in enumerate(lg.split or sorted({v["conf"] for v in teams.values() if v["conf"] not in ("Independent", "FBS Independents", "")}))}
        dx = {c: i for i, c in enumerate(lg.divs)}
        self.conf = np.array([cx.get(teams[k]["conf"], -1) for k in self.keys], np.int64)
        self.div = np.array([dx.get(teams[k]["div"], -1) for k in self.keys], np.int64)

    def bracket(self):
        """College football's real bracket, once the committee has named it: 12 teams in seed order."""
        if self.lg.fmt != sim.CFB or self.stand_in:
            return None
        g = self.book.g
        d = g[(g["season"] == self.season) & g["label"].str.startswith("CFP|")]
        seed = {}
        for r in d.itertuples():
            hs, as_ = r.label.split("|")[2].split("v")
            seed[int(hs)], seed[int(as_)] = r.home, r.away
        seed.pop(0, None)
        if len(seed) != 12 or not all(v in self.pos for v in seed.values()):
            return None
        return np.array([self.pos[seed[i]] for i in range(1, 13)], np.int64)

    def simulate(self, runs: int, seed: int, watch: int = 0, use_bracket: bool = True):
        lg, p, T = self.lg, self.p, self.T
        g, ix = self.book.g, self.left
        kk = params_for_sim(p, self.mult)
        W, L, D, C, R, out = sim.regular(
            seed, runs, self.r0, self.sigma, self.home[ix], self.away[ix], g["neutral"].to_numpy()[ix],
            g["conf_game"].to_numpy()[ix], self.w0, self.l0, self.t0, self.cw0, self.cl0, kk, float(p.home),
            lg.mode, p.draw, min(watch, len(ix)))
        W, L, D, C, R = W[:, :T], L[:, :T], D[:, :T], C[:, :T], R[:, :T]
        rng = np.random.default_rng(seed)
        tie = rng.random((runs, T)) * 1e-5
        gp = np.maximum(W + L + D, 1)
        pct = (W + 0.5 * D) / gp if lg.mode == sim.MODE_PLAIN else W / gp
        div = self.div[None, :].astype(np.float64)
        if lg.mode == sim.MODE_NHL:
            pts = 2 * W + D
            key = pts + 0.01 * W + tie
        elif lg.mode == sim.MODE_SOCCER:
            pts = 3 * W + D
            key = pts + 0.002 * (self.gd0[:T] + rng.normal(0, 6, (runs, T)) + (R - 1500) / 12) + tie
        else:
            pts = W + 0.5 * D
            key = pct + 1e-3 * C + tie
        if lg.fmt == sim.CFB:
            key, div = pct + (R - 1500) / 900 + tie, C.astype(np.float64)
        elif lg.fmt == sim.MARCH:
            key, div = pct * 0.35 + (R - 1500) / 1000 + tie, C.astype(np.float64)
        fixed = self.bracket() if use_bracket else None
        fmt = sim.FIXED if fixed is not None else lg.fmt
        real = int(self.pw.sum())
        stage, used = sim.playoffs(seed, fmt, key.astype(np.float64), R, self.conf, div, float(p.home), self.pw,
                                   fixed if fixed is not None else np.zeros(12, np.int64))
        if real and fmt != sim.TABLE and T < 41 or (real and fixed is not None):
            # Keep only the runs whose tie-breaks produced the bracket that is really being played.
            ok = np.where(used == real)[0] if T < 41 else np.arange(runs)
            # Leagues settle ties by head-to-head and other rules not modelled here. If the usual
            # order can't produce the real bracket, try every order among tied teams.
            for extra in range(40):
                if len(ok) >= 20 or fixed is not None:
                    break
                base = pts if lg.mode == sim.MODE_NHL else pct
                loose = np.round(base, 6) + rng.random((runs, T)) * 1e-5
                st2, used = sim.playoffs(seed + 100 + extra, fmt, loose.astype(np.float64), R, self.conf, div, float(p.home),
                                         self.pw, np.zeros(12, np.int64))
                hit = np.where(used == real)[0]
                if len(hit):
                    stage = st2
                    ok = hit
            if len(ok) < 5:
                raise RuntimeError(f"{lg.id}: simulated bracket doesn't match the real playoff games")
            pick = ok[np.arange(runs) % len(ok)]
            W, L, D, R, stage, pts = W[pick], L[pick], D[pick], R[pick], stage[pick], pts[pick]
            out = out[pick] if out.size else out
        return {"W": W, "L": L, "D": D, "R": R, "pts": pts, "stage": stage, "out": out, "watch": ix[: out.shape[1]]}


def coverage(lg, book, teams_all, p, season, frac, sigma, runs=600):
    """For each team: did its final total land inside the 80% range we would have given, and the forecast's CRPS."""
    g = book.g
    reg = g[(g["season"] == season) & (g["phase"] == "reg") & g["hs"].notna()]
    if reg.empty:
        return []
    cut = reg["start"].iloc[min(int(len(reg) * frac), len(reg) - 1)] if frac > 0 else reg["start"].iloc[0]
    teams = {k: {"conf": "", "div": ""} for k in sorted(set(reg["home"]) | set(reg["away"])) if k != "lower"}
    q = rt.Params(**{**p.dict(), "sigma_start": sigma, "sigma_mid": sigma})
    s = Season(lg, book, teams, q, season, cut)
    ix = s.left[~np.isnan(book.hs[s.left])]
    W, L, D, *_ = sim.regular(1, runs, s.r0, sigma, s.home[ix], s.away[ix], g["neutral"].to_numpy()[ix],
                              g["conf_game"].to_numpy()[ix], s.w0, s.l0, s.t0, s.cw0, s.cl0, params_for_sim(q, s.mult),
                              float(p.home), lg.mode, p.draw, 0)
    val = W.astype(float)
    if lg.mode == sim.MODE_SOCCER:
        val = 3.0 * W + D
    elif lg.mode == sim.MODE_NHL:
        val = 2.0 * W + D
    elif lg.mode == sim.MODE_PLAIN:
        val = W + 0.5 * D
    act = Season(lg, book, teams, q, season, reg["start"].max() + pd.Timedelta(days=1))
    fin = {sim.MODE_SOCCER: 3 * act.w0 + act.t0, sim.MODE_NHL: 2 * act.w0 + act.t0}.get(lg.mode, act.w0 + 0.5 * act.t0)
    rng = np.random.default_rng(0)
    hits = []
    for t in range(len(teams)):
        x = val[:, t] + rng.uniform(-0.5, 0.5, runs)          # spread whole numbers so ranges aren't too generous
        lo, hi = np.quantile(x, [0.1, 0.9])
        xs = np.sort(val[:, t])
        n = len(xs)
        crps = np.abs(xs - fin[t]).mean() - np.sum((2 * np.arange(1, n + 1) - n - 1) * xs) / n ** 2
        hits.append((lo <= fin[t] + rng.uniform(-0.5, 0.5) <= hi, crps))
    return hits
