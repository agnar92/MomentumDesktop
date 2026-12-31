import datetime as dt
import json
import math
import random
import statistics
import threading
import time
import urllib.error
import urllib.request

import pytest

from desktop import analiza, app, dane
from desktop import regresja as R
from desktop.finviz import parse_karta
from desktop.store import Store

START = dt.date(2021, 1, 4)


def seria(n, wzrost=0.01, c=None):
    c = c or [100 * (1 + wzrost) ** i for i in range(n)]
    return {"d": [(START + dt.timedelta(days=7 * i)).isoformat() for i in range(n)], "o": c, "c": c, "h": [x * 1.01 for x in c], "l": [x * 0.99 for x in c]}


def test_linia():
    c = [100 * 1.02 ** i for i in range(40)]
    x = R.linia(c)
    assert x["s"] == pytest.approx(0, abs=1e-9)
    y = R.linia([v * (1.1 if i % 2 else 1 / 1.1) for i, v in enumerate(c)])
    assert y["s"] == pytest.approx(0.095, abs=0.002)
    assert x["kat"] == pytest.approx(0.02) and x["z"] == pytest.approx(0) and len(x["v"]) == 30
    assert R.linia(c[:-1] + [c[-1] * 1.3])["z"] > 0.1
    assert R.linia(c[:29]) is None


def test_zamkniete_tygodnie():
    d = ["2026-12-14", "2026-12-21", "2026-12-28"]
    assert R.zamkniete(d, dt.date(2027, 1, 1)) == 2      # piątek: tydzień jeszcze trwa
    assert R.zamkniete(d, dt.date(2027, 1, 2)) == 3


def test_beta():
    spy = seria(200, c=[100 + 10 * (i % 13) for i in range(200)])
    m = R.miesiace(spy["d"], spy["c"])
    k, v = sorted(m), [50.0]
    for a, b in zip(k, k[1:]):
        v.append(v[-1] * (1 + 1.5 * (m[b] / m[a] - 1)))
    w = dict(zip(k, v))
    s = seria(200, c=[w[(dt.date.fromisoformat(d) + dt.timedelta(days=4)).isoformat()[:7]] for d in spy["d"]])
    assert R.beta(s, spy) == pytest.approx(1.5)
    assert R.beta({q: x[-60:] for q, x in s.items()}, spy) is None


def test_zmniejsz():
    p = {f"A{i}": (10, 10.0) for i in range(9)}
    x = R.zmniejsz({**p, "B": (30, 10.0)})                         # 300 z 1200 = 25 %, limit 20 % = 240
    assert x["B"] == {"u": 0.25, "limit": 0.2, "szt": 6} and x["A0"]["szt"] == 0
    assert R.zmniejsz({**p, "B": (22.5, 10.0)})["B"]["szt"] == 0    # równo 20 %
    assert R.zmniejsz({**p, "B": (30.5, 10.0)})["B"]["szt"] == 6.4  # ułamkowe akcje
    assert R.zmniejsz({"A": (1, 90.0), "B": (1, 10.0)})["A"]["szt"] == 0          # dwie spółki: limitu nie ma
    assert R.zmniejsz({"A": (10, 9.0), "B": (1, 5.0), "C": (1, 5.0)})["A"]["limit"] == pytest.approx(2 / 3)
    assert R.zmniejsz({**p, "B": (1, 400.0)})["B"]["szt"] == 0      # jednej drogiej akcji nie da się zmniejszyć
    assert R.zmniejsz({}) == {}


def html_wig(nr, d0=dt.date(2027, 6, 30), sesji=50):
    d0 -= dt.timedelta(days=(nr - 1) * sesji)
    w = "".join(f"<tr><td>{(d0 - dt.timedelta(days=i)).strftime('%d.%m.%Y')}</td><td>1 000,50</td><td>1 010,00</td><td>990,00</td><td>{1000 + i % 7},25</td><td>2 107 927 149</td></tr>" for i in range(sesji))
    return Odp(f"<table><tr><th>Data</th><th>Otwarcie</th><th>Max</th><th>Min</th><th>Zamknięcie</th><th>Obrót</th></tr>{w}</table>")


