# Agente RadiCodex alojado en FoxSDR

Módulo nativo ABI 3 para FoxSDR. El panel del módulo aloja los comandos **Iniciar agente RadiCodex** y **Detener agente RadiCodex** y muestra el estado del proceso. El agente central ejecuta su código Node.js en un proceso hijo. El módulo usa una tubería local para vincular el ciclo de vida del agente con FoxSDR.

## Compilación

```sh
cmake -S integrations/foxsdr -B build/foxsdr
cmake --build build/foxsdr --config Release
```

Instala el módulo resultante en el directorio de plugins nativos de FoxSDR y reinicia FoxSDR con estas variables de entorno:

| Variable | Valor |
| --- | --- |
| `RADICODEX_NODE` | Ruta absoluta de Node.js. |
| `RADICODEX_CENTRAL` | Ruta absoluta a `remote-central.cjs` en la instalación con sus dependencias. |

Configura primero el agente central con el procedimiento habitual. El módulo usa la configuración predeterminada de ese usuario. Abre el panel RadiCodex y usa los comandos del plugin para iniciar o detener el agente. «Proceso iniciado» confirma el arranque del proceso. Comprueba el estado de la estación desde el cliente habitual.

El módulo incorpora la cabecera ABI MIT de FoxSDR. La integración usa el ciclo de vida del agente central. El encaminamiento de audio, espectro e I/Q de FoxSDR hacia el agente queda pendiente. [API nativa de plugins](https://github.com/wonderingStars/foxsdr/blob/main/docs/PLUGIN-API.md).
