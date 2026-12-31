"""Lokalny serwer strony, okno programu i zapis danych (folder data/)."""
import datetime as dt
import json
import re
import secrets
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import analiza, dane
from . import regresja as R
from .store import read, write

TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8"}
SWIEZE = 12 * 3600    # karta spółki młodsza niż 12 godzin nie jest pobierana ponownie
SWIEZE_NIEPELNE = 600   # karta bez informacji o spółce (Yahoo odmówiło): ponowna próba po 10 minutach


def static_dir():
    """Folder strony: obok modułu albo w paczce PyInstallera."""
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent)) / "desktop" / "strona"


def rynek(t):
    return "GPW" if t.endswith(".WA") else "USA"


LISTY = {"USA": "lista", "GPW": "lista_gpw"}   # plik ostatniego skanu
LATA = "lista_lata"                            # lista „na lata” (równy wzrost przez całą historię, 100 największych z USA)


def dzis():
    return dt.date.today().isoformat()


class Api:
    """`store.cache("lista")` i `lista_gpw` = ostatnie skany, `wig` = notowania indeksu WIG, `spolki` = {ticker: {mam, grupa (lista / wlasna / lata), szt, koszt, typ, waluta, nazwa, mc, ocena, notatka, analizy}}, `portfel` = notowania trzymanych spółek i ETF-ów, data/karty/ = pobrane karty."""

    def __init__(self, store, zrodlo=dane):
        self.store, self.zrodlo = store, zrodlo
        self.lock, self.wig_lock = threading.RLock(), threading.Lock()
        self.zad = {"trwa": False, "rynek": "USA", "postep": 0.0, "log": "", "blad": ""}
        self.last_ping = time.time()
        if self.store.settings.pop("poczta", None):   # wycofana wysyłka pocztą: nie zostawiamy zapisanego hasła
            self.store.save_settings()

    # ---------- odczyt ----------
    def _wpisy(self):
        return self.store.cache("spolki")

    def _wpis(self, t):
        w = self._wpisy().get(t, {})
        return {"mam": bool(w.get("mam")), "grupa": w.get("grupa") or "lista", "szt": w.get("szt"), "koszt": w.get("koszt"), "ocena": w.get("ocena"), "notatka": w.get("notatka", ""), "analizy": w.get("analizy", [])}

    def _lista(self, r):
        return self.store.cache(LISTY[r if r in LISTY else "USA"])

    def _wig(self):
        """Tygodnie WIG; notowania z ostatnich 12 godzin nie są pobierane ponownie, bez połączenia z BiznesRadar zostają ostatnie zapisane."""
        with self.wig_lock:
            z = self.store.cache("wig")
            if time.time() - z.get("czas", 0) > SWIEZE:
                try:
                    z = {"czas": time.time(), "dni": self.zrodlo.wig_dzienny(z.get("dni"))}
                    self.store.save_cache("wig", z)
                except Exception:   # następna próba za 10 minut, żeby każda karta nie czekała na niedziałający serwis
                    z = {"czas": time.time() - SWIEZE + SWIEZE_NIEPELNE, "dni": z.get("dni") or dane._start()["dni"]}
                    self.store.save_cache("wig", z)
            return dane.wig_tygodnie(z["dni"])

    @staticmethod
    def _z_listy(sp, r):
        """Trzymane spółki z rynku `r`, które mają iść według zasad listy (własne spółki i ETF-y nie)."""
        return [t for t, w in sp.items() if w.get("mam") and (w.get("grupa") or "lista") == "lista" and rynek(t) == r]

    def _pozycje(self, r, sp, rows):
        """(udziały i nadwyżki trzymanych spółek z rynku `r`, tickery bez liczby akcji). Bez kompletu liczb i kursów udziałów nie liczymy, bo byłyby zawyżone."""
        ceny = {x["t"]: x.get("cena") for x in rows}
        ma = self._z_listy(sp, r)
        brak = sorted(t for t in ma if not sp[t].get("szt"))
        if brak or any(not ceny.get(t) for t in ma):
            return {}, brak
        return R.zmniejsz({t: (sp[t]["szt"], ceny[t]) for t in ma}), []

    def _rank_lata(self):
        return R.ranking_lata(self.store.cache(LATA).get("rows", []))

    def _miejsce_lata(self, t):
        """{m, ile} spółki z pierwszej 30 listy „na lata” (ile = część pieniędzy, tylko pierwsza 10) albo None."""
        rank = self._rank_lata()
        m = next((i + 1 for i, w in enumerate(rank[:R.TRZYMAJ]) if w["t"] == t), None)
        return {"m": m, "ile": R.czesci(rank).get(t)} if m else None

    def stan_lata(self):
        ls, sp, rank = self.store.cache(LATA), self._wpisy(), self._rank_lata()
        if not rank:   # brak listy albo zapis starszej wersji programu
            ls = {}
        m, cz = {w["t"]: i + 1 for i, w in enumerate(rank[:R.TRZYMAJ])}, R.czesci(rank) if rank else {}
        moje = {t for t, w in sp.items() if w.get("mam") and w.get("grupa") == "lata"}
        rows = []
        for w in rank[:R.TRZYMAJ] + [x for x in ls.get("rows", []) if x["t"] in moje and x["t"] not in m]:
            s = sp.get(w["t"], {})
            co = ("trzymaj" if w["t"] in cz else "sprzedaj") if w["t"] in moje else "kup" if w["t"] in cz else "nie"
            rows.append({**w, "m": m.get(w["t"]), "co": co, "opis": R.ocena_lata(rank, w["t"])["opis"], "ile": cz.get(w["t"]), "mam": bool(s.get("mam")), "ocena": s.get("ocena") or (s["analizy"][-1]["ocena"] if s.get("analizy") else None)})
        with self.lock:
            zad = dict(self.zad)
        return {"r": "LATA", "data": ls.get("data"), "mies": ls.get("mies"), "ile": ls.get("ile"), "spelnia": ls.get("spelnia"), "rows": rows, "nowe": [], "brak_szt": [], "zadanie": zad}

    def stan(self, r="USA"):
        if r == "LATA":
            return self.stan_lata()
        r = r if r in LISTY else "USA"
        ls, sp = self._lista(r), self._wpisy()
        rank = R.ranking(ls.get("rows", []))
        wid = rank[:R.TRZYMAJ]
        ma, moje = set(self._z_listy(sp, r)), {t for t, w in sp.items() if w.get("mam")}
        m4 = R.zmiana_miejsca(ls.get("rows", []))
        poz, brak = self._pozycje(r, sp, ls.get("rows", []))
        rows = []
        for w in wid + [x for x in ls.get("rows", []) if x["t"] in ma and x not in wid]:
            s = sp.get(w["t"], {})
            a = s.get("analizy") or []
            rows.append({**w, **R.miejsce(rank, w, w["t"] in moje), "mam": w["t"] in moje, "m4": m4.get(w["t"]), "poz": poz.get(w["t"]), "maly_obrot": r == "GPW" and (w.get("obrot") or 0) < R.OBROT_MIN, "ocena": s.get("ocena") or (a[-1]["ocena"] if a else None)})
        jest = {r["t"] for r in rows}
        nowe = [{"t": t, "n": sp[t].get("nazwa") or t} for t in sorted(ma - jest)]   # dodane po ostatnim skanie
        with self.lock:
            zad = dict(self.zad)
        return {"r": r, "ile": len(ls.get("rows", [])), "brak_szt": brak, "data": ls.get("data"), "tydzien": ls.get("tydzien"), "udzial": ls.get("udzial"), "rynek": ls.get("rynek"), "rows": rows, "nowe": nowe, "zadanie": zad}

    def karta(self, t, odswiez=False):
        s = dane.symbol(t)
        if not re.fullmatch(r"[A-Z0-9^][A-Z0-9.\-=^]{0,14}", s):
            raise ValueError("Wpisz ticker, np. NVDA albo ALE.WA.")
        p = self.store.dir / "karty" / f"{s}.json"
        z = read(p, None)
        stare = False
        if odswiez or "indeksy" not in (z or {}) or "mies" not in z or time.time() - z.get("czas", 0) > (SWIEZE_NIEPELNE if z.get("niepelne") else SWIEZE):
            try:
                z = {"czas": time.time(), **self.zrodlo.spolka(s, self._wig)}
                p.parent.mkdir(exist_ok=True)
                write(p.with_name(f"{z['t']}.json"), z)
            except Exception:
                if "indeksy" not in (z or {}):   # brak karty albo zapis starszej wersji programu
                    raise
                stare = True   # brak sieci: pokaż ostatnio zapisane dane
        return self._zloz(z, stare)

    def _zloz(self, z, stare=False):
        ty, i, t = z["tyg"], z["info"], z["t"]
        ln = R.linia(ty["c"])
        w = dane.wiersz({"t": t, "mc": i.get("mc"), "usa": i.get("gielda") in dane.GIELDY_USA if i.get("gielda") else "." not in t}, ty, z["indeksy"].get("WIG" if rynek(t) == "GPW" else "SPY") or {"d": [], "c": []})
        ls = self._lista(rynek(t))
        rank = R.ranking(ls.get("rows", []))
        zl = next((x for x in rank if x["t"] == t), None)
        wp = self._wpis(t)
        poz, _ = self._pozycje(rynek(t), self._wpisy(), ls.get("rows", []))
        ind = "WIG" if rynek(t) == "GPW" else "SPY"
        ls5, etf = R.linie(ty["c"]), i.get("typ") == "ETF"
        idx = z["indeksy"].get(ind)
        mi, lata = z.get("mies"), R.dlugi((z.get("mies") or {}).get("c") or [])
        wobec = {w: R.sila(ty, idx, n) for w, n in ((30, 30), *((x["w"], x["n"]) for x in ls5 if x["w"] != 30))}
        prog = z.get("prognozy")
        k = {"t": t, "rynek": ind, "lata_linia": lata and {**lata, "od": mi["od"], "c": mi["c"]}, "lata_miejsce": self._miejsce_lata(t), "wobec": wobec, "sygnaly": R.sygnaly(ls5, wobec[30], ind, prog), "zgoda": R.zgoda_prognoz(ls5, prog), "rozrzut": R.rozrzut(ty["c"], t, etf), "linie": ls5, "szansa": R.szansa(ls5, t, etf), "stan": R.ocena_lata(self._rank_lata(), t) if self._wpis(t)["grupa"] == "lata" else R.ocena_linii(ls5, (z["indeksy"].get(ind) or {"c": []})["c"], ind, etf), "prognozy": prog, "wsk": z.get("wsk"), "poz": poz.get(t), "maly_obrot": rynek(t) == "GPW" and (w["obrot"] or 0) < R.OBROT_MIN, "info": i, "lata": z["lata"], "kt": w["kt"], "bt": w["bt"], "r6": w["r6"], "z": ln and ln["z"], "s": ln and ln["s"], "nerw": w["nerw"], "cena": i.get("cena") or w["cena"], "stare": stare, "niepelne": bool(z.get("niepelne")),
             "pobrano": dt.datetime.fromtimestamp(z["czas"]).strftime("%Y-%m-%d %H:%M"), "miejsce": R.miejsce(rank, zl or w, wp["mam"]) if rank else None, "wpis": wp,
             "kurs": {"x": ty["d"], **{q: ty[q] for q in "ohlc" if q in ty}, "indeksy": {n: R.wyrownaj(ty["d"], v) for n, v in z["indeksy"].items()}}}
        k["prompt"] = analiza.prompt(k, dzis())
        return k

    # ---------- zapis ----------
    def _zmien(self, t, f):
        with self.lock:
            sp = self._wpisy()
            w = sp.setdefault(dane.symbol(t), {})
            f(w)
            self.store.save_cache("spolki", sp)
        return self._wpis(dane.symbol(t))

    def zapisz(self, b):
        def f(w):
            if "mam" in b:
                w["mam"] = bool(b["mam"])
                rank = R.ranking(self._lista(rynek(dane.symbol(b["t"]))).get("rows", []))[:R.TRZYMAJ]
                w["grupa"] = "lista" if any(x["t"] == dane.symbol(b["t"]) for x in rank) else "lata" if (self._miejsce_lata(dane.symbol(b["t"])) or {}).get("ile") else "wlasna"
                w["nazwa"], w["mc"] = b.get("nazwa") or w.get("nazwa"), b.get("mc") or w.get("mc")
            for q in ("szt", "koszt"):
                if q in b:
                    x = b[q]
                    w[q] = float(x) if isinstance(x, (int, float)) and 0 < x < 1e12 else None
            if b.get("grupa") in ("lista", "wlasna", "lata"):
                w["grupa"] = b["grupa"]
            if "ocena" in b:
                w["ocena"] = int(b["ocena"]) if b["ocena"] in (1, 2, 3, 4, 5) else None
            if "notatka" in b:
                w["notatka"] = str(b["notatka"])[:5000]
        return self._zmien(b["t"], f)

    # ---------- portfel ----------
    def dodaj_pozycje(self, b):
        """Ręcznie dodana spółka albo ETF: własna (bez zasad listy), chyba że już jest trzymana według listy."""
        s, x = self.zrodlo.znajdz(str(b.get("t") or ""))
        with self.lock:
            p = self.store.cache("portfel")
            k = p.setdefault("kursy", {})
            k[s] = {**k.get(s, {}), **x}
            self.store.save_cache("portfel", p)
            sp = self._wpisy()
            w = sp.setdefault(s, {})
            if not w.get("mam"):
                w["mam"], w["grupa"] = True, "wlasna"
            w["nazwa"] = x["nazwa"]
            self.store.save_cache("spolki", sp)
        self.zapisz({"t": s, **{q: b.get(q) for q in ("szt", "koszt")}})
        return {"t": s, "nazwa": x["nazwa"]}

    def portfel(self, odswiez=False):
        """Wszystkie trzymane pozycje z oceną, udziałem w złotych i prognozami."""
        sp = self._wpisy()
        ma = [t for t, w in sp.items() if w.get("mam")]
        p = self.store.cache("portfel")
        stare = False
        brak = any(t not in p.get("kursy", {}) for t in [*ma, "SPY"]) or any(x["waluta"] not in p.get("waluty", {}) for t, x in p.get("kursy", {}).items() if t in ma)
        if ma and (odswiez or time.time() - p.get("proba", 0) > (SWIEZE_NIEPELNE if brak else SWIEZE) or set(ma) - set(p.get("znane", []))):   # brakujące próbujemy ponownie co 10 minut
            n = self.zrodlo.kursy_portfela(ma)
            stare = any(t not in n["kursy"] for t in ma)
            for t, x in n["kursy"].items():   # Yahoo czasem odmawia prognoz: zostają ostatnie
                x["prognozy"] = x.get("prognozy") or p.get("kursy", {}).get(t, {}).get("prognozy")
            with self.lock:
                p = {"czas": time.time() if not stare else p.get("czas"), "proba": time.time(), "znane": ma, "kursy": {**{t: x for t, x in p.get("kursy", {}).items() if t in ma or t == "SPY"}, **n["kursy"]}, "waluty": {**p.get("waluty", {}), **n["waluty"]}}
                self.store.save_cache("portfel", p)
        ku, wal = p.get("kursy", {}), p.get("waluty", {})
        wig = self._wig() if any(rynek(t) == "GPW" for t in ma) else None
        listy = {r: self._lista(r).get("rows", []) for r in LISTY}
        rank, rlata = {r: R.ranking(x) for r, x in listy.items()}, self._rank_lata()
        poz = {r: self._pozycje(r, sp, x)[0] for r, x in listy.items()}
        rows = []
        for t in ma:
            w, x, r = sp[t], ku.get(t), rynek(t)
            typ = (x or {}).get("typ") or "EQUITY"
            etf = typ == "ETF"
            gr = "etf" if etf else w.get("grupa") or "lista"
            o = {"t": t, "n": (x or {}).get("nazwa") or w.get("nazwa") or t, "gr": gr, "szt": w.get("szt"), "koszt": w.get("koszt"), "ocena": w.get("ocena") or (w["analizy"][-1]["ocena"] if w.get("analizy") else None)}
            if x:
                idx = (wig if r == "GPW" else (ku.get("SPY") or {}).get("tyg")) or {"d": [], "c": []}
                q = dane.wiersz({"t": t, "mc": w.get("mc"), "usa": "." not in t}, x["tyg"], idx)
                ls = R.linie(x["tyg"]["c"])
                kurs = wal.get(x["waluta"])
                o |= {"waluta": x["waluta"], "cena": x["cena"], "kt": q["kt"], "mini": q["mini"], "nerw": None if etf else q["nerw"], "linie": [{"w": a["w"], "kat": a["kat"]} for a in ls],
                      "szansa": R.szansa(ls, t, etf), "prognozy": x.get("prognozy"), "wart": o["szt"] * x["cena"] * kurs if o["szt"] and kurs else None,
                      "zysk": x["cena"] / o["koszt"] - 1 if o["koszt"] else None, "zysk_pln": (x["cena"] - o["koszt"]) * o["szt"] * kurs if o["koszt"] and o["szt"] and kurs else None}
                if gr == "lista":
                    if rank[r]:
                        o |= {"m": R.miejsce(rank[r], next((a for a in rank[r] if a["t"] == t), q), True), "poz": poz[r].get(t)}
                elif gr == "lata":
                    o["stan"] = R.ocena_lata(rlata, t)
                else:
                    o["stan"] = R.ocena_linii(ls, idx["c"], "WIG" if r == "GPW" else "SPY", etf)
            rows.append(o)
        razem = sum(o.get("wart") or 0 for o in rows)
        nad = R.zmniejsz({o["t"]: (1, o["wart"]) for o in rows if o.get("wart")})
        for o in rows:
            o["u"] = o["wart"] / razem if o.get("wart") else None
            if o["gr"] in ("wlasna", "lata") and o["u"] and nad[o["t"]]["u"] > nad[o["t"]]["limit"] + 1e-9:
                o["duza"] = nad[o["t"]]["limit"]
        lata, cel = [o for o in rows if o["gr"] == "lata"], R.czesci(rlata) if rlata else {}
        suma = sum(o.get("wart") or 0 for o in lata)
        if suma and all(o.get("wart") for o in lata):   # ile pieniędzy z części „na lata” jest w spółce, a ile powinno być
            for o in lata:
                if o["t"] in cel:
                    o["stan"] = {**o["stan"], "opis": f"{o['stan']['opis']}, masz {o['wart'] / suma * 100:.0f} %"}
        rows.sort(key=lambda o: -(o.get("wart") or 0))
        return {"rows": rows, "razem": razem, "zysk": sum(o.get("zysk_pln") or 0 for o in rows) if any(o.get("zysk_pln") is not None for o in rows) else None, "stare": stare,
                "pobrano": dt.datetime.fromtimestamp(p["czas"]).strftime("%Y-%m-%d %H:%M") if p.get("czas") else None}

    # ---------- plik na telefon ----------
    def eksport(self, b):
        """Zapisuje gotową stronę w data/na-telefon/ i na Windows pokazuje ją w Eksploratorze (do zgrania na pendrive)."""
        h = str(b.get("html") or "")
        if not h.startswith("<!doctype html>"):
            raise ValueError("Nie udało się przygotować strony.")
        kat = self.store.dir / "na-telefon"
        kat.mkdir(exist_ok=True)
        p = (kat / f"Momentum-{dzis()}.html").resolve()
        p.write_text(h, encoding="utf-8")
        if sys.platform == "win32":
            subprocess.Popen(f'explorer /select,"{p}"')
        return {"plik": str(p)}

    def dodaj_analize(self, b):
        a = analiza.odczytaj(b.get("tekst"), dzis())

        def f(w):   # ten sam model = nowsza odpowiedź zastępuje starą
            w["analizy"] = [x for x in w.get("analizy", []) if x["model"] != a["model"]] + [a]
        return self._zmien(b["t"], f)

    def usun_analize(self, b):
        def f(w):
            w["analizy"] = [x for x in w.get("analizy", []) if x["model"] != b.get("model")]
        return self._zmien(b["t"], f)

    def pobierz(self, r="USA"):
        """Skan w tle; False, gdy już trwa."""
        r = r if r in LISTY or r == "LATA" else "USA"
        with self.lock:
            if self.zad["trwa"]:
                return False
            self.zad = {"trwa": True, "rynek": r, "postep": 0.0, "log": "Pobieram listę…", "blad": ""}
        moje = [{"t": t, "n": w.get("nazwa") or t, "s": None, "mc": w.get("mc"), **({"usa": False} if "." in t and r == "USA" else {})} for t, w in self._wpisy().items() if (w.get("mam") and w.get("grupa") == "lata" and rynek(t) == "USA" if r == "LATA" else t in self._z_listy(self._wpisy(), r))]

        def ustaw(**k):
            with self.lock:
                self.zad.update(k)

        def praca():
            try:
                kw = dict(log=lambda m: ustaw(log=m), postep=lambda x: ustaw(postep=x))
                if r == "LATA":
                    self.store.save_cache(LATA, self.zrodlo.lista_lata(moje, **kw))
                else:
                    self.store.save_cache(LISTY[r], self.zrodlo.lista(moje, wig=self._wig() if r == "GPW" else None, **kw))
                ustaw(trwa=False, postep=1.0, log="Lista gotowa")
            except Exception as e:
                ustaw(trwa=False, blad=str(e) or type(e).__name__)
        threading.Thread(target=praca, daemon=True).start()
        return True


