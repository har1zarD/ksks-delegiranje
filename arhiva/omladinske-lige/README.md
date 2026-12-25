# Arhiva omladinskih liga KS

Kopija rezultata, tabela i statistike omladinskih takmičenja, za slučaj da se izvor obriše ili promijeni. Stanje: 25. 12. 2026.

## Sadržaj

| Folder / fajl | Šta je | Izvor |
|---|---|---|
| `sezona-2026-27/pregled.md` | Tabele i rezultati po kolima, za čitanje | aplikacija |
| `sezona-2026-27/rezultati.csv` | 172 utakmice s rezultatom: četvrtine, dvorana, FIBA ID | aplikacija |
| `sezona-2026-27/sve-utakmice.csv` | Svih 471 utakmica, i zakazane i odgođene | aplikacija |
| `sezona-2026-27/tabele.csv` | Tabele svih takmičenja, isti obračun kao u aplikaciji | aplikacija |
| `fiba-livestats/utakmice.csv` | 280 utakmica iz sezona 2025/26 i 2026/27 | FIBA LiveStats |
| `fiba-livestats/statistika-igraci.csv` | Statistika igrača po utakmici | FIBA LiveStats |
| `fiba-livestats/statistika-ekipe.csv` | Statistika ekipa po utakmici | FIBA LiveStats |
| `fiba-livestats/zapisnici/<FIBA ID>.json.gz` | 271 cijeli zapisnik: sastavi, šutevi, tok utakmice | FIBA LiveStats |
| `ksksarajevo-ba/utakmice.csv`, `.json` | 1599 omladinskih utakmica i turnira, 1470 s rezultatom, najviše iz 2021/22, 2025/26 i 2026/27 | ksksarajevo.ba |
| `ksksarajevo-ba/tabele.md`, `tabele.json` | 173 omladinske tabele od 2016/17; 107 s podacima, 66 je na sajtu već prazno | ksksarajevo.ba |

Vremena su sarajevska. Minibasket i Unobasket: rezultat su bodovi četvrtina, ne koševi.

## Napomene

- **ksksarajevo.ba:** `datum_na_sajtu` je datum objave na sajtu, a ne uvijek i datum utakmice. Tačni termini za 2026/27 su u `sezona-2026-27/`. Utakmice bez upisane lige (11) su ostavljene s praznom kolonom `liga`; među njima vjerovatno ima i seniorskih.
- **Sajt kasni za aplikacijom:** 25 utakmica iz 2026/27 s rezultatom u aplikaciji na sajtu nije imalo isti rezultat na dan arhiviranja. Mjerodavan je folder `sezona-2026-27/`.
- **Realway Bijeli – Realway Akademija 88:65** (12. 12. 2026.): FIBA je pod istim ID-om (2966635) kasnije upisala utakmicu Realway Bijeli – Realway Plavi 75:52, pa originalnog zapisnika tamo više nema. Statistika je sačuvana u CSV-ovima pod ID-om `-2966635`.
- **Realway Akademija – Ilidža Black** (Pioniri G2, 4. kolo): aplikacija i FIBA imaju 44:62, a ksksarajevo.ba 20:0. Tabela ovdje računa 44:62.
- **Bosna - Spars – Feniks** (Pioniri G1, 8. kolo): aplikacija ima 100:50, a ksksarajevo.ba 50:30. Utakmica nema ni četvrtine ni FIBA zapisnik.
