// Dit bestand bouwt de gedeelde navigatie en de footer voor alle pagina's.
// Een pagina toevoegen of wijzigen hoeft daardoor alleen nog hier te gebeuren.
//
// Gebruik in een pagina:
//   <div data-layout="nav"></div>          menubalk bovenaan, met daaronder de datumregel
//   <div data-layout="footer"></div>       footer (colofon)
// Een class of style op de placeholder wordt overgenomen op het element dat ervoor in de plaats komt.
// Met data-container="container" kies je een andere container voor de navigatie (standaard 2xl:container).
// Op mobiel en tablet blijft de menubalk bovenaan staan bij het scrollen; de datumregel
// staat los eronder en schuift wel mee weg (zie .navbar-top in style.scss).

(function () {
    const paginas = [
        { href: 'index.html', titel: 'Home' },
        { href: 'afleveringen.html', titel: 'Afleveringen' },
        { href: 'wrapped.html', titel: 'Wrapped', wrapped: true },
        { href: 'kaart.html', titel: 'Kaart' },
        { href: 'kalender.html', titel: 'Kalender' },
        { href: 'gasten.html', titel: 'Gasten' },
        { href: 'onderwerpen.html', titel: 'Onderwerpen' },
        { href: 'mijlpalen.html', titel: 'Mijlpalen' },
        { href: 'luisteren.html', titel: 'Luistertip' },
        { href: 'reeks.html', titel: 'Reeks' },
        { href: 'speeltuin.html', titel: 'Speeltuin' },
        { href: 'over.html', titel: 'Over' },
    ];

    const bestand = location.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
    const isActief = pagina => pagina.href.replace(/\.html$/, '') === bestand;

    // Wrapped is zichtbaar van 1 januari t/m eind februari, en natuurlijk altijd op de Wrapped-pagina zelf
    const maand = new Date().getMonth();
    const toonWrapped = maand <= 1 || bestand === 'wrapped';
    const zichtbaar = paginas.filter(p => !p.wrapped || toonWrapped);

    function klassen(pagina, basis) {
        return [basis, isActief(pagina) && 'active'].filter(Boolean).join(' ');
    }

    // Wrapped gaat over het vorige jaar: dat jaartal staat in een kadertje achter de naam
    const wrappedJaar = new Date().getFullYear() - 1;
    const naam = p => p.wrapped ? `${p.titel}<span class="kb-jaarlabel">${wrappedJaar}</span>` : p.titel;

    // Datum van vandaag voor de datumregel, met hoofdletter: "Maandag 9 november 2026"
    function vandaag() {
        const tekst = new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        return tekst.charAt(0).toUpperCase() + tekst.slice(1);
    }

    // Externe links staan los van de pagina's, in een eigen rij onderaan het uitgeklapte menu
    const externeLinks = [
        { href: 'https://bsky.app/profile/kbdata.nl', titel: 'Bluesky', icoon: 'bi-bluesky' },
        { href: 'https://kleineboodschap.com', titel: 'kleineboodschap.com', icoon: 'bi-mic' },
    ];

    // Naar de homepage altijd via "./" (het canonieke adres https://kbdata.nl/), niet via index.html:
    // anders vindt Google ook /index.html en meldt die als alternatieve pagina
    const link = href => href === 'index.html' ? './' : href;

    function nav(container) {
        const links = zichtbaar.map(p => `
                    <li class="nav-item"><a class="${klassen(p, 'nav-link')}" href="${link(p.href)}"${isActief(p) ? ' aria-current="page"' : ''}>${naam(p)}</a></li>`).join('');
        const extern = externeLinks.map(l => `
                        <li><a href="${l.href}" rel="nofollow noopener" target="_blank"><i class="bi ${l.icoon}" aria-hidden="true"></i>${l.titel}<i class="bi bi-box-arrow-up-right kb-menu-extern-pijl" aria-hidden="true"></i><span class="visually-hidden"> (opent in nieuw venster)</span></a></li>`).join('');
        return `
    <nav class="navbar navbar-top">
        <div class="${container}">
            <a class="navbar-brand" href="./" title="Kleine Boodschap Data, naar de homepage"><img src="assets/images/logo-licht.svg" alt="Logo" width="36" height="36"> <span
                    class="d-none md:d-inline-block">Kleine Boodschap Data</span><span
                    class="d-inline-block md:d-none">KB Data</span></a>
            <div class="kb-navknoppen d-flex align-items-center ms-auto">${instellingen()}
                <button class="kb-navknop kb-menuknop" type="button" data-bs-toggle="collapse"
                    data-bs-target="#navbarSupportedContent" aria-controls="navbarSupportedContent"
                    aria-expanded="false">Menu <i class="bi bi-list" aria-hidden="true"></i></button>
            </div>
            <div class="collapse navbar-collapse" id="navbarSupportedContent">
                <ul class="navbar-nav">${links}
                </ul>
                <div class="kb-menu-extern">
                    <ul aria-label="Buiten kbdata.nl">${extern}
                    </ul>
                </div>
            </div>
        </div>
    </nav>`;
    }

    // Datumregel onder de balk: los element, zodat hij bij het scrollen onder de (sticky) balk verdwijnt
    function datumregel(container) {
        return `
    <div class="kb-datumregel">
        <div class="${container}">
            <span class="d-none lg:d-inline">${vandaag()}</span>
            <span id="kbStand"></span>
        </div>
    </div>`;
    }

    // "Bijgewerkt tot en met aflevering N" in de datumregel
    function vulStand(element) {
        const plek = element.querySelector('#kbStand');
        if (!plek) return;
        fetch('episodes.json')
            .then(res => res.json())
            .then(data => {
                const hoogste = Math.max(...data.map(ep => parseInt(ep.id, 10)).filter(Number.isFinite));
                if (Number.isFinite(hoogste)) plek.textContent = `Bijgewerkt tot en met aflevering ${hoogste}`;
            })
            .catch(() => {});
    }

    // Tandwiel met instellingen: afspeelsnelheid (instellingen.js) en kleurmodus (theme.js)
    function instellingen() {
        const keuze = window.kbThema ? window.kbThema.keuze() : 'auto';
        const s = window.kbSnelheid || { MIN: 0.5, MAX: 3, STAP: 0.1, STANDAARD: 1, waarde: () => 1, formatteer: x => x + '×' };
        const snelheid = s.waarde();
        const opties = [
            { waarde: 'light', titel: 'Licht', icoon: 'bi-sun-fill' },
            { waarde: 'dark', titel: 'Donker', icoon: 'bi-moon-stars-fill' },
            { waarde: 'auto', titel: 'Systeem', icoon: 'bi-laptop' },
        ];
        const modusKnoppen = opties.map(o => `
                            <button type="button" class="btn kb-modusknop${o.waarde === keuze ? ' active' : ''}" data-kb-thema="${o.waarde}" aria-pressed="${o.waarde === keuze}"><i class="bi ${o.icoon}" aria-hidden="true"></i><span>${o.titel}</span></button>`).join('');
        // Hoog contrast en patronen (theme.js houdt de schakelaars daarna zelf bij)
        const t = window.kbThema;
        const schakelaars = [
            { optie: 'contrast', titel: 'Hoog contrast', uitleg: 'Sterkere kleuren, dikkere randen en onderstreepte links.', aan: t && t.contrast ? t.contrast() : false },
            { optie: 'patronen', titel: 'Patronen in grafieken', uitleg: 'Categorieën ook herkenbaar zonder kleur.', aan: t && t.patronen ? t.patronen() : false },
        ].map(o => `
                            <div class="form-field kb-schakelaar">
                                <div class="switch"><input type="checkbox" role="switch" switch id="kbOptie-${o.optie}" data-kb-optie="${o.optie}" aria-describedby="kbOptie-${o.optie}-uitleg"${o.aan ? ' checked' : ''}></div>
                                <label for="kbOptie-${o.optie}">${o.titel}</label>
                                <div class="kb-schakelaar-uitleg" id="kbOptie-${o.optie}-uitleg">${o.uitleg}</div>
                            </div>`).join('');
        const badge = snelheid !== s.STANDAARD
            ? `<span class="kb-snelheid-badge" aria-hidden="true">${s.formatteer(snelheid)}</span>` : '';
        return `
                <div class="kb-instellingenwrap">
                    <button class="kb-navknop" type="button" data-bs-toggle="menu" data-bs-placement="bottom-end" data-bs-auto-close="outside" aria-expanded="false" aria-label="Instellingen" title="Instellingen"><i class="bi bi-sliders2" aria-hidden="true"></i>${badge}</button>
                    <div class="menu kb-instellingen">
                        <div class="kb-instellingen-titel">Instellingen</div>
                        <div class="kb-instelling">
                            <div class="d-flex justify-content-between align-items-baseline">
                                <label for="kbSnelheid" class="kb-instelling-label">Afspeelsnelheid</label>
                                <output for="kbSnelheid" id="kbSnelheidWaarde" class="fw-semibold">${s.formatteer(snelheid)}</output>
                            </div>
                            <div class="form-range"><input type="range" class="form-range-input" id="kbSnelheid" min="${s.MIN}" max="${s.MAX}" step="${s.STAP}" value="${snelheid}" aria-describedby="kbSnelheidUitleg"></div>
                            <div class="kb-schaal kb-muted small" aria-hidden="true"><span style="left:0">${s.formatteer(s.MIN)}</span><span style="left:${(s.STANDAARD - s.MIN) / (s.MAX - s.MIN) * 100}%">${s.formatteer(s.STANDAARD)}</span><span style="left:100%">${s.formatteer(s.MAX)}</span></div>
                            <p id="kbSnelheidUitleg" class="kb-muted small mb-0 mt-3">Alle tijden op de site worden omgerekend naar jouw snelheid.</p>
                            <button type="button" class="btn btn-link btn-sm p-0 mt-1" id="kbSnelheidReset"${snelheid === s.STANDAARD ? ' hidden' : ''}>Terug naar ${s.formatteer(s.STANDAARD)}</button>
                        </div>
                        <div class="kb-instelling">
                            <div class="kb-instelling-label mb-3" id="kbModusLabel">Weergave</div>
                            <div class="kb-modusknoppen" role="group" aria-labelledby="kbModusLabel">${modusKnoppen}
                            </div>
                        </div>
                        <div class="kb-instelling" role="group" aria-labelledby="kbToegankelijkLabel">
                            <div class="kb-instelling-label mb-3" id="kbToegankelijkLabel">Toegankelijkheid</div>${schakelaars}
                        </div>
                        <div class="kb-instelling">
                            <button type="button" class="btn btn-link btn-sm p-0" data-kb-cookies>Cookie-instellingen</button>
                        </div>
                    </div>
                </div>`;
    }

    // Slider koppelen: waarde live tonen, pas toepassen als de bezoeker klaar is met schuiven
    function koppelInstellingen(element) {
        const slider = element.querySelector('#kbSnelheid');
        if (!slider || !window.kbSnelheid) return;
        const uitvoer = element.querySelector('#kbSnelheidWaarde');
        const reset = element.querySelector('#kbSnelheidReset');
        let wacht;
        slider.addEventListener('input', () => {
            uitvoer.textContent = kbSnelheid.formatteer(parseFloat(slider.value));
        });
        // 'change' komt bij loslaten, maar bij pijltjestoetsen bij elke stap: kort wachten
        slider.addEventListener('change', () => {
            clearTimeout(wacht);
            wacht = setTimeout(() => kbSnelheid.zet(slider.value), 600);
        });
        reset.addEventListener('click', () => kbSnelheid.zet(kbSnelheid.STANDAARD));
    }

    function footer() {
        return `
    <footer class="py-7 mt-auto">
        <div class="container d-flex flex-wrap justify-content-between gap-5">
            <p class="m-0" style="max-width: 40em"><strong>Kleine Boodschap Data</strong> is een onafhankelijk hobbyproject van <a href="https://sjorshartwijk.nl/" rel="noopener" target="_blank">Sjors Hartwijk</a>, zonder banden met de podcast of de Efteling. &copy; ${new Date().getFullYear()}</p>
            <div class="d-flex flex-wrap gap-1 column-gap-7">
                <a href="over.html">Over</a>
                <a href="https://bsky.app/profile/kbdata.nl" rel="noopener" target="_blank">Bluesky</a>
                <a href="#" data-kb-cookies>Cookies</a>
                <a href="https://kleineboodschap.com" rel="noopener" target="_blank">Kleine Boodschap</a>
            </div>
        </div>
    </footer>`;
    }

    function maak(html) {
        const sjabloon = document.createElement('template');
        sjabloon.innerHTML = html.trim();
        return sjabloon.content.firstElementChild;
    }

    // "Naar de inhoud": eerste link op de pagina, alleen zichtbaar als hij focus krijgt.
    // Zo hoeft wie met het toetsenbord werkt niet elke keer door het hele menu.
    function naarInhoud() {
        const link = maak('<a class="visually-hidden-focusable kb-naarinhoud" href="#inhoud">Naar de inhoud</a>');
        link.addEventListener('click', e => {
            const main = document.querySelector('main');
            if (!main) return;
            e.preventDefault();
            main.focus();
            main.scrollIntoView();
        });
        return link;
    }

    function plaats(placeholder) {
        const soort = placeholder.dataset.layout;
        const container = placeholder.dataset.container || '2xl:container';
        const html = soort === 'nav' ? nav(container)
            : soort === 'footer' ? footer()
            : null;
        if (!html) return;

        const element = maak(html);
        if (placeholder.className) element.classList.add(...placeholder.classList);
        if (placeholder.getAttribute('style')) element.setAttribute('style', placeholder.getAttribute('style'));
        placeholder.replaceWith(element);
        if (soort === 'nav') {
            element.before(naarInhoud());
            const regel = maak(datumregel(container));
            element.after(regel);
            koppelInstellingen(element);
            vulStand(regel);
        }
    }

    // Het doel van "Naar de inhoud" moet bestaan en focus kunnen krijgen: <main> krijgt een id
    // (als hij er nog geen heeft) en tabindex -1, en de link wijst daar rechtstreeks naar
    function koppelInhoud() {
        const main = document.querySelector('main');
        const link = document.querySelector('.kb-naarinhoud');
        if (!main || !link) return;
        if (!main.id) main.id = 'inhoud';
        main.setAttribute('tabindex', '-1');
        link.setAttribute('href', '#' + main.id);
    }

    function render() {
        document.querySelectorAll('[data-layout]').forEach(plaats);
        koppelInhoud();
    }

    // Direct renderen wat er al staat (de navigatie bovenaan, zonder verspringen),
    // en de rest zodra de pagina helemaal is ingeladen
    render();
    document.addEventListener('DOMContentLoaded', render);
})();
