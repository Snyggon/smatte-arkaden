# Spelkontrakt — Smatte Arkaden

Tekniska krav för ett spel som ska lämnas över och monteras på smatte.se.
Gäller vilket spel som helst, inte ett bestämt.

Skriv gärna av det som passar och hör av dig om något krav krockar med
speldesignen — flera av dem finns av juridiska skäl och går inte att förhandla
bort, men de går nästan alltid att designa runt.

---

## 0. Vad arkaden är

En egen sida på smatte.se dit eleven klickar in sig frivilligt, på rasten.
Spelen är gratis, kräver inget konto och innehåller inget läromedelsinnehåll.
Ett spel finns redan: **Talmasken** — Snake där maskens längd är dess värde och
den bara får äta tal som för den närmare ett måltal, utan att passera det.

Repo: `github.com/Snyggon/smatte-arkaden` · spelbart via `spela.bat` lokalt.
Läs gärna `spel/talmasken/` — det är referensimplementationen för allt nedan.

**Designregeln som avgjorde att Talmasken godkändes:**

> Spelkänslan driver. Matten är ett **villkor på handlingen**, inte handlingen.

Kärnverbet är att styra; matematiken bestämmer vad du får göra och när du dör.
Tre tidigare mattelabb underkändes trots att de var både begripliga och
matematiskt korrekta — de var inte värda att spela. Det är den enda grind som
inte går att automatisera, så den är värd att designa mot från början.

---

## 1. Filstruktur (hårt krav)

```
spel/<namn>/
  index.html      skalet
  spel.js         motorn: ritar, läser input, kör loopen
  matte.js        REN JS: regler, banor, generering, poäng
tests/<namn>.test.js
```

Filnamn i ASCII, gemener, inga å ä ö och inga mellanslag. Svenska identifierare
i koden är välkomna och används genomgående i Talmasken (`kanAta`,
`bevararMal`, `nyBana`).

**Ingen byggkedja.** Inga bundlers, ingen transpilering, inga `node_modules` i
leveransen. `index.html` laddar filerna med vanliga `<script src>`, i den
ordningen. Spelet ska gå att öppna direkt från disk via en enkel lokal server.

---

## 2. ⚠⚠ `matte.js` får aldrig importera spelmotorn eller röra DOM

Det här är det viktigaste kravet i hela dokumentet.

All matematik — reglerna, talgenereringen, banorna, poängen, vad som är ett
giltigt drag — ligger i `matte.js` som ren JavaScript utan beroenden. Ingen
`import`, ingen `document`, inget `window` utöver UMD-wrappern.

**Varför:** provsviten kör `matte.js` i **Node**, utan webbläsare, och räknar om
varje värde oberoende av spelets egen kod. Talmaskens prov löser ekvationerna ur
uppgiftstexten med en egen uttryckstolk, flodfyller varje bana för att bevisa
att ingen fri ruta är inmurad, och spelar igenom tusentals rundor för att bevisa
att dödläge inte kan uppstå. Ingenting av det går att göra om matematiken sitter
inne i en renderingsscen — och Smattes hela förtroendekedja bygger på att
matematiken går att verifiera maskinellt.

Wrappern som gör filen körbar både i webbläsaren och i Node:

```js
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MittSpelMatte = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // … regler, banor, generering …
  return { /* det spel.js och provet behöver */ };
});
```

`spel.js` får läsa allt ur `matte.js`, aldrig tvärtom.

---

## 3. ⚠⚠ Noll externa anrop

Spelet får inte hämta **någonting** från nätet vid körning: inga CDN:er, inga
typsnitt från Google, inga bilder, ljud, analysverktyg eller API:er.

Skälet är juridiskt, inte estetiskt. Varje anrop skickar elevens IP-adress till
tredje part. Eleverna är minderåriga, och sådan överföring måste stå i vår
personuppgiftsutredning. Vi har stängt två sådana läckor det senaste året
(MathJax från jsDelivr, Google Fonts) och tänker inte öppna en tredje.

Praktiskt: allt ligger lokalt i repot. Typsnitt = systemstack
(`Nunito, "Trebuchet MS", sans-serif` — Nunito finns redan i temat). Bilder och
ljud som lokala filer eller inbäddade i koden.

**Licenser:** Smatte säljs till skolor, så allt material måste få användas
kommersiellt. Egengjort, CC0 eller köpt licens. Ange källa och licens för varje
tillgång i en `TILLGANGAR.md`. Ljud som syntetiseras i kod är att föredra framför
ljudfiler — det är så Smatte gör i dag.

