/**
 * spel.js — Talmasken, presentationslagret. Phaser 4.
 *
 * ⚠ ALL MATEMATIK BOR I matte.js. Den här filen frågar `TalmaskenMatte` vad som
 * får ätas och vad som händer — den räknar aldrig själv. Så länge den regeln
 * håller kan provsviten köra spelets matematik i Node utan webbläsare.
 *
 * Spelkänslan är huvudkravet: mjuk interpolerad rörelse, skärmskak som växer
 * med talet, partiklar, pulserande måltal när det börjar bränna, och toner
 * syntetiserade i WebAudio (inga ljudfiler = inga externa anrop).
 *
 * ⭐ Maskens längd ÄR dess värde. Äter den 7 växer den 7 segment, och varje tal
 * lägger ett eget färgband i kroppen — så bakåt längs masken ligger hela din
 * räkning synlig. HUD:en säger samma sak i siffror, men kroppen säger det först.
 * ⚠ Tillväxten sker ett segment per steg, så längden ligger några segment
 *   efter värdet medan masken ännu växer ut det den nyss åt. Det är avsiktligt
 *   — den sväller synligt — men gör att en mätning mitt i rörelsen visar färre
 *   segment än summan.
 *
 * ⚠ INGEN MARKERING AV FARLIGA BRICKOR. Att låta spelet färga talen som skulle
 * spräcka masken vore att räkna åt spelaren — samma «kan-inte-bli-fel»-fälla som
 * widgetarna gick i. Faran ska synas genom att tänka, inte genom att titta.
 */
