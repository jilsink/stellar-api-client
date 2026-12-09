# Bouwspecificatie API Client v1

API Client voert één opgeslagen API-verzoek uit, toont het antwoord in Stellar en deelt op verzoek een gecontroleerd fragment met een bestaande chat. Deze specificatie legt het gedrag voor v1 vast. Het [onderzoek](onderzoek.md) licht toe waarom deze extensie bij Stellar past.

## Schermen en bediening

- **Activiteitenbalk** · Klik op **API Client** om het paneel te openen. Bied in het commandopalet ook **API Client: Openen** aan.
- **Paneel** · Bovenaan staan **Open bestand**, de verzoekkiezer, de actieve omgeving, **Uitvoeren** en **Annuleren**. Toon de methode en het doel naast de uitvoerknop, met geheime variabelen afgeschermd. Toon onderaan de laatste response met tabbladen **Body** en **Headers** en de knop **Bespreek met agent**.
- **Leeg paneel** · De knop **Toon voorbeeld** laat het voorbeeld uit de README en een voorbeeldantwoord zien, zonder een bestand te schrijven of een verzoek te versturen.
- **Bestand kiezen** · Gebruik een bestandskiezer die opent in het project. Bied **Openen in API Client** ook aan via het contextmenu van `.http`-bestanden in de bestandsboom. Accepteer alleen bestaande UTF-8-`.http`-bestanden van maximaal 1 MiB binnen het actieve project, ook na het oplossen van symlinks. Lees het bestand opnieuw bij uitvoering. Onthoud per project het laatst geopende relatieve pad.
- **Navigeren vanuit de editor** · Bied **Verzoek bij cursor openen in API Client** aan in de editor van een `.http`-bestand. Selecteer het blok bij de cursor in de opgeslagen versie. Een scheidingsregel hoort bij het volgende verzoek. Open vanuit het paneel de verzoekregel door op de bestandsnaam te klikken, of de regel van een validatiefout door op de foutlocatie te klikken.
- **Verzoek kiezen** · Toon methode, URL en het regelnummer van de verzoekregel voor elk blok in bestandsvolgorde. Selecteer standaard het eerste verzoek wanneer je een bestand opent. Vergelijk bij uitvoering het volledige geselecteerde blok uit de verzoekkiezer met het blok op dezelfde positie in het opnieuw gelezen bestand. Als het blok ontbreekt of de tekst verschilt, werk de verzoekkiezer bij en wis de selectie. Laat de gebruiker opnieuw een verzoek kiezen en op **Uitvoeren** klikken.
- **Laden** · Toon **Verzoek wordt uitgevoerd…**. Er draait maximaal één verzoek per paneel. **Annuleren** stopt het verzoek en toont **Verzoek geannuleerd**. Bij een ander bestand, verzoek, project of een andere actieve omgeving verdwijnt de vorige response. Als de actieve omgeving wisselt, annuleer dan het lopende verzoek, sluit een eventueel deelvenster voor de vorige omgeving en negeer alsnog binnenkomende antwoorden of fouten. De gebruiker start zelf een verzoek in de nieuwe omgeving.
- **Sneltoets** · Voer het geselecteerde verzoek uit met **⌘↵** of **Ctrl+Enter** als het paneel de focus heeft. De sneltoets werkt buiten de instellingen en het deelvenster.

## Bestandsformaat

| Onderdeel | Gedrag in v1 |
| --- | --- |
| Bestand en blokken | UTF-8. Een losse regel `###` begint een nieuw blok. Lege blokken worden overgeslagen. |
| Verzoekregel | Expliciete methode en absolute HTTP- of HTTPS-URL zonder inloggegevens. Ondersteunde methoden zijn GET, HEAD, POST, PUT, PATCH, DELETE en OPTIONS. Methode is hoofdletterongevoelig en wordt in hoofdletters getoond. |
| Opmerkingen | Lege regels en regels die met `#` beginnen mogen vóór de verzoekregel staan. In de body blijft tekst letterlijk behouden. |
| Headers | Eén `Naam: waarde` per regel na de verzoekregel. Headernamen zijn hoofdletterongevoelig. Bij dubbele headers volgt een validatiefout met het regelnummer. API Client beheert `Content-Length`, `Transfer-Encoding`, `Host`, `Connection`, `Upgrade`, `Expect` en `Trailer`. |
| Body | Na de eerste lege regel volgt de optionele JSON-body. Valideer JSON na variabelesubstitutie. Gebruik `Content-Type: application/json` als een body aanwezig is en deze header ontbreekt. GET en HEAD accepteren geen body. |
| Variabelen | `{{naam}}` gebruikt een gewone waarde. `{{secret.naam}}` gebruikt een lokale geheime waarde. Namen bestaan uit letters, cijfers en underscores en beginnen met een letter. Verwijs alleen naar geheimen in headerwaarden. Gewone variabelen worden letterlijk ingevuld. Gebruik binnen JSON de passende aanhalingstekens en escapes. |
| Validatiefout | Toon het bestand en het regelnummer, waar beschikbaar. Bij ontbrekende variabelen vermeld je hun naam. Versturen kan zodra de fout is opgelost. |

