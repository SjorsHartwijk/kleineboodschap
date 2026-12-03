// Haalt nieuwe afleveringen op uit de RSS-feed van Kleine Boodschap, voegt ze toe aan
// afleveringen.csv en zet de csv om naar episodes.json. De lastmod van de homepage in
// sitemap.xml wordt op het huidige tijdstip gezet. Bij interviews en achtergrondafleveringen
// vraagt het script naar de gasten (kolom 'gasten', gescheiden door ';'). Daarna stelt het
// onderwerpen en thema's voor uit de vaste lijst in onderwerpen.json; de reeks volgt uit de
// titel. Tot slot vraagt het script of de commit mag plaatsvinden.
//
//   node update.js               nieuwe afleveringen toevoegen, daarna vragen om te committen
//   node update.js --no-commit   alleen bestanden bijwerken, niet vragen om te committen
//   node update.js --check       bestaande data vergelijken met de feed (wijzigt niets)
//   node update.js --zonder-bericht
//                                commit zonder Bluesky-bericht (zet [geen bericht] in de commit).
//                                Zijn er geen nieuwe afleveringen maar heb je afleveringen.csv of
//                                episodes.json zelf aangepast, dan worden die wijzigingen gecommit.

const fs = require('fs');
const readline = require('readline');
const { execSync } = require('child_process');
const O = require('./onderwerpen');

const FEED = 'https://kleineboodschap.fireside.fm/rss';
const CSV = 'afleveringen.csv';
const SITEMAP = 'sitemap.xml';
const HOMEPAGE = 'https://kbdata.nl/';
const CATEGORIEEN = ['nieuws', 'achtergrond', 'interview', 'reportage'];

const args = process.argv.slice(2);
const CHECK = args.includes('--check');
const COMMIT = !args.includes('--no-commit');
const STIL = args.includes('--zonder-bericht');
// Met dit label in het commitbericht slaat .github/workflows/main.yml het Bluesky-bericht over
const GEEN_BERICHT = '[geen bericht]';

function decode(s) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

function tag(item, name) {
  const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
}

// Datum in Nederlandse tijd, zodat een aflevering van maandag 00:30 niet op zondag valt
function datum(pubDate) {
  return new Date(pubDate).toLocaleDateString('sv-SE', { timeZone: 'Europe/Amsterdam' });
}

function minuten(duur) {
  const delen = duur.split(':').map(Number);
  const sec = delen.reduce((tot, d) => tot * 60 + d, 0);
  return Math.round(sec / 60);
}

async function haalFeed() {
  const res = await fetch(FEED);
  if (!res.ok) throw new Error(`Feed ophalen mislukt: ${res.status}`);
  const xml = await res.text();
  return xml.split('<item>').slice(1).map(item => {
    const id = Number(tag(item, 'itunes:episode'));
    return {
      id,
      titel: tag(item, 'itunes:title').replace(/^\d+:\s*/, ''),
      tijd: minuten(tag(item, 'itunes:duration')),
      datum: datum(tag(item, 'pubDate')),
      tekst: tag(item, 'itunes:subtitle'),
      beschrijving: O.leesBeschrijving(item.match(/<description>([\s\S]*?)<\/description>/)?.[1] || ''),
    };
  }).filter(e => e.id).sort((a, b) => a.id - b.id);
}

