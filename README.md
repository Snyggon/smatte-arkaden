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

```bash
python -m http.server 8765      # från repo-roten
# → http://localhost:8765/spel/talmasken/
node tests/talmasken.test.js    # matematiken, utan webbläsare
```

## Spelen

| Spel | Matematik | Status |
|---|---|---|
| **Talmasken** | Summa och produkt mot ett måltal — 5 banor | Byggt |

### Talmasken

Snake, men masken får bara äta tal som för den mot måltalet. Äter den för mycket
spricker den. Fem banor: 21 · 30 · 24 med hinder · 36 genom multiplikation ·
72 genom multiplikation med hinder.

- **Maskens längd är dess värde.** Äter den 7 växer den 7 segment, och varje tal
  lägger ett eget färgband i kroppen — bakåt längs masken ligger hela räkningen.
- **I produktbanorna spräcker 5 masken fast 5 < 36**, eftersom 36 = 2²·3² inte
  har någon femma i sig. Där sitter faktoriseringen.
- **Ingen markering av farliga brickor.** Att färga talen som skulle spräcka
  masken vore att räkna åt spelaren. Faran ska synas genom att tänka.

**Den bärande invarianten — lösbarhet.** Det måste alltid finnas minst ett tal på
planen som masken får äta. Utan den garantin kan spelaren hamna i ett läge där
varje bricka spräcker henne, och då är spelet orättvist på ett sätt hon inte kan
se. Provsviten spelar 6 000 rundor till slut, med tre olika strategier och bara
fem brickor ute åt gången, och kontrollerar invarianten vid varje enskilt drag.

## Prov

`node tests/talmasken.test.js` → 87 kontroller. Inget facit är författat — 7+5=12
räknas fram — så allt verifieras maskinellt i stället för att granskas för hand.

**Negativtestat i sju riktningar**, alla ger rött:
kanAta släpper igenom överskott · produktregeln tappar delbarhetskravet ·
lösbarhetsgrinden görs passiv · `ata` muterar tillståndet · en summa-bana saknar
1:an bland valörerna · matte.js rör DOM · matte.js använder `Math.random`.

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
