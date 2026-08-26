# Smatte Arkaden

Mattespel för smatte.se — spel man går in i för att man har tråkigt, inte för att
man ska öva. Byggda med **Phaser 4** (MIT).

**Designregeln (Simon 2026-08-26):** *spelkänslan driver, matten är ett element.*
Kärnverbet är att styra — men vad du får göra och när du dör är matematik.
Kartläggningen som ledde hit ligger i `Smatte Ny/ARKADEN-SKISS.md`.

---

## ⚠⚠ Arkitekturregeln

**`matte.js` får aldrig importera Phaser eller röra DOM.**

Varje spel delas i två filer:

```
spel/<namn>/
  spel.js     ← Phaser: rita, styra, kollidera, skaka skärmen
  matte.js    ← ren JS: generera tal, avgöra vad som är giltigt, när du dör
```

Skälet är Smattes förtroendekedja: provsviten kör spelets matematik i **Node**,
utan webbläsare, och räknar om varje värde oberoende av spelets egen kod. Den
möjligheten dör i samma sekund som matematiken flyttar in i en Phaser-scen.
Regeln vaktas av provet självt (`tests/*.test.js` §0).

## Kör lokalt

**Dubbelklicka `spela.bat`** — startar en lokal server och öppnar spelet.
Fungerar även när GitHub Pages ligger nere.

```bash
python -m http.server 8765      # samma sak för hand, från repo-roten
# → http://localhost:8765/spel/talmasken/
node tests/talmasken.test.js    # matematiken, utan webbläsare
```

## Spelen

| Spel | Matematik | Status |
|---|---|---|
| **Talmasken** | Addition, multiplikation, negativa tal, ekvationer — 4 världar à 3 banor | Byggt |

### Talmasken

Snake, men masken får bara äta tal som för den mot måltalet. Äter den fel
spricker den. Klarar du tre banor öppnas nästa värld.

| Värld | Banor | Regeln |
|---|---|---|
| **1 Addition** | 21 · 30 · 45 | Summan får inte överstiga målet |
| **2 Multiplikation** | 36 · 72 · 144 | Produkten måste förbli en **delare** av målet |
| **3 Negativa tal** | 24 → 0 · 0 → −12 · −18 → 7 | Varje tal måste föra dig **närmare**, aldrig förbi |
| **4 Ekvationer** | ax + b = c · x på båda sidor · parenteser | Lös ekvationen och **ät upp x** |

- **Maskens längd är dess värde.** Äter den 7 växer den 7 segment, och varje tal
  lägger ett eget färgband i kroppen — bakåt längs masken ligger hela räkningen.
- **I produktbanorna spräcker en 5:a masken fast 5 < 36**, eftersom 36 = 2²·3²
  inte har någon femma i sig. Där sitter faktoriseringen.
- **Ingen markering av farliga brickor.** Att färga talen som skulle spräcka
  masken vore att räkna åt spelaren. Faran ska synas genom att tänka. Dödstexten
  säger däremot exakt varför: «18 + 9 > 21», «5 delar inte 36», «x är inte 7».

### ⭐ Svängen ska kännas direkt

Ett rutnätsspel flyttar masken en gång per stegperiod, så ett tryck mitt i
perioden gjorde ingenting förrän upp till 180 ms senare. Nu tidigareläggs
**steget**, med ett **golv i millisekunder** (`STEG_GOLV`) i stället för en andel
av perioden — en andel gjorde sena tryck ögonblickliga men lät tidiga tryck vänta
ut hela perioden. Mätt: **max 176 ms → max 52 ms**, konstant oavsett när man
trycker, och två steg kan aldrig komma tätare än golvet.

⚠ Riktningen läggs fortfarande i en **kö**. Att skriva den rakt på masken skulle
låta två snabba tryck vända den 180° in i den egna kroppen mellan två steg.

### ⭐ Två invarianter

**Lösbarhet** — det måste alltid finnas minst ett tal på planen som masken får
äta. Provsviten spelar 7 920 rundor till slut, med tre strategier och bara fem
brickor ute åt gången, och kontrollerar invarianten vid varje enskilt drag.

**Framkomlighet** — hindermönstren är **ritade, inte slumpade** (en bana man kan
lära sig är en bana värd att spela om), och de bor i `matte.js` därför att de är
geometri. Provet flodfyller varje bana från maskens start och kräver att **ingen
fri ruta är avskuren** — annars kan en bricka hamna där masken aldrig kommer.

## Prov

`node tests/talmasken.test.js` → 209 kontroller. Inget facit är författat — 7+5=12
räknas fram — så allt verifieras maskinellt i stället för att granskas för hand.

Tre prov bär tyngden: **ekvationerna löses oberoende ur texten** (egen
uttryckstolk, varje x prövas mot båda leden — så ett fel i formuleringen inte kan
slinka igenom), **hindermönstren flodfylls**, och **dödlägesprovet** spelar tusentals
rundor till slut. Ett fjärde är ett **regressionsprov**: avståndsregeln som bär
negativa tal ersätte «summan får inte överstiga målet», och additionsvärlden måste
bete sig exakt som förut — 6 723 jämförelser, 0 skillnader.

**Negativtestat, alla ger rött (mätt på exit-kod):** avståndsregeln tappar
teckenkontrollen · avståndet får öka · produktregeln tappar delbarhetskravet ·
ekvationsbygget byter tecken · ett hindermönster murar in ett hörn ·
lösbarhetsgrinden görs passiv · `ata` muterar tillståndet · matte.js rör DOM eller
använder `Math.random`.

⚠ **Ett åttonde sabotage passerade — och det var påståendet som var fel, inte
provet.** Att byta `Math.abs(efter) < Math.abs(fore)` mot `<=` ändrar ingenting:
lika belopp med samma tecken kräver att talet är 0, vilket redan avvisats. Ett
sabotage som inte är ett fel bevisar ingenting om grinden — samma familj som
«en kontroll måste kunna misslyckas», sett från andra hållet.

## Testkroken

`window.__talmasken` pekar på den körande scenen. Den finns för att spelet ska gå
att **mäta** i webbläsaren i stället för att gissas — driv loopen manuellt med
`sys.step(tid, delta)` och läs tillståndet. Den rör ingen spellogik.

⚠ **Ett rAF-spel går inte att speltesta i en dold flik.** Chrome pausar
`requestAnimationFrame` när fliken inte är synlig, så spelet står still mellan
skärmdumparna och ser trasigt ut fast det inte är det. Mät `document.hidden`
innan du felsöker, och driv loopen för hand.

## Hosting

Källkoden bor här. **Produktionen serveras från WordPress-temat**, inte härifrån:
en iframe från `github.io` skickar elevens IP till GitHub/Microsoft, vilket är
samma sorts tredjepartsöverföring som MathJax-läckan som stängdes i juli.
GitHub Pages är till för utveckling och för att kunna spela ett bygge direkt.

Allt är självständigt — Phaser ligger vendorad i `vendor/`, ljudet syntetiseras i
WebAudio, och sidan gör **noll externa anrop**.
