"""Rachunki programu: rankingi (prosta regresji, kanał, punkty w każdym zakresie czasu), linie, beta, zbyt duże pozycje. Bez sieci. Ten sam wzór co strona Fundamenta (momentum/na_lata.py, docs/js/nalata.js)."""
import datetime as dt
import math

TYG = 30              # linia z tylu ostatnich tygodni
KUP, POKAZ = 10, 30    # pierwsza dziesiątka do kupienia; tyle miejsc pokazujemy
BETA_MIN_MIES = 24    # krócej notowana spółka nie ma bety
NADMIAR = 2           # pozycja za duża, gdy jest warta ponad 2 × tyle, ile wypada po równo (przy 10 spółkach 20 %)
ZAKRESY = (30, 52, 104, 260)
ZAKRES_NAZWA = {30: "30 tygodni", 52: "1 rok", 104: "2 lata", 260: "5 lat"}
# % przypadków, w których kurs był wyżej po 6 i 12 miesiącach (etap 236: USA od 10 mld USD ze spółkami wycofanymi i GPW, 2008–2026)
SZANSA = {"USA": {"zwykle": (61, 64), "góra": (63, 64), "krótka góra": (60, 65), "krótka dół": (59, 63), "dół": (57, 61)},
          "GPW": {"zwykle": (57, 60), "góra": (61, 64), "krótka góra": (60, 61), "krótka dół": (52, 56), "dół": (54, 60)}}
# co działo się przez 12 miesięcy przy podobnej zmienności tygodniowej (etap 237, % ): górna granica zmienności, 1 na 10 najgorszych, środek, 1 na 10 najlepszych, jak często po drodze spadek o 20 %
ROZRZUT = {"USA": ((0.025, -25, 8, 40, 23), (0.035, -25, 8, 41, 25), (0.045, -29, 8, 49, 30), (0.06, -32, 12, 64, 33), (9, -39, 21, 96, 34)),
           "GPW": ((0.035, -27, 6, 56, 27), (0.045, -33, 8, 64, 33), (0.06, -37, 10, 88, 37), (9, -38, 18, 137, 41)),
           "ETF": ((9, -13, 10, 28, 9),)}
# rankingi (zasada użytkownika, research etapy 255–260): w każdym zakresie prosta regresji, kanał = prosta ± 2 × odchylenie standardowe samej prostej z 30 % zakresu (10 lat: 36 miesięcy),
# warunki: prosta rośnie, w kanale ponad 80 % czasu i dziś; punkty = ile prosta rośnie na rok × udział czasu w kanale
PULA_USA, OKNO, MIN_MIES, KANAL, KANAL_MIES, CZAS = 100, 120, 36, 2.0, 36, 0.8
Z_NAZWA = {"max": "cała historia", "10l": "10 lat", "260": "5 lat", "104": "2 lata", "52": "1 rok", "30": "30 tygodni"}
Z_START = {"USA": "10l", "GPW": "30"}   # zakresy, które w teście działały najlepiej (etap 260)
OBROT_MIN = 5e5       # GPW: mniejszy obrót tygodniowy (mediana z pół roku, zł) = ostrzeżenie


def zamkniete(d, today=None):
    """Ile pierwszych tygodni jest zamkniętych (data = poniedziałek, tydzień zamknięty od soboty)."""
    today = today or dt.date.today()
    return sum(1 for x in d if dt.date.fromisoformat(x) + dt.timedelta(days=5) <= today)


def _kanal(b, km):
    return KANAL * abs(b) * math.sqrt((km ** 2 - 1) / 12)   # 2 × odchylenie standardowe km kolejnych punktów prostej o nachyleniu b


