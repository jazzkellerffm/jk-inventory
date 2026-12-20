# JK Staff OS · Projektübergabe

Stand 18. November 2026. JK Staff OS ist der mobile Arbeitsbildschirm für Bar, Backstage, Service und Door im Jazzkeller Frankfurt. Diese Datei ist der Einstieg für eine neue Cursor- oder ChatGPT-Sitzung.

## Verbindlicher Stand für die nächste Sitzung

Abgleich am 18. November 2026. GitHub `main` ist der maßgebliche Stand; `/JKOS/DOCUMENTATION/CONTEXT/JK-Staff-OS.md` ist die synchronisierte Kontextkopie. Letzter geprüfter Funktionsstand: `3299327a80ef8379f498bc274330649925ec227a` (vereinfachte CSV für Anita), Produktion READY. Produkt-/Add-on-Reparatur: `9f2bcb6abdaf24a09e1a307cde69bfca22dc6de8`, von Philipp live bestätigt. Weitere operative Regeln stehen in [JKOS-Service-and-Door.md](JKOS-Service-and-Door.md).

Aktuell: Service & Door liest Orders über Ticket Tailor v2; Hummus und weitere Produkte werden über die Buchungs-ID zugeordnet. CSV: sechs Spalten, nach Ticketkategorie sortiert. Historische SumUp-Paginierung repariert; Absagen werden aus Performance-Durchschnitten ausgeschlossen und separat gezählt. Jam verwendet Lavendel/Violett, NYJB Pflaumenlila. Die folgenden datierten Änderungsnotizen sind Historie; bei Widersprüchen gilt die jüngste Notiz. Weekend ist bisher nur eine Idee, kein umgesetztes Tool.

| Thema | Status |
| --- | --- |
| SumUp-Artikelzuordnung, Abend-/Wochenbestseller | Repariert und live; Artikel aus Sales statt allein aus leeren Belegfeldern. Produktionsprotokoll bestätigte vier von vier Wochenzahlungen zugeordnet, `incomplete: 0`. |
| SumUp-Monatsbestseller | Noch offen: ältere Zahlungen sind teilweise nicht zugeordnet. Keine vollständige Reparatur behaupten. |
| Wochenwahl und Preloader | Live: Aktuell / +1 Wo. / +2 Wo. / +3 Wo.; SumUp verwendet denselben Salbei/Rosé-Loader wie Ticket Tailor. |
| Barpegel | Live: festes Fünf-Minuten-Fenster für SumUp plus offene Included Drinks aus der letzten Stunde. |
| Küchenpegel | Live: festes Zehn-Minuten-Fenster; ab zwei Hummus oder drei Snackportionen „Viel los“. |
| Mengenabhängiges langsameres Abklingen | Nur besprochen, NICHT implementiert; konkrete Formel und Zeiten noch nicht festgelegt. |
| QR Order & Pay / Web-KDS-Statusintegration | Nur recherchiert, NICHT angebunden; Zugriff mit unserem Schlüssel nicht bestätigt. |

Der letzte Funktionsstand bestand den Produktionsbuild und 41 automatisierte Tests. Die Simulation großer Bestellmengen ersetzt keine Kalibrierung während eines echten vollen Abends. Bei dieser Übergabepflege wird ausschließlich die Dokumentation geändert.

## In fünf Minuten wieder einsteigen

1. Produktion läuft vom Branch `main` im Repository `jazzkellerffm/jk-inventory`. Der Stand vom 17. November enthält den Buchungston, die Zeitraumwahl für Bestseller (Standard immer aktueller Betriebsabend) und die Sales-Artikelanbindung für Bestseller und Barpegel. Für die weitere Arbeit den aktuellen Stand von `main` laden.
2. Auf Philipps Mac ist der vorbereitete Projektordner `~/Documents/JKOS/jk-staff-os`. Im Terminal dieses Ordners zuerst `git status -sb` und `git remote -v` prüfen. Dann `git switch main` und `git pull --ff-only`. Eigene lokale Änderungen vorher sichten und sichern.
3. Für eine frische Arbeitskopie in einem freien Zielordner den folgenden Block verwenden. Eine bestehende Arbeitskopie kann direkt mit `npm ci` und `npm run dev` starten.

```sh
git clone --branch main https://github.com/jazzkellerffm/jk-inventory.git jk-staff-os
cd jk-staff-os
npm ci
npm run dev
```