def test_wig():
    zap = []

    def get(u, **q):
        zap.append(u)
        return html_wig(int(u.rsplit(",", 1)[1]))
    st = dane._start()["dni"]
    d = dane.wig_dzienny(get=get, pauza=0)                          # pół roku po wydaniu programu: 4 strony
    assert len(zap) == 4 and d["2027-06-30"] == [1000.5, 1010, 990, 1000.25] and min(d) == min(st) and d["2026-12-01"] == st["2026-12-01"]
    zap.clear()
    assert dane.wig_dzienny(d, get=get) == d and len(zap) == 1      # potem tylko nowa strona
    t = dane.wig_tygodnie(d, dt.date(2027, 6, 30))
    assert t["d"][-1] == "2027-06-21" and t["c"][-1] == d["2027-06-27"][3] and {len(x) for x in t.values()} == {262}
    with pytest.raises(ValueError):
        dane.wig_dzienny(get=lambda u, **q: Odp(html_wig(1).text.replace("1 010,00", "10,00")), pauza=0)


def test_sklad_gpw():
    def get(u, **q):
        ind = u.rsplit(":", 1)[1]
        dop = ("", " (FIRMA)")   # „LPP” albo „ALE (ALLEGRO)”
        s = "".join(f'<td><a href="/notowania/F{i}" title="FIRMA &amp; {i}">{ind[0].upper()}{i:02d}{dop[i % 2]}</a></td>' for i in range(dane.INDEKSY_GPW[ind]))
        return Odp(f'<a href="/notowania/{ind.upper()}" title="{ind}">{ind.upper()}</a>' + s)
    k = dane.sklad_gpw(get=get, log=lambda m: None)
    assert len(k) == 140 and k[1] == {"t": "W01.WA", "n": "FIRMA & 1", "s": None, "mc": None}
    k = dane.sklad_gpw(get=lambda u, **q: Odp("<html></html>"), log=lambda m: None)   # serwis nie działa: skład dołączony do programu
    assert 125 <= len(k) <= 140 and "ALE.WA" in {x["t"] for x in k}


def test_ocena_i_ranking():
    c = [10 * 1.01 ** i for i in range(259)]
    o = R.tydzien(c, 260)
    assert o["n"] == 259 and o["ok"] == 1 and o["czas"] == 1 and o["rok"] == pytest.approx(1.01 ** (365.25 / 7) - 1)
    assert o["kanal"] == pytest.approx(2 * statistics.pstdev([math.log(1.01) * i for i in range(o["km"])])) and R.tydzien(c, 104)["km"] == 31      # odchylenie samej prostej z 30 % zakresu
    assert R.tydzien(c[:100], 260) is None and R.powod(R.tydzien(c[::-1], 30)) == "prosta opada"
    m = R.miesiac([None] + [10 * 1.02 ** i for i in range(80)])
    assert m["od"] == 1 and m["rok"] == pytest.approx(1.02 ** 12 - 1) and m["kanal"] == pytest.approx(2 * statistics.pstdev([math.log(1.02) * i for i in range(36)]))
    skacze = R.miesiac([10 * 1.02 ** i * (1.6 if i % 2 else 1 / 1.6) for i in range(80)])
    assert skacze["kanal"] == pytest.approx(m["kanal"], rel=0.05) and not skacze["ok"] and "w kanale tylko" in R.powod(skacze)      # skoki nie poszerzają kanału
    stara = [100.0] * 200 + [100 * 1.02 ** i for i in range(121)]
    assert R.miesiac(stara)["od"] == 200 and R.miesiac(stara)["rok"] == pytest.approx(m["rok"]) and R.miesiac(stara, None)["rok"] < 0.2
    assert R.miesiac([1.0] * 36) is None and R.miesiac([]) is None
    assert set(R.oceny(c, stara)) == set(R.Z_NAZWA) and set(R.oceny(c[:60], [])) == {"52", "30"}
    rows = [{"t": f"T{i}", "z": R.oceny([10 * (1.02 - i / 1000) ** k for k in range(40)], [])} for i in range(15)] + [{"t": "X", "pula": False, "z": R.oceny([1.1 ** k for k in range(40)], [])}, {"t": "S", "z": R.oceny([10 * 1.02 ** i * (1.6 if i % 2 else 1 / 1.6) for i in range(40)], [])}]
    dobre, reszta = R.ranking(rows, "30")
    assert [w["t"] for w in dobre] == [f"T{i}" for i in range(15)] and [w["t"] for w in reszta] == ["S"] and R.ranking(rows, "10l") == ([], [])
    oc = {t: R.ocena_rankingu(rows, "30", t) for t in ("T9", "T10", "X", "S", "NOWA")}
    assert [x["co"] for x in oc.values()] == ["dobrze", "slabo", "slabo", "slabo", "brak"] and oc["T9"]["opis"].startswith("miejsce 10 ")
    assert R.ocena_rankingu(rows, None, "T1")["co"] == "brak" and R.ocena_rankingu([], "30", "T1")["co"] == "brak"      # dawna lista albo brak rankingu: bez rady „sprzedaj”


