"""Rachunki listy: linia regresji z 30 tygodni, beta, Ichimoku, część w akcjach. Bez sieci. Te same wzory co strona Fundamenta (momentum/metoda.py, docs/js/kat.js)."""
import datetime as dt
import math

TYG = 30              # linia z tylu ostatnich tygodni
KUP, TRZYMAJ = 10, 30
BETA_MAX, MC_MIN = 2.0, 1e10
BETA_MIN_MIES = 24    # krócej notowana spółka nie ma bety i odpada
ZMIENNOSC = 0.25


def zamkniete(d, today=None):
    """Ile pierwszych tygodni jest zamkniętych (data = poniedziałek, tydzień zamknięty od soboty)."""
    today = today or dt.date.today()
    return sum(1 for x in d if dt.date.fromisoformat(x) + dt.timedelta(days=5) <= today)


def linia(c):
    """Linia najmniejszych kwadratów na logarytmie kursu z 30 tygodni: {v: wartości, kat: wzrost na tydzień, z: kurs względem końca linii} albo None."""
    c = c[-TYG:]
    if len(c) < TYG or any(not x or x <= 0 for x in c):
        return None
    y = [math.log(x) for x in c]
    sx, sy = (TYG - 1) / 2, sum(y) / TYG
    b = sum((i - sx) * (v - sy) for i, v in enumerate(y)) / sum((i - sx) ** 2 for i in range(TYG))
    v = [math.exp(sy + b * (i - sx)) for i in range(TYG)]
    return {"v": v, "kat": math.exp(b) - 1, "z": c[-1] / v[-1] - 1}


def miesiace(d, c):
    """Ostatnie zamknięcie każdego miesiąca; tydzień należy do miesiąca swojego piątku."""
    return {(dt.date.fromisoformat(x) + dt.timedelta(days=4)).isoformat()[:7]: v for x, v in zip(d, c) if v and v > 0}


def beta(s, spy, mies=60):
    """Beta z miesięcznych zmian do SPY z ostatnich 5 lat."""
    a, b = miesiace(s["d"], s["c"]), miesiace(spy["d"], spy["c"])
    k = sorted(set(a) & set(b))[-(mies + 1):]
    x = [b[q] / b[p] - 1 for p, q in zip(k, k[1:])]
    y = [a[q] / a[p] - 1 for p, q in zip(k, k[1:])]
    if len(x) < BETA_MIN_MIES:
        return None
    mx, my = sum(x) / len(x), sum(y) / len(y)
    var = sum((v - mx) ** 2 for v in x)
    return sum((u - mx) * (w - my) for u, w in zip(x, y)) / var if var else None


def ichimoku(s):
    """Tenkan 9, Kijun 26, chmura (Senkou A / B 52) przesunięta o 26 tygodni w przód, Chikou 26 wstecz; tablice mają długość n + 26."""
    d, h, lo, c = s["d"], s["h"], s["l"], s["c"]
    n = len(c)
    if n < 78:
        return None

    def srodek(i, k):
        return None if i < k - 1 else (max(h[i - k + 1:i + 1]) + min(lo[i - k + 1:i + 1])) / 2
    pusto = [None] * 26
    t = [srodek(i, 9) for i in range(n)]
    k = [srodek(i, 26) for i in range(n)]
    a = pusto + [(x + y) / 2 if x is not None and y is not None else None for x, y in zip(t, k)]
    b = pusto + [srodek(i, 52) for i in range(n)]
    x = d + [(dt.date.fromisoformat(d[-1]) + dt.timedelta(days=7 * (i + 1))).isoformat() for i in range(26)]
    e = n - 1
    chm = None
    if a[e] is not None and b[e] is not None:
        chm = "nad" if c[e] > max(a[e], b[e]) else "pod" if c[e] < min(a[e], b[e]) else "w"
    return {"n": n, "x": x, "kurs": c + pusto, "tenkan": t + pusto, "kijun": k + pusto, "a": a, "b": b, "chikou": c[26:] + pusto + pusto,
            "odczyt": {"chmura": chm, "tenkan_nad": t[e] >= k[e], "kijun": c[e] / k[e] - 1}}


def wyrownaj(d, s):
    """Zamknięcia serii `s` na daty `d` (brak notowania = None) — QQQ i SPY na wykresie spółki."""
    m = dict(zip(s["d"], s["c"])) if s else {}
    return [m.get(x) for x in d]


def udzial(serie):
    """Jaka część pieniędzy w akcjach: 25 % ÷ roczna zmienność pierwszej dziesiątki z 6 miesięcy, najwyżej 100 %."""
    m = [miesiace(s["d"], s["c"]) for s in serie]
    k = sorted({x for q in m for x in q})[-7:]
    r = []
    for p, q in zip(k, k[1:]):
        z = [x[q] / x[p] - 1 for x in m if p in x and q in x]
        if z:
            r.append(sum(z) / len(z))
    if len(r) < 6:
        return None
    sr = sum(r) / len(r)
    zm = math.sqrt(sum((x - sr) ** 2 for x in r) / len(r) * 12)
    return {"zm": zm, "u": min(1.0, ZMIENNOSC / zm) if zm else 1.0}


def rynek(spy):
    """S&P 500 (SPY) wobec średniej z 10 miesięcy — tylko ostrzeżenie."""
    m = miesiace(spy["d"], spy["c"])
    v = [m[k] for k in sorted(m)[-10:]]
    return v[-1] / (sum(v) / 10) - 1 if len(v) == 10 else None


def warunek(w):
    """Dlaczego spółka nie może być na liście ("" = spełnia warunki)."""
    if w.get("usa") is False:
        return "lista obejmuje tylko giełdy USA"
    if w.get("mc") is not None and w["mc"] < MC_MIN:
        return "kapitalizacja poniżej 10 mld USD"
    if w.get("kt") is None or w.get("bt") is None:
        return "za krótko na giełdzie (brak bety albo linii z 30 tygodni)"
    return "beta 2 lub więcej" if w["bt"] >= BETA_MAX else ""


def ranking(wiersze):
    return sorted((w for w in wiersze if not warunek(w)), key=lambda w: -w["kt"])


def miejsce(rank, w, mam=False):
    """{m: miejsce albo None, co: kup / trzymaj / sprzedaj / nie, opis}. Miejsca powyżej 30 nie podajemy: skan obejmuje tylko najmocniejsze spółki."""
    zle = warunek(w)
    m = None if zle else next((i + 1 for i, x in enumerate(rank) if x["t"] == w["t"]), 1 + sum(x["kt"] > w["kt"] for x in rank))
    if m and m <= TRZYMAJ:
        return {"m": m, "co": "trzymaj" if mam else "kup" if m <= KUP else "nie", "opis": f"miejsce {m}"}
    return {"m": None, "co": "sprzedaj" if mam else "nie", "opis": zle or "poza pierwszą 30"}
