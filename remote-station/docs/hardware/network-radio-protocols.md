# Protocolos de red: SmartSDR y Hermes-Lite 2

Estas implementaciones son primitives puras para una futura CLI de diagnóstico:
codifican una consulta SmartSDR `info`, validan su respuesta correlacionada y
preparan/decodifican únicamente el paquete de descubrimiento Metis. No abren
sockets, no descubren equipos por sí solas, no cambian ajustes ni arrancan
streams. No son drivers de radio completos ni validación de hardware.

## SmartSDR TCP/IP

`smartsdr_protocol.py` implementa:

- `build_query(SmartSdrReadCommand.INFO, sequence) -> bytes`: crea
  `C<sequence>|info\n`. La documentación oficial de FlexRadio muestra `info`
  como consulta de parámetros de radio.
- `parse_response(frame, expected_sequence) -> SmartSdrResponse`: requiere una
  respuesta `R<sequence>|<hex_response>|<message>` con terminador de línea,
  limita la secuencia y el código a 32 bits, verifica la secuencia esperada y
  conserva el texto de respuesta sin interpretarlo. El código de éxito es cero.

Desde la integración Flex, `smartsdr_protocol.py` (y su espejo
`smartsdr-core.cjs` para el taller Node) también incluye descubrimiento
UDP 4991/4992, sesión TCP 4992, medidores VITA-49, comandos con allowlist y TX
protegido (desactivado por defecto, con tope de tiempo, disparo por ROE alta y
desactivación explícita al desconectar). Las fuentes y los puntos "pendiente de
fuente" (keepalive, panadapter/cascada VITA-49, formato heredado de cadenas)
están en [FLEX-SMARTSDR-API.md](../FLEX-SMARTSDR-API.md). El texto siguiente
describe el codec original `info`.

La allowlist de `info` solo expone `info`; no acepta comandos CAT, texto arbitrario,
consultas adicionales, setters, `xmit` ni PTT. La documentación oficial sitúa
la API TCP en el puerto 4992. El transporte y el manejo de las respuestas de
estado asíncronas quedan fuera del codec.

### Candidatos FlexRadio

El catálogo local contiene estos 13 candidatos de red: AURORA-510/510M/520/520M,
FLEX-6400/6400M/6600/6600M/6700/8400/8400M/8600/8600M. La especificación
SmartSDR consultada acredita la sintaxis común de la API; no acredita que cada
modelo de esa lista implemente esa API, ni una versión de firmware concreta.
AetherSDR enumera varios FLEX-6000/8000 y nombres `AU-510/520`, pero su
documentación identifica FLEX-8600 con firmware 4.2.18 como objetivo activo de
pruebas y no resuelve la equivalencia exacta entre `AU-*` y las etiquetas
`AURORA-*` del catálogo local. Por tanto, todos los candidatos permanecen sin
compatibilidad individual verificada en BricoHams.

Esta integración no añade ni certifica transporte de red para otros candidatos
del catálogo: Icom IC-705/7100/7200/7300/7300MK2/7410/7600/7610/7700/7760/
7800/7850/7851/905/9100/9700/R8600; Kenwood TS-590S/590SG/890S/990S; Yaesu
FT-710/991A/FTDX10/FTDX101D/FTDX101MP/FTDX3000/FTX-1; Elecraft K3S/K4;
(tr)uSDX; y QMX+. Los codecs previos del proyecto, si existen, conservan su
alcance y evidencia separados.

## Hermes-Lite 2 / openHPSDR Protocol 1

`hermes_lite_protocol.py` ofrece:

- `build_discovery_request() -> bytes`: devuelve el paquete fijo de 63 bytes
  `EF FE 02` seguido de 60 ceros. El destino UDP documentado es el puerto 1024;
  el caller elige la interfaz/dirección y realiza el envío.
- `parse_discovery_reply(packet) -> HermesLiteDiscoveryReply`: requiere
  exactamente 60 bytes, cabecera `EF FE`, estado `02` (idle) o `03` (streaming)
  y board ID `06`. Expone MAC, estado, byte de gateware sin convertir y board
  ID. No negocia una sesión ni empieza/para streaming.

La referencia pública de AetherSDR cita la guía openHPSDR Protocol 1 y el
wiki/gateware Hermes-Lite 2, y documenta board ID `0x06` y la estructura de
descubrimiento. El ID identifica la familia Hermes-Lite; por sí solo no
distingue inequívocamente un Hermes-Lite 2. La única candidata Hermes-Lite en el
catálogo es Hermes Lite 2; su identificación exacta y compatibilidad en
BricoHams aún requieren comprobar hardware y firmware.

### Acoplador LDG AT-1000 Pro II con HL2 IO Board

