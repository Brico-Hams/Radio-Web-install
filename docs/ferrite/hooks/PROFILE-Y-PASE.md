# Hooks de perfil y selección de pase en RadiCodex

Estos fragmentos muestran los dos puntos del repo anfitrión que completan la integración del módulo.

## Profile.kt — acción disponible y perfil firmware explícito

Dentro de `Tool`:

```kotlin
FERRITE_LINK(R.string.home_open_ferrite_link, FerriteLinkActivity::class.java),
```

Dentro de `ProfileRadio`:

```kotlin
FERRITE_RT950(null, "Radtel RT-950 Pro · Ferrite Link", listOf(CatTransport.BLE),
    setOf(Tool.RT950, Tool.APRS_CHAT, Tool.TEMPLATES, Tool.FERRITE_LINK))
```

Si los argumentos del enum están posicionales en la versión de RadiCodex, conserva ese formato. El perfil genérico `RT950` no debe convertirse automáticamente a Ferrite.

## ProfileActivity.kt — prueba BLE

En la rama donde se selecciona qué pantalla abrir para probar BLE:

```kotlin
val screen = when (profile.radio) {
    ProfileRadio.RTS10 -> RtS10Activity::class.java
    ProfileRadio.FERRITE_RT950 -> FerriteLinkActivity::class.java
    else -> Rt950Activity::class.java
}
startActivity(Intent(this, screen))
```

## SatelliteActivity.kt — botón del pase

En la acción de CAT asociada al pase ya calculado, reemplaza solo la apertura de `CatActivity`; mantiene la validación de banda y fin de pase:

```kotlin
val planText = SatellitePlanJson.encode(track.plan)
when (ProfileStore.load(this).radio) {
    ProfileRadio.FERRITE_RT950 -> {
        val transponders = org.json.JSONArray().put(org.json.JSONObject()
            .put("description", track.plan.tle.name)
            .put("mode", "FM")
            .put("downlinkHz", track.plan.downlinkHz)
            .put("uplinkHz", track.plan.uplinkHz))
        startActivity(Intent(this, FerriteLinkActivity::class.java).apply {
            putExtra(Rt950Activity.EXTRA_PLAN, planText)
            putExtra(Rt950Activity.EXTRA_TRANSMITTERS, transponders.toString())
        })
    }
    else -> startActivity(Intent(this, CatActivity::class.java)
        .putExtra("satellite-plan", planText))
}
```

El botón para el perfil Ferrite abre una pantalla de seguimiento, no escribe automáticamente el registro SAT. Tras conectar BLE, el operador elige slot y confirma **Tomar control CAT y seguir este pase**. El módulo envía comandos `SLOT` y mantiene PTT bajo control físico.

## AndroidManifest.xml

Añade dentro de `<application>`:

```xml
<activity android:name=".FerriteLinkActivity" android:exported="false" />
```

Los permisos BLE ya están en el manifiesto actual.

## Recursos

Añade `home_open_ferrite_link` en los directorios `values`, `values-en`, `values-fr`, `values-de` e `values-it` (o los directorios de idioma que use el repo), por ejemplo:

```xml
<string name="home_open_ferrite_link">Ferrite Link (BLE/CAT)</string>
```

El nombre visible del perfil se define en `ProfileRadio.FERRITE_RT950.fixedName`.



