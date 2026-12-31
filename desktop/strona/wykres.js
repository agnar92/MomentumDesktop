/* Wykresy SVG bez bibliotek: słupki (z wartościami ujemnymi), linia z pasmem i kursorem, mini-słupki.
   Kolory przez zmienne CSS (--s1 niebieski, --s2 pomarańczowy, --strata, --siatka, --os, --tekst2). */
"use strict";
(function (root) {
    const ok = (x) => typeof x === "number" && Number.isFinite(x);
    const esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

    // na telefonie węższy układ współrzędnych, żeby tekst osi nie malał przy skalowaniu SVG do ekranu
    const szerokosc = (o) => {
        const w = o.szer || 560;
        if (WY.waski) return Math.min(w, 400);   // plik na telefon
        return typeof root.matchMedia === "function" && root.matchMedia("(max-width: 760px)").matches ? Math.min(w, 400) : w;
    };

    // podziałki osi logarytmicznej: 1, 2, 5 × 10^n w zakresie (najwyżej ~6)
    function podzialkiLog(min, max) {
        let out = [];
        for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) [1, 2, 5].forEach((m) => { const v = m * Math.pow(10, e); if (v >= min * 0.8 && v <= max * 1.25) out.push(v); });
        if (out.length < 4 && max / min < 5) out = podzialki(min, max).filter((v) => v > 0);   // wąski zakres: zwykłe podziałki, bo 1-2-5 daje jedną lub dwie
        const w = out.filter((v) => v >= min / 1.05 && v <= max * 1.05);   // podziałki daleko poza danymi robiły puste miejsce
        if (w.length >= 3) out = w;
        while (out.length > 6) out = out.filter((_, i) => i % 2 === 0);
        return out.length >= 2 ? out : [min, max];
    }

    // ładne podziałki osi
    function podzialki(min, max, n = 4) {
        if (min === max) { max = min + 1; }
        const krok0 = (max - min) / n, p = Math.pow(10, Math.floor(Math.log10(krok0)));
        const krok = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= krok0) || p * 10;
        const a = Math.floor(min / krok) * krok, out = [];
        for (let v = a; v <= max + krok * 0.001; v += krok) out.push(+v.toFixed(10));
        if (out[out.length - 1] < max) out.push(out[out.length - 1] + krok);
        return out;
    }

    // słupek: zaokrąglony koniec danych (4px), kwadratowy przy linii bazowej
    function slupekPath(x, y0, y1, w) {
        const r = Math.min(4, w / 2, Math.abs(y1 - y0));
        if (y1 <= y0) return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
        return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
    }

    /** Słupki: o = {etykiety, wartosci, kolor:'var(--s1)', kolory:[per słupek], fmt, tytul, wys, podpis:[indeksy z etykietą], poziom:{v,nazwa}, limit:[min,max] — wartości poza zakresem przycięte, z podpisem prawdziwej wartości} */
    function slupki(o) {
        const W = szerokosc(o), H = o.wys || 220, L = 52, R = 10, T = 22, B = 26;
        const lim = o.limit || [-Infinity, Infinity], tnij = (x) => Math.max(lim[0], Math.min(lim[1], x));
        const v = o.wartosci.map((x) => ok(x) ? x : null), dane = v.filter(ok).map(tnij);
        if (!dane.length) return '<p class="mut">Brak danych do wykresu.</p>';
        const zakres = o.poziom && ok(o.poziom.v) ? dane.concat([o.poziom.v]) : dane;
        const ticks = podzialki(Math.min(0, ...zakres), Math.max(0, ...zakres));
        const lo = ticks[0], hi = ticks[ticks.length - 1], sy = (y) => T + (H - T - B) * (1 - (y - lo) / (hi - lo));
        const n = v.length, pas = (W - L - R) / n, bw = Math.min(24 * 1.6, pas * 0.6), y0 = sy(0);
        const fmt = o.fmt || ((x) => String(x));
        const etyk = new Set(o.podpis || [n - 1]);
        const dl = Math.max(...o.etykiety.map((e) => String(e).length)) * 6.2 + 6, co = Math.max(1, Math.ceil(dl / pas));
        let s = `<svg class="wyk" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.tytul || "wykres słupkowy")}">`;
        ticks.forEach((t) => { s += `<line x1="${L}" x2="${W - R}" y1="${sy(t)}" y2="${sy(t)}" class="siatka"/><text x="${L - 8}" y="${sy(t) + 4}" class="os-t" text-anchor="end">${esc(fmt(t, true))}</text>`; });
        v.forEach((x, i) => {
            const cx = L + pas * i + pas / 2;
            if ((n - 1 - i) % co === 0) s += `<text x="${cx}" y="${H - 8}" class="os-t" text-anchor="middle">${esc(o.etykiety[i])}</text>`;
            if (x == null) return;
            const y1 = sy(tnij(x)), przyc = tnij(x) !== x, kol = x < 0 ? "var(--strata)" : ((o.kolory && o.kolory[i]) || o.kolor || "var(--s1)");
            s += `<g class="cel" data-tip="${esc(o.etykiety[i] + ": " + fmt(x))}"><rect x="${L + pas * i}" y="${T}" width="${pas}" height="${H - T - B}" fill="transparent"/>`;
            s += `<path d="${slupekPath(cx - bw / 2, y0, y1, bw)}" fill="${kol}"/></g>`;
            if (etyk.has(i) || przyc) s += `<text x="${cx}" y="${x < 0 ? y1 + 14 : y1 - 6}" class="wart" text-anchor="middle">${przyc ? (x < 0 ? "↓ " : "↑ ") : ""}${esc(fmt(x))}</text>`;
        });
        if (o.poziom && ok(o.poziom.v)) s += `<line x1="${L}" x2="${W - R}" y1="${sy(o.poziom.v)}" y2="${sy(o.poziom.v)}" class="poziom"/><text x="${L + 4}" y="${sy(o.poziom.v) - 6}" class="os-t">${esc(o.poziom.nazwa)}</text>`;
        s += `<line x1="${L}" x2="${W - R}" y1="${y0}" y2="${y0}" class="baza"/></svg>`;
        return s;
    }

    /** Linie GLB (Green Line Breakout): poziomo na szczycie wszech czasów, którego kurs nie pobił przez co najmniej `min` kolejnych okresów (3 miesiące), od szczytu do przebicia.
        `c` = zamknięcia (null = brak), `przed` = szczyt sprzed początku serii {v, temu: ile okresów wcześniej} → [{i0, i1 (miejsce przecięcia, także ułamkowe), v, akt: jeszcze nieprzebita}]. Tylko podgląd. */
    function glb(c, min, przed) {
        const out = [];
        let v = przed ? przed.v : null, i0 = przed ? -przed.temu : 0, k = c.length - 1;
        while (k >= 0 && !ok(c[k])) k--;
        for (let i = 0; i <= k; i++) {
            if (!ok(c[i]) || (v != null && c[i] <= v)) continue;
            if (v != null && i - 1 - i0 >= min) out.push({ i0, i1: i > 0 && ok(c[i - 1]) && c[i - 1] < v ? i - 1 + (v - c[i - 1]) / (c[i] - c[i - 1]) : i, v, akt: false });
            v = c[i]; i0 = i;
        }
        if (v != null && k - i0 >= min) out.push({ i0, i1: k, v, akt: true });
        return out;
    }
    /** Linie widoczne w oknie zaczynającym się od `od` (indeksy względem okna, lewy koniec przycięty). */
    const glbOkno = (l, od) => l.filter((x) => x.i1 > od).map((x) => Object.assign({}, x, { i0: Math.max(0, x.i0 - od), i1: x.i1 - od }));
    /** Linie GLB jednego zakresu: `tyg` = {d, c} (tygodnie), `mies` = {od, c} (miesiące od debiutu); długi zakres liczy się z miesięcy, krótki z tygodni i szczytu z wcześniejszych miesięcy. */
    function glbZakres(dlugi, tyg, mies, od) {
        if (dlugi) return glbOkno(glb(mies.c, 3), od);
        let przed = null;
        if (mies && mies.c && mies.c.length) {
            const m0 = +tyg.d[0].slice(0, 4) * 12 + +tyg.d[0].slice(5, 7) - (+mies.od.slice(0, 4) * 12 + +mies.od.slice(5));   // ile miesięcy historii jest przed pierwszym tygodniem
            mies.c.slice(0, Math.max(0, m0)).forEach((v, i) => { if (ok(v) && (!przed || v > przed.v)) przed = { v, temu: Math.max(1, Math.round((m0 - i - 0.5) * 4.35)) }; });
        }
        return glbOkno(glb(tyg.c, 13, przed), od);
    }

    /** Linia: o = {x:[etykiety], serie:[{v, kolor, nazwa, przer}], pasmo:{dol,gora}, poziomy:[{v, nazwa}], odcinki:[{i0, i1, v}] (zielone, poziome), fmt, tytul, wys, xfmt} */
    function linia(o) {
        const W = szerokosc(o), H = o.wys || 240, L = 56, R = o.prawy || 64, T = 16, B = 26;
        const wszystkie = [];
        o.serie.forEach((s) => s.v.forEach((x) => ok(x) && wszystkie.push(x)));
        if (o.pasmo) [o.pasmo.dol, o.pasmo.gora].forEach((a) => a.forEach((x) => ok(x) && wszystkie.push(x)));
        (o.poziomy || []).forEach((p) => ok(p.v) && wszystkie.push(p.v));
        if (o.ohlc) [o.ohlc.h, o.ohlc.l].forEach((a) => a.forEach((x) => ok(x) && wszystkie.push(x)));
        const szczyt = Math.max(...wszystkie), odc = (o.odcinki || []).filter((p) => p.v <= szczyt * 1.4);   // linia dużo nad wykresem spłaszczyłaby kurs, więc jej nie rysujemy
        odc.forEach((p) => wszystkie.push(p.v));
        if (wszystkie.length < 2) return '<p class="mut">Brak danych do wykresu.</p>';
        const mn = Math.min(...wszystkie), mx = Math.max(...wszystkie);
        // o.log: skala logarytmiczna (np. kurs, który urósł kilkadziesiąt razy) — podziałki 1-2-5 × 10^n
        const log = o.log && mn > 0;
        const ticks = log ? podzialkiLog(mn, mx) : podzialki(mn, mx);
        const tr = log ? Math.log10 : (y) => y, n = o.x.length;
        const lo = log ? tr(Math.min(mn, ticks[0])) : ticks[0], hi = log ? tr(Math.max(mx, ticks[ticks.length - 1])) : ticks[ticks.length - 1];
        const sx = (i) => L + (W - L - R) * (n > 1 ? i / (n - 1) : 0.5), sy = (y) => T + (H - T - B) * (1 - (tr(y) - lo) / (hi - lo));
        const fmt = o.fmt || ((x) => String(x));
        const sciezka = (arr) => { let d = "", pen = false; arr.forEach((x, i) => { if (ok(x)) { d += (pen ? "L" : "M") + sx(i).toFixed(1) + "," + sy(x).toFixed(1); pen = true; } else pen = false; }); return d; };
        let s = `<svg class="wyk" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.tytul || "wykres liniowy")}">`;
        ticks.forEach((t) => { s += `<line x1="${L}" x2="${W - R}" y1="${sy(t)}" y2="${sy(t)}" class="siatka"/><text x="${L - 8}" y="${sy(t) + 4}" class="os-t" text-anchor="end">${esc(fmt(t, true))}</text>`; });
        const xs0 = o.xTicks || [0, Math.round((n - 1) / 2), n - 1], xs = [];
        // przerzedź podpisy osi x, które by na siebie nachodziły (zawsze zostaje ostatni)
        for (let j = xs0.length - 1; j >= 0; j--) {
            const i = xs0[j], d = String((o.xfmt || String)(o.x[i])).length * 6.2 + 8;
            if (!xs.length || sx(xs[xs.length - 1]) - sx(i) >= d) xs.push(i);
        }
        xs.forEach((i) => { s += `<text x="${sx(i)}" y="${H - 8}" class="os-t" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${esc((o.xfmt || String)(o.x[i]))}</text>`; });
        if (o.pasmo) {
            const g = o.pasmo.gora, d = o.pasmo.dol, ix = g.map((_, i) => i).filter((i) => ok(g[i]) && ok(d[i])), pk = (a) => (i) => `${sx(i).toFixed(1)},${sy(a[i]).toFixed(1)}`;
            if (ix.length > 1) s += `<path d="M${ix.map(pk(g)).join("L")}L${ix.slice().reverse().map(pk(d)).join("L")}Z" class="pasmo"/><path d="${sciezka(g)}" class="pasmo-kr"/><path d="${sciezka(d)}" class="pasmo-kr"/>`;
        }
        (o.poziomy || []).forEach((p) => { if (!ok(p.v)) return; s += `<line x1="${L}" x2="${W - R}" y1="${sy(p.v)}" y2="${sy(p.v)}" class="poziom"/><text x="${W - R + 6}" y="${sy(p.v) + 4}" class="os-t">${esc(p.nazwa)}</text>`; });
        // o.ohlc {o, h, l, c}: słupki (kreska min–maks, z lewej otwarcie, z prawej zamknięcie)
        if (o.ohlc) {
            const b = o.ohlc, w = Math.min(3, (W - L - R) / n * 0.42);
            for (let i = 0; i < b.c.length; i++) {
                if (![b.o[i], b.h[i], b.l[i], b.c[i]].every(ok)) continue;
                const x = sx(i), p = (v) => sy(v).toFixed(1);
                s += `<path d="M${x.toFixed(1)},${p(b.h[i])}V${p(b.l[i])}M${(x - w).toFixed(1)},${p(b.o[i])}H${x.toFixed(1)}M${x.toFixed(1)},${p(b.c[i])}H${(x + w).toFixed(1)}" class="${b.c[i] >= b.o[i] ? "sl-g" : "sl-d"}"/>`;
            }
        }
        odc.forEach((p) => { s += `<path d="M${sx(p.i0).toFixed(1)},${sy(p.v).toFixed(1)}H${sx(p.i1).toFixed(1)}" class="glb" fill="none" stroke="var(--dobry)" stroke-width="2.5" stroke-linecap="round"/>`; });
        const konce = [];   // podpisy na końcach linii, rozsunięte tak, żeby na siebie nie zachodziły
        o.serie.forEach((se) => {
            const kl = se.klasa ? ` class="${se.klasa}"` : "";
            if (!se.bezLinii) s += `<path${kl} d="${sciezka(se.v)}" fill="none" stroke="${se.kolor}" stroke-width="${se.szer || 2}" stroke-linejoin="round" stroke-linecap="round"${se.przer ? ' stroke-dasharray="5 4"' : ""}/>`;
            let k = se.v.length - 1; while (k >= 0 && !ok(se.v[k])) k--;
            if (k >= 0 && se.koniec !== false) {
                s += `<circle cx="${sx(k)}" cy="${sy(se.v[k])}" r="4.5" fill="${se.kolor}" class="kropka ${se.klasa || ""}"/>`;
                if (se.nazwa) konce.push({ x: sx(k) + 8, y: sy(se.v[k]) + 4, t: se.etykieta || fmt(se.v[k]), k: se.kolor, kl: se.klasa || "" });
            }
        });
        konce.sort((a, b) => a.y - b.y).forEach((e, i) => { if (i) e.y = Math.max(e.y, konce[i - 1].y + 14); });
        konce.forEach((e) => { s += `<text x="${e.x}" y="${e.y}" class="wart ${e.kl}" style="fill:${o.kolorPodpisow ? e.k : ""}">${esc(e.t)}</text>`; });
        // o.punkty: zaznaczone miejsca z podpisem (np. „tu dół kanału przebija cenę zakupu”, s. 234)
        (o.punkty || []).forEach((p) => { if (!ok(p.v) || p.i < 0 || p.i > n - 1) return;
            s += `<circle cx="${sx(p.i)}" cy="${sy(p.v)}" r="4.5" class="punkt"/><text x="${sx(p.i)}" y="${sy(p.v) + 18}" class="os-t punkt-t" text-anchor="middle">${esc(p.tekst)}</text>`; });
        // warstwa kursora
        const dane = JSON.stringify({ x: o.x.map((x) => (o.xfmt || String)(x)), s: o.serie.map((se) => ({ n: se.nazwa || "", v: se.v.map((x) => ok(x) ? (se.fmt || fmt)(x) : null), y: se.v.map((x) => ok(x) ? +sy(x).toFixed(1) : null), k: se.kolor })), L, R, W, T, B, H });
        s += `<g class="kursor" style="display:none"><line y1="${T}" y2="${H - B}" class="krzyz"/></g>`;
        s += `<rect class="trafienie" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" data-linia='${esc(dane)}'/></svg>`;
        return s;
    }

    /** Mini-słupki do tabeli (bez osi). */
    function mini(wartosci, kolor) {
        const v = (wartosci || []).map((x) => ok(x) ? x : null), d = v.filter(ok);
        if (d.length < 2) return '<span class="mut">–</span>';
        const W = 64, H = 22, max = Math.max(0, ...d), min = Math.min(0, ...d), span = max - min || 1, bw = W / v.length - 2;
        const y0 = H * max / span;
        let s = `<svg class="mini" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">`;
        v.forEach((x, i) => { if (x == null) return; const h = Math.max(1, Math.abs(x) / span * H); s += `<rect x="${i * (bw + 2)}" y="${x >= 0 ? y0 - h : y0}" width="${bw}" height="${h}" rx="1.5" fill="${x < 0 ? "var(--strata)" : kolor}"/>`; });
        return s + "</svg>";
    }

    /** Mini-wykres do tabeli: kurs z 30 tygodni i prosta regresji (skala logarytmiczna). l = [początek, koniec] linii. */
    function miniLinia(c, l) {
        const W = 132, H = 38, y = c.concat(l).map(Math.log), mn = Math.min(...y), sp = Math.max(...y) - mn || 1;
        const sx = (i) => 3 + (W - 6) * i / (c.length - 1), sy = (v) => H - 4 - (H - 8) * (Math.log(v) - mn) / sp, k = c.length - 1;
        return `<svg class="mini" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path d="M${sx(0)},${sy(l[0]).toFixed(1)}L${sx(k)},${sy(l[1]).toFixed(1)}" stroke="var(--s2)" stroke-width="2.5" stroke-linecap="round"/><path d="M${c.map((v, i) => `${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join("L")}" fill="none" stroke="var(--tekst)" stroke-width="1.4" stroke-linejoin="round"/><circle cx="${sx(k)}" cy="${sy(c[k]).toFixed(1)}" r="2.6" fill="var(--tekst)"/></svg>`;
    }

    // wspólny dymek: elementy z data-tip i warstwa kursora linii
    function podlacz(doc) {
        if (!doc || doc.getElementById("dymek")) return;
        const tip = doc.createElement("div"); tip.id = "dymek"; tip.setAttribute("role", "tooltip"); doc.body.appendChild(tip);
        const pokaz = (html, e) => { tip.innerHTML = html; tip.style.display = "block"; const r = tip.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY + 14; if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14; if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14; tip.style.left = x + "px"; tip.style.top = y + "px"; };
        const ukryj = () => { tip.style.display = "none"; doc.querySelectorAll(".kursor").forEach((k) => { k.style.display = "none"; }); };
        doc.addEventListener("mousemove", (e) => {
            const cel = e.target.closest && e.target.closest("[data-tip]");
            if (cel) { pokaz(esc(cel.dataset.tip), e); return; }
            const t = e.target.closest && e.target.closest("[data-linia]");
            if (t) {
                const d = JSON.parse(t.dataset.linia), svg = t.ownerSVGElement, r = svg.getBoundingClientRect();
                const xv = (e.clientX - r.left) / r.width * d.W, n = d.x.length;
                const i = Math.max(0, Math.min(n - 1, Math.round((xv - d.L) / (d.W - d.L - d.R) * (n - 1))));
                const px = d.L + (d.W - d.L - d.R) * (n > 1 ? i / (n - 1) : 0.5);
                const k = svg.querySelector(".kursor"); k.style.display = ""; k.querySelector("line").setAttribute("x1", px); k.querySelector("line").setAttribute("x2", px);
                k.querySelectorAll("circle").forEach((c) => c.remove());
                d.s.forEach((se) => { if (se.y[i] != null) { const c = doc.createElementNS("http://www.w3.org/2000/svg", "circle"); c.setAttribute("cx", px); c.setAttribute("cy", se.y[i]); c.setAttribute("r", 4.5); c.setAttribute("fill", se.k); c.setAttribute("class", "kropka"); k.appendChild(c); } });
                pokaz(`<b>${esc(d.x[i])}</b>` + d.s.filter((se) => se.v[i] != null).map((se) => `<div><span class="klucz" style="background:${se.k}"></span>${esc(se.n)} <b>${esc(se.v[i])}</b></div>`).join(""), e);
                return;
            }
            ukryj();
        });
        doc.addEventListener("mouseleave", ukryj);
    }

    const WY = { glb, glbZakres, slupki, linia, mini, miniLinia, podzialki, podlacz };
    if (typeof module !== "undefined" && module.exports) module.exports = WY;
    else { root.WY = WY; if (root.document) root.addEventListener("DOMContentLoaded", () => podlacz(root.document)); }
})(typeof window !== "undefined" ? window : this);