def linia(c, n=TYG):
    """Linia najmniejszych kwadratów na logarytmie kursu z n (30) tygodni: {v: wartości, kat: wzrost na tydzień, z: kurs względem końca linii, s: zwykłe odchylenie kursu od linii} albo None."""
    c = c[-n:]
    if len(c) < n or any(not x or x <= 0 for x in c):
        return None
    y = [math.log(x) for x in c]
    sx, sy = (n - 1) / 2, sum(y) / n
    b = sum((i - sx) * (v - sy) for i, v in enumerate(y)) / sum((i - sx) ** 2 for i in range(n))
    v = [math.exp(sy + b * (i - sx)) for i in range(n)]
    return {"v": v, "kat": math.exp(b) - 1, "z": c[-1] / v[-1] - 1, "s": math.sqrt(sum((q - math.log(x)) ** 2 for q, x in zip(y, v)) / n)}


def _r2(b, vx, reszta, ile=1.0):
    """Równość wzrostu: R² prostej (`vx` = wariancja czasu, `reszta` = średni kwadrat odchyleń). `ile` = 120 / liczba miesięcy: przeliczenie na 10 lat, żeby długa historia nie zawyżała wyniku
    (stosunek trendu do wahań R²/(1 − R²) rośnie z długością historii; research etap 261)."""
    q = b * b * vx * ile
    return q / (q + reszta) if q else 0.0


def tydzien(c, z):
    """Ocena z `z` ostatnich tygodni (5 lat to czasem 259 zamkniętych tygodni) → {n, rok, odl, kanal, km, czas, ok, v0, v1} albo None (za krótka historia)."""
    n = min(z, len(c)) if len(c) >= 0.96 * z else z
    c = c[-n:]
    if len(c) < n or any(not x or x <= 0 for x in c):
        return None
    y = [math.log(x) for x in c]
    sx, my = (n - 1) / 2, sum(y) / n
    b = sum((i - sx) * (v - my) for i, v in enumerate(y)) / sum((i - sx) ** 2 for i in range(n))
    e = [v - my - b * (i - sx) for i, v in enumerate(y)]
    km = int(0.3 * n + 0.5)
    kanal = _kanal(b, km)
    czas = sum(abs(v) <= kanal for v in e) / n
    return {"n": n, "rok": math.exp(365.25 / 7 * b) - 1, "odl": math.exp(e[-1]) - 1, "kanal": kanal, "km": km, "czas": czas, "r2": _r2(b, (n * n - 1) / 12, sum(v * v for v in e) / n),
            "ok": int(b > 0 and czas > CZAS and abs(e[-1]) <= kanal), "v0": math.exp(my - b * sx), "v1": math.exp(my + b * sx)}


def miesiac(c, okno=OKNO):
    """To samo z miesięcy: `c` = zamknięcia od debiutu (None = brak), `okno` = ile miesięcy bierze prosta (None = cała historia) → {od: ile miesięcy pominięto, rok, odl, kanal, km, czas, ok, v0, v1} albo None (krócej niż 3 lata)."""
    y = [math.log(x) if x and x > 0 else None for x in c]
    od = next((i for i, v in enumerate(y) if v is not None), len(y))
    if okno:
        od = next((i for i in range(max(od, len(y) - okno - 1), len(y)) if y[i] is not None), len(y))
    y = y[od:]
    n, i = len(y), [k for k, v in enumerate(y) if v is not None]
    m = len(i)
    if n < MIN_MIES + 1 or y[-1] is None or m < MIN_MIES:
        return None
    mx, my = sum(i) / m, sum(y[k] for k in i) / m
    b = sum((k - mx) * (y[k] - my) for k in i) / sum((k - mx) ** 2 for k in i)
    e = {k: y[k] - my - b * (k - mx) for k in i}
    km = KANAL_MIES if okno else max(KANAL_MIES, int(0.3 * (n - 1) + 0.5))
    kanal = _kanal(b, km)
    czas = sum(abs(v) <= kanal for v in e.values()) / m
    return {"od": od, "rok": math.exp(12 * b) - 1, "odl": math.exp(e[n - 1]) - 1, "kanal": kanal, "km": km, "czas": czas, "r2": _r2(b, sum((k - mx) ** 2 for k in i) / m, sum(v * v for v in e.values()) / m, OKNO / (n - 1)),
            "ok": int(b > 0 and czas > CZAS and abs(e[n - 1]) <= kanal), "v0": math.exp(my - b * mx), "v1": math.exp(my + b * (n - 1 - mx))}