El firmware de Aleziss/VA2CST v1.6 para el Pico de la placa N2ADR implementa la interfaz START/KEY del acoplador. El autor documenta una prueba con el LDG AT-1000 Pro II con firmware **V1.7**. Según el proyecto, V1.8 deshabilita los puertos RADIO y METER. El soporte AH-4 se diseñó a partir de documentación y mediciones con un IC-7300 y queda pendiente de prueba con un AH-4 físico. [Requisitos y cableado de referencia](https://github.com/Aleziss/HL2IOBoard-LDG-AT1000-ProII#requirements).

| Señal | HL2 IO Board | Función |
| --- | --- | --- |
| START | J6 Out6 | Salida que conmuta a masa para solicitar el ciclo. |
| KEY | J8 In2, con pull-up P3 | Entrada por la que el acoplador solicita y libera la portadora. |
| KEY del amplificador final | J6 Out5 | El secuenciador mantiene el final en bypass durante el ajuste automático. |
| KEY del amplificador excitador (driver) | J6 Out7 | Salida opcional para la etapa que suministra potencia al acoplador durante el ajuste. |
| Masa | G1, G2 o G3 | Referencia común. El LDG usa una fuente externa de 12 V. |

El DB9 del montaje transporta señales discretas. Un adaptador RS-232 puede dañar la placa. En una actualización desde v1.4 o anterior, revisar el puente opcional de J4 pin 7 a J8 In5, ya que Out7 ahora pertenece al secuenciador. Dejar desactivado **Pin Control** en Thetis para evitar escrituras sobre las mismas salidas. [Cableado, migración y ajustes](https://github.com/Aleziss/HL2IOBoard-LDG-AT1000-ProII#wiring-tuner-and-amplifier).

El Pico comprueba KEY en reposo, activa START durante 560 ms y espera que KEY quede a nivel bajo antes de pedir portadora a Thetis mediante `0xEE`. Cuando KEY vuelve a nivel alto, el Pico pide cortar RF. El firmware limita el ciclo a 30 s. Para el LDG, `0x00` solo confirma el cierre del ciclo. El puerto RADIO devuelve el mismo estado si el ajuste falla, por lo que la confirmación remota requiere una medida de ROE fiable. [Secuencia START/KEY](https://github.com/Aleziss/HL2IOBoard-LDG-AT1000-ProII#how-it-works).

#### Integración propuesta en RadiCodex

1. Ejecutar Thetis junto al agente y mantener el tráfico del HL2 en la red local. El puente propuesto usaría el CAT de **Thetis v2.10.3.15 modificado por VA2CST**, que documenta `ZZTT` para ajuste automático y `ZZTY` para reset/bypass. En el LDG, reset/bypass alterna entre bypass y el último ajuste memorizado. Registrar el comando como solicitado y mostrar la posición únicamente si existe una lectura independiente. [Versión y comandos](https://github.com/Aleziss/HL2IOBoard-LDG-AT1000-ProII#thetis-modifications).
2. Autorizar el ajuste con permiso TX para ese HL2 y una reserva exclusiva de transmisión. Mantener el corte local de RF ante pérdida de sesión, cancelación o vencimiento de la reserva. Verificar el mecanismo de cancelación antes de habilitar la función remota. La placa conserva la secuencia de relés y el agente controla el acceso.
3. Mostrar estados de solicitud, ajuste activo, ciclo finalizado sin verificación de ROE y fallo. Publicar `0xFA` (KEY ocupado al iniciar), `0xFB` (sin solicitud de portadora), `0xFC` (fallo señalado por AH-4) y `0xFD` (tiempo máximo) si el adaptador obtiene esa telemetría. Registrar operador, radio, frecuencia, duración y resultado.
4. Validar primero errores y pérdida de sesión con un puente simulado. En banco físico, medir la potencia a la entrada del LDG y comprobar el retardo de RF y la secuencia del driver y del final. El proyecto indica 10–25 W a la entrada del LDG para ajustar. [Secuenciador y mediciones](https://github.com/Aleziss/HL2IOBoard-LDG-AT1000-ProII/blob/main/docs/AMPLIFIER_SAFETY.md).

El perfil LAN de RadiCodex usa Hamlib 2040 vía piHPSDR para CAT. El puente Thetis, la lectura del acoplador y la validación física quedan pendientes. En modo ALT RX del firmware citado, J9 se selecciona en RX y J10 en TX, por lo que ese modo tampoco acredita monitorización simultánea por J9 durante TX para QO‑100. [Conmutación ALT RX](https://github.com/Aleziss/HL2IOBoard-LDG-AT1000-ProII#-rf-input-mode-control-alt-rx).

## Evidencia, límites y validación

- FlexRadio, documentación SmartSDR API: [TCP/IP API](https://github.com/flexradio/smartsdr-api-docs/wiki/SmartSDR-TCPIP-API)
  y [comando `info`](https://github.com/flexradio/smartsdr-api-docs/wiki/TCPIP-info).
- AetherSDR, documentación de HL2 y script de descubrimiento (referencia
  pública secundaria fijada a `ae99396124081e304c6d7bcea9a7605f5a921f32`):
  [guía HL2](https://github.com/aethersdr/AetherSDR/blob/ae99396124081e304c6d7bcea9a7605f5a921f32/docs/user/docs/hermes-lite-2.md)
  y [discover.py](https://github.com/aethersdr/AetherSDR/blob/ae99396124081e304c6d7bcea9a7605f5a921f32/tools/hl2/discover.py).
- Los codecs y pruebas son originales y sintéticos; no incorporan código de
  terceros. No se conectó ni probó ningún equipo físico.
