/**
 * matte.js — Talmaskens matematik.
 *
 * ⚠⚠ DEN HÄR FILEN FÅR ALDRIG IMPORTERA PHASER ELLER RÖRA DOM.
 *
 * Skälet är Smattes förtroendekedja: provsviten (tests/talmasken.test.js) kör
 * den här filen i Node, utan webbläsare, och räknar om varje värde oberoende av
 * spelets egen kod. Den möjligheten dör i samma sekund som matematiken flyttar
 * in i en Phaser-scen. Samma separation som /*LOGIK*​/-blocken i labb-kitet och
 * som gör tabelljakten.test.js (137 prov) möjlig.
 *
 * SPELET: masken äter tal. Den ackumulerar dem — genom addition eller
 * multiplikation beroende på bana — och ska landa på EXAKT måltalet. Ett tal som
 * skulle föra den förbi målet spräcker den. Maskens längd är dess värde: äter
 * den 7 växer den 7 segment, så kroppen på skärmen ÄR summan.
 *
 * ⭐ DEN BÄRANDE INVARIANTEN — LÖSBARHET. Det måste alltid finnas minst ett tal
 * på planen som masken får äta. Utan den garantin kan spelaren hamna i ett läge
 * där varje bricka spräcker henne, och då är spelet orättvist på ett sätt hon
 * inte kan se. `sakraLosbarhet()` upprätthåller den, och provsviten spelar
 * tusentals slumpade rundor till slut för att bevisa att dödläge aldrig uppstår.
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

  // ── Banorna ────────────────────────────────────────────────────────────────
  // ⚠ SUMMA-banor måste ha 1 bland valörerna. Annars kan återstoden bli mindre
  //   än minsta valör (t.ex. återstod 1 med valörer 2–12) och spelaren står i
  //   ett dödläge som ingen regel kan ta henne ur.
  // ⚠ PRODUKT-banor: målets primfaktorer måste alla rymmas i valörspannet, av
  //   exakt samma skäl. 36 = 2²·3² och 72 = 2³·3² klarar det. Båda kraven
  //   provas maskinellt i tests/talmasken.test.js.
  const BANOR = [
    { nr: 1, namn: 'Tjugoett',   regel: 'summa',   mal: 21, valorer: [1,2,3,4,5,6,7,8,9],             fart: 5.5, hinder: 0 },
    { nr: 2, namn: 'Trettio',    regel: 'summa',   mal: 30, valorer: [1,2,3,4,5,6,7,8,9],             fart: 7.0, hinder: 0 },
    { nr: 3, namn: 'Trångt',     regel: 'summa',   mal: 24, valorer: [1,2,3,4,5,6,7,8,9,10,11,12],    fart: 7.5, hinder: 5 },
    { nr: 4, namn: 'Gånger',     regel: 'produkt', mal: 36, valorer: [2,3,4,5,6,7,8,9],               fart: 6.5, hinder: 0 },
    { nr: 5, namn: 'Faktorer',   regel: 'produkt', mal: 72, valorer: [2,3,4,5,6,7,8,9,10,11,12],      fart: 7.5, hinder: 6 }
  ];

  // ── Slumpgenerator med frö ────────────────────────────────────────────────
  // Egen mulberry32 i stället för Math.random: provsviten måste kunna spela om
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

  // ── Tillstånd ─────────────────────────────────────────────────────────────
  function nyBana(index) {
    const bana = BANOR[index];
    if (!bana) throw new Error('okänd bana: ' + index);
    return {
      banaIndex: index,
      regel: bana.regel,
      mal: bana.mal,
      valorer: bana.valorer.slice(),
      // Additionens neutrala element är 0, multiplikationens är 1. Att starta
      // produktbanor på 0 hade låst masken vid noll för all framtid.
      varde: bana.regel === 'produkt' ? 1 : 0,
      atna: []
    };
  }

  /** Vad som återstår till målet. Summa: differensen. Produkt: kvoten. */
  function aterstod(t) {
    return t.regel === 'produkt' ? t.mal / t.varde : t.mal - t.varde;
  }

  function arKlar(t) {
    return t.varde === t.mal;
  }

  /**
   * Får masken äta talet v?
   *
   * SUMMA: allt som inte för den förbi målet.
   * PRODUKT: talet måste hålla masken kvar på en väg till målet — produkten
   *   måste fortfarande vara en DELARE av målet. Att äta 5 när målet är 36
   *   spräcker alltså masken trots att 5 < 36, eftersom 36 = 2²·3² inte har
   *   någon femma i sig. Det är avsiktligt: det är där faktoriseringen sitter.
   */
  function kanAta(t, v) {
    if (!Number.isInteger(v) || v < 1) return false;
    if (t.regel === 'produkt') {
      const ny = t.varde * v;
      return ny <= t.mal && t.mal % ny === 0;
    }
    return t.varde + v <= t.mal;
  }

  /** Vad som händer om masken äter v — utan att ändra något. */
  function utfall(t, v) {
    if (!kanAta(t, v)) return 'sprack';
    const ny = t.regel === 'produkt' ? t.varde * v : t.varde + v;
    return ny === t.mal ? 'klar' : 'fortsatt';
  }

  /** Äter v. Returnerar ETT NYTT tillstånd — muterar aldrig det gamla. */
  function ata(t, v) {
    const status = utfall(t, v);
    if (status === 'sprack') return { status, tillstand: t };
    const ny = Object.assign({}, t, {
      varde: t.regel === 'produkt' ? t.varde * v : t.varde + v,
      atna: t.atna.concat([v])
    });
    return { status, tillstand: ny };
  }

  /** Hur många segment masken växer av att äta v. Längden ÄR värdet. */
  function tillvaxt(v) { return v; }

  // ── Lösbarhet ─────────────────────────────────────────────────────────────

  /** Finns det något drag alls bland brickorna på planen? */
  function finnsDrag(t, varden) {
    return varden.some((v) => kanAta(t, v));
  }

  /** Alla valörer masken får äta just nu. Aldrig tom när banan är välformad. */
  function atbaraValorer(t) {
    return t.valorer.filter((v) => kanAta(t, v));
  }

  /**
   * ⭐ Garanterar lösbarhet: ser till att minst en bricka går att äta.
   *
   * Brickor som är för stora ska finnas kvar — de är hela faran och därmed hela
   * anledningen att tänka efter. Men minst en väg framåt måste alltid finnas.
   * Returnerar en NY lista; rör aldrig den inskickade.
   */
  function sakraLosbarhet(t, varden, r) {
    if (arKlar(t) || finnsDrag(t, varden)) return varden.slice();
    const mojliga = atbaraValorer(t);
    if (!mojliga.length) throw new Error(
      'banan är felkonstruerad: inget tal går att äta vid värde ' + t.varde + ' mot mål ' + t.mal);
    const ut = varden.slice();
    ut[Math.floor(r() * ut.length)] = slumpUr(mojliga, r);
    return ut;
  }

  /**
   * Nya brickvärden till planen. Blandar ätbara och farliga tal och kör sedan
   * lösbarhetsgrinden — så en plan kan vara full av fällor, men aldrig bara.
   */
  function nyaBrickor(t, antal, r) {
    const ut = [];
    for (let i = 0; i < antal; i++) ut.push(slumpUr(t.valorer, r));
    return sakraLosbarhet(t, ut, r);
  }

  /**
   * En ny bricka som ersätter en uppäten.
   *
   * Ligger det redan något ätbart kvar på planen får den nya vara vad som helst
   * — även en fälla. Är planen tom på vägar framåt MÅSTE den nya bära vägen.
   */
  function ersattBricka(t, ovrigaVarden, r) {
    if (arKlar(t) || finnsDrag(t, ovrigaVarden)) return slumpUr(t.valorer, r);
    const mojliga = atbaraValorer(t);
    if (!mojliga.length) throw new Error(
      'banan är felkonstruerad: inget tal går att äta vid värde ' + t.varde + ' mot mål ' + t.mal);
    return slumpUr(mojliga, r);
  }

  return {
    BANOR, rng, nyBana, aterstod, arKlar, kanAta, utfall, ata, tillvaxt,
    finnsDrag, atbaraValorer, sakraLosbarhet, nyaBrickor, ersattBricka
  };
});
