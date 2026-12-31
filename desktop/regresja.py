"""Rachunki listy: linia regresji z 30 tygodni, beta, część w akcjach, zbyt duże pozycje. Bez sieci. Te same wzory co strona Fundamenta (momentum/metoda.py, docs/js/kat.js)."""
import datetime as dt
import math

TYG = 30              # linia z tylu ostatnich tygodni
KUP, TRZYMAJ = 10, 30
BETA_MAX, MC_MIN = 2.0, 1e10
BETA_MIN_MIES = 24    # krócej notowana spółka nie ma bety i odpada
ZMIENNOSC = 0.25
NADMIAR = 2           # pozycja za duża, gdy jest warta ponad 2 × tyle, ile wypada po równo (przy 10 spółkach 20 %)
NERWY = {"USA": (1.08, 1.62), "GPW": (1.0, 1.44)}   # granice spokojna / zwykła / nerwowa: trzecie części wszystkich spółek w teście 2010–2026
ZAKRESY = (30, 52, 104, 260)
ZAKRES_NAZWA = {30: "30 tygodni", 52: "1 rok", 104: "2 lata", 260: "5 lat"}
# % przypadków, w których kurs był wyżej po 6 i 12 miesiącach (etap 236: USA od 10 mld USD ze spółkami wycofanymi i GPW, 2008–2026)
SZANSA = {"USA": {"zwykle": (61, 64), "góra": (63, 64), "krótka góra": (60, 65), "krótka dół": (59, 63), "dół": (57, 61)},
          "GPW": {"zwykle": (57, 60), "góra": (61, 64), "krótka góra": (60, 61), "krótka dół": (52, 56), "dół": (54, 60)}}
# co działo się przez 12 miesięcy przy podobnej zmienności tygodniowej (etap 237, % ): górna granica zmienności, 1 na 10 najgorszych, środek, 1 na 10 najlepszych, jak często po drodze spadek o 20 %
ROZRZUT = {"USA": ((0.025, -25, 8, 40, 23), (0.035, -25, 8, 41, 25), (0.045, -29, 8, 49, 30), (0.06, -32, 12, 64, 33), (9, -39, 21, 96, 34)),
           "GPW": ((0.035, -27, 6, 56, 27), (0.045, -33, 8, 64, 33), (0.06, -37, 10, 88, 37), (9, -38, 18, 137, 41)),
           "ETF": ((9, -13, 10, 28, 9),)}
# lista „na lata” (zasada użytkownika, research etapy 255–258, ten sam rachunek co momentum/na_lata.py na stronie): 100 największych spółek z USA, prosta z 10 lat,
# kanał = prosta ± 2 × odchylenie standardowe samej prostej z 36 miesięcy, w kanale ponad 80 % czasu i dziś; punkty = ile prosta rośnie na rok × udział czasu w kanale
PULA_LATA, OKNO, MIN_MIES, KANAL, KANAL_MIES, CZAS = 100, 120, 36, 2.0, 36, 0.8
OBROT_MIN = 5e5       # GPW: mniejszy obrót tygodniowy (mediana z pół roku, zł) = ostrzeżenie


def zamkniete(d, today=None):
    """Ile pierwszych tygodni jest zamkniętych (data = poniedziałek, tydzień zamknięty od soboty)."""
    today = today or dt.date.today()
    return sum(1 for x in d if dt.date.fromisoformat(x) + dt.timedelta(days=5) <= today)


