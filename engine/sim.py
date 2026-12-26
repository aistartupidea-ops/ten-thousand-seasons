"""Play out the rest of a season many times, then its real playoff format."""
from __future__ import annotations

import numpy as np
from numba import njit, prange

MODE_PLAIN, MODE_NHL, MODE_SOCCER = 0, 1, 2
OT_SHARE = 0.22       # share of NHL games that go past regulation (loser still gets a point)


@njit(cache=True)
def _wp(ra, rb, edge):
    return 1.0 / (1.0 + 10 ** (-(ra - rb + edge) / 400))


@njit(cache=True, parallel=True)
def regular(seed, runs, r0, sigma, h, a, neutral, conf, w0, l0, t0, cw0, cl0, k, home, mode, draw, watch):
    """Simulate remaining games. Ratings keep moving inside each run.

    Returns wins, losses, ties (or overtime losses), conference win pct, final ratings,
    and the home result of each watched game (1 win, 0 loss, 2 draw).
    """
    T, G = len(r0), len(h)
    W, L, D = np.empty((runs, T), np.int16), np.empty((runs, T), np.int16), np.empty((runs, T), np.int16)
    C, R = np.empty((runs, T), np.float32), np.empty((runs, T), np.float32)
    out = np.zeros((runs, watch), np.int8)
    for i in prange(runs):
        np.random.seed(seed * 1_000_003 + i)
        r = np.empty(T)
        for t in range(T):
            r[t] = r0[t] + sigma * np.random.normal()
        w, l, d, cw, cl = w0.copy(), l0.copy(), t0.copy(), cw0.copy(), cl0.copy()
        for g in range(G):
            x, y = h[g], a[g]
            p = _wp(r[x], r[y], 0.0 if neutral[g] else home)
            u = np.random.random()
            if mode == MODE_SOCCER:
                dr = min(draw * 4 * p * (1 - p), 2 * min(p, 1 - p))
                pw = p - dr / 2
                if u < pw:
                    res, code = 1.0, 1
                    w[x] += 1; l[y] += 1
                elif u < pw + dr:
                    res, code = 0.5, 2
                    d[x] += 1; d[y] += 1
                else:
                    res, code = 0.0, 0
                    l[x] += 1; w[y] += 1
            else:
                win = u < p
                res, code = (1.0, 1) if win else (0.0, 0)
                a1, b1 = (x, y) if win else (y, x)
                w[a1] += 1
                if mode == MODE_NHL and np.random.random() < OT_SHARE:
                    d[b1] += 1
                else:
                    l[b1] += 1
                if conf[g]:
                    cw[a1] += 1; cl[b1] += 1
            if g < watch:
                out[i, g] = code
            step = k * (res - p)
            r[x] += step
            r[y] -= step
        for t in range(T):
            W[i, t], L[i, t], D[i, t], R[i, t] = w[t], l[t], d[t], r[t]
            C[i, t] = cw[t] / (cw[t] + cl[t]) if cw[t] + cl[t] > 0 else 0.0
    return W, L, D, C, R, out


# Playoff building blocks -------------------------------------------------------------------------
@njit(cache=True)
def _series(x, y, need, pattern, r, home, pw):
    """x has home court. pattern[i] is 1 when game i is at x, 0 at y, 2 neutral. Starts from real results."""
    a, b = pw[x, y], pw[y, x]
    pw[-1, -1] += a + b            # how many real playoff games this bracket has used
    if a >= need:
        return x
    if b >= need:
        return y
    g = a + b
    while True:
        s = pattern[g]
        p = _wp(r[x], r[y], home if s == 1 else (-home if s == 0 else 0.0))
        if np.random.random() < p:
            a += 1
        else:
            b += 1
        g += 1
        if a >= need:
            return x
        if b >= need:
            return y


@njit(cache=True)
def _order(teams, key):
    idx = np.argsort(-key[teams])
    return teams[idx]


@njit(cache=True)
def _members(group, g):
    return np.where(group == g)[0]


