# Bouwplek

Zoek een plek in Nederland, zie de echte omgeving in 3D en zet je ontwerp (IFC, SketchUp, GLB, GLTF of OBJ) erin.

- `index.html`: opmaak en bediening
- `modellen.js`: ontwerpen inlezen uit IFC en SketchUp (SKP, DAE, KMZ)
- `bgt.js`: soorten, randen, parkeervakken en kleuren uit de BGT
- `gevels.js`: straatfoto's om ramen en deuren te meten, en zelf gekozen foto's op een gevel zetten
- `lucht.js`: echte gevels uit gewone luchtfoto's (kijkhoek, steenkleur, ramen en deuren)
- `auto.js`: auto's herkennen op de luchtfoto met een klein netwerk (12.000 gewichten)
- `bijzonder.js`: kerken, torens, molens, kastelen en stadions: herkennen uit TOP10NL en natekenen
- `gebouwen.js`: bibliotheek met 41 gebouwen die zich aanpassen aan breedte, diepte en hoogte
- `app.js`: ophalen van kaartdata, opbouw van de 3D-omgeving en alle functies

De site heeft geen server of sleutel nodig: alle data komt rechtstreeks in de browser binnen. Lokaal draaien: `python3 -m http.server` in deze map.

## Bronnen

| Onderdeel | Bron |
|---|---|
| Gebouwen en daken | 3DBAG (TU Delft, 3DGI), CC BY 4.0 |
| Hoogte en bomen | AHN via PDOK |
| Grond en daktextuur | Luchtfoto Beeldmateriaal.nl via PDOK, CC BY 4.0 |
| Wegen, straatlijnen, parkeervakken, openbaar groen, water, bruggen, lantaarnpalen, hekken | BGT via PDOK |
| Adressen, bouwjaar, gebruik | BAG via PDOK |
| Percelen | Kadastrale kaart via PDOK |
| Bomen, bankjes, hagen, winkels, soort gebouw | OpenStreetMap via Geofabrik, ODbL |
| Kerken, torens, molens, kastelen, stadions: soort en naam | TOP10NL (Kadaster) via PDOK, CC BY 4.0 |
| Bestemming | Ruimtelijke plannen via PDOK |

Gebouwen worden herkend (woning, flat, winkel, horeca, kantoor, bedrijf, school, zorg, kerk, station, enzovoort) uit BAG-gebruiksdoel, OpenStreetMap, bouwjaar en vorm; zie `herken()` in `app.js`. Open de site met `?proef` voor een controleweergave zonder videokaart (`proef.js`).

Gevels: gebouwen staan op luchtfoto's nooit precies recht. `lucht.js` bepaalt per gebouw en per jaar (laatste zes) hoe schuin het erop staat door de dakranden uit 3DBAG over de foto te schuiven, kiest per muur het beste jaar en meet daar steenkleur, ramen en deuren. Muren die in geen enkel jaar zichtbaar zijn, blijven een schatting op bouwjaar, hoogte en breedte. Dezelfde meting legt de dakfoto's recht op de daken en haalt de dubbele dakranden van de grond.

Gemeten ramen, deuren en kleur staan altijd aan. Vrije, precieze 360-gradenfoto's (Panoramax, nu vooral Amsterdam) worden alleen gebruikt om ramen en deuren te meten, en gaan dan voor de luchtfoto. De foto zelf komt niet op de gevel; alleen een foto die iemand zelf kiest komt op de muur.

Foto's onder CC BY-SA vragen naamsvermelding, ook in geëxporteerde beelden en modellen. In de controleweergave telt toets `z` vlakken die precies op elkaar liggen.

## Ontwerp inlezen

| Bestand | Lezer | Let op |
|---|---|---|
| IFC, IFCZIP (IFC2x3, IFC4) | web-ifc 0.0.81 (MPL-2.0) | Terrein (`IfcSite`), ruimtes en sparingen worden niet getekend |
| SKP (SketchUp) | openskp 1.11.0 (MIT) | Verborgen onderdelen en onderdelen op een verborgen tag blijven weg |
| DAE, KMZ (SketchUp-export) | ColladaLoader van three.js | Bij een losse DAE de texturen tegelijk kiezen; een ZIP mag ook |
| GLB, GLTF, OBJ | three.js | Eenheid wordt geraden uit de grootte |

IFC, SKP en DAE geven zelf hun eenheid op, dus daar wordt niets geraden. Ligt een deel tot 5 m onder nul (fundering, kelder), dan komt het nulpunt van de tekening op het maaiveld; bij te stellen met Hoogte. De lezers komen van jsDelivr en worden pas opgehaald als er zo'n bestand gekozen wordt; het bestand zelf blijft in de browser. `openskp` is een nagebouwde lezer voor een gesloten formaat: gaat een SKP mis, exporteer dan als DAE of GLB.

## Hoogtes

