# Interfaz BricoHams de contactos secos para rotores

Rev. A — prototipo de firmware manual. Conserva el mando original y coloca
contactos normalmente abiertos en paralelo con los pulsadores/switches de giro
del mando. **No conmuta directamente las líneas del motor, freno, alimentación
ni potenciómetro.**

## Alcance actual

- MCU: Arduino Nano / ATmega328P, 5 V, USB serie a 115200.
- Cuatro salidas de relé: AZ CW/CCW y EL UP/DOWN.
- Solo una salida puede activarse cada vez.
- Parada automática al perder el lease serie (300 ms), tras 1,5 s de movimiento
  acumulado por sesión de jog, al abrir el circuito de STOP o al quitar la llave
  local de habilitación.
- Comandos: `PING`, `STATUS`, `STOP` y `JOG <AZ|EL> <CW|CCW|UP|DOWN> <1..300 ms>`.
- El agente RADICodex será el único proceso que abre el puerto USB y traducirá
  usuarios autenticados a estas órdenes.

No implementa lectura AZ/EL, goto, park, seguimiento, conmutación coaxial ni
calibración. Sin realimentación de posición no se acepta un objetivo angular.
El G-250 y KR-500A son el primer par de integración previsto; el firmware no
incluye aún perfiles eléctricos de esos mandos.

## Interfaz de cableado lógica

| Señal Nano | Conexión en la placa | Estado seguro |
| --- | --- | --- |
| D2 | driver relé AZ CW | LOW |
| D3 | driver relé AZ CCW | LOW |
| D4 | driver relé EL UP | LOW |
| D5 | driver relé EL DOWN | LOW |
| D6 | ENABLE local, contacto a GND | abierto = bloqueado |
| D7 | STOP NC, contacto a GND | abierto = parada |
| D8 | LED de estado opcional | apagado al arrancar |
| GND | solo retorno lógico | no compartir con el circuito del motor |
| USB | enlace serial RADICodex | no alimentar el mando del rotor |

Cada salida de relé usa un contacto aislado COM/NO conectado **en paralelo al
contacto de mando correspondiente**, después de identificarlo en el esquema y
confirmarlo con mediciones sin tensión. El mando original debe seguir moviendo
el rotor cuando se desconecta la interfaz. STOP local de emergencia y límites
físicos independientes deben actuar sobre el mando/energía del rotor aunque el
MCU o USB fallen. La entrada D7 es supervisión lógica, no sustituye ese corte.

Los cuatro relés, sus distancias de aislamiento, terminales y tensión/corriente
de contacto se seleccionarán tras confirmar el circuito de cada mando. Mantener
separación física de los contactos de mando frente a USB y lógica; no rutear
señales de potencia de motor por esta placa. Ningún esquema de cableado por pin
de rotor se considera aprobado hasta cotejar la revisión exacta del controlador.

## Protocolo serie v0

Una línea ASCII terminada en LF. Respuestas terminadas en CRLF.

- `PING` → `PONG,1`
- `STATUS` → `STATUS,<armed>,<relay>,<lease_ms>,<jog_session_ms>,<READY|LOCKED>`
- `STOP` → `OK,STOPPED`
- `JOG AZ CW 250` → `OK,JOG,AZ_CW,250`
- `JOG AZ CCW 250` → `OK,JOG,AZ_CCW,250`
- `JOG EL UP 250` / `JOG EL DOWN 250` análogos

El host debe renovar un jog antes de 300 ms enviando la misma orden; al cesar,
la salida cae. El tiempo máximo de un jog renovado es 1500 ms; después queda
bloqueado (`LOCKED`) hasta enviar `STOP`. Si el lease caduca antes, el jog
siguiente empieza a contar de cero. El host debe enviar `STOP` al cerrar la
sesión. Códigos `ERR,DISARMED`, `ERR,STOP_LOOP`, `ERR,OPPOSITE`,
`ERR,DEADTIME` (50 ms entre movimientos), `ERR,LEASE_RANGE`, `ERR,MAX_JOG`,
`ERR,COMMAND` y `ERR,LINE_TOO_LONG` indican rechazo.
No enviar otros comandos arbitrarios al puerto.

## Preparación

1. Aislar el Nano de todos los mandos y comprobar el nivel bajo de las cuatro
   señales en arranque y reset.
2. Cargar `firmware/rotor_button_bridge/rotor_button_bridge.ino`.
3. Comprobar `PING`, `STATUS`, ENABLE, STOP y lease únicamente con indicadores
   o cargas de ensayo, sin motor conectado.
4. Dibujar un mazo individual por controlador desde su manual: contactos de
   botones, estado de STOP, sensor de posición y conectores; comprobar continuidad
   con el controlador desconectado de red y marcar cada conductor en ambos
   extremos.
5. Conservar movimiento deshabilitado en RADICodex hasta completar revisión
   eléctrica, prueba en banco y aceptación supervisada.

## Prueba sin placa

`node --test tests/rotor-button-bridge.test.cjs` compila este mismo firmware para
el PC (necesita `g++`) y comprueba ENABLE, STOP, lease, inversión, tope de 1,5 s
y puerto serie saturado. No sustituye la prueba en banco con el Nano y los relés.

## Límite de fabricación

Este firmware no constituye un lanzamiento de placa. Los Gerber siguen
pendientes de congelar el circuito: faltan el modelo/revisión exactos de cada
mando, tensión de sus contactos, conector real, pinout del sensor de rumbo,
finales de carrera y decisión de entrada de parada. La placa de potencia se
mantendrá separada y específica por familia. No fabricar ni conectar al rotor
a partir de este esquema lógico.
