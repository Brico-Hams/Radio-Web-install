# Fuentes SarahRoseLives para Radio-Web-install y Android

Fecha: 2026-12-07. Referencias para CPS web, cliente Android, APRS/Bluetooth/KISS y análisis de radios. Esta ficha no copia código.

| Fuente | Utilidad declarada | Licencia | Ruta de evaluación |
|---|---|---|---|
| [PocketDigi](https://github.com/SarahRoseLives/PocketDigi) | Android/Dart, TNC KISS Bluetooth, digipeater APRS/iGate, GPS y beacons. | No se encontró LICENSE raíz. | Documentar secuencia KISS, manejo BT/GPS y controles TX como requisitos; no copiar. |
| [APRSMessenger](https://github.com/SarahRoseLives/APRSMessenger) | Cliente APRS.Chat en Dart. | No confirmada. | Referencia para UX/mensajería; revisar dependencias y licencia antes de reutilizar. |
| [APRSDart](https://github.com/SarahRoseLives/APRSDart) | Biblioteca/implementación APRS Dart (repo pequeño). | No confirmada. | Verificar si es código o scaffold; no copiar. |
| [multimon_android](https://github.com/SarahRoseLives/multimon_android) | Decodificación de señales/telemetría en Android. | Pendiente. | Evaluar modo RX después de identificar fuente upstream y licencia. |
| [Pocket25](https://github.com/SarahRoseLives/Pocket25) | Monitor Android P25/trunking con RTL-SDR USB y RTL_TCP, basado en DSD-Neo. | GPL-3.0. | Mantener como app/proceso GPL independiente si se adopta. |
| [PocketAERO](https://github.com/SarahRoseLives/PocketAERO) | Decoder Inmarsat-AERO para Android/RTL-SDR USB OTG. | GPL-3.0. | Módulo aparte de monitor L-band; no CPS ni QO-100. |
| [P32](https://github.com/SarahRoseLives/P32) | Firmware y web installer para DM-32UV. | MIT. | Referencia de flasheo/backup local; soporte exclusivo del modelo y codec. |
| [DM32EMU](https://github.com/SarahRoseLives/DM32EMU) | Emulador DM-32UV sin radio. | MIT. | Herramienta de test de escritorio, no dentro del APK y no reemplaza test RF. |

## Requisitos para integración futura

- Distinguir Bluetooth clásico/KISS, BLE, USB OTG serial y Web Serial del navegador: no son el mismo transporte/protocolo.
- Mostrar radio/adaptador, permisos Android, baud/servicio, reconexión y estado del enlace; confirmar explícitamente toda acción PTT.
- Mantener copia y flasheo local si el firmware incluye codec privado; no subir backups, codeplugs ni codec del usuario.
- Crear matriz de soporte por radio/revisión. No reutilizar métodos de actualización DM-32 para RT-950/Quansheng u otro equipo sin análisis eléctrico/protocolo.