def test_symbol():
    assert [dane.symbol(x) for x in (" nvda.us", "ALE.PL", "BRK.B", "ale.wa", "PANW")] == ["NVDA", "ALE.WA", "BRK-B", "ALE.WA", "PANW"]


class Odp:
    def __init__(self, text):
        self.text = text

    def raise_for_status(self):
        pass


def strona(od, razem=855, mc="20B"):
    return Odp(f"<div>#{od} / {razem} Total</div>" + "".join(f'<div class="fv-table_row" data-row-key="T{i}"><div data-column-id="company">Firma {i}</div><div data-column-id="marketCap">{mc}</div></div>' for i in range(od, od + 20)))


def test_kandydaci():
    k = dane.kandydaci(get=lambda u, params, **q: strona(params["r"]), pauza=0, ile=120, log=lambda m: None)
    assert len(k) == 120 and k[0] == {"t": "T1", "n": "Firma 1", "s": None, "mc": 2e10}
    for zla in (strona(1, 9000), strona(1, mc="2B"), Odp("<html></html>")):
        with pytest.raises(ValueError):
            dane.kandydaci(get=lambda u, params, **q: zla, pauza=0, log=lambda m: None)


def test_parse_karta():
    k = parse_karta('<h2>Firma Inc</h2><a href="screener?f=sec_technology">Technology</a><table class="js-snapshot-table snapshot-table2"><tr><td>Market Cap</td><td>412.19B</td><td>P/E</td><td>-</td></tr>'
                    '<tr><td>Oper. Margin</td><td>3.44%</td><td>Sales Q/Q</td><td>-39.25%</td></tr><tr><td>EPS next Y</td><td>24.12</td><td>EPS next Y</td><td>20.06%</td></tr></table>')
    assert k == {"mc": pytest.approx(412.19e9), "marza_op": pytest.approx(0.0344), "wzrost_przych": pytest.approx(-0.3925), "sektor": "Technology", "nazwa": "Firma Inc", "prognozy": {"zysk1": pytest.approx(0.2006), "zrodlo": "Finviz"}}


def _px(c):
    return {**seria(len(c), c=c), "obrot": 1e6}


def _mies(c):
    return {"od": "2016-07", "c": c}


def skan(n=45, bez=0):
    """USA: im wyższy numer, tym wolniejszy wzrost; T0 skacze poza kanał w miesiącach."""
    k = [{"t": f"T{i}", "n": f"Firma {i}", "s": None, "mc": 2e11} for i in range(n)]
    px = {f"T{i}": _px([100 * (1.02 - i / 10000) ** q for q in range(259)]) for i in range(n - bez)} | {"SPY": seria(259, c=[100 + i % 13 for i in range(259)])}
    h = {f"T{i}": _mies([round(10 * math.exp((0.03 - 0.0004 * i) * m + (1.6 if i == 0 else 0.05) * (m % 2)), 6) for m in range(120)]) for i in range(n - bez)}
    inne = {"od": "2016-07", "c": [10 * 1.001 ** i for i in range(120)]}
    return dict(kand=lambda **q: k, tyg=lambda t, **q: {x: px.get(x) or px["T5"] for x in t if x in px or not x.startswith("T")}, mies=lambda t, **q: {x: h.get(x) or inne for x in t if x in h or not x.startswith("T")})


def skan_gpw(n=40):
    k = [{"t": f"F{i}.WA", "n": f"Firma {i}", "s": None, "mc": None} for i in range(n)]
    px = {x["t"]: {**_px([100 * (1.02 - i / 10000) ** q for q in range(200)]), "obrot": 1e6 if i else 1e4} for i, x in enumerate(k)}
    px["F1.WA"] = {q: v[:-3] if isinstance(v, list) else v for q, v in px["F1.WA"].items()}   # zawieszona: brak notowań w ostatnich tygodniach
    return dict(kand=lambda **q: k, tyg=lambda t, **q: {x: px[x] for x in t}, mies=lambda t, **q: {x: _mies([5.0] * 20 + [5 * 1.01 ** i for i in range(100)]) for x in t}, wig=seria(200, c=[100 + i % 13 for i in range(200)]))