Hekken, muurtjes, hagen en overkappingen krijgen de hoogte uit de AHN-meting van 0,5 m. Schuttingen en hagen op erven ontstaan waar op een perceelgrens iets van 0,75 tot 2,7 m hoog staat; infrarood bepaalt of het groen is. Struiken zijn groene plekken van 0,45 tot 2,4 m. Auto's komen uit de luchtfoto en worden daar uit de ondergrond gehaald.

## Details uit de metingen (december 2026)

- **Daken**: wat in het AHN boven het 3DBAG-dak uitsteekt wordt schoorsteen, dakkapel of dakopbouw. De raampjes in dakkapellen zijn ingetekend, niet gemeten.
- **Schuurtjes**: vlakke, rechthoekige, niet-groene hoogtes van 1,7 tot 3,3 m die in geen register staan.
- **Bestrating**: klinkers, tegels en gras volgen `fysiek_voorkomen` uit de BGT; het legpatroon is ingetekend. Stoepranden staan waar rijbaan aan voetpad grenst.
- **Straatlijnen** (vinkje, standaard aan): banden en goten op elke BGT-grens tussen rijbaan, parkeervak, fietspad, stoep, groen en erf. Bogen komen als puntjes op 2 cm binnen en worden eerst versimpeld tot op 2 cm (`rechter`).
- **Parkeervakken**: grenzen tussen los ingemeten vakken komen uit de BGT (bijvoorbeeld Rijssen). Kent de BGT alleen een heel parkeervlak (vaak in Amsterdam), dan is de verdeling geschat uit de maat; die lijnen staan er alleen als de foto op straat uit staat.
- **Openbaar groen**: gras, heesters en lage beplanting volgen `plus_fysiek_voorkomen`. Tik op de grond om te zien wat er volgens de BGT ligt.
- **Straatmeubilair**: abri's, bankjes, bakken, kasten, borden, brievenbussen en fietsenrekken uit de BGT, aangevuld met OpenStreetMap.
- **Avond**: lantaarns en verlichte ramen; welke ramen branden is verzonnen.
- **Bomen volgens het seizoen**: tab Zon, standaard uit.
- **Boom weghalen**: tik op een boom en kies "Haal boom weg". De kroon verdwijnt ook uit de luchtfoto (gevuld met de kleur van het BGT-vlak ernaast). Terugzetten kan per boom of onder Ontwerp; geldt zolang de pagina open is.
- **Zonnepanelen, dakramen en lichtkoepels**: herkend op de luchtfoto's van de laatste drie jaar met een klein eigen netwerk (`dak.js`), daarna als echte panelen op het dakvlak gelegd. Rekent in aparte workers.
- **Pannenkleur**: gemeten op de zonkant van het dak, naast de panelen.
- **Lichte gevels**: elke muur wordt vergeleken met muren die in hetzelfde jaar dezelfde kant op staan. Staat een huis bijna recht onder het vliegtuig, dan is de kleur niet te zien; kies hem dan zelf in het infopaneel (bewaard in de browser). Gemelde kleuren voor iedereen staan in `BEKEND` in `app.js`.
- **Daken voor het hele gebied**: per tegel van binnen naar buiten, tot 320 m van het midden.
- **Winkels**: aantal en plek uit adressen met winkelfunctie (BAG) en zaken uit OpenStreetMap, ook als de zaak op de stoep is ingetekend. De pui komt aan de gevel die op de drukste straat uitkijkt (voetgangersgebied en doorgaande weg gaan voor woonstraat, woonstraat voor achterpad). Pui, etalage, zonwering, terras en uithangbord zijn ingetekend; de naam is echt als OpenStreetMap hem heeft.
- **Niet gemeten gevels** krijgen de kleur van het dichtstbijzijnde gemeten huis van dezelfde soort, grootte en bouwjaar.

## Losse voorwerpen en straatmodellen

- `dingen.js`: alles wat volgens de hoogtemeting (AHN, 0,5 m) uitsteekt en door geen gebouw verklaard wordt, krijgt een soort: zonneveld, overkapping, schuur, haag, schutting, struik, terras of los voorwerp. Zelfde gedachte als de hoogtecontrole in de Rijssen-generator.
- `straatmodellen.js`: terrasset, parasol, bank, afvalbak, fietsnietje, lantaarn, paaltje, schakelkast, laadpaal, kliko, rolcontainer, ondergrondse container, brievenbus en plantenbak, overgezet uit `RijssenStreetPropLibrary.cs` (eigen werk). Geen modellen uit gekochte Unity-pakketten: die mogen niet openbaar op een website staan.
- "Foto op straat en grond" (standaard aan) legt de luchtfoto op straat en grond. Uit: de grond wordt strak getekend uit de topografie.
- `terras.js`: tafels, stoelen, luifels en grote parasols afgelezen van de luchtfoto (8 cm per beeldpunt), met plek, maat en kleur. Bladerdek telt niet mee; daar wordt een foto zonder blad gebruikt. Alleen op openbare bestrating binnen 34 m van horeca.
- Kleur: grond, platte daken en doeken houden de kleur van de luchtfoto. De blauwe zweem uit schaduw wordt eruit gehaald en schaduw wordt niet dubbel getekend.

