/**
 * matte.js — Talmaskens matematik.
 *
 * ⚠⚠ DEN HÄR FILEN FÅR ALDRIG IMPORTERA PHASER ELLER RÖRA DOM.
 *
 * Skälet är Smattes förtroendekedja: provsviten (tests/talmasken.test.js) kör
 * den här filen i Node, utan webbläsare, och räknar om varje värde oberoende av
 * spelets egen kod. Den möjligheten dör i samma sekund som matematiken flyttar
 * in i en Phaser-scen. Samma separation som /*LOGIK*​/-blocken i labb-kitet.
 *
 * SPELET: masken äter tal och ska landa på EXAKT måltalet. Ett tal som för den
 * förbi målet — eller bort från det — spräcker den. Maskens längd är dess värde.
 *
 * FYRA VÄRLDAR, tre banor i varje, i stigande svårighet:
 *   1. Addition       summa mot ett måltal
 *   2. Multiplikation produkten får inte överstiga målet — men fel faktor är
 *                     tillåten, tyst och irreversibel
 *   3. Negativa tal   samma avståndsregel, men nu går talen åt båda håll
 *   4. Ekvationer     lös ekvationen och ät upp x
 *
 * ⭐ REGELN «summa» ÄR EGENTLIGEN EN AVSTÅNDSREGEL: varje tal måste föra masken
 * NÄRMARE målet utan att passera det. För bara positiva tal från 0 är det exakt
 * «summan får inte överstiga målet» — så värld 1 beter sig precis som förr — men
 * samma regel bär hela värld 3 utan ett nytt regelfall. Provet vaktar båda
 * påståendena: att värld 3 fungerar, och att värld 1 inte ändrade beteende.
 *
 * ⭐ DEN BÄRANDE INVARIANTEN — LÖSBARHET. Det måste alltid finnas minst ett tal
 * på planen som masken får äta. Utan den garantin kan spelaren hamna i ett läge
 * där varje bricka spräcker henne, och då är spelet orättvist på ett sätt hon
 * inte kan se. `sakraLosbarhet()` upprätthåller den, och provsviten spelar
 * tusentals rundor till slut för att bevisa att dödläge aldrig uppstår.
 *
 * ⭐ HINDERMÖNSTREN ÄR RITADE, INTE SLUMPADE. En bana man kan lära sig är en
 * bana värd att spela om. De bor här och inte i spel.js för att de är geometri,
 * inte grafik — och för att provet då kan bevisa att varje ruta går att nå.
 *
 * Node:    const M = require('./matte.js')
 * Browser: <script src="matte.js"></script>  →  window.TalmaskenMatte
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TalmaskenMatte = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RUTOR = 19;                       // planen är RUTOR × RUTOR

  // ── Hindermönster ─────────────────────────────────────────────────────────
  // Varje mönster ger sina rutor OCH var masken startar, så ett mönster aldrig
  // kan mura in sin egen startposition. Provet flodfyller planen och kräver att
  // varje fri ruta går att nå från starten.
  const MONSTER = {
    inga: () => ({ hinder: [], start: { x: 9, y: 9 }, riktning: 'hoger' }),

    // Fyra pelare — öppen bana med något att runda.
    pelare: () => {
      const h = [];
      [[5, 5], [13, 5], [5, 13], [13, 13]].forEach(([x, y]) => {
        for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) h.push({ x: x + dx, y: y + dy });
      });
      return { hinder: h, start: { x: 9, y: 9 }, riktning: 'hoger' };
    },

    // Ett kors med öppning i mitten av varje arm.
    kors: () => {
      const h = [];
      for (let i = 3; i <= 15; i++) {
        if (i >= 8 && i <= 10) continue;          // öppningarna
        h.push({ x: i, y: 9 }, { x: 9, y: i });
      }
      return { hinder: h, start: { x: 9, y: 2 }, riktning: 'hoger' };
    },

    // Ring med fyra portar — man kan bo inne i den eller runt den.
    ring: () => {
      const h = [];
      for (let i = 4; i <= 14; i++) {
        const port = i >= 8 && i <= 10;
        if (!port) h.push({ x: i, y: 4 }, { x: i, y: 14 }, { x: 4, y: i }, { x: 14, y: i });
      }
      return { hinder: h, start: { x: 9, y: 9 }, riktning: 'hoger' };
    },

    // Tre lodräta väggar med förskjutna öppningar — tvingar fram slalom.
    korridorer: () => {
      const h = [];
      [[4, 3], [9, 11], [14, 3]].forEach(([x, oppning]) => {
        for (let y = 1; y < RUTOR - 1; y++) {
          if (y >= oppning && y <= oppning + 3) continue;
          h.push({ x, y });
        }
      });
      return { hinder: h, start: { x: 1, y: 5 }, riktning: 'ner' };
    },

    // Fyra hakar — det trängsta mönstret, sist i progressionen.
    hakar: () => {
      const h = [];
      const hake = (x, y, sx, sy) => {
        for (let i = 0; i < 5; i++) h.push({ x: x + sx * i, y });
        for (let i = 1; i < 5; i++) h.push({ x, y: y + sy * i });
      };
      hake(3, 3, 1, 1); hake(15, 3, -1, 1); hake(3, 15, 1, -1); hake(15, 15, -1, -1);
      return { hinder: h, start: { x: 9, y: 9 }, riktning: 'hoger' };
    }
  };

  // ── Världarna ─────────────────────────────────────────────────────────────
  // ⚠ SUMMA/AVSTÅND: valörerna måste innehålla ±1, annars kan återstoden bli
  //   mindre än minsta steg och spelaren står i ett dödläge ingen regel tar
  //   henne ur.
  // ⚠ PRODUKT: målets primfaktorer måste alla rymmas i valörspannet, av exakt
  //   samma skäl.
  // Båda kraven provas maskinellt i tests/talmasken.test.js §2.
  const H1 = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const H2 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const NEG = [-9, -8, -7, -6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  const VARLDAR = [
    {
      id: 'addition', namn: 'Addition', farg: 0x16BD92, tecken: '+',
      banor: [
        { namn: 'Tjugoett',   regel: 'summa', mal: 21, start: 0, valorer: H1, fart: 5.5, monster: 'inga' },
        { namn: 'Trettio',    regel: 'summa', mal: 30, start: 0, valorer: H1, fart: 6.5, monster: 'pelare' },
        { namn: 'Fyrtiofem',  regel: 'summa', mal: 45, start: 0, valorer: H2, fart: 7.0, monster: 'kors' }
      ]
    },
    {
      id: 'multiplikation', namn: 'Multiplikation', farg: 0xB07CF6, tecken: '×',
      banor: [
        { namn: 'Trettiosex',   regel: 'produkt', mal: 36,  start: 1, valorer: [2,3,4,5,6,7,8,9],        fart: 6.0, monster: 'inga' },
        { namn: 'Sjuttiotvå',   regel: 'produkt', mal: 72,  start: 1, valorer: [2,3,4,5,6,7,8,9,10,11,12], fart: 6.8, monster: 'pelare' },
        { namn: 'Etthundrafyrtiofyra', regel: 'produkt', mal: 144, start: 1, valorer: [2,3,4,5,6,7,8,9,10,11,12], fart: 7.4, monster: 'ring' }
      ]
    },
    {
      id: 'negativa', namn: 'Negativa tal', farg: 0xF5A623, tecken: '−',
      banor: [
        { namn: 'Ner till noll',  regel: 'summa', mal: 0,   start: 24,  valorer: NEG, fart: 6.0, monster: 'inga' },
        { namn: 'Under nollan',   regel: 'summa', mal: -12, start: 0,   valorer: NEG, fart: 6.8, monster: 'ring' },
        { namn: 'Fram och åter',  regel: 'summa', mal: 7,   start: -18, valorer: NEG, fart: 7.4, monster: 'korridorer' }
      ]
    },
    {
      id: 'ekvationer', namn: 'Ekvationer', farg: 0x5AC8FA, tecken: 'x',
      banor: [
        { namn: 'Ät upp x',      regel: 'ekvation', mal: 5, start: 0, ekvationsniva: 1, fart: 5.5, monster: 'inga' },
        { namn: 'x på båda sidor', regel: 'ekvation', mal: 5, start: 0, ekvationsniva: 2, fart: 6.2, monster: 'pelare' },
        { namn: 'Parenteser',    regel: 'ekvation', mal: 5, start: 0, ekvationsniva: 3, fart: 6.8, monster: 'hakar' }
      ]
    }
  ];

  // Platt lista — banorna numreras löpande genom hela spelet.
  const BANOR = [];
  VARLDAR.forEach((v, vi) => v.banor.forEach((b, bi) => {
    BANOR.push(Object.assign({}, b, {
      nr: BANOR.length + 1, varld: v.id, varldNamn: v.namn,
      varldFarg: v.farg, varldIndex: vi, banaIVarld: bi,
      sistaIVarlden: bi === v.banor.length - 1
    }));
  }));

  // ── Slumpgenerator med frö ────────────────────────────────────────────────
  // Egen mulberry32 i stället för det inbyggda: provsviten måste kunna spela om
  // exakt samma runda när något går sönder.
  function rng(fro) {
    let a = fro >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const slumpUr = (lista, r) => lista[Math.floor(r() * lista.length)];
  const heltal = (r, min, max) => min + Math.floor(r() * (max - min + 1));

  // ── Ekvationer ────────────────────────────────────────────────────────────
  /**
   * Bygger en ekvation med HELTALSLÖSNING på tre nivåer. Returnerar både texten
   * och svaret — och provet löser varje ekvation OBEROENDE ur texten, så ett fel
   * i formuleringen kan inte slinka igenom.
   */
  function nyEkvation(niva, r) {
    const x = heltal(r, 2, 12);
    if (niva === 1) {                                   // ax + b = c
      const a = heltal(r, 2, 6), b = heltal(r, -9, 9);
      return { text: term(a) + 'x ' + tecken(b) + ' = ' + (a * x + b), svar: x };
    }
    if (niva === 2) {                                   // ax + b = cx + d
      let a = heltal(r, 3, 8), c = heltal(r, 1, a - 1); // a > c ⇒ koefficienten blir positiv
      const b = heltal(r, -9, 9), d = (a - c) * x + b;
      return { text: term(a) + 'x ' + tecken(b) + ' = ' + term(c) + 'x ' + tecken(d), svar: x };
    }
    // niva 3: a(x + b) = c
    const a = heltal(r, 2, 6), b = heltal(r, -8, 8);
    return { text: term(a) + '(x ' + tecken(b) + ') = ' + (a * (x + b)), svar: x };
  }
  const term = (a) => (a === 1 ? '' : String(a));       // «x», aldrig «1x»
  const tecken = (b) => (b < 0 ? '− ' + Math.abs(b) : '+ ' + b);

  // ── Tillstånd ─────────────────────────────────────────────────────────────
  function nyBana(index, r) {
    const bana = BANOR[index];
    if (!bana) throw new Error('okänd bana: ' + index);
    const t = {
      banaIndex: index,
      regel: bana.regel,
      mal: bana.mal,
      valorer: (bana.valorer || []).slice(),
      varde: bana.start,
      atna: []
    };
    if (bana.regel === 'ekvation') {
      t.ekvationsniva = bana.ekvationsniva;
      t.ekvation = nyEkvation(bana.ekvationsniva, r || rng(1));
    }
    return t;
  }

  /**
   * Vad som återstår till målet.
   *   summa   — det signerade avståndet (kan vara negativt)
   *   produkt — kvoten
   *   ekvation— antalet ekvationer kvar
   */
  function aterstod(t) {
    if (t.regel === 'produkt') return t.mal / t.varde;
    return t.mal - t.varde;
  }

  function arKlar(t) { return t.varde === t.mal; }

  /**
   * Får masken äta talet v?
   *
   * SUMMA (avståndsregeln): talet måste föra masken NÄRMARE målet utan att
   *   passera det. För bara positiva tal från 0 är det samma sak som att summan
   *   inte får överstiga målet — och för negativa valörer faller regeln ut av
   *   sig själv: från −18 mot 7 duger bara positiva tal, och inte så stora att
   *   masken hoppar över.
   *
   * ⭐⭐ PRODUKT: bara att produkten inte får ÖVERSTIGA målet.
   *   Att äta en 7:a när målet är 36 är alltså TILLÅTET — fast 36 = 2²·3² inte
   *   har någon sjua i sig och målet därmed är förlorat i samma stund. Spelet
   *   säger ingenting. Du fortsätter åka runt tills du själv tänker «fan också»,
   *   och rundan tar slut när inget tal längre ryms under målet.
   *   (Simons beslut 2026-08-26: «det tror jag kan hjälpa inlärningen och fokus
   *   på nästa runda».) Delbarhetskravet finns kvar — men som `bevararMal()`,
   *   ett RÅD som grinden följer, inte en spärr som stoppar spelaren.
   *   Därmed har multiplikationsvärlden två olika sorters fel: att äta för
   *   mycket smäller direkt, medan fel faktor är tyst och irreversibelt.
   *
   * EKVATION: bara ekvationens lösning går att äta. Allt annat spräcker.
   */
  function kanAta(t, v) {
    if (!Number.isInteger(v)) return false;
    if (t.regel === 'ekvation') return v === t.ekvation.svar;
    if (t.regel === 'produkt') {
      if (v < 1) return false;
      return t.varde * v <= t.mal;
    }
    if (v === 0) return false;                       // för aldrig masken framåt
    const fore = t.mal - t.varde, efter = t.mal - (t.varde + v);
    if (fore === 0) return false;                    // redan framme
    // Samma sida om målet (eller precis framme) och strikt närmare.
    return (efter === 0 || Math.sign(efter) === Math.sign(fore)) && Math.abs(efter) < Math.abs(fore);
  }

  /** Vad som händer om masken äter v — utan att ändra något. */
  function utfall(t, v) {
    if (!kanAta(t, v)) return 'sprack';
    const ny = nyttVarde(t, v);
    return ny === t.mal ? 'klar' : 'fortsatt';
  }

  function nyttVarde(t, v) {
    if (t.regel === 'produkt') return t.varde * v;
    if (t.regel === 'ekvation') return t.varde + 1;   // en löst ekvation
    return t.varde + v;
  }

  /** Äter v. Returnerar ETT NYTT tillstånd — muterar aldrig det gamla. */
  function ata(t, v, r) {
    const status = utfall(t, v);
    if (status === 'sprack') return { status, tillstand: t };
    const ny = Object.assign({}, t, {
      varde: nyttVarde(t, v),
      atna: t.atna.concat([v])
    });
    if (t.regel === 'ekvation' && status !== 'klar') {
      ny.ekvation = nyEkvation(t.ekvationsniva, r || rng(ny.varde * 7919 + v));
    }
    return { status, tillstand: ny };
  }

  /**
   * Hur många segment masken växer av att äta v.
   * I räknevärldarna ÄR längden värdet. I ekvationsvärlden finns inget värde
   * att spegla — där är tillväxten fast, annars skulle en lösning på 12 göra
   * masken dubbelt så lång som en på 6 utan att det betydde något.
   */
  function tillvaxt(t, v) {
    if (t.regel === 'ekvation') return 4;
    return Math.abs(v);
  }

  // ── Målet: nåbart eller förlorat ──────────────────────────────────────────

  /**
   * ⭐ Leder det här talet fortfarande till målet?
   *
   * Detta ÄR den gamla produktregeln — men den är inte längre en spärr som
   * stoppar spelaren, utan ett RÅD som lösbarhetsgrinden följer när den lägger
   * ut brickor. Spelaren får göra fel; grinden ser bara till att det alltid
   * finns ett rätt val att göra i stället.
   */
  function bevararMal(t, v) {
    if (!kanAta(t, v)) return false;
    if (t.regel !== 'produkt') return true;
    return t.mal % (t.varde * v) === 0;
  }

  /**
   * ⭐ Är målet över huvud taget nåbart härifrån?
   *
   * Bara produktvärlden kan svara nej: har masken ätit en 7:a mot målet 36 är
   * produkten inte längre en delare av 36, och ingen kombination av heltal kan
   * ta den dit. I summa- och ekvationsvärldarna kan spelaren aldrig måla in sig
   * — avståndsregeln tillåter inget drag som gör målet onåbart, och en ekvation
   * har bara ett svar.
   */
  function pastVag(t) {
    if (t.regel !== 'produkt') return true;
    return t.mal % t.varde === 0;
  }

  /**
   * ⭐ Går banan att spela BLINT — med det löpande värdet dolt?
   *
   * Bara där värdet är något man RÄKNAR fram. I ekvationsvärlden är «värdet»
   * antalet lösta ekvationer, och att dölja en räknare från 0 till 5 skulle
   * inte kräva någon huvudräkning alls — bara göra HUD:en sämre.
   */
  function blintMojligt(t) {
    return t.regel === 'summa' || t.regel === 'produkt';
  }

  // ── Lösbarhet ─────────────────────────────────────────────────────────────
  function finnsDrag(t, varden) { return varden.some((v) => kanAta(t, v)); }

  /** Alla valörer masken får äta just nu — även de som förstör målet. */
  function atbaraValorer(t) {
    if (t.regel === 'ekvation') return [t.ekvation.svar];
    return t.valorer.filter((v) => kanAta(t, v));
  }

  /** De valörer som också leder vidare mot målet. Grindens urval. */
  function malValorer(t) {
    if (t.regel === 'ekvation') return [t.ekvation.svar];
    return t.valorer.filter((v) => bevararMal(t, v));
  }

  /**
   * ⭐⭐ Garanterar att det alltid finns ett RÄTT val — så länge målet är nåbart.
   *
   * Invarianten är omformulerad sedan multiplikationsvärlden började släppa
   * igenom fel faktorer. Förr: «det finns alltid ett tal som går att äta».
   * Nu: «så länge målet går att nå finns alltid ett tal som leder dit».
   *
   * ⚠ Har spelaren redan gjort målet onåbart rör grinden ingenting. Dödläge är
   *   då det RÄTTA utfallet — spelet ska inte rädda henne ur ett val hon gjort,
   *   och det är just där rundan ska ta slut.
   *
   * Brickor som förstör målet ska finnas kvar: de är hela faran och därmed hela
   * anledningen att tänka efter. Returnerar en NY lista; rör aldrig den inskickade.
   */
  function sakraLosbarhet(t, varden, r) {
    if (arKlar(t) || !pastVag(t)) return varden.slice();
    if (varden.some((v) => bevararMal(t, v))) return varden.slice();
    const mojliga = malValorer(t);
    if (!mojliga.length) throw new Error(
      'banan är felkonstruerad: inget tal leder till målet vid värde ' + t.varde + ' mot mål ' + t.mal);
    const ut = varden.slice();
    ut[Math.floor(r() * ut.length)] = slumpUr(mojliga, r);
    return ut;
  }

  /** Kandidatvärden att strö ut. I ekvationsvärlden: svaret plus lockbeten. */
  function lockbeten(t, r) {
    const svar = t.ekvation.svar, ut = [];
    let varv = 0;
    while (ut.length < 6 && varv++ < 80) {
      const fel = svar + heltal(r, -6, 6);
      if (fel !== svar && fel >= 1 && fel <= 20 && ut.indexOf(fel) < 0) ut.push(fel);
    }
    return ut;
  }

  /**
   * Nya brickvärden till planen. Blandar ätbara och farliga tal och kör sedan
   * lösbarhetsgrinden — så en plan kan vara full av fällor, men aldrig bara.
   */
  function nyaBrickor(t, antal, r) {
    const kalla = t.regel === 'ekvation' ? lockbeten(t, r) : t.valorer;
    const ut = [];
    for (let i = 0; i < antal; i++) ut.push(slumpUr(kalla, r));
    return sakraLosbarhet(t, ut, r);
  }

  /**
   * En ny bricka som ersätter en uppäten.
   *
   * Ligger det redan något ätbart kvar på planen får den nya vara vad som helst
   * — även en fälla. Är planen tom på vägar framåt MÅSTE den nya bära vägen.
   */
  function ersattBricka(t, ovrigaVarden, r) {
    const kalla = t.regel === 'ekvation' ? lockbeten(t, r) : t.valorer;
    // Målet redan förlorat, eller finns det redan ett rätt val kvar? Då får den
    // nya brickan vara vad som helst — även en fälla.
    if (arKlar(t) || !pastVag(t)) return slumpUr(kalla, r);
    if (ovrigaVarden.some((v) => bevararMal(t, v))) return slumpUr(kalla, r);
    const mojliga = malValorer(t);
    if (!mojliga.length) throw new Error(
      'banan är felkonstruerad: inget tal leder till målet vid värde ' + t.varde + ' mot mål ' + t.mal);
    return slumpUr(mojliga, r);
  }

  // ── Banans geometri ───────────────────────────────────────────────────────
  function banGeometri(index) {
    const namn = BANOR[index].monster || 'inga';
    const m = MONSTER[namn];
    if (!m) throw new Error('okänt hindermönster: ' + namn);
    const g = m();
    // Inga dubbletter och inget utanför planen.
    const sedda = new Set(), rena = [];
    g.hinder.forEach((h) => {
      const k = h.x + ':' + h.y;
      if (h.x < 0 || h.y < 0 || h.x >= RUTOR || h.y >= RUTOR || sedda.has(k)) return;
      sedda.add(k); rena.push(h);
    });
    return { hinder: rena, start: g.start, riktning: g.riktning, monster: namn };
  }

  /**
   * ⭐ Flodfyllning från starten: vilka rutor går att nå?
   *
   * Ett hindermönster kan vara vackert och ändå mura in en fjärdedel av planen,
   * och då hamnar brickor på rutor masken aldrig kommer åt. Spelet lägger bara
   * brickor på nåbara rutor, och provet kräver att INGEN fri ruta är avskuren.
   */
  function nabaraRutor(index) {
    const g = banGeometri(index);
    const murad = new Set(g.hinder.map((h) => h.x + ':' + h.y));
    const sedda = new Set(), ko = [g.start];
    sedda.add(g.start.x + ':' + g.start.y);
    while (ko.length) {
      const p = ko.shift();
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const x = p.x + dx, y = p.y + dy, k = x + ':' + y;
        if (x < 0 || y < 0 || x >= RUTOR || y >= RUTOR) return;
        if (murad.has(k) || sedda.has(k)) return;
        sedda.add(k); ko.push({ x, y });
      });
    }
    return sedda;
  }

  return {
    RUTOR, VARLDAR, BANOR, MONSTER,
    rng, nyBana, nyEkvation, aterstod, arKlar, kanAta, utfall, ata, nyttVarde,
    tillvaxt, finnsDrag, atbaraValorer, malValorer, bevararMal, pastVag, blintMojligt,
    sakraLosbarhet, nyaBrickor, ersattBricka,
    banGeometri, nabaraRutor
  };
});
