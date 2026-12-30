/* Momentum: lista 10 spółek, karty spółek (zakładki), wykres linii z 30 tygodni, Ichimoku i analiza AI. Rachunki robi Python, tu tylko widok. */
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
    let stan = null, otwarte = [], widok = "", dane = {}, nrSzuk = 0, reszta = false;

    async function api(sciezka, cialo) {
        const r = await fetch("/api/" + sciezka, { method: cialo ? "POST" : "GET", headers: { "X-Token": TOKEN }, body: cialo ? JSON.stringify(cialo) : undefined });
        const d = await r.json();
        if (!r.ok) throw Error(d.error || "Błąd programu");
        return d;
    }

    // ---------- lista ----------
    const CO = { trzymaj: "masz — trzymaj", kup: "do kupienia", nie: "nie kupuj", sprzedaj: "sprzedaj" };
    const pill = (w) => `<span class="pill ${w.co}">${CO[w.co]}</span>`;
    function tabela(rows) {
        return `<div class="przew"><table><thead><tr><th>#</th><th>Spółka</th><th class="n">Linia na tydzień</th><th class="n">6 miesięcy</th><th class="n">Beta</th><th>Co zrobić</th><th>Dalszy wzrost</th></tr></thead><tbody>${rows.map((w) => `
            <tr data-t="${esc(w.t)}"><td><b>${w.m || "–"}</b></td><td><button class="link">${esc(w.n)}</button><small>${esc(w.t)}${w.s ? " · " + esc(w.s) : ""}</small></td>
            <td class="n"><b>${proc(w.kt, 1)}</b></td><td class="n">${proc(w.r6)}</td><td class="n">${num(w.bt)}</td><td>${pill(w)}${w.co === "sprzedaj" ? `<small>${esc(w.opis)}</small>` : ""}</td><td>${w.ocena ? `<b>${w.ocena} / 5</b>` : '<span class="mut">–</span>'}</td></tr>`).join("")}</tbody></table></div>`;
    }
    function lista() {
        if (!stan) return "";
        if (!stan.data) return '<section><h1>Nie ma jeszcze listy</h1><p>Kliknij „Pobierz listę”. Trwa to zwykle poniżej minuty i wymaga internetu.</p></section>';
        const top = stan.rows.filter((w) => w.m && w.m <= 10), r30 = stan.rows.filter((w) => w.m > 10), sprz = stan.rows.filter((w) => w.co === "sprzedaj"), u = stan.udzial;
        return `<section><h1>10 spółek o najbardziej stromej linii</h1>
            <p class="mut male">USA, od 10 mld USD, beta poniżej 2, linia regresji z 30 zamkniętych tygodni. Pobrano ${esc(stan.data)}, ostatni tydzień od ${esc(stan.tydzien)}.</p>
            <div class="liczby">${u ? `<div><small>Dziś w akcjach</small><b>${num(u.u * 100, 0)} %</b><small>po ${num(u.u * 10)} % na spółkę${u.u < 1 ? ", reszta w gotówce" : ""}</small></div>` : ""}
            ${ok(stan.rynek) ? `<div><small>S&amp;P 500 i średnia z 10 miesięcy</small><b class="${kol(stan.rynek)}">${stan.rynek < 0 ? "poniżej" : "powyżej"} (${proc(stan.rynek, 1)})</b><small>${stan.rynek < 0 ? "rynek słaby, rozważ wstrzymanie zakupów" : "rynek mocny"}</small></div>` : ""}</div>
            ${tabela(top)}
            <details id="reszta"${reszta ? " open" : ""}><summary>Miejsca 11–30: nie kupuj, ale jeśli masz, trzymaj</summary>${tabela(r30)}</details>
            ${sprz.length ? `<h2 style="margin-top:16px">Twoje spółki do sprzedaży</h2>${tabela(sprz)}` : ""}
            ${stan.nowe.length ? `<p class="male">Zaznaczone po ostatnim pobraniu listy: ${stan.nowe.map((x) => esc(x.t)).join(", ")}. Pobierz listę, żeby zobaczyć, co z nimi zrobić.</p>` : ""}</section>
            <section><h2>Zasady (sprawdzaj raz w miesiącu)</h2><ol><li><b>Kup</b> 10 pierwszych, każdą za tyle samo.</li><li><b>Trzymaj</b>, dopóki spółka jest w pierwszej 30.</li>
            <li><b>Sprzedaj</b>, gdy wypadnie poza 30, beta dojdzie do 2 albo kapitalizacja spadnie poniżej 10 mld USD.</li><li><b>Zamień na lepszą</b> dopiero, gdy zwolni się miejsce: kup najwyżej stojącą spółkę z dziesiątki, której nie masz.</li></ol>
            <p class="mut male">W teście 2012–2026 lista dała ok. 26 % rocznie przy spadku ok. 26 %, ale zasady dobrano na tej samej historii, a bez 10 najlepszych spółek było 12 %. W latach 2008–2011 spadek wyniósł ok. 45 %. Informacja, nie porada inwestycyjna.</p></section>`;
    }

    // ---------- karta ----------
    const F = { kurs: "var(--tekst)", linia: "var(--s2)", tenkan: "#8b6fd6", chikou: "#8a8f99", qqq: "var(--s1)", spy: "var(--dobry)" };
    const cena = (x) => ok(x) ? num(x, x >= 100 ? 0 : x >= 10 ? 1 : 2) : "–", mies = (d) => `${d.slice(5, 7)}.${d.slice(0, 4)}`;
    const leg = (l) => `<div class="legenda">${l.map(([k, t]) => `<span style="--k:${k}">${t}</span>`).join("")}</div>`;
    const ZAKRESY = { 52: "1 rok", 104: "2 lata", 260: "5 lat" };
    let zakres = 260, tlo = true;   // tlo = QQQ i SPY na wykresach
    function wykresy(k) {
        // wszystko jako zmiana od pierwszego widocznego tygodnia (jak skala procentowa w TradingView): 1 = 0 %; skala logarytmiczna, więc linia regresji jest prosta
        const q = k.kurs, ik = k.ichimoku, n = q.x.length, od = Math.max(0, n - zakres), baza = q.c[od], x = q.x.slice(od), pr = (v) => Math.abs(v - 1) < 0.005 ? "0 %" : proc(v - 1);
        const sk = (v) => v && v.slice(od).map((y) => ok(y) ? y / baza : null);
        const indeks = (v) => { const w = v.slice(od), b = w.find(ok); return w.map((y) => ok(y) && b ? y / b : null); };
        const ost = (v) => v.filter(ok).slice(-1)[0], ohlc = { o: sk(q.o || q.c), h: sk(q.h), l: sk(q.l), c: sk(q.c) };
        const war = (v) => cena(v * baza), kurs = { v: ohlc.c, kolor: F.kurs, nazwa: "Kurs", bezLinii: true, fmt: (v) => `${war(v)} (${pr(v)})`, etykieta: `${k.t} ${pr(ost(ohlc.c))}` };
        const ind = tlo ? [["QQQ", q.qqq, F.qqq], ["SPY", q.spy, F.spy]].filter(([, v]) => v && v.some(ok)).map(([t, v, kolor]) => { const w = indeks(v); return { v: w, kolor, nazwa: t, szer: 1.6, etykieta: `${t} ${pr(ost(w))}` }; }) : [];
        const rys = (o) => WY.linia(Object.assign({ szer: 1180, wys: 420, prawy: 104, log: true, xfmt: mies, fmt: pr, kolorPodpisow: true, ohlc, xTicks: [0, 1, 2, 3, 4, 5].map((i) => Math.round(i * (o.x.length - 1) / 5)) }, o));
        const li = (v, kolor, nazwa, r) => Object.assign({ v: sk(v), kolor, nazwa, koniec: false, fmt: war }, r), legInd = ind.map((s) => [s.kolor, s.nazwa]);
        const w1 = q.linia ? rys({ tytul: "Kurs i linia regresji z 30 tygodni", x, serie: [...ind, li(q.linia, F.linia, "Linia", { szer: 3 }), kurs] })
            + leg([[F.kurs, "kurs (słupki tygodniowe)"], [F.linia, "linia regresji"], ...legInd]) + `<p>Linia ${k.kt < 0 ? "opada" : "rośnie"} o <b>${num(Math.abs(k.kt) * 100)} % na tydzień</b>. Kurs jest <b>${num(Math.abs(k.z) * 100, 0)} % ${k.z < 0 ? "pod" : "nad"} linią</b>.</p>` : '<p class="mut">Za mało notowań na linię z 30 tygodni.</p>';
        const w2 = ik ? rys({ tytul: "Ichimoku tygodniowe", x: ik.x.slice(od), chmura: { a: sk(ik.a), b: sk(ik.b) }, dzis: ik.n - 1 - od, serie: [...ind, li(ik.kijun, F.linia, "Kijun 26", { szer: 1.6 }), li(ik.tenkan, F.tenkan, "Tenkan 9", { szer: 1.3 }), li(ik.chikou, F.chikou, "Chikou", { szer: 1.1, przer: true }), kurs] })
            + leg([[F.kurs, "kurs (słupki tygodniowe)"], [F.linia, "Kijun 26"], [F.tenkan, "Tenkan 9"], [F.chikou, "Chikou"], ["color-mix(in srgb, var(--dobry) 35%, transparent)", "chmura"], ...legInd])
            + `<p>Kurs <b>${{ nad: "nad chmurą", pod: "pod chmurą", w: "w chmurze" }[ik.odczyt.chmura] || "– brak chmury"}</b>, Tenkan ${ik.odczyt.tenkan_nad ? "nad" : "pod"} Kijun. <span class="mut">Tylko podgląd, nie zmienia miejsca na liście.</span></p>` : '<p class="mut">Za mało notowań na Ichimoku.</p>';
        return `<section id="wykresy"><div class="nag"><h2>Kurs i linia z 30 tygodni</h2><span class="prawo oceny">${Object.entries(ZAKRESY).map(([z, t]) => `<button data-zakres="${z}" aria-pressed="${+z === zakres}">${t}</button>`).join("")}<label><input type="checkbox" id="tlo"${tlo ? " checked" : ""}> QQQ i SPY</label></span></div>
            <p class="mut male">Zmiana w procentach od ${esc(x[0])}, dla spółki i indeksów od tego samego tygodnia (z dywidendami).</p>${w1}<h2 style="margin-top:22px">Ichimoku (tygodnie)</h2>${w2}</section>`;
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
            <span class="prawo"><label><input type="checkbox" id="mam"${k.wpis.mam ? " checked" : ""}> mam tę spółkę</label><button id="odswiez">Odśwież</button></span></div>
            <p>${m ? `${m.m ? `<b>Miejsce ${m.m}</b> na liście` : `Nie ma jej na liście: <b>${esc(m.opis)}</b>`} ${pill(m)}` : '<span class="mut">Pobierz listę, żeby zobaczyć miejsce tej spółki.</span>'}</p>
            <p class="mut male">Dane z ${esc(k.pobrano)}.${k.stare ? ' <span class="blad">Brak połączenia, pokazuję ostatnio zapisane.</span>' : ""}${url(i.www) ? ` <a href="${esc(url(i.www))}" target="_blank" rel="noopener noreferrer">strona spółki</a>` : ""}</p></section>${wykresy(k)}${informacje(k)}${ai(k)}`;
    }

    // ---------- widok ----------
    function rysuj() {
        $("karty").innerHTML = [["", "Lista"], ...otwarte.map((t) => [t, t])].map(([t, n]) => `<span class="${t === widok ? "akt" : ""}"><button data-widok="${esc(t)}"${t === widok ? ' aria-current="page"' : ""}>${esc(n)}</button>${t ? `<button class="x" data-zamknij="${esc(t)}" aria-label="Zamknij ${esc(t)}">✕</button>` : ""}</span>`).join("");
        const z = stan && stan.zadanie;
        $("pobierz").disabled = !!(z && z.trwa);
        $("zad").hidden = !(z && (z.trwa || z.blad));
        if (z && z.trwa) $("zad").innerHTML = `<progress max="1" value="${z.postep}"></progress> <span class="mut">${esc(z.log)}</span>`;
        else if (z && z.blad) $("zad").innerHTML = `<span class="blad">Nie udało się pobrać listy: ${esc(z.blad)}</span>`;
        $("tresc").innerHTML = widok ? karta(widok) : lista();
    }
    async function odswiezStan(tylkoPasek) {
        try { stan = await api("stan"); } catch (e) { $("tresc").innerHTML = `<section><p class="blad">${esc(e.message)}</p></section>`; return; }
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
        else if (d.zamknij) { otwarte = otwarte.filter((t) => t !== d.zamknij); delete dane[d.zamknij]; if (widok === d.zamknij) widok = ""; await odswiezStan(); }
        else if (d.podp) otworz(d.podp);
        else if (b.id === "pobierz") { await api("pobierz", {}); odswiezStan(true); }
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
        if (e.target.id !== "mam") return;
        const t = widok, k = dane[t]; await zapisz("zapisz", { mam: e.target.checked, nazwa: k.info.nazwa, mc: k.info.mc });
        const o = $("odp").value, n = await api("karta?t=" + encodeURIComponent(t)); dane[t] = n; if (widok === t) { rysuj(); $("odp").value = o; }
    });
    document.addEventListener("toggle", (e) => { if (e.target.id === "reszta") reszta = e.target.open; }, true);
    $("szukaj").addEventListener("submit", (e) => { e.preventDefault(); nrSzuk++; otworz($("q").value); });
    setInterval(() => api("stan").catch(() => {}), 30000);   // znak życia dla trybu przeglądarki
    odswiezStan();
})();
