"""Load schedules and scores for every league into one common table.

Each loader returns (games, teams):
  games: one row per game with GAME_COLS
  teams: {team_key: {"name", "short", "abbr", "conf", "div"}}
All sources are free public files on GitHub. No API key is needed.
"""
from __future__ import annotations

import io
import json
import re
import time
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
SDV = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download"
GAME_COLS = ["game_id", "season", "start", "home", "away", "hs", "as", "neutral", "phase", "conf_game", "ot", "label"]


def fetch(url: str, refresh: bool = False) -> bytes | None:
    """Download with a disk cache. Returns None when the file doesn't exist."""
    path = RAW / re.sub(r"[^A-Za-z0-9.]+", "_", url.split("//", 1)[1])
    if path.exists() and not refresh:
        return path.read_bytes()
    for attempt in range(4):
        try:
            r = requests.get(url, timeout=90)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(r.content)
            return r.content
        except requests.RequestException:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def _frame(rows: pd.DataFrame) -> pd.DataFrame:
    df = rows.reindex(columns=GAME_COLS).copy()
    df["start"] = pd.to_datetime(df["start"], utc=True)
    for c in ("hs", "as"):
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["neutral"] = df["neutral"].fillna(False).astype(bool)
    df["conf_game"] = df["conf_game"].fillna(False).astype(bool)
    df["ot"] = df["ot"].fillna(False).astype(bool)
    df["label"] = df["label"].fillna("")
    df["game_id"] = df["game_id"].astype(str)
    return df.drop_duplicates("game_id", keep="last").sort_values(["start", "game_id"]).reset_index(drop=True)


# NFL ---------------------------------------------------------------------------------------
NFL = {  # key: (city, nickname, conference, division)
    "BUF": ("Buffalo", "Bills", "AFC", "AFC East"), "MIA": ("Miami", "Dolphins", "AFC", "AFC East"),
    "NE": ("New England", "Patriots", "AFC", "AFC East"), "NYJ": ("New York", "Jets", "AFC", "AFC East"),
    "BAL": ("Baltimore", "Ravens", "AFC", "AFC North"), "CIN": ("Cincinnati", "Bengals", "AFC", "AFC North"),
    "CLE": ("Cleveland", "Browns", "AFC", "AFC North"), "PIT": ("Pittsburgh", "Steelers", "AFC", "AFC North"),
    "HOU": ("Houston", "Texans", "AFC", "AFC South"), "IND": ("Indianapolis", "Colts", "AFC", "AFC South"),
    "JAX": ("Jacksonville", "Jaguars", "AFC", "AFC South"), "TEN": ("Tennessee", "Titans", "AFC", "AFC South"),
    "DEN": ("Denver", "Broncos", "AFC", "AFC West"), "KC": ("Kansas City", "Chiefs", "AFC", "AFC West"),
    "LV": ("Las Vegas", "Raiders", "AFC", "AFC West"), "LAC": ("Los Angeles", "Chargers", "AFC", "AFC West"),
    "DAL": ("Dallas", "Cowboys", "NFC", "NFC East"), "NYG": ("New York", "Giants", "NFC", "NFC East"),
    "PHI": ("Philadelphia", "Eagles", "NFC", "NFC East"), "WAS": ("Washington", "Commanders", "NFC", "NFC East"),
    "CHI": ("Chicago", "Bears", "NFC", "NFC North"), "DET": ("Detroit", "Lions", "NFC", "NFC North"),
    "GB": ("Green Bay", "Packers", "NFC", "NFC North"), "MIN": ("Minnesota", "Vikings", "NFC", "NFC North"),
    "ATL": ("Atlanta", "Falcons", "NFC", "NFC South"), "CAR": ("Carolina", "Panthers", "NFC", "NFC South"),
    "NO": ("New Orleans", "Saints", "NFC", "NFC South"), "TB": ("Tampa Bay", "Buccaneers", "NFC", "NFC South"),
    "ARI": ("Arizona", "Cardinals", "NFC", "NFC West"), "LA": ("Los Angeles", "Rams", "NFC", "NFC West"),
    "SF": ("San Francisco", "49ers", "NFC", "NFC West"), "SEA": ("Seattle", "Seahawks", "NFC", "NFC West"),
}


