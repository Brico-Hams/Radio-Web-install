# TX remota real en la estación v2, también desde fuera de casa

Fecha: 2026-12-13. Estado: borrador para revisión del propietario.

## Por qué

Hoy la estación v2 recibe, decodifica y se controla a distancia, pero **no transmite**. En producción la TX está cerrada en tres sitios, y solo los tests la abren:

1. Los campos reservados del permiso son constantes `false` en el central (`CLOSED_TX_FIELDS`, `remote-central.cjs:568`).
2. El agente de cada radio ignora un permiso abierto salvo con `allowOpenTxPermit` (`remote-agent.cjs:2904`).
3. El agente de cada radio tiene `txEnabled` a `false`, porque el central nunca se lo pasa (`remote-agent.cjs:503`, `remote-radio-agent.cjs:161-167`).

Además, el central rechaza todo audio de subida (`remote-central.cjs:1573`) y el panel de administración no permite dar el permiso de transmitir (`remote-admin.cjs:587-591`, `RECEIVE_ONLY`).

El propietario quiere que un operador con permiso pueda transmitir de verdad desde la app, también **desde fuera de casa**, y que entre en la v1. Este trabajo levanta, **solo para él y con las protecciones de abajo**, la regla «no abrir la puerta de TX de producción».

Decisiones del propietario (2026-12-13):

1. **TX real**, no solo pruebas en el banco.
2. **También desde fuera de casa.**
3. **La TX se activa en el panel de administración del PC**, por radio. Nadie puede activarla a distancia.
4. **Muchas estaciones estarán detrás de CG-NAT**, sin ningún puerto abierto. Hace falta un mecanismo de interconexión entre el cliente y la estación.
5. **Conectividad al estilo de RustDesk, con implementación propia**: un servidor de encuentro y relé autoalojable, conexiones salientes desde la estación, cifrado de punta a punta y configuración automática con el QR.

Se descartaron:
- La VPN WireGuard integrada, porque no resuelve el CG-NAT sin un relé y, con relé, no añade seguridad a la v2.
- Reutilizar los servidores de RustDesk, porque su protocolo no es una API estable y su código es AGPL.
- Tor, porque su latencia no permite soltar el PTT en 1 s.

## Qué cambia respecto al diseño aprobado el 2026-11-30

El diseño multioperador (`2026-11-30-estacion-remota-multioperador-design.md`, §7 y §16) se mantiene salvo en estos puntos:

| Antes | Ahora |
|---|---|
| La TX solo se admite desde la red local (`entry === "lan"`) | Se admite desde la red local y **por el relé propio** (`entry === "relay"`) |
| Se desactivan `remote-relay.cjs` y la escucha pública | El relé vuelve como **entrada v2**: conexión saliente de la estación, con el TLS de la v2 de punta a punta |
| Para activar la TX, el administrador confirma que no hay reenvíos ni accesos remotos a la red local | Confirma que **no hay más accesos remotos a la red local que el relé de RadiCodex** |

Todo lo demás de §7 sigue igual, incluido que **por Tor no se transmite**.

## Objetivos

- Un operador con permiso transmite con una radio que tenga la TX activada, desde la red local o desde fuera por el relé.
- Cada transmisión pasa por `txPermit` con sus seis condiciones, más la condición nueva de la entrada por relé.
- El operador de fuera se da de alta solo con el QR, sin configurar nada.
- El propietario activa y desactiva la TX por radio en el panel del PC y ve quién transmite.

## Fuera de alcance

- La TX desde el navegador cuando está fuera de casa. Un navegador no puede fijar la huella de la estación a través del relé, así que desde fuera solo entran la app de Android y el cliente de escritorio. En la red local, el navegador funciona como ahora.
- La conexión directa por «hole punching». Va en una fase posterior, como mejora de latencia.
- Activar la TX desde fuera del PC.
- Cambiar la potencia de la radio a distancia.
- Turnos y reservas.
- Amplificadores (`amp`), que siguen cerrados.

## Riesgos que no se pueden aceptar

- Que algo distinto del panel del PC active la TX: archivo de configuración, línea de órdenes, la API remota, el relé o una copia restaurada.
- Que el relé pueda leer, modificar o suplantar el tráfico. El TLS de la v2 va de punta a punta, con la huella de la estación fijada en el cliente, y el relé solo ve bytes cifrados.
- Que una radio sin límite de tiempo propio (TOT) o corte físico transmita a distancia. Si el PC o la red caen, la radio debe dejar de transmitir sola.
- Que dos radios de un grupo que comparte antena o amplificador transmitan a la vez.
- Que el PTT quede pulsado más de 1 s tras perder la conexión del cliente, también a través del relé.
- Que se suavice cualquier protección actual: ROE, emergencia, bloqueo de bandas, lectura de frecuencia, modo, VFO y split, Dry TX, TX-52 y vigilancia del PTT.

## Diseño

### 1. Interruptor de TX por radio (panel del PC)