def linia(c, n=TYG):
    """Linia najmniejszych kwadratów na logarytmie kursu z n (30) tygodni: {v: wartości, kat: wzrost na tydzień, z: kurs względem końca linii,
    kanal: połowa szerokości kanału (logarytm) = 2 × odchylenie samej prostej z km tygodni (30 % zakresu, jak 36 miesięcy z 10 lat), czas: udział tygodni w kanale, s: zwykłe odchylenie kursu od linii} albo None."""
    c = c[-n:]
    if len(c) < n or any(not x or x <= 0 for x in c):
        return None
    y = [math.log(x) for x in c]
    sx, sy = (n - 1) / 2, sum(y) / n
    b = sum((i - sx) * (v - sy) for i, v in enumerate(y)) / sum((i - sx) ** 2 for i in range(n))
    v = [math.exp(sy + b * (i - sx)) for i in range(n)]
    reszta = sum((q - math.log(x)) ** 2 for q, x in zip(y, v))
    km = round(0.3 * n)
    kanal = 2 * abs(b) * math.sqrt((km * km - 1) / 12)
    return {"v": v, "kat": math.exp(b) - 1, "z": c[-1] / v[-1] - 1, "s": math.sqrt(reszta / n), "kanal": kanal, "km": km, "czas": sum(abs(q - math.log(x)) <= kanal for q, x in zip(y, v)) / n}


def linie(c):
    """Linie z 30 tygodni, 1 roku, 2 i 5 lat (tylko te, na które starcza historii): [{w: zakres, n: tygodni, kat, razem: wzrost linii przez cały zakres, z, s, v0, v1}]."""
    o = []
    for w in ZAKRESY:
        n = min(w, len(c)) if len(c) >= 0.96 * w else w   # 5 lat z Yahoo to czasem 259 zamkniętych tygodni
        ln = linia(c, n)
        if ln:
            o.append({"w": w, "n": n, "kat": ln["kat"], "razem": ln["v"][-1] / ln["v"][0] - 1, "z": ln["z"], "s": ln["s"], "kanal": ln["kanal"], "km": ln["km"], "czas": ln["czas"], "v0": ln["v"][0], "v1": ln["v"][-1]})
    return o


def szansa(ls, t, etf=False):
    """Jak często kurs był wyżej po 6 i 12 miesiącach przy takim samym układzie linii: {uklad, m6, m12, zw6, zw12} (%, zw = zwykle, przy każdym układzie). To częstości z przeszłości, nie prognoza."""
    if len(ls) < 2 or ls[0]["w"] != TYG:
        return None
    gora = [x["kat"] > 0 for x in ls]
    u = "góra" if all(gora) else "dół" if not any(gora) else "krótka góra" if gora[0] else "krótka dół"
    if etf:   # fundusze: tylko zwykła częstość S&P 500 od 1957 r., bo układów było za mało, żeby coś z nich wnioskować
        return {"uklad": u, "m6": None, "m12": None, "zw6": 69, "zw12": 74}
    q = SZANSA["GPW" if t.endswith(".WA") else "USA"]
    return {"uklad": u, "m6": q[u][0], "m12": q[u][1], "zw6": q["zwykle"][0], "zw12": q["zwykle"][1]}


def rozrzut(c, t, etf=False):
    """Zakres wyników z przeszłości dla spółek o podobnej zmienności: {zm, zle, srodek, dobre, spadek} albo None. ETF: S&P 500 od 1956 r."""
    c = c[-53:]
    if len(c) < 53 or any(not x or x <= 0 for x in c):
        return None
    r = [math.log(b / a) for a, b in zip(c, c[1:])]
    sr = sum(r) / len(r)
    zm = math.sqrt(sum((x - sr) ** 2 for x in r) / len(r))
    q = next(x for x in ROZRZUT["ETF" if etf else "GPW" if t.endswith(".WA") else "USA"] if zm <= x[0])
    return {"zm": zm, "zle": q[1], "srodek": q[2], "dobre": q[3], "spadek": q[4]}


def sila(s, indeks, n):
    """Wynik spółki wobec indeksu z ostatnich n tygodni (0,1 = o 10 % lepsza) albo None."""
    m = dict(zip(indeks["d"], indeks["c"])) if indeks else {}
    if len(s["c"]) < n:
        return None
    a, b = m.get(s["d"][-n]), m.get(s["d"][-1])
    return (s["c"][-1] / s["c"][-n]) / (b / a) - 1 if a and b else None


