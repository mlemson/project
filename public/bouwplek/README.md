# Bouwplek

Zoek een plek in Nederland, zie de echte omgeving in 3D en zet je ontwerp (GLB, GLTF of OBJ) erin.

- `index.html`: opmaak en bediening
- `gevels.js`: echte gevels uit 360-gradenfoto's en eigen foto's
- `app.js`: ophalen van kaartdata, opbouw van de 3D-omgeving en alle functies

De site heeft geen server of sleutel nodig: alle data komt rechtstreeks in de browser binnen. Lokaal draaien: `python3 -m http.server` in deze map.

## Bronnen

| Onderdeel | Bron |
|---|---|
| Gebouwen en daken | 3DBAG (TU Delft, 3DGI), CC BY 4.0 |
| Hoogte en bomen | AHN via PDOK |
| Grond en daktextuur | Luchtfoto Beeldmateriaal.nl via PDOK, CC BY 4.0 |
| Wegen, water, bruggen, lantaarnpalen, hekken | BGT via PDOK |
| Adressen, bouwjaar, gebruik | BAG via PDOK |
| Percelen | Kadastrale kaart via PDOK |
| Bomen, bankjes, hagen, winkels, soort gebouw | OpenStreetMap via Geofabrik, ODbL |
| Gevelfoto's (nu alleen Amsterdam) | Gemeente Amsterdam via Panoramax, CC BY-SA 4.0 |
| Bestemming | Ruimtelijke plannen via PDOK |

Gebouwen worden herkend (woning, flat, winkel, horeca, kantoor, bedrijf, school, zorg, kerk, station, enzovoort) uit BAG-gebruiksdoel, OpenStreetMap, bouwjaar en vorm; zie `herken()` in `app.js`. Open de site met `?proef` voor een controleweergave zonder videokaart (`proef.js`).

Gevels (steenkleur, ramen, deuren) zijn een benadering op basis van bouwjaar, hoogte en breedte, behalve waar een echte gevelfoto is geplaatst. Foto's onder CC BY-SA vragen naamsvermelding, ook in geëxporteerde beelden en modellen.