def test_lista():
    d = dane.lista([{"t": "OBCA", "n": "Moja", "mc": 1e9}], log=lambda m: None, **skan())
    assert d["ile"] == 45 and len(d["rows"]) == 46 and d["mies"] == "2026-06" and d["rynek"] is not None and set(d["rows"][1]["z"]) == set(R.Z_NAZWA)
    assert [x["t"] for x in R.ranking(d["rows"], "10l")[0][:3]] == ["T1", "T2", "T3"] and [x["t"] for x in R.ranking(d["rows"], "10l")[1]] == ["T0"]      # T0 skacze, więc bez miejsca
    assert R.ranking(d["rows"], "30")[0][0]["t"] == "T0" and not d["rows"][45]["pula"] and "OBCA" not in {x["t"] for x in R.ranking(d["rows"], "30")[0]}
    assert all(30 <= len(o["mini"]) <= 130 for o in d["rows"][1]["z"].values())
    with pytest.raises(ValueError, match="Yahoo"):
        dane.lista(log=lambda m: None, **skan(bez=10))


def test_lista_gpw():
    d = dane.lista(log=lambda m: None, **skan_gpw())
    assert [x["t"] for x in R.ranking(d["rows"], "30")[0][:2]] == ["F0.WA", "F2.WA"] and d["rows"][0]["maly_obrot"] and not d["rows"][2]["maly_obrot"]
    assert set(d["rows"][1]["z"]) == {"max", "10l"} and "260" not in d["rows"][2]["z"]


def test_najwieksze():
    def get(u, params, **q):
        return strona(params["r"], 310) if "r" in params else strona(1, 5)
    k = dane.najwieksze(log=lambda m: None, get=get)
    assert len(k) == 100 and len({x["t"] for x in k}) == 100


def test_miesieczna():
    h = dane._miesieczna({"2025-11": 1.0, "2026-01": 3.0})
    assert h == {"od": "2025-11", "c": [1.0, None, 3.0]} and dane._koniec(h) == "2026-01"


def test_kandydaci_wszyscy():
    k = dane.kandydaci(get=lambda u, params, **q: strona(params["r"], 310), pauza=0, log=lambda m: None, ile=None)
    assert len(k) == 320                                            # 16 stron po 20


ODP = {"ticker": "T0", "model": "Test", "ocena_wzrostu": 4, "pewnosc": "srednia", "podsumowanie": "OK", "dlaczego_rosnie": [{"tekst": "Popyt", "zrodlo": "[x](https://a.pl/b)"}], "ryzyka": ["Drogo"], "daty": [{"data": "2027-02-01", "tekst": "Raport"}]}


def test_odczytaj_nowe_pola():
    a = analiza.odczytaj(json.dumps({**ODP, "czy_ma_sens": "Niepewne", "sentyment": "psuje się", "sentyment_opis": "Obniżki", "szansa_wzrostu": "większa | typowa | mniejsza"}), "x")
    assert (a["sens"], a["sentyment"], a["sentyment_opis"], a["szansa"]) == ("niepewne", "psuje się", "Obniżki", "")


def test_odczytaj():
    a = analiza.odczytaj("Oto: ```json\n" + json.dumps(ODP)[:-1] + ",}\n```", "2026-12-29")
    assert (a["ocena"], a["model"], a["powody"][0]["zrodlo"], a["ryzyka"][0]["tekst"], a["daty"][0]["data"]) == (4, "Test", "https://a.pl/b", "Drogo", "2027-02-01")
    assert analiza.odczytaj('{\\"ocena_wzrostu\\": 1}'.replace('\\"', "”"), "x")["ocena"] == 1
    for zle in ("", "brak", '{"ocena_wzrostu": 0}', '{"ocena_wzrostu": 9}'):
        with pytest.raises(ValueError):
            analiza.odczytaj(zle, "x")


