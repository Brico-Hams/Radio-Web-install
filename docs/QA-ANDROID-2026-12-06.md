# QA de RadiCodex Android en un móvil real: 6 de diciembre de 2026

## Entorno

| Elemento | Valor |
|---|---|
| Código probado | `f003df1f` (rama `claude/qa-android-2026-12-06-7fb903`), RadiCodex 1.6.0, código de versión 23, variante `githubDebug` |
| Móvil | Samsung SM-G780G (S20 FE), Android 13 (API 33), conectado por adb Wi-Fi |
| Instalación | Paquete `org.bricohams.radicodex.qa`, compilado con un init script de Gradle fuera del repo que añade `applicationIdSuffix ".qa"`. Así se instala junto a la RadiCodex 1.1.0 del usuario, que se queda intacta, sin desinstalar nada ni borrar datos. |
| Idioma del sistema | `es-ES,en-US` |
| Radios en el PC | **FTX-1**: CAT en COM7 (puerto Enhanced del CP2105) a 38400 baudios; COM5 (puerto Standard) no se tocó. **RT-950 Pro**: probablemente el cable CH340 de COM9, sin tocar. COM6: «YAESU HRI USB I/F». |
| Firmware | **No se grabó nada.** Solo se comprobó que la imagen `BricoHams-RT950Pro-Ferrite-0.9.10-fed2bc39-SOLO-RX-TEST.ffw` tiene el SHA-256 esperado: `6737fce32d3f890ace343424b21f8aede62b78e477bdace7fd3da56bca9c1e52`. |
| Transmisión | Ninguna. No hubo PTT ni TX, y no se tocaron límites ni bloqueos de banda. La FTX-1 solo recibió consultas CAT (`ID;`, `FA;`, `MD0;`, `SM0;`) con DTR y RTS a cero antes de abrir el puerto. |

## Pruebas automáticas

| Suite | Antes de los arreglos | Después de los arreglos |
|---|---|---|
| `:app` unitarias (Robolectric), por variante | 721 / 721 OK en las 4 variantes (fdroid y github, debug y release) | 722 / 722 OK (githubDebug y fdroidDebug); 1 prueba nueva en `AppLanguageTest` |
| `:station-core` unitarias | 2 / 2 OK | 3 / 3 OK (1 prueba nueva en `SharedDiagnosticsTest`) |
| `:station-agent` unitarias | 9 / 9 OK | 9 / 9 OK |
| `connectedGithubDebugAndroidTest` en el SM-G780G | 3 / 3 OK. El primer intento, con `versionNameSuffix "-qa"`, se cerró al arrancar: es el bug B2. | 3 / 3 OK |

## Resultados por proceso

