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
| **2 Multiplikation** | 36 · 72 · 144 | Produkten får inte överstiga målet — men **fel faktor är tillåten** |
| **3 Negativa tal** | 24 → 0 · 0 → −12 · −18 → 7 | Varje tal måste föra dig **närmare**, aldrig förbi |
| **4 Ekvationer** | ax + b = c · x på båda sidor · parenteser | Lös ekvationen och **ät upp x** |

- **Maskens längd är dess värde.** Äter den 7 växer den 7 segment, och varje tal
  lägger ett eget färgband i kroppen — bakåt längs masken ligger hela räkningen.
### ⭐⭐ Fel faktor är tillåten, tyst och irreversibel

I multiplikationsvärlden får du äta en 7:a mot målet 36 — fast 36 = 2²·3² inte har
någon sjua i sig och målet därmed är förlorat i samma stund. **Spelet säger
ingenting.** Du fortsätter åka runt tills du själv tänker «fan också», och rundan
tar slut när inget tal längre ryms under målet: *«Från 35 finns ingen väg till 36»*.
(Simons beslut 2026-08-26: «det tror jag kan hjälpa inlärningen och fokus på nästa
runda».)

Därmed har världen **två olika sorters fel**: att äta för mycket smäller direkt
(«9 × 9 = 81, förbi 36»), medan fel faktor är tyst. Delbarhetskravet finns kvar —
men som `bevararMal()`, ett **råd som grinden följer**, inte en spärr som stoppar
spelaren.
- **Ingen markering av farliga brickor.** Att färga talen som skulle spräcka
  masken vore att räkna åt spelaren. Faran ska synas genom att tänka. Dödstexten
  säger däremot exakt varför: «18 + 9 > 21», «5 delar inte 36», «x är inte 7».

### ⭐ Blint läge — räkna själv

Tryck **`?`-knappen eller B** mellan två rundor. Målet står kvar, men **var du är
döljs**: HUD:en visar «? av 21» och du måste addera i huvudet medan du styr.
(Simons idé 2026-08-26.)

- ⚠ **Kvittoraden döljs med.** Annars går det att räkna därifrån, och läget vore
  bara ett synfel.
- ⚠ **Går bara att växla MELLAN rundor.** Att tjuvkika mitt i hade gjort läget
  meningslöst; att tvinga omstart hade varit ett straff för nyfikenhet.
- **Sanningen kommer efteråt, aldrig under.** Dör du: «17 + 9 = 26, förbi 21» —
  du får veta exakt var du var och hur fel du räknade. Klarar du: «KLARAD BLINT»
  och hela räkningen «9 + 8 + 4 = 21» som belöning.
- **Ekvationsvärlden är utesluten** (`blintMojligt`): där är «värdet» antalet lösta
  ekvationer, och att dölja en räknare från 0 till 5 kräver ingen huvudräkning —
  det gör bara HUD:en sämre. Nio av tolv banor går att spela blint.

Bonus: det ger en anledning att spela om en bana man redan klarat.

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

**Lösbarhet** — **så länge målet är nåbart** finns alltid ett tal på planen som
leder dit. ⚠ Invarianten är omformulerad sedan fel faktor blev tillåten: har
spelaren själv gjort målet omöjligt är dödläge det RÄTTA utfallet, och grinden
rör ingenting. Provet spelar därför med två sorters spelare: **kloka** (äter bara
tal som bevarar målet — ska alltid klara banan) och **slarviga** (äter vad som
helst tillåtet — får förlora målet, men aldrig möta dödläge medan det var nåbart).
7 920 + 3 600 rundor, kontrollerat vid varje enskilt drag.

**Framkomlighet** — hindermönstren är **ritade, inte slumpade** (en bana man kan
lära sig är en bana värd att spela om), och de bor i `matte.js` därför att de är
geometri. Provet flodfyller varje bana från maskens start och kräver att **ingen
fri ruta är avskuren** — annars kan en bricka hamna där masken aldrig kommer.

## Prov

`node tests/talmasken.test.js` → 247 kontroller. Inget facit är författat — 7+5=12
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