// Minimale csv-parser die quotes rond titels met komma's begrijpt
function parseRegel(regel) {
  const velden = [];
  let huidig = '', inQuotes = false;
  for (let i = 0; i < regel.length; i++) {
    const c = regel[i];
    if (inQuotes) {
      if (c === '"' && regel[i + 1] === '"') { huidig += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else huidig += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { velden.push(huidig); huidig = ''; }
    else huidig += c;
  }
  velden.push(huidig);
  return velden;
}

function csvVeld(v) {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function leesCsv() {
  const regels = fs.readFileSync(CSV, 'utf8').split(/\r?\n/).filter(r => r.trim());
  return regels.slice(1).map(r => {
    const [id, taal, titel, tijd, datum, categorie] = parseRegel(r);
    return { id: Number(id), taal, titel, tijd: Number(tijd), datum, categorie };
  });
}

// Doet een gok op basis van de titel en omschrijving; je kunt altijd zelf iets anders kiezen
function raadCategorie(e) {
  const t = (e.titel + ' ' + e.tekst).toLowerCase();
  if (/^(in gesprek met|mijmeren met|aan tafel met)/.test(e.titel.toLowerCase())) return 'interview';
  if (/nieuwsaflevering|nieuws/.test(t)) return 'nieuws';
  if (/opening|première|reportage|verslag/.test(t)) return 'reportage';
  return 'achtergrond';
}

// Leest antwoorden via een wachtrij, zodat ook doorgegeven invoer (bv. via een pipe) niet verloren gaat
function maakLezer() {
  const rl = readline.createInterface({ input: process.stdin });
  const regels = [];
  const wachtend = [];
  let gesloten = false;
  rl.on('line', regel => wachtend.length ? wachtend.shift()(regel) : regels.push(regel));
  rl.on('close', () => { gesloten = true; wachtend.splice(0).forEach(r => r(null)); });
  return {
    async vraag(tekst) {
      process.stdout.write(tekst);
      const regel = regels.length ? regels.shift()
        : gesloten ? null
        : await new Promise(resolve => wachtend.push(resolve));
      if (regel === null) throw new Error('\nInvoer afgebroken.');
      return regel.trim();
    },
    close: () => rl.close(),
  };
}

// Vraagt een lijst namen (gescheiden door ;) met een voorstel. Enter = voorstel, - = geen.
// Namen die niet in onderwerpen.json staan, worden gemeld; je kunt ze dan verbeteren of bewust houden.
async function vraagLijst(rl, label, voorstel, bekend) {
  const standaard = voorstel.length ? voorstel.join('; ') : 'geen';
  while (true) {
    const antwoord = await rl.vraag(`  ${label}, gescheiden door ; (Enter = ${standaard}, - = geen): `);
    if (antwoord === '-') return '';
    const namen = antwoord ? O.splits(antwoord) : voorstel;
    const fout = O.onbekend(namen, bekend);
    if (!fout.length) return namen.join('; ');
    console.log(`  Niet in onderwerpen.json: ${fout.map(f => f.naam + (f.bedoel ? ` (bedoel je "${f.bedoel}"?)` : '')).join(', ')}`);
    if ((await rl.vraag('  Toch zo opslaan? (j/n): ')).toLowerCase() === 'j') return namen.join('; ');
  }
}

// Zorgt dat de kopregel van afleveringen.csv alle kolommen heeft, ook onderwerpen, themas en reeks
function zorgVoorKoppen() {
  const tekst = fs.readFileSync(CSV, 'utf8');
  const [kop, ...rest] = tekst.split(/(?<=\n)/);
  const nl = kop.endsWith('\r\n') ? '\r\n' : '\n';
  if (kop.trim() === O.KOPPEN.join(',')) return;
  fs.writeFileSync(CSV, O.KOPPEN.join(',') + nl + rest.join(''));
}

// Zet de lastmod van de homepage op nu, in hetzelfde formaat als de rest van de sitemap
function werkSitemapBij() {
  const nu = new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
  const xml = fs.readFileSync(SITEMAP, 'utf8');
  const loc = HOMEPAGE.replace(/[.\/]/g, '\\$&');
  const patroon = new RegExp(`(<loc>${loc}</loc>\\s*<lastmod>)[^<]*(</lastmod>)`);
  if (!patroon.test(xml)) {
    console.log(`Let op: geen lastmod voor ${HOMEPAGE} gevonden in ${SITEMAP}, niet bijgewerkt.`);
    return;
  }
  fs.writeFileSync(SITEMAP, xml.replace(patroon, `$1${nu}$2`));
  console.log(`Lastmod van ${HOMEPAGE} in ${SITEMAP} gezet op ${nu}.`);
}

function controleer(feed, lokaal) {
  const perId = new Map(feed.map(e => [e.id, e]));
  const ids = lokaal.map(e => e.id);
  const dubbel = ids.filter((id, i) => ids.indexOf(id) !== i);
  const max = Math.max(...feed.map(e => e.id));
  const ontbreekt = [];
  for (let i = 1; i <= max; i++) if (!ids.includes(i)) ontbreekt.push(i);

  if (dubbel.length) console.log('Dubbele ids:', dubbel.join(', '));
  if (ontbreekt.length) console.log('Ontbrekende ids:', ontbreekt.join(', '));

  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const e of lokaal) {
    const f = perId.get(e.id);
    if (!f) continue;
    const verschil = [];
    if (norm(e.titel) !== norm(f.titel)) verschil.push(`titel "${e.titel}" → "${f.titel}"`);
    if (e.datum !== f.datum) verschil.push(`datum ${e.datum} → ${f.datum}`);
    if (Math.abs(e.tijd - f.tijd) > 1) verschil.push(`tijd ${e.tijd} → ${f.tijd}`);
    if (verschil.length) console.log(`${e.id}: ${verschil.join(', ')}`);
  }
}

async function main() {
  const feed = await haalFeed();
  const lokaal = leesCsv();

  if (CHECK) return controleer(feed, lokaal);

  const hoogste = Math.max(...lokaal.map(e => e.id));
  const nieuw = feed.filter(e => e.id > hoogste);
  if (!nieuw.length) {
    console.log(`Geen nieuwe afleveringen (laatste is ${hoogste}).`);
    // Zelf aangepaste gegevens committen, zonder Bluesky-bericht
    const gewijzigd = execSync(`git status --porcelain -- ${CSV} episodes.json`).toString().trim();
    if (!gewijzigd) return;
    if (!STIL || !COMMIT) {
      console.log(`Wel gewijzigd:\n${gewijzigd}\nCommit ze zonder Bluesky-bericht met: node update.js --zonder-bericht`);
      return;
    }
    console.log(`Gewijzigd:\n${gewijzigd}`);
    const rl = maakLezer();
    const bericht = (await rl.vraag('\nCommitbericht (Enter = "Gegevens bijgewerkt"): ')) || 'Gegevens bijgewerkt';
    werkSitemapBij();
    await commit(rl, bericht);
    return;
  }

  const rl = maakLezer();
  const lijst = O.laadLijst();
  const regels = [];
  for (const e of nieuw) {
    console.log(`\n${e.id}: ${e.titel} (${e.datum}, ${e.tijd} min)`);
    const gok = raadCategorie(e);
    let categorie = '';
    while (!CATEGORIEEN.includes(categorie)) {
      categorie = (await rl.vraag(`  Categorie [${CATEGORIEEN.join('/')}] (Enter = ${gok}): `)) || gok;
    }
    const taal = (await rl.vraag('  Taal (Enter = nl): ')) || 'nl';
    let locatie = '';
    if (categorie === 'reportage' || categorie === 'achtergrond') {
      locatie = await rl.vraag('  Locatie als "lat, long" (Enter = geen): ');
    }
    let gasten = '';
    if (categorie === 'achtergrond' || categorie === 'interview') {
      gasten = (await rl.vraag('  Gasten, gescheiden door ; (Enter = geen): '))
        .split(';').map(n => n.trim()).filter(Boolean).join('; ');
    }
    // Onderwerpen en thema's: voorstel uit de vaste lijst, Enter neemt het over, - betekent geen
    const voorstel = O.stelVoor({ titel: e.titel, categorie, ...e.beschrijving }, lijst);
    const onderwerpen = await vraagLijst(rl, 'Onderwerpen', voorstel.onderwerpen, lijst.onderwerpen);
    const themas = await vraagLijst(rl, "Thema's", voorstel.themas, lijst.themaNamen);
    const reeks = O.reeks(e.titel, lijst);
    if (reeks) console.log(`  Reeks: ${reeks}`);

    const [latitude = '', longitude = ''] = locatie ? locatie.split(',').map(s => s.trim()) : [];
    regels.push(O.csvRegel({ id: e.id, taal, titel: e.titel, tijd: e.tijd, datum: e.datum, categorie, latitude, longitude, gasten, onderwerpen, themas, reeks }));
  }

  zorgVoorKoppen();
  const huidig = fs.readFileSync(CSV, 'utf8');
  const nl = huidig.includes('\r\n') ? '\r\n' : '\n';
  const scheiding = huidig.endsWith('\n') ? '' : nl;
  fs.writeFileSync(CSV, huidig + scheiding + regels.join(nl));
  console.log(`\n${nieuw.length} aflevering(en) toegevoegd aan ${CSV}.`);

  execSync('node convert.js', { stdio: 'inherit' });
  werkSitemapBij();

  if (!COMMIT) {
    rl.close();
    console.log('\nGeen commit gemaakt (--no-commit).');
    return;
  }

  const laatste = nieuw[nieuw.length - 1];
  // Let op: de Bluesky-workflow (.github/workflows/main.yml) schrijft "zijn toegevoegd" als het
  // bericht met "Afleveringen " begint en anders "is toegevoegd"; meerdere afleveringen = één bericht
  const bericht = nieuw.length === 1
    ? `Aflevering ${laatste.id}: ${laatste.titel}`
    : `Afleveringen ${nieuw[0].id} t/m ${laatste.id}`;
  await commit(rl, bericht);
}

// Vraagt of de commit mag en commit dan de csv, json en sitemap. Met --zonder-bericht komt
// [geen bericht] op een eigen regel onder de titel, zodat er niets op Bluesky verschijnt.
async function commit(rl, titel) {
  const bericht = STIL ? `${titel}\n\n${GEEN_BERICHT}` : titel;
  const uitleg = STIL ? ' (zonder Bluesky-bericht)' : ' (met Bluesky-bericht na het pushen)';

  let antwoord = '';
  while (!['j', 'n'].includes(antwoord)) {
    antwoord = (await rl.vraag(`\nMag de commit "${titel}"${uitleg} plaatsvinden? (j/n): `)).toLowerCase();
  }
  rl.close();

  if (antwoord === 'n') {
    console.log('Geen commit gemaakt. De bestanden zijn wel bijgewerkt, je kunt later zelf committen.');
    return;
  }

  execSync(`git add ${CSV} episodes.json ${SITEMAP}`, { stdio: 'inherit' });
  execSync('git commit -F -', { input: bericht, stdio: ['pipe', 'inherit', 'inherit'] });
  console.log(`Commit gemaakt: ${titel}${uitleg}`);
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