## Torens, bruggen en details op verzoek

- `toren.js`: kerktorens en dakruiters uit de ruwe hoogtemeting. Bij een gebied groter dan ongeveer 330 m rondom is het hoogteraster te grof; dan haalt `kerkMeting()` per kerk een eigen stukje op 0,5 m op.
- `brug.js`: bogen, vakwerk en tuien uit wat er boven het brugdek uitsteekt. OpenStreetMap (`bridge:structure`) geeft alleen een hint voor het type; plek, lengte en hoogte komen uit de meting. Kleur, hangers en schoren zijn ingetekend. Bogen onder het dek zijn niet te meten en worden niet getekend.
- Geen boom op een vlak bovenvlak (perronkap, dek, dak), naast een brugrand of midden in het water: `gladheid()` in `brug.js`.
- Details (straatmeubilair en terrassen, auto's, zonnepanelen en dakramen) staan standaard uit en worden pas gezocht als het vinkje aan gaat; de keuze blijft in de browser bewaard.

## Bijzondere gebouwen

- Soort en naam komen uit TOP10NL (`typegebouw`, `naam`, `soortnaam`), aangevuld met OpenStreetMap. `kiesPanden()` in `bijzonder.js` zoekt er het BAG-pand bij. TOP10NL bevat soms fouten; de vaste lijst gaat voor.
- **Gemeten**: plek, omtrek, breedte en hoogte (AHN en 3DBAG), het stadiondak en de grootte van het veld.
- **Ingevuld, passend bij de soort**: ramen, steunberen, galmgaten, wijzerplaat, wieken, lichthuis, tribunerijen, stoelkleur en lijnen op het veld. Het infopaneel noemt dat onder "Zelf ingevuld".
- **Kerktorens**: `toren.js` zoekt ze in de hoogtemeting. Mist er een die wel op de kaart staat, dan wordt alleen op die plek opnieuw gezocht.
- **Kastelen** krijgen dikke muren met weinig, kleine kruisvensters, kantelen op vrije buitenmuren en eigen torens (`kasteeltoren`), nagetekend naar foto's van het Muiderslot. De maat van ronde hoektorens komt uit de BAG-omtrek (`torenCirkel`). Steen van voor 1700 is grijsbruin; dat is een schatting. Paleizen en landhuizen vanaf ongeveer 1680 krijgen hoge schuiframen op een rij (`stijlVan` in `app.js`).
- **Stadions**: het veld is het gat in de omtrek van TOP10NL, of de grote lage plek in de hoogtemeting. Losse tribunes rond een veld tellen als een stadion. Bij een dicht dak zonder bekend veld (GelreDome) blijft 3DBAG staan en wordt alleen het gat in het dak gevuld.
- **Vaste lijst** (`BEKEND` in `bijzonder.js`, op BAG-nummer): Domtoren, Euromast en Evoluon, met de hand nagemaakt op bekende maten. Een gebouw toevoegen: BAG-nummer, midden in RD, hoogte en een bouwfunctie.
- `knipBuren()` haalt stukken toren weg die 3DBAG aan een buurhuis geeft.
- **Rond een kerktoren** haalt `torenVoet()` alleen de resten van de oude toren uit 3DBAG weg. Dakvlakken worden niet verbogen; een gat ernaast wordt gedicht in het vlak van het dak. `muurstuk()` laat korte muren doorlopen tot de torenhoek.
- **Materialen**: een kleur kan een oppervlak hebben (`k.m`, nummers in `STOF`): baksteen, natuursteen, tufsteen, lei, riet, hout, beton, zink, panelen, koper. De tekening staat in `STOFGL` in `app.js`; fijne patronen vervagen op afstand.
- **Bekende gebouwen met eigen gevel** (`LANDMARK` in `bijzonder.js`, op RD-punt): steensoort en kleur van muur, toren en lantaarn. Kleuren zijn benaderd. Voor muren zit het materiaal achter de komma van de gevelcode (`STOFDEEL`). Noemt OpenStreetMap natuursteen of tufsteen bij een kerk, dan geldt dat ook.

## Van soort wisselen
- Klik een gebouw aan en kies boven in het paneel een soort en een model. De keuze staat in `localStorage` (`bouwplek-soort`, per BAG-nummer) en blijft na herladen. "Automatisch" zet het herkende gebouw terug.
- `zetType()` verbergt het gemeten gebouw en zet er een model uit `gebouwen.js` neer, passend op de kleinste rechthoek om het grondvlak. Past geen model, dan blijft de gemeten vorm staan en wisselen alleen de gevels.
- Dezelfde modellen zijn onder Ontwerp als los gebouw neer te zetten. Een model toevoegen: een regel in `MODELLEN` met naam, soort, maten en een bouwfunctie.
