# Compartir una estación entre varios operadores

Guía corta para el titular y sus operadores. El detalle técnico está en [REMOTE_STATION.md](REMOTE_STATION.md#modo-multioperador-v2-varios-equipos-fase-2a-la-tx-sigue-sin-poder-activarse).

## Dar de alta a un operador

1. En el PC de la estación, abre la administración local (`http://127.0.0.1:8789`) y entra con tu PIN.
2. En **Operadores**, crea el operador y elige por radio: **Sin acceso**, **Escucha** o **Control RX**. El permiso de transmitir es aparte: pide bandas y potencia máxima.
3. Crea una invitación. Vale una sola vez y caduca a los 5 minutos.
4. El operador la abre en su cliente:
   - **Escritorio:** pega el enlace.
   - **Android:** pulsa **Escanear QR**. La cámara solo se usa en ese momento, y las pantallas de alta no admiten capturas.
   - **Navegador, solo en la red local:** abre el enlace.
5. Comprueba que el número de 6 cifras es el mismo en los dos lados y aprueba el alta en el PC.

No envíes la invitación por un canal público: quien la use primero ocupa el alta, aunque sin tu aprobación no entra.

## Usar una radio por turnos

Cada radio tiene como mucho un operador con el control. En la consola, la tarjeta **Estación y turnos** muestra quién la usa.

- **Pedir turno.** Si la radio está ocupada, entras en la cola. Cuando queda libre y se confirma la recepción, tienes 60 segundos para tomar el control; después pasa al siguiente.
- **Dejar el turno.** Sales de la cola. También sales si tu cliente deja de responder 30 segundos.
- **Reservar.** De 10 minutos a 4 horas, con 14 días de antelación como máximo y hasta 5 reservas por operador. Durante tu reserva, nadie más puede *tomar* el control.
- **Anular.** Cada operador anula las suyas; el titular, cualquiera desde la administración.

Un turno o una reserva **nunca corta a quien ya tiene la radio**, no da permiso de transmitir y no aprieta el PTT. Para retirar el control a alguien, el titular usa la administración.

## Android con la pantalla apagada

Con la consola abierta, la app muestra una notificación permanente con el estado y el botón **Desconectar**. Si permites las notificaciones, sigues escuchando con la pantalla apagada. Al salir de la pantalla o perder la conexión el PTT se suelta, y nunca vuelve a pulsarse solo.

## Encontrar la estación sin saber su IP

Añade `"mdns": true` a `remote-agent.json` y reinicia el agente: la estación responde a `radicodex.local` solo en la interfaz de red elegida. Está apagado por defecto porque cualquiera de esa red puede ver que hay una estación. No anuncia indicativos ni nombres.