- En el panel de administración (`http://127.0.0.1:8789`, solo este PC, con sesión de administrador), cada radio tiene una sección **«Transmisión»**.
- Para activar la TX hay que:
  - indicar la **potencia nominal** de la radio (W). Sustituye al valor fijo de 100 W que usa hoy el cálculo de potencia (`remote-central.cjs:567, 1143`);
  - marcar **las tres confirmaciones**, que se guardan con la fecha:
    1. «Esta radio tiene un límite de tiempo de TX propio (TOT) o un corte físico independiente del PC.»
    2. «Si comparte antena o amplificador con otra radio, hay un bloqueo físico que impide que transmitan a la vez» (solo si la radio está en un grupo).
    3. «No hay más accesos remotos a esta red que el relé de RadiCodex.»
- Todo se guarda en el **almacén de acceso cifrado**, nunca en `remote-agent.json`. `productionOptions` sigue rechazando cualquier opción de TX en archivo o línea de órdenes.
- **La TX se apaga sola**, y hay que volver a confirmarla, si:
  - cambia la configuración de esa radio (modelo, puerto, grupo o accesorios);
  - se restaura una copia del almacén;
  - la radio desaparece o se borra;
  - cambia el servidor de relé configurado (afecta a todas las radios).
- La ruta del panel que cambia estos campos solo existe en el servidor de administración, que solo escucha en `127.0.0.1`.

### 2. Cómo se abren los tres cierres (decisión de diseño)

- **El central es la única autoridad.** Lee el almacén y, para cada orden de TX, evalúa `txPermit` con los campos reales.
- **El agente de cada radio sigue cerrado por defecto.** El central le pasa por IPC, en cada orden, el veredicto firmado por ese central (el canal IPC ya es exclusivo entre los dos procesos). `allowOpenTxPermit` y `txEnabled` del agente pasan a depender de ese veredicto. Nunca dependen de un archivo.
- Si un agente se reinicia, vuelve cerrado hasta el siguiente veredicto del central.

### 3. Conectividad al estilo de RustDesk (implementación propia)

**Servidor de encuentro y relé** (`remote-relay.cjs`, adaptado a la v2):
- Es autoalojable: un programa Node pequeño para un VPS. El propietario indica su dirección en el panel.
- Cada estación se registra con una **conexión saliente** y un secreto de estación (el relé solo guarda su hash, como ya hace).
- El cliente pide la estación por su identificador (`agt_…`). El relé empalma los bytes de esa conexión con una conexión de datos nueva que abre la estación.
- El relé **no termina el TLS**: el cliente y la estación hacen el TLS de la v2 de punta a punta, con la huella fijada (`spki`).
- Tiene límites por dirección IP y por estación, y no guarda registros con contenido.

**Clasificación de la entrada:**
- Las conexiones que llegan por el relé entran en el central por un canal interno propio que solo abre el proceso de la estación. El central las marca como `relay` por ese canal, nunca por cabeceras ni por direcciones que diga el cliente.
- Las de la red local siguen siendo `lan`. Cualquier otra se rechaza antes de autenticar.

**QR e invitación:**
- Si el relé está configurado, el enlace de invitación lleva además, en el fragmento: la dirección del relé y el identificador de la estación (que ya lleva como `agent`).
- No lleva ningún secreto nuevo: el código de la invitación y la huella siguen protegiendo el alta como hasta ahora.

**Clientes:**
- La app de Android y el cliente de escritorio guardan, por estación, la dirección de la red local y la del relé.
- Prueban primero la red local y, si no ven la estación, el relé.
- Se puede dar de alta desde fuera con el QR, por el relé.
- `validHost` (`remote-client.cjs:71`) admite el nombre del relé solo como relé, nunca como dirección directa de una estación.

**Fase posterior (fuera de este diseño):** conexión directa por «hole punching», coordinada por el mismo servidor, con el relé como respaldo.

### 4. Permiso nuevo del operador: «Transmitir desde fuera»

- Además de `transmit`, cada operador tiene `transmitRemote`, **apagado por defecto**.
- Desde la red local basta `transmit`. Por el relé hacen falta `transmit` y `transmitRemote`.
- **Todo permiso de transmitir debe llevar `maxPowerW`**; sin él, no se puede guardar.
- El panel permite dar `transmit`, `transmitRemote`, bandas y `maxPowerW`. Desaparece el rechazo `RECEIVE_ONLY` para estos campos.
- `txPermit` cambia en un solo punto: admite `entry === "lan"`, y `entry === "relay"` solo con `transmitRemote`. Cualquier otra entrada se rechaza.

### 5. Cliente: controles de TX

- El saludo de audio (`hello`) refleja en `tx.allowed` el resultado de `txPermit` para ese cliente y esa radio, sin reservar nada.
- Los controles de TX de la consola se activan cuando `tx.allowed` es `true`. Cada orden vuelve a pasar por `keyRadio`, que lo comprueba todo en el momento.

