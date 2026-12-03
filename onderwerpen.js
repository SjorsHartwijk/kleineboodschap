// Herkent onderwerpen, thema's en de reeks van een aflevering op basis van titel,
// beschrijving en show notes uit de RSS-feed. De vaste lijst staat in onderwerpen.json.
// Gebruikt door update.js (nieuwe afleveringen) en onderwerpen-vullen.js (alle afleveringen).
//
// Regels (zie ontwerp/onderwerpen-voorstel.md):
// - Achtergrond, interview, reportage: onderwerpen en thema's uit titel en beschrijving, maximaal 3.
// - Nieuws: de titel zegt niets, dus onderwerpen uit beschrijving en show notes, maximaal 5.
//   Thema's stelt het script bij nieuws niet voor.
// - De reeks volgt volledig uit de titel.

const fs = require('fs');
const path = require('path');

// Kolommen van afleveringen.csv, in deze volgorde
const KOPPEN = ['id', 'taal', 'titel', 'tijd', 'datum', 'categorie', 'latitude', 'longitude', 'gasten', 'onderwerpen', 'themas', 'reeks'];
const MAX = { nieuws: 5, anders: 3, themas: 3 };

// Kleine letters, zonder accenten, zodat "Krümel" en "krumel" hetzelfde zijn
function norm(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[‘’]/g, "'");
}

function laadLijst(bestand = path.join(__dirname, 'onderwerpen.json')) {
  const data = JSON.parse(fs.readFileSync(bestand, 'utf8'));
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Elke alias als patroon met woordgrenzen; langste eerst, zodat "Anton Pieckplein" niet ook "Anton Pieck" telt
  const aliassen = [];
  for (const o of data.onderwerpen) {
    const namen = o.alleenAlias ? (o.aliassen || []) : [o.naam, ...(o.aliassen || [])];
    for (const n of new Set(namen.map(norm))) aliassen.push({ naam: o.naam, tekst: n });
  }
  aliassen.sort((a, b) => b.tekst.length - a.tekst.length);
  for (const a of aliassen) a.patroon = new RegExp(`(?<![a-z0-9])${escape(a.tekst)}(?![a-z0-9])`, 'g');
  const negeer = (data.negeer || []).map(n => new RegExp(`(?<![a-z0-9])${escape(norm(n))}(?![a-z0-9])`, 'g'));
  const themas = data.themas.map(t => ({
    naam: t.naam,
    patronen: t.trefwoorden.map(w => new RegExp(`(?<![a-z0-9])${escape(norm(w))}(?![a-z0-9])`, 'g')),
  }));
  const reeksen = data.reeksen.map(r => ({ naam: r.naam, patroon: new RegExp(r.patroon) }));
  const groep = new Map(data.onderwerpen.map(o => [o.naam, o.groep]));
  return { onderwerpen: data.onderwerpen.map(o => o.naam), themaNamen: data.themas.map(t => t.naam), aliassen, negeer, themas, reeksen, groep };
}

