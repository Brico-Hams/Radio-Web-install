# Guía de arquitectura de RadiCodex

BricoHams · RADIOAFICIÓN, HAZLO TÚ MISMO · https://bricohams.org

**Punto de entrada para los equipos de desarrollo.** Explica las partes del proyecto, cómo se conectan y qué documento
leer en cada caso. Los detalles de cada función están en los documentos enlazados. Estado de `main` a 2026-11-30.

## 1. Mapa general

```mermaid
flowchart TB
  subgraph RC["RadiCodex"]
    WEB["Web (GitHub Pages)<br/>solo archivos estáticos"]
    DESK["Escritorio<br/>server.cjs · 127.0.0.1:8787"]
    AND["Android<br/>módulo :app"]
  end
  subgraph REM["Estación remota"]
    SUP["Supervisor Node<br/>remote-station.cjs"]
    AG["Agente Node (Remote shack)<br/>remote-agent.cjs · 8788"]
    PYH["Coordinador Python · 8790"]
    PYA["Agente Python · 8791"]
    USB["App Android station-agent<br/>USB, solo lectura"]
    REL["Relay propio opcional<br/>remote-relay.cjs"]
  end
  RIG[("Radio")]
  FW["Firmware de la radio"]
  WEB -- "USB del navegador" --> RIG
  DESK -- "USB del navegador" --> RIG
  AND -- "USB · Bluetooth" --> RIG
  DESK --> SUP --> AG
  SUP -- "inicia" --> HL["rigctld 4532 · rotctld 4533"]
  AG --> HL --> RIG
  AND -- "HTTPS con huella" --> AG
  AND -- "HTTPS" --> REL
  AG -- "conexión saliente" --> REL
  AND -- "HTTPS" --> PYH --> PYA --> RIG
  USB -- "WSS saliente" --> PYH
  USB -- "USB" --> RIG
  FW --- RIG
```

| Parte | Código | Documentación |
|---|---|---|
| Web y escritorio | `server.cjs`, `app.js`, `radio-ui.js`, conectores `*-connector.js` | [Arquitectura](ARCHITECTURE.md) · [Mapa de módulos](MAPA-TECNICO-PROYECTO.md) |
| Estación y agente Node | `remote-station.cjs`, `remote-agent.cjs`, otros `remote-*.cjs`, `station-*.cjs` | [Código Node](codigo/NODE-AGENTE-Y-ESCRITORIO.md) · [Estación remota](REMOTE_STATION.md) |
| Coordinador y agente Python | `remote-station/bricoham_remote_station`, `remote-station/bricoham_station_agent` | [Código Python](codigo/PYTHON-ESTACION-REMOTA.md) · [Arquitectura Python](../remote-station/docs/arquitectura.md) |
| Consola web, Android e iOS | `remote-station/apps/web-console` (React y Capacitor) | [Android y consola web](codigo/ANDROID-Y-CONSOLA-WEB.md) |
| App Android de RadiCodex | `android/app`, `station-core` y `station-agent` | [Android y consola web](codigo/ANDROID-Y-CONSOLA-WEB.md) · [Funciones](ANDROID.md) |
| Ferrite (RT-950 Pro) | `ferrite-*.js` y `org.bricohams.radiolink` | [Web](ferrite/WEB.md) · [Contrato](ferrite/FERRITE_CONTRACT.md) · [Satélites](ferrite/SATELLITE_MODULE.md) |
| Firmware Quansheng | `firmware/`, `precompiled/` | [Firmware BricoHams](BRICOHAMS-FIRMWARE.md) |

## 2. RadiCodex de escritorio y web

El **mismo código** funciona de dos formas. Al iniciar, `runtime-mode.js` lee `runtime.json`. Solo `{"mode":"local"}`
activa el modo de escritorio; en cualquier otro caso se usa el modo web.

| | Web | Escritorio |
|---|---|---|
| Servidor | Ninguno, solo archivos estáticos | `server.cjs`, **solo en `127.0.0.1`** |
| Conexión con la radio | WebUSB, Web Serial o Web Bluetooth, según la función | Igual, desde el navegador |
| Catálogos y descargas | Datos públicos. Algunos archivos los elige el usuario | `data-service.cjs` y `firmware-service.cjs` |
| Estación remota Node | No | Sí, mediante `/api/remote/*` |

**La programación de radios se hace en el navegador, no en el servidor.** El orden es: identificar la radio, hacer una
copia, comprobarla y, solo entonces, permitir la escritura. Al desconectar la radio se pierde ese permiso. `server.cjs`
solo sirve los archivos de una lista. Un archivo nuevo debe añadirse también a las listas del instalador.

