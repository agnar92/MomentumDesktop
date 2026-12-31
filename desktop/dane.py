"""Pobieranie: kandydaci z Finviz (USA) i składy indeksów z BiznesRadar (GPW), kursy tygodniowe i informacje o spółce z Yahoo Finance."""
import datetime as dt
import html
import io
import json
import re
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import regresja as R
from .finviz import HEADERS, PAGE, URL, parse_karta, parse_page

FILTR = {"v": "111", "f": "cap_largeover,ta_beta_u2", "o": "-perf26w"}   # ≥ 10 mld USD, beta < 2, od największego wzrostu z pół roku
FILTR_LATA = {"v": "111", "f": "cap_largeover,geo_usa", "o": "-marketcap"}   # „na lata”: największe spółki z USA, bez warunku na betę
SPOZA_USA = ("SHOP", "ACN", "ETN", "MDT", "CB", "MELI", "TT", "CRH", "AON", "JCI", "TEL", "NXPI", "WCN", "GRMN", "ACGL", "LIN", "STX")   # siedziba poza USA, notowane głównie w USA (ADR-ów test nie obejmował)
DRUGA_KLASA = {"GOOG", "BRK-A"}   # zostaje GOOGL i BRK-B
SKAN = 120            # tyle pierwszych spółek: w teście 2012–2026 mieściła się w nich cała pierwsza 10 i prawie cała pierwsza 30 wg linii
INFO = {"nazwa": "longName", "sektor": "sector", "branza": "industry", "kraj": "country", "www": "website", "waluta": "currency", "typ": "quoteType", "gielda": "exchange",
        "cena": "currentPrice", "mc": "marketCap", "pe": "trailingPE", "fpe": "forwardPE", "ps": "priceToSalesTrailing12Months", "marza_brutto": "grossMargins",
        "marza_op": "operatingMargins", "marza_netto": "profitMargins", "roe": "returnOnEquity", "wzrost_przych": "revenueGrowth", "wzrost_zysku": "earningsGrowth",
        "fcf": "freeCashflow", "gotowka": "totalCash", "dlug": "totalDebt", "max52": "fiftyTwoWeekHigh", "min52": "fiftyTwoWeekLow", "opis": "longBusinessSummary"}
BR = "https://www.biznesradar.pl/"
WIG_START = Path(__file__).with_name("wig_start.json")   # składy indeksów i 5 lat notowań WIG na start; z BiznesRadar tylko nowe sesje (serwis odcina, gdy pobiera się dużo stron)
INDEKSY_GPW = {"WIG20": 20, "mWIG40": 40, "sWIG80": 80}
SKLAD_RE = r'href="/notowania/[^"]+" title="([^"]*)">\s*([A-Z0-9]{2,6})(?: \(|\s*</a>)'   # „ALE (ALLEGRO)” albo samo „LPP”
GIELDY_USA = {"NMS", "NYQ", "NGM", "NCM", "ASE", "PCX", "BTS"}


def _yf():
    import yfinance as yf
    return yf


def symbol(t):
    """Wpisany ticker -> symbol Yahoo: NVDA.US -> NVDA, ALE.PL -> ALE.WA, BRK.B -> BRK-B."""
    s = str(t or "").strip().upper()
    b, _, k = s.rpartition(".")
    if not b:
        return s
    return b if k == "US" else b + ".WA" if k == "PL" else f"{b}-{k}" if k in ("A", "B") else s


def kandydaci(get=None, pauza=0.7, log=print, postep=None, ile=SKAN, filtr=FILTR):
    """Pierwsze `ile` (None = wszystkie) spółek skanu Finviz -> [{t, n, s, mc}]. Finviz po cichu ignoruje nieznany filtr, stąd kontrola liczby spółek i kapitalizacji."""
    import requests
    get = get or requests.get
    out = {}
    od = 1
    while od <= (ile or 1500):
        r = get(URL, params={**filtr, "r": od}, headers=HEADERS, timeout=30)
        r.raise_for_status()
        w, razem = parse_page(r.text)
        if razem is None or not w:
            raise ValueError("Finviz nie zwrócił listy (blokada albo zmieniony układ strony). Spróbuj za kilka minut.")
        if not 300 <= razem <= 1500 or any((x.get("market_cap") or 1e10) < 9.5e9 for x in w):
            raise ValueError(f"Finviz: filtry nie zadziałały ({razem} spółek) — zmieniony układ strony.")
        ile = ile or razem
        for x in w:
            t = x["ticker"].replace(".", "-")
            out[t] = {"t": t, "n": x.get("company") or t, "s": x.get("sector"), "mc": x.get("market_cap")}
        log(f"Finviz: {len(out)} spółek")
        if postep:
            postep(len(out) / ile)
        od += PAGE
        if od <= ile:
            time.sleep(pauza)
    return list(out.values())


