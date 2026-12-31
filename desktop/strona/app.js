/* Momentum: listy 10 spółek (USA, GPW i „na lata”), karty spółek (zakładki), wykres linii z 30 tygodni i analiza AI. Rachunki robi Python, tu tylko widok. */
"use strict";
(() => {
    const $ = (id) => document.getElementById(id), ok = (x) => typeof x === "number" && Number.isFinite(x);
    const esc = (x) => String(x == null ? "" : x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const num = (x, k = 1) => ok(x) ? x.toFixed(k).replace(".", ",") : "–";
    const proc = (x, k = 0) => !ok(x) ? "–" : +(Math.abs(x) * 100).toFixed(k) === 0 ? "0 %" : `${x < 0 ? "−" : "+"}${num(Math.abs(x) * 100, k)} %`;
    const zl = (x) => num(x, 0).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
    const kwota = (x, w = "") => !ok(x) ? "–" : (Math.abs(x) >= 1e9 ? num(x / 1e9, Math.abs(x) >= 1e11 ? 0 : 1) + " mld" : Math.abs(x) >= 1e6 ? num(x / 1e6, 0) + " mln" : num(x, 0)) + (w ? " " + w : "");
    const kol = (x) => ok(x) ? (x < 0 ? "minus" : "plus") : "";
    const OCENY = { 1: "wzrost raczej się skończył", 2: "słaby potencjał", 3: "trudno powiedzieć", 4: "dobry potencjał", 5: "bardzo dobry potencjał" };
    const TOKEN = new URLSearchParams(location.hash.slice(1)).get("t") || "";
    let stan = null, otwarte = [], widok = "", dane = {}, nrSzuk = 0, rynek = "USA";
    const PF = "#portfel";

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
    const wyborListy = () => `<p class="oceny" role="group" aria-label="Lista">${[["USA", "USA"], ["GPW", "GPW"], ["LATA", "Na lata (USA)"]].map(([r, n]) => `<button data-rynek="${r}" aria-pressed="${r === rynek}">${n}</button>`).join("")}</p>`;
    const miesM = (m) => `${m.slice(5)}.${m.slice(0, 4)}`;
    function listaLata() {
        if (!stan.data) return `${wyborListy()}<section><h1>Nie ma jeszcze listy „na lata”</h1><p>Kliknij „Pobierz listę”. Program bierze 100 największych spółek z USA i całą historię ich kursów. Trwa to zwykle poniżej minuty, wystarczy co 3 miesiące.</p></section>`;
        const w1 = (w) => `<tr data-t="${esc(w.t)}"><td><b>${w.m || "–"}</b></td><td><button class="link">${esc(w.n)}</button><small>${esc(w.t)}${w.s ? " · " + esc(w.s) : ""}</small></td><td>${w.mini ? WY.miniLinia(w.mini.c, w.mini.l) : ""}</td><td class="n">${proc(w.rok)}</td><td class="n">${num(w.czas * 100, 0)} % czasu</td><td class="n"><b>${num(w.pkt)}</b></td><td class="n ${kol(w.odl)}">${proc(w.odl)}</td><td>${w.co === "nie" ? '<span class="pill">rezerwa</span>' : pill(w)}</td><td>${w.ocena ? `<b>${w.ocena} / 5</b>` : '<span class="mut">–</span>'}</td></tr>`;
        const tab = (r) => `<div class="przew"><table><thead><tr><th>#</th><th>Spółka</th><th>10 lat</th><th class="n" title="O ile rocznie rośnie prosta regresji z 10 lat">Prosta rośnie na rok</th><th class="n" title="Ile miesięcy z ostatnich 10 lat kurs był w kanale">W kanale</th><th class="n" title="Wzrost prostej na rok × czas w kanale">Punkty</th><th class="n" title="Kurs wobec prostej regresji z 10 lat">Dziś od prostej</th><th>Co zrobić</th><th>Dalszy wzrost</th></tr></thead><tbody>${r.map((w, i) => (i && w.m > 10 && r[i - 1].m <= 10 ? '<tr class="przedzial"><td colspan="9">Miejsca 11–30: rezerwa</td></tr>' : "") + w1(w)).join("")}</tbody></table></div>`;
        const sprz = stan.rows.filter((w) => w.co === "sprzedaj" && !w.m);
        return `${wyborListy()}<section><h1>Spółki, które rosną swoim tempem</h1><p class="mut male">100 największych spółek z USA. Kurs był w swoim kanale ponad 80 % czasu z ostatnich 10 lat i jest w nim dziś. Punkty = wzrost prostej na rok × czas w kanale. Warunki spełnia ${stan.spelnia} z ${stan.ile} spółek. Pobrano ${esc(stan.data)}, dane do końca ${esc(miesM(stan.mies))}.</p>
            ${tab(stan.rows.filter((w) => w.m))}${sprz.length ? `<h2 style="margin-top:16px">Twoje spółki do sprzedaży (poza pierwszą 30)</h2>${tab(sprz)}` : ""}</section>
            <section><h2>Zasady (sprawdzaj co 3 miesiące)</h2><ol><li><b>Kup</b> 10 pierwszych, każdą za tyle samo, i ustaw je w portfelu jako „na lata”.</li><li><b>Co 3 miesiące</b> sprzedaj spółki, które wypadły z pierwszej 10, i kup za nie nowe z listy.</li><li><b>Między przeglądami nic nie rób.</b> Spółek, które zostają, nie musisz wyrównywać.</li></ol>
            <p class="male"><b>Kanał:</b> prosta regresji z 10 lat (młodsza spółka: tyle lat, ile ma, co najmniej 3) ± 2 × odchylenie standardowe samej prostej z 36 miesięcy. Szybsza spółka ma szerszy kanał, ale skoki kursu go nie poszerzają. Kto skacze, ten z niego wypada.</p>
            <p class="mut male">W teście 2012–2026 dało to 21,7 % rocznie przy spadku 50 %; S&amp;P 500 14,2 % i 24 %. Po podatku 19,1 % wobec 12,9 %. Bez Broadcoma i Nvidii 16,8 %. Zasadę wybrano po obejrzeniu wielu wersji, więc licz na mniej. W 2022 roku lista straciła 41 %, a indeks 18 %. Zagranicznych spółek notowanych jako ADR (np. TSMC) test nie obejmował. Informacja, nie porada inwestycyjna.</p></section>`;
    }
    function lista() {
        if (!stan) return "";
        if (stan.r === "LATA") return listaLata();
        const gpw = rynek === "GPW", przel = wyborListy();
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

    // ---------- portfel ----------
    const L10 = 520, CALA = 9999, DLUGA = { [L10]: "10", [CALA]: "cala" }, NAZWA_Z = { 30: "30 tygodni", 52: "1 rok", 104: "2 lata", 260: "5 lat", [L10]: "10 lat", [CALA]: "cała historia" }, SKROT_Z = { 30: "30 t.", 52: "1 r.", 104: "2 l.", 260: "5 l." };
    const UKLAD = { "góra": "wszystkie linie rosną", "dół": "wszystkie linie opadają", "krótka góra": "krótka rośnie, dłuższe niezgodne", "krótka dół": "krótka opada, dłuższe niezgodne" };
    const strzalki = (l) => `<span class="strz">${(l || []).map((x) => `<span title="${NAZWA_Z[x.w]}: ${proc(x.kat, 1)} na tydzień">${SKROT_Z[x.w]} <b class="${x.kat > 0 ? "plus" : "minus"}">${x.kat > 0 ? "▲" : "▼"}</b></span>`).join("")}</span>`;
    const CO_WL = { dobrze: ["trzymaj", "warto trzymać"], uwaga: ["zmniejsz", "obserwuj"], slabo: ["sprzedaj", "słabnie"], brak: ["", "brak oceny"] };
    const pillWl = (s) => `<span class="pill ${CO_WL[s.co][0]}">${CO_WL[s.co][1]}</span>`;
    const procent = (a) => ok(a) ? `${a} %` : "–";
    const wzrost = (p) => p && (ok(p.przych1) || ok(p.zysk1) || ok(p.zysk0)) ? [ok(p.przych1) ? `przychody ${proc(p.przych1)}` : "", ok(p.zysk1) ? `zysk ${proc(p.zysk1)}` : ok(p.zysk0) ? `zysk ${proc(p.zysk0)} (ten rok)` : ""].filter(Boolean).join("<br>") : '<span class="mut">–</span>';
    let pf = null, pfBlad = "", pfCzeka = false;
    function wierszPf(w) {
        const st = w.gr === "lista" ? (w.m ? `${pill({ ...w.m, poz: w.poz })}<small>${w.poz && w.poz.szt && w.m.co === "trzymaj" ? `${num(w.poz.u * 100, 0)} % spółek z listy, limit ${num(w.poz.limit * 100, 0)} %: sprzedaj ok. ${ile(w.poz)}` : esc(w.m.opis)}</small>` : '<small>Pobierz listę, żeby ocenić.</small>') : w.stan ? `${pillWl(w.stan)}<small>${esc(w.stan.opis)}</small>` : '<small class="minus">brak notowań</small>';
        return `<tr data-t="${esc(w.t)}"><td><button class="link">${esc(w.n)}</button><small>${esc(w.t)}</small>${w.gr === "etf" ? "<small>ETF</small>" : `<select data-pf="grupa" aria-label="Zasady dla ${esc(w.t)}"><option value="wlasna"${w.gr === "wlasna" ? " selected" : ""}>własna</option><option value="lista"${w.gr === "lista" ? " selected" : ""}>według listy</option><option value="lata"${w.gr === "lata" ? " selected" : ""}>na lata</option></select>`}</td>
            <td><input type="number" data-pf="szt" min="0" step="any" value="${w.szt || ""}" aria-label="Liczba sztuk ${esc(w.t)}"></td><td><input type="number" data-pf="koszt" min="0" step="any" value="${w.koszt || ""}" aria-label="Cena zakupu ${esc(w.t)}" placeholder="opcjonalnie"></td>
            <td class="n"><b>${ok(w.wart) ? zl(w.wart) : "–"}</b><small>${cena(w.cena)} ${esc(w.waluta || "")}</small></td><td class="n ${kol(w.zysk)}">${proc(w.zysk)}</td>
            <td class="n"><b>${ok(w.u) ? `${num(w.u * 100, 0)} %` : "–"}</b><span class="pasek"><i style="width:${ok(w.u) ? Math.round(w.u * 100) : 0}%"></i></span>${w.duza ? `<small class="minus">dużo (ponad ${num(w.duza * 100, 0)} %)</small>` : ""}</td>
            <td>${w.mini ? WY.miniLinia(w.mini.c, w.mini.l) : ""}${strzalki(w.linie)}</td><td>${w.szansa ? `<b>${procent(w.szansa.m12 ?? w.szansa.zw12)}</b><small>zwykle ${procent(w.szansa.zw12)}</small>` : "–"}</td><td><small class="ciem">${wzrost(w.prognozy)}</small></td><td>${st}</td><td><button data-usunpf="${esc(w.t)}" class="x" aria-label="Usuń ${esc(w.t)} z portfela">✕</button></td></tr>`;
    }
    function portfel() {
        const form = `<form id="nowa" autocomplete="off"><div class="pole"><label for="nt">Spółka albo ETF</label><input id="nt" type="search" placeholder="nazwa lub ticker, np. VWCE.DE" required><div id="pod2" class="podp" hidden></div></div><div class="pole"><label for="ns">Liczba sztuk</label><input id="ns" type="number" min="0" step="any"></div><div class="pole"><label for="nk">Cena zakupu (opcjonalnie)</label><input id="nk" type="number" min="0" step="any"></div><button class="glowny"${pfCzeka ? " disabled" : ""}>Dodaj</button></form><p id="pfblad" class="blad" role="alert">${esc(pfBlad)}</p>`;
        if (!pf) return `<section><h1>Mój portfel</h1>${form}<p class="mut">Pobieram notowania…</p></section>`;
        const udz = (g) => pf.razem ? pf.rows.filter((w) => w.gr === g).reduce((s, w) => s + (w.wart || 0), 0) / pf.razem : null;
        const zad = pf.rows.map((w) => w.gr === "lista" && w.m && w.m.co === "sprzedaj" ? `<b>Sprzedaj ${esc(w.n)}</b>: kupiona według listy, ${esc(w.m.opis)}` : w.gr === "lista" && w.poz && w.poz.szt ? `<b>Zmniejsz ${esc(w.n)}</b>: sprzedaj ok. ${ile(w.poz)}` : w.gr === "lata" && w.stan && w.stan.co === "slabo" ? `<b>Sprzedaj ${esc(w.n)}</b>: ${esc(w.stan.opis)}` : w.stan && w.stan.co === "slabo" ? `<b>Sprawdź ${esc(w.n)}</b>: ${esc(w.stan.opis)}` : w.duza ? `<b>${esc(w.n)}</b> to ${num(w.u * 100, 0)} % portfela: wynik mocno zależy od jednej spółki` : "").filter(Boolean);
        const bez = pf.rows.filter((w) => !w.szt).map((w) => w.t);
        return `<section><div class="nag"><h1>Mój portfel</h1><span class="prawo"><button id="pfodsw"${pfCzeka ? " disabled" : ""}>${pfCzeka ? "Pobieram…" : "Odśwież"}</button></span></div>${form}
            ${pf.rows.length ? `<div class="liczby"><div><small>Wartość</small><b>${zl(pf.razem)} zł</b></div>${ok(pf.zysk) ? `<div><small>Zysk od zakupu</small><b class="${kol(pf.zysk)}">${pf.zysk < 0 ? "−" : "+"}${zl(Math.abs(pf.zysk))} zł</b><small>bez zmian kursów walut</small></div>` : ""}<div><small>Z listy / na lata / własne / ETF</small><b>${["lista", "lata", "wlasna", "etf"].map((g) => ok(udz(g)) ? num(udz(g) * 100, 0) : "–").join(" / ")} %</b></div></div>
            ${pf.stare ? '<p class="blad male">Części notowań nie udało się pobrać. Pokazuję ostatnie zapisane, spróbuj za kilka minut.</p>' : ""}${bez.length ? `<p class="male">Wpisz liczbę sztuk: <b>${bez.map(esc).join(", ")}</b>. Bez niej udziały są niepełne.</p>` : ""}
            <h2>Na co spojrzeć w tym miesiącu</h2>${zad.length ? `<ul>${zad.map((x) => `<li>${x}</li>`).join("")}</ul>` : '<p class="plus">Nic pilnego.</p>'}
            <div class="przew"><table class="pf"><thead><tr><th>Spółka</th><th>Sztuk</th><th>Cena zakupu</th><th class="n">Wartość, zł</th><th class="n">Zysk</th><th class="n">Udział</th><th>Linie</th><th title="Jak często kurs był wyżej po 12 miesiącach przy takim układzie linii">Szansa, że za rok wyżej</th><th>Prognoza analityków na przyszły rok</th><th>Ocena</th><th></th></tr></thead><tbody>${pf.rows.map(wierszPf).join("")}</tbody></table></div>
            <p class="mut male">Notowania z ${esc(pf.pobrano || "–")}.</p>` : '<p>Portfel jest pusty. Dodaj pierwszą spółkę albo ETF.</p>'}</section>
            <section><h2>Jak to czytać</h2><ul><li><b>Według listy:</b> obowiązują zasady listy, czyli sprzedaż poza pierwszą 30. <b>Własna:</b> miejsce na liście nie ma znaczenia, ocena zależy od linii spółki i porównania z rynkiem. <b>Na lata:</b> trzymasz, dopóki spółka jest w pierwszej 10 listy „na lata”; sprawdzaj co 3 miesiące.</li>
            <li><b>Warto trzymać:</b> linia z 30 tygodni rośnie szybciej niż rynek. <b>Obserwuj:</b> rośnie wolniej niż rynek albo kurs jest wyjątkowo nisko pod linią. <b>Słabnie:</b> linia opada i jest słabsza od rynku. W teście takie spółki wypadały potem średnio słabiej, ale różnica była mała, zwłaszcza w USA. ETF-ów nie testowałem.</li>
            <li><b>Szansa</b> to częstość z przeszłości: ile razy na 100 kurs był wyżej po roku. Układ linii zmienia ją tylko o kilka punktów, więc nie traktuj jej jak prognozy.</li><li><b>Prognoza analityków</b> dotyczy przychodów i zysku na akcję, nie kursu. Często jest zbyt optymistyczna.</li></ul></section>${naTelefon()}`;
    }
    // ---------- plik na telefon: jedna strona bez skryptów (podgląd załącznika na iPhonie ich nie uruchamia) ----------
    let tel = { stan: "", blad: false, trwa: false };
    const naTelefon = () => `<section id="telefon"><h2>Na telefon</h2><p class="mut male">Jeden plik z portfelem i listami USA i GPW, np. na pendrive. Dotykasz spółki i widzisz całą jej kartę. Działa na iPhonie bez internetu.</p>
        <p><button data-tel="1" class="glowny"${tel.trwa ? " disabled" : ""}>Zapisz plik</button> <span class="${tel.blad ? "blad" : ""}" role="status">${esc(tel.stan)}</span></p></section>`;
    const rysTel = () => { const t = $("telefon"); if (t && widok === PF) t.outerHTML = naTelefon(); };
    function doStatycznej(html) {   // z widoku programu zostają tylko treść i wykresy
        const d = document.createElement("div"); d.innerHTML = html;
        d.querySelectorAll(".prawo, button, input, select, textarea, .kursor, .trafienie, form, label").forEach((e) => e.remove());
        d.querySelectorAll("[data-t], [data-linia]").forEach((e) => { e.removeAttribute("data-t"); e.removeAttribute("data-linia"); });
        return d;
    }
    let nrTel = 0;
    function kartaStat(k) {
        const st = zakres, s30 = l30, st0 = tlo, czesc = (z) => { zakres = z; return doStatycznej(wykresy(k)); };
        l30 = tlo = true; WY.waski = true;
        let h = "";
        try {
            // przełącznik zakresów bez skryptów: ukryte pola wyboru + CSS (.zak)
            const zk = [...k.linie.map((l) => l.w), ...[L10, CALA].filter((z) => k.lata_linia && k.lata_linia[DLUGA[z]])], nr = ++nrTel, cz = zk.map((z) => { const e = [...czesc(z).firstElementChild.children].slice(1), g = e.findIndex((x) => x.tagName === "H3" && x.textContent.startsWith("Czy rośnie")); return [e.slice(0, g), e.slice(g)].map((x) => x.map((y) => y.outerHTML).join("")); });
            h += zk.length ? `<section><h2>Kurs i linia regresji</h2><div class="zak">${zk.map((z, i) => `<input type="radio" name="z${nr}" id="z${nr}_${z}"${i ? "" : " checked"}>`).join("")}<input type="checkbox" class="c30" id="c${nr}_a"><input type="checkbox" class="cind" id="c${nr}_b" checked><div class="prz">${zk.map((z) => `<label for="z${nr}_${z}">${z === 30 ? "30 tyg." : z === CALA ? "cała" : NAZWA_Z[z]}</label>`).join("")}</div><div class="prz prz2"><label for="c${nr}_a">linia 30 tygodni</label><label for="c${nr}_b">${Object.keys(k.kurs.indeksy).reverse().join(" i ")}</label></div>${cz.map((c) => `<div class="w">${c[0]}</div>`).join("")}</div>${cz[0][1]}</section>` : czesc(30).innerHTML;
        } finally { zakres = st; l30 = s30; tlo = st0; WY.waski = false; }
        const i = doStatycznej(podsumowanie(k) + wskazniki(k) + informacje(k)), w = k.wpis;
        const an = doStatycznej(ai(k)); an.querySelectorAll("section > details, section > .liczby, section > h3, section > h2").forEach((e) => e.remove());
        return h + i.innerHTML + (w.analizy.length || w.notatka || w.ocena ? `<section><h2>Analiza AI i notatki</h2>${w.ocena ? `<p>Twoja ocena: <b>${w.ocena} / 5</b></p>` : ""}${an.innerHTML}${w.notatka ? `<h3>Notatki</h3><p style="white-space:pre-wrap">${esc(w.notatka)}</p>` : ""}</section>` : "");
    }
    async function zrobStrone() {
        const postep = (t) => { tel = { stan: t, trwa: true }; rysTel(); }, brak = [];
        postep("Zbieram portfel…"); pf = await api("portfel");
        const listy = []; for (const r of ["USA", "GPW", "LATA"]) listy.push([r, await api("stan?rynek=" + r)]);
        // karty wszystkich spółek z portfela i obu list; po 3 naraz, żeby Yahoo i Finviz nie odcięły programu (świeże karty są z dysku)
        const kolejka = [...new Set([...pf.rows, ...listy.flatMap((l) => l[1].rows)].map((w) => w.t))], ile = kolejka.length, karty = {};
        const pracuj = async () => {
            while (kolejka.length) {
                const t = kolejka.shift();
                for (let i = 0; i < 2 && !karty[t]; i++) try { karty[t] = await api("karta?t=" + encodeURIComponent(t)); } catch { await new Promise((f) => setTimeout(f, 1500)); }
                if (!karty[t]) brak.push(t);
                postep(`Karty spółek: ${Object.keys(karty).length + brak.length} z ${ile} (pierwszy raz trwa to kilka minut)`);
            }
        };
        postep(`Karty spółek: 0 z ${ile}`); await Promise.all([pracuj(), pracuj(), pracuj()]);
        const css = await (await fetch("style.css")).text();
        const oc = (w) => { const d = document.createElement("table"); d.innerHTML = wierszPf(w); return d.querySelector(".pill") ? d.querySelector(".pill").outerHTML : ""; };
        // każda spółka = <details>, które po otwarciu zajmuje cały ekran (sam CSS)
        const widokT = (t, naglowek) => `<details class="tel"><summary><span class="wroc">‹ Wróć</span>${naglowek}</summary><div class="ekran">${karty[t] ? kartaStat(karty[t]) : '<p class="blad">Nie udało się pobrać karty tej spółki.</p>'}</div></details>`;
        const poz = pf.rows.map((w) => widokT(w.t, `<b>${esc(w.n)}</b> ${oc(w)}<small>${ok(w.wart) ? `${zl(w.wart)} zł, ${num(w.u * 100, 0)} % portfela` : esc(w.t)}${ok(w.zysk) ? `, zysk <span class="${kol(w.zysk)}">${proc(w.zysk)}</span>` : ""}${w.stan ? `<br>${esc(w.stan.opis)}` : w.m ? `<br>${esc(w.m.opis)}` : ""}</small>${strzalki(w.linie)}`)).join("");
        const lis = listy.map(([r, s]) => `<h2 class="tyt">Lista ${r === "LATA" ? "na lata (USA)" : r}</h2>${s.data ? `<p class="mut male">Pobrano ${esc(s.data)}. ${r === "LATA" ? "Kup z miejsc 1–10 i trzymaj, dopóki są w dziesiątce. Sprawdzaj co 3 miesiące." : "Kup z miejsc 1–10, trzymaj do 30."} Dotknij spółki, żeby zobaczyć całą kartę.</p>${s.rows.map((w, i) => `${w.m > 10 && i && s.rows[i - 1].m <= 10 ? `<p class="mut male">${r === "LATA" ? "Miejsca 11–30: rezerwa" : "Miejsca 11–30: nie kupuj, ale jeśli masz, trzymaj"}</p>` : ""}${widokT(w.t, `<span class="wt"><b>${w.m || "–"}</b><span><b>${esc(w.n)}</b><small>${esc(w.t)}${w.nerw ? ` · ${nerw(w.nerw)}` : ""}${w.mam ? " · <b>masz</b>" : ""}${w.co === "sprzedaj" ? ' · <b class="minus">sprzedaj</b>' : ""}</small></span><span class="n">${r === "LATA" ? `<b>${num(w.pkt)}</b><small>pkt</small>` : `<b>${proc(w.kt, 1)}</b>${ruch(w)}`}</span></span>`)}`).join("")}` : '<p class="mut">Lista nie jest pobrana.</p>'}`).join("");
        const g = doStatycznej(portfel()), gora = [...g.querySelector("section").children].filter((e) => !e.matches(".nag, .przew, #pfblad, h2 ~ .mut")).map((e) => e.outerHTML).join("");
        const kiedy = new Date().toLocaleString("pl-PL", { dateStyle: "long", timeStyle: "short" });
        return { brak, html: `<!doctype html>\n<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Momentum, ${esc(kiedy)}</title><style>${css}
main { padding: 12px; max-width: 760px; } details.tel { background: var(--karta); border: 1px solid var(--linia); border-radius: 12px; margin: 0 0 8px; } details.tel > summary { list-style: none; padding: 11px 14px; font-size: 16px; -webkit-tap-highlight-color: transparent; } details.tel > summary::-webkit-details-marker { display: none; }
details.tel > summary small { display: block; color: var(--tekst2); margin: 2px 0; } details.tel > summary small.plus { color: var(--dobry); } details.tel > summary small.minus { color: var(--zly); } .wroc { display: none; } .wt { display: grid; grid-template-columns: 26px 1fr auto; gap: 8px; align-items: center; } .tyt { margin: 22px 0 4px; font-size: 20px; }
details.tel[open] { position: fixed; inset: 0; z-index: 9; margin: 0; border: 0; border-radius: 0; background: var(--tlo); overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; } details.tel[open] > summary { position: sticky; top: 0; z-index: 2; background: var(--karta); border-bottom: 1px solid var(--linia); padding-top: max(11px, env(safe-area-inset-top)); } details.tel[open] .wroc { display: block; color: var(--akcent); font-weight: 600; margin-bottom: 4px; }
.zak > input { position: absolute; opacity: 0; pointer-events: none; } .prz { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; margin: 8px 0; } .prz label { text-align: center; padding: 9px 1px; font-size: 13px; border: 1px solid var(--linia); border-radius: 8px; } .zak > .w { display: none; } .zak > .c30:not(:checked) ~ .w .k-l30, .zak > .cind:not(:checked) ~ .w .k-ind, .zak > input:nth-of-type(1):checked ~ .prz2 label:first-child { display: none; } .prz2 label::before { content: "☐ "; } .zak > .c30:checked ~ .prz2 label:nth-of-type(1)::before, .zak > .cind:checked ~ .prz2 label:nth-of-type(2)::before { content: "☑ "; }
${[1, 2, 3, 4, 5, 6].map((i) => `.zak > input:nth-of-type(${i}):checked ~ .w:nth-of-type(${i + 2}) { display: block; } .zak > input:nth-of-type(${i}):checked ~ .prz:not(.prz2) label:nth-of-type(${i}) { background: var(--akcent); border-color: var(--akcent); color: var(--karta); font-weight: 600; }`).join("\n")}
.ekran th, .ekran td { padding: 6px 4px; font-size: 13px; } .ekran { padding: 12px 12px 40px; max-width: 760px; margin: 0 auto; } .strz { display: inline-flex; }</style></head><body><main><section><h1>Mój portfel</h1><p class="mut male">Stan z ${esc(kiedy)}</p>${pf.rows.length ? gora : "<p>Portfel jest pusty.</p>"}</section>${poz}${lis}<p class="mut male">Informacja, nie porada inwestycyjna.</p></main></body></html>` };
    }
    async function eksport() {
        try {
            const s = await zrobStrone();
            tel = { stan: "Zapisuję…", trwa: true }; rysTel();
            const o = await api("eksport", { html: s.html });
            tel = { stan: `Plik: ${o.plik}${s.brak.length ? `. Nie udało się pobrać kart: ${s.brak.join(", ")}` : ""}` };
        } catch (e) { tel = { stan: e.message, blad: true }; }
        rysTel();
    }
    async function wczytajPf(odswiez) {
        pfCzeka = true; if (widok === PF) rysuj();
        try { pf = await api("portfel" + (odswiez ? "?odswiez=1" : "")); pfBlad = ""; } catch (e) { pfBlad = e.message; pf = pf || { rows: [] }; }
        pfCzeka = false; if (widok === PF) rysuj();
    }

    // ---------- karta ----------
    const F = { kurs: "var(--tekst)", linia: "var(--s2)", l30: "#8b6fd6", QQQ: "var(--s1)", SPY: "var(--dobry)", WIG: "var(--s1)" };
    const cena = (x) => ok(x) ? num(x, x >= 100 ? 0 : x >= 10 ? 1 : 2) : "–", mies = (d) => `${d.slice(5, 7)}.${d.slice(0, 4)}`;
    const leg = (l) => `<div class="legenda">${l.map(([k, t, c]) => `<span${c ? ` class="${c}"` : ""} style="--k:${k}">${t}</span>`).join("")}</div>`;
    let zakres = 30, tlo = true, l30 = false;   // l30 = dodatkowo linia z 30 tygodni przy dłuższych zakresach
    const przyciskiZ = (k) => Object.entries(NAZWA_Z).filter(([z]) => !DLUGA[z] || (k.lata_linia && k.lata_linia[DLUGA[z]])).map(([z, t]) => `<button data-zakres="${z}" aria-pressed="${+z === zakres}">${t}</button>`).join("");
    // te same kafelki i ten sam kanał w każdym zakresie: prosta ± 2 × odchylenie standardowe samej prostej z 30 % zakresu (10 lat: 36 miesięcy)
    const opisK = (l, co) => `kanał: prosta ± 2 × odchylenie prostej z ${l.km} ${co}`;
    const kafel = (n, v, o, kl) => `<div><small>${n}</small><b class="${kl || ""}">${v}</b>${o ? `<small>${o}</small>` : ""}</div>`;
    const kafle = (l, tytul, ile, op, prog) => kafel(tytul, ile, op, kol(l.rok != null ? l.rok : l.kat)) + kafel("Czas w kanale", `${num(l.czas * 100, 0)} %`, prog, l.czas > 0.8 ? "plus" : "minus")
        + kafel("Dziś od prostej", proc(l.odl), Math.abs(Math.log(1 + l.odl)) <= l.kanal ? "w kanale" : l.odl > 0 ? "nad kanałem" : "pod kanałem") + kafel("Szerokość kanału", `${proc(Math.exp(-l.kanal) - 1)} / ${proc(Math.exp(l.kanal) - 1)}`, l.kanal < 0.02 ? "prosta prawie płaska, brak trendu" : "dół / góra");
    function wykresDlugi(k) {   // miesięczne zamknięcia; kanał = prosta ± 2 × odchylenie standardowe samej prostej z 36 miesięcy
        const l = k.lata_linia[DLUGA[zakres]], c = k.lata_linia.c, d0 = c.findIndex(ok), n = zakres === L10 ? Math.max(d0, c.length - 121) : d0, v = c.slice(n), m0 = +k.lata_linia.od.slice(0, 4) * 12 + +k.lata_linia.od.slice(5) - 1 + n, x = v.map((_, i) => `${Math.floor((m0 + i) / 12)}-${String((m0 + i) % 12 + 1).padStart(2, "0")}`);
        const b = Math.log(l.v1 / l.v0) / (v.length - 1), pas = (m) => v.map((_, i) => l.v0 * Math.exp(b * i + m * l.kanal)), co = v.length > 360 ? 10 : v.length > 150 ? 5 : 2, w = k.info.waluta || "", ost = v[v.length - 1];
        const xt = v.map((_, i) => i).filter((i) => x[i].endsWith("-01") && +x[i].slice(0, 4) % co === 0 && i > v.length * 0.05 && i < v.length * 0.94);
        return `<section id="wykresy"><div class="nag"><h2>Kurs i linia regresji</h2><span class="prawo oceny">${przyciskiZ(k)}</span></div>
            <div class="liczby">${kafle(l, "Prosta rośnie na rok", proc(l.rok), `${proc(Math.pow(1 + l.rok, 1 / 12) - 1, 2)} na miesiąc`, zakres === L10 ? "na listę „na lata”: ponad 80 %" : "")}${kafel("Kurs bez najlepszego roku", proc(l.bez), "rocznie", kol(l.bez))}</div>
            <p class="mut male">Kurs na koniec miesiąca, ${miesM(x[0])} – ${miesM(x[x.length - 1])}, z dywidendami i splitami, skala logarytmiczna.</p>
            ${WY.linia({ szer: 1180, prawy: 118, wys: 460, kolorPodpisow: true, log: true, tytul: `Kurs, prosta regresji i kanał: ${NAZWA_Z[zakres]}`, x, xfmt: (q) => q.slice(0, 4), xTicks: [0, ...xt, v.length - 1], fmt: cena, pasmo: { dol: pas(-1), gora: pas(1) },
                serie: [{ v: pas(0), kolor: F.linia, nazwa: "Prosta", szer: 3.5, etykieta: `prosta ${cena(l.v1)}` }, { v, kolor: F.kurs, nazwa: "Kurs", szer: 1.6, etykieta: `${k.t} ${cena(ost)} ${w}` }] })}
            ${leg([[F.kurs, "kurs"], [F.linia, `prosta regresji: ${NAZWA_Z[zakres]}`], ["color-mix(in srgb, var(--s2) 35%, transparent)", opisK(l, "miesięcy")]])}${zgodnosc(k)}</section>`;
    }
    function wykresy(k) {
        if (DLUGA[zakres] && k.lata_linia && k.lata_linia[DLUGA[zakres]]) return wykresDlugi(k);
        // wszystko jako zmiana od pierwszego widocznego tygodnia (jak skala procentowa w TradingView): 1 = 0 %; skala logarytmiczna, więc linia regresji jest prosta
        const q = k.kurs, nazwy = ["QQQ", "SPY", "WIG"].filter((x) => q.indeksy[x]), n = q.x.length, od = Math.max(0, n - zakres), baza = q.c[od], x = q.x.slice(od), pr = (v) => Math.abs(v - 1) < 0.005 ? "0 %" : proc(v - 1);
        const sk = (v) => v && v.slice(od).map((y) => ok(y) ? y / baza : null), rynekN = q.indeksy.WIG ? "WIG" : "SPY";
        const indeks = (v) => { const w = v.slice(od), b = w.find(ok); return w.map((y) => ok(y) && b ? y / b : null); };
        const ost = (v) => v.filter(ok).slice(-1)[0], kurs = sk(q.c), war = (v) => cena(v * baza), slupki = x.length <= 104;
        const xTicks = [0, 1, 2, 3, 4, 5].map((i) => Math.round(i * (x.length - 1) / 5)), rys = (o) => WY.linia(Object.assign({ szer: 1180, prawy: 118, x, xfmt: mies, fmt: pr, kolorPodpisow: true, log: true, xTicks }, o));
        const ind = tlo ? nazwy.map((t) => [t, q.indeksy[t]]).filter(([, v]) => v.some(ok)).map(([t, v]) => { const w = indeks(v); return { v: w, klasa: "k-ind", kolor: F[t], nazwa: t, szer: 1.5, etykieta: `${t} ${pr(ost(w))}` }; }) : [];
        // linia regresji wybranego zakresu (z kanałem)
        const wart = (l, m = 0) => sk(q.x.map((_, i) => i < n - l.n ? null : l.v0 * Math.pow(l.v1 / l.v0, (i - n + l.n) / (l.n - 1)) * Math.exp(m * l.kanal)));
        const kr = l30 && zakres !== 30 && k.linie.find((l) => l.w === 30), gl = k.linie.find((l) => l.w === zakres) || k.linie[k.linie.length - 1];
        const w1 = gl ? rys({ tytul: `Kurs, linia regresji (${NAZWA_Z[gl.w]}) i kanał`, wys: 440, pasmo: { dol: wart(gl, -1), gora: wart(gl, 1) }, ohlc: slupki ? { o: sk(q.o || q.c), h: sk(q.h), l: sk(q.l), c: kurs } : null,
            serie: [...ind, { v: wart(gl), kolor: F.linia, nazwa: `Linia, ${NAZWA_Z[gl.w]}`, szer: 3.5, koniec: false, fmt: war }, ...(kr ? [{ v: wart(kr), klasa: "k-l30", kolor: F.l30, nazwa: "Linia, 30 tygodni", szer: 3, koniec: false, fmt: war }] : []), { v: kurs, kolor: F.kurs, nazwa: "Kurs", szer: slupki ? 1.8 : 1.6, fmt: (v) => `${war(v)} (${pr(v)})`, etykieta: `${k.t} ${pr(ost(kurs))}` }] })
            + leg([[F.kurs, slupki ? "kurs (linia: zamknięcia, kreski: zakres tygodnia)" : "kurs"], [F.linia, `linia regresji: ${NAZWA_Z[gl.w]}`], ...(kr ? [[F.l30, "linia: 30 tygodni", "k-l30"]] : []), ["color-mix(in srgb, var(--s2) 35%, transparent)", opisK(gl, "tygodni")], ...ind.map((s) => [s.kolor, s.nazwa, "k-ind"])]) : '<p class="mut">Za mało notowań na linię z 30 tygodni.</p>';
        // siła wobec rynku: kurs ÷ indeks, 0 % = tak samo jak rynek
        const wzg = kurs.map((v, i) => { const y = q.indeksy[rynekN] && q.indeksy[rynekN][od + i]; return ok(v) && ok(y) ? v / y : null; }), b0 = wzg.find(ok), sila = wzg.map((v) => ok(v) ? v / b0 : null);
        const w2 = b0 ? `<h3>Siła wobec rynku (${rynekN})</h3><p class="mut male">Linia w górę = spółka rośnie szybciej niż ${rynekN}. Linia w dół = rynek jest lepszy.</p>` + rys({ tytul: `Siła wobec ${rynekN}`, wys: 190, poziomy: [{ v: 1, nazwa: "" }], serie: [{ v: sila, kolor: F.QQQ, nazwa: `Wobec ${rynekN}`, szer: 2.2, etykieta: pr(ost(sila)) }] }) : "";
        // kafelki dla linii wybranego zakresu, tak samo jak dla 30 tygodni
        const wsp = (v) => { const a = v && v[n - 1], b = v && gl && v[n - gl.n]; return ok(a) && ok(b) ? a / b - 1 : null; }, rs = wsp(q.c), ri = wsp(q.indeksy[rynekN]), nad = ok(rs) && ok(ri) ? (1 + rs) / (1 + ri) - 1 : null;
        const kafelki = gl ? `<div class="liczby">${kafle({ ...gl, odl: gl.z }, gl.w > 100 ? "Prosta rośnie na miesiąc" : "Prosta rośnie na tydzień", gl.w > 100 ? proc(Math.pow(1 + gl.kat, 52.18 / 12) - 1, 1) : proc(gl.kat, 1), gl.w === 30 ? "decyduje o miejscu na liście z 30 tygodni" : `${proc(gl.razem)} przez cały zakres`)}${ok(nad) ? kafel(`Wobec ${rynekN}`, proc(nad), nad < 0 ? "słabsza od rynku" : "silniejsza od rynku", kol(nad)) : ""}${gl.w === 30 && k.nerw ? kafel("Nerwowość", k.nerw.co, "wahania wobec jej zwykłych ruchów") : ""}</div>` : "";
        return `<section id="wykresy"><div class="nag"><h2>Kurs i linia regresji</h2><span class="prawo oceny">${przyciskiZ(k)}${zakres === 30 ? "" : `<label><input type="checkbox" id="l30"${l30 ? " checked" : ""}> linia 30 tygodni</label>`}<label><input type="checkbox" id="tlo"${tlo ? " checked" : ""}> ${nazwy.join(" i ")}</label></span></div>
            ${kafelki}
            <p class="mut male">Zmiana w procentach od ${esc(x[0])}, dla spółki i indeksów od tego samego tygodnia (z dywidendami).</p>${w1}${w2}
            ${zgodnosc(k)}
            <p class="mut male">Kanał, nerwowość i siła wobec rynku to tylko podgląd. ${k.info.typ === "ETF" || (k.wpis.mam && k.wpis.grupa !== "lista") ? (k.wpis.grupa === "lata" ? "Trzymasz ją na lata: sprzedaż dopiero, gdy wypadnie z pierwszej 10 listy „na lata”." : "To Twoja własna pozycja: zasady listy jej nie dotyczą.") : "Kupujesz i sprzedajesz według miejsca na liście."}</p></section>`;
    }
    function zgodnosc(k) {
        const l = k.linie, s = k.szansa, q = k.lata_linia;
        if (!l.length) return "";
        return `<h3>Czy rośnie zgodnie w każdym zakresie?</h3>${s ? `<p>${s.uklad === "góra" ? "Tak: " : s.uklad === "dół" ? "Zgodnie w dół: " : "Nie: "}<b>${UKLAD[s.uklad]}</b>.</p>` : ""}
            <div class="przew"><table><thead><tr><th>Zakres</th><th>Kierunek</th><th class="n">Tempo na tydzień</th><th class="n">Linia przez cały zakres</th><th class="n">Czas w kanale</th><th class="n">Dziś od prostej</th></tr></thead><tbody>${l.map((x) => `<tr><td>${NAZWA_Z[x.w]}</td><td class="${x.kat > 0 ? "plus" : "minus"}">${x.kat > 0 ? "▲ rośnie" : "▼ opada"}</td><td class="n"><b>${proc(x.kat, x.w > 100 ? 2 : 1)}</b></td><td class="n">${proc(x.razem)}</td><td class="n">${num(x.czas * 100, 0)} %</td><td class="n">${proc(x.z)}</td></tr>`).join("")}${[L10, CALA].filter((z) => q && q[DLUGA[z]]).map((z) => { const o = q[DLUGA[z]]; return `<tr><td>${NAZWA_Z[z]}</td><td class="${kol(o.rok)}">${o.rok > 0 ? "▲ rośnie" : "▼ opada"}</td><td class="n"><b>${proc(Math.pow(1 + o.rok, 1 / 52.18) - 1, 2)}</b></td><td class="n">${proc(o.v1 / o.v0 - 1)}</td><td class="n">${num(o.czas * 100, 0)} %</td><td class="n">${proc(o.odl)}</td></tr>`; }).join("")}</tbody></table></div>`;
    }
    function podsumowanie(k) {
        const s = k.szansa, q = k.rozrzut, z = k.zgoda, sy = k.sygnaly || [], za = sy.filter((x) => x[1]).length, etf = k.info.typ === "ETF", grupa = etf ? "S&amp;P 500 od 1956 r." : k.t.endsWith(".WA") ? "GPW, 2008–2026" : "duże spółki z USA, 2008–2026";
        if (!s && !q) return "";
        const znak = (x) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x)} %`;
        return `<section><h2>Podsumowanie: jak kurs może się zachować przez rok</h2>
            <div class="liczby">${s ? `<div><small>Wyżej niż dziś</small><b>${procent(s.m12 ?? s.zw12)}</b><small>zwykle ${procent(s.zw12)}</small></div>` : ""}${q ? `<div><small>Po drodze spadek o 20 % lub więcej</small><b class="minus">${q.spadek} %</b><small>szansa z historii</small></div><div><small>Zły rok (1 na 10)</small><b class="minus">${znak(q.zle)}</b><small>albo gorzej</small></div><div><small>Środek</small><b>${znak(q.srodek)}</b><small>połowa wyżej, połowa niżej</small></div><div><small>Dobry rok (1 na 10)</small><b class="plus">${znak(q.dobre)}</b><small>albo lepiej</small></div>` : ""}</div>
            <p class="mut male">Tak zachowywały się w przeszłości ${etf ? "szerokie indeksy" : "spółki o podobnych wahaniach"} (${grupa}). To nie jest prognoza dla ${etf ? "tego funduszu" : "tej spółki"}.</p>
            <h3>Co mówią wszystkie okresy i analitycy: ${za} z ${sy.length} za wzrostem</h3><ul class="syg">${sy.map((x) => `<li class="${x[1] ? "plus" : "minus"}">${x[1] ? "✓" : "✗"} <span>${esc(x[0])}</span></li>`).join("")}</ul>
            ${z ? `<p><b>Kurs a prognozy analityków: ${{ tak: "zgodne", wyprzedza: "kurs wyprzedza wyniki", nie: "niezgodne" }[z.co]}.</b> Linia z 1 roku ${proc(z.kurs)}, prognozowany wzrost zysku ${proc(z.zysk)}: ${esc(z.opis)}.</p>` : etf ? "" : '<p class="mut">Brak prognoz albo rocznej historii, więc nie ma czego porównać.</p>'}
            <p class="mut male">Uwaga: w teście na 106 tys. przypadków większa liczba zgodnych sygnałów <b>nie zwiększała</b> trafności. Kierunek na rok prawie nie zależy od układu linii; od wahań spółki zależy głównie to, jak daleko kurs może się ruszyć. Zmianę sentymentu ma ocenić analiza AI poniżej, dostaje wszystkie te dane.</p></section>`;
    }
    const pole = (n, v, k = "") => v === "–" ? "" : `<div><small>${n}</small><b class="${k}">${v}</b></div>`;
    const url = (u) => /^https?:\/\//.test(u || "") ? u : "";
    // progi ze skanera użytkownika; ROIC jak ROE (15 %)
    const WSK = [["przych5", (v) => `Przychody, ${v[1]} ${v[1] < 5 ? "lata" : "lat"} łącznie`, (x) => proc(x), (x, lat) => x > Math.pow(1.5, lat / 5) - 1, (v) => `próg: ponad ${proc(Math.pow(1.5, (v ? v[1] : 5) / 5) - 1)}${v && v[1] < 5 ? " (to samo tempo co +50 % w 5 lat)" : ""}`], ["przych1", (v) => `Przychody r/r, ${v[1] === "rok" ? "ostatni rok" : "12 mies."}`, (x) => proc(x), (x) => x > 0.05, "próg: ponad +5 %"],
        ["zysk1", (v) => `Zysk r/r, ${v[1] === "rok" ? "ostatni rok" : "12 mies."}`, (x) => proc(x), (x) => x > 0.05, "próg: ponad +5 %"], ["roe", () => "ROE", (x) => proc(x), (x) => x > 0.15, "próg: ponad 15 %"], ["roic", () => "ROIC", (x) => proc(x), (x) => x > 0.15, "próg: ponad 15 %"],
        ["de", () => "Dług ÷ kapitał własny", (x) => num(x, 2), (x) => x >= 0 && x < 1, "próg: poniżej 1"], ["fcf", () => "Wolna gotówka, 12 mies.", null, (x) => x > 0, "próg: powyżej 0"], ["peg", () => "PEG (wzrost zysku z 5 lat)", (x) => num(x, 2), (x) => x > 0 && x < 1, "próg: 0–1"]];
    function wskazniki(k) {
        if (k.info.typ === "ETF") return "";
        const w = k.wsk || {}, jest = WSK.filter(([n]) => w[n]), dobre = jest.filter(([n, , , f]) => f(...w[n])).length;
        return `<section><h2>Wskaźniki spółki <span class="mut male">${jest.length ? `spełnia ${dobre} z ${jest.length}` : ""}</span></h2><div class="liczby">${WSK.map(([n, t, fmt, f, prog]) => {
            const v = w[n], d = v && f(...v);
            return `<div><small>${v ? t(v) : t(["", ""]).replace(/, +lat łącznie/, ", 5 lat łącznie")}</small><b class="${v ? (d ? "plus" : "minus") : "mut"}">${v ? (d ? "✓ " : "✗ ") + (fmt ? fmt(v[0]) : kwota(v[0], k.info.waluta || "")) : "brak danych"}</b><small>${typeof prog === "function" ? prog(v) : prog}</small></div>`; }).join("")}</div>
            <p class="mut male">Progi z Twojego skanera. Tylko informacja: w teście te warunki nie poprawiły wyniku listy. ROE i dług bywają mylące u banków i spółek, które skupują dużo własnych akcji.</p></section>`;
    }
    function informacje(k) {
        const i = k.info, w = i.waluta || "";
        return `<section><h2>${i.typ === "ETF" ? "Informacje o funduszu" : "Informacje o spółce"}</h2>${k.niepelne ? '<p class="blad male">Yahoo nie podało teraz części danych. Kliknij „Odśwież” za kilka minut.</p>' : ""}<div class="liczby">
            ${pole("Kapitalizacja", kwota(i.mc, w))}${pole("Beta (5 lat)", num(k.bt))}${pole("6 miesięcy", proc(k.r6), kol(k.r6))}${pole("Zakres 52 tygodni", `${cena(i.min52)} – ${cena(i.max52)}`)}
            ${pole("C/Z", num(i.pe))}${pole("Prognozowane C/Z", num(i.fpe))}${pole("Cena / przychody", num(i.ps))}${pole("Następny raport", esc(i.raport || "–"))}
            ${pole("Przychody, ostatni kwartał r/r", proc(i.wzrost_przych), kol(i.wzrost_przych))}${pole("Zysk, ostatni kwartał r/r", proc(i.wzrost_zysku), kol(i.wzrost_zysku))}${pole("Marża operacyjna", proc(i.marza_op), kol(i.marza_op))}${pole("Gotówka", kwota(i.gotowka, w))}${pole("Dług", kwota(i.dlug, w))}</div>
            ${i.sklad && i.sklad.length ? `<h3>Największe pozycje funduszu</h3><ul>${i.sklad.map((x) => `<li>${esc(x[0])}: ${num(x[1] * 100)} %</li>`).join("")}</ul>` : ""}
            ${k.prognozy ? `<h3>Prognozy analityków <span class="mut male">(${esc(k.prognozy.zrodlo)}${k.prognozy.n ? `, ${k.prognozy.n} analityków` : ""})</span></h3><div class="liczby">${pole("Przychody, ten rok", proc(k.prognozy.przych0), kol(k.prognozy.przych0))}${pole("Przychody, następny rok", proc(k.prognozy.przych1), kol(k.prognozy.przych1))}${pole("Zysk na akcję, ten rok", proc(k.prognozy.zysk0), kol(k.prognozy.zysk0))}${pole("Zysk na akcję, następny rok", proc(k.prognozy.zysk1), kol(k.prognozy.zysk1))}${pole("Zysk na akcję, 5 lat (na rok)", proc(k.prognozy.zysk5), kol(k.prognozy.zysk5))}${pole("Zmiana prognozy zysku od 90 dni", proc(k.prognozy.rew, 1), kol(k.prognozy.rew))}</div><p class="mut male">Prognozy dotyczą wyników firmy, nie kursu, i często są zbyt optymistyczne.</p>` : i.typ === "ETF" ? "" : '<p class="mut male">Brak prognoz analityków dla tej spółki.</p>'}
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
              <p>${esc(x.podsumowanie)}</p>${x.sens || x.sentyment || x.szansa ? `<div class="liczby">${[["Czy to się składa w całość?", x.sens, x.sens_opis, { tak: "plus", nie: "minus" }], ["Sentyment", x.sentyment, x.sentyment_opis, { "poprawia się": "plus", "psuje się": "minus" }], ["Szansa wzrostu wobec zwykłej", x.szansa, x.szansa_opis, { "większa": "plus", mniejsza: "minus" }]].filter((e) => e[1]).map((e) => `<div><small>${e[0]}</small><b class="${e[3][e[1]] || ""}">${esc(e[1])}</b><small>${esc(e[2])}</small></div>`).join("")}</div>` : ""}${punkty("Dlaczego rośnie", x.powody)}${punkty("Co może napędzić dalej", x.naped)}${punkty("Ryzyka", x.ryzyka)}${x.koniec ? `<h3>Wzrost się kończy, jeśli</h3><p>${esc(x.koniec)}</p>` : ""}${punkty("Ważne daty", x.daty)}</div>`).join("")}
            <h3>Twoje notatki</h3><textarea id="notatka" aria-label="Twoje notatki" placeholder="Zapisuje się samo">${esc(w.notatka)}</textarea></section>`;
    }
    function karta(t) {
        const k = dane[t];
        if (!k) return `<section><p class="mut">Pobieram dane ${esc(t)}…</p></section>`;
        if (k.blad) return `<section><h1>${esc(t)}</h1><p class="blad">${esc(k.blad)}</p><button id="ponow">Spróbuj ponownie</button></section>`;
        const m = k.miejsce, i = k.info, la = k.lata_miejsce, wl = i.typ === "ETF" || (k.wpis.mam && k.wpis.grupa !== "lista");
        return `<section><div class="nag"><h1>${esc(i.nazwa)}</h1><span class="mut">${esc(k.t)}${i.sektor ? ` · ${esc(i.sektor)}` : ""}${i.kraj ? ` · ${esc(i.kraj)}` : ""}</span><b>${cena(k.cena)} ${esc(i.waluta || "")}</b>
            <span class="prawo"><label><input type="checkbox" id="mam"${k.wpis.mam ? " checked" : ""}> mam w portfelu</label>${k.wpis.mam ? `<label>liczba akcji <input type="number" id="szt" min="0" step="any" value="${k.wpis.szt || ""}"></label>` : ""}<button id="odswiez">Odśwież</button></span></div>
            ${la ? `<p><b>Na lata: miejsce ${la}</b>${la <= 10 ? "" : " (rezerwa)"}</p>` : ""}
            <p>${wl ? `${pillWl(k.stan)} ${esc(k.stan.opis)}${m && m.m ? ` · miejsce ${m.m} na liście` : ""}` : m ? `${m.m ? `<b>Miejsce ${m.m}</b> na liście ${k.t.endsWith(".WA") ? "GPW" : "USA"}` : `${la ? "Lista z 30 tygodni" : "Nie ma jej na liście"}: <b>${esc(m.opis)}</b>`} ${la && la <= 10 && m.co === "nie" ? "" : pill({ ...m, poz: k.poz })}${k.poz && k.poz.szt && m.co === "trzymaj" ? ` ${nadmiar(k.poz)}` : ""}${k.maly_obrot ? ' <span class="minus">Mały obrót: używaj zleceń z limitem ceny.</span>' : ""}` : '<span class="mut">Pobierz listę, żeby zobaczyć miejsce tej spółki.</span>'}</p>
            <p class="mut male">Dane z ${esc(k.pobrano)}.${k.stare ? ' <span class="blad">Brak połączenia, pokazuję ostatnio zapisane.</span>' : ""}${url(i.www) ? ` <a href="${esc(url(i.www))}" target="_blank" rel="noopener noreferrer">strona spółki</a>` : ""}</p></section>${wykresy(k)}${podsumowanie(k)}${wskazniki(k)}${informacje(k)}${ai(k)}`;
    }

    // ---------- widok ----------
    function rysuj() {
        $("karty").innerHTML = [["", "Lista"], [PF, "Mój portfel"], ...otwarte.map((t) => [t, t])].map(([t, n]) => `<span class="${t === widok ? "akt" : ""}"><button data-widok="${esc(t)}"${t === widok ? ' aria-current="page"' : ""}>${esc(n)}</button>${t && t !== PF ? `<button class="x" data-zamknij="${esc(t)}" aria-label="Zamknij ${esc(t)}">✕</button>` : ""}</span>`).join("");
        const z = stan && stan.zadanie;
        $("pobierz").disabled = !!(z && z.trwa);
        $("zad").hidden = !(z && (z.trwa || z.blad));
        if (z && z.trwa) $("zad").innerHTML = `<progress max="1" value="${z.postep}"></progress> <span class="mut">${esc(z.log)}</span>`;
        else if (z && z.blad) $("zad").innerHTML = `<span class="blad">Nie udało się pobrać listy ${z.rynek === "LATA" ? "na lata" : esc(z.rynek)}: ${esc(z.blad)}</span>`;
        $("tresc").innerHTML = widok === PF ? portfel() : widok ? karta(widok) : lista();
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
        if (widok === t || (widok !== PF && dane[widok])) rysuj();
    }
    function otworz(t) {
        t = t.trim().toUpperCase();
        if (!t) return;
        if (!otwarte.includes(t)) { otwarte.push(t); if (!widok && rynek === "LATA") zakres = L10; else if (DLUGA[zakres]) zakres = 30; }
        widok = t; $("pod").hidden = true; $("q").value = "";
        rysuj(); scrollTo(0, 0);
        if (!dane[t] || dane[t].blad) { delete dane[t]; rysuj(); wczytaj(t); }
    }
    const zapisz = async (sciezka, cialo) => { const t = widok; dane[t].wpis = await api(sciezka, Object.assign({ t }, cialo)); };

    document.addEventListener("click", async (e) => {
        const b = e.target.closest("button"), tr = e.target.closest("tr[data-t]"), d = b ? b.dataset : {};
        if (!e.target.closest("#szukaj")) $("pod").hidden = true;
        if (d.usunpf) { if (confirm(`Usunąć ${d.usunpf} z portfela? Oceny i notatki zostaną.`)) { await api("zapisz", { t: d.usunpf, mam: false }); delete dane[d.usunpf]; wczytajPf(); } return; }
        if (e.target.closest("[data-pf]")) return;
        if (tr) return otworz(tr.dataset.t);
        if (!b) return;
        if (d.widok != null) { widok = d.widok; if (!widok) await odswiezStan(); else rysuj(); if (widok === PF) wczytajPf(); }
        else if (b.id === "pfodsw") wczytajPf(true);
        else if (d.tel) eksport();
        else if (d.podp2) { $("nt").value = d.podp2; $("pod2").hidden = true; $("ns").focus(); }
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
        if (e.target.id === "q" || e.target.id === "nt") {
            const pole = e.target, w2 = pole.id === "nt", q = pole.value.trim(), nr = ++nrSzuk, P = () => $(w2 ? "pod2" : "pod");
            if (q.length < 2) { P().hidden = true; return; }
            setTimeout(async () => {
                if (nr !== nrSzuk) return;
                const l = await api("szukaj?q=" + encodeURIComponent(q)).catch(() => []);
                if (nr !== nrSzuk || !pole.value || !P()) return;
                P().innerHTML = l.map((x) => `<button type="button" data-podp${w2 ? "2" : ""}="${esc(x.t)}"><b>${esc(x.t)}</b> ${esc(x.n)} <span class="mut male">${esc(x.g)}</span></button>`).join(""); P().hidden = !l.length;
            }, 300);
        }
    });
    document.addEventListener("change", async (e) => {
        if (e.target.dataset.pf) { const t = e.target.closest("tr").dataset.t, p = e.target.dataset.pf; await api("zapisz", { t, [p]: p === "grupa" ? e.target.value : +e.target.value || null }); delete dane[t]; return wczytajPf(); }
        if (e.target.id === "l30") { l30 = e.target.checked; $("wykresy").outerHTML = wykresy(dane[widok]); }
        if (e.target.id === "tlo") { tlo = e.target.checked; $("wykresy").outerHTML = wykresy(dane[widok]); }
        if (e.target.id !== "mam" && e.target.id !== "szt") return;
        const t = widok, k = dane[t]; await zapisz("zapisz", e.target.id === "szt" ? { szt: +e.target.value || null } : { mam: e.target.checked, nazwa: k.info.nazwa, mc: k.info.mc });
        const o = $("odp").value, n = await api("karta?t=" + encodeURIComponent(t)); dane[t] = n; if (widok === t) { rysuj(); $("odp").value = o; }
    });
    document.addEventListener("submit", async (e) => {
        if (e.target.id !== "nowa") return;
        e.preventDefault(); nrSzuk++;
        const c = { t: $("nt").value, szt: +$("ns").value || null, koszt: +$("nk").value || null };
        pfBlad = ""; pfCzeka = true; rysuj();
        try { const x = await api("portfel/dodaj", c); delete dane[x.t]; await wczytajPf(); } catch (x) { pfBlad = x.message; pfCzeka = false; if (widok === PF) { rysuj(); $("nt").value = c.t; $("ns").value = c.szt || ""; $("nk").value = c.koszt || ""; } }
    });
    $("szukaj").addEventListener("submit", (e) => { e.preventDefault(); nrSzuk++; otworz($("q").value); });
    setInterval(() => api("stan").catch(() => {}), 30000);   // znak życia dla trybu przeglądarki
    odswiezStan();
})();
