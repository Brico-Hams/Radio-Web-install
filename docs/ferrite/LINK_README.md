# Integración Ferrite Link/CAT en RadiCodex

## Caza del zorro: radio, NFC y partida

La propuesta de modo FoxHunt en Ferrite y el flujo NFC/GPS de RadiCodex están descritos en [`hooks/FOXHUNT-NFC-GPS-ARCHITECTURE.md`](hooks/FOXHUNT-NFC-GPS-ARCHITECTURE.md). La radio ayuda a encontrar la señal; el móvil identifica la baliza NFC y registra el control de paso en la partida web.

## Estado

El paquete incluye el cliente Ferrite Link dentro del paquete Java de RadiCodex y un puente CAT Doppler que usa el motor orbital y los modelos de satélite que ya existen en la app. La ruta prevista es: perfil `RT950_FERRITE` seleccionado → elegir pase en RadiCodex → abrir el pase en `FerriteLinkActivity` → conectar por BLE → iniciar CAT Doppler en el slot A/B/C elegido.

El checkout revisado está en la copia local de `Radio-Web-install`. Este entorno permite escribir en `C:\HamRadio`, pero no en esa carpeta; por eso preparé el módulo y los cambios de enganche documentados, sin modificar el checkout ni generar APK. El paquete se puede copiar a `android\app\src\main\java\org\bricohams\radio\` y aplicar los hooks descritos abajo.

## Qué hace el CAT Ferrite

RadiCodex ya calcula Doppler con `SatelliteOrbit`/`SatelliteTracking`. Este módulo usa ese mismo cálculo y envía la frecuencia por el comando Ferrite Link `SLOT` sobre BLE. Cada actualización:

1. pone el slot elegido en VFO;
2. ajusta RX Doppler;
3. si hay uplink, programa RX/TX como split;
4. selecciona el slot activo;
5. exige que la radio confirme por lectura el slot y la frecuencia solicitados.

El ciclo es de 750 ms desde AOS hasta LOS. Si falla la conexión, el radio no confirma el valor o el pase termina, el controlador deja de enviar órdenes. Al pulsar detener o salir de la pantalla, también cesan las órdenes. La radio queda en el último slot/frecuencia aplicado; el módulo no almacena ni restaura la frecuencia previa. **No envía PTT**: el operador conserva el control físico de transmisión.

No se simula CAT serial ni se reutiliza el protocolo CAT Quansheng. `SLOT` es la operación de control remoto documentada por Ferrite para sus slots; la app la encapsula como su transporte CAT BLE.

## Archivos del módulo

Copiar todos los archivos de `android/app/src/main/java/org/bricohams/radio/` de este paquete a la misma carpeta RadiCodex:

- `FerriteLinkActivity.java`: BLE, canales, mensajes APRS, carga TLE opcional y panel de CAT Doppler.
- `FerriteBleClient.java`: GATT FFE0/FFE1, COBS, cola BLE, PIN y negociación.
- `FerriteProtocol.java`: encuadre/CRC y operaciones Link; incluye `SLOT` para VFO y split.
- `RadioRecords.java`: codecs de canales y mensajes APRS.
- `TleSatelliteCodec.java`: empaquetado de TLE/transpondedor para la lista SAT nativa Ferrite.
- `FerriteCatAdapter.java`: manda `SLOT`, espera respuesta y rechaza frecuencia/slot/split sin confirmar.
- `FerriteSatelliteCatController.kt`: espera AOS, ejecuta el motor orbital de RadiCodex y para en LOS/error/cancelación.

El controlador reutiliza `SatellitePlan`, `SatelliteTarget`, `SatelliteOrbit`, `SatelliteTracking`, `SatellitePlanJson` y los assets `orbital-engine.js` y `satellite-6.0.1.js` que ya están en RadiCodex. No añade dependencias Gradle.

## Conectar el perfil Ferrite con los pases

### 1. Perfil explícito

En `Profile.kt`, conserva el perfil genérico `RT950` y añade uno explícito para el firmware/protocolo Ferrite. Así la app no asume que toda RT-950 ejecuta Ferrite:

```kotlin
FERRITE_RT950(null, "Radtel RT-950 Pro · Ferrite Link", listOf(CatTransport.BLE),
    setOf(Tool.RT950, Tool.APRS_CHAT, Tool.TEMPLATES, Tool.FERRITE_LINK))