def nfl(seasons, refresh):
    raw = pd.read_csv(io.BytesIO(fetch("https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv", refresh)),
                      low_memory=False)
    d = raw[raw["season"].isin(seasons)].copy()
    moved = {"OAK": "LV", "SD": "LAC", "STL": "LA"}
    d["home"], d["away"] = d["home_team"].replace(moved), d["away_team"].replace(moved)
    clock = pd.to_datetime(d["gameday"] + " " + d["gametime"].fillna("13:00"))
    d["start"] = clock.dt.tz_localize("America/New_York").dt.tz_convert("UTC")
    d["hs"], d["as"] = d["home_score"], d["away_score"]
    d["neutral"] = d["location"].eq("Neutral")
    d["phase"] = d["game_type"].map(lambda t: "reg" if t == "REG" else "post")
    conf = {k: v[2] for k, v in NFL.items()}
    d["conf_game"] = d["home"].map(conf).eq(d["away"].map(conf))
    d["ot"] = d["overtime"].fillna(0).astype(int).astype(bool)
    d["label"] = d["game_type"].map({"WC": "Wild card", "DIV": "Divisional round", "CON": "Conference title game", "SB": "Super Bowl"})
    teams = {k: {"name": f"{c} {n}", "short": n, "abbr": k, "conf": cf, "div": dv} for k, (c, n, cf, dv) in NFL.items()}
    return _frame(d), teams


# ESPN-shaped files (NBA, WNBA, college basketball) --------------------------------------------
NBA_CONF = {"East": "ATL BOS BKN CHA CHI CLE DET IND MIA MIL NY ORL PHI TOR WSH".split(),
            "West": "DAL DEN GS HOU LAC LAL MEM MIN NO OKC PHX POR SAC SA UTAH".split()}


def _espn(tag, stem, seasons, refresh_season):
    out = []
    for s in seasons:
        b = fetch(f"{SDV}/{tag}/{stem}_{s}.parquet", refresh=(s == refresh_season))
        if b is None:
            continue
        d = pd.read_parquet(io.BytesIO(b))
        d["season"] = s
        out.append(d)
    d = pd.concat(out, ignore_index=True)
    done = d["status_type_completed"].fillna(False).astype(bool)
    d["hs"] = pd.to_numeric(d["home_score"], errors="coerce").where(done)
    d["as"] = pd.to_numeric(d["away_score"], errors="coerce").where(done)
    # A "completed" game with no points on either side was never played.
    void = done & (d["hs"].fillna(0) + d["as"].fillna(0) == 0)
    canceled = d["status_type_name"].fillna("").str.contains("CANCEL|FORFEIT")
    d = d[~void & ~canceled].copy()
    d["start"] = d["date"]
    d["home"], d["away"] = d["home_id"].astype(str), d["away_id"].astype(str)
    d["neutral"] = d["neutral_site"].fillna(False).astype(bool)
    d["conf_game"] = d["conference_competition"].fillna(False).astype(bool) if "conference_competition" in d else False
    d["ot"] = pd.to_numeric(d["status_period"], errors="coerce").fillna(0)
    d["label"] = d["notes_headline"].fillna("") if "notes_headline" in d else ""
    return d


def _espn_teams(d, ids):
    latest = d.sort_values("start")
    teams = {}
    for side in ("home", "away"):
        for r in latest[latest[side].isin(ids)].drop_duplicates(side, keep="last").itertuples():
            k = getattr(r, side)
            teams.setdefault(k, {"name": getattr(r, f"{side}_display_name"), "loc": getattr(r, f"{side}_location"),
                                 "nick": getattr(r, f"{side}_name"), "abbr": getattr(r, f"{side}_abbreviation"),
                                 "sdn": getattr(r, f"{side}_short_display_name"), "conf": "", "div": ""})
    return teams


