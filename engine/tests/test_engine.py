"""Checks on the maths. Tests marked `real` use downloaded league files and are skipped without them."""
import json

import numpy as np
import pandas as pd
import pytest

import build
import forecast as fc
import ratings as rt
import sim
import sources
import tune
from leagues import LEAGUES

HAVE = (sources.ROOT / "data" / "raw").exists()
real = pytest.mark.skipif(not HAVE, reason="league files not downloaded")
NOW = pd.Timestamp("2026-12-26 18:00", tz="UTC")


def tiny():
    rows = [("1", 1, "2025-01-01", "A", "B", 10, 7), ("2", 1, "2025-01-08", "B", "A", 3, 20), ("3", 2, "2026-01-01", "A", "B", 5, 9)]
    d = pd.DataFrame(rows, columns=["game_id", "season", "start", "home", "away", "hs", "as"])
    return sources._frame(d.assign(phase="reg"))


def test_elo_matches_hand_calculation():
    p, rh, ra, final, _ = rt.Book(tiny()).run(rt.Params(k=20, home=50, carry=0.5, mov=False))
    e1 = 1 / (1 + 10 ** (-50 / 400))
    a = 1500 + 20 * (1 - e1)
    assert p[0] == pytest.approx(e1)
    e2 = 1 / (1 + 10 ** (-((3000 - a) - a + 50) / 400))
    a2 = a + 20 * e2
    assert rh[2] == pytest.approx(1500 + 0.5 * (a2 - 1500))           # halfway back between seasons
    assert final.sum() == pytest.approx(3000)                          # points move between teams, never appear


def test_a_result_never_changes_its_own_forecast_or_earlier_ones():
    g = tiny()
    before = rt.Book(g).run(rt.Params())[0]
    g2 = g.copy()
    g2.loc[2, ["hs", "as"]] = [50, 0]
    assert np.allclose(before, rt.Book(g2).run(rt.Params())[0])


def test_soccer_probabilities_add_to_one_and_stay_valid():
    p = np.linspace(0.01, 0.99, 99)
    w, d, l = rt.soccer_probs(p, 0.28)
    assert np.allclose(w + d + l, 1) and min(w.min(), d.min(), l.min()) >= -1e-12
    assert np.allclose(w + d / 2, p)


def test_series_simulation_matches_exact_odds():
    n, T = 40_000, 2
    pw = np.zeros((41, 41), np.int64)

    from numba import njit

    @njit
    def many(r, pat, need, home, pw, n):
        np.random.seed(1)
        c = 0
        for _ in range(n):
            c += sim._series(0, 1, need, pat, r, home, pw) == 0
        return c / n
    r = np.array([1560.0, 1500.0])
    got = many(r, sim.S7_2211, 4, 40.0, pw, n)
    ph, pa = 1 / (1 + 10 ** (-100 / 400)), 1 / (1 + 10 ** (-20 / 400))

    def exact(a, b):
        if a == 4: return 1.0
        if b == 4: return 0.0
        q = ph if sim.S7_2211[a + b] else pa
        return q * exact(a + 1, b) + (1 - q) * exact(a, b + 1)
    assert got == pytest.approx(exact(0, 0), abs=0.01)


SPOTS = {"nfl": 14, "nba": 16, "nhl": 16, "epl": 4, "cfb": 12, "mbb": 76, "wbb": 76, "mlb": 12, "wnba": 8}


@pytest.mark.parametrize("lid", list(LEAGUES))
def test_published_chances_add_up(lid):
    f = build.OUT / f"{lid}.json"
    if not f.exists():
        pytest.skip("not built")
    d = json.loads(f.read_text())
    s = np.array([t["s"] for t in d["teams"]])
    assert s[:, -1].sum() == pytest.approx(1, abs=0.03), "exactly one champion per season"
    assert s[:, 0].sum() == pytest.approx(SPOTS[lid], abs=0.15), "the right number of playoff places"
    assert (np.diff(s, axis=1) <= 0.0011).all(), "nobody reaches a later round more often than an earlier one"
    for t in d["teams"]:
        assert t["w"][1] <= t["w"][0] + 1 and t["w"][0] <= t["w"][2] + 1
        assert sum(t["h"][2:]) == pytest.approx(1, abs=0.03)
    assert len({t["k"] for t in d["teams"]}) == len(d["teams"]), "team addresses are unique"


def setup(lid):
    lg = LEAGUES[lid]
    book, teams, season = tune.load(lg, NOW)
    return lg, book, teams, season, rt.Params(**json.loads((tune.CONF / f"{lid}.json").read_text())["params"])


@real
@pytest.mark.parametrize("lid, season", [("nfl", 2023), ("nfl", 2024), ("nfl", 2025), ("nba", 2025), ("nba", 2026), ("nhl", 2025),
                                         ("nhl", 2026), ("mlb", 2025), ("mlb", 2026), ("wnba", 2026)])
def test_brackets_follow_the_real_playoffs(lid, season):
    """Stop halfway through a real postseason. Teams already knocked out must have no chance left."""
    lg, book, teams, _, p = setup(lid)
    g = book.g
    post = g[(g["season"] == season) & g["phase"].isin(["post", "playin"]) & g["hs"].notna()]
    cut = post["start"].iloc[len(post) // 2] + pd.Timedelta(hours=1)
    s = fc.Season(lg, book, teams, p, season, cut)
    assert s.pw.sum() > 0
    st = s.simulate(2000, seed=3)["stage"]
    title = dict(zip(s.keys, (st == len(lg.stages)).mean(0)))
    last = post.iloc[-1]
    champ = last["home"] if last["hs"] > last["as"] else last["away"]
    assert title[champ] > 0, "the real champion was still alive"
    alive_later = set(post[post["start"] > cut][["home", "away"]].to_numpy().ravel())
    dead = [k for k in s.keys if k not in alive_later]
    assert all(title[k] == 0 for k in dead), [k for k in dead if title[k] > 0]


@real
def test_college_playoff_picks_resemble_the_committee():
    lg, book, teams, season, p = setup("cfb")
    s = fc.Season(lg, book, teams, p, season, pd.Timestamp("2026-12-07", tz="UTC"))
    actual = {s.keys[i] for i in s.bracket()}
    make = (s.simulate(3000, seed=1, use_bracket=False)["stage"] >= 1).mean(0)
    top = {s.keys[i] for i in np.argsort(-make)[:12]}
    print("missed:", actual - top, "extra:", top - actual)
    assert len(actual & top) >= 9


@real
def test_forecasts_at_a_past_date_ignore_later_results():
    lg, book, teams, season, p = setup("nfl")
    cut = pd.Timestamp("2026-11-01", tz="UTC")
    a = fc.Season(lg, book, teams, p, season, cut)
    late = (book.g["start"] >= cut).to_numpy() & ~np.isnan(book.hs)
    book.hs, book.as_ = np.where(late, book.as_, book.hs), np.where(late, book.hs, book.as_)
    b = fc.Season(lg, book, teams, p, season, cut)
    assert np.allclose(a.r0, b.r0) and (a.w0 == b.w0).all()