class Zrodlo:
    siec = True

    @staticmethod
    def lista(moje, log, postep, wig=None):
        return dane.lista(moje, log=log, postep=postep, **(skan_gpw() if wig else skan()))

    def wig_dzienny(self, stare):
        if not self.siec:
            raise OSError("brak sieci")
        return dane.wig_dzienny(stare, get=lambda u, **q: html_wig(int(u.rsplit(",", 1)[1])), pauza=0)

    def spolka(self, t, wig):
        if not self.siec:
            raise OSError("brak sieci")
        return {"t": t, "info": {**dict.fromkeys(dane.INFO), "nazwa": "Firma", "mc": 2e10, "gielda": "NMS"}, "lata": [["2025-12", 5e9, -1e8]], "tyg": seria(200, 0.02), "mies": {"od": "2016-07", "c": [10 * 1.02 ** i for i in range(120)]}, "indeksy": {"WIG": wig()} if t.endswith(".WA") else {"SPY": seria(200, c=[100 + i % 13 for i in range(200)]), "QQQ": seria(150)}}

    def _not(self, t):
        return {"tyg": seria(260, 0.01), "cena": 100.0, "waluta": "EUR" if t.endswith(".DE") else "USD", "typ": "ETF" if t.endswith(".DE") else "EQUITY", "nazwa": f"{t} Inc", "prognozy": {"zysk1": 0.2, "zrodlo": "Yahoo"}}

    def znajdz(self, t):
        return dane.symbol(t), self._not(dane.symbol(t))

    def kursy_portfela(self, tickery):
        if not self.siec:
            return {"kursy": {}, "waluty": {}}
        return {"kursy": {t: self._not(t) for t in tickery} | {"SPY": {**self._not("SPY"), "tyg": seria(260, 0.002)}}, "waluty": {"PLN": 1.0, "USD": 4.0, "EUR": 4.0}}

    def szukaj(self, q):
        return [{"t": q.upper(), "n": "x", "g": "y"}]


@pytest.fixture
def api(tmp_path):
    a = app.Api(Store(tmp_path), Zrodlo())
    pobierz(a, "USA")
    return a


def pobierz(a, r):
    assert a.pobierz(r)
    for _ in range(200):
        if not a.stan()["zadanie"]["trwa"]:
            break
        time.sleep(0.02)


def test_api(api):
    s = api.stan()
    assert not s["zadanie"]["blad"] and s["z"] == "10l" and [x["m"] for x in s["rows"]] == [*range(1, 31), None] and s["spelnia"] == 44
    assert s["rows"][0]["t"] == "T1" and s["rows"][0]["co"] == "kup" and s["rows"][10]["co"] == "rezerwa" and s["rows"][-1]["co"] == "nie" and "w kanale tylko" in s["rows"][-1]["opis"]
    assert api.stan("USA", "30")["rows"][0]["t"] == "T0" and api.stan("USA", "30")["rows"][0]["n"] == "Firma 0" and api.stan("USA", "zly")["z"] == "10l"      # inny zakres = inna kolejność
    k = api.karta("t1")
    assert k["miejsca"]["10l"] == 1 and k["miejsca"]["30"] == 2 and set(k["z"]) == {"max", "10l", "104", "52", "30"} and k["mies"]["od"] == "2016-07" and {len(k["kurs"][q]) for q in "xc"} == {200}
    ind = k["kurs"]["indeksy"]
    assert ind["QQQ"][0] == 100 and ind["QQQ"][-1] is None and ind["SPY"][-1] == 100 + 199 % 13
    assert "2 lata" in k["prompt"] and "wynik wobec S&P 500" in k["prompt"] and "sentyment" in k["prompt"] and "miejsce 1 w moim rankingu" in k["prompt"] and k["rozrzut"]["zle"] == -25
    assert "ocena_wzrostu" in k["prompt"] and "Firma" in k["prompt"] and "None" not in k["prompt"]
    assert api.karta("OBCA")["miejsca"] == {}
    assert api.zapisz({"t": "T1", "mam": True, "nazwa": "Firma"})["zakres"] == "10l"
    assert api.zapisz({"t": "T40", "mam": True})["grupa"] == "wlasna"                  # poza pierwszą 10 = własna, więc ranking jej nie wypomina
    assert api.zapisz({"t": "T0", "mam": True, "zakres": "30"})["zakres"] == "30"       # kupiona według rankingu z 30 tygodni
    r = {x["t"]: x for x in api.stan()["rows"]}
    assert r["T1"]["co"] == "trzymaj" and "T40" not in r and r["T0"]["co"] == "nie" and {x["t"]: x for x in api.stan("USA", "30")["rows"]}["T0"]["co"] == "trzymaj"
    api.zapisz({"t": "T40", "grupa": "lista:10l"})
    api.dodaj_analize({"t": "T1", "tekst": json.dumps(ODP)})
    api.dodaj_analize({"t": "T1", "tekst": json.dumps({**ODP, "ocena_wzrostu": 2})})
    r = {x["t"]: x for x in api.stan()["rows"]}
    assert r["T1"]["ocena"] == 2 and r["T40"]["co"] == "sprzedaj" and r["T40"]["m"] == 40
    assert api.karta("T1")["stan"]["co"] == "dobrze" and api.karta("T40")["stan"]["co"] == "slabo"
    assert len(api.karta("T1")["wpis"]["analizy"]) == 1
    assert api.zapisz({"t": "T1", "ocena": 5})["ocena"] == 5 and api.stan()["rows"][0]["ocena"] == 5
    assert api.usun_analize({"t": "T1", "model": "Test"})["analizy"] == []
    api.zrodlo.siec = False
    assert api.karta("T1", odswiez=True)["stare"]
    with pytest.raises(OSError):
        api.karta("NOWA")
    with pytest.raises(ValueError):
        api.karta("../../etc")


