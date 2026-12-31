/* Momentum: dwa rankingi (USA, GPW) z wyborem zakresu czasu, karty spółek (zakładki) z tą samą prostą i kanałem w każdym zakresie, portfel i analiza AI. Rachunki robi Python, tu tylko widok. */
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
    let stan = null, otwarte = [], widok = "", dane = {}, nrSzuk = 0, rynek = "USA", zakres = "10l";
    const Z = [["max", "cała historia"], ["10l", "10 lat"], ["260", "5 lat"], ["104", "2 lata"], ["52", "1 rok"], ["30", "30 tygodni"]], NAZWA_Z = Object.fromEntries(Z), dlugi = (z) => z === "max" || z === "10l";
    const zakresListy = { USA: "10l", GPW: "30" };   // zakresy, które w teście działały najlepiej
    const PF = "#portfel";

    async function api(sciezka, cialo) {
        const r = await fetch("/api/" + sciezka, { method: cialo ? "POST" : "GET", headers: { "X-Token": TOKEN }, body: cialo ? JSON.stringify(cialo) : undefined });
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Błąd programu");
        return d;
    }

    // ---------- rankingi ----------
    const CO = { trzymaj: "masz — trzymaj", kup: "do kupienia", sprzedaj: "sprzedaj" };
    const pkt = (x) => ok(x) ? num(x, x >= 100 ? 0 : 1) : "–", miesM = (m) => `${m.slice(5)}.${m.slice(0, 4)}`;
    const przyciskiZ = (l, akt, dane_) => l.map(([z, n]) => `<button data-${dane_}="${z}" aria-pressed="${z === akt}">${n}</button>`).join("");
    const cozrobic = (w) => CO[w.co] ? `<span class="pill ${w.co}">${CO[w.co]}</span>${w.co === "sprzedaj" ? `<small>${esc(w.opis || "poza pierwszą 10")}</small>` : ""}` : `<span class="mut">${w.co === "rezerwa" ? "rezerwa" : esc(w.opis)}</span>`;
    function tabela(rows, z) {
        return `<div class="przew"><table><thead><tr><th>#</th><th>Spółka</th><th>${NAZWA_Z[z]}</th><th class="n" title="O ile rocznie rośnie prosta regresji z wybranego zakresu">Prosta rośnie na rok</th><th class="n" title="Przez jaką część zakresu kurs był w kanale">W kanale</th><th class="n" title="Wzrost prostej na rok × czas w kanale">Punkty</th><th class="n" title="Kurs wobec prostej regresji">Dziś od prostej</th><th>Co zrobić</th><th>Dalszy wzrost</th></tr></thead><tbody>${rows.map((w, i) => `${w.m > 10 && i && rows[i - 1].m <= 10 ? '<tr class="przedzial"><td colspan="9">Od miejsca 11: rezerwa</td></tr>' : ""}
            <tr data-t="${esc(w.t)}"><td><b>${w.m || "–"}</b></td><td><button class="link">${esc(w.n)}</button><small>${esc(w.t)}${w.s ? " · " + esc(w.s) : ""}${ok(w.mc) ? " · " + kwota(w.mc) : ""}${w.maly_obrot ? ' · <span class="minus">mały obrót</span>' : ""}</small></td><td>${w.mini ? WY.miniLinia(w.mini, [w.v0, w.v1]) : ""}</td><td class="n">${proc(w.rok)}</td><td class="n">${ok(w.czas) ? `${num(w.czas * 100, 0)} % czasu` : "–"}</td><td class="n"><b>${pkt(w.pkt)}</b></td><td class="n ${kol(w.odl)}">${proc(w.odl)}</td><td>${cozrobic(w)}</td><td>${w.ocena ? `<b>${w.ocena} / 5</b>` : '<span class="mut">–</span>'}</td></tr>`).join("")}</tbody></table></div>`;
    }
    const wybor = () => `<p class="oceny" role="group" aria-label="Ranking">${[["USA", "Ranking USA"], ["GPW", "Ranking GPW"]].map(([r, n]) => `<button data-rynek="${r}" aria-pressed="${r === rynek}">${n}</button>`).join("")}</p>`;
    function lista() {
        if (!stan) return "";
        const gpw = rynek === "GPW", z = zakresListy[rynek], pula = gpw ? "WIG20 + mWIG40 + sWIG80" : "100 największych spółek";
        if (!stan.data) return `${wybor()}<section><h1>Nie ma jeszcze rankingu ${rynek}</h1><p>Kliknij „Pobierz ranking”. Program pobierze kursy (${pula}) i policzy od razu wszystkie zakresy, od 30 tygodni do całej historii. Trwa to zwykle ok. minuty i wymaga internetu.</p></section>`;
        const top = stan.rows.filter((w) => w.m && w.m <= 30), sprz = stan.rows.filter((w) => w.co === "sprzedaj" && !(w.m && w.m <= 30)), nie = stan.rows.filter((w) => w.co === "nie");
        return `${wybor()}<section><h1>Ranking ${rynek}: ${pula}</h1>
            <p class="mut male">Punkty = wzrost prostej na rok × czas w kanale. Warunki w każdym zakresie są te same: prosta rośnie, kurs był w kanale ponad 80 % czasu i jest w nim dziś.</p>
            <p class="oceny" role="group" aria-label="Zakres czasu">${przyciskiZ(Z, z, "zlisty")}</p>
            <p class="mut male">Pobrano ${esc(stan.data)}, dane do ${dlugi(z) ? `końca ${miesM(stan.mies)}` : `tygodnia od ${esc(stan.tydz)}`}. Warunki spełnia <b>${stan.spelnia} z ${stan.ile}</b> spółek.${stan.spelnia < 10 ? " To mniej niż 10: resztę pieniędzy trzymaj w gotówce." : ""}${ok(stan.rynek) ? ` ${gpw ? "WIG" : "S&amp;P 500"} jest ${stan.rynek < 0 ? "poniżej" : "powyżej"} średniej z 10 miesięcy (${proc(stan.rynek, 1)}).` : ""}</p>
            ${top.length ? tabela(top, z) : "<p><b>Dziś żadna spółka nie spełnia warunków w tym zakresie.</b></p>"}
            ${sprz.length ? `<h2 style="margin-top:16px">Twoje spółki do sprzedaży</h2>${tabela(sprz, z)}` : ""}
            ${nie.length ? `<details style="margin-top:12px"><summary>Rosną, ale nie spełniają warunków (${nie.length} z największą liczbą punktów)</summary>${tabela(nie, z)}</details>` : ""}
            ${stan.nowe.length ? `<p class="male">Dodane po pobraniu rankingu: ${stan.nowe.map((x) => esc(x.t)).join(", ")}. Pobierz ranking jeszcze raz, żeby je ocenić.</p>` : ""}</section>
            <section><h2>Zasady (sprawdzaj co 3 miesiące)</h2><ol><li><b>Wybierz jeden zakres i trzymaj się go.</b> W teście najlepiej działało 10 lat w USA i 30 tygodni na GPW. Od nich zaczyna się każdy ranking.</li><li><b>Kup</b> 10 pierwszych spółek, każdą za tyle samo, i zaznacz je na karcie jako „mam w portfelu”. Gdy warunki spełnia mniej niż 10, resztę pieniędzy trzymaj w gotówce.</li><li><b>Co 3 miesiące</b> sprzedaj spółki, które wypadły z pierwszej 10 tego zakresu, i kup za nie nowe.</li><li><b>Między przeglądami nic nie rób.</b> Spółek, które zostają, nie musisz wyrównywać.</li></ol>
            <p class="male"><b>Kanał:</b> prosta regresji ± 2 × odchylenie standardowe samej prostej z 30 % zakresu (10 lat: 36 miesięcy). Szybsza spółka ma szerszy kanał, ale skoki kursu go nie poszerzają. Kto skacze, ten z niego wypada. Wzrost na rok z krótkiego zakresu to tylko przeliczenie obecnego tempa, nie prognoza.</p>
            <details class="male"><summary>Wyniki testu dla każdego zakresu i zastrzeżenia</summary><div class="przew"><table><thead><tr><th>Zakres</th><th class="n">USA rocznie</th><th class="n">Spadek</th><th class="n">GPW rocznie</th><th class="n">Spadek</th></tr></thead><tbody><tr><td>30 tygodni</td><td class="n">10,5 %</td><td class="n">−29 %</td><td class="n"><b>30,3 %</b></td><td class="n"><b>−17 %</b></td></tr><tr><td>1 rok</td><td class="n">13,4 %</td><td class="n">−37 %</td><td class="n">24,1 %</td><td class="n">−27 %</td></tr><tr><td>2 lata</td><td class="n">7,5 %</td><td class="n">−37 %</td><td class="n">15,2 %</td><td class="n">−30 %</td></tr><tr><td>5 lat</td><td class="n">13,5 %</td><td class="n">−40 %</td><td class="n">15,6 %</td><td class="n">−23 %</td></tr><tr><td>10 lat</td><td class="n"><b>21,7 %</b></td><td class="n"><b>−50 %</b></td><td class="n">7,7 %</td><td class="n">−38 %</td></tr><tr><td>cała historia</td><td class="n">17,0 %</td><td class="n">−44 %</td><td class="n">7,5 %</td><td class="n">−31 %</td></tr><tr><td>wszystkie spółki po równo</td><td class="n">13,9 %</td><td class="n">−25 %</td><td class="n">18,1 %</td><td class="n">−29 %</td></tr><tr><td>S&amp;P 500 / WIG</td><td class="n">14,2 %</td><td class="n">−24 %</td><td class="n">8,4 %</td><td class="n">−38 %</td></tr></tbody></table></div>
            <p>USA: II 2012 – XI 2026, GPW: II 2010 – XI 2026, przegląd co 3 miesiące, przed podatkiem. W USA indeks wyraźnie biło tylko 10 lat (po podatku 19,1 % wobec 12,9 %; w 2022 roku −41 % wobec −18 %; bez Broadcoma i Nvidii 16,8 %). Na GPW działały tylko krótkie zakresy, a liczby są zawyżone, bo test zna tylko spółki, które są w indeksach dzisiaj: porównuj je z wierszem „wszystkie spółki po równo”. Zasadę wybrano po obejrzeniu wielu wersji, więc licz na mniej. Pominięte są ADR-y (np. TSMC). Przy małym obrocie używaj zleceń z limitem ceny. Informacja, nie porada inwestycyjna.</p></details></section>`;
    }

    // ---------- portfel ----------
    const SKROT_Z = { 30: "30 t.", 52: "1 r.", 104: "2 l.", 260: "5 l." };
    const UKLAD = { "góra": "wszystkie linie rosną", "dół": "wszystkie linie opadają", "krótka góra": "krótka rośnie, dłuższe niezgodne", "krótka dół": "krótka opada, dłuższe niezgodne" };
    const strzalki = (l) => `<span class="strz">${(l || []).map((x) => `<span title="${NAZWA_Z[x.w]}: ${proc(x.kat, 1)} na tydzień">${SKROT_Z[x.w]} <b class="${x.kat > 0 ? "plus" : "minus"}">${x.kat > 0 ? "▲" : "▼"}</b></span>`).join("")}</span>`;
    const CO_WL = { dobrze: ["trzymaj", "warto trzymać"], uwaga: ["zmniejsz", "obserwuj"], slabo: ["sprzedaj", "słabnie"], brak: ["", "brak oceny"] };
    const pillWl = (s, rank) => `<span class="pill ${CO_WL[s.co][0]}">${rank && s.co === "slabo" ? "sprzedaj" : rank && s.co === "dobrze" ? "trzymaj" : CO_WL[s.co][1]}</span>`;
    const procent = (a) => ok(a) ? `${a} %` : "–";
    const wzrost = (p) => p && (ok(p.przych1) || ok(p.zysk1) || ok(p.zysk0)) ? [ok(p.przych1) ? `przychody ${proc(p.przych1)}` : "", ok(p.zysk1) ? `zysk ${proc(p.zysk1)}` : ok(p.zysk0) ? `zysk ${proc(p.zysk0)} (ten rok)` : ""].filter(Boolean).join("<br>") : '<span class="mut">–</span>';
    let pf = null, pfBlad = "", pfCzeka = false;
    function wierszPf(w) {
        const st = w.stan ? `${pillWl(w.stan, w.gr === "lista")}<small>${esc(w.stan.opis)}</small>` : '<small class="minus">brak notowań</small>', opcje = [["wlasna", "własna"], ...Z.map(([z, n]) => ["lista:" + z, `ranking: ${n}`]), ...(w.gr === "lista" && !w.zakres ? [["lista:", "dawna lista"]] : [])], akt = w.gr === "lista" ? `lista:${w.zakres || ""}` : w.gr;
        return `<tr data-t="${esc(w.t)}"><td><button class="link">${esc(w.n)}</button><small>${esc(w.t)}</small>${w.gr === "etf" ? "<small>ETF</small>" : `<select data-pf="grupa" aria-label="Zasady dla ${esc(w.t)}">${opcje.map(([a, n]) => `<option value="${a}"${a === akt ? " selected" : ""}>${n}</option>`).join("")}</select>`}</td>
            <td><input type="number" data-pf="szt" min="0" step="any" value="${w.szt || ""}" aria-label="Liczba sztuk ${esc(w.t)}"></td><td><input type="number" data-pf="koszt" min="0" step="any" value="${w.koszt || ""}" aria-label="Cena zakupu ${esc(w.t)}" placeholder="opcjonalnie"></td>
            <td class="n"><b>${ok(w.wart) ? zl(w.wart) : "–"}</b><small>${cena(w.cena)} ${esc(w.waluta || "")}</small></td><td class="n ${kol(w.zysk)}">${proc(w.zysk)}</td>
            <td class="n"><b>${ok(w.u) ? `${num(w.u * 100, 0)} %` : "–"}</b><span class="pasek"><i style="width:${ok(w.u) ? Math.round(w.u * 100) : 0}%"></i></span>${w.duza ? `<small class="minus">dużo (ponad ${num(w.duza * 100, 0)} %)</small>` : ""}</td>
            <td>${w.mini ? WY.miniLinia(w.mini.c, w.mini.l) : ""}${strzalki(w.linie)}</td><td>${w.szansa ? `<b>${procent(w.szansa.m12 ?? w.szansa.zw12)}</b><small>zwykle ${procent(w.szansa.zw12)}</small>` : "–"}</td><td><small class="ciem">${wzrost(w.prognozy)}</small></td><td>${st}</td><td><button data-usunpf="${esc(w.t)}" class="x" aria-label="Usuń ${esc(w.t)} z portfela">✕</button></td></tr>`;
    }
    function portfel() {
        const form = `<form id="nowa" autocomplete="off"><div class="pole"><label for="nt">Spółka albo ETF</label><input id="nt" type="search" placeholder="nazwa lub ticker, np. VWCE.DE" required><div id="pod2" class="podp" hidden></div></div><div class="pole"><label for="ns">Liczba sztuk</label><input id="ns" type="number" min="0" step="any"></div><div class="pole"><label for="nk">Cena zakupu (opcjonalnie)</label><input id="nk" type="number" min="0" step="any"></div><button class="glowny"${pfCzeka ? " disabled" : ""}>Dodaj</button></form><p id="pfblad" class="blad" role="alert">${esc(pfBlad)}</p>`;
        if (!pf) return `<section><h1>Mój portfel</h1>${form}<p class="mut">Pobieram notowania…</p></section>`;
        const udz = (g) => pf.razem ? pf.rows.filter((w) => w.gr === g).reduce((s, w) => s + (w.wart || 0), 0) / pf.razem : null;
        const zad = pf.rows.map((w) => w.stan && w.stan.co === "slabo" ? `<b>${w.gr === "lista" ? "Sprzedaj" : "Sprawdź"} ${esc(w.n)}</b>: ${esc(w.stan.opis)}` : w.duza ? `<b>${esc(w.n)}</b> to ${num(w.u * 100, 0)} % portfela: wynik mocno zależy od jednej spółki` : "").filter(Boolean);
        const bez = pf.rows.filter((w) => !w.szt).map((w) => w.t);
        return `<section><div class="nag"><h1>Mój portfel</h1><span class="prawo"><button id="pfodsw"${pfCzeka ? " disabled" : ""}>${pfCzeka ? "Pobieram…" : "Odśwież"}</button></span></div>${form}
            ${pf.rows.length ? `<div class="liczby"><div><small>Wartość</small><b>${zl(pf.razem)} zł</b></div>${ok(pf.zysk) ? `<div><small>Zysk od zakupu</small><b class="${kol(pf.zysk)}">${pf.zysk < 0 ? "−" : "+"}${zl(Math.abs(pf.zysk))} zł</b><small>bez zmian kursów walut</small></div>` : ""}<div><small>Z rankingów / własne / ETF</small><b>${["lista", "wlasna", "etf"].map((g) => ok(udz(g)) ? num(udz(g) * 100, 0) : "–").join(" / ")} %</b></div></div>
            ${pf.stare ? '<p class="blad male">Części notowań nie udało się pobrać. Pokazuję ostatnie zapisane, spróbuj za kilka minut.</p>' : ""}${bez.length ? `<p class="male">Wpisz liczbę sztuk: <b>${bez.map(esc).join(", ")}</b>. Bez niej udziały są niepełne.</p>` : ""}
            <h2>Na co spojrzeć</h2>${zad.length ? `<ul>${zad.map((x) => `<li>${x}</li>`).join("")}</ul>` : '<p class="plus">Nic pilnego.</p>'}
            <div class="przew"><table class="pf"><thead><tr><th>Spółka</th><th>Sztuk</th><th>Cena zakupu</th><th class="n">Wartość, zł</th><th class="n">Zysk</th><th class="n">Udział</th><th>Linie</th><th title="Jak często kurs był wyżej po 12 miesiącach przy takim układzie linii">Szansa, że za rok wyżej</th><th>Prognoza analityków na przyszły rok</th><th>Ocena</th><th></th></tr></thead><tbody>${pf.rows.map(wierszPf).join("")}</tbody></table></div>
            <p class="mut male">Notowania z ${esc(pf.pobrano || "–")}.</p>` : '<p>Portfel jest pusty. Dodaj pierwszą spółkę albo ETF.</p>'}</section>
            <section><h2>Jak to czytać</h2><ul><li><b>Ranking:</b> trzymasz spółkę, dopóki jest w pierwszej 10 rankingu z wybranego zakresu; sprawdzaj co 3 miesiące. <b>Własna:</b> miejsce w rankingu nie ma znaczenia, ocena zależy od linii spółki i porównania z rynkiem.</li>
            <li><b>Oceny spółek własnych. Warto trzymać:</b> linia z 30 tygodni rośnie szybciej niż rynek. <b>Obserwuj:</b> rośnie wolniej niż rynek albo kurs jest wyjątkowo nisko pod linią. <b>Słabnie:</b> linia opada i jest słabsza od rynku. W teście takie spółki wypadały potem średnio słabiej, ale różnica była mała, zwłaszcza w USA. ETF-ów nie testowałem.</li>
            <li><b>Szansa</b> to częstość z przeszłości: ile razy na 100 kurs był wyżej po roku. Układ linii zmienia ją tylko o kilka punktów, więc nie traktuj jej jak prognozy.</li><li><b>Prognoza analityków</b> dotyczy przychodów i zysku na akcję, nie kursu. Często jest zbyt optymistyczna.</li></ul></section>${naTelefon()}`;
    }
    // ---------- plik na telefon: jedna strona bez skryptów (podgląd załącznika na iPhonie ich nie uruchamia) ----------
    let tel = { stan: "", blad: false, trwa: false };
    const naTelefon = () => `<section id="telefon"><h2>Na telefon</h2><p class="mut male">Jeden plik z portfelem i rankingami USA i GPW, np. na pendrive. Dotykasz spółki i widzisz całą jej kartę. Działa na iPhonie bez internetu.</p>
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
        const st = zakres, czesc = (z) => { zakres = z; return doStatycznej(wykresy(k)); };
        WY.waski = true;
        let h = "";
        try {
            // przełącznik zakresów bez skryptów: ukryte pola wyboru + CSS (.zak)
            const zk = Z.map(([z]) => z).filter((z) => k.z[z]), nr = ++nrTel, cz = zk.map((z) => { const e = [...czesc(z).firstElementChild.children].slice(1), g = e.findIndex((x) => x.tagName === "H3"); return [e.slice(0, g), e.slice(g)].map((x) => x.map((y) => y.outerHTML).join("")); }), start = Math.max(0, zk.indexOf(zakresListy[k.rynek === "WIG" ? "GPW" : "USA"]));
            h += zk.length ? `<section><h2>Kurs i prosta regresji</h2><div class="zak">${zk.map((z, i) => `<input type="radio" name="z${nr}" id="z${nr}_${z}"${i === start ? " checked" : ""}>`).join("")}<div class="prz">${zk.map((z) => `<label for="z${nr}_${z}">${z === "30" ? "30 tyg." : z === "max" ? "cała" : NAZWA_Z[z]}</label>`).join("")}</div>${cz.map((c) => `<div class="w">${c[0]}</div>`).join("")}</div>${cz[0][1]}</section>` : czesc("30").innerHTML;
        } finally { zakres = st; WY.waski = false; }
        const i = doStatycznej(podsumowanie(k) + wskazniki(k) + informacje(k)), w = k.wpis;
        const an = doStatycznej(ai(k)); an.querySelectorAll("section > details, section > .liczby, section > h3, section > h2").forEach((e) => e.remove());
        return h + i.innerHTML + (w.analizy.length || w.notatka || w.ocena ? `<section><h2>Analiza AI i notatki</h2>${w.ocena ? `<p>Twoja ocena: <b>${w.ocena} / 5</b></p>` : ""}${an.innerHTML}${w.notatka ? `<h3>Notatki</h3><p style="white-space:pre-wrap">${esc(w.notatka)}</p>` : ""}</section>` : "");
    }
    async function zrobStrone() {
        const postep = (t) => { tel = { stan: t, trwa: true }; rysTel(); }, brak = [];
        postep("Zbieram portfel…"); pf = await api("portfel");
        const listy = []; for (const r of ["USA", "GPW"]) { const q = await api(`stan?rynek=${r}&z=${zakresListy[r]}`); q.rows = q.rows.filter((w) => w.co !== "nie"); listy.push([r, q]); }
        // karty wszystkich spółek z portfela i obu rankingów; po 3 naraz, żeby Yahoo i Finviz nie odcięły programu (świeże karty są z dysku)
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
        const poz = pf.rows.map((w) => widokT(w.t, `<b>${esc(w.n)}</b> ${oc(w)}<small>${ok(w.wart) ? `${zl(w.wart)} zł, ${num(w.u * 100, 0)} % portfela` : esc(w.t)}${ok(w.zysk) ? `, zysk <span class="${kol(w.zysk)}">${proc(w.zysk)}</span>` : ""}${w.stan ? `<br>${esc(w.stan.opis)}` : ""}</small>${strzalki(w.linie)}`)).join("");
        const lis = listy.map(([r, q]) => `<h2 class="tyt">Ranking ${r}, ${NAZWA_Z[zakresListy[r]]}</h2>${q.data ? `<p class="mut male">Pobrano ${esc(q.data)}. Kup z miejsc 1–10 i trzymaj, dopóki są w dziesiątce. Sprawdzaj co 3 miesiące. Dotknij spółki, żeby zobaczyć całą kartę.</p>${q.rows.map((w, i) => `${w.m > 10 && i && q.rows[i - 1].m <= 10 ? '<p class="mut male">Od miejsca 11: rezerwa</p>' : ""}${widokT(w.t, `<span class="wt"><b>${w.m || "–"}</b><span><b>${esc(w.n)}</b><small>${esc(w.t)}${w.mam ? " · <b>masz</b>" : ""}${w.co === "sprzedaj" ? ' · <b class="minus">sprzedaj</b>' : ""}</small></span><span class="n"><b>${pkt(w.pkt)}</b><small>pkt</small></span></span>`)}`).join("")}` : '<p class="mut">Ranking nie jest pobrany.</p>'}`).join("");
        const g = doStatycznej(portfel()), gora = [...g.querySelector("section").children].filter((e) => !e.matches(".nag, .przew, #pfblad, h2 ~ .mut")).map((e) => e.outerHTML).join("");
        const kiedy = new Date().toLocaleString("pl-PL", { dateStyle: "long", timeStyle: "short" });
        return { brak, html: `<!doctype html>\n<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Momentum, ${esc(kiedy)}</title><style>${css}