### 5b. Audio de TX: voz y modos digitales (en la v1, decisión del propietario)

**Voz:**
- El cliente envía el micrófono por el WebSocket de audio que ya existe, con el mismo formato que la recepción (`AUDIO_FRAME`: Opus, 48 kHz, mono, tramas de 20 ms).
- El central solo acepta audio de subida del cliente que tiene el PTT concedido por `keyRadio` en ese momento, y lo reenvía al agente de esa radio. Cualquier otra trama se descarta, como ahora.
- Cada radio tiene una **salida de audio** que el administrador elige en el panel (la tarjeta de sonido o la interfaz USB de la radio), igual que hoy elige la entrada.
- Búfer de fluctuación pequeño (por defecto, 60 ms) para no añadir latencia.
- **Si deja de llegar audio durante 1 s con el PTT pulsado, el agente suelta el PTT.** Se suma a la liberación por pérdida de la señal de control, no la sustituye.
- La VOX remota no se activa en la v1: la TX de voz siempre necesita el PTT explícito.

**Modos digitales (FT8, FT4 y similares):**
- Decisión de diseño: **los tonos se generan en la estación**, no en el cliente. El cliente envía el mensaje y la ventana (par o impar); la estación sintetiza el audio con su propio reloj y lo emite en la salida de audio de la radio. Así la latencia y la fluctuación de internet no rompen la sincronización de 15 s o 7,5 s.
- Cada transmisión digital pasa por `keyRadio` como cualquier otra, con el límite de tiempo de la ventana del modo.
- Se reutiliza el código de FT8 que ya existe (`ftx-core.js`, `remote-ftx.cjs`), que hoy solo decodifica.

### 6. Registro y aviso

- Cada transmisión queda en el registro de operaciones (`remote-ops.cjs`): quién, entrada (`lan` o `relay`), radio, banda, modo, inicio y fin.
- El panel del PC muestra en directo quién transmite.
- Activar o desactivar la TX, y cada confirmación, también quedan registrados.

### 7. Protecciones que ya existen y se mantienen

Sin cambios, y con sus tests actuales:
- reserva de todos los recursos del grupo y confirmación de recepción del resto;
- una radio sin conexión bloquea la TX de su grupo;
- límite de tiempo de TX del agente y liberación del PTT en 1 s al perder la señal de control;
- liberación del PTT antes de matar un agente;
- prioridad del uso en persona;
- ROE, emergencia, bandas, Dry TX y TX-52.

## Preguntas abiertas para el propietario

1. ~~¿Voz y modos digitales en la v1?~~ **Sí** (2026-12-13). Ver §5b.
2. ~~¿La TX sigue activada tras reiniciar?~~ **Sí** (2026-12-13). La activación y las confirmaciones persisten en el almacén cifrado tras reiniciar el PC o el central. Los agentes arrancan cerrados igualmente y solo se abren con el veredicto del central. Los demás motivos de apagado automático de §1 se mantienen.

## Pruebas exigidas

- **Unidad:**
  - `txPermit` admite `relay` solo con `transmitRemote`; cualquier otra entrada se rechaza; `lan` no cambia.
  - La entrada se clasifica por el canal interno. Una cabecera no cambia nada.
  - Las tres confirmaciones y la potencia nominal son obligatorias. Un cambio de configuración, una restauración o un cambio de relé apagan la TX.
  - Un permiso con `transmit` y sin `maxPowerW` no se guarda.
- **Integración:**
  - Con la TX apagada, ninguna orden transmite.
  - Con la TX activada desde la ruta del panel, un operador con permiso transmite por `lan`, y por `relay` solo con `transmitRemote`.
  - Ninguna ruta remota cambia los campos de TX.
  - Un agente reiniciado vuelve cerrado.
  - Alta y sesión de punta a punta a través de un relé de test: el relé no puede leer el tráfico, y un relé que suplanta a la estación es rechazado por la huella.
- **Banco, con el propietario presente, carga ficticia, un máximo de 2 s por prueba y su autorización en cada una:**
  - FTX-1, QMX+ y truSDX por la red local.
  - Alta solo con el QR desde Android con datos móviles, a través del relé.
  - Una radio a través del relé desde fuera de casa.
  - Corte del relé o de los datos móviles en plena TX: el PTT se libera en menos de 1 s.
  - Quitar `transmitRemote` en plena sesión: la siguiente orden de TX se rechaza.

## Lo que queda a criterio de quien lo construya

- Cómo se organiza la sección «Transmisión» del panel, siguiendo el estilo actual.
- El formato del veredicto que el central pasa al agente por IPC.
- Dónde exactamente guarda el almacén los campos nuevos, con su migración.
- Cómo el cliente decide que no ve la estación en la red local antes de usar el relé.
- El despliegue del relé en un VPS (servicio, TLS hacia el relé, actualizaciones).

## Revisión

Antes de fusionar hace falta una revisión de seguridad independiente, como en cualquier cambio de autenticación o de TX.