## Instellingen

Open de projectinstellingen vanuit het paneel via **Omgevingen**. Elk project begint met de omgeving **Lokaal** en een lege variabelenlijst. De gebruiker kan omgevingen toevoegen, hernoemen en verwijderen. De laatst gekozen omgeving wordt per project onthouden. Bij verwijdering van de gekozen omgeving selecteert de extensie de eerste overgebleven omgeving. Er blijft altijd minstens één omgeving over.

| Instelling | Standaard en opslag |
| --- | --- |
| Actieve omgeving | **Lokaal**. De gekozen omgeving, omgevingsnamen en gewone variabelen staan in Stellar-projectopslag. |
| Geheime waarden | Leeg. Stel in of verwijder via een afgeschermd wachtwoordveld. Gebruik de Stellar Secrets API met een sleutel per projectwerkmap, omgeving en variabelenaam. Toon na opslag alleen of een waarde is ingesteld. Verwijder bij het wissen van een omgeving ook haar geheimen. |
| Time-out | 30 seconden. Gebruikersinstelling in **Instellingen → Extensies → API Client**, instelbaar van 1 tot 120 seconden. |

Gewone waarden en geheimen worden ingevuld in de hoofdcode van de extensie. Geheime waarden gaan niet terug naar het paneel, de logs of het deelvenster. Een verzoek gebruikt de waarden die bij het starten in de actieve omgeving zijn opgehaald. Een hernoemde omgeving behoudt haar waarden door een vaste interne identificatie. Iedere worktree gebruikt de instellingen van zijn eigen projectpad.

## Uitvoering en response

- Voer verzoeken pas uit na **Uitvoeren**. Elk verzoek wordt één keer uitgevoerd. Toon 3xx-antwoorden rechtstreeks, zodat de uiteindelijke bestemming zichtbaar en expliciet blijft.
- Gebruik de systeemcontrole van TLS-certificaten. Toon bij een verbindings-, certificaat- of time-outfout een korte concrete melding. Bied naast de melding **Opnieuw proberen** aan bij een verbindingsfout of time-out.
- Meet de verstreken tijd tot de antwoordbody is gelezen of de weergavelimiet is bereikt. Toon status, tijd en headers bij alle HTTP-antwoorden, inclusief 4xx en 5xx. Zet een lege body als **Geen inhoud** neer.
- Formatteer geldige JSON. Toon andere tekst als platte tekst, inclusief HTML en ongeldige JSON. Toon bij binaire inhoud **Deze response bevat binaire gegevens** met het bekende inhoudstype.
- Laat de gebruiker de zichtbare responsebody of headers kopiëren vanuit het actieve tabblad.
- Lees voor het paneel maximaal 1 MiB aan responsebody. Markeer afgeknotte uitvoer. Bewaar alleen de laatste response in het geheugen. Projectopslag bevat alleen instellingen en de laatst geopende bestandsverwijzing.
- Scherm geheime waarden die voor het verzoek zijn ingevuld af in responseheaders, tekstuele responsebodies en foutmeldingen voordat gegevens naar het paneel, het deelvenster of de logs gaan. Vervang treffers door `[afgeschermd]`. Controleer bij geldige JSON ook de gedecodeerde sleutels en stringwaarden. Scherm bij een afgeknotte response ook een mogelijk begin van een bekende geheime waarde aan het eind van de zichtbare tekst af.

## Bespreek met agent

1. Open een deelvenster bij **Bespreek met agent**. Laat de gebruiker kiezen uit bestaande chats in het huidige Stellar-venster. Selecteer automatisch bij precies één chat. Toon **Open eerst een chat in dit venster** bij nul chats.
2. Neem standaard de methode, het afgeschermde URL-pad, de status, responstijd en de bestandsnaam met het regelnummer op. URL-gebruikersgegevens, querywaarden en fragment blijven afgeschermd. Request- en responsebody en headers staan standaard uit. Als de gebruiker tekst in de responsebody selecteert en op **Bespreek met agent** klikt, staat alleen dat fragment alvast in het voorbeeld. Neem maximaal 4 KiB per body op.
   Via **Bespreek headers met agent** op het tabblad **Headers** staan alleen de responseheaders alvast aan. De requestheaders zijn afzonderlijk toe te voegen.
3. Scherm bekende geheime headers zoals `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie` en `X-API-Key` af. Vervang bekende waarden uit de geheime variabelen ook in geselecteerde tekst. Toon een bewerkbaar voorbeeld van het uiteindelijke bericht zodat de gebruiker verdere gevoelige inhoud kan weghalen.
4. **Verstuur naar chat** verstuurt het getoonde bericht via de Stellar Chats API. Een bewerkt bericht dat een bekend geheim bevat moet eerst worden gecorrigeerd. **Annuleren** sluit het venster. Een gesloten chat of verzendfout laat het concept staan en toont een melding.