def test_api_gpw(api):
    pobierz(api, "GPW")
    s = api.stan("GPW")
    assert not s["zadanie"]["blad"] and s["z"] == "30" and s["rows"][0]["t"] == "F0.WA" and s["rows"][0]["maly_obrot"] and not s["rows"][1]["maly_obrot"]
    assert api.stan()["rows"][0]["t"] == "T1"                       # rankingi są osobne
    k = api.karta("F2.WA")
    assert list(k["kurs"]["indeksy"]) == ["WIG"] and k["miejsca"]["30"] == 2 and "do WIG" in k["prompt"]
    assert api.zapisz({"t": "F2.WA", "mam": True, "szt": 3})["zakres"] == "30" and api.zapisz({"t": "F2.WA", "szt": None})["szt"] is None


def test_zapisy_starszej_wersji(api):
    api.store.save_cache("spolki", {"T1": {"mam": True, "grupa": "lata"}, "T2": {"mam": True, "grupa": "lista"}, "T3": {"mam": True}})
    assert api.karta("T1")["wpis"]["zakres"] == "10l" and api.karta("T1")["stan"]["co"] == "dobrze"          # „na lata” = ranking z 10 lat
    p = {x["t"]: x["stan"] for x in api.portfel()["rows"]}
    assert p["T2"]["co"] == p["T3"]["co"] == "brak" and "dawnej listy" in p["T2"]["opis"]                     # dawna lista z 30 tygodni: bez rady „sprzedaj”
    api.store.save_cache("lista", {"data": "2026-12-01", "rows": [{"t": "T1", "kt": 0.01}]})
    assert api.stan()["data"] is None and api.karta("T1")["miejsca"] == {}


def test_karta_ze_starej_wersji(api):
    p = api.store.dir / "karty"
    p.mkdir(exist_ok=True)
    (p / "T0.json").write_text(json.dumps({"czas": time.time(), "t": "T0", "spy": None}))
    assert api.karta("T0")["kurs"]["indeksy"]["SPY"]


def test_linie_i_ocena():
    c = [100 * 0.995 ** i for i in range(200)] + [100 * 0.995 ** 200 * 1.02 ** i for i in range(60)]   # długo spada, od 60 tygodni rośnie
    ls = R.linie(c)
    assert [x["w"] for x in ls] == [30, 52, 104, 260] and ls[0]["kat"] == pytest.approx(0.02) and ls[3]["kat"] < 0
    assert R.szansa(ls, "X")["uklad"] == "krótka góra" and R.szansa(ls, "X.WA")["zw12"] == 60 and R.szansa(ls, "X", True)["m12"] is None
    assert len(R.linie(c[-251:])) == 4 and len(R.linie(c[-200:])) == 3 and R.szansa([], "X") is None
    plaski, szybki = [100 * 1.001 ** i for i in range(60)], [100 * 1.05 ** i for i in range(60)]
    assert R.ocena_linii(ls, plaski, "SPY")["co"] == "dobrze" and R.ocena_linii(ls, szybki, "SPY")["co"] == "uwaga"
    sp = R.linie([100 * 0.98 ** i for i in range(60)])
    assert R.ocena_linii(sp, plaski, "SPY")["co"] == "slabo" and R.ocena_linii(sp, plaski, "SPY", True)["co"] == "uwaga" and R.ocena_linii([], plaski, "SPY")["co"] == "brak"


