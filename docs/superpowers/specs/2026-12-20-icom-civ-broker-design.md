# Gestor CI-V para escribir menús Icom

Estado: borrador para aprobación del titular (20-12). Enfoque elegido: **A, gestor delante de Hamlib**; USB primero, LAN después.

## Qué y por qué

Los mapas `1A 05` de 12 Icom (commit `f5e1e688`) y el del IC-705 ya están en el catálogo, pero el agente los deja en
solo lectura: no hay forma de enviar CI-V binario sin abrir el mismo puerto que Hamlib. El titular quiere escribir esos
menús desde la consola con la misma seguridad que el resto: nada de terminal CAT libre y sin tocar las protecciones de PTT.

## Objetivos

- Un **gestor CI-V** que sea el único dueño del puerto USB de la radio. Hamlib sigue haciendo todo el trabajo diario
  (frecuencia, modo, split, medidores, PTT), pero entra por el gestor.
- Lectura y escritura de los ajustes `1A 05` del mapa del modelo, con las 11 etapas de escritura segura (abajo).
- Pruebas con radio simulada y con Hamlib real contra la radio simulada; pruebas en banco solo con el titular presente.

## Fuera de alcance (ahora)

- **LAN/Wi-Fi.** La red nativa de Icom (UDP con sesión) es un proyecto aparte. Las Icom por LAN siguen con wfview como hoy.
- Android: el IC-705 por USB en Android ya tiene su propia tabla (`RigSettings.kt`); no cambia.
- Mapas que faltan: IC-7300 original (no hay mapa; el del MK2 no vale), IC-7200 (su manual no trae tabla), IC-7800 (sin
  manual). Quedan en solo lectura hasta tener la fuente; descargarla exige permiso del titular.
- Ajustes compuestos (varios campos) del mapa: siguen en solo lectura.

## Antiobjetivos (fallaría aunque funcione)

- Que el gestor retrase **una liberación de PTT** o la parada del watchdog, aunque sea unos milisegundos más de lo que ya tarda la cola.
- Que una orden que no sale del mapa llegue a la radio por el camino de ajustes.
- Que Hamlib y el gestor abran el mismo COM.
- Que `menuUnlocks` o cualquier ajuste cambie los límites TX del agente.

## Enfoques considerados

| Enfoque | Qué hace | Por qué no / por qué sí |
|---|---|---|
| **A. Gestor delante de Hamlib (elegido)** | El gestor abre el COM; Hamlib se conecta al gestor por TCP local (`rigctld -r 127.0.0.1:<puerto>`, Hamlib 4.7.2 `src/rig.c` trata `host:puerto` como puerto de red para cualquier modelo). | Hamlib conserva todas las capacidades medidas; una sola cola; el gestor ve las tramas de PTT. |
| B. Controlador nativo sin Hamlib | Ampliar `scripts/native-rigctld.cjs` con un controlador Icom completo. | Reescribir frecuencia, modos, split, medidores y niveles para 12 modelos; más banco y menos cobertura. |
| C. Orden `w` de Hamlib | Mandar las tramas `1A 05` a través de rigctld. | Vetado por el titular en el rigctld compartido; sin cola propia. |

## Diseño

### Dónde vive

En el proceso hijo de cada radio (`remote-radio-agent.cjs`, modo v2), que ya arranca rigctld y el agente:

```
remote-radio-agent (un proceso por radio)
 ├─ icom-civ-broker   abre COMn (serialport), escucha en 127.0.0.1:<puerto libre>
 ├─ rigctld -m <modelo> -r 127.0.0.1:<puerto del gestor> -T 127.0.0.1 -t <puerto rigctld>
 └─ createRemoteAgent  habla con rigctld como hoy; los ajustes CI-V van al gestor en memoria
```

Solo se usa el gestor si la radio es Icom por USB, su familia de ajustes tiene mapa CI-V (`civMenu` o
`civSettings`) **y** el PTT va por CAT. Si el `setConf` de la estación pone `ptt_type` en RTS/DTR, Hamlib necesita
mover esa línea del COM y por TCP no puede: esa estación arranca como hoy, con los menús en solo lectura, y el registro
lo explica (decisión de diseño). Con cualquier otra radio el arranque no cambia. `serialport` pasa a ser dependencia del agente de
escritorio (ya lo pide `native-rigctld.cjs`); si falta, el agente arranca como hoy (Hamlib directo al COM, menús en
solo lectura) y lo dice en el registro.

### Módulos

| Archivo | Función |
|---|---|
| `icom-civ-transport.cjs` | Abrir el puerto con DTR y RTS **bajos** salvo que `setConf` diga `dtr_state`/`rts_state` ON (en Icom la línea puede manipular TX si el menú "USB SEND/Keying" la usa), cortar tramas `FE FE … FD`, descartar el eco de la toma CI-V (tramas idénticas a la que acabamos de escribir). Sin lógica de radio. |
| `icom-civ-broker.cjs` | Dueño del transporte. Servidor TCP de un solo cliente (Hamlib). Cola única: una transacción en vuelo; termina con la primera trama de la radio dirigida al controlador (`E0`) o por timeout. Reenvía a Hamlib las tramas de difusión (`00`, transceive). |
| `icom-civ-profiles.json` | Por modelo: dirección CI-V por defecto, velocidad, `1C 00` (PTT) disponible, familia de ajustes. Datos sacados de los mapas y de Hamlib, con fuente. |
| `icom-civ-safety.cjs` | Reglas puras: qué tramas puede generar el camino de ajustes (solo `1A 05 <sub>` del mapa, valor ya validado), clasificación de tramas de Hamlib (inicio de TX `1C 00 01`, fin de TX `1C 00 00`). |
| `radio-settings.cjs` | Sin códec nuevo: `civCodec` ya construye y lee las tramas; el servicio de ajustes ya hace copia, relectura, restauración, auditoría, límite de frecuencia y rechazo en TX. Se le da un `readValue`/`writeValue` que va al gestor. |
| `remote-agent.cjs` | `liveFor` acepta los ids CI-V cuando el gestor está activo; la lista de ajustes de esas familias deja de forzarse a solo lectura. |

