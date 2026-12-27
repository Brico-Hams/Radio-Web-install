# Quansheng UV-K5 V3 / UV-K1: paquetes v7 y v8 (beta)

Edición BricoHams sobre [F4HWN](https://github.com/armel/uv-k1-k5v3-firmware-custom) v7.0.0 (`f6f34cbc`) y v8.0.0 (`11dae87e`).
La v7 no se ha arrancado en ninguna radio. La v6.3.0 de `precompiled/` sigue siendo la que ofrece la web por defecto.

**Prueba en un UV-K5 V3 (27-12-2026):** `bricohams.fusion.v8.0.0.bin` grabado por DFU desde la v6.1.0 arranca, responde al PC y
carga sus recursos. Los cuatro paquetes v8 están en los slots 1 a 4 con el CRC de la imagen y los recursos validados por la radio.
Los canales y la calibración son los mismos que antes. El titular de la radio ha arrancado los cuatro slots: la versión, los textos y
la recepción son correctos. **Falta** probar la transmisión y los módulos (CAT de satélites, ARDF y espectro). Los `.build-info.json`
siguen con `hardwareBootTested: false`, porque se generan al compilar.

El 27-12-2026 se rehicieron los seis paquetes con módulo (ARDF, satélites, espectro): el altavoz vuelve tras transmitir desde CAT, la
doble escucha no mueve la radio guiada por el ordenador, la ganancia se recupera al salir y la potencia sigue la banda de subida.

| Paquete | Base | Módulo |
| --- | --- | --- |
| `bricohams.fusion.v7.0.0.bin` | v7 Fusion | - |
| `bricohams.service.v7.0.0.bin` | v7 Service | - |
| `bricohams.service.ardf.v7.0.0.bin` | v7 Service | ARDF |
| `bricohams.service.satellite.v7.0.0.bin` | v7 Service | Satélites |
| `bricohams.service.spectrum.v7.0.0.bin` | v7 Service | Espectro |
| `bricohams.fusion.v8.0.0.bin` | v8 Fusion | - |
| `bricohams.fusion.ardf.v8.0.0.bin` | v8 Fusion | ARDF |
| `bricohams.fusion.satellite.v8.0.0.bin` | v8 Fusion | Satélites |
| `bricohams.fusion.spectrum.v8.0.0.bin` | v8 Fusion | Espectro |

## Instalar

Son paquetes completos (imagen y recursos FWA1), no imágenes sueltas: no los grabes con un programador para v6. En la web,
**Herramientas propias Bricohams > Firmware principal / DFU propio**, y después **Recursos externos v7/v8** con el mismo
archivo. Hace falta un respaldo completo.

Los slots 1 a 4 solo admiten paquetes v7/v8 cuando la radio ya funciona con v7 o v8: primero la memoria principal, luego los slots.
Cada slot necesita una conexión y un respaldo nuevos. Las aplicaciones de la v6 no sirven en la v8; las suyas (espectro, radio FM,
juegos...) se instalan con UV Studio. Pasos: `docs/AYUDA-QUANSHENG.md`. Para volver atrás, graba la v6.3.0.

## Verificar

Cada `.bin` lleva su firma Ed25519 (`.sig`), igual que `SHA256SUMS`:

    node scripts/sign-firmware.cjs verify --dir firmware/quansheng-v7-v8 --public-key 1639849d1fae8c6e2c0cd9f78be554a282ac81c11d40dbc02a4ceb8484799fb1

## Reconstruir

El código fuente son esos commits de F4HWN más la integración de este repositorio (`scripts/build-bricohams.cjs`,
`scripts/bricohams-modules.cjs`, `firmware/`). Con Arm GNU 13.3.rel1 sale el mismo archivo byte a byte; las opciones de cada
uno están en su `.build-info.json`. Licencias: `LICENSE`, `NOTICE` (Apache-2.0, F4HWN), `BRICOHAMS-LICENSE` (GPL-3.0-or-later)
y `MODULE-NOTICE.txt`.