def test_rozrzut_zgoda_sygnaly():
    c = [100 * (1.1 if i % 2 else 1) for i in range(60)]
    assert R.rozrzut(c, "X")["spadek"] == 34 and R.rozrzut(c, "X.WA")["spadek"] == 41 and R.rozrzut(c, "X", True)["spadek"] == 9
    assert R.rozrzut([100 + i / 10 for i in range(60)], "X")["zle"] == -25 and R.rozrzut(c[:50], "X") is None
    a, b = seria(100, 0.02), seria(100, 0.01)
    assert R.sila(a, b, 30) == pytest.approx((1.02 / 1.01) ** 29 - 1) and R.sila(a, None, 30) is None
    g, d = R.linie(a["c"]), R.linie(seria(100, -0.01)["c"])
    assert [R.zgoda_prognoz(x, {"zysk1": z})["co"] for x, z in ((g, 1.5), (g, 0.1), (g, -0.1), (d, 0.1), (d, -0.1))] == ["tak", "wyprzedza", "nie", "nie", "tak"]
    assert R.zgoda_prognoz(g, None) is None and R.zgoda_prognoz(g, {"rew": 1}) is None
    s = R.sygnaly(g, -0.1, "SPY", {"zysk1": 0.2, "rew": -0.01})
    assert [x[1] for x in s] == [True, True, True, True, False, True, False]   # trzy linie, kanał, siła, dwie prognozy


def test_portfel(api):
    assert api.portfel()["rows"] == []
    assert api.dodaj_pozycje({"t": "t50", "szt": 10, "koszt": 50}) == {"t": "T50", "nazwa": "T50 Inc"}
    api.dodaj_pozycje({"t": "VWCE.DE", "szt": 5})
    api.zapisz({"t": "T1", "mam": True, "szt": 1})                  # z karty, z pierwszej 10 = według rankingu
    p = api.portfel()
    r = {x["t"]: x for x in p["rows"]}
    assert (r["T50"]["gr"], r["VWCE.DE"]["gr"], r["T1"]["gr"]) == ("wlasna", "etf", "lista")
    assert r["T50"]["wart"] == 4000 and r["VWCE.DE"]["wart"] == 2000 and p["razem"] == 6400 and r["T50"]["u"] == 0.625 and r["T50"]["zysk"] == 1 and p["zysk"] == 2000
    assert r["T50"]["stan"]["co"] == "dobrze" and r["T1"]["stan"]["opis"].startswith("miejsce 1 ") and r["T50"]["prognozy"]["zysk1"] == 0.2
    assert not [x for x in api.stan()["rows"] if x["t"] == "T50"]
    for t in ("T51", "T52", "T53"):
        api.dodaj_pozycje({"t": t, "szt": 1})
    r = {x["t"]: x for x in api.portfel()["rows"]}
    assert r["T50"]["duza"] == pytest.approx(1 / 3) and "duza" not in r["VWCE.DE"] and "duza" not in r["T51"]
    api.zapisz({"t": "T50", "mam": False})
    assert "T50" not in {x["t"] for x in api.portfel()["rows"]}
    api.zrodlo.siec = False                                         # bez sieci: ostatnie zapisane
    assert api.portfel(True)["stare"] and len(api.portfel()["rows"]) == 5


def test_wskazniki():
    import pandas as pd
    k = parse_karta('<table class="js-snapshot-table snapshot-table2"><tr><td>Market Cap</td><td>100B</td><td>Sales past 3/5Y</td><td>16.12% 10.00%</td><td>Sales Y/Y TTM</td><td>17.91%</td><td>ROIC</td><td>-5%</td>'
                    '<td>Debt/Eq</td><td>0.25</td><td>P/FCF</td><td>25.00</td><td>PEG</td><td>1.50</td></tr></table>')["wsk"]
    assert k == {"przych5": [pytest.approx(0.61051), 5], "przych1": [pytest.approx(0.1791)], "roic": [-0.05], "de": [0.25], "fcf": [4e9], "peg": [1.5]}

    class Y:
        income_stmt = pd.DataFrame({"b": [200.0, 30, 40, 0.2], "a": [160.0, 20, 30, 0.2], "z": [100.0, 10, 20, 0.2]}, index=["Total Revenue", "Net Income", "EBIT", "Tax Rate For Calcs"])
        balance_sheet = pd.DataFrame({"b": [150.0, 75, 160]}, index=["Stockholders Equity", "Total Debt", "Invested Capital"])
        ttm_cashflow = pd.DataFrame({"t": [-5.0]}, index=["Free Cash Flow"])
    assert dane._wskazniki(Y()) == {"przych5": [1.0, 2], "przych1": [0.25, "rok"], "zysk1": [0.5, "rok"], "roe": [0.2], "de": [0.5], "roic": [pytest.approx(0.2)], "fcf": [-5.0]}
    Y.income_stmt = pd.DataFrame({"b": [200.0], "a": [0.0], "z": [100.0]}, index=["Total Revenue"])
    assert "przych1" not in dane._wskazniki(Y()) and dane._wskazniki(Y())["przych5"] == [1.0, 2]
    assert dane._wskazniki(object()) is None