def zgoda_prognoz(ls, prog):
    """Czy kurs (linia z 1 roku) i prognozy zysku na przyszły rok idą w tę samą stronę: {co: tak / wyprzedza / nie, opis, kurs, zysk} albo None."""
    ln = next((x for x in ls if x["w"] == 52), None)
    z = next(((prog or {})[k] for k in ("zysk1", "zysk0", "przych1") if (prog or {}).get(k) is not None), None)
    if not ln or z is None:
        return None
    a = ln["razem"]
    if a > 0 and z > 0:
        co, op = ("wyprzedza", "kurs rośnie dużo szybciej niż prognozowany zysk, więc rośnie głównie wycena") if a > 2 * z and a - z > 0.2 else ("tak", "kurs i prognozowany zysk rosną podobnie")
    elif a <= 0 and z <= 0:
        co, op = "tak", "kurs i prognozowany zysk spadają"
    else:
        co, op = "nie", "kurs rośnie, choć zysk ma spaść" if a > 0 else "kurs spada, choć zysk ma rosnąć"
    return {"co": co, "opis": op, "kurs": a, "zysk": z}


def sygnaly(ls, wobec, nazwa, prog):
    """Wszystko, co mówi za wzrostem albo przeciw: [[nazwa, tak / nie]]. Sama lista: liczba zgodnych sygnałów nie zwiększała w teście trafności."""
    o = [[f"linia {ZAKRES_NAZWA[x['w']]} rośnie", x["kat"] > 0] for x in ls]
    if ls and ls[0]["w"] == TYG:
        o.append(["kurs nie jest wyjątkowo nisko pod linią", math.log(1 + ls[0]["z"]) >= -2 * max(ls[0]["s"], 0.005)])
    if wobec is not None:
        o.append([f"silniejsza niż {nazwa} (30 tygodni)", wobec > 0])
    for k, n in (("przych1", "analitycy: przychody w przyszłym roku wzrosną"), ("zysk1", "analitycy: zysk w przyszłym roku wzrośnie"), ("rew", "analitycy podnieśli prognozę zysku (90 dni)")):
        if (prog or {}).get(k) is not None:
            o.append([n, prog[k] > 0])
    return o


def dlugi(c, okno=OKNO):
    """`c` = miesięczne zamknięcia od debiutu (None = brak), `okno` = ile miesięcy bierze prosta (None = cała historia)
    → {lat, rok, bez, r2, odl, kanal, km, czas, pkt, v0, v1} albo None (za krótka historia). odl = kurs wobec prostej, kanal = połowa szerokości (logarytm), czas = udział miesięcy w kanale; pkt = None: nie spełnia warunków."""
    y = [math.log(x) if x and x > 0 else None for x in c]
    while y and y[0] is None:
        y = y[1:]
    lat = (len(y) - 1) / 12
    y = y[-(okno + 1):] if okno else y
    while y and y[0] is None:
        y = y[1:]
    n = len(y)
    i = [k for k in range(n) if y[k] is not None]
    m = len(i)
    if n < MIN_MIES + 1 or y[-1] is None or m < MIN_MIES:
        return None
    mx, my = sum(i) / m, sum(y[k] for k in i) / m
    vx, vy = sum((k - mx) ** 2 for k in i) / m, sum((y[k] - my) ** 2 for k in i) / m
    b = sum((k - mx) * (y[k] - my) for k in i) / m / vx
    e = {k: y[k] - my - b * (k - mx) for k in i}
    km = KANAL_MIES if okno else max(KANAL_MIES, round(0.3 * (n - 1)))   # 10 lat: 36 miesięcy; cała historia: ta sama część zakresu (30 %)
    kanal = KANAL * abs(b) * math.sqrt((km ** 2 - 1) / 12)   # odchylenie standardowe km kolejnych punktów prostej o nachyleniu b
    czas = sum(abs(v) <= kanal for v in e.values()) / m
    naj = max((y[k] - y[k - 12] for k in range(12, n) if y[k] is not None and y[k - 12] is not None), default=0.0)
    bn = (y[-1] - y[0] - naj) / (n - 1 - 12)
    bez = math.exp(12 * bn) - 1
    ok = b > 0 and czas > CZAS and abs(e[n - 1]) <= kanal
    return {"lat": lat, "rok": math.exp(12 * b) - 1, "bez": bez, "r2": b * b * vx / vy if vy > 0 else 0.0, "odl": math.exp(e[n - 1]) - 1, "kanal": kanal, "km": km, "czas": czas,
            "pkt": 100 * (math.exp(12 * b) - 1) * czas if ok else None, "v0": math.exp(my - b * mx), "v1": math.exp(my + b * (n - 1 - mx))}


