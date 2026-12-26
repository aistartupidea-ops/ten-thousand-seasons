# Decisions worth remembering

- **What "sports markets" means here.** Chances of winning games and seasons, not betting lines.
- **Game settings** (how fast ratings move, home edge, carryover) were tuned on seasons from about 2015 up to the one before last, skipping 2020 and 2021, then tested once on the last full season.
- **Range settings** changed method once. The first version picked the spread whose 80% ranges held closest to 80% of the time. It was noisy with 32 teams, so it now picks the spread with the best CRPS over eight seasons. The NFL and NBA test ranges had been seen before that switch. Game forecasts were not affected.
- **Tie-breakers** are simplified: win percentage, then conference record, then chance. Once real playoffs start, only simulations that produce the real bracket are kept. This was checked against ten real postseasons.
- **College playoff field**: conference champions plus a mix of record and rating. It matched all 12 teams in 2026, which is one season, so don't lean on it.
- **March**: the NCAA fields are simulated until the real 76 team brackets are out in mid March. Reading the real bracket in is NOT built yet. Do that before the 2027 tournament starts.
- **Between seasons** MLB and WNBA replay last season's schedule with ratings pulled partway to average.
- **Premier League** past seasons come from openfootball, whose current file stopped updating in September 2026. The live season comes from FPL Core Insights.