def test_prognozy(monkeypatch):
    import pandas as pd

    class Y:
        revenue_estimate = pd.DataFrame({"growth": [0.1, 0.2]}, index=["0y", "+1y"])
        earnings_estimate = pd.DataFrame({"growth": [0.3, float("nan")], "numberOfAnalysts": [9, 8]}, index=["0y", "+1y"])
        eps_trend = pd.DataFrame({"current": [1.0, 2.2], "90daysAgo": [1.0, 2.0]}, index=["0y", "+1y"])
    assert dane._prognozy(Y(), "X", {}) == {"przych0": 0.1, "przych1": 0.2, "zysk0": 0.3, "rew": pytest.approx(0.1), "n": 8, "zrodlo": "Yahoo"}
    monkeypatch.setattr(dane, "_z_finviz", lambda s: {"prognozy": {"zysk1": 0.2, "zrodlo": "Finviz"}})
    assert dane._prognozy(object(), "X")["zrodlo"] == "Finviz" and dane._prognozy(object(), "X.WA") is None


def test_eksport(api, monkeypatch):
    monkeypatch.setattr(app.subprocess, "Popen", lambda k: None)   # bez otwierania Eksploratora
    o = api.eksport({"html": "<!doctype html>ąę"})
    assert o["plik"].endswith(".html") and open(o["plik"], encoding="utf-8").read() == "<!doctype html>ąę"
    with pytest.raises(ValueError):
        api.eksport({"html": "<script>"})


def test_usuwa_haslo_poczty(tmp_path):
    s = Store(tmp_path)
    s.settings["poczta"] = {"haslo": "x"}
    s.save_settings()
    app.Api(s, Zrodlo())
    assert "poczta" not in Store(tmp_path).settings


def test_serwer(api):
    srv, url = app.make_server(api, token="tok")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    baza = url.split("/index")[0]

    def z(p, tok="tok", cialo=None):
        r = urllib.request.Request(baza + p, data=cialo and json.dumps(cialo).encode(), headers={"X-Token": tok})
        try:
            with urllib.request.urlopen(r) as o:
                return o.status, o.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()
    try:
        assert b"Momentum" in z("/")[1] and z("/../app.py")[0] == 404
        assert z("/api/stan", tok="zly")[0] == 403 and z("/api/stan")[0] == 200
        assert json.loads(z("/api/zapisz", cialo={"t": "T1", "notatka": "hej"})[1])["notatka"] == "hej"
        assert z("/api/analiza", cialo={"t": "T1", "tekst": "nic"})[0] == 400 and z("/api/nie")[0] == 404
    finally:
        srv.shutdown()
        srv.server_close()


def test_r2_bez_premii_za_staz():
    los = random.Random(1)
    def sredni(mies):   # stały trend i błądzenie: 200 spółek o tym samym charakterze
        o = []
        for _ in range(200):
            y = [0.0]
            for _ in range(mies):
                y.append(y[-1] + 0.012 + los.gauss(0, 0.05))
            o.append(R.miesiac([math.exp(v) for v in y], None)["r2"])
        return statistics.median(o)
    m = [sredni(n) for n in (48, 120, 360)]
    assert max(m) - min(m) < 0.08
    y = [0.01 * i + 0.1 * math.sin(i) for i in range(121)]
    assert R.miesiac([math.exp(v) for v in y])["r2"] == pytest.approx(statistics.correlation(range(121), y) ** 2)      # 10 lat = zwykłe R²
    assert R.tydzien([math.exp(v) for v in y], 104)["r2"] == pytest.approx(statistics.correlation(range(104), y[-104:]) ** 2)