def nba(seasons, refresh):
    d = _espn("espn_nba_schedules", "nba_schedule", seasons, max(seasons) if refresh else None)
    abbr = {a: c for c, xs in NBA_CONF.items() for a in xs}
    d = d[d["home_abbreviation"].isin(abbr) & d["away_abbreviation"].isin(abbr)]
    d = d[d["season_type"].isin([2, 3, 5]) & ~d["type_abbreviation"].isin(["ALLSTAR", "CC"])]
    d["phase"] = d["season_type"].map({2: "reg", 3: "post", 5: "playin"})
    d["conf_game"] = d["home_abbreviation"].map(abbr).eq(d["away_abbreviation"].map(abbr))
    d["ot"] = d["ot"] > 4
    teams = _espn_teams(d, set(d["home"]) | set(d["away"]))
    for t in teams.values():
        t["conf"], t["short"] = abbr[t["abbr"]], t["nick"]
    return _frame(d), teams


def wnba(seasons, refresh):
    d = _espn("espn_wnba_schedules", "wnba_schedule", seasons, max(seasons) if refresh else None)
    d = d[d["season_type"].isin([2, 3]) & ~d["type_abbreviation"].isin(["ALLSTAR", "CC"])]
    n = pd.concat([d["home"] + d["season"].astype(str), d["away"] + d["season"].astype(str)]).value_counts()
    real = lambda side: (d[side] + d["season"].astype(str)).map(n) >= 12      # drops All-Star squads
    d = d[real("home") & real("away")]
    d["phase"] = d["season_type"].map({2: "reg", 3: "post"})
    d["ot"] = d["ot"] > 4
    cur = d[d["season"] == d["season"].max()]
    teams = _espn_teams(cur, set(cur["home"]) | set(cur["away"]))
    for t in teams.values():
        t["short"] = t["nick"]
    return _frame(d), teams


def _college(tag, stem, seasons, refresh):
    d = _espn(tag, stem, seasons, max(seasons) if refresh else None)
    d["phase"] = d["season_type"].map({2: "reg", 3: "post"}).fillna("reg")
    d = d[~d["home_display_name"].str.contains("TBD") & ~d["away_display_name"].str.contains("TBD")].copy()
    # Schools with only a few games in the file are lower-division opponents. They share one rating.
    n = pd.concat([d["home"] + "|" + d["season"].astype(str), d["away"] + "|" + d["season"].astype(str)]).value_counts()
    for side in ("home", "away"):
        small = (d[side] + "|" + d["season"].astype(str)).map(n) < 12
        d.loc[small, side] = "lower"
    d = d[~((d["home"] == "lower") & (d["away"] == "lower"))]
    d["ot"] = d["ot"] > (2 if stem.startswith("mbb") else 4)
    cur = d[d["season"] == d["season"].max()]
    teams = _espn_teams(cur, (set(cur["home"]) | set(cur["away"])) - {"lower"})
    hist = {}
    for side in ("home", "away"):
        for r in d.dropna(subset=[f"{side}_conference_id"]).drop_duplicates([side, "season"])[[side, "season", f"{side}_conference_id"]].itertuples(index=False):
            hist.setdefault(int(r[1]), {})[r[0]] = str(int(r[2]))
    names = (cur[cur["conf_game"] & cur["groups_name"].fillna("").ne("")]
             .groupby("home_conference_id")["groups_name"].agg(lambda s: s.mode().iat[0]).to_dict())
    conf = {}
    for side in ("home", "away"):
        for r in cur.dropna(subset=[f"{side}_conference_id"]).itertuples():
            conf[getattr(r, side)] = names.get(getattr(r, f"{side}_conference_id"), "Independent")
    outside = {k for k in teams if conf.get(k, "Independent") == "Independent"}      # not in Division I
    d["home"], d["away"] = d["home"].where(~d["home"].isin(outside), "lower"), d["away"].where(~d["away"].isin(outside), "lower")
    d = d[~((d["home"] == "lower") & (d["away"] == "lower"))]
    teams = {k: t for k, t in teams.items() if k not in outside}
    for k, t in teams.items():
        t["conf"] = (conf.get(k, "Independent").replace(" Conference", "").replace("Southeastern", "SEC")
                     .replace("Atlantic Coast", "ACC").replace("American Athletic", "American").replace("Metro", "MAAC"))
        t["short"] = t["loc"]
    out = _frame(d)
    out.attrs["conf"] = hist
    return out, teams