## Stellar-integratie

Gebruik `stellar/extension` vanuit de hoofdcode van de extensie. Koppel paneelacties aan geregistreerde handlers met `commands.register` zodat elke actie de context van het juiste Stellar-venster en project gebruikt.

| Onderdeel | Stellar SDK |
| --- | --- |
| Project en bestand | Lees `project.root` in de handler. Open de bestandskiezer met `dialogs.pickFile` vanuit die map en controleer het opgeloste pad opnieuw bij uitvoering. |
| Projectinstellingen | Gebruik `storage.project.get/set/delete` voor omgevingen, gewone variabelen, de actieve omgeving en het relatieve bestandspad. |
| Geheimen | Gebruik `secrets.get/set/delete` uitsluitend vanuit de hoofdcode. Gebruik een sleutel op basis van het opgeloste projectpad, de vaste omgevings-ID en de variabelenaam. |
| Chats | Gebruik `chats.list()` in de handler van het huidige venster. Roep na bevestiging `chats.send(chatId, bericht)` aan met de gekozen chat-ID en de bevestigde tekst. |

De Stellar-extensiegids voor versie 2.0.15 bevestigt deze SDK-aanroepen. Controleer de integratie bij oplevering in twee Stellar-vensters met verschillende projecten, ieder met een eigen omgeving, geheim en chat.

## Logo en gebruikersteksten

Het logo bestaat uit een afgerond vierkant in donkerblauw `#16324F` met twee lichte pijlen in `#F3F8FF`. De bovenste pijl gaat naar rechts voor het verzoek. De onderste keert naar links terug voor het antwoord. Gebruik een transparante buitenruimte, afmetingen van 256 × 256 pixels en de bestandsnaam `icon.png` voor de catalogus. Gebruik dezelfde pijlen als eenvoudig pictogram in de activiteitenbalk. Controleer het pictogram ook op 16 en 24 pixels in beide thema's.

**Catalogustekst**  
Voer API-verzoeken uit vanuit .http-bestanden, bekijk het antwoord naast je code en bespreek een geselecteerd fragment met je Stellar-agent.

| Moment | Tekst in het paneel |
| --- | --- |
| Omgevingswaarde ontbreekt | Vul deze waarde in bij de instellingen van de gekozen omgeving. |
| Geen verbinding | Kan geen verbinding maken. Controleer of de API draait en of de URL en poort kloppen. |
| Time-out | Het verzoek duurde te lang. Controleer of de API reageert of pas de time-out aan. |
| Delen met een agent | Kies een chat en controleer welke delen van het verzoek en antwoord je deelt. |

De [README](../README.md) bevat het eerste voorbeeld en de FAQ. Voeg bij oplevering de installatie-instructies en één schermafbeelding toe waarop het verzoek en de response tegelijk te zien zijn. Gebruik Nederlandse en Engelse teksten in Stellar.

## Omvang en volgorde

V1 omvat één paneel voor lokaal opgeslagen HTTP-verzoeken, lokale omgevingen, responseweergave en handmatig delen. Bewaar voor een latere versie een grafische verzoekeditor, `.rest`-bestanden, Postman-import, OpenAPI, OAuth, cookiesessies, uitvoergeschiedenis, testasserties, het uitvoeren van collecties en MCP-tools om een agent zelf verzoeken te laten uitvoeren.

1. Bouw de bestandskiezer, blokselectie en validator.
2. Voeg omgevingen, veilige opslag van tokens en HTTP-uitvoering toe.
3. Maak het responsepaneel met foutmeldingen en annuleren.
4. Voeg het deelvenster, logo, vertalingen en de gebruikersteksten toe.

## Klaar voor v1

- Het README-voorbeeld kan blok voor blok worden uitgevoerd tegen een lokale test-API. Zowel een JSON-succesantwoord als een 400-response is leesbaar in het paneel.
- Een onbekende variabele en ongeldige JSON leveren een melding met de locatie op. In beide gevallen vertrekt er geen verzoek.
- Als twee verzoeken met dezelfde methode en URL maar verschillende bodies van plaats wisselen na selectie, vertrekt er geen verzoek totdat de gebruiker opnieuw kiest en op **Uitvoeren** klikt.
- Een time-out, handmatige annulering, redirect en grote response gedragen zich zoals beschreven.
- Een testtoken komt terecht in de bedoelde requestheader. Als de testserver het token terugstuurt in een header en JSON-body, ziet de gebruiker op beide plekken `[afgeschermd]`. Het token ontbreekt ook in de projectopslag, logs en het gedeelde fragment.
- Wisselen van omgeving en project kiest de juiste variabelen. Een token uit project A wordt nooit gebruikt bij een verzoek uit project B. Wisselen van omgeving wist het antwoord, sluit het bijbehorende deelvenster en annuleert een lopend verzoek. Een laat antwoord of late fout uit de vorige omgeving blijft buiten beeld.
- Delen naar één van twee geopende chats levert exact het bevestigde bericht in de gekozen chat op. Annuleren verzendt niets.