def ranking_lata(wiersze):
    return sorted((w for w in wiersze if w.get("pkt") is not None), key=lambda w: -w["pkt"])


def ocena_lata(rank, t):
    """Spółka trzymana na lata: zostaje, dopóki jest w pierwszej 10; sprawdzamy co 3 miesiące."""
    if not rank:
        return {"co": "brak", "opis": "pobierz listę „na lata”, żeby ocenić"}
    m = next((i + 1 for i, w in enumerate(rank) if w["t"] == t), None)
    return {"co": "dobrze", "opis": f"miejsce {m} na liście „na lata”"} if m and m <= KUP else {"co": "slabo", "opis": "poza pierwszą 10 listy „na lata”: sprzedaj przy przeglądzie"}


def ocena_linii(ls, indeks, nazwa, etf=False):
    """Własna spółka albo ETF, bez miejsca na liście: {co: dobrze / uwaga / slabo, opis}. W teście (etap 235) spółki z opadającą linią albo wolniejsze od indeksu wypadały potem słabiej; ETF-ów nie testowano."""
    if not ls or ls[0]["w"] != TYG:
        return {"co": "brak", "opis": "za krótka historia na linię z 30 tygodni"}
    a, i = ls[0], linia(indeks)
    wolniej = bool(i) and a["kat"] <= i["kat"]
    rosnie, pod = a["kat"] > 0, math.log(1 + a["z"]) < -2 * max(a["s"], 0.005)
    if etf:
        return {"co": "dobrze", "opis": "linia z 30 tygodni rośnie"} if rosnie else {"co": "uwaga", "opis": "linia z 30 tygodni opada"}
    if not rosnie and wolniej:
        return {"co": "slabo", "opis": f"linia opada i jest słabsza od {nazwa}"}
    if not rosnie:
        return {"co": "uwaga", "opis": f"linia opada, ale wolniej niż {nazwa}"}
    if pod:
        return {"co": "uwaga", "opis": "linia rośnie, ale kurs jest wyjątkowo nisko pod nią"}
    return {"co": "uwaga", "opis": f"rośnie wolniej niż {nazwa}"} if wolniej else {"co": "dobrze", "opis": f"rośnie szybciej niż {nazwa}"}


def nerwowosc(c, gpw=False):
    """Odchylenie od linii z 30 tygodni wobec zwykłych tygodniowych ruchów tej samej spółki (74 tygodnie przed tym oknem): {x, co: spokojna / zwykła / nerwowa} albo None (za krótka historia). Tylko informacja."""
    ln = linia(c)
    p = c[-(TYG + 74):-TYG + 1]
    if not ln or len(p) < 41 or any(not x or x <= 0 for x in p):
        return None
    r = [math.log(b / a) for a, b in zip(p, p[1:])]
    sr = sum(r) / len(r)
    x = ln["s"] / max(math.sqrt(sum((v - sr) ** 2 for v in r) / len(r)), 0.004)
    a, b = NERWY["GPW" if gpw else "USA"]
    return {"x": x, "co": "spokojna" if x <= a else "zwykła" if x <= b else "nerwowa"}


def miesiace(d, c):
    """Ostatnie zamknięcie każdego miesiąca; tydzień należy do miesiąca swojego piątku."""
    return {(dt.date.fromisoformat(x) + dt.timedelta(days=4)).isoformat()[:7]: v for x, v in zip(d, c) if v and v > 0}