ONE_HOME, ONE_NEUTRAL = np.array([1]), np.array([2])
S7_2211 = np.array([1, 1, 0, 0, 1, 0, 1])
S7_232 = np.array([1, 1, 0, 0, 0, 1, 1])
S5_221 = np.array([1, 1, 0, 0, 1])
S3_111 = np.array([1, 0, 1])
S3_HOME = np.array([1, 1, 1])


@njit(cache=True)
def _nfl(key, r, conf, div, home, pw, stage):
    champs = np.empty(2, np.int64)
    for c in range(2):
        team = _members(conf, c)
        firsts = np.empty(4, np.int64)
        for j in range(4):
            firsts[j] = _order(_members(div, c * 4 + j), key)[0]
        firsts = _order(firsts, key)
        rest = _order(np.array([t for t in team if t not in firsts]), key)
        seed = np.concatenate((firsts, rest[:3]))
        stage[seed] = 1
        rank = np.full(len(r), 99)
        for i in range(7):
            rank[seed[i]] = i
        left = [seed[0]]
        for i, j in ((1, 6), (2, 5), (3, 4)):
            left.append(_series(seed[i], seed[j], 1, ONE_HOME, r, home, pw))
        lv = np.array(left)
        lv = lv[np.argsort(rank[lv])]
        stage[lv] = 2
        x, y = _series(lv[0], lv[3], 1, ONE_HOME, r, home, pw), _series(lv[1], lv[2], 1, ONE_HOME, r, home, pw)
        stage[x] = 3; stage[y] = 3
        if rank[y] < rank[x]:
            x, y = y, x
        champs[c] = _series(x, y, 1, ONE_HOME, r, home, pw)
        stage[champs[c]] = 4
    stage[_series(champs[0], champs[1], 1, ONE_NEUTRAL, r, home, pw)] = 5