def mbb(seasons, refresh):
    return _college("espn_mens_college_basketball_schedules", "mbb_schedule", seasons, refresh)


def wbb(seasons, refresh):
    return _college("espn_womens_college_basketball_schedules", "wbb_schedule", seasons, refresh)


# NHL --------------------------------------------------------------------------------------------
NHL_DIV = {"Atlantic": "BOS BUF DET FLA MTL OTT TBL TOR", "Metropolitan": "CAR CBJ NJD NYI NYR PHI PIT WSH",
           "Central": "CHI COL DAL MIN NSH STL UTA WPG", "Pacific": "ANA CGY EDM LAK SEA SJS VAN VGK"}
NHL_SHORT = {"TOR": "Maple Leafs", "CBJ": "Blue Jackets", "DET": "Red Wings", "VGK": "Golden Knights"}


def nhl(seasons, refresh):
    out = []
    for s in seasons:
        fresh = refresh and s == max(seasons)
        b = fetch(f"{SDV}/nhl_schedules/nhl_schedule_{s}.parquet", fresh)
        if b is None:
            continue
        d = pd.read_parquet(io.BytesIO(b))
        d["season"] = s
        sc = fetch(f"{SDV}/nhl_scoring/scoring_{s}.parquet", fresh)
        extra = set()
        if sc is not None:
            g = pd.read_parquet(io.BytesIO(sc), columns=["game_id", "period_number"])
            extra = set(g.loc[pd.to_numeric(g["period_number"]) > 3, "game_id"].astype(str))
        d["ot"] = d["game_id"].astype(str).isin(extra)
        out.append(d)
    d = pd.concat(out, ignore_index=True)
    d["phase"] = d["game_type"].astype(str).map({"R": "reg", "P": "post", "2": "reg", "3": "post"})
    d = d[d["phase"].notna()].copy()
    moved = {"ARI": "UTA", "PHX": "UTA", "ATL": "WPG"}
    d["home"], d["away"] = d["home_team_abbr"].replace(moved), d["away_team_abbr"].replace(moved)
    done = d["game_state"].isin(["OFF", "FINAL"])
    d["hs"], d["as"] = d["home_score"].where(done), d["away_score"].where(done)
    d["start"] = d["game_time"].fillna(d["game_date"].astype(str) + "T23:00:00Z")
    div = {a: k for k, v in NHL_DIV.items() for a in v.split()}
    d["conf_game"] = [(div.get(h) in ("Atlantic", "Metropolitan")) == (div.get(a) in ("Atlantic", "Metropolitan"))
                      for h, a in zip(d["home"], d["away"])]
    d["neutral"], d["label"] = False, ""
    d = d[d["home"].isin(div) & d["away"].isin(div)]
    teams, cur = {}, d[d["season"] == d["season"].max()]
    for r in cur.drop_duplicates("home").itertuples():
        full = r.home_team_name
        teams[r.home] = {"name": full, "short": NHL_SHORT.get(r.home, full.split()[-1]), "abbr": r.home,
                         "conf": "East" if div[r.home] in ("Atlantic", "Metropolitan") else "West", "div": div[r.home]}
    return _frame(d), teams


# MLB ---------------------------------------------------------------------------------------------
MLB_DIV = {
    "AL East": "Orioles,Red Sox,Yankees,Rays,Blue Jays", "AL Central": "White Sox,Guardians,Tigers,Royals,Twins",
    "AL West": "Astros,Angels,Athletics,Mariners,Rangers", "NL East": "Braves,Marlins,Mets,Phillies,Nationals",
    "NL Central": "Cubs,Reds,Brewers,Pirates,Cardinals", "NL West": "Diamondbacks,Rockies,Dodgers,Padres,Giants"}


