# API Client voor Stellar Studio

API Client is een Stellar Studio-extensie waarmee je API-verzoeken uit `.http`-bestanden uitvoert, de response naast je code bekijkt en een geselecteerd fragment deelt met je Stellar-agent.

## Installeren

Open in Stellar Studio 2.0.15 of nieuwer **Extensies**, zoek in de catalogus naar **API Client** van **jilsink** en kies **Installeren**. Open daarna **API Client** via de activiteitenbalk of het commandopalet.

Werk je vanuit een lokale checkout? Kies **Extensie koppelen uit map** in het commandopalet en selecteer de hoofdmap met `manifest.json`.

## Zo werkt het

1. Bewaar een API-verzoek in een `.http`-bestand bij je project.
2. Kies **Openen in API Client** in het contextmenu van het bestand in de bestandsboom. Je kunt ook **Open bestand** in het paneel gebruiken. Kies daarna het verzoek en klik op **Uitvoeren**.
3. Bekijk de statuscode, responstijd, headers en responsebody. Gebruik de kopieerknop voor de zichtbare tekst.
4. Selecteer eventueel tekst in de responsebody en klik op **Bespreek met agent**. Kies de chat en controleer het bericht vóór het versturen.

Gebruik **⌘↵** op macOS of **Ctrl+Enter** op andere systemen om vanuit het paneel een verzoek uit te voeren. Na een verbindingsfout of time-out kun je **Opnieuw proberen** kiezen. Klik op de bestandsnaam of een foutlocatie om naar de betreffende regel in de editor te gaan.

Werk je al in een `.http`-bestand? Kies **Verzoek bij cursor openen in API Client** in het contextmenu van de editor. Het paneel selecteert het verzoek op basis van de opgeslagen versie van het bestand.

### Voorbeeld

Open [het voorbeeldbestand](examples/local.http) in deze repo of bewaar het voorbeeld als `api.http` in je eigen project. Voor deze verzoeken heb je een lokale API op poort 3000 nodig. Met **Toon voorbeeld** in een leeg paneel zie je het verzoek en een voorbeeldantwoord zonder netwerkverkeer.

![API Client met een voorbeeldverzoek en een JSON-antwoord naast elkaar](docs/voorbeeld.png)

```http
GET http://localhost:3000/api/health

###
POST http://localhost:3000/api/items
Content-Type: application/json

{
  "name": "Voorbeeld"
}
```

Pas de poort en paden aan je eigen ontwikkel-API aan. Met `###` staan beide verzoeken in hetzelfde bestand en kun je ze afzonderlijk uitvoeren.

## Headers meesturen

Zet HTTP-headers als `Naam: waarde` direct onder de verzoekregel in je `.http`-bestand. Gebruik één regel per header. Voeg vóór een eventuele body een lege regel in.

```http
GET http://localhost:3000/api/health
Accept: application/json
Authorization: Bearer {{secret.token}}
```

In het deelvenster voor een agent kies je afzonderlijk **Requestheaders** en **Responseheaders**. Vanuit het tabblad **Headers** opent **Bespreek headers met agent** het bericht met de responseheaders al geselecteerd. Bekende geheime headers zijn in het bericht afgeschermd.

## FAQ

**Is dit vergelijkbaar met Postman?**  
Ja. Je kiest een HTTP-verzoek, voert het uit en inspecteert de response. API Client begint met tekstbestanden die je samen met de projectcode kunt bewaren.

**Kan ik mijn bestaande `.http`-bestanden gebruiken?**  
De eerste versie richt zich op methode, URL, headers, een optionele JSON-body en meerdere verzoeken gescheiden met `###`. Gebruik een gewone variabele met `{{naam}}` of een lokaal opgeslagen token met `{{secret.naam}}` in een header. De [bouwspecificatie](docs/ontwerp.md) beschrijft het ondersteunde formaat.

**Kan ik een lokale API testen?**  
Ja. Start de API in je project en gebruik het adres en de poort waarop die draait. Bij een verbindingsfout kun je eerst controleren of de server bereikbaar is op dat adres.

**Waar zet ik een API-token?**  
Stel het token in bij **Omgevingen** en vink **Geheim** aan. Bewaar de verwijzing, bijvoorbeeld `Authorization: Bearer {{secret.token}}`, in je `.http`-bestand. Stellar bewaart het token versleuteld via zijn Secrets API.

**Waarom vraagt de extensie om bestands- en netwerktoegang?**

Met bestandstoegang leest API Client het gekozen `.http`-bestand in je project. Netwerktoegang is nodig om het verzoek uit te voeren. Het voorbeeld in het lege paneel werkt ook zonder netwerkverkeer.

**Wat krijgt mijn agent te zien?**  
Vóór het versturen controleer je het bericht dat je agent krijgt. Het bevat standaard de methode, het afgeschermde URL-pad, de status, de responstijd en de bestandsnaam met het regelnummer. Gebruikersgegevens in de URL, querywaarden en het URL-fragment blijven afgeschermd. Headers en de inhoud van het verzoek en antwoord voeg je zelf toe. Bekende geheime headers worden daarbij afgeschermd.

## Ondersteuning

Meld een probleem of suggestie via [GitHub Issues](https://github.com/jilsink/stellar-api-client/issues). Vermeld je Stellar-versie en voeg zo mogelijk een klein `.http`-voorbeeld toe met fictieve waarden.

## Documentatie

- [Onderzoek en scope](docs/onderzoek.md)
- [Bouwspecificatie voor v1](docs/ontwerp.md)

Voer `node --test` uit met Node.js 22.15 of nieuwer om de parser, HTTP-afhandeling en afhandeling per Stellar-venster te controleren.
