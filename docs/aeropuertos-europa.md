# Aeropuertos europeos en RadiCodex

BricoHams · RADIOAFICIÓN · HAZLO TÚ MISMO · https://bricohams.org
Autores: Anatol EA5KAO, Diego EA5JEF, Pedro Roca Molina. Build no oficial y modificado; no implica respaldo de terceros.

Las frecuencias aeronáuticas vienen de OurAirports (dominio público, `data/channel-templates/<CC>-airports.json`)
y se cargan **solo en recepción** (AM, TX bloqueado). Ninguna frecuencia, tono ni región se inventa.

## Países sin plantilla de repetidores

Antes, un país sin plantilla de repetidores no ofrecía aeropuertos. Ahora el fichero de aeropuertos es
autosuficiente: lleva su propio `regions[]` (centro = media de las coordenadas de sus aeropuertos; el grupo
`<CC>-NONE` "Sin región" recoge los aeropuertos sin región utilizable) y el cargador
(`resolveCountryTemplate` en `channel-templates.js`, `ChannelTemplates.dataset` en Android) construye una plantilla de
país con `airportsOnly: true` y **cero canales de repetidor** (no hay entradas vacías ni falsas).

`data/channel-templates/availability.json` (generado con `node scripts/build-template-availability.cjs`) lista los países
disponibles y los que no tienen datos. Web, escritorio y Android lo leen; `tests/airport-countries-everywhere.test.cjs`
falla si un país disponible falta en alguna de las tres compilaciones.

Países solo con aeropuertos: AL AM AZ BA BG BY FI FO GE GG GI GR IM IS JE LT LU LV MD RO SK TR UA XK.
Sin datos de origen (no disponibles): AD LI MC VA.

Regenerar: `node scripts/import-airport-templates.cjs` (usa solo datos locales) y luego `node scripts/build-template-availability.cjs`.
