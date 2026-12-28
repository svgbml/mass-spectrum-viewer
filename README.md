# Massaspectrumviewer

Bekijkt massaspectra uit GC-MS en LC-MS en zoekt welke spectra uit open bibliotheken er het meest op lijken. Voor wie een piek wil bekijken of een figuur nodig heeft zonder de software van het instrument.

*English: shows mass spectra from GC-MS and LC-MS and compares them with open libraries. Use the English button at the top right.*

<!-- screenshots:start -->
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png"><img src="docs/screenshots/overview.png" alt="Het voorbeeld in Massaspectrumviewer" width="1200"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/practice-dark.png"><img src="docs/screenshots/practice.png" alt="Oefenen met een onbekende stof" width="1200"></picture>
<!-- screenshots:end -->

## Gebruiken

1. Download `Mass-Spectrum-Viewer.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Download onderaan eventueel de twee extra bibliotheken. Dat hoeft maar één keer.
4. Sleep een run of spectrum in het venster en klik op een piek.

Installeren is niet nodig. Op het startscherm staat een verzonnen voorbeeld.

## Wat het kan

- Een spectrum uit een run halen: één scan of het gemiddelde van een stuk, met of zonder aftrek van de achtergrond.
- Je spectrum boven en het bibliotheekspectrum gespiegeld eronder tonen. Pieken die maar in een van de twee zitten, zijn lichter.
- EI-spectra (GC-MS) en MS/MS-spectra (LC-MS) vergelijken met alle bibliotheken die aanstaan.
- Een stof opzoeken op naam, formule of CAS-nummer.
- Een spectrum plakken als lijst met m/z en intensiteit.
- Oefenen met onbekende stoffen, zie hieronder.
- De figuur opslaan als PNG (300 dpi) of SVG, de lijst als CSV en het spectrum als MSP.

## Oefenen

Met *Oefenen* krijg je een gemeten spectrum zonder naam. Er zijn drie niveaus:

1. **Begin:** zoek het molecuulion, bepaal of er chloor of broom in zit en kies uit vier stoffen die sterk verschillen.
2. **Lastiger:** dezelfde vragen, maar de keuzes liggen in massa of halogenen dicht bij elkaar.
3. **Zoeklijst:** beoordeel de resultaten van een echte zoekactie. In ongeveer de helft van de gevallen staat de stof er niet bij.

Na elk antwoord zie je waarom het goed of fout is, met de gemeten en verwachte hoogte van M+2 en M+4. De oefenset heeft 55 bekende stoffen, zoals oplosmiddelen, pesticiden, weekmakers en cafeïne. Bij die stoffen staan ook de belangrijkste fragmenten; die zijn afgeleid uit massa en formule. Met een eigen bibliotheek, zoals SWGDRUG, oefen je met drugs. De namen in zo'n bibliotheek zijn niet nagekeken.

Een vraag komt alleen als het spectrum het antwoord laat zien. Bij de zoeklijst geeft het molecuulion de doorslag. De isotopen zijn berekend met de waarden van NIST voor [chloor](https://physics.nist.gov/cgi-bin/Compositions/stand_alone.pl?ele=Cl) en [broom](https://physics.nist.gov/cgi-bin/Compositions/stand_alone.pl?ele=Br). De grenzen voor *te zien* (2% van de hoogste piek) en *niet te zien* (0,5%) zijn eigen keuzes.

## Bibliotheken

| Bibliotheek | Spectra | Licentie |
| --- | --- | --- |
| MassBank EI, zit in het programma | 1.963 | CC BY en CC BY-SA |
| MassBank EI, NC | 11.620 | CC BY-NC-SA, alleen niet-commercieel |
| MassBank MS/MS | 94.774 | CC0, CC BY, CC BY-SA, dl-de/by-2-0 |

Meer daarover staat in [libraries](libraries/README.md). Een eigen bibliotheek toevoegen kan met MSP, MGF, JCAMP-DX of MassBank-records, ook in een zip.

De EI-bibliotheken bevatten bijna geen drugs. [SWGDRUG](https://www.swgdrug.org/ms.htm) biedt een gratis EI-bibliotheek met drugs aan, ook als JCAMP. Er staat geen licentie bij die verspreiden toestaat, daarom zit hij hier niet in. Neem daar de JCAMP-zip en voeg hem toe onder Bibliotheken: versie 3.14 geeft 3.826 spectra met naam. Voor 120 stoffen die ook in MassBank staan, zette het programma de juiste stof uit SWGDRUG 117 keer bovenaan. De Agilent-, NIST- en Shimadzu-versie kan het programma niet lezen.

## Welke bestanden

| Soort | Bestanden |
| --- | --- |
| Runs | Agilent `.ms` (uit een `.D`-map), AIA/ANDI `.cdf`, mzML |
| Spectra en bibliotheken | MSP, MGF, JCAMP-DX, MassBank-records, lijst met m/z en intensiteit |

Niet leesbaar: Thermo `.raw`, Waters `.raw`, Shimadzu `.qgd` en `.lcd`, Agilent MassHunter met QTOF- of QQQ-data, mzML met numpress, en bibliotheken in het eigen formaat van NIST of Agilent.

## Hoe het vergelijkt

- **EI:** op hele massa's, met de wortel van de intensiteit maal de massa als gewicht (gewogen inproduct, naar [Stein en Scott, 1994](https://doi.org/10.1016/1044-0305(94)87009-8)).
- **MS/MS:** met spectrale entropie ([Li en anderen, 2021](https://doi.org/10.1038/s41592-021-01331-z)), binnen de tolerantie en bij dezelfde precursor.
- **Heen** telt alle pieken mee. **Terug** negeert pieken die alleen in jouw spectrum zitten. De **score** is het gemiddelde.

Hoe vaak staat de goede stof bovenaan? Getest met spectra uit MassBank van stoffen die ook door iemand anders zijn gemeten. De eigen spectra van de maker deden niet mee.

| Test | Bovenaan | Bij de eerste 3 | Bij de eerste 10 |
| --- | --- | --- | --- |
| 286 EI-spectra | 69% | 84% | 90% |
| Dezelfde, met 30% van een andere stof erdoor | 47% | 72% | 85% |
| 300 MS/MS-spectra, tolerantie 0,01 Da | 82% | 87% | 89% |

De goede stof zat in deze test altijd in de bibliotheek. In het echt is dat vaak niet zo.

## Internet en updates

Je bestanden blijven op je eigen computer. Zodra je een run of spectrum opent, blokkeert de browser elke verbinding. De extra bibliotheken komen van GitHub en worden alleen gedownload als je op de knop klikt. Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Waar je op moet letten

- Niet gevalideerd. Een hoge score toont een stof niet aan. Bevestig met een referentiestandaard en de retentietijd op je eigen instrument.
- Isomeren geven vaak bijna hetzelfde spectrum. In een openbare testrun scoren bifenyl en 2-vinylnaftaleen allebei 98.
- Staat de stof niet in de bibliotheek, dan krijg je de stoffen die er het meest op lijken.
- Bij veel spectra is de stof eerst met TMS omgezet. Dat staat achter de naam.

Getest met openbare bestanden: runs van Agilent (`.ms`), AIA en mzML met curves, pieken en MS/MS, en spectra uit NIST-, MoNA- en GNPS-bestanden. Van 42 pesticiden uit GNPS die in de MS/MS-bibliotheek zitten, stonden er 41 bovenaan. Alleen getest in Chromium op Linux, niet in Firefox, Safari of met het echte opslagvenster van de updater.

## Voor ontwikkelaars

Geschreven in JavaScript als één HTML-bestand, omdat het dan zonder installatie opent en bestanden de computer niet verlaten. Er zijn geen dependencies. `read.js` leest de bestanden (deels uit [chromatogram-viewer](https://github.com/svgbml/chromatogram-viewer)), `spectra.js` tekstformaten, `scans.js` maakt een spectrum uit een run, `library.js` bewaart bibliotheken, `match.js` vergelijkt, `figure.js` tekent, `app.js` is de interface, `text.js` bevat de teksten en `example.js` de verzonnen run. `practice.js` kiest de oefeningen en `drill.js` toont ze. `massbank.js` maakt de bibliotheken en `libraries.js`. De bestanden die met `kit` beginnen zijn in elke tool uit [tool-starter](https://github.com/svgbml/tool-starter) hetzelfde.

```
node --test       # tests
node build.js     # maakt dist/Mass-Spectrum-Viewer.html
node look.js      # opent het programma in een browser en maakt schermafbeeldingen (heeft Playwright nodig)
```

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, schrijf een paar regels in `release-notes.md` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma en de bibliotheken op de branch `program`, waar het programma ze zoekt.
