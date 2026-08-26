/**
 * spel.js — Talmasken, presentationslagret. Phaser 4.
 *
 * ⚠ ALL MATEMATIK BOR I matte.js. Den här filen frågar `TalmaskenMatte` vad som
 * får ätas och vad som händer — den räknar aldrig själv. Så länge den regeln
 * håller kan provsviten köra spelets matematik i Node utan webbläsare.
 *
 * Spelkänslan är huvudkravet: mjuk interpolerad rörelse, skärmskak som växer
 * med talet, partiklar, och toner syntetiserade i WebAudio (inga ljudfiler =
 * inga externa anrop).
 *
 * ⭐ Maskens längd ÄR dess värde. Äter den 7 växer den 7 segment, och varje tal
 * lägger ett eget färgband i kroppen — så bakåt längs masken ligger hela din
 * räkning synlig.
 * ⚠ Tillväxten sker ett segment per steg, så längden ligger några segment
 *   efter värdet medan masken ännu växer ut det den nyss åt. Avsiktligt — den
 *   sväller synligt — men en mätning mitt i rörelsen visar färre segment än
 *   summan.
 *
 * ⚠ INGEN MARKERING AV FARLIGA BRICKOR. Att låta spelet färga talen som skulle
 * spräcka masken vore att räkna åt spelaren — samma «kan-inte-bli-fel»-fälla som
 * widgetarna gick i. Faran ska synas genom att tänka, inte genom att titta.
 *
 * ⭐⭐ SVÄNGEN SKA KÄNNAS DIREKT. Ett rutnätsspel flyttar masken en gång per
 * stegperiod, så ett tryck mitt i perioden gjorde ingenting synligt förrän upp
 * till 180 ms senare — spelet kändes trögt och blev orättvist svårt. Nu
 * TIDIGARELÄGGS steget när spelaren hunnit en bit in i perioden. Kön är kvar
 * som säkerhet: att bara skriva riktningen direkt skulle låta två snabba tryck
 * vända masken 180° in i den egna kroppen mellan två steg.
 */