def mlb(seasons, refresh):
    out = []
    for s in seasons:
        b = fetch(f"{SDV}/mlb_schedules/mlb_schedule_{s}.parquet", refresh and s == max(seasons))
        if b is not None:
            d = pd.read_parquet(io.BytesIO(b))
            d["season"] = s
            out.append(d)
    d = pd.concat(out, ignore_index=True)
    d["phase"] = d["game_type"].map({"R": "reg", "F": "post", "D": "post", "L": "post", "W": "post"})
    d = d[d["phase"].notna() & ~d["detailed_state"].isin(["Postponed", "Cancelled"])].copy()
    done = d["abstract_state"].eq("Final") & d["home_score"].notna() & (d["home_score"] != d["away_score"])
    d["hs"], d["as"] = d["home_score"].where(done), d["away_score"].where(done)
    d["game_id"], d["start"] = d["game_pk"].astype(int), d["game_datetime"].fillna(d["game_date"])
    d["home"], d["away"] = d["home_team_id"].astype(int).astype(str), d["away_team_id"].astype(int).astype(str)
    d["neutral"], d["ot"], d["label"] = False, False, ""
    teams, cur = {}, d[d["season"] == d["season"].max()]
    for r in cur.drop_duplicates("home").itertuples():
        dv, nick = next((dv, n) for dv, names in MLB_DIV.items() for n in names.split(",") if r.home_team_name.endswith(n))
        teams[r.home] = {"name": r.home_team_name, "short": {"Diamondbacks": "D-backs"}.get(nick, nick), "abbr": "",
                         "conf": dv[:2], "div": dv}
    conf = {k: v["conf"] for k, v in teams.items()}
    d["conf_game"] = d["home"].map(conf).eq(d["away"].map(conf))
    d = d[d["home"].isin(teams) & d["away"].isin(teams)]
    return _frame(d), teams


# College football --------------------------------------------------------------------------------
def cfb(seasons, refresh):
    out = []
    for s in seasons:
        b = fetch(f"https://raw.githubusercontent.com/sportsdataverse/cfbfastR-data/main/schedules/csv/cfb_schedules_{s}.csv",
                  refresh and s == max(seasons))
        if b is not None:
            out.append(pd.read_csv(io.BytesIO(b), low_memory=False))
    d = pd.concat(out, ignore_index=True)
    fbs = lambda c: d[c].astype(str).str.lower().eq("fbs")
    d["home"] = d["home_team"].where(fbs("home_division"), "lower")
    d["away"] = d["away_team"].where(fbs("away_division"), "lower")
    d = d[~(d["home"].eq("lower") & d["away"].eq("lower"))].copy()
    d["hs"], d["as"], d["start"] = d["home_points"], d["away_points"], d["start_date"]
    d["neutral"] = d["neutral_site"].fillna(False).astype(bool)
    d["phase"] = d["season_type"].map({"postseason": "post"}).fillna("reg")
    d["conf_game"] = d["conference_game"].fillna(False).astype(bool)
    d["ot"] = False
    notes = d["notes"].fillna("")
    d["label"] = notes
    if "playoff.bracketSlot" in d:
        slot = d["playoff.bracketSlot"].fillna("")
        seeds = d["playoff.homeSeed"].fillna(0).astype(int).astype(str) + "v" + d["playoff.awaySeed"].fillna(0).astype(int).astype(str)
        d["label"] = notes.where(slot.eq(""), "CFP|" + slot + "|" + seeds + "|" + notes)
    teams, cur = {}, d[d["season"] == d["season"].max()]
    for side in ("home", "away"):
        for r in cur[cur[side] != "lower"].drop_duplicates(side).itertuples():
            k = getattr(r, side)
            teams.setdefault(k, {"name": k, "short": k, "abbr": "", "conf": getattr(r, f"{side}_conference"), "div": ""})
    hist = {}
    for side in ("home", "away"):
        for r in d[d[side] != "lower"].drop_duplicates([side, "season"])[[side, "season", f"{side}_conference"]].itertuples(index=False):
            hist.setdefault(int(r[1]), {})[r[0]] = str(r[2])
    out = _frame(d)
    out.attrs["conf"] = hist
    return out, teams


