"""Build every forecast and write the JSON the website reads.

    python build.py            all leagues, fresh data
    python build.py nfl nba    some leagues
    python build.py --cached   use files already downloaded
"""
from __future__ import annotations

import csv
import json
import re
import sys
import time
import unicodedata

import numpy as np
import pandas as pd

import forecast as fc
import ratings as rt
import sim
import sources
import tune
from leagues import LEAGUES

RUNS, TREND_RUNS, SAMPLES = 10_000, 3_000, 400
OUT = sources.ROOT / "web" / "public" / "data"
LOG = sources.ROOT / "log" / "games.csv"
LOG_FIELDS = ["made_at", "league", "game_id", "start", "home", "away", "p_home", "p_draw"]
BINS = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.01]


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower().replace("&", "and")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def r3(x):
    return round(float(x), 3)


def iso(t):
    return pd.Timestamp(t).strftime("%Y-%m-%dT%H:%MZ")


def game_prob(lg, s, i):
    """Pre-game chances from current ratings: (home win, draw)."""
    h, a = s.home[i], s.away[i]
    p = sim._wp(s.r0[h], s.r0[a], 0.0 if s.book.neutral[i] else float(s.p.home))
    if lg.mode == sim.MODE_SOCCER:
        w, d, _ = rt.soccer_probs(np.float64(p), s.p.draw)
        return float(w), float(d)
    return float(p), 0.0


def graded(lg, book, p, season):
    """How pre-game chances did on a season's finished games. Settings were fixed before that season."""
    pr = book.run(p)[0]
    y, use = book.result, (book.season_label == season) & ~np.isnan(book.hs)
    P, Y = pr[use], y[use]
    if not len(P):
        return None
    out = {"games": int(len(P))}
    if lg.mode == sim.MODE_SOCCER:
        w, d, l = rt.soccer_probs(P, p.draw)
        pick, real = np.argmax(np.stack([l, d, w]), 0), (Y * 2).astype(int)
        return out | {"right": int((pick == real).sum()), "home": int((real == 2).sum())}
    keep = Y != 0.5
    P, Y = P[keep], Y[keep]
    fav, won = np.maximum(P, 1 - P), (P >= 0.5) == (Y == 1)
    b = np.digitize(fav, BINS) - 1
    return {"games": int(len(P)), "right": int(won.sum()), "home": int(Y.sum()), "brier": round(rt.brier(P, Y), 4),
            "bins": [[int((b == k).sum()), int(won[b == k].sum()), r3(fav[b == k].sum())] for k in range(len(BINS) - 1)]}


def chances(res, n_stage):
    st = res["stage"]
    return np.stack([(st >= k).mean(0) for k in range(1, n_stage + 1)], 1)