## 3. Estación remota: hay cuatro líneas distintas

**No son intercambiables.** Cada una tiene sus claves, puertos y protecciones. No se puede suponer que una protección de
una exista en otra.

| Línea | Qué es | Estado |
|---|---|---|
| **A. Remote shack (Node)** | Agente `remote-agent.cjs` con Hamlib y su propia consola (`remote.html`). Android la abre con `RemoteShackActivity` | En `main`. La TX está apagada por defecto |
| **B. Coordinador y agente Python** | Dos programas, con la consola React. Android abre esa consola con `RemoteStationActivity` | En `main`, independiente de A |
| **C. Protocolo v2 con broker** | Cliente Android (`RemoteStationV2Activity`, `RemoteV2.kt`) y módulos web `ferrite-remote*.js`. El agente está en un repositorio privado. **El cliente Android no tiene ninguna función de PTT** | Prototipo |
| **D. Modo multioperador** | Nuevo modo de la línea A: operadores, varios clientes, turnos y varios equipos | **En desarrollo, fuera de `main`.** Lee la sección 5 |

### 3.1 Línea A: cómo funciona

```mermaid
sequenceDiagram
  participant N as Consola o app Android
  participant A as remote-agent.cjs
  participant T as Comprobaciones de TX
  participant H as rigctld
  participant R as Radio
  N->>A: Acceso con clave de propietario o invitado
  A-->>N: Estado (eventos) y audio RX (WebSocket)
  N->>A: Cambio de frecuencia
  A->>A: Permiso y control de un solo operador
  A->>H: Orden
  H->>R: CAT
  N->>A: PTT (solo si la TX está activada en el PC)
  A->>T: Permisos, banda, lecturas y otros bloqueos
  T-->>A: Permitido o rechazado
  A->>H: PTT activado
  loop Mientras se transmite
    N->>A: Señal del cliente
  end
  Note over A: Si no llega una señal en 1 segundo, se suelta el PTT
```

| Archivo | Función |
|---|---|
| `remote-station.cjs` | Configura la estación. Inicia y vigila `rigctld` y `rotctld`, y detiene la radio en una emergencia |
| `remote-agent.cjs` | Acceso, control, órdenes, PTT, eventos y audio |
| `rigctld-client.cjs` | Comunicación con Hamlib. Da prioridad a las órdenes de parada |
| `remote-txsafety.cjs`, `remote-meters.cjs` | Bloqueo fuera de banda, TX sin operador y control de la sintonía |
| `remote-ops.cjs` | Invitados, límites y registro de transmisiones |
| `remote-tls.cjs`, `remote-ws.cjs`, `remote-audio.cjs` | Certificado, WebSocket y audio con `ffmpeg` |
| `remote-cw.cjs`, `remote-rotor.cjs`, `remote-ftx.cjs`, `remote-qsl.cjs` | CW, rotor, recepción de FT8 y libro de contactos |
| `station-accessories.cjs`, `station-devices.cjs`, `smartsdr-core.cjs` | Acoplador, amplificador, otros dispositivos y FlexRadio |
| `remote-relay.cjs` | Relay propio opcional. **No cifra de extremo a extremo:** quien lo gestione podría ver el audio y las claves |

| Límite en `remote-agent.cjs` | Valor |
|---|---|
| Tiempo máximo sin señal durante la TX (`HEARTBEAT_TIMEOUT_MS`) | 1000 ms |
| Tiempo para mantener el control sin actividad (`CONTROL_IDLE_MS`) | 30 s |
| Tamaño máximo de las peticiones normales (`BODY_LIMIT`) | 4096 bytes |
| Órdenes por segundo (`CMD_RATE_LIMIT`); soltar el PTT, detener el CW y poner el amplificador en espera no tienen límite | 20 |
| Conexiones de audio (`AUDIO_MAX_CLIENTS`) | 8 |
| Audio | Opus, 48 kHz, mono, bloques de 20 ms |
| Tiempo máximo de transmisión (`txLimitSeconds`) | 180 s por defecto |

**La TX solo se activa en el PC de la radio**, con `txEnabled: true` en su configuración o con `--allow-tx`. Ningún
cliente puede activarla a distancia. El límite de tiempo solo se aplica a las transmisiones que inicia el agente, no a las
que se hagan desde el panel, con un pedal o con otro programa.

### 3.2 Línea B: Python

