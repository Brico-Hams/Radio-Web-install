# Informe: TX remota v2 y relé (2026-12-15)

Rama `feat/remote-tx` (worktree `C:\HamRadio\_copilot_runs\remote-tx`). Todo en commits **locales**; nada subido a GitHub.

## Estado

| Parte | Estado | Commit |
|---|---|---|
| Micrófono perdido suelta el PTT; avisos de corte de TX | Hecho | 1f808e78 |
| Panel: errores en la tarjeta, Desbloquear, recursos/aislamiento, sesión 10→60 min, fin de la avalancha de 401 | Hecho | 23a9922b |
| Consola: texto de TX correcto, equipo retirado, avisos de micrófono, sin «Error del rotor.» sin rotor | Hecho | 531335f3 |
| FTX-1: potencia leída con la orden CAT `PC` (cabezal / SPA-1) para el permiso y el registro; vigilante robusto con carga | Hecho | 1f473756 |
| Relé propio como entrada v2 (Tarea 7) | Hecho | 6ab4f565 |
| Clientes por el relé; el QR lo lleva (Tarea 8) | Hecho | c4a3fd51 |
| Consola Android por el relé (puente local en la app) | Hecho | da024a33 |
| Documentación 5 idiomas + CHANGELOG (Tarea 9, paso 1) | Hecho | eb1b909f |
| Revisión de seguridad independiente + arreglos | Hecho | 2ac4e2b1 |
| Pruebas inestables con carga | Arregladas | e4d356d0, 24c28d72, aadc281f |
| Pruebas de banco (Tarea 9, paso 3) | **Pendiente: necesita al titular** | — |
| PR / push / etiqueta v1.0.0 | **Pendiente de tu decisión** | — |

## Verificación

- `npm test` completo: 1878 pasan, 0 fallan, 3 omitidas.
- Android `:app:testGithubDebugUnitTest`: 785 pruebas, 0 fallos; lint en verde.
- `check-secrets`: limpio en cada commit.

## Revisión de seguridad

Sin hallazgos críticos ni altos: todo camino de TX pasa por el permiso y falla cerrado.
Arreglados: potencia nominal por debajo del máximo del modelo (medio), límite de peticiones compartido por el relé (medio),
token del puente Android al pausar, carrera del vigilante, FT8/FT4 sin latido del cliente, permiso completo revisado cada 250 ms
en TX, canales pendientes del relé limitados.

**Queda para tu decisión (bajo):** cada pulsación de PTT se anota en la misma lista de auditoría (10 000 entradas) que los
eventos de seguridad; unas 5000 pulsaciones desplazan los registros antiguos de activaciones y altas.
Opción: registro de TX en un archivo propio rotativo.

## Lo que necesita al titular

1. **Pruebas de banco** con carga ficticia, ≤ 2 s, 14.200.700: repetir la 3 (voz), 4 (CW y sintonía), 5 (FT8) y QMX+/truSDX.
   La TX está desactivada en todas las radios: hay que activarla en el panel (las declaraciones son tuyas).
   La estación de prueba sigue con el código anterior: reiníciala para probar lo nuevo.
2. **Restaurar EA5KAO a 10 W** en el panel (quedó en 100 W; inofensivo mientras la TX esté desactivada).
3. **Cambiar el PIN del agente de prueba** (se pegó en la conversación).
4. Al terminar el banco: parar la estación y el vigilante de PTT, restaurar `remote-station.json` desde
   `remote-station.before-bench-tx.json` y comprobar que no queda ningún rigctld.
5. Decidir push de `feat/remote-tx` y el PR.

## Notas

- El catálogo añade `maxPowerW` solo para 9 modelos (IC-705 10 W; IC-7100, IC-7300, IC-7610, IC-9700, TS-590SG, FT-710,
  FT-991A y FT-891 100 W). Con un modelo desconocido se usa la potencia nominal que escribas: escribe el máximo real de la radio.
- Al regenerar la ayuda quedaron ~200 archivos `ayuda-*.html` y `F4HWN-PRESETS.md` marcados como modificados solo por finales
  de línea (sin cambios de contenido); no se han incluido en ningún commit.
- `android/local.properties` (ignorado por git) apunta al SDK local para poder compilar.
