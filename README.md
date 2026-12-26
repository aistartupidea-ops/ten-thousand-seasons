# Ten Thousand Seasons

Season forecasts for nine leagues. Each season is simulated 10,000 times, and each team's name is printed as tall as its chance.

To put it online, follow [SETUP.md](SETUP.md).

| Folder | What's in it |
| --- | --- |
| `engine/` | Python: downloads scores, rates teams, simulates seasons, writes JSON |
| `configs/` | Each league's settings and its one-time test result |
| `web/` | The website (React, no UI kit) |
| `worker/` | Visitor stats: collector, private report, daily cleanup |
| `log/` | Every published game forecast, added to and never edited |
| `docs/DECISIONS.md` | Choices, caveats and what isn't built yet |

## Run it on your computer

Needs Python 3.13 and Node 22.

```
pip install -r requirements.txt
python engine/build.py          # refresh every forecast (about 1 minute, 10 the first time)
python -m pytest engine/tests
npm install && npm --prefix web install
npm --prefix web run dev        # http://localhost:5173
npm run test:worker
```

`python engine/tune.py` picks settings again. Do that once a year at most, and write down why in `docs/DECISIONS.md`.

## Data

Public files on GitHub from nflverse, sportsdataverse, openfootball and FPL Core Insights. No API key needed.