// Splitst de beschrijving (html) in de introductietekst en de links uit de show notes.
// Links naar eerdere afleveringen ("Kleine Boodschap 363: …") tellen niet mee.
function leesBeschrijving(html) {
  const ontsnap = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
  const kaal = s => ontsnap(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const schoon = html.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  const [intro, notes = ''] = schoon.split(/<strong>\s*Show notes\s*<\/strong>/i);
  const links = [...notes.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
    .map(m => ({ url: m[1], tekst: kaal(m[2]) }))
    .filter(l => !/^kleine boodschap\s*\d+/i.test(l.tekst));
  return { intro: kaal(intro), links };
}

// Zoekt alle onderwerpen in een tekst: naam → { positie, aantal }
function vind(tekst, lijst) {
  let t = ' ' + norm(tekst) + ' ';
  const wis = m => ' '.repeat(m.length);
  for (const p of lijst.negeer) t = t.replace(p, wis);
  const gevonden = new Map();
  for (const a of lijst.aliassen) {
    t = t.replace(a.patroon, (m, positie) => {
      const g = gevonden.get(a.naam) || { positie: Infinity, aantal: 0 };
      g.positie = Math.min(g.positie, positie);
      g.aantal++;
      gevonden.set(a.naam, g);
      return wis(m);
    });
  }
  return gevonden;
}

function reeks(titel, lijst) {
  const t = norm(titel).trim();
  const r = lijst.reeksen.find(r => r.patroon.test(t));
  return r ? r.naam : '';
}

// Het algemene "Sprookjesbos" valt weg als er al een sprookje uit het Sprookjesbos is gevonden
function zonderAlgemeen(namen, lijst) {
  const specifiek = namen.some(n => n !== 'Sprookjesbos' && lijst.groep.get(n) === 'Sprookjesbos');
  return specifiek ? namen.filter(n => n !== 'Sprookjesbos') : namen;
}

// Stelt onderwerpen en thema's voor. Geeft ook terug waar elk onderwerp gevonden is.
function stelVoor({ titel, categorie, intro = '', links = [] }, lijst) {
  const bron = {};
  let namen;
  if (categorie === 'nieuws') {
    const inIntro = vind(intro, lijst);
    const inLinks = vind(links.map(l => l.tekst).join(' | '), lijst);
    const eerst = [...inIntro].sort((a, b) => a[1].positie - b[1].positie).map(([n]) => n);
    const daarna = [...inLinks].filter(([n, g]) => !inIntro.has(n) && g.aantal >= 2)
      .sort((a, b) => b[1].aantal - a[1].aantal).map(([n]) => n);
    for (const n of eerst) bron[n] = 'beschrijving';
    for (const n of daarna) bron[n] = `show notes ${inLinks.get(n).aantal}x`;
    namen = zonderAlgemeen([...eerst, ...daarna], lijst).slice(0, MAX.nieuws);
  } else {
    const inTitel = vind(titel, lijst);
    const inIntro = vind(intro, lijst);
    const eerst = [...inTitel.keys()];
    const daarna = [...inIntro].filter(([n]) => !inTitel.has(n))
      .sort((a, b) => b[1].aantal - a[1].aantal || a[1].positie - b[1].positie).map(([n]) => n);
    for (const n of eerst) bron[n] = 'titel';
    for (const n of daarna) bron[n] = inIntro.get(n).aantal > 1 ? `beschrijving ${inIntro.get(n).aantal}x` : 'beschrijving';
    namen = zonderAlgemeen([...eerst, ...daarna], lijst).slice(0, MAX.anders);
  }

  let themas = [];
  if (categorie !== 'nieuws') {
    const t = norm(titel), b = norm(intro);
    const tel = (tekst, patronen) => patronen.reduce((som, p) => som + (tekst.match(p) || []).length, 0);
    themas = lijst.themas
      .map(th => ({ naam: th.naam, score: tel(t, th.patronen) * 2 + tel(b, th.patronen) }))
      .filter(th => th.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX.themas)
      .map(th => th.naam);
  }

  return { onderwerpen: namen, themas, bron: Object.fromEntries(namen.map(n => [n, bron[n]])) };
}

// Controleert of namen in de vaste lijst staan; geeft de onbekende terug, met een suggestie
function onbekend(namen, bekend) {
  const perNorm = new Map(bekend.map(n => [norm(n), n]));
  return namen.filter(n => !bekend.includes(n)).map(n => ({ naam: n, bedoel: perNorm.get(norm(n)) }));
}

function splits(veld) {
  return (veld || '').split(';').map(s => s.trim()).filter(Boolean);
}

// Minimale csv-parser die quotes rond velden met komma's begrijpt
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
  v = v === undefined || v === null ? '' : String(v);
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

// Een regel voor afleveringen.csv; lege velden aan het eind vallen weg, net als nu
function csvRegel(rij) {
  const velden = KOPPEN.map(k => csvVeld(rij[k]));
  while (velden.length > 6 && velden[velden.length - 1] === '') velden.pop();
  return velden.join(',');
}

module.exports = { KOPPEN, laadLijst, leesBeschrijving, stelVoor, reeks, onbekend, splits, parseRegel, csvVeld, csvRegel, norm };