def beta(s, indeks, mies=60):
    """Beta z miesięcznych zmian do indeksu (SPY albo WIG) z ostatnich 5 lat."""
    a, b = miesiace(s["d"], s["c"]), miesiace(indeks["d"], indeks["c"])
    k = sorted(set(a) & set(b))[-(mies + 1):]
    x = [b[q] / b[p] - 1 for p, q in zip(k, k[1:])]
    y = [a[q] / a[p] - 1 for p, q in zip(k, k[1:])]
    if len(x) < BETA_MIN_MIES:
        return None
    mx, my = sum(x) / len(x), sum(y) / len(y)
    var = sum((v - mx) ** 2 for v in x)
    return sum((u - mx) * (w - my) for u, w in zip(x, y)) / var if var else None


def wyrownaj(d, s):
    """Zamknięcia serii `s` na daty `d` (brak notowania = None) — indeksy na wykresie spółki."""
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


def rynek(indeks):
    """Indeks (SPY albo WIG) wobec średniej z 10 miesięcy — tylko ostrzeżenie."""
    m = miesiace(indeks["d"], indeks["c"])
    v = [m[k] for k in sorted(m)[-10:]]
    return v[-1] / (sum(v) / 10) - 1 if len(v) == 10 else None


def warunek(w):
    """Dlaczego spółka nie może być na liście ("" = spełnia warunki)."""
    gpw = w["t"].endswith(".WA")   # GPW: WIG20 + mWIG40 + sWIG80, bez progu wielkości
    if w.get("usa") is False and not gpw:
        return "listy obejmują tylko giełdy USA i GPW"
    if not gpw and w.get("mc") is not None and w["mc"] < MC_MIN:
        return "kapitalizacja poniżej 10 mld USD"
    if w.get("kt") is None or w.get("bt") is None:
        return "za krótko na giełdzie (brak bety albo linii z 30 tygodni)"
    return "beta 2 lub więcej" if w["bt"] >= BETA_MAX else ""


def ranking(wiersze):
    return sorted((w for w in wiersze if not warunek(w)), key=lambda w: -w["kt"])


def zmiana_miejsca(wiersze):
    """{ticker: miejsce sprzed 4 tygodni} wśród dziś pobranych spółek, które dziś spełniają warunki."""
    r = sorted((w for w in wiersze if not warunek(w) and w.get("kt4") is not None), key=lambda w: -w["kt4"])
    return {w["t"]: i + 1 for i, w in enumerate(r)}


def miejsce(rank, w, mam=False):
    """{m: miejsce albo None, co: kup / trzymaj / sprzedaj / nie, opis}. Miejsca powyżej 30 nie podajemy: skan obejmuje tylko najmocniejsze spółki."""
    zle = warunek(w)
    m = None if zle else next((i + 1 for i, x in enumerate(rank) if x["t"] == w["t"]), 1 + sum(x["kt"] > w["kt"] for x in rank))
    if m and m <= TRZYMAJ:
        return {"m": m, "co": "trzymaj" if mam else "kup" if m <= KUP else "nie", "opis": f"miejsce {m}"}
    return {"m": None, "co": "sprzedaj" if mam else "nie", "opis": zle or "poza pierwszą 30"}


def zmniejsz(poz):
    """Które pozycje za bardzo urosły. `poz` = {ticker: (liczba akcji, kurs)} jednego rynku -> {ticker: {u: udział, limit, szt: ile sprzedać (0 = nic)}}.
    Limit = 2 × równa część: przy 10 spółkach 20 %, przy 5 spółkach 40 %. Sprzedajemy tylko nadwyżkę ponad limit (pełne akcje w dół), reszta rośnie dalej."""
    razem = sum(n * c for n, c in poz.values())
    if not razem:
        return {}
    limit = min(1.0, NADMIAR / min(len(poz), KUP))
    out = {}
    for t, (n, c) in poz.items():
        u = n * c / razem
        ile = (u - limit) * razem / c if u > limit + 1e-9 else 0
        out[t] = {"u": u, "limit": limit, "szt": math.floor(ile + 1e-9) if float(n).is_integer() else round(ile, 2)}
    return out