---

## 4. Ingen server, ingen inloggning

Spelet får inte skriva till någon server och inte kräva konto.

All lagring i `localStorage`: personbästa, upplåsta kosmetiska saker,
inställningar. Inget som identifierar eleven.

⛔ **Individuella topplistor är avförda** — både på forskningen och på en spärr i
vår personuppgiftsutredning. Personbästa och «mot dig själv» går bra.
Lagaggregat kan diskuteras senare.

Skriv `localStorage`-åtkomsten i `try/catch` och låt spelet fungera utan den:
privata fönster och skolor som blockerar lagring finns på riktigt.

---

## 5. Ljudet är avstängt som standard

Inte som en inställning eleven kan hitta — som standardläge.

Spelet ska vara **tyst** om inte värdsidan uttryckligen tänder ljudet
(`window.SMATTE_LJUD === true`). Trettio klassrumsdatorer som plingar samtidigt
är ett skäl för en lärare att stänga av produkten, och där finns ingen
inställning att stänga av det med. Opt-in per värd, aldrig opt-out per elev.

Samma tanke för rörelse: respektera `prefers-reduced-motion` och hoppa till
slutläget i stället för att animera.

---

## 6. Motor

**Phaser 4.2.1** ligger vendorad i repot (`vendor/phaser.min.js`) och används av
Talmasken. Ren canvas utan motor går också bra och blir mindre.

Välj **ett** av dem och säg vilket — arkaden ska inte underhålla två skal.
Ingen tredje motor utan att vi pratat om det först.

---

## 7. Input och känsla

Tangentbord **och** touch från start. Touch går inte att pröva på en vanlig
utvecklingsmaskin (`navigator.maxTouchPoints` är 0 där, så motorns
touch-hanterare aktiveras inte ens) — bygg det ändå och säg att det är oprövat.

**Latensregeln, dyrköpt i Talmasken:** ett spel med diskreta steg känns trögt om
ett tryck väntar ut resten av stegperioden. Att tidigarelägga steget vid en
*andel* av perioden räcker inte — sena tryck blir ögonblickliga medan tidiga
fortfarande väntar hela perioden. Använd ett **golv i millisekunder** i stället:
då blir maxlatensen konstant. Talmasken gick 176 → 52 ms på den ändringen.

Och: håll riktningen i en **kö**. Skrivs den rakt på spelaren vänder två snabba
tryck den 180° in i sig själv.

⚠ Mät latensen för **två tryck i följd**, inte bara ett. Det är vad man gör runt
varje hörn, och andra svängen hade en helt egen bugg som inte syntes på det
första trycket.

---

## 8. Prestanda

Målhårdvaran är skolans Chromebooks, inte din maskin. Håll bilduppdateringen
jämn där hellre än att lägga på effekter.

⚠ Testar du i en webbläsare via automatik: **kolla `document.hidden` först.**
Chrome pausar `requestAnimationFrame` i en dold flik, och ett spel som står
still ser ut som ett trasigt spel. En testkrok som låter en bot driva loopen för
hand (`sys.step(tid, delta)`) är värd mer än skärmdumpar.

---

## 9. Vad som händer vid överlämningen

Så du vet vad som mäts:

1. **Arkitekturvakten** körs före allt annat: bryter `matte.js` mot §2 avbryts
   det med ett läsbart fel.
2. **Provsviten** skrivs (eller utökas) och räknar om varje värde oberoende.
   Inget facit författas för hand — 7 × 6 = 42 räknas fram.
3. **Negativprov:** varje kontroll saboteras avsiktligt och måste bli röd, mätt
   på exit-kod. En kontroll som inte kan misslyckas rapporterar grönt precis som
   en som inte hittade något.
4. **Nätverkskontroll:** spelet laddas och antalet externa anrop ska vara noll.
5. **Simon spelar.** Det är den enda grind som räknas till slut.

---

## 10. Vad som ska följa med leveransen

- De fyra filerna enligt §1
- `TILLGANGAR.md` med källa och licens för varje bild och ljud
- En kort `README.md`: vad spelet går ut på, vilka reglerna är, vad som är
  medvetet valt och vad som är gissningar (t.ex. tempo och svårighetskurva)
- En lista över det du **inte** hann eller medvetet lät bli

Skicka gärna en tidig version så fort matten och en spelbar loop finns. Det är
lättare att flytta något innan resten byggts ovanpå.