| Proceso | Resultado | Evidencia | Severidad |
|---|---|---|---|
| Arranque | OK | `am start -W`: TotalTime 988 ms. Sin entradas en `logcat -b crash` en el arranque normal. | — |
| Onboarding (4 pasos del perfil) | OK | [01-launch](qa-2026-12-06/01-launch.jpg). Sin indicativo, valida con «A valid callsign is required…». Se guarda el perfil `EA1ABC` (indicativo de ejemplo). | — |
| Idioma por defecto (sistema `es-ES,en-US`) | **FALLO, B1** | [02-home-en-system](qa-2026-12-06/02-home-en-system.jpg): la interfaz sale en inglés con el sistema en español. | Alta |
| Idiomas ES/EN/FR/DE elegidos a mano | OK | [ES](qa-2026-12-06/03-lang-es.jpg), [EN](qa-2026-12-06/03-lang-en.jpg), [FR](qa-2026-12-06/03-lang-fr.jpg), [DE](qa-2026-12-06/03-lang-de.jpg) | — |
| Modo oscuro | OK | [04-dark-home](qa-2026-12-06/04-dark-home.jpg) | — |
| Permiso de dispositivos cercanos: denegar y volver a pedir | OK | Al denegar sale «Bluetooth permission is needed to find the radio», sin crash. Al conceder empieza el escaneo. | — |
| Escaneo BLE de RT-950, RT-S10, APRS y Ferrite Link | **FALLO, B3** | logcat `BluetoothLeScanner: Stop Scan with callback` a las 12:25:01, pero la interfaz seguía en «Scanning…» a las 12:25:28. Lo mismo en Ferrite Link: escaneo parado a las 12:41:17 y «Buscando…» fijo. | Baja-media |
| Conexión con la RT-950 en lectura (segunda ronda, 16:40, Bluetooth de la radio encendido) | OK (BLE) / BLOQUEADO (protocolo) | El escaneo encuentra la radio como «walkie-talkie» (E4:66:E5:77:2F:C3), en Ferrite Link y en la pantalla de serie. **Ferrite Link:** conecta por BLE pero falla con «La radio no respondió a tiempo»: la radio no lleva Ferrite. **Pantalla de serie (perfil RT-950 Pro):** pasa a «Conectado» y «Desconectar» funciona. | — |
| Lectura del codeplug y de los canales | BLOQUEADO | [19-rt950-ble-handshake](qa-2026-12-06/19-rt950-ble-handshake.jpg). «Leer copia completa» abre una sesión de clonado, pero la radio no responde al saludo `PROGRAMBT9000U`: «La radio no respondió al paso «PROGRAMBT9000U»…». No se envió ningún bloque, ni de lectura ni de escritura: solo el saludo. Se probó dos veces, la segunda tras reiniciar la radio (16:55), con el mismo resultado. Al reiniciarla, la app mostró «Se perdió el enlace Bluetooth» y volvió a conectar sin problemas. Sin ANR ni cierres. Causa probable: el firmware actual, con el parche SSB privado, no atiende la clonación por BLE, o la radio pide otro estado. Queda por confirmar con la radio. | — |
| Plantillas de canales por país | OK | [05-templates-de](qa-2026-12-06/05-templates-de.jpg): DE, 694 canales en 16 zonas, sin omitidos. Lista de países con nombres mixtos (observación O2). | — |
| Estación remota (`RemoteStationActivity`) | OK (errores) / BLOQUEADO (en vivo) | [06-remote-error](qa-2026-12-06/06-remote-error.jpg). `http://…` y `notaurl`: «URL no permitida…». `https://host:9`: «No se pudo cargar el host…». La URL no aparece en logcat. La prueba en vivo necesita un host HTTPS con un certificado que acepte Android, y no hay ninguno en el PC. | — |
| FTX-1: CAT en lectura | OK desde el PC / BLOQUEADO en la app | Desde el PC: `ID0840;` `FA028325700;` `MD04;` `SM0058;`, es decir, FTX-1, 28.325,70 MHz, FM y S-meter 58. La app lee CAT por USB-OTG, pero la FTX-1 está conectada al PC, no al móvil. | — |
| Diagnóstico anónimo | OK | [07-diag](qa-2026-12-06/07-diag.jpg). El informe JSON solo lleva componente, plataforma, versión y códigos, sin datos personales. Envío desactivado por defecto. | — |
| Calculadoras | OK | [08-tools-distance](qa-2026-12-06/08-tools-distance.jpg). 39,4699 / −0,3763 da `IM99tl` (coincide con el cálculo a mano). De IM99tl a JN18du: 1063,7 km y 11°; referencia: 1063,7 km y 10,6°. | — |
| Ferrite Link sin radio | OK | [09-ferrite-link-offline](qa-2026-12-06/09-ferrite-link-offline.jpg). «Sincronizar reloj» sin conexión responde «Conecta y autentica primero…». | — |
| Paquetes de Ferrite (FPKG) | **FALLO, B4** | [10-ferrite-packages](qa-2026-12-06/10-ferrite-packages.jpg). Con una clave `zz12`, el error sale en inglés: «public key must be 64 hex characters». | Baja |
| Actualizaciones (OTA) | OK | [13-ota](qa-2026-12-06/13-ota.jpg). La salvaguarda funciona: «La actualización es para otra aplicación (org.bricohams.radicodex). No se instala nada.» | — |
| Rotación | OK | [11-rotate-tools](qa-2026-12-06/11-rotate-tools.jpg). Herramientas e inicio giran sin crash y el valor escrito se conserva al girar. | — |
| Tamaño de letra al 130 % | OK, con observación O1 | [12-navbar-crop](qa-2026-12-06/12-navbar-crop.jpg) | Baja |
| Accesibilidad (etiquetas para TalkBack) | OK | Auditoría con uiautomator en inicio, perfil, herramientas, estación remota y Ferrite: 0 controles pulsables sin etiqueta. En Herramientas, las cajas usan `labelFor`, que el volcado no muestra; no es un fallo. TalkBack no se activó en el móvil. | — |
| Textos en español | **FALLO, B5** | En «Alcance y privacidad» aparecen «busqueda», «importacion», «Satelites», «posicion»… Son 269 líneas de `values/strings.xml` sin tildes. | Baja |
| Versión con sufijo (`1.6.0-qa`) | **FALLO, B2** | logcat `am_crash … IllegalArgumentException, Invalid diagnostic component or version, AnonymousDiagnostics.kt,95` al crear `RadioWorkspaceApplication`. | Media |
| Pérdida de conexión del móvil | BLOQUEADO | Cortar la red del móvil (modo avión o Wi-Fi) también corta el adb inalámbrico, y sin radio BLE conectada no hay enlace que perder. Se probó el host remoto inalcanzable, con un error controlado. | — |
| Crash y ANR durante el recorrido | OK | `logcat -b events`: ningún `am_anr`. Único `am_crash`: el de B2. | — |
| Agentic Beta Testers (`rjspence3/claude-beta-tester`, 2d609bef) | BLOQUEADO | `skillspector scan --no-llm`: puntuación 66/100, severidad HIGH, recomendación **DO NOT INSTALL**, con hallazgos HIGH de tipo MP3 (Memory Manipulation) y AS1 (Agent Config Directory Access). Según la norma, no se usa. | — |