/* global Phaser, TalmaskenMatte */
(function () {
  'use strict';

  const M = TalmaskenMatte;

  const RUTOR = 19, CELL = 40;
  const PLAN_X = 20, PLAN_Y = 120;
  const BREDD = 800, HOJD = 900;

  // Smattes palett (marketing/brand/brand-kit.md), mörkt läge.
  const F = {
    grund:    0x16142A,
    plan:     0x1B1838,
    rutnat:   0x252246,
    indigo:   0x4527A0,
    mint:     0x16BD92,
    orange:   0xF97316,
    gul:      0xF5A623,
    rod:      0xDC4A57,
    text:     0xECEDF5,
    svag:     0x9A9CB5,
    bricka:   0x2E2B57
  };
  // Färgband i kroppen — ett per ätet tal, roterande.
  const BAND = [0x16BD92, 0x5AC8FA, 0xF5A623, 0xF97316, 0xB07CF6, 0x4ADE80];

  const RIKTNINGAR = {
    upp:    { x: 0, y: -1 }, ner:   { x: 0, y: 1 },
    vanster:{ x: -1, y: 0 }, hoger: { x: 1, y: 0 }
  };
  const MOTSATS = { upp: 'ner', ner: 'upp', vanster: 'hoger', hoger: 'vanster' };

  // ── localStorage: enda lagringen. Ingen server, ingen DPIA-yta. ────────────
  const LAGER = 'talmasken.v1';
  function lasSparat() {
    try { return JSON.parse(localStorage.getItem(LAGER)) || {}; }
    catch (e) { return {}; }          // privat läge, blockerade kakor, allt
  }
  function sparaBana(index) {
    try {
      const s = lasSparat();
      s.hogstaBana = Math.max(s.hogstaBana || 0, index);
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
  const ljudAt      = (v) => ton(300 + v * 26, 0.10, 'square', 0.06);
  const ljudKlar    = () => [523, 659, 784, 1047].forEach((f, i) =>
                        setTimeout(() => ton(f, 0.16, 'triangle', 0.08), i * 90));
  const ljudSprack  = () => { ton(150, 0.28, 'sawtooth', 0.10); setTimeout(() => ton(90, 0.4, 'sawtooth', 0.09), 90); };
  const ljudSteg    = () => ton(880, 0.02, 'sine', 0.012);

  const cx = (c) => PLAN_X + c * CELL + CELL / 2;
  const cy = (r) => PLAN_Y + r * CELL + CELL / 2;

  // ══════════════════════════════════════════════════════════════════════════
  class Spel extends Phaser.Scene {
    constructor() { super('spel'); }

    create() {
      this.banaIndex = 0;
      this.lage = 'vantar';               // vantar | spelar | dod | klarad
      this.rita = this.add.graphics();
      this.byggHud();
      this.byggOverlay();
      this.kopplaInput();
      this.laddaBana(0);
      // Testkrok: gör tillståndet läsbart från konsolen så spelet kan mätas i
      // webbläsaren i stället för gissas. Rör ingen spellogik.
      window.__talmasken = this;
    }

    // ── HUD ────────────────────────────────────────────────────────────────
    byggHud() {
      this.add.rectangle(BREDD / 2, 58, BREDD, 116, F.grund).setDepth(5);

      this.txtBana = this.add.text(28, 20, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '17px',
        color: '#9A9CB5'
      }).setDepth(6);

      this.txtVarde = this.add.text(28, 44, '0', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '54px',
        color: '#ECEDF5', fontStyle: 'bold'
      }).setDepth(6);

      this.txtMal = this.add.text(28, 70, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '30px',
        color: '#9A9CB5'
      }).setDepth(6);

      // Kvittoraden: talen masken ätit, i ordning.
      this.txtAtna = this.add.text(BREDD - 28, 52, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '20px',
        color: '#5AC8FA', align: 'right'
      }).setOrigin(1, 0.5).setDepth(6);

      this.ljudKnapp = this.add.text(BREDD - 28, 22, '♪', {
        fontFamily: 'sans-serif', fontSize: '20px', color: '#9A9CB5'
      }).setOrigin(1, 0).setDepth(6).setInteractive({ useHandCursor: true });
      this.ljudKnapp.on('pointerdown', (p, x, y, ev) => {
        if (ev) ev.stopPropagation();
        ljudPa = !ljudPa;
        this.ljudKnapp.setColor(ljudPa ? '#9A9CB5' : '#4A4766');
      });
    }

    uppdateraHud() {
      const t = this.t;
      const b = M.BANOR[this.banaIndex];
      this.txtBana.setText('BANA ' + b.nr + ' · ' + b.namn.toUpperCase() +
        (t.regel === 'produkt' ? ' · GÅNGER' : ''));
      this.txtVarde.setText(String(t.varde));
      const bredd = this.txtVarde.width;
      this.txtMal.setPosition(28 + bredd + 12, 70);
      this.txtMal.setText((t.regel === 'produkt' ? '× till ' : 'av ') + t.mal);
      this.txtAtna.setText(t.atna.join(t.regel === 'produkt' ? ' · ' : ' + '));

      // Nära målet färgas siffran — spänning, inte hjälp: den säger hur långt
      // masken kommit, aldrig vilken bricka som är farlig.
      const kvar = M.aterstod(t);
      const nara = t.regel === 'produkt' ? kvar <= 6 : kvar <= 5;
      this.txtVarde.setColor(nara ? '#F5A623' : '#ECEDF5');
    }

    // ── Överlägg (start, död, klarad) ──────────────────────────────────────
    byggOverlay() {
      this.overlay = this.add.container(0, 0).setDepth(20);
      this.oPlatta = this.add.rectangle(BREDD / 2, HOJD / 2, BREDD, HOJD, 0x0B0A1A, 0.93);
      this.oStor = this.add.text(BREDD / 2, HOJD / 2 - 70, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '96px',
        color: '#ECEDF5', fontStyle: 'bold', align: 'center'
      }).setOrigin(0.5);
      this.oLiten = this.add.text(BREDD / 2, HOJD / 2 + 40, '', {
        fontFamily: 'Nunito, Trebuchet MS, sans-serif', fontSize: '26px',
        color: '#9A9CB5', align: 'center', lineSpacing: 10
      }).setOrigin(0.5);
      this.overlay.add([this.oPlatta, this.oStor, this.oLiten]);
    }

    visaOverlay(stor, liten, farg) {
      this.oStor.setText(stor).setColor(farg || '#ECEDF5');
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
      if (this.lage === 'vantar') { this.starta(); }
      else if (this.lage === 'klarad') {
        const nasta = this.banaIndex + 1;
        if (nasta < M.BANOR.length) this.laddaBana(nasta);
        else this.laddaBana(0);
      } else if (this.lage === 'dod') { this.laddaBana(this.banaIndex); }
    }

    /**
     * ⚠ Riktningsbytet läggs i en kö, inte direkt på riktningen. Trycker
     * spelaren två gånger mellan två steg — vänster, sedan upp — tappas annars
     * det andra trycket, och det är exakt när det är som mest bråttom.
     */
    svang(r) {
      if (this.lage === 'vantar') { this.starta(); }
      if (this.lage !== 'spelar') return;
      const sista = this.ko.length ? this.ko[this.ko.length - 1] : this.riktning;
      if (r === sista || r === MOTSATS[sista]) return;   // aldrig vända in i sig själv
      if (this.ko.length < 2) this.ko.push(r);
    }

    // ── Banor ──────────────────────────────────────────────────────────────
    laddaBana(index) {
      this.banaIndex = index;
      const b = M.BANOR[index];
      this.t = M.nyBana(index);
      this.r = M.rng((Date.now() ^ (index * 7919)) >>> 0);

      const mitt = Math.floor(RUTOR / 2);
      this.kropp = [{ x: mitt, y: mitt }, { x: mitt - 1, y: mitt }, { x: mitt - 2, y: mitt }];
      this.forra = this.kropp.map((s) => ({ x: s.x, y: s.y }));
      this.band = this.kropp.map(() => 0);
      this.riktning = 'hoger';
      this.ko = [];
      this.attVaxa = 0;
      this.bandNr = 0;
      this.stegtid = 1000 / b.fart;
      this.sedanSteg = 0;
      // ⚠ Grafikobjekten måste förstöras, inte bara glömmas: att nollställa
      //   listan lämnade dem kvar i scenen vid varje omstart, och planen
      //   fylldes gradvis med prickar från runda efter runda.
      if (this.partiklar) this.partiklar.forEach((p) => p.bild.destroy());
      this.partiklar = [];

      this.hinder = this.slumpaHinder(b.hinder);
      this.brickor = this.placeraBrickor(M.nyaBrickor(this.t, 5, this.r));

      this.lage = 'vantar';
      this.uppdateraHud();
      this.visaOverlay(
        String(b.mal),
        (b.regel === 'produkt'
          ? 'Ät tal som GÅNGRAS ihop till ' + b.mal
          : 'Ät tal som blir exakt ' + b.mal) +
        '\nÄter du för mycket spricker du' +
        '\n\nPILAR eller SWIPE',
        '#16BD92');
    }

    starta() {
      this.doljOverlay();
      this.lage = 'spelar';
      this.sedanSteg = 0;
    }

    slumpaHinder(antal) {
      const ut = [], mitt = Math.floor(RUTOR / 2);
      let varv = 0;
      while (ut.length < antal && varv++ < 400) {
        const x = 2 + Math.floor(this.r() * (RUTOR - 4));
        const y = 2 + Math.floor(this.r() * (RUTOR - 4));
        // Aldrig i maskens startkorridor och aldrig ovanpå ett annat hinder.
        if (Math.abs(y - mitt) < 2 && x < mitt + 4) continue;
        if (ut.some((h) => h.x === x && h.y === y)) continue;
        ut.push({ x, y });
      }
      return ut;
    }

    /** Ledig ruta: inte kropp, inte hinder, inte annan bricka. */
    ledigRuta(taget) {
      let varv = 0;
      while (varv++ < 900) {
        const x = Math.floor(this.r() * RUTOR), y = Math.floor(this.r() * RUTOR);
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
      if (this.attVaxa > 0) { this.attVaxa--; }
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
        return this.doden(this.t.regel === 'produkt'
          ? v + ' delar inte ' + this.t.mal
          : (this.t.varde + ' + ' + v + ' > ' + this.t.mal));
      }

      const res = M.ata(this.t, v);
      this.t = res.tillstand;
      this.bandNr++;
      this.attVaxa += M.tillvaxt(v);
      this.brickor.splice(i, 1);

      const fargen = BAND[this.bandNr % BAND.length];
      this.smallPartiklar(bricka.x, bricka.y, fargen, 8 + Math.min(20, v * 2));
      ljudAt(v);
      // Skaket växer med talet — ett nio känns tyngre än ett ett.
      this.cameras.main.shake(70 + v * 8, 0.0016 + v * 0.00035);
      this.tweens.add({ targets: this.txtVarde, scale: 1.22, duration: 90, yoyo: true });
      this.uppdateraHud();

      if (res.status === 'klar') return this.klarad();

      // Ny bricka — matte.js avgör om den måste bära vägen framåt.
      const ovriga = this.brickor.map((b) => b.varde);
      const nyttVarde = M.ersattBricka(this.t, ovriga, this.r);
      const ruta = this.ledigRuta(this.brickor);
      if (ruta) this.brickor.push({ x: ruta.x, y: ruta.y, varde: nyttVarde });
    }

    doden(orsak) {
      this.lage = 'dod';
      ljudSprack();
      this.cameras.main.shake(340, 0.016);
      this.cameras.main.flash(220, 220, 74, 87);
      this.kropp.forEach((s, i) => {
        if (i % 2 === 0) this.smallPartiklar(s.x, s.y, F.rod, 3);
      });
      this.time.delayedCall(520, () => {
        if (this.lage !== 'dod') return;
        this.visaOverlay('SPRACK', orsak + '\n\nMELLANSLAG för ny runda', '#DC4A57');
      });
    }

    klarad() {
      this.lage = 'klarad';
      ljudKlar();
      this.cameras.main.flash(200, 22, 189, 146);
      sparaBana(this.banaIndex + 1);
      for (let i = 0; i < 34; i++) {
        this.smallPartiklar(
          Math.floor(this.r() * RUTOR), Math.floor(this.r() * RUTOR),
          BAND[i % BAND.length], 4);
      }
      const sista = this.banaIndex + 1 >= M.BANOR.length;
      this.time.delayedCall(560, () => {
        if (this.lage !== 'klarad') return;
        this.visaOverlay(
          sista ? 'ALLA BANOR KLARA' : 'BANA KLAR',
          this.t.atna.join(this.t.regel === 'produkt' ? ' · ' : ' + ') + ' = ' + this.t.mal +
          '\n\nMELLANSLAG för ' + (sista ? 'att börja om' : 'nästa bana'),
          '#16BD92');
      });
    }

    // ── Partiklar: egna, inga texturer, inga externa beroenden ─────────────
    smallPartiklar(gx, gy, farg, antal) {
      const x = cx(gx), y = cy(gy);
      for (let i = 0; i < antal; i++) {
        const vinkel = this.r() * Math.PI * 2;
        const fart = 40 + this.r() * 190;
        const p = this.add.circle(x, y, 2 + this.r() * 3.4, farg).setDepth(9);
        this.partiklar.push({
          bild: p,
          vx: Math.cos(vinkel) * fart, vy: Math.sin(vinkel) * fart,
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

      g.fillStyle(F.plan, 1);
      g.fillRoundedRect(PLAN_X - 6, PLAN_Y - 6, RUTOR * CELL + 12, RUTOR * CELL + 12, 10);
      g.lineStyle(1, F.rutnat, 0.55);
      for (let i = 0; i <= RUTOR; i++) {
        g.lineBetween(PLAN_X + i * CELL, PLAN_Y, PLAN_X + i * CELL, PLAN_Y + RUTOR * CELL);
        g.lineBetween(PLAN_X, PLAN_Y + i * CELL, PLAN_X + RUTOR * CELL, PLAN_Y + i * CELL);
      }

      this.hinder.forEach((h) => {
        g.fillStyle(F.indigo, 1);
        g.fillRoundedRect(PLAN_X + h.x * CELL + 3, PLAN_Y + h.y * CELL + 3, CELL - 6, CELL - 6, 6);
      });

      // Masken bakifrån och fram, så huvudet hamnar överst.
      for (let i = this.kropp.length - 1; i >= 0; i--) {
        const s = this.kropp[i], f = this.forra[i] || s;
        const x = (f.x + (s.x - f.x) * lerp), y = (f.y + (s.y - f.y) * lerp);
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
      const ax = px + d.x * fram - d.y * sida, ay = py + d.y * fram - d.x * sida;
      const bx = px + d.x * fram + d.y * sida, by = py + d.y * fram + d.x * sida;
      g.fillStyle(0x141228, 1);
      g.fillCircle(ax, ay, 3.4);
      g.fillCircle(bx, by, 3.4);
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
        this.brickText[i].setPosition(px, py).setText(String(b.varde));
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