### Cola y prioridades

- Una transacción en vuelo; timeout por transacción **300 ms** (las Icom responden en decenas de ms). El camino de
  ajustes nunca encadena más de una transacción sin soltar la cola, así que Hamlib espera como mucho una.
- **Prioridad:** tramas de fin de TX (`1C 00 00`) de Hamlib pasan delante de todo lo encolado. Una transacción de
  ajustes en vuelo no se interrumpe (ya está en el cable), pero no se encola ninguna otra hasta que salga el fin de TX.
- **Retención de TX:** mientras dure una escritura de ajustes (pasos 6-10), una trama de inicio de TX de Hamlib se
  retiene; si la escritura no acaba en 1 s, se abandona la escritura (sin restaurar a ciegas: se registra) y la trama sale.
  La radio nunca recibe un ajuste con TX activo por esta vía.
- Desconexión del COM a mitad: la transacción falla, el servicio marca la escritura como "sin confirmar", no reintenta,
  y lo registra. Al volver el puerto, la siguiente lectura muestra el valor real.

### Escritura segura (las 11 etapas)

1. Modelo y conexión: el gestor está abierto y el modelo tiene mapa; si no, 409.
2. Permisos: rol operador (ya existe); grupos bloqueados solo con `menuUnlocks` del titular (ya existe).
3. RX confirmado: el gestor envía `1C 00` (leer PTT) justo antes y exige `00`. Sin respuesta o desconocido: rechazo.
4. Leer y guardar el valor original (`1A 05 <sub>`), auditado.
5. Validar el nuevo valor contra el mapa (rango, ancho BCD, opciones): ya lo hace `encodeValue`.
6. Retener inicios de TX (arriba).
7. Enviar solo la trama que genera `civCodec.writeCommand` desde el mapa; `icom-civ-safety` la comprueba otra vez.
8. Exigir `FB`; `FA` o silencio = error.
9. Releer.
10. Coincide: hecho. No coincide: restaurar el valor original si la radio sigue en RX, releer y registrar.
11. Auditoría: el registro que ya escribe el servicio (`backup`, `written`, `restored`, `refused`).

Varios operadores a la vez: una escritura cada vez (el servicio ya devuelve 409 "otra escritura en curso").

### Pruebas

- `tests/icom-civ-transport.test.cjs`, `tests/icom-civ-broker.test.cjs`, `tests/icom-civ-settings.test.cjs` con una
  radio simulada (transporte en memoria) que responde a `1A 05`, `1C 00`, `03`, con modos para:
  respuestas erróneas (`FA`, trama corrupta), incompletas, tardías (más de 300 ms), eco, difusiones, desconexión a mitad
  de escritura, dos operadores a la vez, trama fuera del mapa, TX activo o estado desconocido, y fin de TX de Hamlib
  mientras hay ajustes en cola (debe salir primero).
- Integración con **Hamlib real**: si `rigctld` está instalado, se arranca contra el gestor con la radio simulada y se
  comprueba `f`/`F`/`t` y una escritura de ajuste intercalada. Se omite (skip) si no hay Hamlib.
- `tests/icom-civ-hil.test.cjs`: solo con `RADICODEX_HIL_ICOM=COMn` y el titular presente; solo lecturas y escrituras de
  ajustes de clase `rx`, sin TX. Se omite siempre en CI.

### Prioridades de modelos

| Prioridad | Modelos | Estado del mapa |
|---|---|---|
| P1 | IC-705, IC-9700 | listo |
| P1 | IC-7300 | falta mapa (manual por descargar, con permiso) |
| P2 | IC-7300MK2, IC-7610, IC-905 | listo |
| P3 | IC-7100, IC-7410, IC-7600, IC-9100 | listo |
| P3 | IC-7200 | sin tabla en el manual |
| P4 | IC-7700, IC-7760, IC-7850/7851 | listo |
| P4 | IC-7800 | falta manual |
| Solo RX | IC-R8600 | listo; sin PTT, el paso 3 usa "radio sin TX" del catálogo |

Todos usan el mismo gestor; un modelo se habilita en cuanto tiene mapa. Ningún ajuste del IC-705 se supone en otro modelo.

## Lo que decide quien construya

Nombres internos, forma exacta de la cola, cómo se elige el puerto TCP libre (ya hay utilidad para rigctld), mensajes
de error, y cómo se muestra en la consola que una radio tiene "menús escribibles vía gestor".

## Riesgos conocidos

- En Windows el sistema puede subir DTR un instante al abrir el COM, antes de que el gestor lo baje. Hamlib tiene el
  mismo problema hoy; se comprueba en la prueba HIL con el menú de manipulación por USB de la radio en OFF.
- Paquetes (MSI/MSIX/OTA): `serialport` es un módulo nativo; se empaqueta compilado por sistema. Sin él, sin gestor
  (decisión de diseño: el agente no falla, solo deja los menús en solo lectura).
- Hamlib puede tener timeouts propios más cortos que una transacción retenida: se mide en la integración con Hamlib real.
- Algunos modelos envían transceive aunque se desactive; el gestor los reenvía a Hamlib sin tocarlos.
- Sin Icom en el banco: todo lo que no cubre la radio simulada queda "sin comprobar en radio real" hasta la prueba HIL.
