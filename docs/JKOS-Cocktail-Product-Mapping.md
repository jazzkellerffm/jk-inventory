# JKOS · Cocktail Product Mapping

Stand 13.12.2026. **Verbindliche technische Quelle:** [lib/staff/cocktail-products.ts](../lib/staff/cocktail-products.ts). Für neue Auswertungen (auch JK Venue Analytics in ChatGPT) diese Quelle lesen, keine eigene Alias-Tabelle pflegen.

## Regeln

- Cocktail-Bestseller und Cocktail Counter zählen tatsächliche Cocktail-/Mocktail-Gläser, nicht Anzahl der Verkaufsangebote. SumUp nur kategorisierte Katalogpositionen Cocktails/Mocktails mit verlässlicher Stückzahl, Included Drinks nur tatsächlich bestellte open/served-Artikel mit bekannter Cocktail-/Mocktail-ID (oder exakt bekanntem Namen, falls die ID fehlt).
- Identische, verifizierte Produktnamen oder explizite Aliase auf den gleichen Master-Eintrag abbilden. Die Included-IDs und Namen stammen aus dem bestehenden Included-Drinks-Menü. Keine Ähnlichkeitssuche, keine automatischen Zusammenführungen verschiedener Rezepte.
- New York Whiskey Sour, Canadian Whiskey Sour und Mexican Espresso Martini bleiben von Whiskey Sour bzw. Espresso Martini getrennt. Auch Piccolo-Varianten und andere nicht bestätigte Namen bleiben separat.
- 2 x Margarita Classic / 2 × Margarita Classic = Classic Margarita, Multiplikator 2 pro verkaufter Einheit. Beispiel drei Angebote = sechs Cocktails. Einzelne Margarita Classic und Classic Margarita haben denselben Master. Die bestätigte Regel gilt rückwirkend für historische Cocktailstatistik. Der zuvor im Chat genannte exakte Name Whiskey Sour Zweier-Set ist als expliziter Zweieralias hinterlegt; Existenz dieses historischen Katalognamens ist nicht erneut live bestätigt. Keine pauschale Multiplikation unbekannter Angebote.
- Bier/Wein, freie Zahlungen, nicht eingelöste Ticketansprüche, Gebühren, Pfand und Geschenkkarten nicht als Cocktails zählen. Bei unvollständiger Erfassung keine scheinbar vollständige Rangliste oder falschen Gewinner anzeigen.
- SumUp und Included Drinks zunächst vollständig nach Master-ID aggregieren, dann zusammenführen und erst anschließend Top 3/5/10 schneiden. Cocktail Counter und kombinierte Rangliste verwenden denselben Endpunkt und Snapshot-Zeitpunkt. Rangliste zeigt Rosé (SumUp) und Salbei (Included) wie im Counter.
- Monats-Hall-of-Fame/King of Cocktails verwendet denselben transaktionsbasierten SumUp-Zähler, dedupliziert Zahlungen derselben Sale-ID und nutzt bereits geladene Belege. Included nutzt denselben ID-Master und Betriebsdatum Europe/Berlin mit Tageswechsel 03:00. Crew-PNG übernimmt dieselbe Cocktail-Wertung; keine Finanzdaten.
- Die SumUp-Transaktionszuordnung verwendet wie bisher die jüngste gematchte Zahlung innerhalb des Abfragefensters; außergewöhnliche über die 03-Uhr-Grenze geteilte Zahlungen sind separat zu prüfen. Keine absolute Gleichheit zwischen unterschiedlich frischen Datenständen versprechen.
- Bar-Arbeitspegel berücksichtigt den bekannten Angebotsmultiplikator. Die allgemeine Bestsellerliste bleibt auf Verkaufseinheiten; Geldbeträge, Ticketpaketwerte und kalkulatorischer Barwert werden nicht multipliziert. Bar Performance bleibt wie bisher SumUp plus 15 € je tatsächlich bestelltem Included Drink, unabhängig von dessen Cocktail-Klassifizierung.

## Technische Einbindung

`cocktail-products.ts` (Master), `sumup.ts` (gemeinsamer Zähler + abgeschlossene Abende), `included-bestsellers.ts` (gemeinsame ID-Klassifikation + Historie), `combined-cocktails.ts` (vollständige Zusammenführung), `/api/staff/bestsellers?category=cocktails-combined` (Rangliste + Counter), `admin/hall-sales.ts` (Monatsaggregation), `admin/hall.ts` und `admin/crew-card.ts` (Awards). Keine DB- oder Katalogänderung. Tests in `tests/staff-sumup.test.mjs` und `tests/staff-hall-awards.test.mjs`.

Für Venue Analytics (ChatGPT-Auswertungen) Master-Datei bei jeder neuen Cocktail-Auswertung lesen. Es gibt im geprüften Staff-OS-Repository kein separates Venue-Analytics-Programm und die ältere Dropbox-Kontextdatei enthält keine Cocktail-Alias-Tabelle; externe Chat-Workflows werden nicht automatisch durch ein Git-Deployment aktualisiert.