main { padding: 12px; max-width: 760px; } details.tel { background: var(--karta); border: 1px solid var(--linia); border-radius: 12px; margin: 0 0 8px; } details.tel > summary { list-style: none; padding: 11px 14px; font-size: 16px; -webkit-tap-highlight-color: transparent; } details.tel > summary::-webkit-details-marker { display: none; }
details.tel > summary small { display: block; color: var(--tekst2); margin: 2px 0; } details.tel > summary small.plus { color: var(--dobry); } details.tel > summary small.minus { color: var(--zly); } .wroc { display: none; } .wt { display: grid; grid-template-columns: 26px 1fr auto; gap: 8px; align-items: center; } .tyt { margin: 22px 0 4px; font-size: 20px; }
details.tel[open] { position: fixed; inset: 0; z-index: 9; margin: 0; border: 0; border-radius: 0; background: var(--tlo); overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; } details.tel[open] > summary { position: sticky; top: 0; z-index: 2; background: var(--karta); border-bottom: 1px solid var(--linia); padding-top: max(11px, env(safe-area-inset-top)); } details.tel[open] .wroc { display: block; color: var(--akcent); font-weight: 600; margin-bottom: 4px; }
.zak > input { position: absolute; opacity: 0; pointer-events: none; } .prz { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; margin: 8px 0; } .prz label { text-align: center; padding: 9px 1px; font-size: 13px; border: 1px solid var(--linia); border-radius: 8px; } .zak > .w { display: none; }
${[1, 2, 3, 4, 5, 6].map((i) => `.zak > input:nth-of-type(${i}):checked ~ .w:nth-of-type(${i + 1}) { display: block; } .zak > input:nth-of-type(${i}):checked ~ .prz label:nth-of-type(${i}) { background: var(--akcent); border-color: var(--akcent); color: var(--karta); font-weight: 600; }`).join("\n")}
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
    const F = { kurs: "var(--tekst)", linia: "var(--s2)", QQQ: "var(--s1)", SPY: "var(--dobry)", WIG: "var(--s1)" };
    const cena = (x) => ok(x) ? num(x, x >= 100 ? 0 : x >= 10 ? 1 : 2) : "–", mies = (d) => `${d.slice(5, 7)}.${d.slice(0, 4)}`;
    const leg = (l) => `<div class="legenda">${l.map(([k, t, c]) => `<span${c ? ` class="${c}"` : ""} style="--k:${k}">${t}</span>`).join("")}</div>`;
    // jeden widok dla każdego zakresu: te same kafelki, ten sam kanał i ten sam wykres
    const kafel = (n, v, o, kl) => `<div><small>${n}</small><b class="${kl || ""}">${v}</b>${o ? `<small>${o}</small>` : ""}</div>`;
    const powod = (l) => l.ok ? "" : l.rok <= 0 ? "prosta opada" : l.czas <= 0.8 ? `w kanale tylko ${Math.floor(l.czas * 100 + 1e-9)} % czasu` : `kurs dziś ${l.odl > 0 ? "nad" : "pod"} kanałem`;
    function wykresy(k) {
        const L = k.z, jest = Z.filter(([z]) => L[z]);
        if (!jest.length) return '<section id="wykresy"><p class="mut">Za mało notowań na wykres.</p></section>';
        const z = L[zakres] ? zakres : jest[jest.length - 1][0], l = L[z], dl = dlugi(z), v = dl ? k.mies.c.slice(l.od) : k.kurs.c.slice(-l.n), n = v.length, m0 = dl ? +k.mies.od.slice(0, 4) * 12 + +k.mies.od.slice(5) - 1 + l.od : 0;
        const x = dl ? v.map((_, i) => `${Math.floor((m0 + i) / 12)}-${String((m0 + i) % 12 + 1).padStart(2, "0")}`) : k.kurs.x.slice(-l.n), kr = Math.log(l.v1 / l.v0) / (n - 1), pas = (q) => v.map((_, i) => l.v0 * Math.exp(kr * i + q * l.kanal)), m = k.miejsca[z], w = esc(k.info.waluta || ""), rk = k.rynek === "WIG" ? "GPW" : "USA", gl = WY.glbZakres(dl, { d: k.kurs.x, c: k.kurs.c }, k.mies, dl ? l.od : k.kurs.c.length - l.n);
        return `<section id="wykresy"><div class="nag"><h2>Kurs i prosta regresji</h2><span class="prawo oceny">${przyciskiZ(jest, z, "zakres")}</span></div>
            <div class="liczby">${kafel("Prosta rośnie na rok", proc(l.rok), `${proc(Math.pow(1 + l.rok, 1 / 12) - 1, 1)} na miesiąc`, kol(l.rok))}${kafel("Czas w kanale", `${num(l.czas * 100, 0)} %`, "warunek: ponad 80 %", l.czas > 0.8 ? "plus" : "minus")}${kafel("Punkty", pkt(l.pkt), l.ok ? m ? `miejsce ${m} w rankingu` : "spełnia warunki" : powod(l), l.ok ? "plus" : "minus")}
            ${kafel("Dziś od prostej", proc(l.odl), Math.abs(Math.log(1 + l.odl)) <= l.kanal ? "w kanale" : l.odl > 0 ? "nad kanałem" : "pod kanałem")}${kafel("Szerokość kanału", `${proc(Math.exp(-l.kanal) - 1)} / ${proc(Math.exp(l.kanal) - 1)}`, "dół / góra")}${kafel("Równość wzrostu (R²)", num(l.r2, 2), `1 = idealnie równo, z ${dl ? `${num((n - 1) / 12, 0)} lat` : `${n} tygodni`}`)}${kafel("Linie GLB", String(gl.length), gl.length ? [gl.some((q) => !q.akt) ? `przebite: ${gl.filter((q) => !q.akt).length}` : "", ...gl.filter((q) => q.akt).map((q) => `czeka na przebicie: ${cena(q.v)}`)].filter(Boolean).join(", ") : "brak w tym zakresie")}</div>
            ${WY.linia({ szer: 1180, prawy: 118, wys: 460, kolorPodpisow: true, log: true, tytul: `Kurs, prosta regresji i kanał: ${NAZWA_Z[z]}`, x, xfmt: mies, xTicks: [0, 1, 2, 3, 4, 5].map((i) => Math.round(i * (n - 1) / 5)), fmt: cena, pasmo: { dol: pas(-1), gora: pas(1) }, odcinki: gl,
                serie: [{ v: pas(0), kolor: F.linia, nazwa: "Prosta", szer: 3.5, etykieta: `prosta ${cena(l.v1)}` }, { v, kolor: F.kurs, nazwa: "Kurs", szer: 1.7, etykieta: `${k.t} ${cena(v[n - 1])}` }] })}
            ${leg([[F.kurs, `kurs (${w}, z dywidendami)`], [F.linia, "prosta regresji"], ["var(--dobry)", "GLB: szczyt wszech czasów niepobity min. 3 miesiące, do przebicia"], ["color-mix(in srgb, var(--s2) 35%, transparent)", `kanał: prosta ± 2 × odchylenie prostej z ${l.km} ${dl ? "miesięcy" : "tygodni"}`]])}
            <h3>Wszystkie zakresy</h3><div class="przew"><table><thead><tr><th>Zakres</th><th class="n">Prosta na rok</th><th class="n">Czas w kanale</th><th class="n">Dziś od prostej</th><th class="n">Punkty</th><th>Ranking ${rk}</th></tr></thead><tbody>${jest.map(([a, t]) => { const q = L[a], y = k.miejsca[a]; return `<tr><td>${t}</td><td class="n ${kol(q.rok)}"><b>${proc(q.rok)}</b></td><td class="n">${num(q.czas * 100, 0)} %</td><td class="n">${proc(q.odl)}</td><td class="n">${pkt(q.pkt)}</td><td>${y ? `<b>miejsce ${y}</b>` : `<span class="mut">${powod(q) || "spoza pobranego rankingu"}</span>`}</td></tr>`; }).join("")}</tbody></table></div></section>`;
    }
    // siła wobec rynku: zawsze z 5 lat, niezależnie od wybranego zakresu
    function sila(k) {
        const q = k.kurs, ix = q.indeksy[k.rynek] || [], s = q.c.map((v, i) => ok(v) && ok(ix[i]) ? v / ix[i] : null), b = s.find(ok), x = q.x, pr = (v) => Math.abs(v - 1) < 0.005 ? "0 %" : proc(v - 1);
        if (!b) return "";
        const r = s.map((v) => ok(v) ? v / b : null);
        return `<section><details><summary><b>Siła wobec rynku (${esc(k.rynek)}), 5 lat</b></summary><p class="mut male">Linia w górę = spółka rośnie szybciej niż rynek.</p>${WY.linia({ szer: 1180, prawy: 118, wys: 220, kolorPodpisow: true, log: true, tytul: `Siła wobec ${k.rynek}`, x, xfmt: mies, xTicks: [0, Math.round((x.length - 1) / 2), x.length - 1], fmt: pr, poziomy: [{ v: 1, nazwa: "" }], serie: [{ v: r, kolor: F.QQQ, nazwa: `Wobec ${k.rynek}`, szer: 2.2, etykieta: pr(r.filter(ok).slice(-1)[0]) }] })}</details></section>`;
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
        const i = k.info;
        return `<section><div class="nag"><h1>${esc(i.nazwa)}</h1><span class="mut">${esc(k.t)}${i.sektor ? ` · ${esc(i.sektor)}` : ""}${i.kraj ? ` · ${esc(i.kraj)}` : ""}</span><b>${cena(k.cena)} ${esc(i.waluta || "")}</b>
            <span class="prawo"><label><input type="checkbox" id="mam"${k.wpis.mam ? " checked" : ""}> mam w portfelu</label>${k.wpis.mam ? `<label>liczba akcji <input type="number" id="szt" min="0" step="any" value="${k.wpis.szt || ""}"></label>` : ""}<button id="odswiez">Odśwież</button></span></div>
            ${k.wpis.mam || i.typ === "ETF" ? `<p>${pillWl(k.stan, k.wpis.grupa === "lista" && i.typ !== "ETF")} ${esc(k.stan.opis)}</p>` : ""}${k.maly_obrot ? '<p class="minus">Mały obrót: używaj zleceń z limitem ceny.</p>' : ""}${Object.keys(k.miejsca).length || i.typ === "ETF" ? "" : '<p class="mut">Tej spółki nie ma w pobranym rankingu.</p>'}
            <p class="mut male">Dane z ${esc(k.pobrano)}.${k.stare ? ' <span class="blad">Brak połączenia, pokazuję ostatnio zapisane.</span>' : ""}${url(i.www) ? ` <a href="${esc(url(i.www))}" target="_blank" rel="noopener noreferrer">strona spółki</a>` : ""}</p></section>${wykresy(k)}${sila(k)}${podsumowanie(k)}${wskazniki(k)}${informacje(k)}${ai(k)}`;
    }

    // ---------- widok ----------
    function rysuj() {
        $("karty").innerHTML = [["", "Rankingi"], [PF, "Mój portfel"], ...otwarte.map((t) => [t, t])].map(([t, n]) => `<span class="${t === widok ? "akt" : ""}"><button data-widok="${esc(t)}"${t === widok ? ' aria-current="page"' : ""}>${esc(n)}</button>${t && t !== PF ? `<button class="x" data-zamknij="${esc(t)}" aria-label="Zamknij ${esc(t)}">✕</button>` : ""}</span>`).join("");
        const z = stan && stan.zadanie;
        $("pobierz").disabled = !!(z && z.trwa);
        $("zad").hidden = !(z && (z.trwa || z.blad));
        if (z && z.trwa) $("zad").innerHTML = `<progress max="1" value="${z.postep}"></progress> <span class="mut">${esc(z.log)}</span>`;
        else if (z && z.blad) $("zad").innerHTML = `<span class="blad">Nie udało się pobrać rankingu ${esc(z.rynek)}: ${esc(z.blad)}</span>`;
        $("tresc").innerHTML = widok === PF ? portfel() : widok ? karta(widok) : lista();
    }
    async function odswiezStan(tylkoPasek) {
        try { const r = rynek, z = zakresListy[r], s = await api(`stan?rynek=${r}&z=${z}`); if (r !== rynek || z !== zakresListy[r]) return; stan = s; } catch (e) { $("tresc").innerHTML = `<section><p class="blad">${esc(e.message)}</p></section>`; return; }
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
        if (!otwarte.includes(t)) { otwarte.push(t); zakres = !widok ? zakresListy[rynek] : zakresListy[t.endsWith(".WA") ? "GPW" : "USA"]; }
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
        else if (d.zlisty) { zakresListy[rynek] = d.zlisty; await odswiezStan(); }
        else if (d.zamknij) { otwarte = otwarte.filter((t) => t !== d.zamknij); delete dane[d.zamknij]; if (widok === d.zamknij) widok = ""; await odswiezStan(); }
        else if (d.podp) otworz(d.podp);
        else if (b.id === "pobierz") { await api("pobierz", { rynek }); odswiezStan(true); }
        else if (b.id === "ponow" || b.id === "odswiez") { const t = widok; b.disabled = true; b.textContent = "Pobieram…"; wczytaj(t, true); }
        else if (b.id === "kopiuj") { const t = $("prompt"); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand("copy"); } $("kop").textContent = "Skopiowano."; }
        else if (b.id === "dodaj") { try { await zapisz("analiza", { tekst: $("odp").value }); rysuj(); } catch (x) { $("blad").textContent = x.message; } }
        else if (d.usun) { if (confirm(`Usunąć analizę modelu ${d.usun}?`)) { await zapisz("analiza/usun", { model: d.usun }); rysuj(); } }
        else if (d.zakres) { zakres = d.zakres; $("wykresy").outerHTML = wykresy(dane[widok]); }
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
        if (e.target.id !== "mam" && e.target.id !== "szt") return;
        const t = widok, k = dane[t]; await zapisz("zapisz", e.target.id === "szt" ? { szt: +e.target.value || null } : { mam: e.target.checked, zakres, nazwa: k.info.nazwa, mc: k.info.mc });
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