El **coordinador** identifica a los usuarios y ofrece la consola y el libro de contactos. No accede directamente a la
radio. El **agente** controla la radio, el audio, el rotor y los accesorios. La app `station-agent` envía datos de solo
lectura desde una radio USB, mediante una conexión saliente. Los puertos, permisos y funciones están en
[Código Python](codigo/PYTHON-ESTACION-REMOTA.md).

### 3.3 Reglas de seguridad comunes

1. El programa **no inicia transmisiones por su cuenta**. Debe pedirlo un operador autorizado.
2. Si hay dudas o falla la comunicación, **se vuelve a recepción o no se permite transmitir**.
3. Las órdenes de parada nunca dependen de que otro sistema responda bien.
4. Un cliente o un permiso remoto no puede activar la TX del agente.
5. Si el PC se apaga, el programa no puede enviar la orden de parada. **No sustituye las protecciones físicas.**
6. Que las pruebas pasen no significa que se haya probado una radio real.

## 4. App Android

Versión `1.6.0`, Android 8 (API 26) o posterior. Hay dos variantes: `github` y `fdroid`.

| Módulo | Función |
|---|---|
| `:app` | Aplicación principal `org.bricohams.radicodex` |
| `:station-core` | Código compartido por las dos aplicaciones |
| `:station-agent` | Aplicación independiente que lee una radio por USB. **No la controla** |

```mermaid
flowchart LR
  M["MainActivity"]
  M --> SH["RemoteShackActivity<br/>línea A"] --> NA["Agente Node"]
  M --> RS["RemoteStationActivity<br/>línea B"] --> PY["Coordinador Python"]
  M --> V2["RemoteStationV2Activity<br/>línea C"] --> BR["Broker"]
  M --> FL["FerriteLinkActivity<br/>Bluetooth"] --> R9["RT-950 Pro"]
  M --> USB["Radios USB<br/>CAT, canales y copias"]
  M --> SAT["Satélites, rotor y antenas"]
  M --> DIG["FT8, FT4, ACARS, SSTV y CW"]
  M --> FOX["ARDF y Fox Hunt"]
```

El diagrama muestra las funciones principales. Algunas se abren desde otros menús.

| Paquete | Contenido |
|---|---|
| `org.bricohams.radio` | Pantallas, radios USB y Bluetooth, satélites, rotor, SSTV, ARDF, antenas y estaciones remotas A y B |
| `org.bricohams.radiolink` | Ferrite por Bluetooth: conexión, pantalla, canales, paquetes FPKG y copias. También incluye el cliente de la línea C |
| `org.bricohams.ferrite.sat` | Órbitas, pases y corrección Doppler |
| `org.bricohams.foxhunt` | Juego Fox Hunt |
| `org.bricohams.digital` | Códigos y decodificadores digitales |

- **Estaciones remotas A y B:** Android muestra la consola de la estación en un `WebView` con acceso limitado. Para la
  línea A, guarda **una sola estación** y comprueba la huella de su **certificado**. Por eso, si el certificado cambia,
  hay que volver a emparejar el móvil. Si se usa el relay, se comprueba su certificado como en cualquier sitio web.
- **Credenciales:** la estación de la línea A se guarda en las preferencias privadas, no en Android Keystore. Las
  copias de seguridad de Android están desactivadas. La línea D cambiará este sistema.
- **Al salir de la pantalla:** la app pide a la consola que suelte el PTT. El límite de 1 segundo del agente también se
  aplica si el móvil se desconecta.

## 5. Modo multioperador (línea D)

**No está en `main` y no se debe usar con una radio real.** El diseño está aprobado. En la primera fase, este modo no
puede transmitir.

```mermaid
flowchart LR
  C["Cliente con su propia clave"] -- "1. código y número de 6 cifras" --> AU["remote-auth.cjs<br/>altas y sesiones de 10 min"]
  ADM["Administrador en el PC"] -- "2. confirma el número" --> AU
  AU --> AC["remote-access.cjs<br/>operadores, clientes y permisos"]
  AC --> F["remote-files.cjs<br/>guardado seguro"]
  T["remote-tls.cjs<br/>clave estable del agente"] --> AU
  AU -.-> AG["remote-agent.cjs<br/>tarea 4, sin terminar"]
```

