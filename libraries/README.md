# Bibliotheken

De spectra komen uit [MassBank](https://github.com/MassBank/MassBank-data), commit `72980b3af504cfd1e89ac54d7698d3da45d85a58`, opgehaald op 28 december 2026.

| Bestand | Spectra | Stoffen | Licenties |
| --- | --- | --- | --- |
| in het programma (`libraries.js`) | 1.963 EI | 1.122 | CC BY, CC BY-SA |
| `ei-nc.mslib` | 11.620 EI | 8.636 | CC BY-NC-SA: alleen voor niet-commercieel gebruik |
| `msms-open.mslib` | 94.774 MS/MS | 8.803 | CC0, CC BY, CC BY-SA, dl-de/by-2-0 |

Elk spectrum houdt het recordnummer, de auteurs en de licentie die in het record staan. Het programma toont die onder het spectrum, en zet ze in de opgeslagen lijst en onder de figuur.

Wat er is veranderd: de hoogste piek is op 999 gezet, m/z is afgerond op 0,0001 en van MS/MS-spectra zijn alleen de 100 hoogste pieken bewaard. Records die geen bewerkte kopieën toestaan (ND) zijn weggelaten, net als MS/MS-records met een NC-licentie of zonder precursor. Eén record is weggelaten omdat het in de bron fout is: `MSBNK-MSSJ-MSJ01049` heet p,p'-DDD, maar bevat de pieken van ametryn (`MSBNK-MSSJ-MSJ01077`).

Zelf maken: `node massbank.js <map van MassBank-data> <versie>`.

*English: spectra from MassBank. Every spectrum keeps its record number, authors and licence. Intensities are rescaled, m/z is rounded to 0.0001 and MS/MS spectra are limited to their 100 highest peaks. `ei-nc.mslib` is for non-commercial use only.*