## Bugs

### B1 · Alta · Con el sistema en español y el inglés como segundo idioma, la app sale en inglés
- **Pasos:** idiomas del sistema `es-ES` y después `en-US`; instalar y abrir la app; idioma de RadiCodex en «Idioma del sistema».
- **Esperado:** español. **Real:** inglés.
- **Causa:** los recursos por defecto (`values/`) están en español, pero no hay `values-es`. Android salta al segundo idioma de la lista y elige `values-en-rUS`.
- **Arreglo:** `AppLanguage.localized()` aplica el primer idioma del sistema que esté entre es, en, fr y de. Hay prueba en `AppLanguageTest`.

### B2 · Media · Una versión con sufijo cierra la app al arrancar
- **Pasos:** compilar con `versionName "1.6.0-qa"` o `"1.7.0-beta"` y abrir la app.
- **Real:** `IllegalArgumentException: Invalid diagnostic component or version` en `Application.onCreate`, tanto en RadiCodex como en station-agent.
- **Arreglo:** `AnonymousDiagnostics.initialize` informa solo del `x.y.z` inicial y sigue rechazando lo que no empiece así. Hay prueba en `SharedDiagnosticsTest`.

### B3 · Baja-media · El escaneo BLE se queda en «Buscando…» para siempre
- **Pasos:** perfil RT-950 Pro, abrir la pantalla RT-950 por Bluetooth, «Buscar radios» con la radio apagada, esperar más de 15 s.
- **Real:** el escaneo se para, pero el aviso no cambia. Pasa en Rt950, RtS10, AprsChat y FerriteLink.
- **Arreglo:** al acabar el tiempo, si ese escaneo sigue siendo el actual, sale «No se ha encontrado ninguna radio…» o «Búsqueda terminada…», en los 4 idiomas. No tiene prueba unitaria porque no hay un punto de inyección del escáner; se verificó en el móvil.

### B4 · Baja · El error de clave de confianza sale en inglés
- **Pasos:** perfil RT-950 (Ferrite), Paquetes Ferrite, clave `zz12`, «Añadir clave».
- **Arreglo:** se captura `IllegalArgumentException` y se muestra la nueva cadena `ferrite_pkg_key_invalid`, en los 4 idiomas.

### B5 · Baja · Cadenas en español sin tildes
- **Arreglo:** se añadieron solo diacríticos en `values/strings.xml`. Comprobado por programa: quitando los acentos, el archivo queda idéntico al original. Se revisaron a mano los casos ambiguos y se corrigió «Confirmó» a «Confirmo» en la casilla del rotor, que va en primera persona.

## Observaciones
- **O1:** con la letra al 130 %, los textos de la barra inferior quedan pegados al borde de los botones. Se leen, pero en alemán, o al 150 % o más en Android 14, podrían recortarse.
- **O2 (arreglado):** la lista de países mezclaba endónimos («Deutschland», «United Kingdom») con nombres en español («Bélgica»). Ahora se muestra en el idioma de la app con `Locale.getDisplayCountry`, sin tocar los datos compartidos con la web. Verificado en el móvil: «GB - Reino Unido», «DE - Alemania», «HU - Hungría». [20-fix-o2-countries](qa-2026-12-06/20-fix-o2-countries.jpg)
- **O3 (arreglado):** un error de validación del usuario se registraba en el diagnóstico como `operation_failed` con severidad `error`. Ahora `IllegalArgumentException` (y `LocalizedArgumentException`) se registra como `warning`; el resto sigue como `error`. Lo cubre una prueba unitaria.
- **O4 (arreglado, decisión del usuario):** «Buscar actualizaciones automáticamente» venía activado por defecto, en contraste con el aviso «No se recogen ni transmiten datos». Ahora viene desactivado hasta que el usuario lo activa; si ya lo había activado, se respeta. Verificado en el móvil: el interruptor sale apagado. Lo cubre una prueba unitaria.

- **Saludo de la RT-950 por BLE (revisión de código, sin cambios):** Copilot revisó `Rt950Ble.kt` y `Rt950Protocol.kt`. Las sospechas de confianza media son tres:
  - El desbloqueo de `ff31` no se comprueba, y su respuesta llega antes de `beginClone()`, así que se descarta.
  - Solo se escucha `ffe1`, de modo que una respuesta por otra característica se pierde.
  - La radio puede quedar muda tras una sesión KISS.

  Ninguna está confirmada. Cambiar el protocolo a ciegas contra la radio real sería adivinar, así que queda pendiente de probar con el firmware de serie o con una captura de CHIRP o de la app oficial.