| Rama | Contenido |
|---|---|
| [`feat/multiop-phase1`](https://github.com/Brico-Hams/Radio-Web-install/tree/feat/multiop-phase1) | Tareas 1 a 3 revisadas, diseño, plan y [guía para continuar](https://github.com/Brico-Hams/Radio-Web-install/blob/feat/multiop-phase1/docs/superpowers/2026-11-30-traspaso-fase-1.md) |
| [`wip/multiop-task-4`](https://github.com/Brico-Hams/Radio-Web-install/tree/wip/multiop-task-4) | Tarea 4 **sin terminar ni revisar** |

Los archivos `remote-auth.cjs`, `remote-access.cjs` y `remote-files.cjs` solo están en esas ramas. Los mensajes que deben
usar Node y Android se definen en `tests/fixtures/remote-auth-v2.json`. Aunque compartan el nombre «v2», **el modo
multioperador y la línea C usan protocolos distintos e incompatibles.**

## 6. Firmware

| Radio | Código |
|---|---|
| **Quansheng UV-K1 y UV-K5 V3**, versiones públicas | `firmware/` y `precompiled/`, con archivos firmados. [Documentación](BRICOHAMS-FIRMWARE.md) |
| **RT-950 Pro, RT90 y Quansheng**, versiones corregidas de prueba | Parches, binarios y documentación en el repositorio privado `bricohams-firmware`, carpeta `custom/`. Hace falta acceso |

Las versiones privadas **son de prueba**. Que un firmware se haya compilado no significa que se pueda instalar. Antes de
instalarlo, hay que leer su estado, comprobar el archivo y hacer una copia completa de esa radio. La calibración es única
de cada radio: **no se comparte ni se copia a otra**.

## 7. Compilar y probar

| Parte | Comando, desde la raíz |
|---|---|
| Web, escritorio y agente Node (Node 22 o posterior) | `npm test` y `npm run check` |
| Iniciar el escritorio | `npm start` |
| Iniciar solo el agente Node. **Por defecto se conecta a `rigctld` en el puerto 4532** | `npm run remote` |
| Android | `bash android/gradlew -p android :app:testGithubDebugUnitTest :app:assembleGithubDebug` |
| Python y consola web | Instrucciones en [`remote-station/README.md`](../remote-station/README.md) |

GitHub ejecuta otras comprobaciones en `.github/workflows/`. **Un push a `main` también publica la web.** Antes de
combinar un cambio en la estación remota, hay que comprobar los resultados de `remote-station.yml` y, si cambia Android,
los de `android.yml`.

## 8. Dónde hacer cada cambio

| Cambio | Empieza por |
|---|---|
| Añadir una radio de Hamlib | `data/remote-station-catalog.json` y sus pruebas. Se indica como no probada hasta comprobarla en la radio |
| Añadir una ruta al agente Node | `handleApi` en `remote-agent.cjs`. Comprueba la identidad, los permisos, el tamaño y las órdenes de parada |
| Cambiar algo que pueda transmitir | Lee la sección 3.3. Necesita pruebas de los fallos, revisión independiente y permiso antes de usar una radio |
| Cambiar la consola remota | `remote-ui.js` y `remote.html`. También la muestra la app Android |
| Añadir una pantalla Android | `:app`, con textos en todos los idiomas y pruebas |
| Cambiar Ferrite por Bluetooth | `ferrite-*.js` y `radiolink`. Los dos deben cumplir [el contrato](ferrite/FERRITE_CONTRACT.md) |
| Añadir un archivo Node | `package.json` y `scripts/build-installers.sh`. Si lo usa el navegador, también la lista de archivos del servidor |

## 9. Limitaciones conocidas

- **`POST /api/rotor` no comprueba los permisos de los invitados** en la línea A. Un invitado que solo puede escuchar
  podría mover un rotor si está configurado y tiene el movimiento activado.
- El agente Node controla **una sola radio**. `createRadioRegistry` solo se usa en las pruebas y no evita que transmitan
  a la vez dos radios que comparten antena o amplificador.
- En la línea A, el cliente elige su identificador (`X-Client-Id` o `cid`), que por tanto no demuestra quién es.
- SmartSDR usa el estado guardado de la sesión para saber si transmite; no lee el estado real de la radio.
- Muchas radios y accesorios del catálogo no se han probado con equipos reales. Hay que leer el estado de cada uno.
- La prueba «agent with ranges refuses a key-up whose emission leaves them and allows the one that stays inside», de
  `tests/remote-txsafety.test.cjs`, **falla algunas veces**. El 2026-11-30 falló una vez al ejecutar todas las pruebas.
  Al repetir el archivo 25 veces, hubo otro fallo. En el caso analizado, el agente rechazó una TX que debía permitir.
  Hay que encontrar la causa sin debilitar esta protección.
- No se ha medido el retraso total del audio ni una sesión larga en los clientes instalados.
- **Nunca se publican** claves, códigos de alta, copias de radios, calibraciones, audio grabado ni datos de redes
  restringidas.
