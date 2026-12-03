// Vult de kolommen onderwerpen, themas en reeks voor alle afleveringen, in twee stappen.
//
//   node onderwerpen-vullen.js              stap 1: maakt onderwerpen-controle.csv met een voorstel
//                                           per aflevering. Controleer en verbeter dat bestand.
//   node onderwerpen-vullen.js --toepassen  stap 2: zet de gecontroleerde waarden in afleveringen.csv
//                                           en zet die om naar episodes.json.
//
// Al ingevulde waarden in afleveringen.csv blijven in stap 1 staan; het script stelt alleen iets
// voor bij afleveringen waar nog niets staat. Stap 2 weigert namen die niet in onderwerpen.json
// staan, zodat er geen spelvarianten in de data komen. Voeg een nieuw onderwerp eerst toe aan
// onderwerpen.json.

const fs = require('fs');
const { execSync } = require('child_process');
const O = require('./onderwerpen');

const FEED = 'https://kleineboodschap.fireside.fm/rss';
const CSV = 'afleveringen.csv';
const CONTROLE = 'onderwerpen-controle.csv';
const CONTROLE_KOPPEN = ['id', 'categorie', 'titel', 'reeks', 'onderwerpen', 'themas', 'gevonden'];

function leesAfleveringen() {
  const tekst = fs.readFileSync(CSV, 'utf8');
  const nl = tekst.includes('\r\n') ? '\r\n' : '\n';
  const regels = tekst.split(/\r?\n/).filter(r => r.trim());
  const koppen = O.parseRegel(regels[0]);
  const rijen = regels.slice(1).map(r => {
    const v = O.parseRegel(r);
    return Object.fromEntries(koppen.map((k, i) => [k, v[i] || '']));
  });
  return { rijen, nl };
}

async function haalFeed() {
  const res = await fetch(FEED);
  if (!res.ok) throw new Error(`Feed ophalen mislukt: ${res.status}`);
  const xml = await res.text();
  const tag = (item, naam) => {
    const m = item.match(new RegExp(`<${naam}[^>]*>([\\s\\S]*?)</${naam}>`));
    return m ? m[1] : '';
  };
  const perId = new Map();
  for (const item of xml.split('<item>').slice(1)) {
    const id = Number(tag(item, 'itunes:episode'));
    if (id) perId.set(id, O.leesBeschrijving(tag(item, 'description')));
  }
  return perId;
}

async function voorstel() {
  const lijst = O.laadLijst();
  const { rijen } = leesAfleveringen();
  const feed = await haalFeed();
  const uit = [CONTROLE_KOPPEN.join(',')];
  const telling = { voorgesteld: 0, ingevuld: 0, leeg: 0 };

  for (const r of rijen) {
    const id = Number(r.id);
    const reeks = r.reeks || O.reeks(r.titel, lijst);
    let onderwerpen, themas, gevonden;
    if (r.onderwerpen || r.themas) {
      onderwerpen = r.onderwerpen; themas = r.themas; gevonden = 'al ingevuld';
      telling.ingevuld++;
    } else {
      const b = feed.get(id) || { intro: '', links: [] };
      const v = O.stelVoor({ titel: r.titel, categorie: r.categorie, intro: b.intro, links: b.links }, lijst);
      onderwerpen = v.onderwerpen.join('; ');
      themas = v.themas.join('; ');
      gevonden = Object.entries(v.bron).map(([n, w]) => `${n}: ${w}`).join('; ');
      if (!feed.has(id)) gevonden = 'niet in de feed';
      v.onderwerpen.length || v.themas.length ? telling.voorgesteld++ : telling.leeg++;
    }
    uit.push([id, r.categorie, r.titel, reeks, onderwerpen, themas, gevonden].map(O.csvVeld).join(','));
  }

  fs.writeFileSync(CONTROLE, uit.join('\n') + '\n');
  console.log(`${CONTROLE} gemaakt met ${rijen.length} afleveringen:`);
  console.log(`  ${telling.voorgesteld} met een voorstel, ${telling.leeg} zonder voorstel, ${telling.ingevuld} al ingevuld.`);
  console.log('\nControleer de kolommen reeks, onderwerpen en themas (gescheiden door ;).');
  console.log('De kolom gevonden laat zien waar elk onderwerp vandaan komt en wordt niet overgenomen.');
  console.log('Klaar? Voer dan uit: node onderwerpen-vullen.js --toepassen');
}

function toepassen() {
  if (!fs.existsSync(CONTROLE)) throw new Error(`${CONTROLE} bestaat niet. Voer eerst uit: node onderwerpen-vullen.js`);
  const lijst = O.laadLijst();
  const regels = fs.readFileSync(CONTROLE, 'utf8').split(/\r?\n/).filter(r => r.trim());
  const koppen = O.parseRegel(regels[0]);
  const controle = new Map(regels.slice(1).map(r => {
    const v = O.parseRegel(r);
    const rij = Object.fromEntries(koppen.map((k, i) => [k, v[i] || '']));
    return [Number(rij.id), rij];
  }));

  // Eerst alles controleren, pas daarna schrijven
  const fouten = [];
  const reeksNamen = lijst.reeksen.map(r => r.naam);
  for (const [id, rij] of controle) {
    for (const f of O.onbekend(O.splits(rij.onderwerpen), lijst.onderwerpen)) fouten.push(`${id}: onderwerp "${f.naam}" staat niet in onderwerpen.json${f.bedoel ? ` (bedoel je "${f.bedoel}"?)` : ''}`);
    for (const f of O.onbekend(O.splits(rij.themas), lijst.themaNamen)) fouten.push(`${id}: thema "${f.naam}" staat niet in onderwerpen.json${f.bedoel ? ` (bedoel je "${f.bedoel}"?)` : ''}`);
    if (rij.reeks && !reeksNamen.includes(rij.reeks)) fouten.push(`${id}: reeks "${rij.reeks}" staat niet in onderwerpen.json`);
  }
  if (fouten.length) {
    console.log(`Niets gewijzigd. Verbeter eerst deze ${fouten.length} punt(en) in ${CONTROLE}:\n` + fouten.join('\n'));
    process.exitCode = 1;
    return;
  }

  const { rijen, nl } = leesAfleveringen();
  let gewijzigd = 0;
  for (const r of rijen) {
    const c = controle.get(Number(r.id));
    if (!c) continue;
    const nieuw = { onderwerpen: O.splits(c.onderwerpen).join('; '), themas: O.splits(c.themas).join('; '), reeks: c.reeks.trim() };
    if (nieuw.onderwerpen !== (r.onderwerpen || '') || nieuw.themas !== (r.themas || '') || nieuw.reeks !== (r.reeks || '')) gewijzigd++;
    Object.assign(r, nieuw);
  }
  const tekst = [O.KOPPEN.join(','), ...rijen.map(O.csvRegel)].join(nl) + nl;
  fs.writeFileSync(CSV, tekst);
  console.log(`${CSV} bijgewerkt: ${gewijzigd} afleveringen gewijzigd.`);
  execSync('node convert.js', { stdio: 'inherit' });
  console.log(`\nKlaar. Je kunt ${CONTROLE} nu weggooien, of bewaren als je later nog iets wilt aanpassen.`);
}

const actie = process.argv.includes('--toepassen') ? toepassen : voorstel;
Promise.resolve(actie()).catch(err => {
  console.error(err.message);
  process.exit(1);
});