def make_server(api, port=0, token=None, root=None):
    """Serwer na 127.0.0.1 (port 0 = wolny); każde zapytanie do /api/ wymaga tokenu z adresu strony."""
    token, root = token or secrets.token_urlsafe(16), Path(root or static_dir()).resolve()

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, kod, b, typ="application/json; charset=utf-8"):
            if not isinstance(b, bytes):
                b = json.dumps(b, ensure_ascii=False).encode()
            self.send_response(kod)
            for k, v in (("Content-Type", typ), ("Content-Length", str(len(b))), ("Cache-Control", "no-store")):
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(b)

        def _api(self, metoda):
            if not secrets.compare_digest(self.headers.get("X-Token") or "", token):
                return self._send(403, {"error": "brak dostępu"})
            api.last_ping = time.time()
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            n = int(self.headers.get("Content-Length") or 0)
            surowe = self.rfile.read(n) if n else b""
            f = {("GET", "stan"): lambda b: api.stan(q.get("rynek", "USA")), ("GET", "karta"): lambda b: api.karta(q.get("t", ""), q.get("odswiez") == "1"),
                 ("GET", "szukaj"): lambda b: api.zrodlo.szukaj(q.get("q", "")), ("POST", "pobierz"): lambda b: {"start": api.pobierz(b.get("rynek", "USA"))},
                 ("GET", "portfel"): lambda b: api.portfel(q.get("odswiez") == "1"), ("POST", "portfel/dodaj"): api.dodaj_pozycje, ("POST", "eksport"): api.eksport, ("POST", "zapisz"): api.zapisz, ("POST", "analiza"): api.dodaj_analize, ("POST", "analiza/usun"): api.usun_analize}.get((metoda, u.path[5:]))
            if not f:
                return self._send(404, {"error": "nie ma takiej akcji"})
            try:
                self._send(200, f(json.loads(surowe or b"{}")))
            except Exception as e:
                self._send(400, {"error": str(e) or type(e).__name__})

        def do_GET(self):
            if self.path.startswith("/api/"):
                return self._api("GET")
            f = (root / (urlparse(self.path).path.lstrip("/") or "index.html")).resolve()
            if root not in f.parents or not f.is_file():
                return self._send(404, b"404", "text/plain")
            self._send(200, f.read_bytes(), TYPES.get(f.suffix, "application/octet-stream"))

        def do_POST(self):
            self._api("POST") if self.path.startswith("/api/") else self._send(404, b"404", "text/plain")

    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    srv.daemon_threads = True
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/index.html#t={token}"


def run(store, window=True):
    """Okno programu (WebView2); bez niego przeglądarka i koniec po ok. 90 s od zamknięcia strony."""
    api = Api(store)
    srv, url = make_server(api)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    if window:
        try:
            import webview
            webview.create_window("Momentum", url, width=1280, height=880, min_size=(380, 560))
            webview.start()
            return
        except Exception:
            pass
    import webbrowser
    webbrowser.open(url)
    api.last_ping = time.time()
    while time.time() - api.last_ping < 90:
        time.sleep(2)
