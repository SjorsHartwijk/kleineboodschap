// Onderwerpen (onderwerpen.html): alle onderwerpen, thema's en reeksen met hun afleveringen.
// Per onderwerp een strookje met het aantal afleveringen per jaar. Een link naar een onderwerp
// gaat via het adres: onderwerpen.html#o-danse-macabre, #t-muziek of #r-mijmeren-met.
(function () {
    const $ = id => document.getElementById(id);
    const veilig = s => String(s).replace(/[&<>"']/g, t => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[t]));
    const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/&/g, ' en ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    // Per soort: het veld in episodes.json, het voorvoegsel in het adres en hoe je het noemt
    const SOORTEN = {
        onderwerpen: { veld: 'onderwerpen', prefix: 'o', enkel: 'onderwerp', meer: 'onderwerpen' },
        themas: { veld: 'themas', prefix: 't', enkel: 'thema', meer: "thema's" },
        reeksen: { veld: 'reeks', prefix: 'r', enkel: 'reeks', meer: 'reeksen' },
    };
    const PREFIX = Object.fromEntries(Object.entries(SOORTEN).map(([k, s]) => [s.prefix, k]));

    let afleveringen = [];           // gesorteerd op nummer
    const perId = new Map();
    let groepVan = new Map();        // onderwerp -> groep (uit onderwerpen.json)
    let groepVolgorde = [];
    let jaren = [];
    const staat = { soort: 'onderwerpen', sortering: 'aantal', metNieuws: true };

    const waarden = (ep, veld) => [].concat(ep[veld] || []).filter(Boolean);

    // Alle namen van één soort met hun afleveringen
    function verzamel(soort) {
        const { veld } = SOORTEN[soort];
        const map = new Map();
        for (const ep of afleveringen) {
            if (!staat.metNieuws && soort === 'onderwerpen' && ep.categorie === 'nieuws') continue;
            for (const naam of waarden(ep, veld)) {
                if (!map.has(naam)) map.set(naam, { naam, groep: soort === 'onderwerpen' ? (groepVan.get(naam) || 'Overig') : '', eps: [] });
                map.get(naam).eps.push(ep);
            }
        }
        return [...map.values()];
    }

    // Strookje: aantal afleveringen per jaar als kleine staafjes
    function strook(eps) {
        const telling = new Map(jaren.map(j => [j, 0]));
        eps.forEach(ep => { if (telling.has(ep.jaar)) telling.set(ep.jaar, telling.get(ep.jaar) + 1); });
        const max = Math.max(1, ...telling.values());
        const piek = [...telling].reduce((a, b) => b[1] > a[1] ? b : a);
        const tekst = [...telling].filter(([, n]) => n).map(([j, n]) => `${j}: ${n}`).join(', ');
        return `
            <span class="kb-jaarstrook" role="img" aria-label="Afleveringen per jaar: ${tekst}">
                <span class="kb-jaarstrook-staven" aria-hidden="true">${[...telling].map(([j, n]) =>
                    `<span style="--h:${n ? Math.max(12, Math.round(n / max * 100)) : 0}%" title="${j}: ${n}"${n === piek[1] && n ? ' class="is-piek"' : ''}></span>`).join('')}</span>
                <span class="kb-jaarstrook-jaren" aria-hidden="true"><span>${jaren[0]}</span><span>${jaren[jaren.length - 1]}</span></span>
            </span>`;
    }

    // Labeltjes met de afleveringen, met een streepje in de kleur van de categorie
    function labels(item) {
        return `<ul class="kb-afllabels" aria-label="Afleveringen over ${veilig(item.naam)}">${item.eps.map(ep =>
            `<li><button type="button" class="kb-afllabel kb-afllabel-cat" data-cat="${veilig(ep.categorie)}" data-afl="${ep.id}" title="${veilig(ep.titel)}" aria-label="Aflevering ${ep.id}: ${veilig(ep.titel)}">${ep.id}</button></li>`).join('')}</ul>`;
    }

    function rij(item) {
        const s = SOORTEN[staat.soort];
        return `
            <div class="list-group-item kb-gast kb-onderwerp" id="${s.prefix}-${slug(item.naam)}">
                <span class="kb-onderwerp-naam">${veilig(item.naam)}${staat.sortering !== 'groep' && item.groep ? ` <span class="small kb-muted">${veilig(item.groep)}</span>` : ''}</span>
                <span class="fw-semibold">${item.eps.length}×</span>
                ${strook(item.eps)}
                ${labels(item)}
            </div>`;
    }

    // Top 5 als staven, net als bij de gasten; gelijke stand deelt een plek
    function top5(items) {
        const plekVan = item => 1 + items.filter(g => g.eps.length > item.eps.length).length;
        const groepen = [];
        items.forEach(item => {
            const plek = plekVan(item);
            if (plek > 5) return;
            const g = groepen.find(x => x.aantal === item.eps.length);
            if (g) g.items.push(item); else groepen.push({ plek, aantal: item.eps.length, items: [item] });
        });
        const hoogste = groepen[0].aantal;
        const opsomming = n => n.length < 2 ? n[0] : n.slice(0, -1).join(', ') + ' en ' + n[n.length - 1];
        const s = SOORTEN[staat.soort];
        return `
            <ol class="kb-gastentop mb-7" aria-label="Top 5 ${s.meer}">
                ${groepen.map((g, i) => `
                    <li class="${i === 0 ? 'is-eerste' : ''}"${g.items.length === 1 ? ` id="${s.prefix}-${slug(g.items[0].naam)}"` : ''}>
                        <span class="kb-gastentop-plek">${g.plek}</span>
                        <span class="kb-gastentop-midden">
                            <span class="kb-gastentop-namen">${veilig(opsomming(g.items.map(x => x.naam)))}${g.items.length > 1 ? ' <span class="kb-muted small">(gedeeld)</span>' : ''}</span>
                            <span class="kb-gastentop-staaf" style="width: ${(g.aantal / hoogste * 100).toFixed(1)}%" aria-hidden="true"></span>
                            ${g.items.map(x => `${g.items.length > 1 ? `<span class="d-block small kb-muted mt-3" id="${s.prefix}-${slug(x.naam)}">${veilig(x.naam)}</span>` : ''}${strook(x.eps)}${labels(x)}`).join('')}
                        </span>
                        <span class="kb-gastentop-aantal">${g.aantal}×</span>
                    </li>`).join('')}
            </ol>`;
    }

    function render() {
        const s = SOORTEN[staat.soort];
        let items = verzamel(staat.soort);
        const groepKnop = document.querySelector('[data-sort="groep"]');
        groepKnop.hidden = staat.soort !== 'onderwerpen';
        if (groepKnop.hidden && staat.sortering === 'groep') staat.sortering = 'aantal';
        $('nieuwsKeuze').hidden = staat.soort !== 'onderwerpen';
        document.querySelectorAll('[data-sort]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === staat.sortering)));

        const opAantal = (a, b) => b.eps.length - a.eps.length || a.naam.localeCompare(b.naam, 'nl');
        const opNaam = (a, b) => a.naam.localeCompare(b.naam, 'nl');
        const aantalEps = new Set(items.flatMap(i => i.eps.map(ep => ep.id))).size;
        $('uitleg').textContent = items.length
            ? `${items.length} ${s.meer} in ${aantalEps} afleveringen${staat.soort === 'onderwerpen' && !staat.metNieuws ? ', zonder nieuws' : ''}.`
            : `Nog geen ${s.meer}.`;

        let html = '';
        if (staat.sortering === 'groep') {
            for (const groep of groepVolgorde) {
                const inGroep = items.filter(i => i.groep === groep).sort(opAantal);
                if (!inGroep.length) continue;
                html += `<h2 class="h4 mt-7 mb-3">${veilig(groep)}</h2><div class="list-group list-group-flush">${inGroep.map(rij).join('')}</div>`;
            }
        } else if (staat.sortering === 'alfabet') {
            html = `<div class="list-group list-group-flush">${items.sort(opNaam).map(rij).join('')}</div>`;
        } else if (items.length) {
            items.sort(opAantal);
            const plekVan = item => 1 + items.filter(g => g.eps.length > item.eps.length).length;
            html = top5(items) + `<div class="list-group list-group-flush">${items.filter(i => plekVan(i) > 5).map(rij).join('')}</div>`;
        }
        $('lijst').innerHTML = html;
    }

    function kiesSoort(soort) {
        staat.soort = soort;
        document.querySelectorAll('[data-soort]').forEach(b => {
            const aan = b.dataset.soort === soort;
            b.classList.toggle('active', aan);
            b.setAttribute('aria-pressed', String(aan));
        });
    }

    // Spring naar een onderwerp uit het adres (#o-…, #t-…, #r-…) en laat het even oplichten
    function volgAdres() {
        const m = location.hash.match(/^#([otr])-(.+)$/);
        if (!m) return;
        const soort = PREFIX[m[1]];
        if (soort !== staat.soort) kiesSoort(soort);
        if (soort === 'onderwerpen' && !staat.metNieuws) { staat.metNieuws = true; $('metNieuws').checked = true; }
        render();
        const doel = document.getElementById(`${m[1]}-${m[2]}`);
        if (!doel) return;
        const blok = doel.closest('li, .kb-onderwerp') || doel;
        blok.scrollIntoView({ block: 'center' });
        blok.classList.remove('is-gemarkeerd');
        void blok.offsetWidth; // animatie opnieuw starten
        blok.classList.add('is-gemarkeerd');
    }

    // Venster met de details van een aflevering, met links naar de andere onderwerpen
    const modal = $('afleveringModal');
    let opener = null;
    modal.addEventListener('hidden.bs.dialog', () => { if (opener && opener.isConnected) opener.focus(); });

    function toonAflevering(id, knop) {
        const ep = perId.get(String(id));
        if (!ep) return;
        opener = knop;
        const datum = new Date(ep.datum).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
        const linkjes = (soort, namen) => namen.map(n => `<a href="#${SOORTEN[soort].prefix}-${slug(n)}" data-sluit>${veilig(n)}</a>`).join(', ');
        const regel = (label, soort) => {
            const namen = waarden(ep, SOORTEN[soort].veld);
            return namen.length ? `<p class="mb-1"><span class="kb-muted">${label}:</span> ${linkjes(soort, namen)}</p>` : '';
        };
        $('afleveringModalTitel').textContent = `Aflevering ${ep.id}`;
        $('afleveringModalBody').innerHTML = `
            <p class="fw-semibold mb-3">${veilig(ep.titel)}</p>
            <p class="mb-3">${datum} · ${ep.tijd} minuten · <span class="badge ${veilig(ep.categorie)} kb-badge-tekst">${veilig(ep.categorie)}</span></p>
            ${regel(waarden(ep, 'onderwerpen').length === 1 ? 'Onderwerp' : 'Onderwerpen', 'onderwerpen')}
            ${regel(waarden(ep, 'themas').length === 1 ? 'Thema' : "Thema's", 'themas')}
            ${regel('Reeks', 'reeksen')}
            ${(ep.gasten || []).length ? `<p class="mb-0"><span class="kb-muted">${ep.gasten.length === 1 ? 'Gast' : 'Gasten'}:</span> ${ep.gasten.map(veilig).join(', ')}</p>` : ''}`;
        bootstrap.Dialog.getOrCreateInstance(modal).show();
    }

    // Een link naar een ander onderwerp in het venster: venster dicht, dan springen
    modal.addEventListener('click', e => {
        const link = e.target.closest('[data-sluit]');
        if (!link) return;
        e.preventDefault();
        opener = null;
        bootstrap.Dialog.getOrCreateInstance(modal).hide();
        history.replaceState(null, '', link.getAttribute('href'));
        volgAdres();
    });

    $('lijst').addEventListener('click', e => {
        const knop = e.target.closest('[data-afl]');
        if (knop) toonAflevering(knop.dataset.afl, knop);
    });
    document.querySelectorAll('[data-soort]').forEach(b => b.addEventListener('click', () => {
        kiesSoort(b.dataset.soort);
        history.replaceState(null, '', location.pathname);
        render();
    }));
    document.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
        staat.sortering = b.dataset.sort;
        render();
    }));
    $('metNieuws').addEventListener('change', e => { staat.metNieuws = e.target.checked; render(); });
    addEventListener('hashchange', volgAdres);

    Promise.all([
        fetch('episodes.json').then(r => { if (!r.ok) throw new Error('episodes.json'); return r.json(); }),
        fetch('onderwerpen.json').then(r => { if (!r.ok) throw new Error('onderwerpen.json'); return r.json(); }),
    ]).then(([eps, lijst]) => {
        afleveringen = eps.map(ep => ({ ...ep, jaar: Number(ep.datum.slice(0, 4)) })).sort((a, b) => Number(a.id) - Number(b.id));
        afleveringen.forEach(ep => perId.set(String(ep.id), ep));
        // Jaren met minstens vijf afleveringen, zodat het startjaar 2017 (één aflevering) het strookje niet oprekt
        const perJaar = new Map();
        afleveringen.forEach(ep => perJaar.set(ep.jaar, (perJaar.get(ep.jaar) || 0) + 1));
        const telt = [...perJaar].filter(([, n]) => n >= 5).map(([j]) => j);
        jaren = Array.from({ length: Math.max(...telt) - Math.min(...telt) + 1 }, (_, i) => Math.min(...telt) + i);
        groepVan = new Map(lijst.onderwerpen.map(o => [o.naam, o.groep]));
        groepVolgorde = [...new Set(lijst.onderwerpen.map(o => o.groep))];
        render();
        volgAdres();
    }).catch(() => {
        $('uitleg').textContent = 'De onderwerpen konden niet geladen worden. Probeer het later nog eens.';
    });
})();
