// Speeltuin: de bezoeker bouwt zelf een grafiek uit episodes.json, of vergelijkt twee reeksen.
// Alles wordt in de browser berekend. De instellingen staan in de adresbalk, zodat een grafiek
// te delen is (alleen keuzes zoals as, periode en categorie; nooit iets persoonlijks).
// Tijden zijn al omgerekend naar de gekozen afspeelsnelheid (zie instellingen.js).
// Kleuren komen uit de CSS (kbKleur, kbCategorieKleur in theme.js), zodat licht/donker vanzelf meegaat.

(function () {
    const CATEGORIEEN = ['achtergrond', 'nieuws', 'interview', 'reportage'];
    const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
    const WEEKDAGEN = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
    const X_NAMEN = { jaar: 'jaar', maand: 'maand', weekdag: 'weekdag', duur: 'duur', gasten: 'aantal gasten' };
    const Y_NAMEN = { aantal: 'Aantal afleveringen', gemiddeld: 'Gemiddelde duur', luistertijd: 'Totale luistertijd', gasten: 'Gastoptredens' };
    const Y_EENHEID = { aantal: '', gemiddeld: ' min', luistertijd: ' uur', gasten: '' };
    const SPLITS_NAMEN = { categorie: 'categorie', taal: 'taal', geen: '' };
    const TALEN = { nl: 'Nederlands', en: 'Engels' };
    // Optelbare waarden mogen gestapeld worden; een gemiddelde niet
    const OPTELBAAR = { aantal: true, luistertijd: true, gasten: true, gemiddeld: false };

    const $ = id => document.getElementById(id);
    const hoofdletter = t => t.charAt(0).toUpperCase() + t.slice(1);
    const getal = (n, d = 0) => n.toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
    const kleur = naam => (window.kbKleur && kbKleur(naam)) || '#154666';

    let afleveringen = [];
    let jaren = [];          // alle jaren met afleveringen
    let lopendJaar = null;   // het huidige jaar, als dat nog niet compleet is
    let laatsteVolle = null; // het laatste volledige jaar
    let eersteJaar = null;   // het eerste jaar met een redelijk aantal afleveringen
    let staat = {};
    const grafieken = { bouw: null, vergelijk: null };
    const tekenTeller = { bouw: 0, vergelijk: 0 };
    let laatsteBouw = null;      // gegevens van de laatst getekende grafiek (voor CSV en "Wat zie je?")
    let laatsteVergelijk = null;

    // ---------- Gegevens ----------
    function laad() {
        return fetch('episodes.json')
            .then(res => res.json())
            .then(data => data
                .map(ep => {
                    const datum = new Date(ep.datum);
                    return {
                        id: parseInt(ep.id, 10),
                        titel: ep.titel,
                        categorie: ep.categorie,
                        taal: ep.taal || 'nl',
                        minuten: parseFloat(ep.tijd),
                        datum,
                        jaar: datum.getFullYear(),
                        maand: datum.getMonth(),
                        weekdag: (datum.getDay() + 6) % 7,
                        gasten: Array.isArray(ep.gasten) ? ep.gasten.length : 0,
                        // Voor het filter "Alleen afleveringen over": o:Naam, t:Naam en r:Naam
                        over: [
                            ...(ep.onderwerpen || []).map(n => 'o:' + n),
                            ...(ep.themas || []).map(n => 't:' + n),
                            ...(ep.reeks ? ['r:' + ep.reeks] : []),
                        ],
                    };
                })
                .filter(ep => isFinite(ep.minuten) && !isNaN(ep.datum)));
    }

    // ---------- Staat en adresbalk ----------
    function standaard() {
        return {
            modus: 'bouw', soort: 'staaf', x: 'jaar', y: 'aantal', splits: 'categorie',
            van: eersteJaar, tot: laatsteVolle, lopend: false, over: '',
            aVan: eersteJaar, aTot: Math.min(eersteJaar + 1, laatsteVolle), aCat: 'alle',
            bVan: Math.max(laatsteVolle - 1, eersteJaar), bTot: laatsteVolle, bCat: 'alle',
        };
    }
    function leesAdres() {
        const s = standaard();
        const p = new URLSearchParams(location.search);
        const kies = (k, toegestaan) => { const v = p.get(k); if (v && toegestaan.includes(v)) s[k] = v; };
        const jaar = k => { const v = parseInt(p.get(k), 10); if (jaren.includes(v)) s[k] = v; };
        kies('modus', ['bouw', 'vergelijk']);
        kies('soort', ['staaf', 'lijn', 'verdeling', 'spreiding']);
        kies('x', Object.keys(X_NAMEN));
        kies('y', Object.keys(Y_NAMEN));
        kies('splits', Object.keys(SPLITS_NAMEN));
        ['van', 'tot', 'aVan', 'aTot', 'bVan', 'bTot'].forEach(jaar);
        kies('aCat', ['alle'].concat(CATEGORIEEN));
        kies('bCat', ['alle'].concat(CATEGORIEEN));
        if (p.get('lopend') === '1' && lopendJaar) s.lopend = true;
        const over = p.get('over');
        if (over && afleveringen.some(ep => ep.over.includes(over))) s.over = over;
        return s;
    }
    function schrijfAdres() {
        const p = new URLSearchParams();
        p.set('modus', staat.modus);
        if (staat.modus === 'bouw') {
            ['soort', 'x', 'y', 'splits', 'van', 'tot'].forEach(k => p.set(k, staat[k]));
            if (staat.lopend) p.set('lopend', '1');
            if (staat.over) p.set('over', staat.over);
        } else {
            ['aVan', 'aTot', 'aCat', 'bVan', 'bTot', 'bCat'].forEach(k => p.set(k, staat[k]));
        }
        history.replaceState(null, '', location.pathname + '?' + p.toString());
    }

    // ---------- Formulier vullen en uitlezen ----------
    function vulJaren(select, lijst, labelVan) {
        select.innerHTML = lijst.map(j => `<option value="${j}">${labelVan ? labelVan(j) : j}</option>`).join('');
    }
    function jaarLabel(j) { return j === lopendJaar ? `${j} (tot nu)` : String(j); }

    function zetFormulier() {
        document.querySelectorAll('[data-modus]').forEach(k => {
            const actief = k.dataset.modus === staat.modus;
            k.classList.toggle('active', actief);
            k.setAttribute('aria-pressed', actief);
        });
        $('bouw').hidden = staat.modus !== 'bouw';
        $('vergelijk').hidden = staat.modus !== 'vergelijk';

        document.querySelectorAll('[data-soort]').forEach(k => k.setAttribute('aria-pressed', k.dataset.soort === staat.soort));
        $('kiesX').value = staat.x;
        $('kiesY').value = staat.y;
        $('kiesSplits').value = staat.splits;
        $('kiesVan').value = staat.van;
        $('kiesTot').value = staat.tot;
        $('kiesLopend').checked = staat.lopend;
        $('kiesOver').value = staat.over;

        // Bij verdeling en spreiding liggen sommige keuzes vast
        const verdeling = staat.soort === 'verdeling', spreiding = staat.soort === 'spreiding';
        $('kiesX').disabled = verdeling;
        $('kiesY').disabled = verdeling || spreiding;
        const notitie = $('vastNotitie');
        notitie.hidden = !(verdeling || spreiding);
        notitie.textContent = verdeling
            ? 'Een verdeling toont altijd hoeveel afleveringen er per kwartier aan duur zijn.'
            : spreiding ? 'Een spreiding toont elke aflevering als punt, met de duur verticaal.' : '';

        ['a', 'b'].forEach(r => {
            $(r + 'Van').value = staat[r + 'Van'];
            $(r + 'Tot').value = staat[r + 'Tot'];
            $(r + 'Cat').value = staat[r + 'Cat'];
        });
    }

    function leesFormulier() {
        staat.x = $('kiesX').value;
        staat.y = $('kiesY').value;
        staat.splits = $('kiesSplits').value;
        staat.van = parseInt($('kiesVan').value, 10);
        staat.tot = parseInt($('kiesTot').value, 10);
        staat.lopend = $('kiesLopend').checked;
        staat.over = $('kiesOver').value;
        if (staat.van > staat.tot) [staat.van, staat.tot] = [staat.tot, staat.van];
        ['a', 'b'].forEach(r => {
            let van = parseInt($(r + 'Van').value, 10), tot = parseInt($(r + 'Tot').value, 10);
            if (van > tot) [van, tot] = [tot, van];
            staat[r + 'Van'] = van;
            staat[r + 'Tot'] = tot;
            staat[r + 'Cat'] = $(r + 'Cat').value;
        });
    }

    // ---------- Bouw je grafiek: berekenen ----------
    function inPeriode(ep) {
        if (staat.over && !ep.over.includes(staat.over)) return false;
        if (ep.jaar >= staat.van && ep.jaar <= staat.tot) return true;
        return staat.lopend && ep.jaar === lopendJaar;
    }

    function bakjes(x, eps) {
        if (x === 'jaar') {
            const lijst = jaren.filter(j => (j >= staat.van && j <= staat.tot) || (staat.lopend && j === lopendJaar));
            return { sleutels: lijst, labels: lijst.map(String), van: ep => ep.jaar };
        }
        if (x === 'maand') return { sleutels: MAANDEN.map((_, i) => i), labels: MAANDEN, van: ep => ep.maand };
        if (x === 'weekdag') return { sleutels: WEEKDAGEN.map((_, i) => i), labels: WEEKDAGEN, van: ep => ep.weekdag };
        if (x === 'gasten') return { sleutels: [0, 1, 2, 3, 4, 5], labels: ['0', '1', '2', '3', '4', '5+'], van: ep => Math.min(ep.gasten, 5) };
        // duur: per kwartier, tot en met het langste kwartier
        const max = Math.max(0, ...eps.map(ep => Math.floor(ep.minuten / 15)));
        const sleutels = Array.from({ length: max + 1 }, (_, i) => i);
        return { sleutels, labels: sleutels.map(i => `${i * 15}–${i * 15 + 15}`), van: ep => Math.floor(ep.minuten / 15) };
    }

    function splitsingen(eps) {
        if (staat.splits === 'categorie') {
            return CATEGORIEEN.filter(c => eps.some(ep => ep.categorie === c))
                .map(c => ({ sleutel: c, naam: hoofdletter(c), past: ep => ep.categorie === c, kleur: () => kbCategorieKleur(c) }));
        }
        if (staat.splits === 'taal') {
            return Object.keys(TALEN).filter(t => eps.some(ep => ep.taal === t))
                .map((t, i) => ({ sleutel: t, naam: TALEN[t], past: ep => ep.taal === t, kleur: () => kleur(i === 0 ? 'primary' : 'cat-nieuws') }));
        }
        return [{ sleutel: 'alle', naam: 'Alle afleveringen', past: () => true, kleur: () => kleur('primary') }];
    }

    function waarde(y, groep) {
        if (y === 'aantal') return groep.n;
        if (y === 'gemiddeld') return groep.n ? Math.round(groep.minuten / groep.n) : null;
        if (y === 'luistertijd') return Math.round(groep.minuten / 6) / 10;
        return groep.gasten;
    }

    function berekenBouw() {
        const eps = afleveringen.filter(inPeriode);
        const soort = staat.soort;
        const x = soort === 'verdeling' ? 'duur' : staat.x;
        const y = soort === 'verdeling' ? 'aantal' : staat.y;
        const reeksen = splitsingen(eps);
        if (soort === 'spreiding') {
            const xVan = {
                jaar: ep => ep.jaar + (ep.datum - new Date(ep.jaar, 0, 1)) / (365.25 * 864e5),
                maand: ep => ep.maand + (ep.datum.getDate() - 1) / 31,
                weekdag: ep => ep.weekdag,
                duur: ep => ep.jaar + (ep.datum - new Date(ep.jaar, 0, 1)) / (365.25 * 864e5),
                gasten: ep => ep.gasten,
            }[x];
            return {
                soort, x: x === 'duur' ? 'jaar' : x, y: 'duur', eps, reeksen: reeksen.map(r => ({
                    ...r, punten: eps.filter(r.past).map(ep => ({ x: xVan(ep), y: Math.round(ep.minuten), ep })),
                })),
            };
        }
        const b = bakjes(x, eps);
        const tabel = reeksen.map(r => {
            const groepen = b.sleutels.map(() => ({ n: 0, minuten: 0, gasten: 0 }));
            eps.filter(r.past).forEach(ep => {
                const i = b.sleutels.indexOf(b.van(ep));
                if (i < 0) return;
                groepen[i].n++;
                groepen[i].minuten += ep.minuten;
                groepen[i].gasten += ep.gasten;
            });
            return { ...r, groepen, waarden: groepen.map(g => waarde(y, g)) };
        });
        // Totaal per bakje (voor "Wat zie je?"): optellen, of het gemiddelde over alles
        const totaal = b.sleutels.map((_, i) => {
            const g = tabel.reduce((s, r) => ({ n: s.n + r.groepen[i].n, minuten: s.minuten + r.groepen[i].minuten, gasten: s.gasten + r.groepen[i].gasten }), { n: 0, minuten: 0, gasten: 0 });
            return { ...g, waarde: waarde(y, g) };
        });
        return { soort, x, y, eps, labels: b.labels, reeksen: tabel, totaal };
    }

    // ---------- Bouw je grafiek: tekst ----------
    function titelBouw(r) {
        if (r.soort === 'verdeling') return 'Verdeling van de duur' + overTekst() + (staat.splits !== 'geen' ? `, gesplitst op ${SPLITS_NAMEN[staat.splits]}` : '');
        if (r.soort === 'spreiding') return `Duur van elke aflevering${overTekst()}, per ${X_NAMEN[r.x]}`;
        return `${Y_NAMEN[r.y]} per ${X_NAMEN[r.x]}` + overTekst() + (staat.splits !== 'geen' ? `, gesplitst op ${SPLITS_NAMEN[staat.splits]}` : '');
    }
    // " over Danse Macabre", " met thema Muziek" of " in de reeks Mijmeren met"
    function overTekst() {
        if (!staat.over) return '';
        const [soort, naam] = [staat.over.slice(0, 1), staat.over.slice(2)];
        return soort === 't' ? ` met thema ${naam}` : soort === 'r' ? ` in de reeks ${naam}` : ` over ${naam}`;
    }
    function periodeTekst() {
        const tot = staat.lopend && lopendJaar ? `${lopendJaar} (tot nu)` : staat.tot;
        return staat.van === tot ? String(staat.van) : `${staat.van} tot en met ${tot}`;
    }

    function watZieBouw(r) {
        if (!r.eps.length) return 'Er zijn geen afleveringen in deze periode.';
        if (r.soort === 'spreiding') {
            const langste = r.eps.reduce((a, b) => b.minuten > a.minuten ? b : a);
            const kortste = r.eps.reduce((a, b) => b.minuten < a.minuten ? b : a);
            return `De langste aflevering is ${langste.titel} (${Math.round(langste.minuten)} min, ${langste.jaar}); de kortste ${kortste.titel} (${Math.round(kortste.minuten)} min).`;
        }
        const eenheid = Y_EENHEID[r.y];
        const metWaarde = r.totaal.map((t, i) => ({ label: r.labels[i], waarde: t.waarde, n: t.n })).filter(t => t.waarde !== null && t.n > 0);
        if (!metWaarde.length) return 'Er zijn geen afleveringen in deze periode.';
        const hoogste = metWaarde.reduce((a, b) => b.waarde > a.waarde ? b : a);
        const fmt = v => getal(v, r.y === 'luistertijd' ? 1 : 0) + eenheid;
        if (r.soort === 'verdeling') return `De meeste afleveringen duren ${hoogste.label} minuten (${getal(hoogste.waarde)}).`;
        const zinnen = [`Het hoogst: ${r.x === 'duur' ? hoogste.label + ' minuten' : hoogste.label} met ${fmt(hoogste.waarde)}.`];
        if (r.x === 'jaar' && metWaarde.length > 1) {
            const eerste = metWaarde[0], laatste = metWaarde[metWaarde.length - 1];
            zinnen.push(`Van ${eerste.label} naar ${laatste.label}: ${fmt(eerste.waarde)} → ${fmt(laatste.waarde)}.`);
        }
        return zinnen.join(' ');
    }

    function waarschuwingenBouw(r) {
        const lijst = [];
        if (r.soort !== 'spreiding') {
            if (r.y === 'gemiddeld') {
                const dun = [];
                r.reeksen.forEach(s => s.groepen.forEach((g, i) => {
                    if (g.n > 0 && g.n < 5) dun.push(`${staat.splits !== 'geen' ? s.naam.toLowerCase() + ' ' : ''}${r.labels[i]} (${g.n})`);
                }));
                if (dun.length) lijst.push(`Weinig afleveringen bij ${dun.slice(0, 4).join(', ')}${dun.length > 4 ? ' en meer' : ''}. Een gemiddelde is daar onbetrouwbaar.`);
            } else if (['jaar', 'maand', 'weekdag'].includes(r.x) && staat.splits !== 'geen') {
                r.reeksen.forEach(s => {
                    const max = Math.max(...s.groepen.map(g => g.n));
                    if (max > 0 && max < 10) lijst.push(`${s.naam}: minder dan 10 per ${X_NAMEN[r.x]}. Kleine verschillen zeggen hier weinig.`);
                });
            }
        }
        if (r.y === 'gasten' || staat.x === 'gasten') lijst.push('Gasten staan alleen bij achtergrond- en interviewafleveringen; bij nieuws en reportages tellen ze niet mee.');
        if (staat.lopend && lopendJaar) lijst.push(`${lopendJaar} is nog niet compleet.`);
        return lijst;
    }

    function toonWaarschuwingen(el, lijst) {
        el.innerHTML = lijst.map(t => `
            <div class="kb-waarschuwing" role="note">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3l9 16H3z"></path><path d="M12 10v4M12 17h0"></path></svg>
                <p>${t}</p>
            </div>`).join('');
    }

    // ---------- Grafieken tekenen ----------
    function teken(soort, canvas, config) {
        const nr = ++tekenTeller[soort];
        if (grafieken[soort]) { grafieken[soort].destroy(); grafieken[soort] = null; }
        return kbGrafiek(canvas, config).then(g => {
            if (nr !== tekenTeller[soort]) { g.destroy(); return null; }
            grafieken[soort] = g;
            return g;
        });
    }

    function configBouw(r) {
        const eenheid = Y_EENHEID[r.y];
        if (r.soort === 'spreiding') {
            const xTicks = {
                jaar: v => Number.isInteger(v) ? v : '',
                maand: v => Number.isInteger(v) ? MAANDEN[v] || '' : '',
                weekdag: v => WEEKDAGEN[v] || '',
                gasten: v => Number.isInteger(v) ? v : '',
            }[r.x];
            return {
                type: 'scatter',
                data: { datasets: r.reeksen.map(s => ({ label: s.naam, data: s.punten, backgroundColor: s.kleur, borderColor: s.kleur, pointRadius: 3, pointHoverRadius: 6 })) },
                options: {
                    responsive: true, maintainAspectRatio: false,
                    plugins: {
                        legend: { display: staat.splits !== 'geen', position: 'top', align: 'start' },
                        tooltip: { callbacks: { label: c => `${c.raw.ep.id}: ${c.raw.ep.titel} · ${c.raw.y} min · ${c.raw.ep.datum.toLocaleDateString('nl-NL')}` } },
                    },
                    scales: {
                        x: { type: 'linear', ticks: { callback: xTicks, stepSize: 1 }, title: { display: true, text: hoofdletter(X_NAMEN[r.x]) } },
                        y: { beginAtZero: true, ticks: { callback: v => v + ' min' } },
                    },
                },
            };
        }
        const gestapeld = r.soort !== 'lijn' && OPTELBAAR[r.y] && staat.splits !== 'geen';
        const lijn = r.soort === 'lijn';
        const totaalPerReeks = s => s.waarden.reduce((t, v) => t + (v || 0), 0);
        return {
            type: lijn ? 'line' : 'bar',
            data: {
                labels: r.labels,
                datasets: r.reeksen.map(s => ({
                    label: OPTELBAAR[r.y] && staat.splits !== 'geen' ? `${s.naam} (${getal(totaalPerReeks(s), r.y === 'luistertijd' ? 1 : 0)}${eenheid})` : s.naam,
                    data: s.waarden,
                    backgroundColor: s.kleur,
                    borderColor: s.kleur,
                    pointBackgroundColor: s.kleur,
                    borderWidth: lijn ? 2 : 0,
                    tension: .25,
                    spanGaps: true,
                    categoryPercentage: r.soort === 'verdeling' ? 1 : .8,
                    barPercentage: r.soort === 'verdeling' ? .9 : .85,
                })),
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { display: staat.splits !== 'geen', position: 'top', align: 'start' },
                    tooltip: {
                        filter: item => item.raw !== null,
                        callbacks: { label: c => `${c.dataset.label.replace(/ \(.*\)$/, '')}: ${getal(c.raw, r.y === 'luistertijd' ? 1 : 0)}${eenheid}` },
                    },
                },
                scales: {
                    x: { stacked: gestapeld, title: { display: r.x === 'duur', text: 'minuten' }, ticks: { maxRotation: 0, autoSkip: true } },
                    y: { stacked: gestapeld, beginAtZero: true, ticks: { precision: 0, callback: v => getal(v) + eenheid } },
                },
            },
        };
    }

    function tekenBouw() {
        const r = berekenBouw();
        laatsteBouw = r;
        const titel = titelBouw(r);
        $('grafiekTitel').textContent = titel;
        $('grafiekSub').textContent = `${periodeTekst()} · ${getal(r.eps.length)} ${r.eps.length === 1 ? 'aflevering' : 'afleveringen'}`;
        $('watZie').textContent = watZieBouw(r);
        toonWaarschuwingen($('waarschuwingen'), waarschuwingenBouw(r));
        const canvas = $('speelGrafiek');
        canvas.setAttribute('aria-label', `${titel}, ${periodeTekst()}. ${watZieBouw(r)}`);
        document.querySelectorAll('[data-vraag]').forEach(k => k.setAttribute('aria-pressed', k.dataset.vraag === staat.vraag));
        teken('bouw', canvas, () => configBouw(r));
    }

    // ---------- Vergelijk twee reeksen ----------
    function reeksStat(r) {
        const van = staat[r + 'Van'], tot = staat[r + 'Tot'], cat = staat[r + 'Cat'];
        const eps = afleveringen.filter(ep => ep.jaar >= van && ep.jaar <= tot && (cat === 'alle' || ep.categorie === cat));
        const minuten = eps.reduce((s, ep) => s + ep.minuten, 0);
        const aandeel = {};
        CATEGORIEEN.forEach(c => { aandeel[c] = eps.length ? Math.round(eps.filter(ep => ep.categorie === c).length / eps.length * 100) : 0; });
        return {
            van, tot, cat, eps, n: eps.length, uur: minuten / 60,
            gemiddeld: eps.length ? minuten / eps.length : 0,
            gasten: eps.reduce((s, ep) => s + ep.gasten, 0),
            jaren: tot - van + 1,
            loopt: lopendJaar !== null && tot === lopendJaar,
            aandeel,
        };
    }
    function reeksNaam(s) {
        const periode = s.van === s.tot ? jaarLabel(s.van) : `${s.van}–${s.tot === lopendJaar ? s.tot + ' (tot nu)' : s.tot}`;
        return `${periode} · ${s.cat === 'alle' ? 'alle categorieën' : s.cat}`;
    }
    function verschil(a, b) {
        if (!a) return '–';
        const p = Math.round((b - a) / a * 100);
        return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p) + '%';
    }

    function tekenVergelijk() {
        const A = reeksStat('a'), B = reeksStat('b');
        $('kopA').innerHTML = `<span class="kb-reeksstip kb-reeksstip-a" aria-hidden="true"></span>Reeks A · ${reeksNaam(A)}`;
        $('kopB').innerHTML = `<span class="kb-reeksstip kb-reeksstip-b" aria-hidden="true"></span>Reeks B · ${reeksNaam(B)}`;
        const rijen = [
            ['Afleveringen', A.n, B.n, v => getal(v)],
            ['Totale luistertijd', A.uur, B.uur, v => getal(Math.round(v)) + ' uur'],
            ['Gemiddelde duur', A.gemiddeld, B.gemiddeld, v => getal(Math.round(v)) + ' min'],
        ];
        // Gasten staan alleen bij achtergrond en interview; anders is de vergelijking scheef
        const metGasten = c => c === 'alle' || c === 'achtergrond' || c === 'interview';
        if (metGasten(A.cat) && metGasten(B.cat)) rijen.push(['Gastoptredens', A.gasten, B.gasten, v => getal(v)]);
        const ongelijk = A.jaren !== B.jaren;
        if (ongelijk) {
            rijen.push(['Afleveringen per jaar', A.n / A.jaren, B.n / B.jaren, v => getal(v, 1)]);
            rijen.push(['Luistertijd per jaar', A.uur / A.jaren, B.uur / B.jaren, v => getal(Math.round(v)) + ' uur']);
        }
        laatsteVergelijk = { A, B, rijen };
        $('kerncijfers').innerHTML = rijen.map(([naam, a, b, fmt]) => `
            <tr>
                <th scope="row">${naam}</th>
                <td class="text-end">${fmt(a)}</td>
                <td class="text-end">${fmt(b)}</td>
                <td class="text-end fw-semibold">${verschil(a, b)}</td>
            </tr>`).join('');

        const notities = [];
        if (ongelijk) notities.push(`De reeksen zijn niet even lang (${A.jaren} tegen ${B.jaren} ${B.jaren === 1 ? 'jaar' : 'jaar'}). Vergelijk daarom vooral de cijfers per jaar en de gemiddelde duur.`);
        else notities.push(`Beide reeksen beslaan ${A.jaren} ${A.jaren === 1 ? 'jaar' : 'jaar'}, dus de getallen zijn direct te vergelijken.`);
        [['A', A], ['B', B]].forEach(([naam, s]) => { if (s.n > 0 && s.n < 20) notities.push(`Reeks ${naam} heeft maar ${s.n} afleveringen: verschillen zeggen dan weinig.`); });
        if (A.loopt || B.loopt) notities.push(`${lopendJaar} is nog niet compleet.`);
        notities.push('Gastoptredens tellen alleen bij achtergrond- en interviewafleveringen.');
        $('vergelijkNotities').innerHTML = notities.map(t => `<p class="small kb-muted mb-3">${t}</p>`).join('');

        // Zin in gewone taal
        const zinnen = [];
        if (A.n && B.n) {
            const dn = B.n - A.n;
            zinnen.push(dn === 0 ? 'Beide reeksen hebben evenveel afleveringen.' : `Reeks B heeft ${getal(Math.abs(dn))} ${Math.abs(dn) === 1 ? 'aflevering' : 'afleveringen'} ${dn > 0 ? 'meer' : 'minder'} dan reeks A (${verschil(A.n, B.n)}).`);
            const dg = Math.round((B.gemiddeld - A.gemiddeld) / A.gemiddeld * 100);
            zinnen.push(dg === 0 ? 'De gemiddelde duur is gelijk.' : `Een aflevering duurt in reeks B gemiddeld ${Math.abs(dg)}% ${dg > 0 ? 'langer' : 'korter'} (${getal(Math.round(A.gemiddeld))} tegen ${getal(Math.round(B.gemiddeld))} min).`);
        } else {
            zinnen.push('Een van de reeksen heeft geen afleveringen. Kies een andere periode of categorie.');
        }
        const beideAlle = A.cat === 'alle' && B.cat === 'alle';
        if (beideAlle && A.n && B.n) {
            const grootste = CATEGORIEEN.map(c => ({ c, a: A.aandeel[c], b: B.aandeel[c] })).reduce((x, y) => Math.abs(y.b - y.a) > Math.abs(x.b - x.a) ? y : x);
            if (grootste.a !== grootste.b) zinnen.push(`Het grootste verschil in aandeel: ${grootste.c} (${grootste.a}% tegen ${grootste.b}%).`);
        }
        $('vergelijkWatZie').textContent = zinnen.join(' ');

        // Verdeling over de categorieën: alleen als beide reeksen alle categorieën bevatten
        $('verdelingVlak').hidden = !beideAlle;
        $('verdelingLeeg').hidden = beideAlle;
        $('verdelingSub').hidden = !beideAlle;
        document.querySelectorAll('#vergelijk [data-actie="png"]').forEach(k => { k.disabled = !beideAlle; });
        if (!beideAlle) {
            tekenTeller.vergelijk++;
            if (grafieken.vergelijk) { grafieken.vergelijk.destroy(); grafieken.vergelijk = null; }
            return;
        }
        const canvas = $('vergelijkGrafiek');
        canvas.setAttribute('aria-label', 'Aandeel per categorie. ' + CATEGORIEEN.map(c => `${c} ${A.aandeel[c]} procent tegen ${B.aandeel[c]}`).join(', ') + '.');
        teken('vergelijk', canvas, () => ({
            type: 'bar',
            data: {
                labels: CATEGORIEEN.map(hoofdletter),
                datasets: [
                    { label: 'Reeks A', data: CATEGORIEEN.map(c => A.aandeel[c]), backgroundColor: () => kleur('reeks-a') },
                    { label: 'Reeks B', data: CATEGORIEEN.map(c => B.aandeel[c]), backgroundColor: () => kleur('reeks-b') },
                ],
            },
            options: {
                indexAxis: 'y', responsive: true, maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top', align: 'start' },
                    tooltip: { callbacks: { label: c => `${c.dataset.label}: ${c.raw}%` } },
                },
                scales: { x: { beginAtZero: true, max: 100, ticks: { callback: v => v + '%' } } },
            },
        }));
    }

    function teken_() {
        schrijfAdres();
        if (staat.modus === 'bouw') tekenBouw(); else tekenVergelijk();
    }

    // ---------- Voorbeeldvragen en snelkeuzes ----------
    const VRAGEN = {
        groei: { soort: 'staaf', x: 'jaar', y: 'aantal', splits: 'categorie', over: '' },
        langer: { soort: 'lijn', x: 'jaar', y: 'gemiddeld', splits: 'geen', over: '' },
        dag: { soort: 'staaf', x: 'weekdag', y: 'aantal', splits: 'categorie', over: '' },
        interview: { soort: 'verdeling', x: 'duur', y: 'aantal', splits: 'categorie', over: '' },
    };
    function snelkeuze(naam) {
        if (naam === 'beginnu') Object.assign(staat, { aVan: eersteJaar, aTot: Math.min(eersteJaar + 1, laatsteVolle), aCat: 'alle', bVan: Math.max(laatsteVolle - 1, eersteJaar), bTot: laatsteVolle, bCat: 'alle' });
        if (naam === 'achtergrondnieuws') Object.assign(staat, { aVan: eersteJaar, aTot: laatsteVolle, aCat: 'achtergrond', bVan: eersteJaar, bTot: laatsteVolle, bCat: 'nieuws' });
        if (naam === 'jaren') Object.assign(staat, { aVan: laatsteVolle - 1, aTot: laatsteVolle - 1, aCat: 'alle', bVan: laatsteVolle, bTot: laatsteVolle, bCat: 'alle' });
        document.querySelectorAll('[data-preset]').forEach(k => k.setAttribute('aria-pressed', k.dataset.preset === naam));
    }

    // ---------- Downloaden en delen ----------
    function status(knop, tekst) {
        const el = knop.closest('.kb-speelacties').querySelector('[data-status]');
        el.textContent = tekst;
        clearTimeout(el._wis);
        el._wis = setTimeout(() => { el.textContent = ''; }, 4000);
    }
    function bestandsnaam(ext) {
        const deel = staat.modus === 'bouw'
            ? `${staat.soort}-${staat.x}-${staat.y}-${staat.splits}`
            : `vergelijk-${staat.aVan}-${staat.aTot}-${staat.aCat}-${staat.bVan}-${staat.bTot}-${staat.bCat}`;
        return `kleine-boodschap-${deel}.${ext}`;
    }
    function download(naam, url) {
        const a = document.createElement('a');
        a.href = url;
        a.download = naam;
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    // Afbeelding: de grafiek op de achtergrondkleur van de site, met titel en bron
    function downloadAfbeelding(knop) {
        const g = grafieken[staat.modus];
        if (!g) { status(knop, 'Er is nog geen grafiek om te downloaden.'); return; }
        const titel = staat.modus === 'bouw' ? $('grafiekTitel').textContent : `Verdeling over de categorieën: reeks A tegen reeks B`;
        const sub = staat.modus === 'bouw' ? $('grafiekSub').textContent : `A: ${reeksNaam(laatsteVergelijk.A)} · B: ${reeksNaam(laatsteVergelijk.B)}`;
        const schaal = 2, marge = 32 * schaal, kop = 84 * schaal, voet = 36 * schaal;
        const bron = g.canvas;
        const doek = document.createElement('canvas');
        doek.width = bron.width + marge * 2;
        doek.height = bron.height + kop + voet;
        const ctx = doek.getContext('2d');
        ctx.fillStyle = kleur('bg') || '#FBF7EE';
        ctx.fillRect(0, 0, doek.width, doek.height);
        ctx.fillStyle = kleur('text') || '#1B2A36';
        ctx.font = `700 ${26 * schaal}px Alegreya, serif`;
        ctx.fillText(titel, marge, marge + 20 * schaal);
        ctx.fillStyle = kleur('muted') || '#4A5B68';
        ctx.font = `${14 * schaal}px Geist, system-ui, sans-serif`;
        ctx.fillText(sub, marge, marge + 46 * schaal);
        ctx.drawImage(bron, marge, kop);
        ctx.fillText('Bron: kbdata.nl', marge, doek.height - 14 * schaal);
        download(bestandsnaam('png'), doek.toDataURL('image/png'));
        status(knop, 'Afbeelding gedownload.');
    }

    function csvVeld(v) { const t = String(v ?? ''); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }
    function downloadCsv(knop) {
        let regels;
        if (staat.modus === 'bouw') {
            const r = laatsteBouw;
            if (r.soort === 'spreiding') {
                regels = [['id', 'titel', 'datum', 'categorie', 'duur_minuten', 'gasten']].concat(
                    r.eps.map(ep => [ep.id, ep.titel, ep.datum.toISOString().slice(0, 10), ep.categorie, Math.round(ep.minuten), ep.gasten]));
            } else {
                regels = [[X_NAMEN[r.x]].concat(r.reeksen.map(s => s.naam))].concat(
                    r.labels.map((l, i) => [l].concat(r.reeksen.map(s => s.waarden[i] === null ? '' : s.waarden[i]))));
            }
        } else {
            const v = laatsteVergelijk;
            regels = [['gegeven', `reeks A (${reeksNaam(v.A)})`, `reeks B (${reeksNaam(v.B)})`]].concat(
                v.rijen.map(([naam, a, b]) => [naam, Math.round(a * 10) / 10, Math.round(b * 10) / 10]),
                CATEGORIEEN.map(c => [`aandeel ${c} (%)`, v.A.aandeel[c], v.B.aandeel[c]]));
        }
        const tekst = '﻿' + regels.map(r => r.map(csvVeld).join(';')).join('\n');
        const url = URL.createObjectURL(new Blob([tekst], { type: 'text/csv;charset=utf-8' }));
        download(bestandsnaam('csv'), url);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        status(knop, 'CSV gedownload.');
    }

    function kopieerLink(knop) {
        const url = location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url)
                .then(() => status(knop, 'Link gekopieerd.'))
                .catch(() => status(knop, 'Kopiëren lukte niet. Kopieer de link uit de adresbalk.'));
        } else {
            status(knop, 'Kopiëren lukte niet. Kopieer de link uit de adresbalk.');
        }
    }

    // ---------- Starten ----------
    function koppel() {
        document.querySelectorAll('[data-modus]').forEach(k => k.addEventListener('click', () => {
            staat.modus = k.dataset.modus; zetFormulier(); teken_();
        }));
        document.querySelectorAll('[data-soort]').forEach(k => k.addEventListener('click', () => {
            staat.soort = k.dataset.soort; staat.vraag = null; zetFormulier(); teken_();
        }));
        ['kiesX', 'kiesY', 'kiesSplits', 'kiesVan', 'kiesTot', 'kiesLopend', 'kiesOver'].forEach(id => $(id).addEventListener('change', () => {
            leesFormulier(); staat.vraag = null; zetFormulier(); teken_();
        }));
        ['aVan', 'aTot', 'aCat', 'bVan', 'bTot', 'bCat'].forEach(id => $(id).addEventListener('change', () => {
            leesFormulier();
            document.querySelectorAll('[data-preset]').forEach(k => k.setAttribute('aria-pressed', 'false'));
            zetFormulier(); teken_();
        }));
        document.querySelectorAll('[data-vraag]').forEach(k => k.addEventListener('click', () => {
            Object.assign(staat, VRAGEN[k.dataset.vraag]); staat.vraag = k.dataset.vraag; zetFormulier(); teken_();
        }));
        document.querySelectorAll('[data-preset]').forEach(k => k.addEventListener('click', () => {
            snelkeuze(k.dataset.preset); zetFormulier(); teken_();
        }));
        document.querySelectorAll('[data-actie]').forEach(k => k.addEventListener('click', () => {
            if (k.dataset.actie === 'png') downloadAfbeelding(k);
            if (k.dataset.actie === 'csv') downloadCsv(k);
            if (k.dataset.actie === 'link') kopieerLink(k);
        }));
        document.getElementById('bouwKeuzes').addEventListener('submit', e => e.preventDefault());
        // Andere kleurmodus, contrast of patronen: opnieuw tekenen met de nieuwe kleuren
        document.addEventListener('kb-thema', () => teken_());
    }

    // Keuzelijst "Alleen afleveringen over": onderwerpen, thema's en reeksen, met het aantal afleveringen
    function vulOver() {
        const telling = new Map();
        afleveringen.forEach(ep => ep.over.forEach(w => telling.set(w, (telling.get(w) || 0) + 1)));
        const veilig = s => String(s).replace(/[&<>"]/g, t => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[t]));
        const groep = (prefix, label) => {
            const namen = [...telling].filter(([w]) => w.startsWith(prefix + ':')).sort((a, b) => a[0].localeCompare(b[0], 'nl'));
            return namen.length ? `<optgroup label="${label}">${namen.map(([w, n]) => `<option value="${veilig(w)}">${veilig(w.slice(2))} (${n})</option>`).join('')}</optgroup>` : '';
        };
        $('kiesOver').innerHTML = '<option value="">Alle afleveringen</option>' + groep('o', 'Onderwerpen') + groep('t', "Thema's") + groep('r', 'Reeksen');
    }

    function start() {
        laad().then(data => {
            afleveringen = data;
            jaren = [...new Set(data.map(ep => ep.jaar))].sort((a, b) => a - b);
            const nu = new Date().getFullYear();
            lopendJaar = jaren.includes(nu) ? nu : null;
            const volle = jaren.filter(j => j !== lopendJaar);
            laatsteVolle = volle[volle.length - 1];
            // Het startjaar 2017 had maar één aflevering: begin bij het eerste jaar met minstens 5
            eersteJaar = volle.find(j => data.filter(ep => ep.jaar === j).length >= 5) || volle[0];

            vulJaren($('kiesVan'), volle);
            vulJaren($('kiesTot'), volle);
            if (lopendJaar) $('kiesLopendLabel').innerHTML = `${lopendJaar} meetellen <span class="kb-muted">(nog niet compleet)</span>`;
            else $('kiesLopend').closest('.form-field').hidden = true;
            ['a', 'b'].forEach(r => {
                vulJaren($(r + 'Van'), jaren, jaarLabel);
                vulJaren($(r + 'Tot'), jaren, jaarLabel);
                $(r + 'Cat').innerHTML = '<option value="alle">Alle categorieën</option>' + CATEGORIEEN.map(c => `<option value="${c}">${hoofdletter(c)}</option>`).join('');
            });

            vulOver();
            staat = leesAdres();
            staat.vraag = Object.keys(VRAGEN).find(v => Object.entries(VRAGEN[v]).every(([k, w]) => staat[k] === w)) || null;
            zetFormulier();
            koppel();
            teken_();
        }).catch(fout => {
            console.error('Speeltuin kon niet geladen worden:', fout);
            $('watZie').textContent = 'De gegevens konden niet geladen worden. Probeer het later opnieuw.';
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
