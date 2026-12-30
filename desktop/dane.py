"""Pobieranie: kandydaci z Finviz (USA) i składy indeksów z BiznesRadar (GPW), kursy tygodniowe i informacje o spółce z Yahoo Finance."""
import datetime as dt
import html
import io
import json
import re
import statistics
import time
from pathlib import Path

from . import regresja as R
from .finviz import HEADERS, PAGE, URL, parse_karta, parse_page

FILTR = {"v": "111", "f": "cap_largeover,ta_beta_u2", "o": "-perf26w"}   # ≥ 10 mld USD, beta < 2, od największego wzrostu z pół roku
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


def kandydaci(get=None, pauza=0.7, log=print, postep=None, ile=SKAN):
    """Pierwsze `ile` spółek skanu Finviz -> [{t, n, s, mc}]. Finviz po cichu ignoruje nieznany filtr, stąd kontrola liczby spółek i kapitalizacji."""
    import requests
    get = get or requests.get
    out = {}
    for od in range(1, ile + 1, PAGE):
        r = get(URL, params={**FILTR, "r": od}, headers=HEADERS, timeout=30)
        r.raise_for_status()
        w, razem = parse_page(r.text)
        if razem is None or not w:
            raise ValueError("Finviz nie zwrócił listy (blokada albo zmieniony układ strony). Spróbuj za kilka minut.")
        if not 300 <= razem <= 1500 or any((x.get("market_cap") or 1e10) < 9.5e9 for x in w):
            raise ValueError(f"Finviz: filtry nie zadziałały ({razem} spółek) — zmieniony układ strony.")
        for x in w:
            t = x["ticker"].replace(".", "-")
            out[t] = {"t": t, "n": x.get("company") or t, "s": x.get("sector"), "mc": x.get("market_cap")}
        log(f"Finviz: {len(out)} spółek")
        if postep:
            postep(len(out) / ile)
        if od + PAGE <= ile:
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
    i = _info(y)
    info = {k: i.get(v) for k, v in INFO.items()}
    niepelne = not info["sektor"] and info["typ"] in (None, "EQUITY")
    if niepelne and "." not in s:   # spółka z USA: braki uzupełnia Finviz
        info |= {k: v for k, v in _z_finviz(s).items() if info.get(k) is None}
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
    lata = []
    try:
        f = y.income_stmt
        for kol in f.columns:
            p, z = (float(f.at[n, kol]) if n in f.index else None for n in ("Total Revenue", "Net Income"))
            if p == p and p is not None:
                lata.append([kol.strftime("%Y-%m"), p, z if z == z else None])
    except Exception:
        pass
    return {"t": s, "info": info, "lata": lata[::-1], "tyg": px[s], "indeksy": {"WIG": wig()} if s.endswith(".WA") else {"SPY": px.get("SPY"), "QQQ": px.get("QQQ")}, "niepelne": niepelne}


def szukaj(q):
    """Podpowiedzi po nazwie albo tickerze -> [{t, n, g}]."""
    w = _yf().Search(q, max_results=8, news_count=0).quotes
    return [{"t": x["symbol"], "n": x.get("shortname") or x.get("longname") or "", "g": x.get("exchDisp") or ""} for x in w if x.get("quoteType") in ("EQUITY", "ETF") and x.get("symbol")]
