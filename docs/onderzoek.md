# API Client voor Stellar Studio

**Extensienaam** API Client  
**Repo** `stellar-api-client`

## Aanleiding

API Client brengt een workflow zoals die van Postman naar Stellar. Je bewaart een API-verzoek in een `.http`-bestand bij je project, voert het uit en bekijkt het antwoord naast je code. Bij een onverwacht antwoord kun je het verzoek en de relevante response meegeven aan de actieve Stellar-chat.

Stellar kan nu al losse verzoeken uitvoeren via de terminal en browserverkeer inspecteren via DevTools. De voorgestelde extensie voegt een paneel toe voor het uitvoeren van opgeslagen verzoeken, het lezen van de response en het delen van geselecteerde informatie met een agent. De bekeken Stellar-catalogus bevatte tijdens het onderzoek geen aparte HTTP-client. [Stellar-catalogus](https://stellarstudio.stersoftware.com/extensions/)

## VS Code Marketplace

| Extensie | Relevantie voor Stellar |
| --- | --- |
| [REST Client](https://marketplace.visualstudio.com/items?itemName=humao.rest-client) | Voert verzoeken uit vanuit `.http`- en `.rest`-bestanden. Ondersteunt meerdere verzoeken per bestand, omgevingsvariabelen en een apart responsepaneel. |
| [Thunder Client](https://marketplace.visualstudio.com/items?itemName=rangav.vscode-thunder-client) | Biedt een grafische API-client met lokaal opgeslagen collecties en een MCP-server voor agents. De maker meldde in de geraadpleegde Marketplace-vermelding ruim 7 miljoen installaties. |

REST Client is de directe referentie voor verzoeken die je samen met de code in Git bewaart. Thunder Client laat zien dat een API-client met agentintegratie al bestaat. Voor Stellar zit de meerwaarde vooral in het overdragen van de context van een concreet verzoek aan de chat waar je al werkt.

## Eerste versie

1. Open een `.http`-bestand uit het actieve project en kies welk verzoek je wilt uitvoeren.
2. Voer een verzoek uit met een HTTP-methode, URL, headers en optionele JSON-body.
3. Toon de statuscode, responstijd, headers en de geformatteerde JSON-response in een paneel.
4. Houd tokens lokaal en verwijs ernaar met variabelen in het gedeelde `.http`-bestand.
5. Voeg **Bespreek met agent** toe. Laat vooraf zien welke delen van het verzoek en de response worden gedeeld. Scherm bekende geheime headers zoals `Authorization`, `Cookie` en `Set-Cookie` af en laat de gebruiker het relevante fragment selecteren.

Een eerste gebruiksscenario is een verzoek naar een lokale ontwikkel-API. Krijg je bijvoorbeeld een `400 Bad Request`, dan deel je de foutmelding en de betreffende velden met de agent die aan die API werkt.

## Bouwspecificatie

De [bouwspecificatie voor v1](ontwerp.md) legt het ondersteunde bestandsformaat, de schermen, instellingen en het delen met de chat vast.