def build(league_id, now, refresh=True, log_rows=None):
    lg = LEAGUES[league_id]
    book, teams, season = tune.load(lg, now, refresh)
    conf = json.loads((tune.CONF / f"{league_id}.json").read_text())
    p = rt.Params(**conf["params"])
    g = book.g
    cur = g[g["season"] == season]
    last = cur.loc[cur["hs"].notna(), "start"].max()
    over = cur["hs"].notna().mean() > 0.97 and last < now - pd.Timedelta(days=4) and cur.loc[cur["hs"].isna(), "start"].max() is pd.NaT \
        or (cur["hs"].notna().mean() > 0.99 and last < now - pd.Timedelta(days=20))
    champ = None
    if over:
        end = cur[cur["hs"].notna() & (cur["phase"] == "post")].iloc[-1] if (cur["phase"] == "post").any() else None
        if end is not None:
            champ = end["home"] if end["hs"] > end["as"] else end["away"]
    early = over and lg.early_look
    s = fc.Season(lg, book, teams, p, season, now, stand_in=early)
    T, keys, n_stage = s.T, s.keys, len(lg.stages)
    if lg.college:                       # only teams in a real conference can be simulated into the field
        pass

    start = g["start"]
    pending = np.where((cur_mask := (g["season"] == season).to_numpy()) & np.isnan(book.hs))[0] if not early else np.array([], int)
    horizon = now + pd.Timedelta(days=9)
    soon = [i for i in pending if now - pd.Timedelta(hours=5) < start.iat[i] <= horizon]
    # Watched games must be the first ones simulated, so put the next days' games in front.
    left = list(s.left)
    front = [i for i in left if i in set(soon)]
    s.left = np.array(front + [i for i in left if i not in set(front)], np.int64) if left else s.left
    res = s.simulate(RUNS, seed=int(now.strftime("%Y%m%d")) % 100_000, watch=len(front))
    ch = chances(res, n_stage)
    title = ch[:, -1]

    # Week by week, using only what was known at each point.
    trend_dates, trend_title, trend_make, week_ago = [], [], [], None
    if not early:
        first = cur["start"].min().normalize()
        points = [t for t in pd.date_range(first, now, freq="7D")][-24:]
        for t in points + [now - pd.Timedelta(days=7)]:
            if t < first:
                continue
            z = fc.Season(lg, book, teams, p, season, t)
            real_bracket = z.frac >= 1.0
            c = chances(z.simulate(TREND_RUNS, seed=7, use_bracket=real_bracket), n_stage)
            if t == now - pd.Timedelta(days=7):
                week_ago = c
            else:
                trend_dates.append(t.strftime("%Y-%m-%d"))
                trend_title.append(c[:, -1])
                trend_make.append(c[:, 0])
        trend_dates.append(now.strftime("%Y-%m-%d"))
        trend_title.append(title)
        trend_make.append(ch[:, 0])

    w, l, t = s.w0.copy(), s.l0.copy(), s.t0.copy()
    if lg.id == "cfb":                   # bowls and playoff games count in a school's record
        for i in s.post:
            x, y = (s.home[i], s.away[i]) if book.hs[i] > book.as_[i] else (s.away[i], s.home[i])
            w[x] += 1; l[y] += 1
    names, used = {}, set()
    for k in keys:
        n = slug(teams[k]["short"])
        names[k] = n if n not in used else slug(teams[k]["name"])
        used.add(names[k])
    rank = np.argsort(np.argsort(-s.r0[:T])) + 1
    pts = res["pts"]
    rows = []
    for i, k in enumerate(keys):
        rec = f"{w[i]}-{t[i]}-{l[i]}" if lg.mode == sim.MODE_SOCCER else (
            f"{w[i]}-{l[i]}-{t[i]}" if lg.mode == sim.MODE_NHL or t[i] else f"{w[i]}-{l[i]}")
        x = pts[:, i]
        lo, hi = np.quantile(x, [0.1, 0.9])
        a, b = int(x.min()), int(x.max())
        hist = np.histogram(x, bins=np.arange(a, b + 2))[0]
        step = 1
        while len(hist) > 26:            # wide ranges are grouped so the chart stays readable
            step *= 2
            hist = np.add.reduceat(hist, np.arange(0, len(hist), 2))
        row = {"k": names[k], "n": teams[k]["short"], "f": teams[k]["name"], "c": teams[k]["conf"], "d": teams[k]["div"],
               "rec": "" if early else rec, "rt": int(round(s.r0[i])), "rk": int(rank[i]),
               "w": [round(float(x.mean()), 1), int(round(lo)), int(round(hi))], "s": [r3(v) for v in ch[i]],
               "h": [a, step] + [r3(v / RUNS) for v in hist]}
        if lg.mode != sim.MODE_PLAIN and not early:
            row["pts"] = int(3 * w[i] + t[i]) if lg.mode == sim.MODE_SOCCER else int(2 * w[i] + t[i])
        if lg.mode == sim.MODE_SOCCER:
            row["down"] = r3((res["stage"][:, i] == -1).mean())
        if week_ago is not None:
            row["ch"] = [r3(ch[i, -1] - week_ago[i, -1]), r3(ch[i, 0] - week_ago[i, 0])]
        if trend_dates and (ch[i, 0] > 0.002 or max(v[i] for v in trend_make) > 0.02):
            row["tt"] = [r3(v[i]) for v in trend_title]
            row["tm"] = [r3(v[i]) for v in trend_make]
        rows.append(row)
    order = sorted(range(T), key=lambda i: (-title[i], -ch[i, 0], -s.r0[i]))
    at = {i: j for j, i in enumerate(order)}
    rows = [rows[i] for i in order]
    ref = lambda i: at[i] if i < T else -1

    watched = {gi: j for j, gi in enumerate(res["watch"])}
    games = []
    for i in soon:
        ph, pd_ = game_prob(lg, s, i)
        e = {"id": f"{lg.id}-{g['game_id'].iat[i]}", "t": iso(start.iat[i]), "h": ref(s.home[i]), "a": ref(s.away[i]), "p": r3(ph)}
        if pd_:
            e["dr"] = r3(pd_)
        if book.neutral[i]:
            e["nt"] = 1
        lab = g["label"].iat[i].split("|")[-1]
        if lab and "Group Play" not in lab:
            e["lb"] = lab
        if g["phase"].iat[i] != "reg" and (lg.id != "cfb" or g["label"].iat[i].startswith("CFP|")):
            e["po"] = 1
        if i in watched:                 # what each side's season looks like with a win and with a loss
            o = res["out"][:, watched[i]]
            for side, me, won, lost in (("sh", s.home[i], 1, 0), ("sa", s.away[i], 0, 1)):
                if me < T:
                    A, B = o == won, o == lost
                    if A.sum() > 200 and B.sum() > 200:
                        st = res["stage"][:, me]
                        e[side] = [r3((st[A] >= 1).mean()), r3((st[B] >= 1).mean()),
                                   r3((st[A] == n_stage).mean()), r3((st[B] == n_stage).mean())]
        both = s.home[i] < T and s.away[i] < T
        e["q"] = round((abs(0.5 - ph) * -200 + (s.r0[s.home[i]] + s.r0[s.away[i]]) / 2 - 1500) if both else -999)
        if both and s.r0[s.home[i]] > 0:
            games.append(e)
        if log_rows is not None and now < start.iat[i] < now + pd.Timedelta(days=3) and both:
            log_rows.append([iso(now), lg.id, g["game_id"].iat[i], iso(start.iat[i]), teams[keys[s.home[i]]]["short"],
                             teams[keys[s.away[i]]]["short"], r3(ph), r3(pd_)])
    pre = book.run(p)[0]
    recent = []
    for i in np.where(cur_mask & s.done & (start > now - pd.Timedelta(days=7)).to_numpy())[0] if not early else []:
        if s.home[i] < T and s.away[i] < T:
            ph, d_ = pre[i], 0.0
            if lg.mode == sim.MODE_SOCCER:
                ph, d_, _ = (float(v) for v in rt.soccer_probs(np.float64(pre[i]), p.draw))
            recent.append({"id": f"{lg.id}-{g['game_id'].iat[i]}", "t": iso(start.iat[i]), "h": ref(s.home[i]), "a": ref(s.away[i]),
                           "p": r3(ph), "hs": int(book.hs[i]), "as": int(book.as_[i])} | ({"dr": r3(d_)} if d_ else {}))
    # Whole schedule, compact, for team pages: [time, home, away, chance or [home, away score]]
    sched = []
    if not early:
        for i in np.where(cur_mask)[0]:
            if s.home[i] >= T and s.away[i] >= T:
                continue
            base = [iso(start.iat[i])[:10], ref(s.home[i]), ref(s.away[i]), int(book.neutral[i])]
            if s.done[i]:
                sched.append(base + [int(book.hs[i]), int(book.as_[i])])
            else:
                sched.append(base + [r3(game_prob(lg, s, i)[0])])

    # Real simulated seasons, for "play one season": champion, beaten finalist, champion's record.
    st = res["stage"]
    pick = np.linspace(0, RUNS - 1, SAMPLES).astype(int)
    samples = []
    for i in pick:
        c = int(np.argmax(st[i]))
        second = np.where(st[i] == n_stage - 1)[0]
        ru = ref(int(second[0])) if len(second) == 1 else -1
        a_, b_, d_ = int(res["W"][i, c]), int(res["L"][i, c]), int(res["D"][i, c])
        rec = f"{a_}-{d_}-{b_}" if lg.mode == sim.MODE_SOCCER else (f"{a_}-{b_}-{d_}" if d_ else f"{a_}-{b_}")
        samples.append([ref(c), ru, rec, int(i) + 1])
    test_season = conf["test"]["season"]
    live = None if early else graded(lg, book, p, season)
    test = graded(lg, book, p, tune.last_complete(book, season))
    status = "early" if early else ("over" if over else ("playoffs" if s.frac >= 1 else "season"))
    doc = {"id": lg.id, "name": lg.name, "short": lg.short, "prize": lg.prize,
           "season": lg.label(season + 1 if early else season), "status": status, "updated": iso(now),
           "data_to": iso(last), "played": s.reg_played, "total": s.reg_total, "runs": RUNS, "stages": list(lg.stages),
           "split": list(lg.split), "divs": list(lg.divs), "college": lg.college, "unit": "points" if lg.mode != sim.MODE_PLAIN else "wins",
           "champion": {"season": lg.label(season), "team": teams[champ]["short"]} if champ in teams else None,
           "teams": rows, "trend": trend_dates, "games": games, "recent": recent, "samples": samples,
           "test": {"season": test_season} | (test or {}), "live": live,
           "ranges": [conf["test"]["range_hits_start"], conf["test"]["range_hits_mid"]], "home_edge": p.home, "draw": p.draw}
    OUT.mkdir(parents=True, exist_ok=True)
    write(OUT / f"{lg.id}.json", doc)
    if sched:
        write(OUT / f"{lg.id}-games.json", sched)
    return doc


