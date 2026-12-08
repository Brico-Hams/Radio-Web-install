# Estación multioperador, fase 1: guía para continuar el desarrollo

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

Estado a 2026-11-30. Lee primero el [diseño aprobado](specs/2026-11-30-estacion-remota-multioperador-design.md) y el
[plan de la fase 1](plans/2026-11-30-estacion-multioperador-fase-1.md). **Si el plan contradice el diseño, se sigue el
diseño. Las decisiones R1-R16 y F1-F13 de esta guía completan el plan.**

## Ramas

| Rama | Contenido | Estado |
|---|---|---|
| `feat/multiop-phase1` | Tareas 1 a 3, diseño, plan y esta guía | Código aprobado por otro agente hasta `6e21b0f3`. No está en `main` |
| `wip/multiop-task-4` | Lo anterior y la tarea 4 a medias | **Sin terminar ni revisar. No usar con una radio real ni combinar con otras ramas** |

| Tarea | Estado |
|---|---|
| 1. Clave estable del agente (`remote-tls.cjs`, `remote-files.cjs`) | Aprobada |
| 2. Operadores, clientes y permisos (`remote-access.cjs`) | Aprobada |
| 3. Altas y sesiones (`remote-auth.cjs`) | Aprobada |
| 4. Modo nuevo en el agente | Aprobada por revisión independiente el 2026-12-05 (PR #15, `claude/multiop-task-4`) |
| 5. PTT de una sola ventana | Pendiente |
| 6. Administración, activación y copias | Pendiente |
| 7. Cliente de escritorio | Pendiente |
| 8. Android | Pendiente. Puede empezar con `tests/fixtures/remote-auth-v2.json` |
| 9. Pruebas completas, ayuda y revisión | Pendiente |

Las tareas 5, 6 y 7 dependen de la 4. Para empezar Android basta con la tarea 3, pero sus pruebas con el agente
necesitan la 4. Los mensajes y cálculos del archivo de ejemplos son un contrato: **si cambian, hay que cambiar a la vez
Node y Android.**

## Pruebas

- **Tareas 1 a 3** (Windows, Node 24.20): 1227 pruebas, 1226 correctas, ninguna fallida y 1 omitida. Un revisor volvió a
  calcular los ejemplos con Python, y coinciden.
- **Tarea 4 a medias:** esas mismas pruebas siguen pasando. De las 63 nuevas, pasan 62. Falla **«slow peers are disconnected,
  but event streams and audio are not»**; no se ha investigado la causa. No se han hecho las 5 repeticiones, la revisión
  del código ni las pruebas que quitan las protecciones una a una. Falta comprobar los cambios en todos los archivos,
  entre ellos `rigctld-client.cjs`, `smartsdr-core.cjs` y `station-accessories.cjs`. `remote-station.cjs` (F9) y los
  archivos del apartado «Antes de cada commit» aún no se han cambiado.
- **NOT RUN:** radios reales, transmisión, Android con este código, Node 22, Linux y macOS en el PC de desarrollo. Las
  comprobaciones de GitHub usan Node 22 y varios sistemas: hay que mirar su resultado en cada rama.

## Reglas que no se pueden cambiar

- **En la fase 1, el modo nuevo nunca transmite**, aunque `txEnabled`, `--allow-tx` o los permisos lo permitan. Las
  órdenes de parada se aceptan siempre, desde cualquier sesión válida.
- `HEARTBEAT_TIMEOUT_MS` sigue en 1000. No se elimina ni se debilita ninguna protección.
- El modo actual no cambia. Sus pruebas siguen pasando sin cambiar los resultados esperados.
- Todo está denegado por defecto. Si faltan datos o están dañados, el agente no arranca y nunca usa las claves antiguas.
- Claves, códigos, sesiones, PIN, contraseñas y enlaces nunca aparecen en registros, errores, pruebas ni capturas. Los
  datos de REMER nunca se incluyen en Git, pruebas ni registros.
- Las pruebas usan radios simuladas. Para usar radios, el móvil o Tor, descargar algo, cambiar el cortafuegos,
  transmitir o empezar la fase 2a, hace falta el permiso del propietario.

## Antes de cada commit

1. Escribir primero la prueba y comprobar que falla por el motivo esperado.
2. Ejecutar las pruebas de la tarea, `npm test` y `npm run check`. **El número total de pruebas debe aumentar.**
3. Añadir los archivos nuevos a `package.json` (`test` o `check`), `scripts/build-installers.sh`,
   `tests/installers.test.cjs` y `.github/workflows/remote-station.yml`. En `package.json`, `test` y `report:icom` están en
   la misma línea: hay que comprobar el JSON después de editarlo.
4. Pedir a otra persona o agente que revise la tarea antes de empezar la siguiente.

## Decisiones R1-R16

- **R1.** `store.onChange(listener)` recibe los identificadores de los clientes afectados después de cada cambio
  guardado, también cuando cambian los permisos. Si un cliente deja de estar activo, `remote-auth.cjs` cierra sus
  sesiones. El agente también revisa los permisos: primero suelta el PTT y después corta el acceso.
- **R2.** El límite de 30 peticiones por minuto y dirección está en las rutas del agente, no en `createAuth`. Si un
  cliente pide un cuarto desafío, se borra el más antiguo.
- **R3.** `createAuth` usa un reloj monotónico, y el almacén, la hora del sistema. Las respuestas HTTP usan `expiresInMs`.
- **R4.** **Cualquier cliente con una sesión válida puede detener siempre la TX.** Esto sustituye la prueba de la tarea 5
  que lo impedía. Solo el propio cliente puede cerrar sus números de pulsación.
- **R5.** La tarea 5 añade el modo nuevo a `remote-ui.js`, la 7 lo usa y la 8 añade `window.radicodexSession(token)`. Esa
  sesión solo se guarda en memoria. La clave local de escritorio puede usar el `sessionStorage` actual.
- **R6.** Si la activación se detiene después de crear la clave, al repetirla se usa esa misma clave si es válida.
- **R7.** Una ventana solo se puede olvidar después de 10 minutos sin actividad, y nunca si está activa. El máximo es 32.
- **R8.** «No se envía nada» significa que no se envían datos de la aplicación después de iniciar TLS.
- **R9.** Los archivos privados se guardan con `writeAtomic`, de `remote-files.cjs`.
- **R10.** Al anular un operador, también se anulan todos sus clientes en el mismo guardado.
- **R11.** Si falla la limpieza del archivo temporal después de publicar el cambio, se considera guardado. Un error de
  limpieza nunca oculta el error original.
- **R12.** Después de guardar, se intenta asegurar la carpeta con `fsync`. Windows no lo permite: **un corte de luz puede
  hacer que se pierda el último cambio.**
- **R13.** Cada tarea añade sus pruebas a `.github/workflows/remote-station.yml`.
- **R14.** `createAuth` ejecuta `sweep()` cada segundo. En las pruebas se puede desactivar con `autoSweep: false`.
- **R15.** Las comprobaciones de acceso usan `getClient` y `getOperator`. No copian todo el almacén con `data()`.
- **R16.** `rejectEnroll` también cancela una invitación que aún no se ha usado.

Solo se aceptan claves P-256 sin comprimir. Solo `record` escribe en el registro de acciones. Debe haber **una sola
instancia del almacén en cada carpeta**: la tarea 6 añade el bloqueo. Un `listener` de `onClientEnd` no debe llamar a
`openSession`, y uno de `onChange` no debe reactivar clientes.

## Tarea 4: decisiones F1-F13

- **F1. Bloqueo de TX.** `txGate` se comprueba primero en las rutas y **otra vez justo antes de cada orden a la radio,
  después de cada `await`**. Solo `null` permite continuar; cualquier otro valor o error la rechaza. Hay que revisar PTT,
  sintonía CAT y de Hamlib, CW y texto directo, acoplador, amplificador, accesorios automáticos, SmartSDR, audio de TX,
  VOX, dispositivos, ajustes, temporizadores y reconexiones. Las paradas nunca dependen de este bloqueo. Solo las pruebas
  pueden cambiar `txGate`.
- **F2. Permisos.** Cada petición se comprueba con `permissionOf`. Las rutas están denegadas por defecto, y esto se
  comprueba antes de leer los datos. El agente atiende una sola estación que incluya su `radioId`; si no hay
  exactamente una, no arranca. `control` necesita `listen`. `level` y `func` usan siempre las reglas de un invitado que
  solo escucha. Las respuestas no muestran claves antiguas, el relay ni datos de otros clientes o estaciones.
- **F3. Paradas.** `ptt:false`, `cwstop`, `amp:standby` y las paradas de rotor y dispositivos funcionan con cualquier
  sesión válida, también sin permisos. No toman el control ni tienen límite de peticiones. Ningún campo puede
  convertirlas en otra orden.
- **F4. Identidad.** El cliente se identifica solo con la sesión, en `Authorization: Bearer`. `GET /api/events` también
  admite `token` en la URL. Después de leer los datos, se comprueban otra vez la sesión y el permiso.
- **F5. Conexiones abiertas.** Al terminar un acceso, primero se suelta el PTT si ese cliente tiene el control. También se
  detienen la sintonía o el CW que haya iniciado. Los eventos y el audio se cierran sin esperar a la radio y se
  comprueban cada vez que se envían datos. El número de conexiones tiene un límite.
- **F6. Rutas sin sesión.** Máximo de 4096 bytes y 30 peticiones por minuto y dirección, contadas antes de leer los
  datos. El límite también tiene memoria limitada y no usa `X-Forwarded-For`. Los errores son genéricos: 403 para
  `INVITE_INVALID` y `LOGIN_REFUSED`. Nunca se muestran `cause`, rutas ni detalles de `onError`. Un cliente con una
  sesión válida no puede quedar bloqueado por otros equipos con la misma dirección.
- **F7. Red.** Siempre usa TLS y la clave estable, y solo escucha en la IPv4 de `lanInterface`. La subred se comprueba en
  la conexión TCP, antes de TLS. No arranca con relay, `listenLive`, `--no-tls`, otro `host` ni direcciones que no sean
  RFC1918; tampoco con `100.64.0.0/10`, `/31` o `/32`. Si cambia la dirección, suelta el PTT y deja de escuchar hasta que
  se reinicia. Solo las pruebas pueden usar `interfaces` y `127.0.0.1`. Los tiempos y el número de conexiones tienen
  límites, pero los de conexión lenta no afectan a los eventos ni al audio.
- **F8. Arranque.** Todo se comprueba antes de escribir archivos, abrir puertos o conectar con la radio. El agente no crea
  claves antiguas ni cambia archivos. Si falta la configuración pero existe el almacén, no arranca.
- **F9. Estación.** En el modo nuevo, `remote-station.cjs` no envía `host`, `tls` ni relay, y `links()` no contiene
  claves. Un ajuste incompatible da un error y no se ignora.
- **F10. Control.** Se mantiene el límite de 30 segundos. Las ventanas de un cliente comparten el control, y el
  `heartbeat` no lo da ni lo renueva. `/api/v2/control/release` solo quita el control si `readTxOff()` devuelve
  exactamente `true` y si, durante la espera, no ha cambiado el control ni ha empezado otra acción. Si no, responde 503.
- **F11. Audio.** La sesión y el permiso se comprueban antes de aceptar la conexión. Solo se admiten los protocolos
  `radicodex-v2` y `auth.<sesión>`, y la respuesta solo incluye el primero. El primer mensaje solo contiene `type` y
  `window`. El audio de TX se rechaza siempre.
- **F12. Web.** Otras páginas no pueden usar la sesión. Los archivos estáticos no contienen secretos y solo admiten
  `GET` y `HEAD`. Claves, parámetros de URL y cabeceras de protocolo no se guardan en los registros.
- **F13. Cierre.** `createRemoteAgent()` devuelve `auth`, `store` y `spki`, o `null` en el modo actual. `close()` primero
  suelta el PTT y después cierra todo lo demás.

**Para terminar la tarea 4:** corregir la prueba que falla, comprobar cada punto de F1-F13, hacer las pruebas que quitan
las protecciones y repetir 5 veces las nuevas. Después hay que pedir otra revisión.

## Mejoras menores pendientes

- **Tarea 1:** error más claro si el disco no admite enlaces físicos, un comentario sobre los certificados dañados y una
  comprobación más precisa en la prueba de los errores de lectura.
- **Tarea 2:** una comprobación de texto puede fallar al azar (aproximadamente 1 de cada 6000 veces). Hay caracteres
  invisibles en las pruebas. Un `listener` eliminado durante un aviso puede ejecutarse una última vez.
- **Tarea 3:** la regla de los nombres está repetida y no limita su longitud antes de `trim`. Hay caracteres invisibles
  en las pruebas. Con 1000 clientes, `sweep()` tardó entre 11 y 13 ms cada segundo en un PC. Si otra parte del programa
  reactiva un cliente durante el aviso de su suspensión, sus sesiones pueden seguir abiertas. No se ha medido si el
  tiempo de respuesta revela información.
- **Tarea 6:** borrar de forma segura los archivos temporales que puedan quedar, siempre con el bloqueo activo. Pueden
  contener claves o datos personales.
- **Registro de acciones:** tiene un máximo de 10 000 entradas. Si se llena, puede guardar menos de 12 meses.
- **Modo actual:** `POST /api/rotor` no comprueba los permisos de los invitados. **Para corregirlo hace falta el permiso
  del propietario.**

## Estado 2026-12-05 (PR #15)

- Tarea 4 terminada en `claude/multiop-task-4`: prueba de pares lentos corregida (`maxHeadersCount` 64), F9 en
  `remote-station.cjs`, pruebas de solo RX y 9 pruebas de la revisión independiente. Linux, Node 22: 1303 pruebas,
  1302 correctas, 1 omitida. CI de GitHub en verde en `2657a49a`.
- Mutaciones comprobadas: puerta TX por defecto, autorización al escribir, `throw` de la puerta, `T 1` como línea RX,
  paradas sin permiso, liberar sin confirmar RX y cierre de eventos y audio (por cliente y periódico juntos).
- **Pendientes no bloqueantes de la revisión:**
  1. Antes de permitir TX en la fase 2a, añadir una prueba que active la TX con permiso y compruebe todas las
     protecciones de F1 con la puerta abierta.
  2. Parada de CW según el perfil de radio (comprobar `W KY00; 0` en la FTX-1 y equivalentes).
  3. Documentar para la consola la respuesta de una parada (sin `state` si el cliente no puede escuchar).

## Estado 2026-12-06 (PR #17, tarea 6)

- Tarea 6 en `claude/multiop-task-6`: copias cifradas de acceso, activación, restauración y salida de v2, servidor y
  página de administración local. Revisión independiente: cambios pedidos en `536d96b`, corregidos H1-H6 en
  `e362ec3`. La segunda revisión dejó abiertos H1 (etiqueta de un móvil nuevo anulado) y H5 (nombre y zona horaria
  comprobados tarde), corregidos después; falta su re-revisión. Nada de la tarea 6 habilita TX; la ruta de permisos rechaza `transmit`,
  `reserve` y `maxPowerW`.
- **Pendientes que deben resolverse antes de que exista TX (fase 2a):**
  1. H7: mientras no hay PIN, cualquier proceso o usuario local del PC puede crear el primero. Pedir el PIN en la
     activación o usar un código de un solo uso mostrado en la consola.
  2. H8: el bloqueo `remote-agent.lock` solo detecta agentes v2. Un agente del modo antiguo en otro proceso no impide
     activar ni restaurar desde la línea de comandos.
  3. La ruta de permisos debe seguir rechazando TX hasta que la fase 2a añada su propia comprobación y pruebas.
  4. Una copia v2 antigua o manipulada puede traer un permiso con `transmit: true`: la fase 2a debe volver a comprobar
     los permisos al restaurar.
  5. H8: hasta que se resuelva, parar cualquier agente del modo antiguo antes de activar o restaurar desde la línea de
     comandos, porque mantiene su ajuste de TX en memoria hasta que se reinicia.

## Estado 2026-12-06 (tarea 7, solo en local por decisión del propietario)

- Cliente de escritorio multiestación en `claude/multiop-task-7` (sin subir). Revisión independiente: cambios pedidos,
  corregidos T7-1 a T7-4 en `19f5e1f`. La prueba real de DPAPI corre en la tarea `client-keys-windows` de CI cuando la
  rama se suba; hasta entonces está NOT RUN.
- **Pendientes para la fase 2a:**
  1. T7-5: el agente que tiene el control solo se recuerda en memoria. Si la app de escritorio se reinicia, otro agente
     puede recibir órdenes mientras el anterior conserva el control (como mucho 30 s en la fase 1).
  2. T7-6: DPAPI usa `spawnSync` y bloquea el servidor local de escritorio (no el agente) hasta 30 s.

## Estado 2026-12-06 (tarea 8, Android)

- Rama `claude/multiop-task-8`, sobre la tarea 7. El propietario aprobó subir las ramas 7 y 8 para que CI compile y
  pruebe Android (en la nube no hay Android SDK).
- Hecho: `RemoteShackV2.kt` (enlace v2, mensajes, prueba del agente, número, pin SPKI, cliente HTTPS con pin por
  conexión, puerta de sesiones), `AndroidKeystoreKeys.kt` (P-256, solo firma, alias `radicodex-remote-<agentId>`),
  varias estaciones en `RemoteShackStore` (la estación antigua sigue en sus preferencias; cada estación v2 es una
  entrada aparte) y la lista accesible en `RemoteShackActivity`. La consola recibe la sesión con
  `window.radicodexSession(token)`: solo en memoria, nunca en la URL ni en `sessionStorage`.
- Antes de abrir otra estación, el agente v2 anterior debe responder 200 a `/api/v2/control/release`; si no, se rechaza
  el cambio. Al quitar la estación que tenía el control sin confirmación, se bloquean los cambios 35 s.
- Pruebas:
  - Lógica pura (vectores compartidos, enlaces, cliente con agente falso, almacén): PASS en JVM local con un stub de
    preferencias. Transporte con pin contra un servidor TLS local: PASS (pin erróneo, ningún byte llega).
  - Consola con Playwright: no llama a la API antes de recibir la sesión, rechaza una sesión mal formada, renueva el
    flujo de eventos y no guarda la sesión. PASS.
  - Pruebas Robolectric, lint y compilación de Android: PASS en el CI del PR 20 (`91cc1bc`).
  - Revisión independiente: APROBADA con recomendaciones. A1 (pruebas contra un servidor TLS real y de la decisión
    ante un certificado distinto), A2 (un agente apagado deja abrir otra estación 35 s después del primer intento
    fallido) y A3 (una segunda invitación del mismo agente con un alta pendiente se rechaza y no borra su clave):
    aplicadas. JVM local 30/30; quitar la comprobación del pin hace fallar la prueba TLS.
  - Android Keystore en un móvil real: NOT RUN (hace falta permiso del propietario).
- **Pendientes:**
  1. T8-1: el agente que tiene el control solo se recuerda mientras la pantalla existe (igual que T7-5).
  2. T8-2: el nombre de una estación v2 es su dirección; no se puede cambiar todavía.
  3. B1 (re-revisión): la espera de 35 s cuenta desde el primer fallo y solo se borra al cambiar de estación; además,
     `mayOpen` no distingue un agente inalcanzable de un 503 («recepción no confirmada»). En la fase 2a: borrarla cada
     vez que se abre o se alcanza el agente, y aplicarla solo cuando no se pueda alcanzar, nunca ante un 503.
- Re-revisión: las pruebas positivas de `PinnedHttpsV2Test` fallaban en CI con «Unexpected end of file». El servidor de
  prueba usa ahora el TLS del JDK (SunJSSE), la clase desactiva Conscrypt en Robolectric, los errores del servidor se
  muestran en el fallo y la prueba negativa exige `RemotePinMismatch` después de comprobar que el pin correcto funciona.
- Re-revisión 2 en `484da9b`: APROBADA, CI verde. Salvedad: la prueba TLS usa el TLS del JDK (Conscrypt apagado);
  Conscrypt y Android Keystore en un móvil real siguen NOT RUN. B1 queda para la fase 2a.

## Estado 2026-12-06 (tarea 9, pruebas de extremo a extremo)

- Rama local `claude/multiop-task-9`, sobre la tarea 8. No está subida: subirla necesita permiso del propietario.
- `tests/remote-v2-e2e.test.cjs` arranca agentes y clientes de escritorio reales, cada uno en su proceso, con TLS en
  127.0.0.1 y radios simuladas:
  1. Dos agentes, dos operadores y tres clientes: permisos (403 sin permiso, 404 en un agente donde el cliente no está
     dado de alta), anulación que cierra el flujo de eventos en menos de 1 s, cambio de IP (un impostor en la dirección
     antigua no recibe ni un byte y el cliente responde 502; tras cambiar la dirección, 200), sin secretos en la salida y
     claves 0600 en una carpeta 0700.
  2. Dos ventanas de un cliente (puerta TX abierta solo en la prueba, con radio simulada): la segunda ventana recibe 409,
     los latidos de otra ventana no mantienen el PTT, una parada desde cualquier ventana se acepta y un cliente matado
     con SIGKILL suelta el PTT en 1,6 s como mucho.
  3. Matar el agente cinco veces mientras escribe deja siempre un archivo de acceso completo y el agente vuelve a arrancar.
  4. Tras reiniciar el agente, el cliente de escritorio abre una sesión nueva.
- Hallazgo T9-1, corregido: tras reiniciar el agente, el cliente de escritorio seguía usando la sesión guardada y todas
  las peticiones recibían 401 hasta que caducaba. Ahora un 401 del agente (HTTP o audio) borra esa sesión; la petición
  rechazada no se repite, porque el agente pudo haber actuado sobre parte de ella. La siguiente petición abre otra.
- Pruebas de mutación de 16 protecciones: todas detectadas (12 con fallo, 4 con cuelgue). El cierre al anular tiene
  cuatro caminos redundantes y solo falla al quitar los cuatro. Informe en la carpeta del proyecto,
  `revisiones/tarea9-mutaciones.md`.
- Ayuda «Modo multioperador v2 (fase 1, solo recepción)» en `docs/REMOTE_STATION.md` y sus traducciones.
- **Pendientes:** T9-2, con una protección quitada algunas pruebas anteriores se cuelgan en lugar de fallar; conviene
  ponerles un límite de tiempo por petición en la fase 2a.
- Revisión independiente en `758717c`: APROBADA. Las tareas 4 a 9 cumplen las restricciones de la fase 1 (en producción
  nadie pasa `txGate` y `parseArgs` rechaza `--tx-gate`). Puntos menores para la fase 2a:
  1. T9-A: hecho, prueba en `tests/remote-client.test.cjs` (un 401 en el audio borra la sesión guardada).
  2. T9-B: hecho, la E2E busca también las sesiones vivas y la clave local de cada cliente.
  3. T9-C: hecho, la ayuda (5 idiomas) avisa de que se crea un token de propietario nuevo y de que los
     invitados no vuelven.
  4. T9-D: hecho, la prueba de cierre forzado cubre también el archivo de administración (el PIN sigue valiendo).

## Estado 2026-12-07 (fase 2a)

- Rama `feat/phase-2a` (worktree `C:\HamRadio\_copilot_runs\r13-phase2a`), sin push: tareas 1-12 del plan
  `docs/superpowers/plans/2026-12-07-estacion-multioperador-fase-2a.md`, solo con equipos simulados.
- Proceso central con un proceso por equipo, autorizaciones de 2 s cada 500 ms, recepción confirmada con dos lecturas,
  grupos de recursos, uso en persona que nunca se corta, rutas de administrador, código de un solo uso para el primer PIN,
  Icom por LAN mediante `rigctld` externo. FlexRadio (SmartSDR) se rechaza con 409 en v2.
- El permiso de TX sigue cerrado en producción; solo `tests/helpers` lo abre. `HEARTBEAT_TIMEOUT_MS` sigue en 1000.
- NOT RUN: radios reales, pruebas Android (falta un JDK 17), Tor. Cada una necesita permiso del propietario.
- Antes de abrir la TX (fase 2b): guardar en disco la actividad remota y el bloqueo de cada equipo para que sobrevivan a un reinicio del central.
- Antes de abrir la TX (fase 2b): soltar el PTT fuera de proceso antes del SIGKILL del agente colgado (`remote-central.cjs` ~`:319`, ~`:406`).
- Revisión independiente final: veredicto OK; sus dos fallos menores están corregidos.
- Siguiente: decisión del propietario sobre el push; después, fase 2b.

## Estado 2026-12-08 (fase 2a, PR #34 en borrador)

- `feat/phase-2a` subida y PR #34 abierto en borrador. CI: 17 comprobaciones correctas.
- Corregido: los archivos de código vuelven a LF (`0293360d`); los temporizadores que se esperan ya no usan `unref`, porque Node 22
  salía del bucle a mitad de espera (`c7878362`); escritura fiable de archivos privados en Windows con Node 22 (`023b231a`).
- Causa del último fallo: en Windows con Node 22, publicar con `linkSync` y borrar el temporal puede dejar el archivo pendiente de
  borrado mientras el antivirus lo retiene, y el siguiente `renameSync` falla con EPERM. Ahora `publishExclusive` copia con
  `COPYFILE_EXCL` en Windows, y `publishWithRetry` / `renameWithRetry` reintentan EPERM/EACCES/EBUSY durante 1 s como máximo.
  Atajo: en Windows la copia no es atómica; se puede volver a `linkSync` cuando RadiCodex lleve Node 24 o superior.
- Verificado: los 116 archivos de prueba, uno a uno, en Node 24 y en Node 22; `npm test` (1667 pruebas, 0 fallos) en Windows
  con Node 24, en Windows con Node 22 y en Linux (WSL).
- Sin cambios: TX cerrada en producción, radios reales y Android sin probar, y los dos requisitos de la fase 2b de arriba.
- Siguiente: revisión del propietario y paso del PR #34 de borrador a listo; después, fase 2b.