# Premier League --------------------------------------------------------------------------------------
EPL = {  # openfootball name without FC/AFC: (FPL code, short name). Codes match the live feed.
    "Arsenal": 3, "Aston Villa": 7, "Bournemouth": 91, "Brentford": 94, "Brighton & Hove Albion": 36, "Chelsea": 8,
    "Coventry City": 9, "Crystal Palace": 31, "Everton": 11, "Fulham": 54, "Hull City": 88, "Ipswich Town": 40,
    "Leeds United": 2, "Liverpool": 14, "Manchester City": 43, "Manchester United": 1, "Newcastle United": 4,
    "Nottingham Forest": 17, "Tottenham Hotspur": 6, "Sunderland": 56, "West Ham United": 21,
    "Wolverhampton Wanderers": 39, "Leicester City": 13, "Southampton": 20, "Burnley": 90, "Watford": 57,
    "Norwich City": 45, "West Bromwich Albion": 35, "Stoke City": 110, "Swansea City": 80, "Queens Park Rangers": 52,
    "Reading": 108, "Wigan Athletic": 111, "Cardiff City": 97, "Huddersfield Town": 38, "Middlesbrough": 25,
    "Luton Town": 102, "Sheffield United": 49, "Blackburn Rovers": 5, "Bolton Wanderers": 30}
EPL_ALIAS = {"Brighton": "Brighton & Hove Albion", "Tottenham": "Tottenham Hotspur", "Wolves": "Wolverhampton Wanderers"}


def _epl_name(raw):
    n = re.sub(r"\b(A?FC)\b", "", raw).strip()
    return EPL_ALIAS.get(n, n)


def epl(seasons, refresh):
    code = {n: str(c) for n, c in EPL.items()}
    rows, cur = [], max(seasons)
    for s in seasons:                       # past seasons: openfootball
        if s == cur:
            continue
        b = fetch(f"https://raw.githubusercontent.com/openfootball/football.json/master/{s - 1}-{s % 100:02d}/en.1.json")
        if b is None:
            continue
        for i, m in enumerate(json.loads(b)["matches"]):
            sc = m.get("score")
            ft = sc.get("ft") if isinstance(sc, dict) else sc
            if not ft:
                continue
            rows.append({"game_id": f"{s}-{i}", "season": s, "start": f"{m['date']}T15:00:00Z",
                         "home": code[_epl_name(m["team1"])], "away": code[_epl_name(m["team2"])], "hs": ft[0], "as": ft[1]})
    base = f"https://raw.githubusercontent.com/olbauday/FPL-Core-Insights/main/data/{cur - 1}-{cur}"
    teams = {}
    for r in pd.read_csv(io.BytesIO(fetch(f"{base}/teams.csv", refresh))).itertuples():
        full = next((n for n, c in EPL.items() if c == r.code), r.name)
        teams[str(r.code)] = {"name": full, "short": r.name, "abbr": r.short_name, "conf": "", "div": ""}
    for gw in range(1, 39):                 # this season: updated daily
        b = fetch(f"{base}/By%20Tournament/Premier%20League/GW{gw}/matches.csv", refresh)
        if b is None:
            continue
        for r in pd.read_csv(io.BytesIO(b)).itertuples():
            if pd.isna(r.home_team) or pd.isna(r.away_team):
                continue
            done = bool(r.finished)
            rows.append({"game_id": r.match_id, "season": cur, "start": r.kickoff_time,
                         "home": str(int(r.home_team)), "away": str(int(r.away_team)),
                         "hs": r.home_score if done else None, "as": r.away_score if done else None})
    d = pd.DataFrame(rows)
    d["start"] = pd.to_datetime(d["start"], utc=True, format="mixed")
    d["phase"], d["neutral"], d["conf_game"], d["ot"], d["label"] = "reg", False, False, False, ""
    return _frame(d), teams


LOADERS = {"nfl": nfl, "nba": nba, "nhl": nhl, "epl": epl, "cfb": cfb, "mbb": mbb, "wbb": wbb, "mlb": mlb, "wnba": wnba}