## Verificación de los arreglos en el móvil
| Bug | Verificación en el SM-G780G | Evidencia |
|---|---|---|
| B1 | Preferencia de idioma borrada, «Idioma del sistema» con `es-ES,en-US`: el onboarding sale en español. El primer arreglo (de Copilot) pasó en Robolectric pero **no en el móvil**: Android entrega a la actividad la lista de idiomas reordenada, con en-US primero. Se corrigió leyendo `Resources.getSystem().configuration.locales`, y la prueba cubre ahora el caso reordenado. | [14-fix-b1-system-es](qa-2026-12-06/14-fix-b1-system-es.jpg) |
| B2 | APK con `versionName 1.6.0-qa`: arranca sin crash y `logcat -b crash` queda vacío. | `topResumedActivity=…/MainActivity` |
| B3 | Ferrite Link, «Buscar radio» sin radio: a los 15 s pasa a «No se ha encontrado ninguna radio. Enciende el Bluetooth de la radio y vuelve a buscar.» (logcat `Stop Scan` a las 13:32:51). | [15-fix-b3-scan-none](qa-2026-12-06/15-fix-b3-scan-none.jpg) |
| B4 | Clave `zz12`: «Clave no válida: deben ser 64 caracteres hexadecimales de una clave pública Ed25519.» | [16-fix-b4-key](qa-2026-12-06/16-fix-b4-key.jpg) |
| B5 | Inicio, «Alcance y privacidad»: el texto ya sale con tildes («búsqueda», «importación»…). Comprobado por programa: solo cambian diacríticos. | `strings.xml` |

Los ajustes del móvil que se tocaron durante la prueba quedaron restaurados: rotación automática y letra al 100 %. La app `org.bricohams.radicodex.qa` sigue instalada para seguir probando; para quitarla basta con `adb uninstall org.bricohams.radicodex.qa`.

## Reverificación independiente (6 de diciembre, 18:20-18:37)
Segunda pasada sobre `5a08dc74` (cabeza del PR), con un APK recompilado desde cero, instalado como `org.bricohams.radicodex.qa` tras borrar sus datos, en el mismo SM-G780G por adb Wi-Fi. No se tocó ninguna otra app ni se conectó a la radio.

| Comprobación | Resultado |
|---|---|
| Unitarias `:app` githubDebug | 725 / 725 OK |
| Unitarias `:station-core` y `:station-agent` (variantes debug y release) | 6 / 6 y 18 / 18 OK |
| `connectedGithubDebugAndroidTest` en el SM-G780G | 3 / 3 OK |
| B1 | Sistema `es-ES,en-US`, idioma de la app en «Idioma del sistema»: onboarding e inicio en español. OK |
| B3 | Ferrite Link, «Buscar radio»: el escaneo se para a los 15 s y el estado pasa de «Buscando…» a «Búsqueda terminada. Elige una radio de la lista.» (aparece la RT-950). OK |
| B4 | Clave `zz12`: «Clave no válida: deben ser 64 caracteres hexadecimales de una clave pública Ed25519.» OK |
| B5 | «Alcance y privacidad» con tildes («búsqueda», «importación», «exportación»). OK |
| O2 | Los 70 países de las plantillas, en español («Reino Unido», «Alemania», «Países Bajos»). OK |
| O4 | Instalación nueva: «Buscar actualizaciones automáticamente» desactivado. OK |
| Cierres y ANR | Ninguno en `logcat -b crash` ni en `am_crash`/`am_anr`. OK |

B2 no se repitió en el móvil: el APK lleva `versionName 1.6.0`; lo cubre la prueba de `SharedDiagnosticsTest`, que pasa.

## Pendiente (necesita al usuario)
1. **RT-950 por BLE:** el enlace BLE funciona, pero la radio no responde al saludo de clonado `PROGRAMBT9000U`. Comprobar con el firmware de serie, o con el cable y CHIRP, si la radio atiende la clonación por Bluetooth. Tras una sesión de clonado conviene reiniciar la radio, porque el KISS puede quedar mudo.
2. **Estación remota en vivo:** hace falta un host HTTPS con un certificado de confianza. El agente `remote-station` sin `--ptt-config` deja el PTT desactivado.
3. **FTX-1 desde la app:** conectarla por USB-OTG al móvil, o usar la estación remota del punto 2.
4. **Ferrite 0.9.10 SOLO-RX:** sin grabar. Antes hace falta un backup `.fbin` completo y un «sí» explícito, porque borra el parche SSB privado de la radio.