def _br(sciezka, get=None):
    import requests
    r = (get or requests.get)(BR + sciezka, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return r.text


def _start():
    return json.loads(WIG_START.read_text(encoding="utf-8"))


def sklad_gpw(get=None, log=print, postep=None):
    """Spółki z WIG20 + mWIG40 + sWIG80 -> [{t, n, s, mc}] (tickery Yahoo, np. ALE.WA). Gdy BiznesRadar nie odpowiada: skład dołączony do programu."""
    w = {}
    try:
        for ind, ile in INDEKSY_GPW.items():
            x = {t: html.unescape(n) for n, t in re.findall(SKLAD_RE, _br(f"gielda/indeks:{ind}", get)) if t != ind.upper()}
            if not 0.75 * ile <= len(x) <= 1.1 * ile:
                raise ValueError(f"{ind}: {len(x)} spółek")
            w |= x
        log(f"GPW: {len(w)} spółek")
    except Exception:
        z = _start()
        w = z["sklad"]
        log(f"BiznesRadar nie odpowiada, skład indeksów z {z['data']}")
    if postep:
        postep(1)
    return [{"t": f"{t}.WA", "n": n, "s": None, "mc": None} for t, n in w.items()]


def wig_dzienny(stare=None, get=None, pauza=1.0):
    """Notowania dzienne indeksu WIG {data: [o, h, l, c]}: dołączone i zapisane wcześniej + nowe strony z BiznesRadar (po 50 sesji, zwykle jedna). Yahoo nie ma historii polskich indeksów."""
    import pandas as pd
    stare = stare or _start()["dni"]
    nowe = {}
    for nr in range(1, 28):
        d = max(pd.read_html(io.StringIO(_br(f"notowania-historyczne/WIG,{nr}", get)), decimal=",", thousands=" "), key=len)
        nowe |= {dt.datetime.strptime(x[0], "%d.%m.%Y").date().isoformat(): [float(v) for v in x[1:5]] for x in d.itertuples(index=False)}
        if min(nowe) <= max(stare):
            break
        time.sleep(pauza)
    if any(not 0 < lo <= c <= h for _, h, lo, c in nowe.values()):
        raise ValueError("BiznesRadar podał błędne notowania indeksu WIG.")
    return dict(sorted({**stare, **nowe}.items()))


def wig_tygodnie(dzienne, today=None):
    """Tygodnie WIG w tym samym układzie co kursy z Yahoo (data = poniedziałek, tylko zamknięte, 5 lat)."""
    g = {}
    for d, x in dzienne.items():
        q = dt.date.fromisoformat(d)
        g.setdefault((q - dt.timedelta(days=q.weekday())).isoformat(), []).append(x)
    d = sorted(g)
    d = d[:R.zamkniete(d, today)][-262:]
    return {"d": d, "o": [g[x][0][0] for x in d], "h": [max(y[1] for y in g[x]) for x in d], "l": [min(y[2] for y in g[x]) for x in d], "c": [g[x][-1][3] for x in d]}


def _seria(f, today=None):
    f = f.dropna(subset=["Close"])
    d = [x.strftime("%Y-%m-%d") for x in f.index]
    n = R.zamkniete(d, today)
    kol = {k: [round(float(v), 4) for v in f[n_].fillna(f["Close"])[:n]] for k, n_ in (("o", "Open"), ("c", "Close"), ("h", "High"), ("l", "Low"))}
    if "Volume" in f:
        kol["obrot"] = float((f["Close"] * f["Volume"].fillna(0))[:n][-26:].median()) if n else None
    return {"d": d[:n], **kol}


def tygodnie(tickery, log=print, postep=None, today=None):
    """{ticker: {d, o, c, h, l}} — 5 lat, tylko zamknięte tygodnie, kursy skorygowane o splity i dywidendy."""
    out = {}
    for i in range(0, len(tickery), 60):
        cz = tickery[i:i + 60]
        df = _yf().download(cz, period="5y", interval="1wk", auto_adjust=True, progress=False, group_by="ticker", threads=True)
        for t in cz:
            if t in df.columns.get_level_values(0):
                s = _seria(df[t], today)
                if s["c"]:
                    out[t] = s
        log(f"Kursy: {min(i + 60, len(tickery))}/{len(tickery)}")
        if postep:
            postep(min(i + 60, len(tickery)) / len(tickery))
    return out


def wiersz(b, s, indeks):
    ln = R.linia(s["c"]) if s else None
    bt = R.beta(s, indeks) if s else None
    ln4 = R.linia(s["c"][:-4]) if s else None
    return {**b, "kt": ln and ln["kat"], "kt4": ln4 and ln4["kat"], "mini": {"c": s["c"][-R.TYG:], "l": [ln["v"][0], ln["v"][-1]]} if ln else None, "nerw": R.nerwowosc(s["c"], b["t"].endswith(".WA")) if s else None, "bt": bt, "cena": s["c"][-1] if s else None, "obrot": s.get("obrot") if s else None, "r6": s["c"][-1] / s["c"][-27] - 1 if s and len(s["c"]) > 26 else None}


def lista(moje=(), log=print, postep=None, kand=None, tyg=None, today=None, wig=None):
    """Cały skan -> {data, tydzien, rows, udzial, rynek}. `moje` = [{t, n, …}] trzymane spółki spoza skanu (też dostają wiersz). `wig` = tygodnie WIG: wtedy lista GPW (WIG20 + mWIG40 + sWIG80, rynek = cały WIG), inaczej USA."""
    p = postep or (lambda x: None)
    k = (kand or (sklad_gpw if wig else kandydaci))(log=log, postep=lambda x: p(0.35 * x))
    sa = {x["t"] for x in k}
    k += [m for m in moje if m["t"] not in sa]
    px = (tyg or tygodnie)(([] if wig else ["SPY"]) + [x["t"] for x in k], log=log, postep=lambda x: p(0.35 + 0.6 * x))
    indeks = wig or px.get("SPY")
    if not indeks or len(px) < 0.8 * len(k):
        raise ValueError(f"Yahoo zwróciło kursy tylko {len(px)} z {len(k)} spółek. Spróbuj ponownie za kilka minut.")
    ost = max(s["d"][-1] for s in px.values())
    if indeks["d"][-1] != ost:
        raise ValueError(f"Indeks {'WIG' if wig else 'S&P 500'} ma notowania do tygodnia {indeks['d'][-1]}, a spółki do {ost}. Spróbuj ponownie za kilka minut.")
    rows = [wiersz(x, s if s and s["d"][-1] == ost else None, indeks) for x in k for s in [px.get(x["t"])]]   # bez notowań w ostatnim tygodniu = zawieszona albo wycofana
    if not wig:
        r6 = [r["r6"] for r in rows[:len(sa)] if r["r6"] is not None]
        if len(r6) >= 40 and statistics.median(r6[:20]) <= statistics.median(r6[-20:]):
            raise ValueError("Finviz nie posortował spółek według wzrostu — lista byłaby błędna.")
    top = R.ranking(rows)[:R.KUP]
    if len(top) < R.KUP:
        raise ValueError("Za mało spółek z pełnymi danymi, listy nie zapisuję.")
    return {"data": (today or dt.date.today()).isoformat(), "tydzien": ost, "rows": rows,
            "udzial": R.udzial([px[x["t"]] for x in top]), "rynek": R.rynek(indeks)}


def miesiace(tickery, log=print, postep=None, today=None):
    """{ticker: {od: "RRRR-MM", c: [...]}} — miesięczne zamknięcia od debiutu, tylko pełne miesiące, z dywidendami i splitami."""
    ten, out = (today or dt.date.today()).strftime("%Y-%m"), {}
    for i in range(0, len(tickery), 60):
        cz = tickery[i:i + 60]
        d = _yf().download(cz, period="max", interval="1mo", auto_adjust=True, progress=False, group_by="column", threads=True)["Close"]
        for t in cz:
            v = {x.strftime("%Y-%m"): float(p) for x, p in d[t].dropna().items() if p > 0 and x.strftime("%Y-%m") < ten} if t in d else {}
            if v:
                out[t] = _miesieczna(v)
        log(f"Historia: {min(i + 60, len(tickery))}/{len(tickery)}")
        if postep:
            postep(min(i + 60, len(tickery)) / len(tickery))
    return out


def _miesieczna(v):
    m, k = (int(x[:4]) * 12 + int(x[5:]) - 1 for x in (min(v), max(v)))
    return {"od": min(v), "c": [float(f"{v[q]:.5g}") if q in v else None for q in (f"{i // 12}-{i % 12 + 1:02d}" for i in range(m, k + 1))]}


def _koniec(h):
    m = int(h["od"][:4]) * 12 + int(h["od"][5:]) + len(h["c"]) - 2
    return f"{m // 12}-{m % 12 + 1:02d}"


def najwieksze(log=print, postep=None, get=None):
    """100 największych spółek z USA z Finviz + te z siedzibą poza USA, które są notowane głównie w USA."""
    import requests
    k = kandydaci(get=get, log=log, postep=postep, ile=R.PULA_LATA + 20, filtr=FILTR_LATA)
    r = (get or requests.get)(URL, params={"v": "111", "t": ",".join(SPOZA_USA)}, headers=HEADERS, timeout=30)
    r.raise_for_status()
    k += [{"t": x["ticker"].replace(".", "-"), "n": x.get("company") or x["ticker"], "s": x.get("sector"), "mc": x.get("market_cap")} for x in parse_page(r.text)[0]]
    k = {x["t"]: x for x in k if x["t"] not in DRUGA_KLASA}
    return sorted(k.values(), key=lambda x: -(x["mc"] or 0))[:R.PULA_LATA]


def lista_lata(moje=(), log=print, postep=None, kand=None, mies=None, today=None):
    """Lista „na lata” -> {data, mies, ile, spelnia, rows (30 pierwszych i `moje`)}: 100 największych spółek z USA, w kanale prostej z 10 lat ponad 80 % czasu, punkty = ile prosta rośnie na rok × udział czasu w kanale."""
    p = postep or (lambda x: None)
    k = (kand or najwieksze)(log=log, postep=lambda x: p(0.4 * min(x, 1)))
    pula = {x["t"] for x in k}
    k = k + [m for m in moje if m["t"] not in pula]
    h = (mies or miesiace)([x["t"] for x in k], log=log, postep=lambda x: p(0.4 + 0.55 * x))
    if len(pula & set(h)) < 0.9 * len(pula):
        raise ValueError(f"Yahoo zwróciło historię tylko {len(pula & set(h))} z {len(pula)} spółek. Spróbuj ponownie za kilka minut.")
    ost, rows = max(_koniec(x) for x in h.values()), []
    for x in k:
        s = h.get(x["t"])
        o = R.dlugi(s["c"]) if s and _koniec(s) == ost else None
        if o:
            c = [v for v in s["c"][-R.OKNO - 1:] if v]
            rows.append({**x, **o, "pkt": o["pkt"] if x["t"] in pula else None, "mini": {"c": c[::-max(1, len(c) // 60)][::-1], "l": [o["v0"], o["v1"]]}})
    rank = R.ranking_lata(rows)
    if len(rank) < R.TRZYMAJ:
        raise ValueError("Za mało spółek z pełnymi danymi, listy nie zapisuję.")
    zost = {x["t"] for x in rank[:R.TRZYMAJ]} | {m["t"] for m in moje}
    return {"data": (today or dt.date.today()).isoformat(), "mies": ost, "ile": len(pula), "spelnia": len(rank), "rows": [x for x in rows if x["t"] in zost]}


def _info(y):
    """Informacje z Yahoo; bez sektora = Yahoo odmówiło części danych, wtedy jedna ponowna próba."""
    i = {}
    for proba in range(2):
        try:
            i = y.info or i
        except Exception:
            pass
        if i.get("sector") or i.get("quoteType") not in (None, "EQUITY"):
            break
        y = _yf().Ticker(y.ticker)
        time.sleep(1)
    return i


def _z_finviz(s):
    import requests
    try:
        r = requests.get("https://finviz.com/quote.ashx", params={"t": s}, headers=HEADERS, timeout=15)
        r.raise_for_status()
        return parse_karta(r.text)
    except Exception:
        return {}


def _wskazniki(y, peg=None):
    """Wskaźniki na kafelki ze sprawozdań Yahoo (spółki spoza Finviz): {nazwa: [wartość, lat albo okres]}; przychody z tylu lat, ile jest (zwykle 4)."""
    def ramka(n):
        try:
            f = getattr(y, n)
            return f if f is not None and len(f.columns) else None
        except Exception:
            return None

    def wz(f, *nazwy):   # wartości od najnowszej
        for n in nazwy:
            if f is not None and n in f.index:
                v = [float(x) for x in f.loc[n] if x == x]
                if v:
                    return v
        return []
    rok, bil = ramka("income_stmt"), ramka("balance_sheet")
    ttm, cf = ramka("ttm_income_stmt"), ramka("ttm_cashflow")
    if cf is None:
        cf = ramka("cashflow")
    p, z = wz(rok, "Total Revenue"), wz(rok, "Net Income")
    zt, eb, st = (wz(ttm, n) or wz(rok, n) for n in ("Net Income", "EBIT", "Tax Rate For Calcs"))
    kw, dl, ik, fc = wz(bil, "Stockholders Equity"), wz(bil, "Total Debt"), wz(bil, "Invested Capital"), wz(cf, "Free Cash Flow")
    o = {}
    if len(p) > 1 and p[-1] > 0:
        o["przych5"] = [p[0] / p[-1] - 1, len(p) - 1]
    if len(p) > 1 and p[1] > 0:   # bywa rok z zerowymi przychodami
        o["przych1"] = [p[0] / p[1] - 1, "rok"]
    if len(z) > 1 and z[1] > 0:
        o["zysk1"] = [z[0] / z[1] - 1, "rok"]
    if kw and kw[0] > 0:
        if zt:
            o["roe"] = [zt[0] / kw[0]]
        if dl:
            o["de"] = [dl[0] / kw[0]]
    if eb and ik and ik[0] > 0:
        o["roic"] = [eb[0] * (1 - (st[0] if st else 0.19)) / ik[0]]
    if fc:
        o["fcf"] = [fc[0]]
    if peg:
        o["peg"] = [float(peg)]
    return o or None


def _prognozy(y, s, fv=None):
    """Prognozy analityków: wzrost przychodów i zysku na akcję w tym (0) i następnym (1) roku, zmiana prognozy zysku z 90 dni -> dict albo None. Bez cen docelowych."""
    o = {}

    def liczba(ramka, wiersz, kol):
        try:
            v = float(getattr(y, ramka).at[wiersz, kol])
            return v if v == v else None
        except Exception:
            return None
    for i, w in ((0, "0y"), (1, "+1y")):
        o[f"przych{i}"], o[f"zysk{i}"] = liczba("revenue_estimate", w, "growth"), liczba("earnings_estimate", w, "growth")
    a, b, n = liczba("eps_trend", "+1y", "current"), liczba("eps_trend", "+1y", "90daysAgo"), liczba("earnings_estimate", "+1y", "numberOfAnalysts")
    o["rew"] = a / b - 1 if a is not None and b and b > 0 else None
    o["n"] = int(n) if n else None
    o = {k: v for k, v in o.items() if v is not None}
    f = ((_z_finviz(s) if fv is None else fv).get("prognozy") if "." not in s else None) or {}
    return {**f, **o, "zrodlo": "Yahoo" if o else "Finviz"} if o or f else None


def _notowanie(s):
    """Jedno zapytanie: tygodnie, ostatni kurs, waluta, rodzaj (EQUITY / ETF) i nazwa; None, gdy Yahoo nie zna tickera."""
    y = _yf().Ticker(s)
    h = y.history(period="5y", interval="1wk", auto_adjust=True)
    m = y.history_metadata or {}
    if not len(h) or not m.get("currency"):
        return None
    t = _seria(h)
    cena = m.get("regularMarketPrice") or (t["c"] or [None])[-1]
    return {"tyg": t, "cena": cena, "waluta": m["currency"], "typ": m.get("instrumentType") or "EQUITY", "nazwa": m.get("longName") or m.get("shortName") or s} if cena else None


def znajdz(t):
    """Ticker wpisany do portfela -> (symbol Yahoo, notowanie); sam ticker: najpierw USA, potem GPW."""
    s = symbol(t)
    for q in [s] + ([s + ".WA"] if "." not in s and "-" not in s else []):
        x = _notowanie(q)
        if x:
            return q, x
    raise ValueError(f"Yahoo nie zna „{s}”. Wpisz nazwę i wybierz z podpowiedzi (np. ETF: VWCE.DE).")


def kursy_portfela(tickery):
    """Notowania i prognozy trzymanych spółek i ETF-ów + SPY + kursy walut do złotego -> {kursy, waluty}. Czego nie udało się pobrać, tego nie ma w wyniku."""
    def jeden(s):
        try:
            x = _notowanie(s)
            if x and s != "SPY" and x["typ"] == "EQUITY":
                x["prognozy"] = _prognozy(_yf().Ticker(s), s)
            return s, x
        except Exception:
            return s, None

    def waluta(w):   # kurs 1 jednostki; „GBp” = pensy
        try:
            h = _yf().Ticker(f"{w.upper()}PLN=X").history(period="5d")["Close"].dropna()
            return w, float(h.iloc[-1]) / (100 if w == "GBp" else 1)
        except Exception:
            return w, None
    with ThreadPoolExecutor(4) as p:
        k = {s: x for s, x in p.map(jeden, dict.fromkeys([*tickery, "SPY"])) if x}
        w = {a: b for a, b in p.map(waluta, {x["waluta"] for x in k.values()} - {"PLN"}) if b}
    return {"kursy": k, "waluty": {**w, "PLN": 1.0}}


def spolka(t, wig):
    """Kursy, informacje i wyniki roczne jednej spółki. `wig()` = tygodnie WIG, potrzebne tylko dla spółek z GPW. Brak informacji nie blokuje wykresów; brak kursów = błąd."""
    yf, s = _yf(), symbol(t)
    px = {}
    for q in [s] + ([s + ".WA"] if "." not in s and "-" not in s else []):   # sam ticker: najpierw USA, potem GPW
        px = tygodnie([q, "SPY", "QQQ"], log=lambda m: None)
        if q in px:
            s = q
            break
    if s not in px:
        raise ValueError(f"Yahoo nie zna spółki „{s}” albo nie ma jej notowań.")
    y = yf.Ticker(s)
    try:
        dluga = miesiace([s], log=lambda m: None).get(s)
    except Exception:   # bez historii miesięcznej karta działa, brakuje tylko zakresu „cała historia”
        dluga = None
    i = _info(y)
    info = {k: i.get(v) for k, v in INFO.items()}
    if not info["typ"] or not info["nazwa"] or not info["waluta"]:   # Yahoo odmówiło informacji: podstawowe dane są też przy kursach
        try:
            m = _notowanie(s) or {}
            info |= {a: info[a] or m.get(a) for a in ("typ", "nazwa", "waluta")}
        except Exception:
            pass
    etf = info["typ"] == "ETF"
    niepelne = not info["sektor"] and not etf
    fv = _z_finviz(s) if "." not in s and not etf else {}
    if niepelne and fv:   # spółka z USA: braki uzupełnia Finviz
        info |= {k: v for k, v in fv.items() if k not in ("prognozy", "wsk") and info.get(k) is None}
        info["waluta"] = info["waluta"] or "USD"
        niepelne = not info["sektor"]
    if not info["nazwa"] and not i.get("shortName"):
        try:
            info["nazwa"] = next((x["n"] for x in szukaj(s) if x["t"] == s), None)
        except Exception:
            pass
    info["nazwa"] = info["nazwa"] or i.get("shortName") or s
    info["waluta"] = info["waluta"] or ("PLN" if s.endswith(".WA") else None)
    info["max52"], info["min52"] = info["max52"] or max(px[s]["h"][-52:]), info["min52"] or min(px[s]["l"][-52:])
    if i.get("earningsTimestampStart"):
        info["raport"] = dt.datetime.fromtimestamp(i["earningsTimestampStart"], dt.timezone.utc).date().isoformat()
    if etf:
        try:
            f = y.funds_data.top_holdings
            info["sklad"] = [[str(a), float(b)] for a, b in zip(f["Name"], f["Holding Percent"])][:10]
        except Exception:
            pass
    lata = []
    try:
        f = y.income_stmt
        for kol in f.columns:
            p, z = (float(f.at[n, kol]) if n in f.index else None for n in ("Total Revenue", "Net Income"))
            if p == p and p is not None:
                lata.append([kol.strftime("%Y-%m"), p, z if z == z else None])
    except Exception:
        pass
    return {"t": s, "info": info, "lata": lata[::-1], "tyg": px[s], "mies": dluga, "indeksy": {"WIG": wig()} if s.endswith(".WA") else {"SPY": px.get("SPY"), "QQQ": px.get("QQQ")}, "niepelne": niepelne, "prognozy": None if etf else _prognozy(y, s, fv), "wsk": None if etf else fv.get("wsk") or _wskazniki(y, peg=i.get("trailingPegRatio"))}


def szukaj(q):
    """Podpowiedzi po nazwie albo tickerze -> [{t, n, g}]."""
    w = _yf().Search(q, max_results=8, news_count=0).quotes
    return [{"t": x["symbol"], "n": x.get("shortname") or x.get("longname") or "", "g": x.get("exchDisp") or ""} for x in w if x.get("quoteType") in ("EQUITY", "ETF") and x.get("symbol")]