/* global Phaser, TalmaskenMatte */
(function () {
  'use strict';

  const M = TalmaskenMatte;

  const RUTOR = M.RUTOR, CELL = 40;
  const PLAN_X = 20, PLAN_Y = 150;
  const BREDD = 800, HOJD = 930;
  const BRICKOR = 5;

  // ⭐ Kortaste tillåtna tid mellan två steg, i millisekunder.
  //
  // En andel av stegperioden dugde inte: den gjorde sena tryck ögonblickliga men
  // lät tidiga tryck vänta ut hela perioden — 176 ms, mätt. Ett GOLV i
  // millisekunder gör i stället MAXLATENSEN konstant: ett tryck när som helst i
  // perioden får sitt steg senast så här långt efter det förra, och två steg kan
  // aldrig komma tätare än så hur snabbt spelaren än trycker.
  const STEG_GOLV = 55;

  // Smattes palett (marketing/brand/brand-kit.md), mörkt läge.
  const F = {
    grund:  0x16142A, plan: 0x1B1838, rutnat: 0x252246,
    indigo: 0x4527A0, rod: 0xDC4A57, text: 0xECEDF5,
    svag:   0x9A9CB5, bricka: 0x2E2B57
  };
  // Färgband i kroppen — ett per ätet tal, roterande.
  const BAND = [0x16BD92, 0x5AC8FA, 0xF5A623, 0xF97316, 0xB07CF6, 0x4ADE80];
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');

  const RIKTNINGAR = {
    upp: { x: 0, y: -1 }, ner: { x: 0, y: 1 },
    vanster: { x: -1, y: 0 }, hoger: { x: 1, y: 0 }
  };
  const MOTSATS = { upp: 'ner', ner: 'upp', vanster: 'hoger', hoger: 'vanster' };

  // ── localStorage: enda lagringen. Ingen server, ingen DPIA-yta. ────────────
  const LAGER = 'talmasken.v2';
  function lasSparat() {
    try { return JSON.parse(localStorage.getItem(LAGER)) || {}; }
    catch (e) { return {}; }          // privat läge, blockerade kakor, allt
  }
  function sparaFramsteg(nastaBana) {
    try {
      const s = lasSparat();
      s.hogstaBana = Math.max(s.hogstaBana || 0, nastaBana);
      localStorage.setItem(LAGER, JSON.stringify(s));
    } catch (e) { /* går inte att spara — spelet fungerar ändå */ }
  }

  // ── Ljud: syntetiserat, inga filer ────────────────────────────────────────
  let ljudkontext = null, ljudPa = true;
  function ton(frekvens, langd, typ, volym) {
    if (!ljudPa) return;
    try {
      if (!ljudkontext) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ljudkontext = new AC();
      }
      if (ljudkontext.state === 'suspended') ljudkontext.resume();
      const o = ljudkontext.createOscillator(), g = ljudkontext.createGain();
      o.type = typ || 'square';
      o.frequency.setValueAtTime(frekvens, ljudkontext.currentTime);
      g.gain.setValueAtTime(volym || 0.06, ljudkontext.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ljudkontext.currentTime + langd);
      o.connect(g); g.connect(ljudkontext.destination);
      o.start(); o.stop(ljudkontext.currentTime + langd);
    } catch (e) { /* ljud är aldrig kritiskt */ }
  }
  const ljudAt     = (v) => ton(300 + Math.abs(v) * 26, 0.10, 'square', 0.06);
  const ljudKlar   = () => [523, 659, 784, 1047].forEach((f, i) =>
                       setTimeout(() => ton(f, 0.16, 'triangle', 0.08), i * 90));
  const ljudVarld  = () => [523, 659, 784, 1047, 1319].forEach((f, i) =>
                       setTimeout(() => ton(f, 0.24, 'triangle', 0.09), i * 130));
  const ljudSprack = () => { ton(150, 0.28, 'sawtooth', 0.10);
                             setTimeout(() => ton(90, 0.4, 'sawtooth', 0.09), 90); };
  const ljudSteg   = () => ton(880, 0.02, 'sine', 0.012);

  const cx = (c) => PLAN_X + c * CELL + CELL / 2;
  const cy = (r) => PLAN_Y + r * CELL + CELL / 2;
  /** Blanda två färger — används för att tona planen mot världens färg. */
  function blanda(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((ar + (br - ar) * t) << 16 | (ag + (bg - ag) * t) << 8 | (ab + (bb - ab) * t)) & 0xFFFFFF;
  }

  // ══════════════════════════════════════════════════════════════════════════
  class Spel extends Phaser.Scene {
    constructor() { super('spel'); }

    create() {
      this.lage = 'vantar';               // vantar | spelar | dod | klarad | varldklar
      this.rita = this.add.graphics();
      this.byggHud();
      this.byggOverlay();
      this.kopplaInput();
      // Fortsätt där spelaren var — men aldrig förbi sista banan.
      const sparat = lasSparat();
      this.blint = !!sparat.blint;
      this.blindKnapp.setColor(this.blint ? '#F5A623' : '#4A4766');
      this.laddaBana(Math.min(sparat.hogstaBana || 0, M.BANOR.length - 1));
      // Testkrok: gör tillståndet läsbart från konsolen så spelet kan mätas i
      // webbläsaren i stället för gissas. Rör ingen spellogik.
      window.__talmasken = this;
    }

    // ── HUD ────────────────────────────────────────────────────────────────
    byggHud() {
      this.hudPlatta = this.add.rectangle(BREDD / 2, 72, BREDD, 144, F.grund).setDepth(5);

      this.txtBana = this.add.text(28, 18, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '17px', color: '#9A9CB5'
      }).setDepth(6);

      // Räknevärldarna: stort värde + «av mål». Ekvationsvärlden: ekvationen.
      this.txtVarde = this.add.text(28, 46, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '56px',
        color: '#ECEDF5', fontStyle: 'bold'
      }).setDepth(6);

      this.txtMal = this.add.text(28, 78, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '30px', color: '#9A9CB5'
      }).setDepth(6);

      this.txtHoger = this.add.text(BREDD - 28, 60, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '20px',
        color: '#5AC8FA', align: 'right'
      }).setOrigin(1, 0.5).setDepth(6);

      // Bantrappa: en prick per bana i världen, den man spelar är fylld.
      this.trappa = this.add.graphics().setDepth(6);

      this.ljudKnapp = this.add.text(BREDD - 28, 18, '♪', {
        fontFamily: 'sans-serif', fontSize: '20px', color: '#9A9CB5'
      }).setOrigin(1, 0).setDepth(7).setInteractive({ useHandCursor: true });
      this.ljudKnapp.on('pointerdown', (p, x, y, ev) => {
        if (ev) ev.stopPropagation();
        ljudPa = !ljudPa;
        this.ljudKnapp.setColor(ljudPa ? '#9A9CB5' : '#4A4766');
      });

      // Blint läge — knapp för mobilen, tangenten B för tangentbordet.
      this.blindKnapp = this.add.text(BREDD - 58, 18, '?', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '20px',
        fontStyle: 'bold', color: '#4A4766'
      }).setOrigin(1, 0).setDepth(7).setInteractive({ useHandCursor: true });
      this.blindKnapp.on('pointerdown', (p, x, y, ev) => {
        if (ev) ev.stopPropagation();
        this.vaxlaBlint();
      });
    }

    /** Spelas den HÄR banan blint just nu? */
    blindNu() { return this.blint && M.blintMojligt(this.t); }

    /**
     * ⭐ Blint läge: målet står kvar, men var du ÄR döljs — du måste addera i
     * huvudet medan du styr. Simons idé 2026-08-26.
     *
     * ⚠ Går bara att slå på MELLAN rundor. Att kunna tjuvkika mitt i en runda
     *   hade gjort läget meningslöst; att tvinga fram omstart mitt i spelet
     *   hade varit ett straff för nyfikenhet.
     */
    vaxlaBlint() {
      if (this.lage === 'spelar') return;
      this.blint = !this.blint;
      try { const s = lasSparat(); s.blint = this.blint;
            localStorage.setItem(LAGER, JSON.stringify(s)); } catch (e) { /* ok */ }
      ton(this.blint ? 660 : 440, 0.09, 'triangle', 0.05);
      this.blindKnapp.setColor(this.blint ? '#F5A623' : '#4A4766');
      this.uppdateraHud();
      if (this.lage === 'vantar') this.visaStartkort(M.BANOR[this.banaIndex]);
    }

    uppdateraHud() {
      const t = this.t, b = M.BANOR[this.banaIndex];
      this.txtBana.setText(
        'VÄRLD ' + (b.varldIndex + 1) + ' · ' + b.varldNamn.toUpperCase() +
        '   ·   BANA ' + (b.banaIVarld + 1) + ' AV 3 · ' + b.namn.toUpperCase());
      this.txtBana.setColor(hex(b.varldFarg));

      if (t.regel === 'ekvation') {
        // Ekvationen ÄR frågan — den får hela raden.
        this.txtVarde.setText(t.ekvation.text).setFontSize(46).setColor('#ECEDF5');
        this.txtMal.setText('').setPosition(28, 78);
        this.txtHoger.setText(t.varde + ' / ' + t.mal + ' lösta');
      } else if (this.blindNu()) {
        // ⭐ BLINT LÄGE: målet står kvar, men var du ÄR döljs. Du måste addera
        //   i huvudet medan du styr.
        // ⚠ Kvittoraden måste döljas med — annars går det att räkna därifrån,
        //   och läget vore bara ett synfel.
        this.txtVarde.setFontSize(56).setText('?').setColor('#F5A623');
        this.txtMal.setPosition(28 + this.txtVarde.width + 14, 78);
        this.txtMal.setText((t.regel === 'produkt' ? '× till ' : 'av ') +
          (t.mal < 0 ? '−' + Math.abs(t.mal) : t.mal));
        this.txtHoger.setText('BLINT');
      } else {
        // ⚠ Samma minustecken som brickorna: String(-4) ger bindestreck,
        //   brickorna ritar U+2212. Två olika streck för samma sak.
        this.txtVarde.setFontSize(56).setText(
          t.varde < 0 ? '−' + Math.abs(t.varde) : String(t.varde));
        this.txtMal.setPosition(28 + this.txtVarde.width + 14, 78);
        this.txtMal.setText((t.regel === 'produkt' ? '× till ' : 'av ') +
          (t.mal < 0 ? '−' + Math.abs(t.mal) : t.mal));
        // ⚠ Räkneteckent hör bara till summan. I produktvärlden är separatorn
        //   redan «·», och att lägga till ett plus där gav «4 · + 7».
        this.txtHoger.setText(t.regel === 'produkt'
          ? t.atna.join(' · ')
          : t.atna.map((v, i) => (v < 0 ? (i ? '− ' : '−') + Math.abs(v)
                                        : (i ? '+ ' : '') + v)).join(' '));
        // Nära målet färgas siffran — spänning, inte hjälp: den säger hur långt
        // masken kommit, aldrig vilken bricka som är farlig.
        const kvar = Math.abs(M.aterstod(t));
        const nara = t.regel === 'produkt' ? kvar <= 6 : kvar <= 5;
        this.txtVarde.setColor(nara ? '#F5A623' : '#ECEDF5');
      }

      const g = this.trappa;
      g.clear();
      for (let i = 0; i < 3; i++) {
        const fylld = i <= b.banaIVarld;
        g.fillStyle(fylld ? b.varldFarg : F.rutnat, fylld ? 1 : 0.6);
        g.fillCircle(BREDD - 30 - (2 - i) * 20, 116, i === b.banaIVarld ? 7 : 4.5);
      }
    }

    // ── Överlägg ───────────────────────────────────────────────────────────
    byggOverlay() {
      this.overlay = this.add.container(0, 0).setDepth(20);
      this.oPlatta = this.add.rectangle(BREDD / 2, HOJD / 2, BREDD, HOJD, 0x0B0A1A, 0.93);
      this.oEtikett = this.add.text(BREDD / 2, HOJD / 2 - 190, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '22px',
        color: '#9A9CB5', align: 'center'
      }).setOrigin(0.5);
      this.oStor = this.add.text(BREDD / 2, HOJD / 2 - 90, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '92px',
        color: '#ECEDF5', fontStyle: 'bold', align: 'center'
      }).setOrigin(0.5);
      this.oLiten = this.add.text(BREDD / 2, HOJD / 2 + 40, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '26px',
        color: '#9A9CB5', align: 'center', lineSpacing: 10
      }).setOrigin(0.5);
      this.overlay.add([this.oPlatta, this.oEtikett, this.oStor, this.oLiten]);
    }

    visaOverlay(etikett, stor, liten, farg) {
      this.oEtikett.setText(etikett).setColor(farg || '#9A9CB5');
      this.oStor.setText(stor).setColor(farg || '#ECEDF5');
      this.oStor.setFontSize(String(stor).length > 12 ? 54 : 92);
      this.oLiten.setText(liten);
      this.overlay.setVisible(true).setAlpha(0);
      this.tweens.add({ targets: this.overlay, alpha: 1, duration: 180 });
      this.oStor.setScale(0.86);
      this.tweens.add({ targets: this.oStor, scale: 1, duration: 320, ease: 'Back.easeOut' });
    }

    doljOverlay() { this.overlay.setVisible(false); }

    // ── Input ──────────────────────────────────────────────────────────────
    kopplaInput() {
      const styr = (r) => this.svang(r);
      this.input.keyboard.on('keydown', (e) => {
        const k = e.key;
        if (k === 'ArrowUp' || k === 'w' || k === 'W') styr('upp');
        else if (k === 'ArrowDown' || k === 's' || k === 'S') styr('ner');
        else if (k === 'ArrowLeft' || k === 'a' || k === 'A') styr('vanster');
        else if (k === 'ArrowRight' || k === 'd' || k === 'D') styr('hoger');
        else if (k === ' ' || k === 'Enter') this.knapp();
        else if (k === 'r' || k === 'R') this.borjaOm();
        else if (k === 'b' || k === 'B') this.vaxlaBlint();
        else return;
        e.preventDefault();
      });

      // Swipe för iPad och Chromebook med pekskärm.
      let start = null;
      this.input.on('pointerdown', (p) => { start = { x: p.x, y: p.y }; });
      this.input.on('pointerup', (p) => {
        if (!start) return;
        const dx = p.x - start.x, dy = p.y - start.y;
        start = null;
        if (Math.abs(dx) < 24 && Math.abs(dy) < 24) { this.knapp(); return; }
        if (Math.abs(dx) > Math.abs(dy)) styr(dx > 0 ? 'hoger' : 'vanster');
        else styr(dy > 0 ? 'ner' : 'upp');
      });
    }

    /** Mellanslag/tryck: starta, gå vidare, eller gör om. */
    knapp() {
      if (this.lage === 'vantar') this.starta();
      else if (this.lage === 'dod') this.laddaBana(this.banaIndex);
      else if (this.lage === 'klarad' || this.lage === 'varldklar') {
        const nasta = this.banaIndex + 1;
        this.laddaBana(nasta < M.BANOR.length ? nasta : 0);
      }
    }

    /** R: börja om från allra första banan. */
    borjaOm() {
      if (this.lage === 'spelar') return;
      this.laddaBana(0);
    }

    /**
     * ⭐⭐ Svängen, med tidigareläggning.
     *
     * ⚠ Riktningsbytet läggs i en KÖ, inte direkt på riktningen: trycker
     * spelaren vänster och sedan upp mellan två steg, och båda skrevs rakt på
     * riktningen, skulle masken svänga upp utan att först ha flyttat sig åt
     * vänster — och nästa steg går rakt in i den egna kroppen.
     *
     * Latensen löses i stället genom att STEGET tidigareläggs: har spelaren
     * hunnit en bit in i perioden körs nästa steg direkt i stället för att
     * vänta ut den. `tidigarelagt` tillåter det en gång per period, så masken
     * kan aldrig rusa iväg av snabba tryck.
     */
    svang(r) {
      if (this.lage === 'vantar') this.starta();
      if (this.lage !== 'spelar') return;
      const sista = this.ko.length ? this.ko[this.ko.length - 1] : this.riktning;
      if (r === sista || r === MOTSATS[sista]) return;   // aldrig vända in i sig själv
      if (this.ko.length >= 2) return;
      this.ko.push(r);
      if (!this.tidigarelagt && this.stegtid > STEG_GOLV) {
        this.tidigarelagt = true;
        // Har det redan gått mer än golvet: kör steget nästa bildruta. Annars
        // flytta fram det så att det landar exakt STEG_GOLV ms efter det förra.
        this.sedanSteg = this.sedanSteg >= STEG_GOLV
          ? this.stegtid
          : this.sedanSteg + (this.stegtid - STEG_GOLV);
      }
    }

    // ── Banor ──────────────────────────────────────────────────────────────
    laddaBana(index) {
      this.banaIndex = index;
      const b = M.BANOR[index];
      this.r = M.rng((Date.now() ^ (index * 7919)) >>> 0);
      this.t = M.nyBana(index, this.r);

      const geo = M.banGeometri(index);
      this.hinder = geo.hinder;
      this.nabara = M.nabaraRutor(index);
      this.riktning = geo.riktning;

      // Masken läggs ut bakåt från startrutan, längs sin riktning.
      const d = RIKTNINGAR[this.riktning];
      this.kropp = [0, 1, 2].map((k) => ({ x: geo.start.x - d.x * k, y: geo.start.y - d.y * k }));
      this.forra = this.kropp.map((s) => ({ x: s.x, y: s.y }));
      this.band = this.kropp.map(() => 0);

      this.ko = [];
      this.attVaxa = 0;
      this.bandNr = 0;
      this.tidigarelagt = false;
      this.stegtid = 1000 / b.fart;
      this.sedanSteg = 0;

      // ⚠ Grafikobjekten måste förstöras, inte bara glömmas: att nollställa
      //   listan lämnade dem kvar i scenen vid varje omstart, och planen
      //   fylldes gradvis med prickar från runda efter runda.
      if (this.partiklar) this.partiklar.forEach((p) => p.bild.destroy());
      this.partiklar = [];

      this.varldFarg = b.varldFarg;
      this.planFarg = blanda(F.plan, b.varldFarg, 0.07);
      this.rutnatFarg = blanda(F.rutnat, b.varldFarg, 0.16);

      this.brickor = this.placeraBrickor(M.nyaBrickor(this.t, BRICKOR, this.r));

      this.lage = 'vantar';
      this.uppdateraHud();
      this.visaStartkort(b);
    }

    visaStartkort(b) {
      const etikett = 'VÄRLD ' + (b.varldIndex + 1) + ' · ' + b.varldNamn.toUpperCase() +
        '   ·   BANA ' + (b.banaIVarld + 1) + ' AV 3';
      let stor, regel;
      if (b.regel === 'ekvation') {
        stor = 'ÄT UPP X';
        regel = 'Lös ekvationen och ät talet som x är\nFel tal spräcker dig';
      } else if (b.regel === 'produkt') {
        stor = String(b.mal);
        regel = 'Ät tal som GÅNGRAS ihop till ' + b.mal + '\nGår du förbi spricker du';
      } else if (b.mal < b.start) {
        stor = String(b.mal);
        regel = 'Du står på ' + b.start + ' och ska ner till ' + b.mal +
          '\nVarje tal måste föra dig närmare';
      } else {
        stor = String(b.mal);
        regel = 'Ät tal som blir exakt ' + b.mal +
          (b.start !== 0 ? '\nDu börjar på ' + b.start : '') +
          '\nÄter du för mycket spricker du';
      }
      // ⭐ Läget måste vara UPPTÄCKBART — en tangent ingen nämner finns inte.
      const gar = M.blintMojligt(this.t);
      const blindRad = !gar ? ''
        : this.blint ? '\n\n⭐ BLINT: du ser inte var du är — räkna själv'
                     : '\n\n?  eller  B  — spela blint';
      this.visaOverlay(etikett, stor, regel + '\n\nPILAR eller SWIPE' + blindRad,
        hex(this.blindNu() ? 0xF5A623 : b.varldFarg));
    }

    starta() {
      this.doljOverlay();
      this.lage = 'spelar';
      this.sedanSteg = 0;
      this.tidigarelagt = false;
    }

    /** Ledig ruta: nåbar, inte kropp, inte hinder, inte annan bricka. */
    ledigRuta(taget) {
      let varv = 0;
      while (varv++ < 1200) {
        const x = Math.floor(this.r() * RUTOR), y = Math.floor(this.r() * RUTOR);
        // ⚠ Bara nåbara rutor: ett hindermönster kan stänga in ett område, och
        //   en bricka där hade varit omöjlig att hämta.
        if (!this.nabara.has(x + ':' + y)) continue;
        if (this.kropp.some((s) => s.x === x && s.y === y)) continue;
        if (this.hinder.some((h) => h.x === x && h.y === y)) continue;
        if (taget.some((b) => b.x === x && b.y === y)) continue;
        return { x, y };
      }
      return null;
    }

    placeraBrickor(varden) {
      const ut = [];
      varden.forEach((v) => {
        const ruta = this.ledigRuta(ut);
        if (ruta) ut.push({ x: ruta.x, y: ruta.y, varde: v });
      });
      return ut;
    }

    // ── Loopen ─────────────────────────────────────────────────────────────
    update(tid, delta) {
      if (this.lage === 'spelar') {
        this.sedanSteg += delta;
        while (this.sedanSteg >= this.stegtid) {
          this.sedanSteg -= this.stegtid;
          this.steg();
          if (this.lage !== 'spelar') { this.sedanSteg = 0; break; }
        }
      }
      this.ritaAllt(this.lage === 'spelar' ? Math.min(1, this.sedanSteg / this.stegtid) : 1);
      this.uppdateraPartiklar(delta);
    }

    steg() {
      if (this.ko.length) this.riktning = this.ko.shift();
      this.tidigarelagt = false;

      // ⭐⭐ Ligger det REDAN en sväng och väntar ska den inte behöva vänta ut
      // hela nästa period. Den trycktes ju in medan den förra fortfarande
      // gällde — spelaren har alltså redan bestämt sig.
      //
      // Utan det här fick den andra svängen i en snabb följd upp till 218 ms,
      // mätt, medan den första fick 46. Det är precis vad man gör runt ett
      // hörn, så det märktes först när banorna fick hinder att slalomma genom
      // — felet satt i styrningen men avslöjades av banorna.
      if (this.ko.length && this.stegtid > STEG_GOLV) {
        this.tidigarelagt = true;
        this.sedanSteg = this.stegtid - STEG_GOLV;   // nästa steg om STEG_GOLV ms
      }
      const d = RIKTNINGAR[this.riktning];
      const huvud = this.kropp[0];
      const nytt = { x: huvud.x + d.x, y: huvud.y + d.y };

      if (nytt.x < 0 || nytt.y < 0 || nytt.x >= RUTOR || nytt.y >= RUTOR) return this.doden('VÄGGEN');
      if (this.hinder.some((h) => h.x === nytt.x && h.y === nytt.y)) return this.doden('VÄGGEN');
      // Svansspetsen flyttar sig samma steg — den är inte i vägen, utom när
      // masken växer och svansen står kvar.
      const kroppTraff = this.kropp.some((s, i) =>
        s.x === nytt.x && s.y === nytt.y && !(i === this.kropp.length - 1 && this.attVaxa === 0));
      if (kroppTraff) return this.doden('DIG SJÄLV');

      this.forra = this.kropp.map((s) => ({ x: s.x, y: s.y }));
      this.kropp.unshift(nytt);
      this.band.unshift(this.bandNr);
      if (this.attVaxa > 0) this.attVaxa--;
      else { this.kropp.pop(); this.band.pop(); }
      while (this.forra.length < this.kropp.length) this.forra.push(this.forra[this.forra.length - 1]);
      this.forra.length = this.kropp.length;

      ljudSteg();

      const i = this.brickor.findIndex((b) => b.x === nytt.x && b.y === nytt.y);
      if (i >= 0) this.atBricka(i);
    }

    atBricka(i) {
      const bricka = this.brickor[i];
      const v = bricka.varde;
      const status = M.utfall(this.t, v);          // ← matte.js avgör, aldrig spelet

      if (status === 'sprack') {
        this.brickor.splice(i, 1);
        this.smallPartiklar(bricka.x, bricka.y, F.rod, 26);
        return this.doden(this.forklaraSprack(v));
      }

      const res = M.ata(this.t, v, this.r);
      const gammal = this.t;
      this.t = res.tillstand;
      this.bandNr++;
      this.attVaxa += M.tillvaxt(gammal, v);
      this.brickor.splice(i, 1);

      const fargen = BAND[this.bandNr % BAND.length];
      this.smallPartiklar(bricka.x, bricka.y, fargen, 8 + Math.min(20, Math.abs(v) * 2));
      ljudAt(v);
      // Skaket växer med talet — ett nio känns tyngre än ett ett.
      this.cameras.main.shake(70 + Math.abs(v) * 8, 0.0016 + Math.abs(v) * 0.00035);
      this.tweens.add({ targets: this.txtVarde, scale: 1.18, duration: 90, yoyo: true });
      this.uppdateraHud();

      if (res.status === 'klar') return this.klarad();

      // Ny bricka — matte.js avgör om den måste bära vägen framåt.
      const ovriga = this.brickor.map((b) => b.varde);
      const nyttVarde = M.ersattBricka(this.t, ovriga, this.r);
      const ruta = this.ledigRuta(this.brickor);
      if (ruta) this.brickor.push({ x: ruta.x, y: ruta.y, varde: nyttVarde });

      this.kollaVagenSlut();
    }

    /**
     * ⭐ Rundan tar slut när inget tal längre går att äta.
     *
     * Det kan bara hända i multiplikationsvärlden, och bara efter att spelaren
     * själv ätit en faktor som inte delar målet. Så länge målet är nåbart
     * garanterar `sakraLosbarhet` att det ligger ett rätt val på planen — så
     * «inget att äta» BETYDER «du gjorde målet omöjligt en stund sedan».
     *
     * ⚠ Spelet sa ingenting när felet begicks, med flit: hela poängen är att
     *   du ska hinna åka runt och komma på det själv. Men när det tar slut ska
     *   texten vara ärlig om varför.
     */
    kollaVagenSlut() {
      if (this.lage !== 'spelar') return;
      if (M.finnsDrag(this.t, this.brickor.map((b) => b.varde))) return;
      this.doden('Från ' + this.t.varde + ' finns ingen väg till ' + this.t.mal);
    }

    /** Dödsorsaken ska säga exakt vad som gick fel — aldrig bara «fel». */
    forklaraSprack(v) {
      const t = this.t;
      if (t.regel === 'ekvation') return 'x är inte ' + v + ' i   ' + t.ekvation.text;
      // ⚠ I produktvärlden går det bara att spricka av ÖVERSKOTT numera. En
      //   faktor som inte delar målet är tillåten och tyst — den straffar sig
      //   själv senare, via kollaVagenSlut().
      if (t.regel === 'produkt') return t.varde + ' × ' + v + ' = ' + (t.varde * v) + ', förbi ' + t.mal;
      const efter = t.varde + v;
      const passerat = Math.sign(t.mal - efter) !== Math.sign(t.mal - t.varde) && efter !== t.mal;
      const tecken = v < 0 ? ' − ' + Math.abs(v) : ' + ' + v;
      return passerat
        ? t.varde + tecken + ' = ' + efter + ', förbi ' + t.mal
        : t.varde + tecken + ' = ' + efter + ', längre från ' + t.mal;
    }

    doden(orsak) {
      this.lage = 'dod';
      ljudSprack();
      this.cameras.main.shake(340, 0.016);
      this.cameras.main.flash(220, 220, 74, 87);
      this.kropp.forEach((s, i) => { if (i % 2 === 0) this.smallPartiklar(s.x, s.y, F.rod, 3); });
      this.time.delayedCall(520, () => {
        if (this.lage !== 'dod') return;
        this.visaOverlay('', 'SPRACK', orsak + '\n\nMELLANSLAG för ny runda', '#DC4A57');
      });
    }

    klarad() {
      const b = M.BANOR[this.banaIndex];
      const sistaIVarlden = b.sistaIVarlden;
      const sistaBanan = this.banaIndex + 1 >= M.BANOR.length;
      this.lage = sistaIVarlden ? 'varldklar' : 'klarad';
      sparaFramsteg(this.banaIndex + 1);

      if (sistaIVarlden) ljudVarld(); else ljudKlar();
      this.cameras.main.flash(200, (b.varldFarg >> 16) & 255, (b.varldFarg >> 8) & 255, b.varldFarg & 255);
      for (let i = 0; i < (sistaIVarlden ? 60 : 34); i++) {
        this.smallPartiklar(Math.floor(this.r() * RUTOR), Math.floor(this.r() * RUTOR),
          BAND[i % BAND.length], 4);
      }

      const rakning = this.t.regel === 'ekvation'
        ? this.t.mal + ' ekvationer lösta'
        : this.t.atna.join(this.t.regel === 'produkt' ? ' · ' : ' + ') + ' = ' + this.t.mal;

      this.time.delayedCall(sistaIVarlden ? 800 : 560, () => {
        if (this.lage !== 'klarad' && this.lage !== 'varldklar') return;
        if (sistaBanan) {
          this.visaOverlay('', 'ALLA VÄRLDAR KLARA', rakning + '\n\nMELLANSLAG för att börja om',
            hex(b.varldFarg));
        } else if (sistaIVarlden) {
          const nasta = M.BANOR[this.banaIndex + 1];
          this.visaOverlay(b.varldNamn.toUpperCase() + ' KLARAD', 'NY VÄRLD',
            'Härnäst: ' + nasta.varldNamn + '\n\nMELLANSLAG för att gå vidare',
            hex(nasta.varldFarg));
        } else {
          // ⚠ I blint läge är räkningen belöningen: nu får du se att du hade
          //   rätt hela vägen.
          this.visaOverlay(this.blindNu() ? 'KLARAD BLINT' : '', 'BANA KLAR',
            rakning + '\n\nMELLANSLAG för nästa bana',
            hex(this.blindNu() ? 0xF5A623 : b.varldFarg));
        }
      });
    }

    // ── Partiklar: egna, inga texturer, inga externa beroenden ─────────────
    smallPartiklar(gx, gy, farg, antal) {
      const x = cx(gx), y = cy(gy);
      for (let i = 0; i < antal; i++) {
        const vinkel = this.r() * Math.PI * 2, fart = 40 + this.r() * 190;
        const p = this.add.circle(x, y, 2 + this.r() * 3.4, farg).setDepth(9);
        this.partiklar.push({
          bild: p, vx: Math.cos(vinkel) * fart, vy: Math.sin(vinkel) * fart,
          liv: 380 + this.r() * 280, alder: 0
        });
      }
    }

    uppdateraPartiklar(delta) {
      for (let i = this.partiklar.length - 1; i >= 0; i--) {
        const p = this.partiklar[i];
        p.alder += delta;
        if (p.alder >= p.liv) { p.bild.destroy(); this.partiklar.splice(i, 1); continue; }
        const s = delta / 1000;
        p.bild.x += p.vx * s;
        p.bild.y += p.vy * s;
        p.vy += 460 * s;                       // tyngdkraft, ger fallet karaktär
        p.bild.setAlpha(1 - p.alder / p.liv);
      }
    }

    // ── Rendering ──────────────────────────────────────────────────────────
    ritaAllt(lerp) {
      const g = this.rita;
      g.clear();

      g.fillStyle(this.planFarg, 1);
      g.fillRoundedRect(PLAN_X - 6, PLAN_Y - 6, RUTOR * CELL + 12, RUTOR * CELL + 12, 10);
      g.lineStyle(1, this.rutnatFarg, 0.55);
      for (let i = 0; i <= RUTOR; i++) {
        g.lineBetween(PLAN_X + i * CELL, PLAN_Y, PLAN_X + i * CELL, PLAN_Y + RUTOR * CELL);
        g.lineBetween(PLAN_X, PLAN_Y + i * CELL, PLAN_X + RUTOR * CELL, PLAN_Y + i * CELL);
      }

      // ⚠ Hindren ska läsas som VÄGG, aldrig förväxlas med masken. Första
      //   versionen tonade dem mot världens färg och hamnade då för nära
      //   kroppens lila band — det syntes bara på skärmen. Nu är de mörka och
      //   lågmättade med en ljus överkant, så de läser som murverk.
      const hinderFarg = blanda(0x393663, this.varldFarg, 0.12);
      const hinderKant = blanda(hinderFarg, 0xFFFFFF, 0.22);
      this.hinder.forEach((h) => {
        const hx = PLAN_X + h.x * CELL + 2, hy = PLAN_Y + h.y * CELL + 2;
        g.fillStyle(hinderFarg, 1);
        g.fillRoundedRect(hx, hy, CELL - 4, CELL - 4, 5);
        g.fillStyle(hinderKant, 1);
        g.fillRoundedRect(hx, hy, CELL - 4, 4, 2);
      });

      // Masken bakifrån och fram, så huvudet hamnar överst.
      for (let i = this.kropp.length - 1; i >= 0; i--) {
        const s = this.kropp[i], f = this.forra[i] || s;
        const x = f.x + (s.x - f.x) * lerp, y = f.y + (s.y - f.y) * lerp;
        const px = PLAN_X + x * CELL + CELL / 2, py = PLAN_Y + y * CELL + CELL / 2;
        const krymp = i === 0 ? 2 : 3 + Math.min(4, i * 0.06);
        g.fillStyle(BAND[this.band[i] % BAND.length], i === 0 ? 1 : 0.92);
        g.fillRoundedRect(px - CELL / 2 + krymp, py - CELL / 2 + krymp,
          CELL - krymp * 2, CELL - krymp * 2, i === 0 ? 11 : 8);
        if (i === 0) this.ritaOgon(g, px, py);
      }

      this.ritaBrickor();
    }

    ritaOgon(g, px, py) {
      const d = RIKTNINGAR[this.riktning];
      const fram = 7, sida = 6;
      g.fillStyle(0x141228, 1);
      g.fillCircle(px + d.x * fram - d.y * sida, py + d.y * fram - d.x * sida, 3.4);
      g.fillCircle(px + d.x * fram + d.y * sida, py + d.y * fram + d.x * sida, 3.4);
    }

    ritaBrickor() {
      if (!this.brickText) this.brickText = [];
      // Återanvänd textobjekten — ett nytt per bildruta hade läckt minne.
      while (this.brickText.length < this.brickor.length) {
        this.brickText.push(this.add.text(0, 0, '', {
          fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '25px',
          color: '#ECEDF5', fontStyle: 'bold'
        }).setOrigin(0.5).setDepth(8));
      }
      this.brickText.forEach((tx, i) => tx.setVisible(i < this.brickor.length));

      const g = this.rita;
      this.brickor.forEach((b, i) => {
        const px = cx(b.x), py = cy(b.y);
        // ⚠ Alla brickor ser likadana ut. Faran markeras aldrig — det är
        //   spelarens uppgift att se den.
        g.fillStyle(F.bricka, 1);
        g.fillRoundedRect(px - CELL / 2 + 2, py - CELL / 2 + 2, CELL - 4, CELL - 4, 9);
        g.lineStyle(2, F.svag, 0.42);
        g.strokeRoundedRect(px - CELL / 2 + 2, py - CELL / 2 + 2, CELL - 4, CELL - 4, 9);
        this.brickText[i].setPosition(px, py)
          .setText(b.varde < 0 ? '−' + Math.abs(b.varde) : String(b.varde))
          .setFontSize(Math.abs(b.varde) > 9 ? 21 : 25);
      });
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  new Phaser.Game({
    type: Phaser.AUTO,
    width: BREDD, height: HOJD,
    parent: 'spel',
    backgroundColor: '#16142A',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [Spel]
  });
})();
