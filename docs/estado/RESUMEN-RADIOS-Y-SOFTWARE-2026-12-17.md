# Resumen de radios y funciones de RadiCodex by BricoHams — 2026-12-17

Estado en `main` = `762175da`. Las cifras salen del propio código (`supportMatrix` de `radio-settings.cjs` y
`data/remote-feature-parity.json`), no de memoria. «Implementado» significa cubierto por los tests del repositorio;
la verificación en una radio real se indica aparte.

## 1. Radios del catálogo (67)

### Control remoto (CAT, audio, TX) — 73 filas de paridad

| Familia | Filas | Qué cubre |
| --- | --- | --- |
| Hamlib con TX | 41 | Frecuencia/modo, VFO/split, PTT, S-meter, medidores de TX, sintonía, audio RX/TX, cascada, rotor, accesorios |
| Hamlib beta | 22 | Lo mismo, con capacidades que se detectan en vivo |
| Hamlib solo RX | 1 | Receptor (IC-R8600) |
| FTX-1 nativo | 1 | Camino CAT propio y completo |
| Xiegu CI-V / Quansheng CAT | 2 | Puente CAT (G106, Quansheng) |
| Solo Android local | 6 | Codeplug y CAT local, sin estación remota |

### Menús de la radio en remoto

| Fabricante | Radio | Ajustes legibles | Escribibles |
| --- | --- | ---: | ---: |
| Yaesu | FTX-1 | 403 | 203 |
| Yaesu | FT-710 | 302 | 184 |
| Yaesu | FTDX10 | 203 | 94 |
| Yaesu | FTDX1200 | 202 | 155 |
| Yaesu | FTDX3000 | 202 | 0 |
| Yaesu | FTDX101D / FTDX101MP | 199 | 120 |
| Yaesu | FTDX5000 | 182 | 140 |
| Yaesu | FTDX9000 | 182 | 92 |
| Yaesu | FT-891 | 165 | 80 |
| Yaesu | FT-991A | 159 | 107 |
| Yaesu | FT-991 | 157 | 107 |
| Yaesu | FT-2000 | 155 | 80 |
| Yaesu | FT-950 | 124 | 0 |
| Yaesu | FT-450D | 64 | 32 |
| Kenwood | TS-990S | 183 | 28 |
| Kenwood | TS-890S | 153 | 37 |
| Elecraft | K4 | 89 | 0 |
| Elecraft | K3S | 15 | 0 |
| Icom | IC-705 | 73 | 39 |
| Icom | IC-7300 | 1 | 0 |
| QRP Labs | QMX / QMX+ | menú leído de la radio | según la radio |
| QRP Labs | QCX / QDX | menú leído de la radio | según la radio |

«0 escribibles» = sin rango documentado por el fabricante: se lee pero no se escribe en remoto (regla de seguridad).

### Sin menú remoto (pendiente de fuente CAT de menús)

Tienen control remoto por Hamlib (frecuencia, modo, PTT, medidores, audio), pero no menú:

- **Icom:** IC-7100, IC-7200, IC-7300MK2, IC-7410, IC-7600, IC-7610, IC-7700, IC-7760, IC-7800, IC-7850/7851, IC-905,
  IC-9100, IC-9700, IC-R8600.
- **FlexRadio:** FLEX-6400/6400M/6600/6600M/6700, FLEX-8400/8400M/8600/8600M, AURORA-510/510M/520/520M.
- **Kenwood:** TS-590S, TS-590SG (falta el manual CAT), TH-D75.
- **Yaesu:** FT-450, FT-817/817ND, FT-818ND, FT-857/857D, FT-897/897D.
- **Otros:** (tr)uSDX, Hermes Lite 2, Xiegu G90/G90S, X6100, X6200, X5105, G106/G106C, RT-S10, TNC KISS por TCP.

### Radios de codeplug (programación local por USB, sin CAT remoto)

Quansheng UV-K5 / UV-K1 (F4HWN), familia OpenGD77 (GD-77, DM-1801, RD-5R, MD-9600, MD-UV380, MD-380, DM-1701,
MD-2017, DM-32, UV008), AnyTone AT-D878UV, TK11, Radtel RT-950.

## 2. Software

