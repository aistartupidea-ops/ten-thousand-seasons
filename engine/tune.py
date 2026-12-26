"""Choose settings on past seasons, then test once on the last complete season."""
from __future__ import annotations

import json
import sys
import time

import numpy as np
import pandas as pd

import forecast as fc
import ratings as rt
import sim
import sources
from leagues import LEAGUES

CONF = sources.ROOT / "configs"
SHORT_SEASONS = {2020, 2021}          # cut short or oddly scheduled; used for ratings, not for choosing


def load(lg, now, refresh=False):
    season = lg.season_on(now)
    g, teams = sources.LOADERS[lg.id](list(range(lg.first, season + 1)), refresh)
    book = rt.Book(g, g.attrs.get("conf"))
    return book, teams, season


def last_complete(book, season):
    g = book.g[(book.g["season"] == season)]
    return season if g["hs"].notna().mean() > 0.99 else season - 1


def tune(league_id: str, now: pd.Timestamp):
    lg = LEAGUES[league_id]
    t0 = time.time()
    book, teams, season = load(lg, now)
    test = last_complete(book, season)
    train = [s for s in book.seasons if lg.first + 3 <= s < test and s not in SHORT_SEASONS]
    p = rt.tune(book, train, rt.Params(), rt.GRID)
    pr, rh, ra, _, _ = book.run(p)
    y = book.result
    if lg.mode == sim.MODE_SOCCER:
        use = np.isin(book.season_label, train) & ~np.isnan(y)
        p.draw = rt.fit_draw(pr[use], y[use])
    # How unsure ratings are: the spread that gave the best season-long forecasts (lowest CRPS).
    recent = train[-8:]
    for frac, name in ((0.0, "sigma_start"), (0.5, "sigma_mid")):
        scores = {s: np.mean([c for yr in recent for _, c in fc.coverage(lg, book, teams, p, yr, frac, float(s))])
                  for s in (0, 15, 30, 45, 60, 75, 90, 110, 130, 150)}
        setattr(p, name, float(min(scores, key=scores.get)))
    # The one-time test.
    use = (book.season_label == test) & ~np.isnan(y)
    P, Y, N = pr[use], y[use], book.neutral[use]
    out = {"season": lg.label(test), "games": int(use.sum()), "brier": round(rt.brier(P, Y), 4)}
    if lg.mode == sim.MODE_SOCCER:
        w, d, l = rt.soccer_probs(P, p.draw)
        pick = np.argmax(np.stack([l, d, w]), 0)
        real = (Y * 2).astype(int)
        out |= {"right": int((pick == real).sum()), "home_right": int((real == 2).sum())}
    else:
        dec = Y != 0.5
        out |= {"right": int(((P >= 0.5) == (Y == 1))[dec].sum()), "home_right": int((Y == 1).sum()), "games": int(dec.sum())}
    out["range_hits_start"] = round(float(np.mean([h for h, _ in fc.coverage(lg, book, teams, p, test, 0.0, p.sigma_start)])), 3)
    out["range_hits_mid"] = round(float(np.mean([h for h, _ in fc.coverage(lg, book, teams, p, test, 0.5, p.sigma_mid)])), 3)
    CONF.mkdir(exist_ok=True)
    (CONF / f"{league_id}.json").write_text(json.dumps(
        {"params": p.dict(), "tuned_on": [lg.label(s) for s in train], "test": out}, indent=1) + "\n")
    print(league_id, p.dict(), out, f"{time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    now = pd.Timestamp.now(tz="UTC")
    for x in (sys.argv[1:] or LEAGUES):
        tune(x, now)