```

Añade `Tool.FERRITE_LINK(R.string.home_open_ferrite_link, FerriteLinkActivity::class.java)` a `Tool`, junto con las traducciones de `home_open_ferrite_link`. `ProfileActivity` enumera `ProfileRadio.values()`, así que el nuevo perfil aparecerá; en la acción de prueba BLE (la rama que ahora abre `Rt950Activity` para Radtel), añade un caso `FERRITE_RT950 -> FerriteLinkActivity::class.java`. La selección sigue guardándose con `ProfileStore`.

Registra la pantalla en `AndroidManifest.xml`, dentro de `<application>`:

```xml
<activity android:name=".FerriteLinkActivity" android:exported="false" />
```

El manifiesto actual ya declara permisos BLE y `uses-feature` Bluetooth LE; no dupliques esos permisos.

### 2. Enrutamiento del pase

En `SatelliteActivity`, añade una acción **Tomar control CAT** al pase seleccionado. Si `ProfileStore.load(this).radio == ProfileRadio.FERRITE_RT950`, abre el módulo Ferrite con el plan del pase y el transpondedor elegido; si el perfil es otro, conserva el flujo CAT que ya usa RadiCodex. Ejemplo para el bloque que ya tiene `track.plan`:

```kotlin
val planText = SatellitePlanJson.encode(track.plan)
val profile = ProfileStore.load(this)
if (profile.radio == ProfileRadio.FERRITE_RT950) {
    val txJson = org.json.JSONArray().put(org.json.JSONObject()
        .put("description", track.plan.tle.name)
        .put("mode", "FM")
        .put("downlinkHz", track.plan.downlinkHz)
        .put("uplinkHz", track.plan.uplinkHz))
    startActivity(Intent(this, FerriteLinkActivity::class.java).apply {
        putExtra(Rt950Activity.EXTRA_PLAN, planText)
        putExtra(Rt950Activity.EXTRA_TRANSMITTERS, txJson.toString())
    })
} else {
    startActivity(Intent(this, CatActivity::class.java)
        .putExtra("satellite-plan", planText))
}
```

El pase se comparte desde el modelo ya calculado. `SatellitePlanJson` no serializa el uplink, por eso el hook también pasa `EXTRA_TRANSMITTERS`; la pantalla usa ambos extras para recuperar RX/TX y precargar el TLE. Obliga al operador a elegir el slot e iniciar explícitamente el seguimiento después de conectar y autorizar BLE. La sincronización del registro SAT de la radio queda como una acción distinta; **el seguimiento CAT no escribe codeplug/TLE**.

### 3. Una sola conexión BLE

RadiCodex ya usa `BleRt950Transport` para clone/backup/KISS. Ferrite Link usa otro intercambio en FFE0/FFE1; no conectes los dos clientes al mismo tiempo ni compartas su parser. Al abrir el perfil Ferrite, asegúrate de que la sesión RT-950 anterior esté cerrada. La pantalla Ferrite abre su propia sesión, exige PIN si procede y la cierra al desconectar/salir.

## APRS y canales

- Canales: lectura y edición confirmada de nombre/RX en el registro Ferrite; verifica de nuevo después de escribir.
- Mensajes: `MSGS` y `MSG_SEND` de Ferrite Link. El envío puede llevar a la radio a transmitir; requiere confirmación del operador.
- Este camino no es `KissLink`: KISS lleva tramas AX.25 y el servicio Ferrite envía mensajes APRS de la cola interna. Mantén visibles ambos transportes y no hagas fallback silencioso entre ellos.
- La lista SAT nativa se sincroniza aparte. El CAT Doppler externo no la necesita: usa `SLOT` y los datos del pase de RadiCodex.

## Compatibilidad y límites

- Ferrite Link documenta `SLOT` como lectura/escritura de estado de slot, con frecuencia en pasos de 10 Hz y split opcional. El módulo verifica la respuesta antes de considerar aplicado el Doppler.
- Las respuestas llevan el tipo de la petición con el bit 0x80. Tras 10 s sin tramas la radio devuelve el puerto a su terminal: el cliente manda un `0x00` antes de cualquier petición tras 5 s de silencio.
- `SLOT` solo lleva los campos que nombra su máscara, en orden de bits (FREQ 1, MODE 2, POWER 4, tonos 8 y 16, VFO 32, ACTIVE 64, OFFSET 128); un byte de más se rechaza. Si la radio responde error, silencio u otra frecuencia, se detiene el seguimiento.
- El control CAT conmuta al VFO del slot elegido y lo deja activo. Al detener no restaura la selección/frecuencia anterior; el operador puede volver al slot anterior en la radio.
- No hay PTT remoto en el módulo. El split configura la frecuencia TX del slot, pero no transmite por sí mismo.
- El perfil Ferrite es una selección explícita, no detección automática por nombre BLE. El usuario debe elegir el firmware correcto en el perfil RadiCodex.

Comprobado el 26-12-2026 contra el código real de Ferrite 0.9.18 en simulador (cliente web): saludo, canales, `SLOT`, `TUNE`, reloj, pausa de 12 s e imagen SSTV por cable. Falta probarlo en una radio.

## Imágenes SSTV

Se escriben con `DATA_WRITE`, que Ferrite **solo acepta por el cable**. Hay un hueco para enviar desde la 0.9.6 y dos desde la 0.9.12. Orden: borrar cabecera y píxeles, programar píxeles, comprobar su CRC-32 y escribir la cabecera al final. Ver `ferrite-sstv.js` y `FerriteSstv.kt`.

## Secuencia de validación para fusionar

1. Aplicar los siete archivos y los hooks de `Profile.kt`, `ProfileActivity`/recursos, `AndroidManifest.xml` y `SatelliteActivity.kt`.
2. Compilar los sabores `fdroidDebug` y `githubDebug` con el Gradle Wrapper de RadiCodex.
3. Añadir pruebas unitarias para el payload `SLOT` (slot 0–2, frecuencia RX, split TX), COBS/CRC, parseo de respuesta y rechazo de frecuencia no confirmada.
4. Probar permisos Android 11 y 12+, PIN, pérdida BLE, `unknown type`, timeout, cancelación, AOS/LOS y salida de la pantalla.
5. En banco y con carga ficticia, comprobar slot y lectura de frecuencia; primero sin uplink y después split. Confirmar que nunca se activa PTT.
6. Probar el flujo completo desde perfil Ferrite seleccionado, pase RadiCodex y confirmación CAT. Verificar que otro perfil conserva su flujo anterior.

No he compilado ni probado con una radio en esta sesión. Este paquete contiene el código y los cambios de integración preparados, no un APK validado ni cambios ya fusionados en el checkout.

## Referencias

- [Ferrite Link Protocol](https://ferritefw.dev/dev/link-protocol/) (GATT FFE0/FFE1, `SLOT`, `MSGS`/`MSG_SEND`, registros SAT y negociación de capacidades).
- [Manual Ferrite](https://ferritefw.dev/manual/) (Bluetooth y comportamiento en el radio).
- [Repositorio FerriteFW/ferrite](https://github.com/FerriteFW/ferrite).

El cliente es una integración independiente de BricoHams; no redistribuye Ferrite Console ni firmware. Revisa la licencia vigente antes de distribuir la app.


Los fragmentos concretos para ProfileRadio, la prueba BLE, el enrutamiento desde el pase y el manifiesto están en [hooks/PROFILE-Y-PASE.md](hooks/PROFILE-Y-PASE.md).