### RadiCodex web y escritorio (Windows, Linux, macOS, FreeBSD)

- **Firmware:** catálogo precompilado firmado, instalador con copia previa obligatoria, firmwares ARDF, Satélites y
  Espectro (Quansheng), descargas oficiales, Atlas UV-K5 v3, F4HWN (presets, opciones, apps Labs), egzumer.
- **Programación:**
  - lectura de codeplug y calibración en OpenGD77 (MK22, STM32) y DM-32/UV008, con la escritura bloqueada por la
    política de respaldo;
  - slots y bancos de Quansheng F4HWN, solo tras una copia verificada;
  - AnyTone (beta), DM32 backup, CHIRP (Spain).
- **Datos para el codeplug:** contactos RadioID, repetidores RepeaterBook, plantillas de canales por país,
  satélites y próximos pases.
- **Herramientas:**
  - calculadoras de radio con gráficos;
  - diseño de antenas HF y de satélite;
  - ferritas;
  - herramienta QMX por USB;
  - diagnóstico anónimo;
  - ayuda FTX-1.
- **Idiomas:** ayuda y controles en español, inglés, francés, alemán e italiano.
- **Actualización:** OTA con verificación de firma.

### Estación remota

- **Agente de estación:** Windows (MSI/MSIX), Linux (servicio systemd), macOS (launchd), Raspberry Pi y Android
  (station-agent).
  - Puede ser el cliente completo con el agente activado o un paquete solo de agente.
- **Multioperador v2:**
  - varias radios por estación;
  - alta de operadores con QR, invitaciones y permisos por radio (escuchar, controlar, transmitir, potencia máxima);
  - relé propio en un VPS para acceso desde fuera;
  - emparejamiento privado por Tor;
  - HTTPS en la LAN.
- **Operación:**
  - CAT: frecuencia, modo, VFO y split;
  - PTT con TOT por radio;
  - medidores normalizados y comprobación de sintonía;
  - audio RX/TX estable;
  - cascada;
  - rotor;
  - accesorios;
  - FoxSDR integrado;
  - modos digitales FT8/FT4 y órdenes WSJT-X limitadas;
  - libro de guardia (QSO, ADIF, QRZ, LoTW), memorias CW, DX cluster.
- **Seguridad de TX:**
  - la TX remota se activa por radio, con potencia nominal y tres declaraciones del titular;
  - límites de potencia y bloqueos de banda;
  - Dry TX y TX-52;
  - parada de emergencia;
  - auditoría de cada TX;
  - la potencia nunca se cambia en remoto.
- **Preflight por radio:**
  - el titular, presente y con carga ficticia, prueba la RX, el menú y cada modo de TX;
  - sin un preflight validado, la radio no transmite en remoto en ese modo;
  - el informe se exporta en JSON o Markdown.
- **Panel de administración:**
  - identidades con Google o Microsoft;
  - auditoría;
  - preflight;
  - configuración de TX.
- **Clientes:** navegador (web, tablet, iPhone/iPad) y RadiCodex Android (app unificada).

### Android (RadiCodex by BricoHams)

- **Local:** CAT por USB, codeplugs y firmware.
- **Remoto:** cliente v2 de la estación, y agente de estación en el propio móvil.
- **Diagnóstico:** diagnóstico anónimo.
- **Distribución:** sabores F-Droid y Play; actualización OTA.

## 3. Verificación en hardware

- **Equipos disponibles en el banco del titular:** FTX-1 (100 W, pruebas a ≤10 W), QMX+, (tr)uSDX y MD-9600.
- **Pendiente con el titular delante:**
  - primer preflight real del FTX-1 con carga ficticia;
  - lectura de la potencia del FTX-1;
  - escritura de AGC;
  - menú del K3S en una radio real.
- **Sin probar:** la tarjeta del preflight en el navegador.

## 4. Pendiente

1. Menú del TS-590S/SG (necesita el manual CAT).
2. KX3 y KX2 (no están en el catálogo).
3. Rangos del K3S para poder activar las escrituras (aprendidos en la radio).
4. Decisiones del titular:
   - `copilot login`;
   - declaraciones de TX;
   - CW y MD-9600;
   - cambio del PIN de pruebas;
   - certificados y secretos de firma.