def oceny(tyg, mies):
    """Oceny we wszystkich zakresach, na które starcza historii: {zakres: ocena z `pkt`}. `tyg` = tygodniowe, `mies` = miesięczne zamknięcia."""
    o = {"max": miesiac(mies or [], None), "10l": miesiac(mies or []), **{z: tydzien(tyg or [], int(z)) for z in ("260", "104", "52", "30")}}
    return {z: {**x, "pkt": max(0.0, 100 * x["rok"] * x["czas"])} for z, x in o.items() if x}


def powod(o):
    """Dlaczego spółka nie spełnia warunków w danym zakresie ("" = spełnia)."""
    if not o:
        return "za krótko na giełdzie"
    if o["ok"]:
        return ""
    return "prosta opada" if o["rok"] <= 0 else f"w kanale tylko {math.floor(o['czas'] * 100 + 1e-9)} % czasu" if o["czas"] <= CZAS else f"kurs dziś {'nad' if o['odl'] > 0 else 'pod'} kanałem"


def ranking(rows, z):
    """(spełniające warunki, rosnące bez warunków) w zakresie `z`, obie listy od największej liczby punktów; tylko spółki z puli rynku."""
    r = sorted((w for w in rows if w.get("pula", True) and (w["z"].get(z) or {}).get("rok", 0) > 0), key=lambda w: -w["z"][z]["pkt"])
    return [w for w in r if w["z"][z]["ok"]], [w for w in r if not w["z"][z]["ok"]]


def ocena_rankingu(rows, z, t):
    """Spółka trzymana według rankingu w zakresie `z`: zostaje, dopóki jest w pierwszej 10; sprawdzamy co 3 miesiące."""
    if z not in Z_NAZWA:
        return {"co": "brak", "opis": "kupiona według dawnej listy z 30 tygodni, której już nie ma: wybierz nowe zasady"}
    if not rows:
        return {"co": "brak", "opis": "pobierz ranking, żeby ocenić"}
    m = next((i + 1 for i, w in enumerate(ranking(rows, z)[0]) if w["t"] == t), None)
    if m:
        return {"co": "dobrze", "opis": f"miejsce {m} ({Z_NAZWA[z]})"} if m <= KUP else {"co": "slabo", "opis": f"miejsce {m} ({Z_NAZWA[z]}), poza pierwszą 10: sprzedaj przy przeglądzie"}
    w = next((w for w in rows if w["t"] == t), None)
    if not w:
        return {"co": "brak", "opis": "dodana po pobraniu rankingu: pobierz go jeszcze raz"}
    return {"co": "slabo", "opis": f"{powod(w['z'].get(z)) if w.get('pula', True) else 'poza 100 największymi spółkami' if not t.endswith('.WA') else 'wypadła z WIG20, mWIG40 i sWIG80'} ({Z_NAZWA[z]}): sprzedaj przy przeglądzie"}


def linie(c):
    """Linie z 30 tygodni, 1 roku, 2 i 5 lat (tylko te, na które starcza historii): [{w: zakres, n: tygodni, kat, razem: wzrost linii przez cały zakres, z, s}]."""
    o = []
    for w in ZAKRESY:
        n = min(w, len(c)) if len(c) >= 0.96 * w else w   # 5 lat z Yahoo to czasem 259 zamkniętych tygodni
        ln = linia(c, n)
        if ln:
            o.append({"w": w, "n": n, "kat": ln["kat"], "razem": ln["v"][-1] / ln["v"][0] - 1, "z": ln["z"], "s": ln["s"]})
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


def rynek(indeks):
    """Indeks (SPY albo WIG) wobec średniej z 10 miesięcy — tylko ostrzeżenie."""
    m = miesiace(indeks["d"], indeks["c"])
    v = [m[k] for k in sorted(m)[-10:]]
    return v[-1] / (sum(v) / 10) - 1 if len(v) == 10 else None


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
