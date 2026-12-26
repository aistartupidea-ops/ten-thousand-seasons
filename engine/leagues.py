"""One entry per league: how it is named, dated and decided."""
from __future__ import annotations

from dataclasses import dataclass

import pandas as pd

import sim


@dataclass(frozen=True)
class League:
    id: str
    name: str
    short: str
    prize: str                 # what the headline chance is a chance of
    fmt: int
    stages: tuple              # labels for playoff stages 1, 2, 3...
    first: int                 # first season loaded
    rolls: int                 # month when the next season's label takes over
    ahead: bool                # True when a season is named by the year it ends (2026-27 -> 2027)
    mode: int = sim.MODE_PLAIN
    early_look: bool = True    # show next season between seasons
    split: tuple = ()          # conference names, if the league has them
    divs: tuple = ()
    college: bool = False

    def season_on(self, day: pd.Timestamp) -> int:
        if self.ahead:
            return day.year + 1 if day.month >= self.rolls else day.year
        return day.year if day.month >= self.rolls else day.year - 1

    def label(self, season: int) -> str:
        return f"{season - 1}-{season % 100:02d}" if self.ahead else str(season)


L = [
    League("nfl", "NFL", "NFL", "the Super Bowl", sim.NFL,
           ("Make playoffs", "Divisional round", "Conference final", "Super Bowl", "Win it all"), 2012, 5, False,
           split=("AFC", "NFC"),
           divs=("AFC East", "AFC North", "AFC South", "AFC West", "NFC East", "NFC North", "NFC South", "NFC West")),
    League("nba", "NBA", "NBA", "the NBA title", sim.NBA,
           ("Make playoffs", "Second round", "Conference final", "NBA Finals", "Win it all"), 2012, 8, True,
           split=("East", "West")),
    League("nhl", "NHL", "NHL", "the Stanley Cup", sim.NHL,
           ("Make playoffs", "Second round", "Conference final", "Cup Final", "Win it all"), 2012, 8, True, mode=sim.MODE_NHL,
           split=("East", "West"), divs=("Atlantic", "Metropolitan", "Central", "Pacific")),
    League("epl", "Premier League", "Soccer", "the Premier League", sim.TABLE,
           ("Top four", "Win the league"), 2012, 7, True, mode=sim.MODE_SOCCER, early_look=False),
    League("cfb", "College football", "CFB", "the national title", sim.CFB,
           ("Make playoff", "Quarterfinal", "Semifinal", "Title game", "Win it all"), 2012, 7, False, early_look=False, college=True),
    League("mbb", "Men's college basketball", "Men's CBB", "the men's NCAA title", sim.MARCH,
           ("Make tournament", "Sweet 16", "Final Four", "Title game", "Win it all"), 2013, 10, True, early_look=False, college=True),
    League("wbb", "Women's college basketball", "Women's CBB", "the women's NCAA title", sim.MARCH,
           ("Make tournament", "Sweet 16", "Final Four", "Title game", "Win it all"), 2013, 10, True, early_look=False, college=True),
    League("mlb", "MLB", "MLB", "the World Series", sim.MLB,
           ("Make playoffs", "Division Series", "League Championship", "World Series", "Win it all"), 2012, 2, False,
           split=("AL", "NL"), divs=("AL East", "AL Central", "AL West", "NL East", "NL Central", "NL West")),
    League("wnba", "WNBA", "WNBA", "the WNBA title", sim.WNBA,
           ("Make playoffs", "Semifinals", "WNBA Finals", "Win it all"), 2012, 3, False),
]
LEAGUES = {x.id: x for x in L}
