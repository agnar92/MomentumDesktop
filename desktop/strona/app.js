/* Momentum: listy 10 spółek (USA i GPW), karty spółek (zakładki), wykres linii z 30 tygodni i analiza AI. Rachunki robi Python, tu tylko widok. */
"use strict";
(() => {
    const $ = (id) => document.getElementById(id), ok = (x) => typeof x === "number" && Number.isFinite(x);
    const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const num = (x, k = 1) => ok(x) ? x.toFixed(k).replace(".", ",") : "–";
    const proc = (x, k = 0) => ok(x) ? `${x < 0 ? "−" : "+"}${num(Math.abs(x) * 100, k)} %` : "–";
    const kwota = (x, w = "") => !ok(x) ? "–" : (Math.abs(x) >= 1e9 ? num(x / 1e9, Math.abs(x) >= 1e11 ? 0 : 1) + " mld" : Math.abs(x) >= 1e6 ? num(x / 1e6, 0) + " mln" : num(x, 0)) + (w ? " " + w : "");
    const kol = (x) => ok(x) ? (x < 0 ? "minus" : "plus") : "";
    const OCENY = { 1: "wzrost raczej się skończył", 2: "słaby potencjał", 3: "trudno powiedzieć", 4: "dobry potencjał", 5: "bardzo dobry potencjał" };
    const TOKEN = new URLSearchParams(location.hash.slice(1)).get("t") || "";
    let stan = null, otwarte = [], widok = "", dane = {}, nrSzuk = 0, rynek = "USA";

    async function api(sciezka, cialo) {
        const r = await fetch("/api/" + sciezka, { method: cialo ? "POST" : "GET", headers: { "X-Token": TOKEN }, body: cialo ? JSON.stringify(cialo) : undefined });
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Błąd programu");
        return d;
    }

    // ---------- lista ----------
    const CO = { trzymaj: "masz — trzymaj", kup: "do kupienia", nie: "nie kupuj", sprzedaj: "sprzedaj" };
    const ruch = (w) => { if (!w.m || !w.m4) return ""; const d = w.m4 - w.m; return `<small class="ruch ${d > 0 ? "plus" : d < 0 ? "minus" : ""}" title="4 tygodnie temu: miejsce ${w.m4} wśród dziś pobranych spółek">${d ? `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}` : "bez zmian"}</small>`; };
    const pill = (w) => w.co === "trzymaj" && w.poz && w.poz.szt ? '<span class="pill zmniejsz">zmniejsz</span>' : `<span class="pill ${w.co}">${CO[w.co]}</span>`;
    const ile = (p) => `${num(p.szt, Number.isInteger(p.szt) ? 0 : 2)} szt.`;
    const nadmiar = (p) => `${num(p.u * 100, 0)} % Twoich spółek, limit ${num(p.limit * 100, 0)} %: sprzedaj ok. ${ile(p)}`;
    const nerw = (x) => !x ? '<span class="mut">–</span>' : `<span class="${x.co === "nerwowa" ? "nerw" : x.co === "spokojna" ? "plus" : "mut"}">${x.co}</span>`;
    const NERW = "Wahania wokół linii wobec zwykłych tygodniowych ruchów tej samej spółki";
    function tabela(rows) {
        return `<div class="przew"><table><thead><tr><th title="Strzałka: zmiana miejsca od 4 tygodni">#</th><th>Spółka</th><th>30 tygodni</th><th class="n">Linia na tydzień</th><th class="n">6 miesięcy</th><th class="n">Beta</th><th title="${NERW}">Nerwowość</th><th>Co zrobić</th><th>Dalszy wzrost</th></tr></thead><tbody>${rows.map((w, i) => `${w.m > 10 && i && rows[i - 1].m <= 10 ? '<tr class="przedzial"><td colspan="9">Miejsca 11–30: nie kupuj, ale jeśli masz, trzymaj</td></tr>' : ""}
            <tr data-t="${esc(w.t)}"><td><b>${w.m || "–"}</b>${ruch(w)}</td><td><button class="link">${esc(w.n)}</button><small>${esc(w.t)}${w.s ? " · " + esc(w.s) : ""}${w.maly_obrot ? ' · <span class="minus">mały obrót</span>' : ""}</small></td>
            <td>${w.mini ? WY.miniLinia(w.mini.c, w.mini.l) : ""}</td><td class="n"><b>${proc(w.kt, 1)}</b></td><td class="n">${proc(w.r6)}</td><td class="n">${num(w.bt)}</td><td>${nerw(w.nerw)}</td><td>${pill(w)}${w.co === "sprzedaj" ? `<small>${esc(w.opis)}</small>` : w.poz ? `<small>${w.poz.szt ? nadmiar(w.poz) : `${num(w.poz.u * 100, 0)} % Twoich spółek`}</small>` : ""}</td><td>${w.ocena ? `<b>${w.ocena} / 5</b>` : '<span class="mut">–</span>'}</td></tr>`).join("")}</tbody></table></div>`;
    }
    function lista() {
        if (!stan) return "";
        const gpw = rynek === "GPW", przel = `<p class="oceny" role="group" aria-label="Rynek">${[["USA", "USA"], ["GPW", "GPW"]].map(([r, n]) => `<button data-rynek="${r}" aria-pressed="${r === rynek}">${n}</button>`).join("")}</p>`;
        if (!stan.data) return `${przel}<section><h1>Nie ma jeszcze listy ${gpw ? "GPW" : "USA"}</h1><p>Kliknij „Pobierz listę”. Trwa to zwykle poniżej ${gpw ? "dwóch minut" : "minuty"} i wymaga internetu.</p></section>`;
        const top = stan.rows.filter((w) => w.m), sprz = stan.rows.filter((w) => w.co === "sprzedaj"), u = stan.udzial;
        return `${przel}<section><h1>30 spółek o najbardziej stromej linii</h1>
            <p class="mut male">${gpw ? `GPW: WIG20 + mWIG40 + sWIG80 (${stan.ile} spółek), beta do całego WIG poniżej 2` : "USA, od 10 mld USD, beta poniżej 2"}, linia regresji z 30 zamkniętych tygodni. Pobrano ${esc(stan.data)}, ostatni tydzień od ${esc(stan.tydzien)}.</p>
            <div class="liczby">${u ? `<div><small>Dziś w akcjach</small><b>${num(u.u * 100, 0)} %</b><small>po ${num(u.u * 10)} % na spółkę${u.u < 1 ? ", reszta w gotówce" : ""}</small></div>` : ""}
            ${ok(stan.rynek) ? `<div><small>${gpw ? "WIG" : "S&amp;P 500"} i średnia z 10 miesięcy</small><b class="${kol(stan.rynek)}">${stan.rynek < 0 ? "poniżej" : "powyżej"} (${proc(stan.rynek, 1)})</b><small>${stan.rynek < 0 ? "rynek słaby, rozważ wstrzymanie zakupów" : "rynek mocny"}</small></div>` : ""}</div>
            ${stan.brak_szt.length ? `<p class="male">Wpisz liczbę akcji na kartach: <b>${stan.brak_szt.map(esc).join(", ")}</b>. Wtedy program powie, gdy któraś pozycja za bardzo urośnie.</p>` : ""}
            ${tabela(top)}
            <p class="mut male"><b>Nerwowość</b> mówi, czy spółka waha się wokół swojej linii mocniej niż zwykle. To tylko informacja: nie zmienia miejsca ani zasad. W teście strome, ale nerwowe spółki wypadały średnio słabiej, choć różnica nie jest pewna.</p>
            ${sprz.length ? `<h2 style="margin-top:16px">Twoje spółki do sprzedaży</h2>${tabela(sprz)}` : ""}
            ${stan.nowe.length ? `<p class="male">Zaznaczone po ostatnim pobraniu listy: ${stan.nowe.map((x) => esc(x.t)).join(", ")}. Pobierz listę, żeby zobaczyć, co z nimi zrobić.</p>` : ""}</section>
            <section><h2>Zasady (sprawdzaj raz w miesiącu)</h2><ol><li><b>Kup</b> 10 pierwszych, każdą za tyle samo.</li><li><b>Trzymaj</b>, dopóki spółka jest w pierwszej 30.</li>
            <li><b>Sprzedaj</b>, gdy wypadnie poza 30${gpw ? " albo" : ","} beta dojdzie do 2${gpw ? "" : " albo kapitalizacja spadnie poniżej 10 mld USD"}.</li><li><b>Zmniejsz</b>, gdy jedna spółka jest warta ponad 20 % wszystkich (przy mniej niż 10 spółkach: ponad dwa razy tyle, ile wypada po równo). Sprzedaj tylko nadwyżkę, a pieniądze przeznacz na nową spółkę z listy albo na najmniejsze pozycje.</li><li><b>Zamień na lepszą</b> dopiero, gdy zwolni się miejsce: kup najwyżej stojącą spółkę z dziesiątki, której nie masz.</li></ol>
            <p class="mut male">${gpw ? "W teście 2010–2026 lista dała ok. 38 % rocznie przy spadku ok. 37 % (cały rynek WIG: 8 % i 38 %), ale na dzisiejszym składzie indeksów, bez spółek, które z nich wypadły. Prawdziwy wynik byłby wyraźnie niższy: nawet wszystkie te spółki kupione po równo dały 17 %. W latach 2007–2009 spadek wyniósł ok. 67 %. Przy małym obrocie trudno kupić i sprzedać po widocznym kursie: używaj zleceń z limitem ceny." : "W teście 2012–2026 lista dała ok. 26 % rocznie przy spadku ok. 26 %, ale zasady dobrano na tej samej historii, a bez 10 najlepszych spółek było 12 %. W latach 2008–2011 spadek wyniósł ok. 45 %."} Zmniejszanie pozycji nie zmieniało wyraźnie zysku ani spadku; pilnuje tylko, żeby wynik nie zależał od jednej spółki. Informacja, nie porada inwestycyjna.</p></section>`;
    }

    // ---------- karta ----------
    const F = { kurs: "var(--tekst)", linia: "var(--s2)", QQQ: "var(--s1)", SPY: "var(--dobry)", WIG: "var(--s1)" };
    const cena = (x) => ok(x) ? num(x, x >= 100 ? 0 : x >= 10 ? 1 : 2) : "–", mies = (d) => `${d.slice(5, 7)}.${d.slice(0, 4)}`;
    const leg = (l) => `<div class="legenda">${l.map(([k, t]) => `<span style="--k:${k}">${t}</span>`).join("")}</div>`;
    const ZAKRESY = { 30: "30 tygodni", 52: "1 rok", 104: "2 lata", 260: "5 lat" };
    let zakres = 52, tlo = true;   // tlo = indeksy na wykresie
    function wykresy(k) {
        // wszystko jako zmiana od pierwszego widocznego tygodnia (jak skala procentowa w TradingView): 1 = 0 %; skala logarytmiczna, więc linia regresji jest prosta
        const q = k.kurs, nazwy = ["QQQ", "SPY", "WIG"].filter((x) => q.indeksy[x]), n = q.x.length, od = Math.max(0, n - zakres), baza = q.c[od], x = q.x.slice(od), pr = (v) => Math.abs(v - 1) < 0.005 ? "0 %" : proc(v - 1);
        const sk = (v) => v && v.slice(od).map((y) => ok(y) ? y / baza : null), rynekN = q.indeksy.WIG ? "WIG" : "SPY";
        const indeks = (v) => { const w = v.slice(od), b = w.find(ok); return w.map((y) => ok(y) && b ? y / b : null); };
        const ost = (v) => v.filter(ok).slice(-1)[0], kurs = sk(q.c), war = (v) => cena(v * baza), slupki = x.length <= 104;
        const xTicks = [0, 1, 2, 3, 4, 5].map((i) => Math.round(i * (x.length - 1) / 5)), rys = (o) => WY.linia(Object.assign({ szer: 1180, prawy: 118, x, xfmt: mies, fmt: pr, kolorPodpisow: true, log: true, xTicks }, o));
        const ind = tlo ? nazwy.map((t) => [t, q.indeksy[t]]).filter(([, v]) => v.some(ok)).map(([t, v]) => { const w = indeks(v); return { v: w, kolor: F[t], nazwa: t, szer: 1.5, etykieta: `${t} ${pr(ost(w))}` }; }) : [];
        const kanal = q.linia && [-2, 2].map((m) => sk(q.linia.map((v) => ok(v) ? v * Math.exp(m * k.s) : null)));
        const w1 = q.linia ? rys({ tytul: "Kurs, linia regresji z 30 tygodni i kanał", wys: 440, pasmo: { dol: kanal[0], gora: kanal[1] }, ohlc: slupki ? { o: sk(q.o || q.c), h: sk(q.h), l: sk(q.l), c: kurs } : null,
            serie: [...ind, { v: sk(q.linia), kolor: F.linia, nazwa: "Linia", szer: 3.5, koniec: false, fmt: war }, { v: kurs, kolor: F.kurs, nazwa: "Kurs", szer: slupki ? 1.8 : 1.6, fmt: (v) => `${war(v)} (${pr(v)})`, etykieta: `${k.t} ${pr(ost(kurs))}` }] })
            + leg([[F.kurs, slupki ? "kurs (linia: zamknięcia, kreski: zakres tygodnia)" : "kurs"], [F.linia, "linia regresji"], ["color-mix(in srgb, var(--s2) 35%, transparent)", "kanał: tu mieści się ok. 95 % tygodni"], ...ind.map((s) => [s.kolor, s.nazwa])]) : '<p class="mut">Za mało notowań na linię z 30 tygodni.</p>';
        // siła wobec rynku: kurs ÷ indeks, 0 % = tak samo jak rynek
        const wzg = kurs.map((v, i) => { const y = q.indeksy[rynekN] && q.indeksy[rynekN][od + i]; return ok(v) && ok(y) ? v / y : null; }), b0 = wzg.find(ok), sila = wzg.map((v) => ok(v) ? v / b0 : null);
        const w2 = b0 ? `<h3>Siła wobec rynku (${rynekN})</h3><p class="mut male">Linia w górę = spółka rośnie szybciej niż ${rynekN}. Linia w dół = rynek jest lepszy.</p>` + rys({ tytul: `Siła wobec ${rynekN}`, wys: 190, poziomy: [{ v: 1, nazwa: "" }], serie: [{ v: sila, kolor: F.QQQ, nazwa: `Wobec ${rynekN}`, szer: 2.2, etykieta: pr(ost(sila)) }] }) : "";
        const odch = q.linia ? Math.log(1 + k.z) / k.s : 0, gdzie = odch > 2 ? "nad kanałem" : odch < -2 ? "pod kanałem" : "w kanale";
        const wsp = (v, t) => { const a = v && v[n - 1], b = v && v[n - 1 - t]; return ok(a) && ok(b) ? a / b - 1 : null; }, r6 = wsp(q.c, 26), i6 = wsp(q.indeksy[rynekN], 26), nad = ok(r6) && ok(i6) ? (1 + r6) / (1 + i6) - 1 : null;
        return `<section id="wykresy"><div class="nag"><h2>Kurs i linia z 30 tygodni</h2><span class="prawo oceny">${Object.entries(ZAKRESY).map(([z, t]) => `<button data-zakres="${z}" aria-pressed="${+z === zakres}">${t}</button>`).join("")}<label><input type="checkbox" id="tlo"${tlo ? " checked" : ""}> ${nazwy.join(" i ")}</label></span></div>
            ${q.linia ? `<div class="liczby"><div><small>Linia na tydzień</small><b class="${kol(k.kt)}">${proc(k.kt, 1)}</b><small>decyduje o miejscu</small></div><div><small>Kurs wobec linii</small><b>${proc(k.z)}</b><small>${gdzie}</small></div><div title="${NERW}"><small>Nerwowość</small><b>${nerw(k.nerw)}</b><small>${k.nerw ? { spokojna: "waha się mniej niż zwykle", "zwykła": "waha się jak zwykle", nerwowa: "waha się mocniej niż zwykle" }[k.nerw.co] : "za krótka historia"}</small></div>${ok(nad) ? `<div><small>Wobec ${rynekN}, 6 miesięcy</small><b class="${kol(nad)}">${proc(nad)}</b><small>${nad < 0 ? "słabsza od rynku" : "silniejsza od rynku"}</small></div>` : ""}</div>` : ""}
            <p class="mut male">Zmiana w procentach od ${esc(x[0])}, dla spółki i indeksów od tego samego tygodnia (z dywidendami).</p>${w1}${w2}
            <p class="mut male">Kanał, nerwowość i siła wobec rynku to tylko podgląd. Kupujesz i sprzedajesz według miejsca na liście.</p></section>`;
    }
    const pole = (n, v, k = "") => v === "–" ? "" : `<div><small>${n}</small><b class="${k}">${v}</b></div>`;
    const url = (u) => /^https?:\/\//.test(u || "") ? u : "";
    function informacje(k) {
        const i = k.info, w = i.waluta || "";
        return `<section><h2>Informacje o spółce</h2>${k.niepelne ? '<p class="blad male">Yahoo nie podało teraz części danych. Kliknij „Odśwież” za kilka minut.</p>' : ""}<div class="liczby">
            ${pole("Kapitalizacja", kwota(i.mc, w))}${pole("Beta (5 lat)", num(k.bt))}${pole("6 miesięcy", proc(k.r6), kol(k.r6))}${pole("Zakres 52 tygodni", `${cena(i.min52)} – ${cena(i.max52)}`)}
            ${pole("C/Z", num(i.pe))}${pole("Prognozowane C/Z", num(i.fpe))}${pole("Cena / przychody", num(i.ps))}${pole("Następny raport", esc(i.raport || "–"))}
            ${pole("Przychody r/r", proc(i.wzrost_przych), kol(i.wzrost_przych))}${pole("Zysk r/r", proc(i.wzrost_zysku), kol(i.wzrost_zysku))}${pole("Marża operacyjna", proc(i.marza_op), kol(i.marza_op))}${pole("ROE", proc(i.roe), kol(i.roe))}
            ${pole("Wolna gotówka (rok)", kwota(i.fcf, w), kol(i.fcf))}${pole("Gotówka", kwota(i.gotowka, w))}${pole("Dług", kwota(i.dlug, w))}</div>
            ${k.lata.length ? `<div class="przew"><table><thead><tr><th>Rok obrotowy do</th>${k.lata.map((r) => `<th class="n">${esc(r[0])}</th>`).join("")}</tr></thead><tbody><tr><td>Przychody</td>${k.lata.map((r) => `<td class="n">${kwota(r[1])}</td>`).join("")}</tr>
            <tr><td>Zysk netto</td>${k.lata.map((r) => `<td class="n ${r[2] < 0 ? "minus" : ""}">${kwota(r[2])}</td>`).join("")}</tr></tbody></table></div>` : ""}
            ${i.opis ? `<details><summary>Czym się zajmuje (po angielsku)</summary><p class="male">${esc(i.opis)}</p></details>` : ""}</section>`;
    }
    const punkty = (t, l) => l.length ? `<h3>${t}</h3><ul>${l.map((e) => `<li>${e.data ? `<b>${esc(e.data)}</b> ` : ""}${esc(e.tekst)}${url(e.zrodlo) ? ` <a href="${esc(url(e.zrodlo))}" target="_blank" rel="noopener noreferrer">źródło</a>` : ""}</li>`).join("")}</ul>` : "";
    function ai(k) {
        const w = k.wpis, a = w.analizy, sr = a.length ? a.reduce((s, x) => s + x.ocena, 0) / a.length : null;
        return `<section><h2>Analiza AI: czy będzie dalej rosła?</h2>
            <div class="liczby">${pole("Ocena AI", sr ? `${num(sr, a.length > 1 ? 1 : 0)} / 5` : "jeszcze brak")}<div><small>Twoja ocena dalszego wzrostu</small><span class="oceny">${[1, 2, 3, 4, 5].map((o) => `<button data-ocena="${o}" aria-pressed="${w.ocena === o}" title="${OCENY[o]}">${o}</button>`).join("")}</span><small>${w.ocena ? OCENY[w.ocena] : "1 = koniec wzrostu, 5 = bardzo dobry potencjał"}</small></div></div>
            <details${a.length ? "" : " open"}><summary>${a.length ? "Dodaj kolejną odpowiedź" : "Zrób analizę"}</summary>
              <p>1. Skopiuj prompt i wklej go do ChatGPT, Claude albo Gemini (z włączonym wyszukiwaniem).</p><textarea id="prompt" readonly aria-label="Prompt">${esc(k.prompt)}</textarea><p><button id="kopiuj" class="glowny">Kopiuj prompt</button> <span id="kop" class="mut"></span></p>
              <p>2. Wklej całą odpowiedź.</p><textarea id="odp" aria-label="Odpowiedź AI" placeholder='{"ticker": "${esc(k.t)}", "ocena_wzrostu": 4, …}'></textarea><p><button id="dodaj" class="glowny">Zapisz analizę</button> <span id="blad" class="blad" role="alert"></span></p></details>
            ${a.slice().reverse().map((x) => `<div class="ai"><div class="nag"><b>${x.ocena} / 5 — ${OCENY[x.ocena]}</b><span class="mut male">${esc(x.model)}, ${esc(x.data)}${x.pewnosc ? `, pewność: ${esc(x.pewnosc.replace("srednia", "średnia"))}` : ""}</span><button class="link male" data-usun="${esc(x.model)}">usuń</button></div>
              <p>${esc(x.podsumowanie)}</p>${punkty("Dlaczego rośnie", x.powody)}${punkty("Co może napędzić dalej", x.naped)}${punkty("Ryzyka", x.ryzyka)}${x.koniec ? `<h3>Wzrost się kończy, jeśli</h3><p>${esc(x.koniec)}</p>` : ""}${punkty("Ważne daty", x.daty)}</div>`).join("")}
            <h3>Twoje notatki</h3><textarea id="notatka" aria-label="Twoje notatki" placeholder="Zapisuje się samo">${esc(w.notatka)}</textarea></section>`;
    }
    function karta(t) {
        const k = dane[t];
        if (!k) return `<section><p class="mut">Pobieram dane ${esc(t)}…</p></section>`;
        if (k.blad) return `<section><h1>${esc(t)}</h1><p class="blad">${esc(k.blad)}</p><button id="ponow">Spróbuj ponownie</button></section>`;
        const m = k.miejsce, i = k.info;
        return `<section><div class="nag"><h1>${esc(i.nazwa)}</h1><span class="mut">${esc(k.t)}${i.sektor ? ` · ${esc(i.sektor)}` : ""}${i.kraj ? ` · ${esc(i.kraj)}` : ""}</span><b>${cena(k.cena)} ${esc(i.waluta || "")}</b>
            <span class="prawo"><label><input type="checkbox" id="mam"${k.wpis.mam ? " checked" : ""}> mam tę spółkę</label>${k.wpis.mam ? `<label>liczba akcji <input type="number" id="szt" min="0" step="any" value="${k.wpis.szt || ""}"></label>` : ""}<button id="odswiez">Odśwież</button></span></div>
            <p>${m ? `${m.m ? `<b>Miejsce ${m.m}</b> na liście ${k.t.endsWith(".WA") ? "GPW" : "USA"}` : `Nie ma jej na liście: <b>${esc(m.opis)}</b>`} ${pill({ ...m, poz: k.poz })}${k.poz && k.poz.szt && m.co === "trzymaj" ? ` ${nadmiar(k.poz)}` : ""}${k.maly_obrot ? ' <span class="minus">Mały obrót: używaj zleceń z limitem ceny.</span>' : ""}` : '<span class="mut">Pobierz listę, żeby zobaczyć miejsce tej spółki.</span>'}</p>
            <p class="mut male">Dane z ${esc(k.pobrano)}.${k.stare ? ' <span class="blad">Brak połączenia, pokazuję ostatnio zapisane.</span>' : ""}${url(i.www) ? ` <a href="${esc(url(i.www))}" target="_blank" rel="noopener noreferrer">strona spółki</a>` : ""}</p></section>${wykresy(k)}${informacje(k)}${ai(k)}`;
    }

    // ---------- widok ----------
    function rysuj() {
        $("karty").innerHTML = [["", "Lista"], ...otwarte.map((t) => [t, t])].map(([t, n]) => `<span class="${t === widok ? "akt" : ""}"><button data-widok="${esc(t)}"${t === widok ? ' aria-current="page"' : ""}>${esc(n)}</button>${t ? `<button class="x" data-zamknij="${esc(t)}" aria-label="Zamknij ${esc(t)}">✕</button>` : ""}</span>`).join("");
        const z = stan && stan.zadanie;
        $("pobierz").disabled = !!(z && z.trwa);
        $("zad").hidden = !(z && (z.trwa || z.blad));
        if (z && z.trwa) $("zad").innerHTML = `<progress max="1" value="${z.postep}"></progress> <span class="mut">${esc(z.log)}</span>`;
        else if (z && z.blad) $("zad").innerHTML = `<span class="blad">Nie udało się pobrać listy ${esc(z.rynek)}: ${esc(z.blad)}</span>`;
        $("tresc").innerHTML = widok ? karta(widok) : lista();
    }
    async function odswiezStan(tylkoPasek) {
        try { const r = rynek, s = await api("stan?rynek=" + r); if (r !== rynek) return; stan = s; } catch (e) { $("tresc").innerHTML = `<section><p class="blad">${esc(e.message)}</p></section>`; return; }
        if (tylkoPasek && widok) { const t = $("tresc"), n = document.createDocumentFragment(); while (t.firstChild) n.append(t.firstChild); rysuj(); t.replaceChildren(n); } else rysuj();   // nie kasuj wpisywanego tekstu na karcie
        if (stan.zadanie.trwa) setTimeout(() => odswiezStan(true), 700);
    }
    async function wczytaj(t, odswiez) {
        try {
            const k = await api(`karta?t=${encodeURIComponent(t)}${odswiez ? "&odswiez=1" : ""}`);
            if (k.t !== t) { otwarte = [...new Set(otwarte.map((x) => x === t ? k.t : x))]; if (widok === t) widok = k.t; }   // np. ALE → ALE.WA
            dane[k.t] = k;
        } catch (e) { dane[t] = { blad: e.message }; }
        if (widok === t || dane[widok]) rysuj();
    }
    function otworz(t) {
        t = t.trim().toUpperCase();
        if (!t) return;
        if (!otwarte.includes(t)) otwarte.push(t);
        widok = t; $("pod").hidden = true; $("q").value = "";
        rysuj(); scrollTo(0, 0);
        if (!dane[t] || dane[t].blad) { delete dane[t]; rysuj(); wczytaj(t); }
    }
    const zapisz = async (sciezka, cialo) => { const t = widok; dane[t].wpis = await api(sciezka, Object.assign({ t }, cialo)); };

    document.addEventListener("click", async (e) => {
        const b = e.target.closest("button"), tr = e.target.closest("tr[data-t]"), d = b ? b.dataset : {};
        if (!e.target.closest("#szukaj")) $("pod").hidden = true;
        if (tr) return otworz(tr.dataset.t);
        if (!b) return;
        if (d.widok != null) { widok = d.widok; if (!widok) await odswiezStan(); else rysuj(); }
        else if (d.rynek) { rynek = d.rynek; await odswiezStan(); }
        else if (d.zamknij) { otwarte = otwarte.filter((t) => t !== d.zamknij); delete dane[d.zamknij]; if (widok === d.zamknij) widok = ""; await odswiezStan(); }
        else if (d.podp) otworz(d.podp);
        else if (b.id === "pobierz") { await api("pobierz", { rynek }); odswiezStan(true); }
        else if (b.id === "ponow" || b.id === "odswiez") { const t = widok; b.disabled = true; b.textContent = "Pobieram…"; wczytaj(t, true); }
        else if (b.id === "kopiuj") { const t = $("prompt"); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand("copy"); } $("kop").textContent = "Skopiowano."; }
        else if (b.id === "dodaj") { try { await zapisz("analiza", { tekst: $("odp").value }); rysuj(); } catch (x) { $("blad").textContent = x.message; } }
        else if (d.usun) { if (confirm(`Usunąć analizę modelu ${d.usun}?`)) { await zapisz("analiza/usun", { model: d.usun }); rysuj(); } }
        else if (d.zakres) { zakres = +d.zakres; $("wykresy").outerHTML = wykresy(dane[widok]); }
        else if (d.ocena) { await zapisz("zapisz", { ocena: dane[widok].wpis.ocena === +d.ocena ? null : +d.ocena }); const o = $("odp").value; rysuj(); $("odp").value = o; }
    });
    let zwN = 0;
    document.addEventListener("input", (e) => {
        if (e.target.id === "notatka") { const t = widok, v = e.target.value; dane[t].wpis.notatka = v; clearTimeout(zwN); zwN = setTimeout(() => api("zapisz", { t, notatka: v }), 500); }
        if (e.target.id === "q") {
            const q = e.target.value.trim(), nr = ++nrSzuk;
            if (q.length < 2) { $("pod").hidden = true; return; }
            setTimeout(async () => {
                if (nr !== nrSzuk) return;
                const l = await api("szukaj?q=" + encodeURIComponent(q)).catch(() => []);
                if (nr !== nrSzuk || !$("q").value) return;
                $("pod").innerHTML = l.map((x) => `<button type="button" data-podp="${esc(x.t)}"><b>${esc(x.t)}</b> ${esc(x.n)} <span class="mut male">${esc(x.g)}</span></button>`).join(""); $("pod").hidden = !l.length;
            }, 300);
        }
    });
    document.addEventListener("change", async (e) => {
        if (e.target.id === "tlo") { tlo = e.target.checked; $("wykresy").outerHTML = wykresy(dane[widok]); }
        if (e.target.id !== "mam" && e.target.id !== "szt") return;
        const t = widok, k = dane[t]; await zapisz("zapisz", e.target.id === "szt" ? { szt: +e.target.value || null } : { mam: e.target.checked, nazwa: k.info.nazwa, mc: k.info.mc });
        const o = $("odp").value, n = await api("karta?t=" + encodeURIComponent(t)); dane[t] = n; if (widok === t) { rysuj(); $("odp").value = o; }
    });
    $("szukaj").addEventListener("submit", (e) => { e.preventDefault(); nrSzuk++; otworz($("q").value); });
    setInterval(() => api("stan").catch(() => {}), 30000);   // znak życia dla trybu przeglądarki
    odswiezStan();
})();