@njit(cache=True)
def _nba(key, r, conf, div, home, pw, stage):
    champs = np.empty(2, np.int64)
    for c in range(2):
        s = _order(_members(conf, c), key)
        seven = _series(s[6], s[7], 1, ONE_HOME, r, home, pw)
        loser = s[7] if seven == s[6] else s[6]
        other = _series(s[8], s[9], 1, ONE_HOME, r, home, pw)
        eight = _series(loser, other, 1, ONE_HOME, r, home, pw)
        b = np.array([s[0], eight, s[3], s[4], s[2], s[5], s[1], seven])
        stage[b] = 1
        rank = np.full(len(r), 99)
        for i in range(10):
            rank[s[i]] = i
        n = 8
        while n > 1:
            for i in range(n // 2):
                x, y = b[2 * i], b[2 * i + 1]
                if rank[y] < rank[x]:
                    x, y = y, x
                b[i] = _series(x, y, 4, S7_2211, r, home, pw)
                stage[b[i]] += 1
            n //= 2
        champs[c] = b[0]
    x, y = champs[0], champs[1]
    if key[y] > key[x]:
        x, y = y, x
    stage[_series(x, y, 4, S7_2211, r, home, pw)] = 5


@njit(cache=True)
def _nhl(key, r, conf, div, home, pw, stage):
    champs = np.empty(2, np.int64)
    for c in range(2):
        d1, d2 = _order(_members(div, c * 2), key), _order(_members(div, c * 2 + 1), key)
        if key[d2[0]] > key[d1[0]]:
            d1, d2 = d2, d1
        rest = _order(np.concatenate((d1[3:], d2[3:])), key)
        b = np.array([d1[0], rest[1], d1[1], d1[2], d2[0], rest[0], d2[1], d2[2]])
        stage[b] = 1
        n = 8
        while n > 1:
            for i in range(n // 2):
                x, y = b[2 * i], b[2 * i + 1]
                if key[y] > key[x]:
                    x, y = y, x
                b[i] = _series(x, y, 4, S7_2211, r, home, pw)
                stage[b[i]] += 1
            n //= 2
        champs[c] = b[0]
    x, y = champs[0], champs[1]
    if key[y] > key[x]:
        x, y = y, x
    stage[_series(x, y, 4, S7_2211, r, home, pw)] = 5


@njit(cache=True)
def _mlb(key, r, conf, div, home, pw, stage):
    champs = np.empty(2, np.int64)
    for c in range(2):
        firsts = np.empty(3, np.int64)
        for j in range(3):
            firsts[j] = _order(_members(div, c * 3 + j), key)[0]
        firsts = _order(firsts, key)
        rest = _order(np.array([t for t in _members(conf, c) if t not in firsts]), key)
        s = np.concatenate((firsts, rest[:3]))
        stage[s] = 1
        lo = _series(s[3], s[4], 2, S3_HOME, r, home, pw)
        hi = _series(s[2], s[5], 2, S3_HOME, r, home, pw)
        for t in (s[0], s[1], lo, hi):
            stage[t] = 2
        x = _series(s[0], lo, 3, S5_221, r, home, pw)
        y = _series(s[1], hi, 3, S5_221, r, home, pw)
        stage[x] = 3; stage[y] = 3
        rx = np.where(s == x)[0][0]; ry = np.where(s == y)[0][0]
        if ry < rx:
            x, y = y, x
        champs[c] = _series(x, y, 4, S7_232, r, home, pw)
        stage[champs[c]] = 4
    x, y = champs[0], champs[1]
    if key[y] > key[x]:
        x, y = y, x
    stage[_series(x, y, 4, S7_232, r, home, pw)] = 5


@njit(cache=True)
def _wnba(key, r, conf, div, home, pw, stage):
    s = _order(np.arange(len(r)), key)[:8]
    stage[s] = 1
    q = np.empty(4, np.int64)
    pairs = ((0, 7), (3, 4), (2, 5), (1, 6))
    for i in range(4):
        q[i] = _series(s[pairs[i][0]], s[pairs[i][1]], 2, S3_111, r, home, pw)
        stage[q[i]] = 2
    f = np.empty(2, np.int64)
    for i in range(2):
        x, y = q[2 * i], q[2 * i + 1]
        if key[y] > key[x]:
            x, y = y, x
        f[i] = _series(x, y, 3, S5_221, r, home, pw)
        stage[f[i]] = 3
    x, y = f[0], f[1]
    if key[y] > key[x]:
        x, y = y, x
    stage[_series(x, y, 4, S7_2211, r, home, pw)] = 4


@njit(cache=True)
def _cfp(seed, r, home, pw, stage):
    """12 seeds in order. Seeds 5 to 8 host the first round, everything later is neutral."""
    stage[seed] = 1
    g = np.empty(4, np.int64)
    for i in range(4):                                   # 8v9, 5v12, 6v11, 7v10
        a, b = ((7, 8), (4, 11), (5, 10), (6, 9))[i]
        g[i] = _series(seed[a], seed[b], 1, ONE_HOME, r, home, pw)
    q = np.empty(4, np.int64)
    byes = (0, 3, 2, 1)                                   # 1 v 8/9, 4 v 5/12, 3 v 6/11, 2 v 7/10
    for i in range(4):
        stage[g[i]] = 2; stage[seed[byes[i]]] = 2
        q[i] = _series(seed[byes[i]], g[i], 1, ONE_NEUTRAL, r, home, pw)
        stage[q[i]] = 3
    x = _series(q[0], q[1], 1, ONE_NEUTRAL, r, home, pw)
    y = _series(q[2], q[3], 1, ONE_NEUTRAL, r, home, pw)
    stage[x] = 4; stage[y] = 4
    stage[_series(x, y, 1, ONE_NEUTRAL, r, home, pw)] = 5


@njit(cache=True)
def _cfb(key, r, conf, div, home, pw, stage):
    """Before the real bracket is known: conference champions plus the best of the rest."""
    n_conf = conf.max() + 1
    boost = np.zeros(len(r))
    champs = []
    for c in range(n_conf):
        m = _members(conf, c)
        if len(m) < 6:
            continue
        top = _order(m, div + 1e-3 * key)[:2]              # div carries conference win pct here
        w = _series(top[0], top[1], 1, ONE_NEUTRAL, r, home, pw)
        champs.append(w)
        boost[w] = 0.15
    resume = key + boost
    ch = _order(np.array(champs), resume)[:5]
    others = _order(np.array([t for t in range(len(r)) if t not in ch]), resume)
    seed = _order(np.concatenate((ch, others[:7])), resume)
    _cfp(seed, r, home, pw, stage)


@njit(cache=True)
def _march(key, r, conf, div, home, pw, stage):
    """76 teams: one conference tournament winner each, then the best records and ratings."""
    n_conf = conf.max() + 1
    auto = []
    for c in range(n_conf):
        m = _members(conf, c)
        if len(m) < 6:
            continue
        b = _order(m, div + 1e-3 * key)[:8]
        if len(b) == 8:
            b = np.array([b[0], b[7], b[3], b[4], b[2], b[5], b[1], b[6]])
        else:
            b = b[:4]
            b = np.array([b[0], b[3], b[1], b[2]])
        n = len(b)
        while n > 1:
            for i in range(n // 2):
                b[i] = _series(b[2 * i], b[2 * i + 1], 1, ONE_NEUTRAL, r, home, pw)
            n //= 2
        auto.append(b[0])
    au = np.array(auto)
    taken = np.zeros(len(r), np.bool_)
    taken[au] = True
    others = _order(np.where(~taken)[0], key)
    field = _order(np.concatenate((au, others[:76 - len(au)])), key)
    stage[field] = 1
    b = np.empty(64, np.int64)
    b[:52] = field[:52]
    for i in range(12):                                   # opening round: 24 teams for 12 places
        b[52 + i] = _series(field[52 + i], field[75 - i], 1, ONE_NEUTRAL, r, home, pw)
    # Standard bracket order for 64 seeds.
    slot = np.zeros(1, np.int64)
    while len(slot) < 64:
        m2 = len(slot) * 2
        new = np.empty(m2, np.int64)
        for i in range(len(slot)):
            new[2 * i], new[2 * i + 1] = slot[i], m2 - 1 - slot[i]
        slot = new
    b = b[slot]
    n, rnd = 64, 0
    while n > 1:
        for i in range(n // 2):
            b[i] = _series(b[2 * i], b[2 * i + 1], 1, ONE_NEUTRAL, r, home, pw)
        n //= 2
        rnd += 1
        if rnd == 2:
            stage[b[:n]] = 2                              # Sweet 16
        elif rnd == 4:
            stage[b[:n]] = 3                              # Final Four
        elif rnd == 5:
            stage[b[:n]] = 4                              # title game
        elif rnd == 6:
            stage[b[0]] = 5


NFL, NBA, NHL, MLB, WNBA, CFB, MARCH, TABLE, FIXED = range(9)


@njit(cache=True, parallel=True)
def playoffs(seed, fmt, key, R, conf, div, home, pw, fixed):
    """key[run, team] sorts teams (higher is better). Returns the stage each team reached."""
    runs, T = key.shape
    out = np.zeros((runs, T), np.int8)
    used = np.zeros(runs, np.int64)
    for i in prange(runs):
        np.random.seed(seed * 7_000_003 + i)
        r, kk, st = R[i].astype(np.float64), key[i], np.zeros(T, np.int64)
        w = pw.copy() if T < 41 else pw
        d = div[i] if div.shape[0] > 1 else div[0]
        if fmt == NFL:
            _nfl(kk, r, conf, d.astype(np.int64), home, w, st)
        elif fmt == NBA:
            _nba(kk, r, conf, d.astype(np.int64), home, w, st)
        elif fmt == NHL:
            _nhl(kk, r, conf, d.astype(np.int64), home, w, st)
        elif fmt == MLB:
            _mlb(kk, r, conf, d.astype(np.int64), home, w, st)
        elif fmt == WNBA:
            _wnba(kk, r, conf, d.astype(np.int64), home, w, st)
        elif fmt == CFB:
            _cfb(kk, r, conf, d, home, w, st)
        elif fmt == MARCH:
            _march(kk, r, conf, d, home, w, st)
        elif fmt == TABLE:
            o = np.argsort(-kk)
            st[o[:4]] = 1
            st[o[0]] = 2
            st[o[T - 3:]] = -1
        elif fmt == FIXED:
            _cfp(fixed, r, home, w, st)
        out[i] = st.astype(np.int8)
        used[i] = w[-1, -1]
    return out, used
