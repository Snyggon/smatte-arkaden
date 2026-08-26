/**
 * Prov för Talmaskens matematik (spel/talmasken/matte.js).
 * Kör: node tests/talmasken.test.js   (från repo-roten)
 *
 * Inget facit är författat — 7 + 5 = 12 räknas fram. Därför finns inget att
 * granska för hand, men allt att verifiera maskinellt. Provet löser varje
 * ställning OBEROENDE av spelets egen kod: det räknar om summor och produkter
 * med egen aritmetik och jämför.
 *
 * ⭐ TYNGDPUNKTEN ÄR DÖDLÄGESPROVET (§7). Tusentals rundor spelas till slut med
 * bara fem brickor på planen åt gången — den riktiga spelsituationen — och vid
 * varje enskilt drag kontrolleras att minst ett tal går att äta. En orm som
 * hamnar i ett läge där varje bricka spräcker den är orättvis på ett sätt
 * spelaren inte kan se, och det är precis den sortens fel som annars först
 * upptäcks av en elev.
 *
 * §9 vaktar ARKITEKTURREGELN: matte.js får inte röra Phaser eller DOM, för då
 * går den inte längre att köra här.
 *
 * NEGATIVTESTAT (sabotage → rött):
 *   kanAta släpper igenom varde+v > mal      → §4 + §7 röda
 *   produktregeln tappar delbarhetskravet    → §4 + §8 röda
 *   sakraLosbarhet returnerar listan orörd   → §7 röd (dödläge uppstår)
 *   ata muterar tillståndet i stället för ny → §6 röd
 *   summa-bana utan 1 bland valörerna        → §2 röd
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'spel', 'talmasken', 'matte.js');
const kalla = fs.readFileSync(SRC, 'utf8');

let pass = 0, fail = 0;
function check(namn, villkor, detalj) {
  if (villkor) pass++;
  else { fail++; console.log(`✗ FEL  ${namn}${detalj ? '  — ' + detalj : ''}`); }
}

// ── 0. ⚠⚠ ARKITEKTURREGELN — matte.js får inte röra motorn eller sidan ──────
// Bryts den går matematiken inte längre att köra här, och hela provsviten
// tystnar utan att någon regel blir röd. Därför vaktas den av provet självt.
{
  const forbjudet = [
    [/\bPhaser\b/, 'Phaser'],
    [/\bdocument\b/, 'document'],
    [/\bcanvas\b/i, 'canvas'],
    [/\blocalStorage\b/, 'localStorage'],
    [/\bfetch\s*\(/, 'fetch()'],
    [/\brequire\s*\(/, 'require()'],
    [/\bimport\s/, 'import'],
    [/https?:\/\//, 'extern URL']
  ];
  // ⚠ Kommentarerna måste bort först. Filhuvudet förklarar varför Phaser och
  // Math.random är förbjudna — och en kontroll som läser den förklaringen som
  // om den vore kod blir röd av att regeln är dokumenterad. Provet ska mäta
  // KOD, inte prosa. (`https://` överlever strippningen: kolonet skyddar den.)
  const kropp = kalla
    .replace(/^[\s\S]*?['"]use strict['"];/, '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  forbjudet.forEach(([re, namn]) => {
    check(`matte.js rör inte ${namn}`, !re.test(kropp));
  });
  check('matte.js använder inte Math.random',
    !/Math\.random/.test(kropp), 'rundor måste gå att spela om');
  
}

// Forst nu laddas modulen — bryts regeln ovan blir felet lasbart
// i stallet for en stacktrace ur Node.
const M = require(SRC);
check('matte.js går att köra i Node', typeof M.nyBana === 'function');

// ── 1. modulen laddar och exporterar det den ska ─────────────────────────────
['BANOR','nyBana','aterstod','arKlar','kanAta','utfall','ata','tillvaxt',
 'finnsDrag','atbaraValorer','sakraLosbarhet','nyaBrickor','ersattBricka','rng']
  .forEach((n) => check(`exporterar ${n}`, typeof M[n] !== 'undefined'));

// ── 2. banorna är välformade ─────────────────────────────────────────────────
// Kraven här är inte kosmetik: bryts de uppstår ett dödläge som ingen regel i
// spelet kan ta spelaren ur.
function primfaktorer(n) {
  const ut = [];
  for (let p = 2; p * p <= n; p++) while (n % p === 0) { ut.push(p); n /= p; }
  if (n > 1) ut.push(n);
  return ut;
}
M.BANOR.forEach((b, i) => {
  check(`bana ${b.nr} har positivt mål`, Number.isInteger(b.mal) && b.mal > 0);
  check(`bana ${b.nr} har valörer`, Array.isArray(b.valorer) && b.valorer.length >= 3);
  check(`bana ${b.nr} har fart`, b.fart > 0);
  check(`bana ${b.nr} regel känd`, b.regel === 'summa' || b.regel === 'produkt');
  if (b.regel === 'summa') {
    // Utan en 1:a kan återstoden bli mindre än minsta valör.
    check(`bana ${b.nr} (summa) har 1 bland valörerna`, b.valorer.includes(1),
      'minsta valör ' + Math.min.apply(null, b.valorer));
  } else {
    const max = Math.max.apply(null, b.valorer);
    const pf = primfaktorer(b.mal);
    check(`bana ${b.nr} (produkt) primfaktorer ryms i valörerna`,
      pf.every((p) => p <= max && b.valorer.includes(p)),
      `${b.mal} = ${pf.join('·')}, största valör ${max}`);
    check(`bana ${b.nr} (produkt) saknar 1 bland valörerna`, !b.valorer.includes(1),
      'en 1:a går alltid att äta men för aldrig masken framåt');
  }
  check(`bana ${b.nr} index stämmer`, M.nyBana(i).mal === b.mal);
});

// ── 3. neutralt element och återstod ─────────────────────────────────────────
check('summa startar på 0', M.nyBana(0).varde === 0);
check('produkt startar på 1', M.nyBana(3).varde === 1);
{
  const t = M.nyBana(0);                       // summa, mål 21
  check('återstod summa vid start', M.aterstod(t) === 21);
  const e = M.ata(t, 6).tillstand;
  check('återstod summa efter 6', M.aterstod(e) === 15);
  const p = M.nyBana(3);                       // produkt, mål 36
  check('återstod produkt vid start', M.aterstod(p) === 36);
  const pe = M.ata(p, 4).tillstand;
  check('återstod produkt efter 4', M.aterstod(pe) === 9);
}

// ── 4. kanAta — oberoende omräkning över hela möjlighetsrymden ───────────────
// Provet räknar om villkoret med egen aritmetik i stället för att fråga koden.
{
  let fel = 0, provade = 0;
  M.BANOR.forEach((b, i) => {
    const grund = M.nyBana(i);
    // Alla värden masken kan stå på — för summa 0..mål, för produkt målets delare.
    const stallningar = [];
    if (b.regel === 'summa') { for (let v = 0; v <= b.mal; v++) stallningar.push(v); }
    else { for (let d = 1; d <= b.mal; d++) if (b.mal % d === 0) stallningar.push(d); }
    stallningar.forEach((varde) => {
      const t = Object.assign({}, grund, { varde });
      for (let v = -2; v <= b.mal + 3; v++) {
        provade++;
        const vantat = b.regel === 'produkt'
          ? (Number.isInteger(v) && v >= 1 && varde * v <= b.mal && b.mal % (varde * v) === 0)
          : (Number.isInteger(v) && v >= 1 && varde + v <= b.mal);
        if (M.kanAta(t, v) !== vantat) fel++;
      }
      // decimaler och skräp får aldrig passera
      [0.5, 2.5, NaN, Infinity, '3', null, undefined].forEach((v) => {
        provade++; if (M.kanAta(t, v) !== false) fel++;
      });
    });
  });
  check('kanAta stämmer mot oberoende omräkning', fel === 0, `${fel} avvikelser av ${provade}`);
  check('kanAta provade brett', provade > 4000, String(provade));
}

// ── 5. utfall ────────────────────────────────────────────────────────────────
{
  const t = M.nyBana(0);                       // mål 21
  check('utfall fortsätt', M.utfall(t, 5) === 'fortsatt');
  check('utfall klar', M.utfall(Object.assign({}, t, { varde: 16 }), 5) === 'klar');
  check('utfall spräck', M.utfall(Object.assign({}, t, { varde: 20 }), 5) === 'sprack');
  const p = M.nyBana(3);                       // produkt, mål 36
  check('produkt: 5 spräcker fast 5 < 36', M.utfall(p, 5) === 'sprack');
  check('produkt: 4 går bra', M.utfall(p, 4) === 'fortsatt');
  check('produkt: 6·6 blir klar', M.utfall(M.ata(p, 6).tillstand, 6) === 'klar');
}

// ── 6. ata muterar aldrig ────────────────────────────────────────────────────
{
  const t = M.nyBana(0);
  const fore = JSON.stringify(t);
  const r = M.ata(t, 7);
  check('ata returnerar nytt tillstånd', r.tillstand !== t);
  check('ata lämnar originalet orört', JSON.stringify(t) === fore);
  check('ata bokför det ätna', r.tillstand.atna.length === 1 && r.tillstand.atna[0] === 7);
  check('ata vid spräck ändrar inget', M.ata(Object.assign({}, t, { varde: 20 }), 5).tillstand.varde === 20);
  check('tillväxt = talet', M.tillvaxt(7) === 7);
}

// ── 7. ⭐ DÖDLÄGESPROVET — hela rundor med bara fem brickor på planen ────────
// Den riktiga spelsituationen: fem tal ligger ute, masken äter ett, ett nytt
// spawnar. Tre strategier, för att en girig spelare kan måla in sig i ett hörn
// som en försiktig undviker.
{
  const BRICKOR = 5, RUNDOR_PER_BANA = 400;
  const strategier = {
    slumpad: (mojliga, r) => mojliga[Math.floor(r() * mojliga.length)],
    girig:   (mojliga) => Math.max.apply(null, mojliga),
    forsiktig: (mojliga) => Math.min.apply(null, mojliga)
  };
  let dodlagen = 0, ejKlara = 0, facitfel = 0, rundor = 0, drag = 0;

  Object.keys(strategier).forEach((namn) => {
    M.BANOR.forEach((b, i) => {
      for (let n = 0; n < RUNDOR_PER_BANA; n++) {
        const r = M.rng(1000 * i + n + namn.length * 77777);
        let t = M.nyBana(i);
        let plan = M.nyaBrickor(t, BRICKOR, r);
        let varv = 0;
        rundor++;
        while (!M.arKlar(t) && varv++ < 500) {
          // ⭐ invarianten: det finns alltid en väg framåt
          if (!M.finnsDrag(t, plan)) { dodlagen++; break; }
          const mojliga = plan.filter((v) => M.kanAta(t, v));
          const val = strategier[namn](mojliga, r);
          const idx = plan.indexOf(val);
          const ovriga = plan.slice(0, idx).concat(plan.slice(idx + 1));
          const res = M.ata(t, val);
          drag++;
          if (res.status === 'sprack') { dodlagen++; break; }
          t = res.tillstand;
          plan = ovriga.concat([M.ersattBricka(t, ovriga, r)]);
        }
        if (!M.arKlar(t)) { ejKlara++; continue; }
        // ── oberoende kontrollräkning av det som faktiskt åts ──
        const facit = t.regel === 'produkt'
          ? t.atna.reduce((a, v) => a * v, 1)
          : t.atna.reduce((a, v) => a + v, 0);
        if (facit !== t.mal) facitfel++;
      }
    });
  });

  check('inga dödlägen', dodlagen === 0, `${dodlagen} av ${rundor} rundor`);
  check('alla rundor gick att klara', ejKlara === 0, `${ejKlara} av ${rundor} fastnade`);
  check('de ätna talen ger målet (oberoende omräkning)', facitfel === 0, `${facitfel} avvikelser`);
  check('provet spelade brett', rundor >= 6000 && drag > 20000, `${rundor} rundor, ${drag} drag`);
}

// ── 8. lösbarhetsgrinden i sig ───────────────────────────────────────────────
{
  const t = Object.assign({}, M.nyBana(0), { varde: 20 });   // återstod 1
  const r = M.rng(42);
  const bara_for_stora = [5, 6, 7, 8, 9];
  check('utan grind finns inget drag', !M.finnsDrag(t, bara_for_stora));
  const sakrad = M.sakraLosbarhet(t, bara_for_stora, r);
  check('grinden skapar ett drag', M.finnsDrag(t, sakrad), JSON.stringify(sakrad));
  check('grinden behåller antalet brickor', sakrad.length === bara_for_stora.length);
  check('grinden rör inte originalet', bara_for_stora.join() === '5,6,7,8,9');
  const redan_ok = [9, 1, 8];
  check('grinden lämnar en lösbar plan ifred',
    M.sakraLosbarhet(t, redan_ok, r).join() === redan_ok.join());
  // produkt: bara icke-delare ute
  const p = M.nyBana(3);                                     // mål 36
  check('produkt: inget drag bland icke-delare', !M.finnsDrag(p, [5, 7]));
  check('produkt: grinden skapar ett drag', M.finnsDrag(p, M.sakraLosbarhet(p, [5, 7], r)));
  // ersattBricka
  check('ersättning bär vägen när planen är död',
    M.kanAta(t, M.ersattBricka(t, [7, 8, 9], r)));
}

console.log('─'.repeat(60));
console.log(`Talmasken — matematik: ${pass}/${pass + fail} godkända, ${fail} fel`);
process.exit(fail ? 1 : 0);
