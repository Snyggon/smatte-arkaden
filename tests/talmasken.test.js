/**
 * Prov för Talmaskens matematik (spel/talmasken/matte.js).
 * Kör: node tests/talmasken.test.js   (från repo-roten)
 *
 * Inget facit är författat — 7 + 5 = 12 räknas fram, och ekvationerna byggs av
 * kod. Därför finns inget att granska för hand, men allt att verifiera
 * maskinellt. Provet löser varje ställning OBEROENDE av spelets egen kod.
 *
 * ⭐ TRE TYNGDPUNKTER:
 *
 *   §5 EKVATIONERNA LÖSES UR TEXTEN. Provet har en egen liten uttryckstolk och
 *      prövar varje x i ett intervall mot ekvationens BÅDA led — så ett fel i
 *      formuleringen («3x + 5» men svaret räknat på 3x − 5) kan inte slinka
 *      igenom. Samma teknik som tabelljakten.test.js.
 *
 *   §6 HINDERMÖNSTREN FLODFYLLS. Ett mönster kan vara vackert och ändå mura in
 *      en fjärdedel av planen. Provet kräver att varje fri ruta går att nå från
 *      maskens startposition — annars kan brickor hamna där hon aldrig kommer.
 *
 *   §8 DÖDLÄGESPROVET. Tusentals rundor spelas till slut med bara fem brickor på
 *      planen — den riktiga spelsituationen — och vid varje enskilt drag
 *      kontrolleras att minst ett tal går att äta.
 *
 * §4 är ett REGRESSIONSPROV: avståndsregeln ersatte «summan får inte överstiga
 * målet» för att bära negativa tal, och additionsvärlden måste bete sig exakt
 * som förut.
 *
 * §0 vaktar ARKITEKTURREGELN: matte.js får inte röra Phaser eller DOM, för då
 * går den inte längre att köra här. Den ligger FÖRE require, så ett brott ger
 * ett läsbart fel i stället för en stacktrace ur Node.
 *
 * NEGATIVTESTAT (sabotage → rött, mätt på exit-kod):
 *   avståndsregeln tappar teckenkontrollen → §3
 *   avståndet får öka                       → §3
 *   ⚠ att byta < mot <= är INTE ett fel: lika belopp med samma tecken kräver
 *     att talet är 0, vilket redan avvisats. Sabotaget passerade, och det var
 *     påståendet som var fel — inte provet.
 *   produktregeln tappar delbarhetskravet    → §3
 *   ekvationsbygget byter tecken på b        → §5
 *   ett hindermönster murar in ett hörn      → §6
 *   lösbarhetsgrinden görs passiv            → §8
 *   ata muterar tillståndet                  → §7
 *   matte.js rör DOM / använder Math.random  → §0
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
{
  // ⚠ Kommentarerna måste bort först. Filhuvudet förklarar varför Phaser och
  // Math.random är förbjudna — och en kontroll som läser den förklaringen som
  // om den vore kod blir röd av att regeln är dokumenterad. Provet ska mäta
  // KOD, inte prosa. (`https://` överlever strippningen: kolonet skyddar den.)
  const kropp = kalla
    .replace(/^[\s\S]*?['"]use strict['"];/, '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
  [[/\bPhaser\b/, 'Phaser'], [/\bdocument\b/, 'document'], [/\bcanvas\b/i, 'canvas'],
   [/\blocalStorage\b/, 'localStorage'], [/\bfetch\s*\(/, 'fetch()'],
   [/\brequire\s*\(/, 'require()'], [/\bimport\s/, 'import'], [/https?:\/\//, 'extern URL']]
    .forEach(([re, namn]) => check(`matte.js rör inte ${namn}`, !re.test(kropp)));
  check('matte.js använder inte Math.random', !/Math\.random/.test(kropp),
    'rundor måste gå att spela om');
}

const M = require(SRC);
check('matte.js går att köra i Node', typeof M.nyBana === 'function');

// ── 1. modulen exporterar det den ska ────────────────────────────────────────
['VARLDAR','BANOR','MONSTER','nyBana','nyEkvation','aterstod','arKlar','kanAta','utfall',
 'ata','nyttVarde','tillvaxt','finnsDrag','atbaraValorer','sakraLosbarhet','nyaBrickor',
 'ersattBricka','banGeometri','nabaraRutor','rng']
  .forEach((n) => check(`exporterar ${n}`, typeof M[n] !== 'undefined'));

// ── 2. världarna och banorna är välformade ───────────────────────────────────
function primfaktorer(n) {
  const ut = []; n = Math.abs(n);
  for (let p = 2; p * p <= n; p++) while (n % p === 0) { ut.push(p); n /= p; }
  if (n > 1) ut.push(n);
  return ut;
}
check('fyra världar', M.VARLDAR.length === 4, String(M.VARLDAR.length));
check('tre banor i varje värld', M.VARLDAR.every((v) => v.banor.length === 3));
check('tolv banor totalt', M.BANOR.length === 12, String(M.BANOR.length));
check('banorna numreras löpande', M.BANOR.every((b, i) => b.nr === i + 1));
check('sista banan i varje värld är märkt',
  M.BANOR.filter((b) => b.sistaIVarlden).length === 4);

M.BANOR.forEach((b, i) => {
  check(`bana ${b.nr} har fart`, b.fart > 0);
  check(`bana ${b.nr} regel känd`, ['summa','produkt','ekvation'].indexOf(b.regel) >= 0);
  check(`bana ${b.nr} har mönster`, typeof M.MONSTER[b.monster] === 'function');
  if (b.regel === 'summa') {
    // Utan ett steg på 1 åt rätt håll kan återstoden bli mindre än minsta steg.
    const uppat = b.mal > b.start;
    check(`bana ${b.nr} (summa) har steget 1 åt rätt håll`,
      b.valorer.includes(uppat ? 1 : -1), `start ${b.start} → mål ${b.mal}`);
    check(`bana ${b.nr} (summa) startar inte på målet`, b.start !== b.mal);
  } else if (b.regel === 'produkt') {
    const max = Math.max.apply(null, b.valorer), pf = primfaktorer(b.mal);
    check(`bana ${b.nr} (produkt) primfaktorer ryms i valörerna`,
      pf.every((p) => p <= max && b.valorer.includes(p)),
      `${b.mal} = ${pf.join('·')}, största valör ${max}`);
    check(`bana ${b.nr} (produkt) saknar 1:an`, !b.valorer.includes(1),
      'en 1:a går alltid att äta men för aldrig masken framåt');
    check(`bana ${b.nr} (produkt) startar på 1`, b.start === 1);
  } else {
    check(`bana ${b.nr} (ekvation) har nivå`, [1,2,3].indexOf(b.ekvationsniva) >= 0);
    check(`bana ${b.nr} (ekvation) kräver flera lösningar`, b.mal >= 3);
  }
  check(`bana ${b.nr} går att skapa`, M.nyBana(i, M.rng(1)).mal === b.mal);
});

// ── 3. kanAta — oberoende omräkning över hela möjlighetsrymden ───────────────
{
  let fel = 0, provade = 0;
  M.BANOR.forEach((b, i) => {
    if (b.regel === 'ekvation') return;             // provas i §5
    const grund = M.nyBana(i, M.rng(1));
    const stallningar = [];
    if (b.regel === 'summa') {
      const lo = Math.min(b.start, b.mal) - 5, hi = Math.max(b.start, b.mal) + 5;
      for (let v = lo; v <= hi; v++) stallningar.push(v);
    } else {
      for (let d = 1; d <= b.mal; d++) if (b.mal % d === 0) stallningar.push(d);
    }
    stallningar.forEach((varde) => {
      const t = Object.assign({}, grund, { varde });
      for (let v = -14; v <= 20; v++) {
        provade++;
        let vantat;
        if (b.regel === 'produkt') {
          vantat = v >= 1 && varde * v <= b.mal && b.mal % (varde * v) === 0;
        } else {
          const fore = b.mal - varde, efter = b.mal - (varde + v);
          vantat = v !== 0 && fore !== 0 &&
            (efter === 0 || Math.sign(efter) === Math.sign(fore)) &&
            Math.abs(efter) < Math.abs(fore);
        }
        if (M.kanAta(t, v) !== vantat) fel++;
      }
      [0.5, -2.5, NaN, Infinity, '3', null, undefined].forEach((v) => {
        provade++; if (M.kanAta(t, v) !== false) fel++;
      });
    });
  });
  check('kanAta stämmer mot oberoende omräkning', fel === 0, `${fel} avvikelser av ${provade}`);
  check('kanAta provade brett', provade > 4000, String(provade));
}

// ── 4. REGRESSION: additionsvärlden beter sig som före avståndsregeln ────────
// Den gamla regeln var «heltal ≥ 1 och varde + v ≤ mal». Avståndsregeln ersatte
// den för att bära negativa tal, och får inte ha ändrat värld 1 en enda gång.
{
  let skillnader = 0, provade = 0, banor = 0;
  M.BANOR.forEach((b, i) => {
    if (b.regel !== 'summa' || b.start !== 0 || b.mal <= 0) return;
    if (b.valorer.some((v) => v < 1)) return;        // bara den rent positiva världen
    banor++;
    const grund = M.nyBana(i, M.rng(1));
    for (let varde = 0; varde <= b.mal; varde++) {
      const t = Object.assign({}, grund, { varde });
      for (let v = -2; v <= b.mal + 3; v++) {
        provade++;
        const gammal = Number.isInteger(v) && v >= 1 && varde + v <= b.mal;
        if (M.kanAta(t, v) !== gammal) skillnader++;
      }
    }
  });
  check('additionsvärlden oförändrad av avståndsregeln', skillnader === 0,
    `${skillnader} skillnader av ${provade}`);
  check('regressionen täckte additionsbanorna', banor === 3 && provade > 2000,
    `${banor} banor, ${provade} prov`);
}

// ── 5. ⭐ EKVATIONERNA LÖSES OBEROENDE UR TEXTEN ─────────────────────────────
// Egen tolk. Ingen eval: en rekursiv parser som bara förstår tal, x och + − ( ).
function evalUttryck(s, x) {
  const txt = String(s).replace(/−/g, '-').replace(/\s+/g, '');
  let i = 0;
  const kika = () => txt[i];
  function primar() {
    if (kika() === '(') { i++; const v = summa(); if (kika() !== ')') throw 0; i++; return v; }
    let tal = null;
    if (/[0-9]/.test(kika() || '')) { let s0 = ''; while (/[0-9]/.test(txt[i] || '')) s0 += txt[i++]; tal = parseInt(s0, 10); }
    if (kika() === 'x') { i++; return (tal === null ? 1 : tal) * x; }     // 3x, x
    if (kika() === '(') { const inre = primar(); return (tal === null ? 1 : tal) * inre; }  // 3(x+2)
    if (tal === null) throw 0;
    return tal;
  }
  function unar() {
    if (kika() === '-') { i++; return -unar(); }
    if (kika() === '+') { i++; return unar(); }
    return primar();
  }
  function summa() {
    let v = unar();
    while (kika() === '+' || kika() === '-') { const op = txt[i++]; const h = unar(); v = op === '+' ? v + h : v - h; }
    return v;
  }
  try { const v = summa(); return i === txt.length ? v : null; } catch (e) { return null; }
}
function losUrText(text) {
  const delar = String(text).split('=');
  if (delar.length !== 2) return null;
  const svar = [];
  for (let x = -60; x <= 60; x++) {
    const a = evalUttryck(delar[0], x), b = evalUttryck(delar[1], x);
    if (a === null || b === null) return null;
    if (a === b) svar.push(x);
  }
  return svar;
}
// ⚠ Tolken måste kunna misslyckas — annars bevisar §5 ingenting.
check('tolken läser 3x + 5 rätt', evalUttryck('3x + 5', 4) === 17);
check('tolken läser 2(x − 3) rätt', evalUttryck('2(x − 3)', 5) === 4);
check('tolken läser x + 7 rätt', evalUttryck('x + 7', 1) === 8);
check('tolken läser 5x − 2 rätt', evalUttryck('5x − 2', 3) === 13);
check('tolken avvisar skräp', evalUttryck('3y + 1', 2) === null);

{
  let fel = 0, tvetydiga = 0, provade = 0;
  const exempel = {};
  [1, 2, 3].forEach((niva) => {
    for (let n = 0; n < 700; n++) {
      const e = M.nyEkvation(niva, M.rng(niva * 100003 + n));
      provade++;
      if (!exempel[niva]) exempel[niva] = e.text + '  (x = ' + e.svar + ')';
      const rotter = losUrText(e.text);
      if (rotter === null) { fel++; continue; }
      if (rotter.length !== 1) { tvetydiga++; continue; }
      if (rotter[0] !== e.svar) fel++;
    }
  });
  check('varje ekvation har det svar den påstår', fel === 0, `${fel} fel av ${provade}`);
  check('varje ekvation har exakt en rot', tvetydiga === 0, `${tvetydiga} tvetydiga`);
  check('ekvationsprovet gick brett', provade === 2100, String(provade));
  check('ekvationer skrivs utan «1x»',
    ![exempel[1], exempel[2], exempel[3]].some((s) => /(^|[^0-9])1x/.test(s)),
    JSON.stringify(exempel));

  const t = M.nyBana(9, M.rng(5));
  check('ekvation: svaret går att äta', M.kanAta(t, t.ekvation.svar));
  check('ekvation: allt annat spräcker',
    [-3, 0, 1, 99, t.ekvation.svar + 1, t.ekvation.svar - 1]
      .filter((v) => v !== t.ekvation.svar).every((v) => !M.kanAta(t, v)));
  const efter = M.ata(t, t.ekvation.svar, M.rng(9));
  check('ekvation: värdet räknar lösta, inte talet', efter.tillstand.varde === 1);
  check('ekvation: en ny ekvation kommer',
    efter.tillstand.ekvation.text !== t.ekvation.text ||
    efter.tillstand.ekvation.svar !== t.ekvation.svar);
  check('ekvation: tillväxten är fast', M.tillvaxt(t, 12) === 4 && M.tillvaxt(t, 2) === 4);
}

// ── 6. ⭐ HINDERMÖNSTREN — varje fri ruta måste gå att nå ────────────────────
{
  const R = M.RUTOR;
  M.BANOR.forEach((b, i) => {
    const g = M.banGeometri(i);
    const murad = new Set(g.hinder.map((h) => h.x + ':' + h.y));
    check(`bana ${b.nr}: starten är inte murad`, !murad.has(g.start.x + ':' + g.start.y));
    const d = { hoger: [1,0], vanster: [-1,0], upp: [0,-1], ner: [0,1] }[g.riktning];
    check(`bana ${b.nr}: riktningen är känd`, !!d, g.riktning);
    // maskens tre startsegment ligger bakåt, och den behöver rum framåt
    let fritt = !!d;
    if (d) for (let k = -2; k <= 3; k++) {
      const x = g.start.x + d[0] * k, y = g.start.y + d[1] * k;
      if (x < 0 || y < 0 || x >= R || y >= R || murad.has(x + ':' + y)) fritt = false;
    }
    check(`bana ${b.nr}: startkorridoren är fri`, fritt);

    const nabara = M.nabaraRutor(i);
    let avskurna = 0;
    for (let x = 0; x < R; x++) for (let y = 0; y < R; y++) {
      const k = x + ':' + y;
      if (!murad.has(k) && !nabara.has(k)) avskurna++;
    }
    check(`bana ${b.nr}: ingen fri ruta är avskuren`, avskurna === 0, `${avskurna} rutor`);
    check(`bana ${b.nr}: planen är inte igenmurad`, nabara.size > R * R * 0.5,
      `${nabara.size} av ${R * R} nåbara`);
  });
  // ⚠ Grinden måste kunna hitta ett murat hörn — annars mäter §6 ingenting.
  const muradF = new Set(['1:0', '0:1', '1:1']);
  const sedda = new Set(['9:9']); const ko = [{ x: 9, y: 9 }];
  while (ko.length) { const p = ko.shift();
    [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx,dy]) => { const x=p.x+dx,y=p.y+dy,k=x+':'+y;
      if (x<0||y<0||x>=R||y>=R||muradF.has(k)||sedda.has(k)) return; sedda.add(k); ko.push({x,y}); }); }
  check('flodfyllningen hittar ett avskuret hörn', !sedda.has('0:0'));
}

// ── 7. ata muterar aldrig ────────────────────────────────────────────────────
{
  const t = M.nyBana(0, M.rng(1));
  const fore = JSON.stringify(t);
  const r = M.ata(t, 7);
  check('ata returnerar nytt tillstånd', r.tillstand !== t);
  check('ata lämnar originalet orört', JSON.stringify(t) === fore);
  check('ata bokför det ätna', r.tillstand.atna.length === 1 && r.tillstand.atna[0] === 7);
  check('ata vid spräck ändrar inget',
    M.ata(Object.assign({}, t, { varde: 20 }), 5).tillstand.varde === 20);
  check('tillväxt = talets belopp', M.tillvaxt(t, 7) === 7 && M.tillvaxt(t, -7) === 7);
}

// ── 8. ⭐ DÖDLÄGESPROVET — hela rundor med bara fem brickor på planen ────────
{
  const BRICKOR = 5, RUNDOR_PER_BANA = 220;
  const strategier = {
    slumpad: (m, r) => m[Math.floor(r() * m.length)],
    girig: (m) => m.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)),
    forsiktig: (m) => m.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a))
  };
  let dodlagen = 0, ejKlara = 0, facitfel = 0, rundor = 0, drag = 0;

  Object.keys(strategier).forEach((namn) => {
    M.BANOR.forEach((b, i) => {
      for (let n = 0; n < RUNDOR_PER_BANA; n++) {
        const r = M.rng(1000 * i + n + namn.length * 77777);
        let t = M.nyBana(i, r);
        let plan = M.nyaBrickor(t, BRICKOR, r);
        let varv = 0;
        rundor++;
        while (!M.arKlar(t) && varv++ < 600) {
          if (!M.finnsDrag(t, plan)) { dodlagen++; break; }     // ⭐ invarianten
          const mojliga = plan.filter((v) => M.kanAta(t, v));
          const val = strategier[namn](mojliga, r);
          const idx = plan.indexOf(val);
          const ovriga = plan.slice(0, idx).concat(plan.slice(idx + 1));
          const res = M.ata(t, val, r);
          drag++;
          if (res.status === 'sprack') { dodlagen++; break; }
          t = res.tillstand;
          plan = ovriga.concat([M.ersattBricka(t, ovriga, r)]);
        }
        if (!M.arKlar(t)) { ejKlara++; continue; }
        // ── oberoende kontrollräkning av det som faktiskt åts ──
        let facit;
        if (t.regel === 'produkt') facit = t.atna.reduce((a, v) => a * v, b.start);
        else if (t.regel === 'ekvation') facit = t.atna.length;
        else facit = t.atna.reduce((a, v) => a + v, b.start);
        if (facit !== t.mal) facitfel++;
      }
    });
  });
  check('inga dödlägen', dodlagen === 0, `${dodlagen} av ${rundor} rundor`);
  check('alla rundor gick att klara', ejKlara === 0, `${ejKlara} av ${rundor} fastnade`);
  check('de ätna talen ger målet (oberoende omräkning)', facitfel === 0, `${facitfel} avvikelser`);
  check('provet spelade brett', rundor >= 7000 && drag > 30000, `${rundor} rundor, ${drag} drag`);
}

// ── 9. lösbarhetsgrinden i sig ───────────────────────────────────────────────
{
  const r = M.rng(42);
  const t = Object.assign({}, M.nyBana(0, r), { varde: 20 });   // mål 21, återstod 1
  const forStora = [5, 6, 7, 8, 9];
  check('utan grind finns inget drag', !M.finnsDrag(t, forStora));
  const sakrad = M.sakraLosbarhet(t, forStora, r);
  check('grinden skapar ett drag', M.finnsDrag(t, sakrad), JSON.stringify(sakrad));
  check('grinden behåller antalet brickor', sakrad.length === forStora.length);
  check('grinden rör inte originalet', forStora.join() === '5,6,7,8,9');
  check('grinden lämnar en lösbar plan ifred',
    M.sakraLosbarhet(t, [9, 1, 8], r).join() === '9,1,8');
  const p = M.nyBana(3, r);                                     // produkt, mål 36
  check('produkt: inget drag bland icke-delare', !M.finnsDrag(p, [5, 7]));
  check('produkt: grinden skapar ett drag', M.finnsDrag(p, M.sakraLosbarhet(p, [5, 7], r)));
  const neg = M.nyBana(6, r);                                   // negativa, 24 → 0
  check('negativa: att öka för bort från målet', !M.kanAta(neg, 3));
  check('negativa: att minska går bra', M.kanAta(neg, -9));
  check('negativa: för stort steg passerar målet',
    !M.kanAta(Object.assign({}, neg, { varde: 4 }), -9));
  check('ersättning bär vägen när planen är död', M.kanAta(t, M.ersattBricka(t, [7, 8, 9], r)));
}

console.log('─'.repeat(60));
console.log(`Talmasken — matematik: ${pass}/${pass + fail} godkända, ${fail} fel`);
process.exit(fail ? 1 : 0);