4. Am vom Terminal gemeldeten Port **/staff/demo** öffnen. Die Startseite **/** zeigt das Inventory, der Paketname beim Start lautet ebenfalls jk-inventory. **/staff** ist der Teamzugang zu den Live-Daten. Für die Demo genügen die eingebauten Beispieldaten.
5. Vor der Veröffentlichung `npm run build` ausführen. Das Vercel-Projekt `jk-inventory` gehört zum Team `jazzkellerffms-projects`. Beim Production-Deployment Commit und Status READY prüfen. [Teamzugang](https://staff.jazzkeller.com/staff) · [Demo](https://staff.jazzkeller.com/staff/demo). Der Branch `feature/jk-staff-os` diente der Vorschau. Branchgebundene Preview-Variablen und Production-Variablen werden separat gepflegt.

## Aufbau und Datenquellen

Next.js App Router, TypeScript und React. Die Staff-Ansicht führt vorhandene Quellen zusammen. Sie hat keine eigene Dienstplan- oder Umsatzdatenbank. Der Browser ruft die Staff-API auf. Die Zugangsdaten für die externen Dienste verwendet der Server.

| Bereich | Quelle und Einstieg im Code | Was die Crew sieht |
| --- | --- | --- |
| Bar-Monitor | `app/api/staff/board/route.ts`, `lib/staff/sumup.ts`, `lib/staff/sumup-sales.ts`, `components/staff/dashboard.tsx` | Erfolgreiche SumUp-Zahlungen, über Zahlungsreferenzen zugeordnete Sales-Positionen (Beleg als Fallback), Abendumsatz und Verlauf der letzten Stunde in Fünf-Minuten-Balken. Ohne Artikeldetails bleibt die Zahlung als solche sichtbar. |
| Included Drinks | Dasselbe Board und `lib/staff/included-drinks.ts` lesen die bestehende Supabase-Tabelle `orders` der Menü-App | Bestellte Menge, Drink, Tisch und ausdrücklich gemeldeter Status offen/serviert. Bis zu acht letzte Bestellungen. Die Ausgabe wird in der Included-Drinks-App gepflegt. |
| Food Orders | `app/api/staff/food/route.ts` und `lib/staff/food.ts` lesen SumUp Sales und deren Einzelpositionen | Bis zu fünf letzte Essensbestellungen, Snack-Umsatz und sein Anteil am SumUp-Abendumsatz. Bei gemischtem Bon zählt nur der Wert der Positionen in der Kategorie „Bar Snacks“. |
| Vorverkauf und Service | `app/api/staff/tickets/route.ts`, `app/api/staff/service/route.ts`, `lib/staff/tickets.ts` und `entitlements.ts` lesen Ticket Tailor | Gebuchte Gäste und inkludierte Drinks je Abend, Gästeliste nach Ticketkategorie, bezahlte Add-ons je Buchung und Check-in. |
| Dienstplan | `data/dienstplan.json`, `lib/staff/schedule.ts`, `components/staff/schedule.tsx` und `station-cards.tsx` | Freigegebene Rollen mit Namen, Woche/Monat und Namensfilter. „Team heute Abend“ verwendet dieselben Stationskacheln für den aktuellen Betriebsabend. |

## Regeln für den laufenden Abend

- **Tageswechsel um 03:00 Uhr Frankfurter Zeit.** Die zentrale Berechnung steht in `lib/staff/service-day.ts` und berücksichtigt die Zeitumstellung. Donnerstag 02:59 gehört noch zum Mittwoch. Die UI spart den Hinweis auf die Uhrzeit aus. Rollierende Anzeigen wie „letzte fünf Minuten“ laufen über diese Grenze hinweg.
- **Barpegel.** Grundlage sind Artikelmengen aus den letzten fünf Minuten erfolgreicher SumUp-Zahlungen plus offene Included Drinks der letzten Stunde. `lib/staff/bar-workload.ts` gewichtet erkannte Cocktailnamen mit 1, einfache Getränke mit 0,125 und übrige Artikel mit 0,5 pro Stück. Ab 3 Punkten „Zieht an“, ab 5 „Viel los“. „Bar Snacks“, Gebühren, Pfand und verkaufte Gutscheine erhöhen den Barpegel nicht. Geteilte Zahlungen desselben Sales zählen die Artikel nur einmal. Alle Zahlungen der letzten fünf Minuten zählen, auch wenn nur acht Karten sichtbar sind. Fehlende Artikelmengen werden nicht als ein Stück geraten. Unvollständige oder über 45 Sekunden alte Daten dürfen niemals „Ruhig“ ergeben; bekannte Mengen können trotzdem „Zieht an“ oder „Viel los“ belegen. Der Pegel schätzt den Arbeitsaufwand. Die aktuelle Staff-OS-Anbindung liest bei SumUp weder den Fertigstellungsstatus noch die Tischnummer aus; im separaten Web KDS sind solche Bestelldaten sichtbar.
- **Küchenpegel.** Für die letzten zehn Minuten ergeben zwei Hummus-Platten oder mindestens drei Snackportionen „Viel los“. Ticket-Tailor-Hummus für denselben Veranstaltungsabend steht separat als Vorbestellung. Er zählt weder zum SumUp-Snackumsatz noch als frisch eingegangene Küchenbestellung.
- **Sichtschutz.** Abendumsatz startet mit vier Punkten. Beim Snack-Umsatz entspricht ein Punkt einer Eurostelle vor dem Komma. 45,00 € erscheinen als ••. Antippen zeigt den Betrag fünf Sekunden lang, erneutes Tippen verdeckt ihn sofort. Die Maskierung dient dem Sichtschutz auf dem Display.
- **Hinweise und Ton.** Beim ersten Öffnen sind Drinks, Essen und Buchungen ausgewählt. Auswahl und Stummschaltung werden lokal für Demo und Teamzugang getrennt gespeichert. „Hinweise an“ zeigt die Auswahl an. Solange die Audioausgabe noch freigeschaltet werden muss, erscheint „Ton aktivieren“. Ein Tipp in der geöffneten App kann die Freigabe ebenfalls auslösen.
- Board und Food Orders aktualisieren sich bei sichtbarer Seite alle 15 Sekunden. Ein Einzelton meldet Drinks, ein Doppelton Essen. Zeitnah eintreffende Bestellhinweise können gebündelt werden. Die Infobar zeigt sie je 20 Sekunden. Antippen führt zu Drink-Bestellungen, SumUp-Zahlungen oder Food Orders.
- Eine neue Ticket-Tailor-Buchung löst beim Eingang in der sichtbaren App einen Dreiklang aus, auch während ein anderer Hinweis angezeigt wird. Die Buchungsanzeige bleibt fünf Sekunden sichtbar und führt beim Antippen zu „Gebuchte Gäste“. Die App erkennt wiederholt geladene Buchungen an ihrer ID. Am gesperrten Telefon gibt es keine Push-Mitteilung. Zuständig ist `components/staff/order-alerts.tsx`.
- **Tonprüfung am iPhone.** Demo oder Teamzugang öffnen, Buchungshinweise auswählen, bei Bedarf „Ton aktivieren“ antippen und „Buchung testen“ auslösen. Das simuliert den Hinweis ohne Ticketverkauf. Der Funktionstest vom 17. November bestätigte je einen Dreiklang für den Testknopf und eine simulierte neue Buchung. Die hörbare Wiedergabe bei einem echten Verkauf auf dem iPhone ist noch offen.

## Buchungslogik und Gestaltung

Ein Club-Ticket für vier ist ein Ticketpaket und zählt vier Gäste. Unklare Paketgrößen werden als ungeklärt ausgewiesen. Club Plus und Premium enthalten üblicherweise einen Drink pro Gast, explizite Mengen in der Ticketbezeichnung haben Vorrang. VIP-Flaschenleistungen und bezahlte Extras separat darstellen. „Checked in“ bedeutet, dass mindestens ein Ticket der Buchung eingecheckt wurde. Der Status sagt nichts über die tatsächliche Kopfzahl der eingetroffenen Gruppe.

„Gebuchte Gäste“ zeigt die Abende wochenweise. Unter der 24-Stunden-Legende stehen die Anzahl der heutigen Buchungen und die letzten Buchungen als wischbare Karten mit Konzertdatum, Titel und Ticketart. „Venue Performance“ ist die aufklappbare Auswertung mit Wochenvergleich, Buchungen der letzten 24 Stunden, monatlichen VIP-/Worldstar-Tischen, Ticketpaketen nach Kategorie und kommenden Events nach Gästezahl (Top 5/10/15 je nach Datenlage). Die Monatsübersicht zeigt auch die gebuchten Gäste aller Konzerttermine. Die Kaufstatistik zählt Ticketpakete nach Kaufzeitpunkt. „Käufe nach Uhrzeit“ fasst dieselbe Uhrzeit über alle sieben angezeigten Tage zusammen. Die Snack-Bestseller unter Food Orders zeigen bis zu fünf verkaufte Snacks nach Stückzahl. Davon getrennt zeigen die SumUp-Bestseller die verkaufte Stückzahl des Betriebsabends, der laufenden Woche oder des laufenden Monats (Top 3/5/10). Beim Öffnen ist immer der aktuelle Betriebsabend ausgewählt.

Mobile first im Rosé-Payout-Look des JK Booking Guide. Dunkelgrün für Baraktivität und aktive Switcher, Rosé für Abendumsatz, Apricot für Food Orders. Stationsfarben im Dienstplan und in der Schnellansicht gemeinsam pflegen: Bar rosé, Backstage apricot, Service pastellgrün, Door grau. Die untere Navigation führt zu Bar, Drinks, Food, Service und Tools. Drinks springt zu den Bestellungen, Food zum Snackpegel und Service öffnet Service & Door. Unter Tools liegen Inventory und Dienstplan. „Team heute Abend“ verlinkt direkt zum Dienstplan. Inventory und Dienstplan verwenden denselben hellen Salbeihintergrund mit dunkelgrünem Icon. Zwischen „Drink-Bestellungen“ und der Ticket-Tailor-Vorschau „Included Drinks“ liegen 16 px. Zentrale Styles liegen in `app/staff/staff.css`.

### Ladeverhalten bei Ticket Tailor

Beim ersten Abruf erscheint ein schmaler Ladebalken in Salbei und Rosé mit Text für Termine, Ticketverkauf oder Buchungen. Mit reduzierter Bewegung bleibt er statisch. „Included Drinks“ und „Gebuchte Gäste“ behalten bei Folgeabrufen ihre Werte und zeigen „Wird aktualisiert …“. Die geöffnete Gästeliste und die Vorbestellungen behalten beim Nachladen desselben Abends ihre Einträge. Ticketdaten werden bei sichtbarer Seite alle 60 Sekunden und bei Rückkehr zur Seite abgerufen. Für die Prüfung den geschützten Teamzugang verwenden. Die Demo nutzt Beispieldaten direkt. Zuständig sind `components/staff/ticket-loader.tsx`, `ticket-sales.tsx`, `service-plan.tsx` und `app/staff/staff.css`.

## Betrieb und Funktionsprüfung

Umgebungsvariablen für lokale Entwicklung in `.env.local`, auf Vercel in der gewünschten Umgebung setzen. Nach einer Änderung neu deployen. Hier sind nur die Variablennamen dokumentiert.

| Variable | Verwendung |
| --- | --- |
| `STAFF_ACCESS_KEY` | Team-Login und Signatur des Sitzungscookies |
| `SUMUP_MERCHANT_CODE`, `SUMUP_API_KEY` | Transaktionen, Belege und Sales |
| `INCLUDED_DRINKS_SUPABASE_URL`, `INCLUDED_DRINKS_PUBLISHABLE_KEY` | Lesender Zugriff auf die Bestellungen des Menüprojekts |
| `TICKET_TAILOR_API_KEY` | Leserechte für Events, Orders und Issued Tickets. Für die personalisierte interne Gästeliste müssen die benötigten Namen in den Antworten enthalten sein. |
| `STAFF_SHIFTS_JSON` | Bestehender Fallback, falls die Dienstplan-Datei leer ist |

**Prüfung nach Änderungen:** Zuerst die Demo auf dem Handy öffnen. Die drei Testtöne für Drink, Essen und Buchung prüfen, Sprungziele antippen, Umsatzfelder aufdecken und wieder verdecken lassen. Teamkacheln mit dem Dienstplan vergleichen. Anschließend im geschützten Teamzugang einen bekannten Beleg, eine Included-Drinks-Bestellung mit Tisch und eine Ticket-Tailor-Buchung mit Add-on vergleichen. Testdaten und Live-Daten getrennt beurteilen.

**Pflege:** Eine Planänderung in der JSON-Datei speichern, committen und deployen. Bei neuen Drink- oder Ticketbezeichnungen die Erkennungsregeln prüfen. Nach Änderungen an Betriebslogik oder Datenquellen diese Datei auf `main` fortschreiben und die Kopie in Dropbox unter `/JKOS/DOCUMENTATION/CONTEXT/JK-Staff-OS.md` aktualisieren. Dort ergänzen `JKOS-Service-and-Door.md` und `JK Booking - Apply v1 & Rose UI Pattern.md` den fachlichen und gestalterischen Kontext.

## Ausverkauf und Monatsauswertung

Für einen ausverkauften Einzeltermin in Ticket Tailor „unavailable“ aktivieren und als Status „Sold out“ oder „Fully booked“ setzen. JKOS zeigt dann neben dem Datum die champagnerfarbene Pille. Eine Gästeschwelle löst sie nicht aus.

Venue Performance zählt abgeschlossene Geschäftstage im laufenden Monat, jeweils einmal pro Veranstaltungsdatum. Ein Abend zählt als Sold out, wenn alle berücksichtigten Termine des Abends so markiert sind. Die übrigen Abende werden nach gebuchten Gästen eingeteilt: ab 45 gut besucht, 25–44 etwa halb voll, bis 24 ruhig. Unklare Paketgrößen werden bei uneindeutiger Einstufung separat ausgewiesen. Grundlage sind aktuelle Ticketdaten, keine historischen Status-Snapshots oder Check-ins.

## SumUp-Artikelkorrektur · 17. November 2026

**Nachgewiesene Ursache:** In den Produktionsprotokollen lieferten sowohl `transaction_data.products` des Receipt-Endpunkts als auch `products` des Transaction-Endpunkts leere Arrays. `product_summary` zeigte trotzdem Namen wie Caipirinha Magnifica; dieser Freitext ist keine belastbare Artikelliste. Der Sales-Probeaufruf lieferte 25 von 25 Verkäufen mit Artikelpositionen. Die alte Bestsellerlogik verwendete diese Positionen noch nicht.

**Artikelquelle:** `lib/staff/sumup-sales.ts` liest paginiert `POST /v1.0/merchants/{merchant}/sales/search` (PAID) und danach die Sale-Details. `payments[].reference` erfolgreicher Purchase-Zahlungen wird exakt gegen `transaction_code` bzw. die Transaktions-ID abgeglichen. Bei Order & Pay kommt die Referenz als Charge-URN (z. B. `urn:sumup:charge:<transaction_code>;2`); der bekannte URN-Vorsatz und die optionale numerische Version müssen vor dem Abgleich entfernt werden. Der direkte Vergleich ohne diese Normalisierung hatte trotz vorhandener Artikel keinen Treffer. Andere URN-Namensräume oder fehlerhafte Versionssuffixe werden nicht geraten. Keine Zuordnung über ähnliche Uhrzeit, Betrag oder Produkttext. Die Geldbeträge und Zahlungsbalken stammen weiterhin aus der erfolgreichen Transaktionshistorie. Damit werden dieselben Zahlungen mit echten Mengen ergänzt. Split-Zahlungen dürfen Bestseller und Arbeitsaufwand nicht verdoppeln.

Search-Ergebnisse sind nach Abschlussdatum sortiert. Der Leser stoppt am Beginn des benötigten Zeitfensters. Ein `start_date`-Filter wird bewusst nicht verwendet: Dieser filtert laut SumUp nach Anlagezeit und könnte einen vor dem Fenster eröffneten, aber erst darin bezahlten Bon verlieren. Details werden kurz gecacht; fehlende Daten werden nachgeladen. Wiederholte Seitentokens, ungültige Antworten und Seitenfehler dürfen keine unvollständige Liste als vollständig ausgeben. Der Live-Artikelabruf hat maximal zehn Sekunden Budget; der Umsatz bleibt auch bei fehlenden Artikeln sichtbar. Bestseller benötigen weiterhin eindeutige Artikel und Mengen für alle berücksichtigten Zahlungen.

**Diagnose:** `SumUp item coverage` protokolliert nur Anzahlen (`payments`, `matchedSales`, `incomplete`), keine Artikel-, Kunden-, Zahlungsreferenz- oder Zugangsdaten. Ein vollständiger erfolgreicher Live-Abgleich hat `incomplete: 0`. Die Prüfung mit echten neuen Bestellungen im laufenden Betrieb bleibt der Maßstab für die praktische Kalibrierung des geschätzten Barpegels.

**Automatische Prüfung:** `npm run test:staff` prüft 15 Fälle mit simulierten SumUp-Antworten, darunter echte Order-&-Pay-Referenzformen, unbekannte URN-Namensräume, 30 Zahlungen/60 Cocktails in fünf Minuten, mehrere Seiten, Split-Zahlungen, Gebühren/Snacks, fehlende Mengen, API-Ausfälle, Zeitlimits, veraltete Daten und den 03:00-Wechsel. `npm run build` prüft den Produktionsbuild. Der komplette ESLint-Lauf meldet weiterhin bestehende Probleme außerhalb dieser Korrektur (Inventory, Bestseller-Effekt, Performance, Ticket-Sales, Tickets); die geänderten Dateien werden separat geprüft.

**Prüfung mit echten Daten:** Der korrigierte Servercode wurde am 17. November in einer Vorschau mit den dort eingerichteten SumUp-Zugangsdaten ausgeführt. Bar-Artikelzuordnung sowie Abend- und Wochenbestseller bestanden den Vollständigkeitscheck. Der Monatsrückblick enthält noch unvollständige ältere Zahlungen; diese sind separat zu prüfen. Die manuelle Prüfung gibt nur Prüfergebnisse aus, keine Artikelnamen, Mengen, Umsätze oder Zahlungsreferenzen. Ein realer voller Betriebsabend bleibt für die praktische Kalibrierung des Pegels erforderlich.

Referenz: https://developer.sumup.com/api/sales/search/ und https://developer.sumup.com/api/sales/get/

## Wochenwahl und SumUp-Ladeanzeigen · 17. November 2026

Die Wochenwahl heißt „Aktuell“, „+1 Wo.“, „+2 Wo.“ und „+3 Wo.“. Gemeint sind die aktuelle Kalenderwoche und die nächsten drei Montag–Sonntag-Zeiträume, keine Wochenzählung innerhalb eines Monats. Die Datumsspanne bleibt darunter sichtbar.

Alle SumUp-Erstladeanzeigen (Baraktivität, Barpegel, Abendumsatz, letzte Zahlungen, Food Orders, Bestseller und Barumsatzvergleich) verwenden dieselbe `TicketLoader`-Komponente wie Ticket Tailor. Damit sind Salbei/Rosé, Animationsgeschwindigkeit und reduzierte Bewegung identisch. Folgeabrufe behalten vorhandene Daten und zeigen dezent „Wird aktualisiert …“. Fehlermeldungen bleiben während weiterer Abrufversuche sichtbar, bis eine erfolgreiche Antwort kommt. Beim Wechsel des Bestsellerzeitraums werden die alten Zahlen entfernt, damit sie nicht unter der neuen Überschrift stehen.

SumUp umfasst sowohl QR Order & Pay als auch Terminalzahlungen und manuell eingegebene, später bezahlte Bestellungen. Es zählt der Zahlungszeitpunkt; der ursprüngliche Bestellzeitpunkt ist daraus nicht verlässlich ableitbar. Der Barpegel berücksichtigt nur die letzten fünf Minuten SumUp-Zahlungen sowie ausdrücklich offene Included Drinks der letzten Stunde. Ein früherer Ansturm hält den Pegel nicht hoch. Ohne aktuelle Zahlungen und ohne offene Included Drinks lautet er bei vollständigen frischen Daten „Ruhig“. 15 automatisierte Tests enthalten nun ausdrücklich den Fall mit 60 Cocktails vor einer halben Stunde und anschließend ruhigem aktuellen Zeitfenster.

## Einsatzzweck der Live-Pegel und besprochene Weiterentwicklung

Philipps konkretes Beispiel: Adri verlässt die Bar für eine kurze Pause (etwa fünf bis neun Minuten), während Hamad noch wenige Cocktails macht. Kommen in dieser Zeit vier oder fünf Tischbestellungen mit zehn bis zwölf Cocktails herein, soll Adri beim Blick aufs geöffnete Handy sofort erkennen, dass er zurückkommen sollte. Joab nutzt den Food-Monitor entsprechend während einer kurzen Unterbrechung seiner Backstage-Arbeit. Der Pegel ist eine praktische Schätzung frisch eingegangener Arbeit, keine Umsatzstatistik und keine Bestätigung, dass alles serviert ist.

**Live bleibt vorerst die dokumentierte Zeitfensterlogik.** Board und Food aktualisieren bei sichtbarer Seite alle 15 Sekunden. Alte Bestellkacheln dürfen weiterhin sichtbar sein, ohne den aktuellen Pegel hochzuhalten. Kein gesicherter Hintergrund- oder Sperrbildschirmbetrieb.

**Nur besprochene Idee:** Größere Cocktail-Bestellschübe sollen sofort hoch ausschlagen und länger nachwirken als kleine Bestellungen; neue Mengen kommen hinzu. Kein starres Multiplizieren von Stückzahl und Zubereitungsminuten, weil Arbeitsschritte gebündelt werden können. Philipps Einschätzung von etwa zwei bis drei Minuten je Cocktail ist eine betriebliche Orientierung, kein bereits verwendeter Rechenparameter. Es wurden weder Abklingkurve noch Personalstärke noch neue Schwellen festgelegt. Diese Idee nicht als eingebaut darstellen und nicht im Rahmen einer reinen Dokumentationspflege umsetzen.

## Food-Monitor: Anzeige und Berechnung getrennt halten

- Bestellkacheln: die fünf neuesten erfassten Snack-Bestellungen; mehrere Snacks derselben Bestellung stehen gemeinsam auf einer Kachel.
- Snack-Bestseller: bis zu fünf unterschiedliche Artikel, nach Stückzahl des Betriebsabends sortiert.
- Küchenpegel und Snack-Abendumsatz werden vor der Begrenzung der Anzeige berechnet. Auch Bestellungen außerhalb der fünf sichtbaren Kacheln zählen im jeweils relevanten Zeitraum.
- Ticket-Tailor-Hummus bleibt separat; keine Doppelzählung als SumUp-Umsatz oder frische Küchenbestellung.
- Philipp bestätigte am 17. November anhand des Live-Screenshots die funktionierende Anzeige: Popcorn von 19:38 Uhr war um 21:05 weiterhin als letzte Bestellung/Bestseller sichtbar, aber korrekt nicht mehr Teil der letzten zehn Minuten. Das ist eine Sichtprüfung dieses Falls, kein vollständiger Lasttest.

## QR Order & Pay / Web KDS: Recherche, keine Integration

Philipps Screenshots zeigen Tisch-/Platznamen (B1, Table 1), Mengen, die Bereiche „Zu erledigen“, „In Bearbeitung“, „Fertig“ und „Bestellung abschließen“. Diese Daten existieren im Web KDS; ihre Verfügbarkeit über unseren vorhandenen API-Zugang wurde nicht nachgewiesen. In den Developer Settings stehen getrennte Schlüssel mit den Bezeichnungen „SumUp JK Staff OS“ und „Order and Pay“. Der Name des zweiten Schlüssels belegt weder seinen Ersteller noch zusätzliche Berechtigungen. Keine Schlüsselwerte in diese Dokumentation aufnehmen.

Recherche vom 17. November:

- Die öffentliche Sales-API liefert bezahlte Verkäufe und den Kanal `ORDER_AND_PAY`; kein dokumentierter KDS-Bearbeitungsstatus wurde dort gefunden. Nicht als Beweis einer grundsätzlichen technischen Unmöglichkeit verstehen.
- Die separate SumUp-POS-Order-API v3 dokumentiert Partner-OAuth, Bestellungen, Standort und Zubereitungsdaten. Ob sie dieses QR-Order-&-Pay/Web-KDS-Produkt abdeckt, bleibt offen; der normale Merchant-Key ist dafür kein bestätigter Zugang.
- „Complete Order“ führt laut KDS-Hilfe zu „Ready“: fertig zur Ausgabe ist nicht zwingend bereits am Tisch serviert.
- Nicht abgeschlossene alte KDS-Einträge können trotz bereits erledigter Arbeit offen bleiben. Für Philipps Pausen-Signal ist deshalb eine einfache Schätzung wichtiger als eine zusätzliche, ungeprüfte Statusintegration.
- QR Order & Pay unterstützt unterschiedliche Menüs nach Tagen und Zeitfenstern. Es wurden weder Menüs noch KDS-Einstellungen noch Schlüssel geändert; keine Anfrage an SumUp versendet.

Bei erneutem Bedarf zuerst offiziell klären, ob ein ausschließlich lesender Zugriff auf QR-Order-&-Pay-Bestellungen, Tisch/Abholplatz und Bearbeitungsstatus oder passende Webhooks verfügbar ist. Keine Versuche am laufenden System im Rahmen dieser Dokumentationspflege.

Quellen der Recherche:
- https://developer.sumup.com/api/sales/list/
- https://tillersystems-v3.readme.io/reference/migrating-from-order-v2
- https://help.sumup.com/en-GB/articles/5tmYbBkiipnwwMVNi2JT5s-article-exploring-my-sumup-kds-screen-and-settings
- https://help.sumup.com/en-GB/articles/5DMyYhDtk3r23QizapYDHi-article-configure-the-menu-for-my-qr-order-and-pay


## Dienstplan November – Aktualisierung 17.11.2026

- Anitas Monatsplan ab 18.11. übernommen; Namen: Hamad, Adri (Adrian), Adriano, Saven (Savus), Chelly, Joab und Laura. Interne Eventtitel werden nicht übernommen. Farben und Stationskacheln bleiben unverändert.
- 18./25.: Bar Hamad + Adri, Backstage Joab, Service Adriano, Door Saven.
- 19.: Bar inkl. Backstage Joab + Adri, Service Laura. Bereits erfasster Door-Einsatz Ana bleibt bestehen.
- 20.: Bar Hamad + Adri, Service Adriano; Joab Backstage vorläufig, da im Bild blass markiert (Interpretation, noch zu bestätigen).
- 21./27./28.: Bar Hamad + Adri, Backstage Joab, Service Adriano.
- 22.: Bar Chelly + Adri, Backstage Joab, Service Adriano, Door Saven.
- 26.: Hamad + Adri bestätigt, Aufgabenverteilung noch offen (ggf. auch Service/Backstage); Joab Backstage ausdrücklich noch offen. Keine feste Stationszuordnung der beiden erfinden.
- Vergangene gespeicherte Schichten bleiben abrufbar, Woche/Monat startet beim aktuellen Betriebsdatum. Vor dem 18.11. wurden keine historischen Einsätze aus dem Foto ergänzt. Dienstplan ist Planung, kein Anwesenheitsnachweis.
- Noch keine Admin-App zum Bearbeiten; Datenquelle bleibt `data/dienstplan.json` und Veröffentlichung per Deployment.


### Ergänzung Tür und offene Einsätze

- Schreibweise auf ausdrückliche Korrektur: **Ana**. Door am 19., 20., 21., 26., 27. und 28. November. Saven bleibt am 18., 22. und 25. November.
- Joabs vorläufige/offene Einsätze am 20. und 26. tragen `status: "tentative"`: Stationskarte mit 72 % Deckkraft und gestrichelter Kontur; Beschriftung bleibt ausdrücklich vorläufig/offen. Keine Unschärfe.
- Hamad und Adri am 26. sind fest eingeplant und bleiben voll sichtbar; nur ihre Aufgabenverteilung ist offen.


## Format-Performance (17.11.2026)

Aktueller Stand: Ein gemeinsames Tool **Jam & NYJB**, mit internen Format-Pillen. Die untere Staff-OS-Navigation bleibt unverändert. Jam erhält auf ausdrücklichen neuen Wunsch ein gedecktes Grau-Blau, NYJB Rosé; weiße Original-Logos direkt auf der Farbfläche. Kein umfassendes Ranking, nur ein kleiner Vergleich unten mit solidem gelbem Blitz.

Ansichten: Monat (Durchschnitt abgeschlossener Abende), letzter Abend im gewählten Monat, nächster kommender Abend. Kennzahlen: gebuchte Gäste, Included Drinks, SumUp-Umsatz und Umsatz pro gebuchtem Gast. Bezahlte Online-Pakete wurden aus der Oberfläche entfernt. Fehlende Daten bleiben „–“.

Ticketmix zählt gültige issued tickets mit den bestehenden Kategorien und Paketgrößen: Club, Club Plus, Premium, VIP, Worldstar VIP, Weitere Tickets. Gruppenpaket für drei = drei Gäste. VIP-Gäste sind in allen Gesamtzahlen enthalten; VIP-Pakete werden zusätzlich als gebuchte Tische pro Datum gezeigt, ohne Gäste doppelt zu zählen. Unbekannte Paketgrößen sperren den Mix. Monatsmix ist eine klar beschriftete Summe, Hauptkennzahlen bleiben Durchschnitte.

Schmale abgerundete Balken zeigen den Mix und kommende Abende. Dunkler Abschnitt = neu gebuchte Gäste in den letzten **7 Tagen**, mit Vergleich zu den 7 Tagen davor. Der Included-Drinks-Kreis zeigt gebuchte Drinks relativ zur Gästezahl, keine eingelösten Getränke. Unten wird das letzte eindeutige abgeschlossene Mittwoch-/Donnerstag-Paar im gewählten Monat nach Gästen, Drinks und SumUp verglichen. Keine Anwesenheitsbehauptung; fehlende Daten niemals null. API und Zugriffsrechte unverändert, zusätzliche aggregierte Mix-/Tischfelder; keine neue Datenbank.

Tests ergänzen VIP-/Gruppen-/Add-on-/Deduplizierungsregeln und vollständige, eindeutige Wochenpaare.

### Technische Grundlage und Historie des ersetzten Battles

Die folgenden Battle-Angaben dokumentieren den vorherigen Aufbau; sie beschreiben keine weiterhin sichtbare Vergleichsoberfläche.

- Tools enthält **Jam vs. NYJB** (`components/staff/format-battle.tsx`, eigenes CSS-Modul). Vorhandene Farben und Navigation bleiben erhalten. Daten werden erst beim Öffnen geladen; Aktualisierung alle fünf Minuten bei sichtbarer Seite, gemeinsamer Ticket-Tailor-Loader und Fehlerhinweis mit letztem Stand. Demo nutzt ausdrücklich gekennzeichnete Beispieldaten.
- Geschützte Read-only-Route `/api/staff/battle?month=YYYY-MM`, gleicher Teamzugang, private/no-store. Sechs auswählbare Monate. Serverdateien `lib/staff/battle.ts` und `battle-math.ts`; keine neue Datenbank, keine Schreibzugriffe auf SumUp/Ticket Tailor. Antwort enthält nur aggregierte Eventdaten, keine Gäste-/Käufernamen oder Zahlungsreferenzen.
- **Monatsranking:** reguläre Mittwoch-Jams (Name Jazz Jam Session) und Donnerstag-New York Jazz Bar/NYJB. Sondertermine wie Friday Edition ausgeschlossen. Rangfolge nach bezahlten Online-Ticketpaketen **durchschnittlich pro abgeschlossenem Abend**, nicht Monatssumme. Bei Gleichstand keine künstliche Platzierung; wenn einem Format Abende fehlen, bleibt Ranking offen.
- **Bezahlte Online-Pakete:** gültige issued tickets werden über die exakten `line_items.fulfilments.reference_id` ihrer abgeschlossenen Bestellung zugeordnet. Ticketposition muss `value > 0` haben; abgewickelte Online-Zahlungen minus Erstattungen müssen positiv sein (`transactions`, Stripe/PayPal/Square). Gratis, offline, pending, cancelled, voided und vollständig erstattete Bestellungen zählen nicht. Fehlende Zahlungs-/Fulfilmentfelder sperren die Rangwertung statt null zu behaupten. Keine Zuordnung über Betrag, Namen oder Zeit.
- Gäste und gebuchte Included Drinks bleiben wie bestehende Anzeige aus gültigen Ticketpaketen, inkl. bestehender Package-/Entitlement-Regeln. Ein Paket für vier = ein Ticketpaket, vier Gäste. Keine Aussage über tatsächliche Anwesenheit oder eingelöste Drinks. Unbekannte Paketgrößen sperren den jeweiligen Vergleich.
- SumUp liefert unabhängig von den Artikelbestsellern erfolgreiche EUR-PAYMENT-Umsätze je Betriebsabend (03:00 Berlin). Eigene Rangefunktion `readBattleRevenue`, bestehende Live-/14-Tage-Ansichten unverändert. Fehlende Quelle oder mehrere Events am gleichen Datum = kein zuordenbarer Betrag („–“). Pro Gast = gesamte SumUp-Umsätze geteilt durch gebuchte Gäste.
- **Letztes Duell:** letztes vollständiges, abgeschlossenes Mi/Do-Paar im gewählten Monat. **Nächstes Duell:** erstes kommendes vollständiges Mi/Do-Paar in den nächsten sechs Wochen; ausdrücklich Buchungsstand ohne Umsatzwertung. „Duell für Duell“ zeigt vollständige Wochenpaare im Monatsranking.
- **Aufsteiger der Woche:** kommende Events der nächsten 42 Tage; neue aktuell gültige Gäste nach Bestellzeit in den letzten 7 × 24 Stunden vs. den 7 × 24 Stunden davor. Mindestens drei neue Gäste, positiver Mehrzuwachs, Top 3 nach Differenz (dann jüngster Zuwachs). Neue Eventanlage innerhalb 14 Tagen wird als „Neu angelegt“ markiert; nicht mit Verkaufsstart gleichsetzen. Alle Formate, nicht nur Jam/NYJB.
- Reale API-Stichprobe vor Veröffentlichung: 18.11. = 24 bezahlte Online-Pakete, 57 Gäste, 17 Included Drinks; 19.11. = 18 Pakete, 40 Gäste, 6 Included Drinks. Zeitpunktgebundene Stichprobe, keine festen UI-Zahlen. Keine personenbezogenen Beispieldaten im Repository.
- Tests: `tests/staff-battle.test.mjs`, mit `npm run test:staff` gemeinsam mit SumUp-Tests. Prüfen Zuordnung, Paket-/Gästeumrechnung, Gratis/Offline/Pending/Refunds, Deduplizierung, unvollständige Daten, faire Durchschnitte und Aufsteiger.
- Ticketkäufe-Reset bereits live: „Alle Tage anzeigen“ mit Undo-Pfeil, setzt Tagesfilter zurück; „Alle 7 Tage“ ohne Auswahl bleibt reine Zustandsanzeige.
- API-Schema geprüft anhand offizieller Dokumentation https://developers.tickettailor.com/docs/api/new-order-webhook/ und realer, ausschließlich lesender Antwort. Tatsächliche Orders-Antwort liefert `transactions` und `line_items.fulfilments` (keine Annahme eines alten `payment_method`-Objekts).


### Aktuelles Performance-Branding

Original-SVGs aus `jazzkellerffm/jkos-public`, unverändert unter `public/branding/`. Bestehende Staff-OS-Variablen, Typografie, Rundungen und `service-switch` bleiben maßgeblich. Umschalter erben Poly Sans; Überschriften/Zahlen verwenden `--staff-display`. Jam: Grau-Blau #e5ebef / #c6d4dd / #91a9b9, dunkler Akzent #526f83, Logofläche #526b79. NYJB: bestehendes Rosé #f4e3e3, Balken #ebcbc4 → #d6a39a, dunkler Abschnitt #b57c73, Logofläche #956860 für lesbares Weiß. Die neue Grau-Blau-Freigabe ersetzt die frühere Ablehnung des ungewünschten Blaugrüns. Keine Ockerbrauntöne. Kompakte Köpfe, schmale Vergleichsbalken; keine Änderung an der Navbar. Technische Dateinamen und API-Pfad bleiben kompatibel.


### Typografischer Feinschliff · 17.11.2026

Poly Sans Bulky (vorhandenes `--font-poly`, Gewicht 700) für Ticketmix-Zahlen, Vergleichssatz, Vergleichswerte, Ringzahl und kompakte kommende Abendzahlen/-daten. Gustavo (`--staff-display`) bleibt bei großen Hauptkennzahlen und Überschriften. Keine neuen Fonts. „Buchungen in Bewegung“ erhält 16 px Abstand zum Erklärungstext und 24 px bis zur Liste; Zeilen bekommen mehr vertikale Luft. Große eingefärbte Gäste- und Bewegungsflächen entfallen: neutrale App-Fläche, Farbakzente in Logos und Balken. Alle Statistikabschnitte sind ohne zusätzliche innere Seiteneinrückung auf einer gemeinsamen Kante ausgerichtet; äußerer Kartenabstand bleibt als Lesegutter erhalten. „Auf Null“ betrifft die Einrückung, niemals Datenwerte. Navbar, Zählregeln und APIs unverändert.


### Historische Umsätze und NYJB-Farbe · 18.11.2026

NYJB wechselt auf gedecktes Pflaumengrau (#eeebf0 / #d5cbd9 / #a99ab2, dunkel #786580, Logokopf #68596f); Jam bleibt Grau-Blau. Gleicher Aufbau und Umschalter. Doppelte Abschnittslinien bei Pro-Gast/Mix und VIP/Bewegung entfernt.

Historische SumUp-Daten waren bereits vorgesehen, aktuell im Nutzer-Screenshot jedoch nicht verfügbar; konkrete Live-Ursache noch nicht bestätigt. Monatsabfrage nun in lückenlosen, halb offenen 7-Tage-Fenstern statt einem langen Verlauf; Fehler verwerfen weiterhin den gesamten Betrag. Zugangswerte werden wie in der funktionierenden Barabende-Route getrimmt. Server protokolliert Ausfallgrund ohne Zahlungsdaten. Oberfläche unterscheidet nicht ladbare Quelle von nicht zuordenbarem Abend, fehlende Werte bleiben Striche. Bei komplett fehlenden Chartwerten kompakter Hinweis statt leerer Säulenfläche. Tests prüfen Fenstergrenze, Tageswechsel und Teilfehler. Keine Behauptung, reale historische Umsätze seien bereits verifiziert.


### Originalmotive im Performance-Kopf · 18.11.2026

Auf Nutzerwunsch größere plakative Bildköpfe (16:10 plus kompakte Performance-Zeile) statt kleiner Logozelle. Jam verwendet unverändert `/JKOS/EXPERIENCE_ASSETS/jam/artwork/jamsession-wide.png`, NYJB `/JKOS/REUSABLE_ARTWORK/nyjb-classic-4x3.jpg`, lokal unter `public/branding/*-performance.*`. Eingebettete Originalschrift/Logos bleiben sichtbar; kein doppeltes Titel-Overlay. Responsive CSS-Ausschnitte mit motivspezifischem Fokus. NYJB-Pflaumengrau ausdrücklich bestätigt; Diagramme, Navigation, Datenlogik unverändert. Alternative bei späterer Ablehnung: gleich großer Farbkopf mit weißem Original-SVG, nicht zurück zur kleinen Zelle.

### Eventfarben, reine Bildköpfe und VIP-Größen · 18.11.2026

Performance-Farbstreifen vollständig entfernt, große Gustavo-Titel oberhalb der reinen 3:2-Bildfläche. Jam: Lavendel (#eee9f5 / #d7cbea / #aa92ca), Violett #66518e; NYJB: warmes Pflaumenlila (#eeebf0 / #d5cbd9 / #b399ab), dunkel #805d72. Interne aktive Umschalter und Hauptschrift verwenden die Eventfamilie; globale Navbar bleibt unverändert. Vergleichszeilen behalten unabhängig von der Auswahl ihre festen, beschrifteten Formatfarben. Kompaktere Statistikabstände bei unverändertem Seitenraster.

VIP-Abende zeigen nun je Datum Anzahl und Größe der gültigen Pakete, z.B. 2 × VIP für 2; Worldstar VIP separat, Tische und VIP-Gäste insgesamt ergänzend. Gruppierung direkt aus vorhandener Ticketkategorie und packageSize, keine neuen Annahmen oder Doppelzählung. Unbekannte Größen bleiben ausdrücklich unbekannt. Optionales zusätzliches vipPackages-Feld für kompatible API-Antworten. Test deckt Größen 2/3/4, getrennte Kategorien, Deduplizierung und ungültige Tickets ab.

### Einheitliche Schriftfarbe und Buchungslisten · 18.11.2026
- Pro Event ein gemeinsamer dunkler Textton (`--paper`), auch für große Gästezahlen und Titel; Akzentfarben bleiben für Balken und aktive Schalter erhalten.
- „Buchungen in Bewegung“ folgt der Ticket-Tailor-Gästeliste: Wochentag und Datum, Eventname links, Gästezahl und neue Gäste rechts. Dünne 9-px-Balken bleiben erhalten, dunkler Abschnitt zeigt weiterhin die letzten sieben Tage (nicht 24 Stunden). Der vorherige Sieben-Tage-Zeitraum steht unter dem Balken. Keine zusätzlichen Trennlinien zwischen den Abenden.

### Vollständige SumUp-Paginierung · 18.11.2026

Bestätigte Code-Ursache für unvollständige historische Abendumsätze: SumUp liefert `links[].href` üblicherweise als reine Query-Zeichenfolge. Die bisherige URL-Auswertung verlor dabei die Query und beendete den Abruf nach der ersten Seite. Dadurch konnten Teilbeträge oder scheinbare Nullumsätze in Jam & NYJB erscheinen. Der gemeinsame History-Reader verarbeitet nun reine Queries, `?`-Queries und absolute/relative URL-Links. Ungültige oder wiederholte Cursor sowie Fehler auf Folgeseiten verwerfen den Abruf statt unvollständige Summen auszugeben. Zahlungs-Deduplizierung und Betriebsabendgrenze 03:00 Europe/Berlin bleiben erhalten.

Regressionstests prüfen drei Linkformate, Mehrseitensumme, Deduplizierung, Zuordnung nach Mitternacht und Folgeseitenfehler. 31 Staff-Tests und Produktionsbuild erfolgreich. Reale korrigierte Beträge für 12.11., 21.10. und 17.09. sind noch nicht unabhängig mit SumUp abgeglichen; keine verifizierten Ersatzwerte behaupten. Offizielle Referenz: https://developer.sumup.com/api/transactions/list/ . Keine Designänderung.

### Abgesagte Formatabende · 18.11.2026

Jam & NYJB trennt Absagen bereits vor Ticket-/Umsatzzuordnung von aktiven Events. Eindeutige Wörter im Ticket-Tailor-Status oder `unavailable_status`: cancelled, canceled, abgesagt, ausgefallen (Großschreibung egal). Sold out, close_sales, sales_closed und 0 € sind ausdrücklich keine Absageindikatoren. Absagen fehlen in Durchschnitten, Diagrammen, Ticketmix, VIP-Auswertung, kommenden Abenden und Wochenpaarvergleichen; der Monatsbereich zeigt separat Anzahl und Daten abgesagter Abende je Format.

Reale Ticket-Tailor-Prüfung: Jam 02.09.2026 (`ev_8956423`, „Cancelled – sorry“) und 21.10.2026 (`ev_9116869`, „CANCELLED“). NYJB 03.09.2026 (`ev_8985314`) hat nur close_sales ohne Absagetext; exakte Event-ID-/Datum-Ausnahme aufgrund Philipps ausdrücklicher Bestätigung. Keine pauschalen Ausschlüsse weiterer September-/Oktober-Termine. Ticket Tailor selbst bleibt unverändert. Die dokumentierte NYJB-Absage 25.06. mit „Cancelled – worldcup“ wird ebenfalls automatisch erkannt, wenn der Monat angezeigt wird. Unklare Texte wie „World Cup 1st Game“ werden nicht als Absage interpretiert.

### Bestätigte NYJB-Absage 11.06.2026

Philipp hat den Ausfall am 11.06.2026 ausdrücklich bestätigt. `ev_8170032` mit Datum 2026-06-11 ist nun als genaue Ausnahme ausgeschlossen und zählt separat als Absage. Der Ticket-Tailor-Hinweis „World Cup 1st Game“ allein bleibt für andere Events kein automatischer Absageindikator. Diese Bestätigung ersetzt die zuvor dokumentierte Unklarheit für diesen Termin.


## Service CSV · 18.11.2026
Eigenexport über geschützten GET /api/staff/service/csv?event=ev_…; keine dokumentierte fertige CSV-API gefunden. Frische Events/Orders/Issued Tickets, alle Ergebnisseiten, kein Cache. Eine Zeile je gültigem Paket, Personenlogik aus entitlements; manuelle Tickets ohne Bestellung zählen mit. Vorbestellungen über Buchungs-ID nur einmal ausgegeben; die aktuelle Spaltenauswahl steht unten unter „CSV für Anita“. UTF-8-BOM, Semikolon, CRLF, CSV-Escaping und Formelschutz. Bei fehlenden Orders, unbekannten Paketgrößen, mehrdeutiger Add-on-Zuordnung, Vorbestellungen ohne gültiges Ticket oder ungeklärter Erstattung mit Add-ons wird der Export vollständig abgebrochen. Kein stiller Teil-Export. Keine Änderung der bisherigen Service-Gästelistenlogik.
Live-Datenabgleich über TT: Jam 18.11. ev_9116873: 21 Bestellungen, 25 gültige Pakete, 59 Gäste, 1 Hummus Plate. Korrektur: Die ursprüngliche separate Kontrollrechnung (55) übersah zwei Club-Crémant-for-2-Pakete. Der CSV-Exporter selbst verwendet packageSize und zählte bereits korrekt 59. Gegen Original-TT-Doorlist export_1795019680_doorlist_91168730000040516727.csv alle 25 Ticketcodes, Ticketbeschreibungen und Buchungsnummern exakt abgeglichen; keine fehlenden Tickets. Beide API-Listen endeten mit next=null. Synthetische Tests: mehrere Seiten, API-Fehler, Teilstornierung, manuelle Tickets, mehrere Ticketarten, einmalige Add-ons, unbekannte Pakete, fehlende Orders und Dubletten. Der Browserdownload in der angemeldeten Produktion wurde nicht getestet. Service aktualisiert mit bestehendem TicketLoader, Fehler bleiben sichtbar.

## Historischer Diagnoseversuch · durch v2-Korrektur ersetzt
Screenshot zeigt fehlende Hummus Plate bei or_85424331, obwohl vollständige TT-Bestelldaten 1 × Mediterranean Hummus Plate enthalten. Bestehende Transformation funktioniert mit diesen Daten; genaue Abweichung der Produktionsantwort nicht nachgewiesen. Service liest jetzt zusätzlich jede zu gültigen Tickets gehörende Bestellung direkt /orders/:id (max. vier parallel, no-store). Fehlende/fehlerhafte Details brechen den Abruf ab, statt leere Vorbestellungen zu behaupten. event_id und event_summary.event_id unterstützt. Regressionstest: Listenantwort ohne Add-on, Detail mit Hummus; einmal je Buchung trotz zwei Tickets, fremder Event ausgeschlossen, Detailfehler verworfen. Dieser Zwischenstand ist durch die folgende v2-Korrektur ersetzt; keine vollständigen redundanten Detailabrufe mehr einbauen.

## Service-Produkte · API-Version korrigiert 18.11.2026
Die vorherige Nachprüfung verwendete MCP-Bestelldaten im v2-Format, während die App /v1/orders abrief. Die Testdaten entsprachen damit nicht dem angefragten API-Vertrag. v2 enthält event_summary je Zeile und unterstützt Multi-Event-Checkouts; v1 ist dafür nicht gleichwertig. Service & Door lädt jetzt ausdrücklich /v2/orders, ebenso der CSV-Export. Issued Tickets und Events bleiben v1. Nur in der vollständigen Liste fehlende Orders werden einzeln via /v2/orders/:id nachgeladen; keine 21 redundanten Detailabrufe bei 21 bereits vorhandenen Orders. Mehrdeutige Produktzuordnung bricht ab, statt Produkte still zu verschlucken. Vorbestellungen bleiben einmal je Buchungs-ID, Inklusivleistungen getrennt.
Offizielle Referenzen: https://developers.tickettailor.com/docs/api/get-all-orders-v-2/ und https://developers.tickettailor.com/docs/api/get-order-by-id-v-2/ . Tests prüfen nun ausdrücklich die URL-Version, fehlende Orders, Fehler und mehrdeutige Produkte. 40 Tests und Produktionsbuild erfolgreich. Abgleich gespeicherter echter TT-Daten für 18.11.: 21 Buchungen, 59 Gäste, 1 Hummus-Platte in or_85424331. Philipp hat die funktionierende Produktionsanzeige anschließend ausdrücklich bestätigt („jetzt hat’s funktioniert“). Dies bestätigt Service & Door; der CSV-Browserdownload wurde nicht separat durch den Agenten getestet. Temporäre Produktdiagnostik wieder entfernt; Fehlerstatus wird ohne Namen/Schlüssel serverseitig protokolliert.

## CSV für Anita · vereinfachte Spalten 18.11.2026
Export enthält nur Datum, Veranstaltung, Buchungsname, Ticketkategorie, Personenzahl und Vorbestellungen der Buchung. Keine IDs, Abrufzeit, separate Gastnamen oder Paketanzahl. Bei manuell ausgestellten Tickets ohne Käuferdaten dient der Ticketname als Buchungsname. Sortierung: Club, Club Plus, Premium, VIP, Worldstar VIP, danach weitere Kategorien; innerhalb der Kategorie alphabetisch nach Buchungsname. Eine Zeile je gültigem Paket bleibt erhalten, Personen werden nicht zusammengelegt oder verloren. Add-ons erscheinen nach Sortierung nur auf der ersten Zeile der Buchung. 41 Tests erfolgreich; echter gespeicherter 18.11.-Datensatz weiterhin 25 Zeilen, 59 Gäste und einmal Hummus.


### Bestätigter Abschluss und Farben · 18.11.2026
- Produktanzeige von Philipp live bestätigt. Hummus ist ein gekauftes Produkt/Add-on, kein aus einem Ticketnamen abgeleitetes Getränk.
- App-Pills: Speisen/Hummus Salbei-Mint `#dcefe4`, Text `#244c39`; Wein und inkludierte Getränke Rosé `#f5dce2`, Text `#652c41`. Inklusivleistungen bleiben ausdrücklich so beschriftet und getrennt von bezahlten Vorbestellungen.
- CSV für Anita: 41 Tests und Produktionsbuild bestanden; gespeicherter realer Abgleich 18.11.: 25 gültige Paketzeilen, 21 Buchungen, 59 Gäste, genau 1 Hummus Plate. Keine personenbezogenen Beispieldaten in die Dokumentation übernehmen.
- „Kommende Abende“ ersetzt „Buchungen in Bewegung“. „Abgesagte Abende“ und die zugehörige Zahl verwenden Poly Sans Bulky.


### Barpegel und Inklusivleistungen · 18.11.2026
Auf Philipps Wunsch verwenden die Barpegel-Statuswörter (Ruhig, Zieht an, Viel los und fehlende Daten) Poly Sans Bulky. Service-Inklusivleistungen, insbesondere VIP-Crémant, sind wieder hellgrau (#eeefed, Schrift #424944). Bezahlte Wein-/Flaschen-Add-ons bleiben Rosé, Speisen Salbei-Mint. Diese Farbkorrektur ersetzt die vorherige Rosé-Regel für inkludierte Getränke.

### Service-Pills und Namen · 18.11.2026
Pills erhalten 8 px Abstand innerhalb und zwischen unmittelbar benachbarten Produkt-/Inklusivgruppen; leere Gruppen werden nicht gerendert. Buchungsnamen werden ausschließlich zur Anzeige in Gästeliste und Vorbestellungen normalisiert: reine Groß-/Kleinschreibungs-Wörter in normale Anfangsgroßschreibung, gemischte Schreibweisen bleiben erhalten. Bindestriche, Apostrophe und Umlaute unterstützt. Originaldaten, Buchungs-IDs und CSV bleiben unverändert. Produktionsbuild und gezielte Namensprüfungen bestanden.

### Erster Praxistest und vorgemerkte Ideen · 18.11.2026
Philipp bestätigt im laufenden Betrieb: SumUp und Included Drinks laufen gut. Jetzt ausschließlich Snack-Bestseller-Überschrift und Listentexte auf Poly Sans Bulky angepasst; keine Monitor- oder Datenlogik geändert.
Für später, ausdrücklich NICHT umgesetzt: Countdown bis Einlass/Show mit Gästezahl und wenigen Zusatzinfos (Platzierung noch offen); optional Included-Cocktails/Mocktails als andersfarbige Kacheln im Stream letzter Getränkebestellungen. Wein/Bier für diese Idee ausnehmen. Motivation: Pausen meist erst nach erstem Gästeschwung; bestehendes Verhalten zunächst im echten Betrieb beobachten. Dies ist keine Änderung der bestehenden Barpegel-Formel oder Quellen.


### Bestseller: freie Zahlungen (18.11.2026)

Die Rangliste berücksichtigt nur zugeordnete Katalog- bzw. Kategorieartikel mit eindeutiger Menge. Freie Positionen (CUSTOM, etwa Custom amount, Drinks oder Bier ohne Artikelzuordnung) bleiben im Umsatz und Zahlungsstream, werden aber aus der Rangliste ausgeschlossen und blockieren sie nicht. Gemischte Verkäufe behalten ihre zugeordneten Artikel. Ein kompakter Hinweis erklärt ausgeschlossene freie Zahlungen. Echte fehlende Artikelmengen und nicht identifizierbare Abruflücken bleiben weiterhin als unvollständig markiert. Keine Änderung an Barpegel, Food-Berechnung oder Umsatzlogik.

### 18.11.2026 — Freie Zahlungen und Pegel
- Explizite CUSTOM-Positionen (auch beliebige Namen wie Bier) bleiben im Zahlungsstream/Umsatz, erzeugen jedoch keinen geschätzten Artikelaufwand und keinen Fehler wegen fehlender Menge/Kategorie.
- Barpegel behandelt diese Positionen wie die Bestseller separat; Küchenpegel prüft nur Produktpositionen, nicht CUSTOM/FEE/DEPOSIT/GIFT_CARD oder Nullmengen.
- Wirklich fehlende Katalogdaten und Abruffehler bleiben als unvollständig erkennbar.
- Den dauerhaften Hinweis „Positionen ohne Kategorie sind ausgenommen“ bei Snack-Bestsellern entfernt.
- 45 Staff-Tests und Produktionsbuild erfolgreich, einschließlich gemischter Verkäufe, freier Beträge, fehlender Katalogdaten und fehlgeschlagener Zahlungen.

### 18.11.2026 — Live-Umsatz für Jam und NYJB
- Beide Formate zeigen im Modus „Heute Abend“ den laufenden SumUp-Abendumsatz und Umsatz pro gebuchtem Gast, als live gekennzeichnet.
- Der Abruf endet jetzt beim aktuellen Zeitpunkt statt am Beginn des Betriebsabends. Zukünftige Termine erhalten weiterhin keinen Umsatz; bei mehreren Events am gleichen Datum bleibt die Zuordnung gesperrt.
- Nach Mitternacht bleibt der Umsatz bis 03:00 Europe/Berlin beim vorherigen Betriebsdatum. Erst danach fließt der Abend in Monatsdurchschnitt und abgeschlossene Wochenvergleiche ein.
- Geöffnetes Modul: Aktualisierung und Servercache 60 Sekunden. Stand und Abruffehler bleiben sichtbar.
- Integrationstest deckt Jam, NYJB, zukünftige Termine, nach Mitternacht und 03:00-Wechsel ab. 46 Staff-Tests sowie Produktionsbuild bestanden.
- Idee, noch nicht umgesetzt: Cocktailvergleich mit verkaufter Menge, Menge pro gebuchtem Gast, tatsächlichem Cocktailumsatz und Umsatzanteil. Eingelöste Included Drinks separat ausweisen; gebuchte Ansprüche sind keine konsumierten Cocktails. Keine Umsatzschätzung aus Gesamtbons.


### 18.11.2026 — iPad quer und Desktop
- Ab 1024 CSS-Pixeln: bis 1320 Pixel breite Arbeitsfläche, zwei Spalten für Baraktivität/Barpegel, Zahlungen/Included-Drinks und Abendhistorie/Bestseller.
- Gästeliste, Food, Service und geöffnete Tools behalten die volle Breite. Cocktailkacheln im schmaleren Barpegel stehen in zwei Spalten.
- DOM-/Lesereihenfolge, mobile Styles unter 1024 Pixeln, Navigation und Datenlogik unverändert. Kein separater Ansichtsregler.
- Validierung: Produktionsbuild bestanden; bestehendes CSS bytegleich erhalten und neue Regeln ausschließlich ab 1024 Pixeln. Lokaler visueller Browsertest durch gesperrten Chromium-Start nicht möglich.


### 19.11.2026 — Mobile-first, kleine Anpassungen für iPad quer
- Bestehende Zweispaltenansicht ab 1024 Pixeln bleibt erhalten; keine separate Desktop-Version.
- Abendumsatz und Included Drinks nutzen auf breiten Displays horizontale Anordnung mit dem Wert rechts, statt unnötig hoher Karten.
- Food zeigt Küchenpegel/Umsatz/Bestellungen links und Snack-Bestseller rechts. Nur zwei Präsentationswrapper ergänzt; unter 1024 Pixeln mit display:contents layoutneutral.
- Veranstaltungsauswahl in Service & Door maximal 600 Pixel breit.
- Datenabrufe, Berechnungen, Interaktionen, DOM-Lesereihenfolge und mobile CSS-Regeln unverändert.
- Validierung: Produktionsbuild und git diff --check erfolgreich; bestehendes CSS unverändert, Food-Komponente nach Entfernen der zwei Wrapper bytegleich. Visueller Gerätetest steht aus (lokaler Browserstart blockiert).

### 19.11.2026 — Vergleichslabels in PolySans Bulky
- Im gemeinsamen Jam/NYJB-Vergleich sind Gebuchte Gäste, Gebuchte Included Drinks und SumUp-Abendumsatz jetzt in PolySans Bulky (700) gesetzt. Gilt für beide Formatansichten; keine Datenänderung.
- Vorschlag, noch nicht umgesetzt: laufenden Betriebsabend im Barumsatz-Vergleich als Live-Balken bis zum Abschluss um 03:00 Uhr anzeigen.

### 19.11.2026 — Live-Balken und einheitliche Wochenwahl
- Venue Performance: Aktuell / +1 Wo. / +2 Wo. / +3 Wo., identisch zur Buchungsvorschau; Wochenberechnung unverändert.
- Barumsatz im Vergleich ergänzt den laufenden Betriebsabend, sobald Zahlungen vorhanden sind. Live-Label und dezentes Pulsieren; reduced-motion wird respektiert.
- Aktueller Abend wird separat im Minutenabstand geladen, abgeschlossene Historie weiterhin zehn Minuten gecacht. Erfolgreiche EUR-Zahlungen, gleiche bestehende Umsatzlogik, keine Artikeldetailabfragen.
- Um 03:00 Europe/Berlin wechselt der Cache-Schlüssel: vorheriger Abend abgeschlossen, neue Zahlungen beim neuen Betriebsdatum. Anzeige beim nächsten Minutenabruf aktualisiert.
- Bei Abruffehlern bleibt der letzte Stand mit Fehlermeldung; Live-Animation ausgesetzt. Test für Mitternacht, 03:00-Wechsel, Bereichsgrenzen und erfolglose Zahlungen ergänzt.

### 19.11.2026 — Buchungsvorlauf
- Neue Grafik unter Käufe nach Uhrzeit: Wie früh buchen unsere Gäste? Alle / Jam / NYJB, fünf Zeiträume (0, 1–3, 4–7, 8–14, mehr als 14 Tage).
- Grundlage: abgeschlossene, nicht abgesagte Abende im laufenden Betriebsmonat. Berlin-Kalendertage zwischen Kaufdatum der Bestellung und Eventdatum; gültige ausgegebene Tickets über order_id zugeordnet und nach Paketgröße gewichtet. Keine Add-ons oder ungültigen Tickets, Ticket-IDs dedupliziert.
- Prozentanteile beziehen sich auf zuordenbare Gäste. Fehlendes Kaufdatum und unbekannte Paketgrößen werden separat ausgewiesen; keine Schätzung aus Ausstellungsdaten.
- Eigener authentifizierter Endpunkt, Abruf erst bei geöffnetem Venue Performance, 15-Minuten-Cache mit Betriebsdatum als Schlüssel. API-Fehler geben keine Teilgrafik aus. Bestehende Datenlogik bleibt unverändert.
- 48 Staff-Tests und Produktionsbuild erfolgreich; realer Geräte-/Datenabgleich noch ausstehend.

### 19.11.2026 — Weekend im Buchungsvorlauf
- Hauptauswahl Alle / Jam / NYJB / Weekend; Weekend mit Fr + Sa / Freitag / Samstag.
- Zuordnung nach Veranstaltungsdatum (Freitag und Samstag), unabhängig vom Eventnamen. Sonntag nur unter Alle. Bestehende Gültigkeits-, Absage- und Paketlogik unverändert.
- Keine zusätzlichen API-Abfragen: vorhandene Daten werden gleichzeitig in die drei neuen Gruppen aggregiert.
- Test prüft kombinierte und getrennte Gästezahlen, Sonntag und abgesagte Freitage.

### 19.11.2026 — Kompakte Weekend-Auswahl
- Im Buchungsvorlauf ersetzt ein natives Auswahlfeld (Freitag + Samstag / Freitag / Samstag) die zweite Pillenleiste. Mehr Abstand zur Gäste-/Abendanzahl. Hauptauswahl, Balken und Berechnungen unverändert.

### Frühbuchungsanzeige: Laden (19.11.2026)

Der Öffnungszustand von Venue Performance wird auch vor Eintreffen des Ticket-Feeds erfasst. So startet der separate Frühbuchungsabruf auch beim frühzeitigen Öffnen. Nach 45 Sekunden ohne vollständige Antwort erscheint „Erneut laden“ statt eines endlosen Ladebalkens; Schließen und Unmount brechen laufende Anfragen sauber ab. Datenberechnung und Filter bleiben unverändert.

### Service & Door: mobile Breiten (19.11.2026)

Service-Panel, Veranstaltungsauswahl und flexible Buchungsinhalte bleiben auf die verfügbare Breite begrenzt. Lange Namen und Bezeichnungen können umbrechen. Das native Veranstaltungsfeld hat mindestens 16px Schriftgröße, um den automatischen Fokus-Zoom auf iOS zu vermeiden. Keine Änderungen an Datenlogik oder Tablet-Breakpoints. Direkte iPhone-Safari-Prüfung steht aus.

### Service-Navigation auf iPhone (Nachbesserung 19.11.2026)

Die Breitenbegrenzung allein hat den gemeldeten Zoom-Effekt nicht behoben. Beim Service-Klick wird nun der native Anker-Sprung unterdrückt; der Hash wird per History gesetzt und der Bereich ausschließlich per Scrollkoordinate angesteuert. Kein scrollIntoView auf dem gesamten aufklappenden Bereich. Nachladen wird weiter per ResizeObserver berücksichtigt. Pinch-Zoom bleibt erlaubt; Safari-Gerätebestätigung steht aus.

### Aktueller Layoutstand: Rücknahme der iPad-Anpassung (19.11.2026)

Auf Wunsch von Philipp ist die Darstellung wieder auf dem Stand vor den beiden Tablet-Layout-Commits 9ee43df und ee29c39 (Basis 252a7a0). Die zusätzlichen Dashboard-Spalten, Food-Wrapper und breiten Umsatz-/Included-Drinks-Anordnungen sind zurückgenommen. Auch die beiden erfolglosen Service-Breiten- und Navigationsversuche sind auf diesen Ausgangsstand zurückgesetzt.

Spätere Funktionen bleiben erhalten: Live-Abendumsatzbalken mit 03-Uhr-Abschluss, vereinheitlichte Wochenbeschriftung, PolySans-Bulky-Vergleichslabels, Frühbuchungsauswertung einschließlich Weekend-Auswahl Freitag/Samstag und deren Ladefehlerkorrektur. Datenlogik und APIs unverändert. Die obigen Tablet- und Service-Nachbesserungsnotizen beschreiben damit historische, nicht mehr aktive Änderungen.

Build und vorhandene Staff-Tests werden vor Veröffentlichung geprüft. Die Bestätigung, ob die Verkleinerung nach dem Laden der Service-Daten auf dem echten iPhone verschwunden ist, steht noch aus. iPad-Optimierungen erst wieder separat in einer Vorschau prüfen.


### 19.11.2026 — Safari bestätigt, Service-Lader und Ticketmix

Der native Service-Select ist auf dem echten iPhone von Philipp als funktionierend bestätigt. Gesicherter Stand: `d6c1eaa447cbd27c365ed11b4d5c094e2567d510`, Branch `checkpoint/staff-safari-select-2026-11-19`. Dieser Eintrag ersetzt die zuvor offenen Safari-Prüfhinweise. Select im normalen Fluss, separates Label und `overflow:hidden` direkt am Select beibehalten.

Anschließend ergänzt: TicketLoader für die initiale Veranstaltungsliste, getrennte Fehler-/Setup-/Leerzustände sowie eine dynamische Übersicht der tatsächlich gebuchten Ticketkategorien, Gäste, Tickets und Paketgrößen des ausgewählten Abends. Keine Null-Kategorien; keine zusätzlichen API-Abrufe. Vollständige Übergabe: [Checkpoint und Service-Erweiterungen](JKOS-Service-Door-Checkpoint-2026-11-19.md).


## Update 23. November 2026 · Bar, Drinks und Food UI

GitHub `main` bleibt die verbindliche technische Quelle; die vorstehenden datierten Notizen sind historische Checkpoints. Dieser Abschnitt dokumentiert den im Code implementierten Stand, nicht eine separat bestätigte Live-Abnahme.

### Bar · Bestseller und Cocktail Counter

- `components/staff/bestsellers.tsx`, `app/api/staff/bestsellers/route.ts`: Allgemeine SumUp-Bestseller nach Abend/Woche/Monat mit Top-Auswahl; separat aufklappbare **Cocktail-Bestseller** für SumUp-Kategorien Cocktails und Mocktails (nicht sämtliche Getränke).
- Cocktail Counter kombiniert gezählte SumUp-Cocktails/Mocktails mit den zugehörigen Included Drinks zu **einer Abend-Gesamtzahl**, darunter ein schmaler zweifarbiger Herkunftsbalken. Nur erfasste Artikel zählen; bei fehlenden Daten keine erfundene Gesamtsumme. Tageswechsel 03:00 Uhr; Aktualisierung etwa alle 60 Sekunden.
- Rechts neben der Gustavo-Zahl steht das transparente 3D-Artwork `public/branding/dream-3d.webp`, 76 px, um 12 px angehoben, auf Tap mit kurzer Cheers-Animation. Label **„Heute bestellt“** in normaler Groß-/Kleinschreibung ohne zusätzliches Martini-Icon.
- Die Bestseller-Ansichten sind standardmäßig geschlossen und laden die aufwendigere Rangliste erst beim Öffnen.

### Drinks · Included Bestseller

- `components/staff/included-drinks.tsx`, `app/api/staff/included-bestsellers/route.ts`, `lib/staff/included-bestsellers.ts`: Aufklappbare Included-Drinks-Rangliste für Abend/Woche/Monat, Top 3/5/10. Das Martini-Icon steht bereits im Kopf der Drink-Bestellungen und wird im Untertitel nicht wiederholt.
- Operative Drink-Bestellungen zeigen die letzte Stunde; ihre Ranglisten sind davon unabhängig.

### Food · operative Bestellungen, Vorbestellungen und Statistik

- `lib/staff/food.ts`, `components/staff/food-orders.tsx`: Operative SumUp-Snack-Kacheln zeigen **höchstens die letzten fünf Bestellungen aus den vergangenen 60 Minuten**. Alte Kacheln verschwinden; Umsatz des Betriebsabends, Küchenpegel und Bestseller werden dadurch **nicht** verkürzt. Der Küchenpegel verwendet weiter das 10-Minuten-Fenster.
- Food-Vorbestellungen aus Ticket Tailor stehen **oberhalb** der aufklappbaren Auswertungen. Darstellung: **„2 ×“ zuerst in PolySans Bulky**, danach eine deckende hellapricotfarbene Produkt-Pille „Hummus-Platte“, beides kompakt links. Die derzeitige Datenanbindung liefert Hummus-Mengen; weitere vorbestellbare Speisen sind eine mögliche spätere Erweiterung, **noch nicht implementiert**.
- **Snack-Bestseller** mit Popcorn-Icon, Top 3/5 und dünnen apricotfarbenen Balken; **Snackverkäufe im Vergleich** befinden sich im **gleichen**, standardmäßig geschlossenen Aufklappbereich.
- `lib/staff/food-history.ts`, `app/api/staff/food-history/route.ts`: SumUp-Sales der Kategorie `Bar Snacks` werden nach `serviceDate` gruppiert (03:00 Uhr Frankfurt). Die **letzten 16 Tage mit bezahlten SumUp-Verkäufen** bilden den horizontal scrollbaren Verlauf; rund **8 Abende gleichzeitig sichtbar**. Auch Abende mit Zahlungen, aber 0 Snackportionen bleiben erhalten; Tage ohne Zahlungen nicht.
- Balken sind einzeln auswählbar; der gewählte Balken ist kräftiger apricotfarben. Über dem Diagramm stehen **Datum links in PolySans Bulky** und **Portionszahl rechts**; keine doppelt angezeigten Zahlen über den Balken. Unter dem Diagramm erscheint die prozentuale Abweichung vom **Durchschnitt aller geladenen Verkaufsabende** (bis zu 16), nicht nur der acht sichtbaren.
- Einheitliche Farblogik: Icons, Aufklapppfeile und ausgewählte Datumsbeschriftung in der normalen dunklen Staff-OS-Schriftfarbe; Apricot für Balken und aktive Top-Pills, nicht für Fließtext. Kein Icon-Duplikat in den Cocktail- und Included-Drinks-Unterkacheln.

### Technische Grenzen und Abnahme

- Die Food-Historie liest SumUp-Sales paginiert mit Einzelpositionen; ein Server-Cache von zehn Minuten reduziert die Last. Es gibt kein zusätzliches persistentes Food-Analytics-Backend.
- Der letzte hier dokumentierte UI-Farbcommit vor diesem Dokumentationsupdate war `00a7aadf206392c39daa1df4c37994225dc9c681`. Für den tatsächlichen Produktionsstand immer das neueste Vercel-Deployment prüfen.
- Die historisch in diesem Dokument genannten alten Commit-IDs, Builds und Datenstände sind nicht als heutige Live-Bestätigung zu lesen.


## Update 03. Dezember 2026 · Venue Performance / Top 5 Barabende

- Bar → Venue Performance → unter der Monatsübersicht: standardmäßig geschlossener Abschnitt „Top 5 Abende des Monats“, eigene Monatsauswahl ab Juni 2026. Laden erst beim Öffnen, Aktualisierung und privater Servercache je fünf Minuten.
- `app/api/staff/top-nights/route.ts`: geschützter, rein lesender Endpunkt. Betriebsdatum Europe/Berlin mit Tageswechsel 03:00; nur abgeschlossene Abende. Erfolgreiche positive EUR-SumUp-Zahlungen gemäß bestehendem readBattleRevenue plus tatsächlich bestellte Included Drinks (open/served, 15 EUR pro Drink kalkulatorisch). Kein Ticketumsatz, keine nicht eingelösten Ansprüche; SumUp umfasst auch Snacks und ggf. Trinkgeld. Keine zusätzliche Einnahme durch den kalkulatorischen Drinkwert. Bekannte 3-EUR-Testnacht 16.11. bei fehlenden Drinks ausgeschlossen. Rangfolge nach kombiniertem Wert, maximal fünf. Fehlende Quelldaten nicht als Null ausgeben; historische Vollständigkeit der Included-Orders nicht separat nachgewiesen.
- Ticket Tailor liefert Eventnamen nach Betriebsdatum, abgesagte Events ausgeschlossen; mehrere Namen am selben Datum zusammen anzeigen, keine Aufteilung des Barumsatzes auf einzelne Events. Bei fehlender Zuordnung bleibt die Rangliste verfügbar.
- `components/staff/top-nights.tsx` und `top-nights.module.css`: horizontale Rangliste, Datum und Gesamtbetrag, Eventname einzeilig mit Ellipse, Tap zeigt vollständigen Namen und Aufteilung. 6 px gemeinsame abgerundete Balken, Rosé-Grundverlauf #ebcbc4 → #d6a39a wie Gebuchte Gäste, Salbei-Overlay #bbd1c4 → #96b5a3 ohne Zwischenraum. Ausgewählter Abend kräftiger. Hintergrund **Soft Rosé #F8F0EE**, Warmzone SumUp. Frühere vertikale Entwürfe sind überholt.
- Screenshot vom 03.12. bestätigt Rangliste, Namen und Tap-Details für November; neuer Hintergrund im Code gespeichert, Geräteabnahme noch offen.
- Weitere Änderungen seit 23.11.: Food-Historie jetzt 14 Kalendertage inkl. aktuellem Betriebsabend, nicht 16 Verkaufstage; Cocktail Counter zeigt letzten abgeschlossenen Verkaufsabend. Bei vorübergehend unvollständigen Artikeldaten zuletzt bestätigten Stand mit Synchronisierungshinweis behalten. Bestellhinweise SumUp-Drinks Rosé, Included Drinks Creme, Food Apricot. Admin-Vorwochenvergleich lazy und separat aufklappbar, Monatsauswahl direkt; Credit-Abgleich und bestätigte Snack-Teilerstattung September korrigiert, vollständige Monatsabnahme offen.
- Geplante Architektur: neues eigenständiges jk-inventory-v2; bestehendes jk-inventory später in jk-staff-os umbenennen, erst nach Ablösung alte Inventory entfernen. Noch keine Migration in diesem Schritt.

### Erweiterung Top-Abende · 03.12.2026

Top 3/5/10 über den bestehenden `service-switch` (wie Bestseller), Standard Top 5. Der Endpunkt liefert maximal zehn Abende pro Monat; Umschalten erfolgt lokal ohne zusätzliche Abfrage. Skala bleibt konstant, Detailauswahl bleibt erhalten, sofern sichtbar, sonst erster Abend. Berechnung, Soft-Rosé-Hintergrund und Eventnamen unverändert. Live-Abnahme offen.

### Inline-Details und vereinfachte Ranglistenauswahl · 03.12.2026

Ersetzt die vorherige Top-3/5/10-Auswahl und den Detailblock unter der gesamten Rangliste. Nur Top 5 (Standard) und Top 10 im gemeinsamen service-switch. Beim Öffnen alle Details geschlossen. Tap auf einen Abend öffnet direkt unter seinem Balken einen hellen Detailblock mit vollständigem Eventnamen, SumUp-Betrag, Included-Drinks-Anzahl und kalkulatorischem Wert. Nur ein Detailblock gleichzeitig; erneuter Tap schließt ihn. CSS-Grid-Transition 200 ms, Reduced Motion berücksichtigt. Kein automatisches Scrollen. Beim Schließen der Monatsrangliste Rückkehr zu Top 5. Datenabruf, Skalierung und Bewertung unverändert. Geräteabnahme steht aus.

### The Bummer · 03.12.2026

Separate kompakte Kachel unter Top 5/10 in kühlem Lavendelgrau (#E9E7EF, Verlauf #C7BFD4 → #A59BB5). Der Endpunkt ermittelt den schwächsten Abend vor Kürzung der Monatsrangliste: nur abgeschlossene Betriebsdaten mit positivem erfasstem Barwert und Zuordnung zu einer aktiven, nicht abgesagten Ticket-Tailor-Veranstaltung; bekannte Testnacht ausgeschlossen. Mindestens zwei solche Abende erforderlich. Bei fehlender Veranstaltungszuordnung kein Bummer; echte Nullumsatzabende lassen sich ohne zusätzlichen Anwesenheitsnachweis nicht sicher unterscheiden und bleiben außen vor. Gleiches Maß wie Top-Abende, SumUp plus 15 EUR je erfasstem Included Drink. Der Balken nutzt die gleiche Monatsskala; Tap öffnet dieselbe Aufschlüsselung direkt in der Kachel. Nur ein Detailblock zugleich geöffnet, unabhängig von Top 5/10. Kein Urteil über Konzertqualität oder Gesamtwirtschaftlichkeit. Live-Abnahme offen.

### The Bummers und Ton-in-Ton Warmzone · 03.12.2026

Ersetzt die einzelne Bummer-Kachel: Der Monatsendpunkt liefert bis zu drei schwächste berechtigte Veranstaltungsabende (aufsteigend nach kombiniertem Barwert), unveränderte Ausschlussregeln und Mindestzahl zwei. Standardmäßig nur der schwächste sichtbar; Header-Chevron bzw. Antippen des ersten Abends erweitert die Liste. Jeder Abend hat antippbare Inline-Details, nur ein Detailblock gleichzeitig, ohne zusätzliche API-Abfrage. Monatwechsel oder Schließen setzt die Bummers zurück. Lavendelgrau und gemeinsame Monatsskala bleiben. Bei weniger als drei geeigneten Abenden werden keine Einträge erfunden. Bar Performance: SumUp heller Roséverlauf, Included Drinks dunkler Rosé #B57C73 wie bei neuen Gästebuchungen, ausgewählt #995F57; Legenden angepasst. Cocktail Counter und Bestell-Pop-ups behalten ihre bisherigen Farben. Live-Abnahme offen.

## Update 09. Dezember 2026 · Pricing Radar

Rein lesende, standardmäßig eingeklappte Champagner-Kachel (#F3E9D2) in der PIN-geschützten Administration, zwischen Abendübersicht und SumUp-Verlauf. Betrachtet die nächsten 42 Kalendertage ohne heutigen Betriebsabend. Maximal fünf Kandidaten, absteigend nach gebuchten Gästen, danach 7-Tage-Zuwachs und Vorlauf. Nur veröffentlichte, sichtbare, nicht private und nicht abgesagte Occurrences mit explizit verfügbarem Ticketverkauf. Ab 60 gebuchten Gästen kein Vorschlag; 60 ist Planungswert, keine garantierte Kapazität. Vorläufige Kriterien: mindestens 35 Gäste bei >14 Tagen, mindestens 45 bei >3 Tagen oder mindestens 25 Gäste mit mindestens 10 in den letzten 7 Tagen bei >3 Tagen. Gültige ausgestellte Tickets nach Paketgröße zählen, keine Add-ons, doppelte IDs einmal; unbekannte Paketgrößen nicht schätzen. Fehlende Zeitangaben als unbekannter Zuwachs, unvollständig prüfbare Termine kennzeichnen. `lib/staff/admin/pricing-radar-math.ts`, `pricing-radar.ts`, `app/api/staff/admin/pricing-radar/route.ts`, `components/staff/pricing-radar.tsx`. Vollständige Event-Pagination, maximal drei parallele Issued-Ticket-Abfragen, privater 5-Minuten-Cache, Abfrage nur bei geöffneter Kachel. Admin-Sitzung vor und nach Abruf prüfen. Keine KI-API, keine Schreiboperation, keine automatische Preisempfehlung in Euro. Preisprüfung und Freigabe bleiben im JK Finance OS · Pricing Intelligence Thread. Keine Aussage über konkrete verfügbare Sitzplätze allein aus Ticket-Tailor-Verkaufsstatus. Tests für Filter, Schwellenwerte, Paketlogik und Admin-Autorisierung ergänzt; tatsächliche Ausführung und Live-Abnahme separat prüfen.


## Update 12. Dezember 2026 · Hall of Fame, Monthly Awards und Crew-PNG

- PIN-geschützte Administration: Hall of Fame nach ausgewähltem Monat, Top 5 abgeschlossene und vollständig zuordenbare Betriebsabende (03:00 Europe/Berlin), Podium Gold/Silber/Bronze, Plätze 4/5, 3D-Pokal `public/jkos-pokal.webp`. Rangliste Brutto/Netto. Manuelle Deckungsbeitrags-/Kostenmaske und Most Profitable auf Wunsch entfernt; keine manuelle Kostenpflege notwendig. Intern verbliebene Rechenhelfer für Kosten werden von der Oberfläche nicht mehr genutzt. Unvollständige Abende bleiben gekennzeichnet.
- Gesamtwert = Ticket Tailor (Paketwert + Gebühren + Extras) + SumUp. Kein zusätzlicher kalkulatorischer Drinkwert in dieser Summe. Netto gemäß JKOS-Konvention: Ticket Tailor /1,07, SumUp /1,19, jeweils auf Cent gerundet. Keine Aussage über Gewinn. Abenddetails, SumUp pro gebuchtem Gast, Format Battle, Stunden- und Monatsvergleich bleiben.
- Monthly Awards: Bar Champion (SumUp), Big Spenders (SumUp pro gebuchtem Gast), Snack King (SumUp-Kategorie Bar Snacks), King of Cocktails und Full House (gebuchte Gäste). Bei Gleichstand früheres Datum. Keine automatische Vergabe bei fehlender Cocktailbasis; andere vollständige Kategorien bleiben verfügbar.
- King of Cocktails in Admin und Crew-Karte nutzt denselben Gewinner/combinedCocktails-Helfer. SumUp: bezahlte Verkaufspositionen mit Kategorie Cocktails/Mocktails, keine freien Beträge, Gebühren, Pfand oder Geschenkkarten; die vorhandene monatliche Sales-Abfrage gruppiert nach Abschlusszeit des Verkaufs. Included Drinks: tatsächliche Bestellungen (open/served), Stückzahl anhand gemeinsamer Cocktail-/Mocktail-ID-Klassifikation des Live-Counters; Bier, Wein und unbekannte Produkte zählen nicht. Bekannte historische Namen sind nur Fallback bei fehlender ID. Keine Ticket-Ansprüche. Gemeinsame Betriebsdatumslogik 03:00. Monatsweise paginierter Included-Abruf, separater 5-Minuten-Cache; SumUp-Sales 30 Minuten. Bei fehlenden Quellen/Kategorien Cocktailwertung offen, kein SumUp-allein-Sieger.
- Crew-Karte: 1080 × 1350 PNG, Crew Awards (Cocktails, Snacks, Gäste) bzw. Full House Top 3. Nur Anzahl, Datum, Bandname und Monatsbezug, keine Finanzdaten. Web Share mit Datei, alternativ PNG speichern. Bei unvollständiger Cocktailwertung nur verfügbare Auszeichnungen, Hinweis in Admin.
- Design: gemeinsame service-switch-Pills #F4F5F3, aktiv #29463F mit weißer Schrift; Champagner-Verlauf #FFF8E9 → #F3E9D2 statt dunklem Grün im PNG. Dezente einfarbige Outline-Icons ohne dunkle Kreise; King of Cocktails Lavendel #E9E5EE, Snack King Apricot #F8DFCF, Full House Salbei #DFEDE6. Admin Bar Champion Rosé #F3E1DF, Big Spenders Champagner #F3E9D2; Full House füllt die letzte mobile Zeile. Keine Änderung des bestehenden Hall-of-Fame-Podiums oder des Live-Counter-Designs.
- Dateien: `components/staff/hall-of-fame.tsx`, `hall-of-fame.module.css`, `crew-export.tsx`, `lib/staff/admin/hall.ts`, `hall-sales.ts`, `crew-card.ts`, `lib/staff/included-bestsellers.ts`, `app/api/staff/admin/hall/route.ts`. Unveränderte Admin-Autorisierung vor/nach Abruf; keine DB-Migration, kein Schreibzugriff auf Bestellungen.
- Datenabgleich am 12.12.: 02.12. fünf bestellte Included Cocktails/Mocktails; zusammen mit 53 SumUp aus Philipps Screenshot 58. Historische Included-Produkt-IDs geprüft, alle vorhandenen Artikel haben eine ID. Kein neuer Monatssieger ohne vollständigen SumUp-Abgleich behauptet. Tests ergänzt (`tests/staff-hall-awards.test.mjs`); Live- und Geräteabnahme separat.

### Monthly Awards · sechs Kacheln und dezente Aktionen · 12.12.2026

Sechste Kategorie **Box Office** (Ticket Tailor gesamt, Brutto nach Veranstaltungsdatum inklusive Buchungsgebühren und Zusatzbestellungen; ohne SumUp und ohne nochmals angesetzten Inklusivwert). Dieselben vollständig zugeordneten, abgeschlossenen Betriebsabende und Gleichstandsregel wie die Hall of Fame; keine Kostenpflege oder zusätzliche API-Abfrage. Helles Blau-Grau #E1E8EB, Ticket-Outline-Icon. Wieder zwei gleich breite Spalten und drei Zeilen auf dem iPhone, drei Spalten auf breiten Ansichten; Full House belegt nur eine Kachel. Keine Finanzdaten im Crew-PNG. Aktionen für Artikeldaten, Monatsvergleich und Crew-Awards-Erstellung/Retry als unterstrichene PolySans-Bold-Textbuttons ohne grüne Fläche, mit zugänglicher Tastaturfokussierung und Ladezustand; Teilen/PNG speichern bleiben die bisherigen Exportaktionen. Unausgewertete Award-Werte erscheinen als Strich statt „Belege laden“; gemeinsame Auswertung weiterhin auf Anforderung. Test für Box-Office-Ranking ergänzt; Geräteabnahme offen.

## Update 13. Dezember 2026 · Gemeinsame Cocktail-Produktlogik

[JKOS · Cocktail Product Mapping](JKOS-Cocktail-Product-Mapping.md) ist die zentrale Übergabe für Staff OS und Venue Analytics. Cocktail-Bestseller kombiniert jetzt SumUp + Included Drinks vor Top-Auswahl, der Counter nutzt denselben Datenstand; Hall of Fame, King of Cocktails, letzte Verkaufsnacht und Crew-PNG verwenden den gemeinsamen Master und den transaktionsbasierten SumUp-Zähler. Ein bestätigtes Doppelangebot zählt zwei Gläser, eigenständige Cocktails bleiben separat. Allgemeine Bestseller, Ticket-/Barwerte und Zahlungen unverändert. Bar-Arbeitspegel berücksichtigt explizite Angebotsmultiplikatoren. Keine stillschweigende Zusammenführung unbekannter Varianten. Tests erweitert; Live-Geräteprüfung und externe Chat-Workflow-Übernahme separat.

## 15.12.2026 · JKOS Public Availability

Separate read-only endpoint `GET /api/public/availability` for JKOS Public. See [Public API contract, cache, failure behavior, and handover](JKOS-Public-Availability-API.md). Ticket Tailor remains the authoritative source; no extra provider integration, API key copy, or Public repository changes. Staff authentication, ticket pricing, quotas, bar-monitor and UI remain unchanged. The shared admission filter and explicit Sold Out test are reused without changing their meaning.

### 15.12.2026 · Automatische Sold-Out-Erkennung (Public + Bar-Monitor)

Beim live geprüften NYJB-Termin 17.12. (ev_9517103) waren alle gemeinsamen Paketgruppen voll, obwohl einzelne Tickettypen Restmengen anzeigten. Public Availability und Staff-Ticketliste/Showtime verwenden jetzt dieselbe konservative Bestätigung der dauerhaft erschöpften Kontingente. Keine Ableitung aus der Gästezahl, keine Holds/Warenkörbe, keine automatische Umdeutung geschlossener oder unbekannter Verkäufe. Historische Kennzahlen behalten ihre expliziten TT-Labels. API-Vertrag, Datenschutz und Cache-Fristen unverändert, kein Ticket-Tailor-Schreibzugriff. Details: [Public API](JKOS-Public-Availability-API.md).

## 16.12.2026 · Ticket-Kontingente in Gebuchte Gäste

- Neue, anklickbare Rosé-Pills neben dem Datum: `Nur Club`, `Nur Club PLUS`, `Nur Premium`, `Nur VIP` bzw. `Nur <Gruppenname>`, wenn nur eine von mehreren Gruppen freie Pakete hat; `Limited` bei mehreren verfügbaren und mindestens einer erschöpften Gruppe; `Kontingent voll` bei belegbar/konfigurationsbedingt fehlendem Paketbestand, sofern der bestehende Sold-out-Status nicht bereits greift. Bei regulär verfügbaren Gruppen keine zusätzliche Pill. Champagne `Sold out` (#f2e8ce), manuelle/automatische Sold-out-Erkennung und Showtime unverändert; Sold out hat Vorrang.
- Tap öffnet die aktuelle Paketübersicht inline: gebucht, Gruppenlimit, wirklich freie Pakete. Gemeinsame Gruppenlimits werden nicht pro 2/3/4-Gäste-Alternative addiert; ein Eventlimit wird zusätzlich berücksichtigt. Keine Ableitung verbleibender Sitzplätze aus Paketkontingenten oder 60-Gäste-Richtwert. Interner Button „Service & Door öffnen“ wählt genau diese Veranstaltung, öffnet das Service-Modul und springt zur Ansicht Vorbestellungen. Keine externe Ticket-Tailor-Verwaltung im Crew-Bereich.
- `lib/staff/ticket-quotas.ts` projiziert die bereits geladenen Occurrences in den geschützten Staff-Feed (`TicketNight.quota` optional); keine weiteren Providerabfragen, unveränderte 60-Sekunden-Aktualisierung. Nur zuverlässig prüfbare kommende, veröffentlichte und öffentliche GA-Gruppen mit offenen Verkaufsfenstern. Bei nicht auflösbaren Gruppen, Reservierungen/Holds/Warenkörben, eingeschränkten Tickettypen, abweichenden Mindestbestellmengen, Widerspruch zum Buchbarkeitsflag oder fehlenden Bestandsdaten keine irreführende Pill; nach Freigabe/Refresh automatisch neu bewerten. Bei fehlgeschlagenem Abruf wird die zusätzliche Warnung ausgeblendet. Public-API-Vertrag, historische Statistiken, Ticketpreise, Kontingente und Authentifizierung unverändert.
- Live-Snapshot 16.12. für NYJB Saturday Edition 26.12. (`ev_9466563`): 54 Gäste, Club 12/12, Club PLUS 5/5, Premium 5/8 (3 Pakete frei), VIP 1/1; `tickets_available=true`. Erwartete Anzeige `Nur Premium`; Public Status bleibt `nearly-sold-out`. Regressionstests für Einzelfamilien, kombinierte Limits, vollständige/unklare Daten, Wiedereröffnung, Sold-out-Vorrang, Staff-Feed und Public-Datenschutz in `tests/staff-ticket-quotas.test.mjs`.

### 16.12.2026 · Kontingent → Service & Door

Der externe Verwaltungslink wurde auf Philipps Wunsch entfernt. Der interne Button öffnet Service & Door mit der Event-ID aus der angeklickten Kontingentübersicht, setzt die Ansicht auf Vorbestellungen zurück und scrollt zur geöffneten Sektion. Der Service-Eventwechsel verwendet den vorhandenen lesenden Abruf; zusätzlich wird die Zahl der gebuchten Included Drinks aus dem bestehenden Staff-Ticketfeed angezeigt (Ansprüche aus Tickets, keine bereits bestellten Getränke). Champagner-Sold-out-Pill, Kontingentlogik, Berechtigungen und normale Eventauswahl unverändert.

### 16.12.2026 · Grafische Kontingentübersicht

Lucide CircleX in gedämpftem Rosé für erschöpfte Gruppen, CircleCheck in Salbei für buchbare Pakete, kompakte numerische Statuspill „0 frei“ bzw. „n frei“. Paketsegmente visualisieren das tatsächliche Gruppenlimit: Rosé gebucht, Salbei buchbar, neutralgrau für durch Typ-/Eventlimits nicht buchbaren Rest. Bei fehlendem Gruppenlimit keine erfundene Skala; große Gruppen als proportionaler Balken statt unlesbarer Einzelstreifen. Interner Service-&-Door-Button mit ClipboardList/ArrowDown, bestehende Champagner-Sold-out-Pill unverändert. Keine Änderung der Ticketdaten, Verkaufslogik oder Berechtigungen.

### 16.12.2026 · Gebuchte Paketgrößen und Pricing Radar

- Kompakte Outline-Pills wie `4 × 2er · 2 × 3er` neben dem Kategorienamen, bei Platzmangel automatisch in die nächste Zeile. Bestehende Kontingentsegmente und Champagner-Sold-out-Badge bleiben unverändert. Auch regulär buchbare bzw. ausverkaufte Termine können ihren Paketmix über eine separate dezente „Pakete“-Pill öffnen; Service & Door bleibt eventbezogen.
- Gemeinsame Aggregation in `lib/staff/service-ticket-summary.ts`: eindeutige gültige ausgestellte Eintrittspakete (keine voided Tickets oder Add-ons), dieselbe `packageSize`- und Kategorienlogik wie Service & Door. Exakte Zuordnung zur TT-Kontingentgruppe über `ticket_type_id`; bei nicht übereinstimmenden Paketanzahlen keine erfundene Verteilung. Unbekannte Paketgrößen separat kennzeichnen. Einzelpakete, Zweier, Dreier usw. sind gebuchte Personengruppen, keine bereits zugewiesenen physischen Tische.
- Pricing Radar zeigt beim bestehenden Kandidatenranking dieselben Paketgrößen und Gäste je Kategorie; keine Änderung an Empfehlungen, Schwellen, Zeitraum, Cache, Berechtigungen oder Preisen. Beide Ansichten verwenden die bereits geladenen Issued Tickets, ohne weitere Providerabfragen. Private Staff-/Admin-Daten, keine Erweiterung der Public Availability API.

### 17.12.2026 · Einheitliche Status-Pills

`Sold out` ist jetzt selbst ein aufklappbarer Button mit Chevron und identischer Größe wie die Kontingent-Pills, weiterhin Champagner (#F2E8CE). Der separate „Pakete“-Button entfällt bei Sold out; dieselbe vorhandene Übersicht gebuchter Paketgrößen und der eventbezogene Service-&-Door-Link öffnen sich über die Status-Pill. Bei nicht verfügbaren Paketdaten bleibt eine nicht interaktive Champagner-Kennzeichnung ohne Chevron sichtbar. Regulär verfügbare Termine behalten ihre separate Pakete-Pill. Keine Änderungen an Daten, Statuslogik, Preisen, Kontingenten oder Zugriffen.

### 17.12.2026 · Kontingentansicht mit Warenkorb und ausgeblendeten Tickettypen

- Live-Sonderfälle: 19.12. (ev_9440349) Club 10/10, Club PLUS 7/8 und ein Paket im Warenkorb, Premium 3/8, VIP 0/2; 07.01.2027 (ev_9614209) Club PLUS 0/3 vollständig hidden, Club 10/17, Premium 1/8, VIP 0/1. Diese bekannten Zustände verhinderten zuvor die gesamte Kontingentprojektion.
- Staff-only: valide on_sale/hidden GA-Typen und konsistente Held-/Basket-Zähler berücksichtigen; TT quantity ist bereits um issued/held/baskets reduziert. Gruppen- und Eventrest zusätzlich mit gemeinsamem Limit minus issued/held/baskets begrenzen, keine Doppelzählung der Typalternativen. Hidden-Typbestand ist nicht öffentlich buchbar; ausgegebene/reservierte Pakete zählen trotzdem gegen gemeinsame Limits. Goldocker für vorübergehend blockierte Segmente, grau/Auge-Symbol für ausgeblendete Gruppen, Rosé für erschöpft und Salbei für buchbar. Ein Warenkorb/Hold allein ist niemals Sold out. Inkomplette, widersprüchliche oder nicht unterstützte Daten bleiben als solche kenntlich.
- Bei vollständiger regulärer Verfügbarkeit bleibt die neutrale 'Pakete'-Pill und zeigt jetzt ebenfalls die Kontingentgrafik. Sold-out-Pille und kompakte Paketübersicht, Public Availability, Ticketpreise, Kontingente und TT-Verkaufszustände unverändert. Keine zusätzlichen TT-Abfragen.

### 18.12.2026 · Deaktivierte Paketgrößen in „Gebuchte Gäste“

- Staff OS berücksichtigt den Ticket-Tailor-Status `unavailable` einzelner Tickettypen. Bereits gebuchte Pakete, Reservierungen und Warenkörbe belasten weiterhin das gemeinsame Kontingent. Nur `on_sale` liefert buchbare Restmengen. Gruppen ohne aktive Variante erscheinen bei deaktivierten Typen als „Deaktiviert“, bei ausschließlich versteckten Typen als „Ausgeblendet“.
- Beispiel vom 18.12. (ev_9440353) mit 58 Gästen. Club 10/10, Club PLUS 9/10, Premium 5/5, VIP 2/2. Trotz deaktivierter Dreier und Vierer bleibt ein Club-PLUS-Zweier buchbar. Anzeige „Nur Club PLUS“. Die Tests in `tests/staff-ticket-quotas.test.mjs` prüfen auch die Wiedereröffnung und widersprüchliche Daten.
- Unbekannte Zustände behalten die bisherige Sicherheitsprüfung. Die Sold-out-Regeln und die öffentliche Verfügbarkeit bleiben unverändert. Kein Schreibzugriff auf Ticket Tailor.

### 19.12.2026 · Kompakte Paketgrößen

Die gemeinsamen Paketgrößen in Staff OS und Pricing Radar zeigen jetzt „1er“ neben „2er“, „3er“ und „4er“. Die Schriftgröße bleibt bei 11 px. Engere horizontale Abstände schaffen Platz für drei Paketgrößen neben Club PLUS und Premium. Bei Platzmangel dürfen die einzelnen Angaben weiterhin als Ganzes umbrechen. Buchungen und Verfügbarkeiten bleiben unverändert.

Die Paketgrößen haben eine salbeigraue Fläche (`#E1E7E2`) mit dunkelgrüner Schrift (`#344C41`) ohne sichtbaren Rand. Maße, Schriftgewichte und Umbrüche bleiben gleich. Die Warnung „unklar“ und die Verfügbarkeitsanzeigen behalten ihre eigenen Farben.

### 20.12.2026 · JK Receipts

Unter Tools nach Inventory öffnet „Beleg hochladen“ die Seite `/staff/receipts`. Der Direktlink lässt sich mit dem JK-Receipts-Icon auf dem Handy speichern. Es gilt der vorhandene Teamzugang. Beim Anmelden über den Direktlink geht es zurück zum Upload. Keine Namensauswahl, keine Zusatzfelder, kein Zugriff auf Ordner oder frühere Belege. Die Demo zeigt das Modul nicht.

- Kamera oder Foto/PDF wählen, prüfen und senden. Der Browser bereitet Fotos bis 32 MB als ausgerichtetes JPEG vor, bei Bedarf mit lokalem HEIC-Decoder. Der Server verpackt das Foto als PDF. Lesbare PDF-Dateien ohne Passwort bis 3,5 MB bleiben bytegleich. Die Grenze berücksichtigt die Base64-Übertragung an Make.
- `POST /api/staff/receipts` prüft Team-Sitzung, Ursprung, Typ und Größe. Nur Produktion hat `STAFF_RECEIPTS_WEBHOOK`. Keine Zugangsdaten ins Frontend, keine Originalnamen im Ziel. Tests in `tests/staff-receipts.test.mjs` verwenden ausschließlich simulierte Antworten.
- Make-Szenario 9303437 „JKOS · Staff Receipts → AI INBOX“ speichert dieselbe PDF zunächst in `/Jazzkeller_Finance_OS/STAFF RECEIPTS` und dann direkt in `/Jazzkeller_Finance_OS/AI INBOX`. Die Dateikennung basiert auf dem PDF-Inhalt. Identische Wiederholungen verwenden denselben Pfad. Nach dem Verschieben durch Auto FIBU kann erneutes Senden eine neue Verarbeitung auslösen.
- Erfolg erst bei passender Dateikennung und Größe in der Bestätigung des zweiten Dropbox-Uploads. Bei unbestätigtem Upload beide Eingänge prüfen. Das bestehende Szenario 7899511 übernimmt die spätere Verarbeitung. JK Receipts nimmt keine Buchung oder Zahlungszuordnung vor.

### 20.12.2026 · Live-Scanner für JK Receipts

„Beleg fotografieren“ öffnet nach Kamerafreigabe eine Live-Ansicht mit grünem Rahmen an den erkannten Papierkanten. Der Auslöser bleibt manuell. Bei fehlender Freigabe oder fehlender Browserunterstützung sind Handykamera und Dateiauswahl verfügbar. Beim Schließen oder Wechsel in den Hintergrund endet der Kamerazugriff.

Die Kantensuche läuft lokal auf einer verkleinerten Kopie. Nach der Aufnahme oder Fotoauswahl erfolgt die Perspektivkorrektur mit Sicherheitsrand und leichter Tonwertkorrektur. Bei unklaren Kanten bleibt das vollständige Foto erhalten. In der Vorschau lässt sich zwischen Zuschnitt und Original wechseln. „Original“ bezeichnet das vollständige, für den Upload komprimierte Foto. Erst „Beleg senden“ übermittelt die ausgewählte Variante. PDFs umgehen den Scanner. Keine Änderung an Make, Dropbox-Ablage oder AI INBOX.

Der Live-Rahmen ist mintgrün mit dunkler Kontur und markiert die vier erkannten Ecken. Außerhalb des Bons wird das Kamerabild leicht abgedunkelt. Ohne sichere Erkennung bleibt die Ansicht frei. Bei schmalen Bons sucht die App die kurzen Kanten zwischen den langen Seiten, damit ein Metallgitter im Hintergrund den Ausschnitt weniger beeinflusst. Für den Zuschnitt wird der zum Rahmen gehörende Kameraframe mit kleinem Sicherheitsrand verwendet. Bei veraltetem Rahmen wird die aktuelle Aufnahme neu geprüft.


## JKOS-Ziffern · 20. Dezember 2026

Große Kennzahlen, Preise, Daten und Timer in Gustavo Bold mit `font-variant-numeric: tabular-nums` (OpenType `tnum`). So sind die Ziffern gleich breit und die Null hat den nativen Diagonalstrich. Echte Ziffern beibehalten, kein Ø und keine CSS-Linie. Bei Fontwechsel 00, 07, 30 und €100 mobil prüfen.