def write(path, obj):
    path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False) + "\n")


def append_log(rows):
    """Add forecasts for games that haven't started. Existing lines are never touched."""
    LOG.parent.mkdir(exist_ok=True)
    seen = {}
    if LOG.exists():
        with LOG.open() as f:
            for r in csv.DictReader(f):
                seen[(r["league"], r["game_id"])] = float(r["p_home"])
    new = [r for r in rows if (r[1], str(r[2])) not in seen or abs(seen[(r[1], str(r[2]))] - r[6]) >= 0.005]
    fresh = not LOG.exists()
    with LOG.open("a", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        if fresh:
            w.writerow(LOG_FIELDS)
        w.writerows(new)
    return len(new)


def published(docs_books, now):
    """Grade the last logged forecast before each start. This is the public record."""
    out = {}
    if not LOG.exists():
        return out
    log = pd.read_csv(LOG, dtype={"game_id": str})
    log = log[pd.to_datetime(log["made_at"], utc=True) < pd.to_datetime(log["start"], utc=True)]
    log = log.drop_duplicates(["league", "game_id"], keep="last")
    for lid, book in docs_books.items():
        d = log[log["league"] == lid].merge(book.g[["game_id", "hs", "as"]], on="game_id")
        d = d[d["hs"].notna()]
        if len(d):
            pick = np.where(d["p_home"] >= np.maximum(d["p_draw"], 1 - d["p_home"] - d["p_draw"]), 1,
                            np.where(d["p_draw"] > 1 - d["p_home"] - d["p_draw"], 0, -1))
            out[lid] = {"games": int(len(d)), "right": int((np.sign(d["hs"] - d["as"]) == pick).sum())}
    return out


def index(docs, now, record):
    keep = []
    for d in docs:
        keep.append({k: d[k] for k in ("id", "name", "short", "prize", "season", "status", "played", "total", "data_to",
                                        "champion", "test", "live", "ranges", "stages")}
                    | {"top": [{"k": t["k"], "n": t["n"], "p": t["s"][-1]} for t in d["teams"][:6]], "n_teams": len(d["teams"]),
                       "tail": [t["s"][-1] for t in d["teams"][6:80] if t["s"][-1] > 0]})
    write(OUT / "index.json", {"updated": iso(now), "runs": RUNS, "leagues": keep, "published": record})
    days = []
    for d in docs:
        for x in d["games"] + d["recent"]:
            if x["h"] < 0 or x["a"] < 0:
                continue
            h, a = d["teams"][x["h"]], d["teams"][x["a"]]
            days.append({**{k: v for k, v in x.items() if k not in ("h", "a")}, "l": d["id"], "h": h["n"], "a": a["n"],
                         "hk": h["k"], "ak": a["k"], "r": min(h["rk"], a["rk"]), "r2": max(h["rk"], a["rk"])})
    big = [x for x in days if x["l"] not in ("mbb", "wbb") or x["r2"] <= 60 or x["r"] <= 15]
    write(OUT / "games.json", sorted(big, key=lambda x: (x["t"], x["l"])))


def main(args):
    now = pd.Timestamp.now(tz="UTC").floor("min")
    refresh = "--cached" not in args
    ids = [a for a in args if not a.startswith("-")] or list(LEAGUES)
    docs, rows, books, failed = [], [], {}, []
    for lid in LEAGUES:
        if lid not in ids:
            f = OUT / f"{lid}.json"
            if f.exists():
                docs.append(json.loads(f.read_text()))
            continue
        t0 = time.time()
        try:
            d = build(lid, now, refresh, rows)
            books[lid] = tune.load(LEAGUES[lid], now)[0]
            docs.append(d)
            print(f"{lid}: {d['status']} {d['season']} played {d['played']}/{d['total']}, top "
                  + ", ".join(f"{t['n']} {t['s'][-1]:.1%}" for t in d["teams"][:4]) + f" ({time.time() - t0:.0f}s)", flush=True)
        except Exception as err:         # one broken feed must not take down the other leagues
            failed.append(lid)
            print(f"{lid}: FAILED, keeping the last good forecast. {type(err).__name__}: {err}", flush=True)
            if "--strict" in args:
                raise
            f = OUT / f"{lid}.json"
            if f.exists():
                docs.append(json.loads(f.read_text()))
    n = append_log(rows)
    index(docs, now, published(books, now))
    print(f"log: {n} new lines. failed: {failed or 'none'}")


if __name__ == "__main__":
    main(sys.argv[1:])
