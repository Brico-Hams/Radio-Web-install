# Estación remota con varias estaciones, equipos, operadores y turnos: diseño

BricoHams - RADIOAFICIÓN, HAZLO TÚ MISMO - https://bricohams.org

**Estado: revisado por un revisor independiente, que no ha vuelto a leer la versión corregida. Incluye las decisiones de
la sección 16. Falta la aprobación del propietario (2026-11-30). No hay código de este diseño.** Aprobarlo no autoriza
descargas, conexiones a Internet, pruebas con la radio ni publicaciones. Cada una necesita su propio permiso.

Origen de cada decisión: **[P]** la pidió el propietario. **[A]** la propuso Claude y el propietario la aprobó junto con
la opción A, o en la sección 16. **[N]** es nueva y está pendiente de su aprobación en este documento.

## 1. Intención

El propietario quiere usar sus estaciones de radio a distancia y compartirlas con otros operadores. La Asociación no debe
mantener servidores ni gestionar tráfico, y nadie debe abrir puertos en el router o el cortafuegos. Una estación se
añade a un cliente con un enlace de tipo QR. **[P]**

## 2. Objetivos

1. Un agente gestiona varias estaciones. Cada estación tiene tantos equipos como admita el PC. **[P]**
2. Cada cliente, de escritorio o móvil, puede guardar varias estaciones, también de agentes distintos. **[P]**
3. Una estación puede dar de alta a varios operadores, y cada operador puede tener varios clientes. **[P]**
4. Los turnos son parte del agente: altas de operadores, cuadro de mandos, uso inmediato y reservas. **[P]**
5. La conexión está integrada, va cifrada y funciona sin infraestructura de la Asociación. **[P]**

## 3. Fuera de alcance y resultados que hay que evitar

**Fuera de alcance:** transmitir por Tor, grabar audio, reservas periódicas, pagos, comprobar licencias de
radioaficionado, sustituir protecciones físicas, sincronizar agentes distintos y controlar equipos de otra ubicación.

**Sería un fracaso, aunque todo lo demás funcione:**
- que un fallo, un cambio de turno o una conexión lenta mantenga el PTT activado;
- que dos equipos que comparten antena o amplificador transmitan a la vez;
- que un permiso, un turno o un QR active la TX o amplíe los límites de un operador;
- que una clave o un código sirva para llegar al resto del PC o de la red;
- que la conexión continúe sin cifrar, o sin comprobar la huella;
- que se envíen datos a un servidor de la Asociación, o que se graben o compartan comunicaciones, también de REMER.

## 4. Conceptos

- **Agente:** una instalación de RadiCodex en un PC. Tiene un **administrador**.
- **Estación:** un grupo de equipos de un agente, con su propio calendario, permisos y zona horaria. Puede tener varios
  **responsables**. Un responsable solo puede gestionar sus estaciones. **[A]**
- **Equipo:** una radio. Pertenece a una sola estación. **[A]**
- **Operador:** una persona. Se da de alta una vez en cada agente y tiene permisos separados para cada estación. **[A]**
- **Cliente:** una instalación de la app o del cliente de escritorio. Pertenece a un operador y tiene su propia clave en
  cada agente. **[A]** Varias ventanas de la misma instalación son el mismo cliente. **[A]**
- **Recurso:** una antena, un amplificador, un acoplador, un conmutador, un rotor u otro elemento compartido.
- **Control:** permiso temporal para manejar un equipo. No incluye el permiso para transmitir.

Un agente solo gestiona equipos conectados a su PC o accesibles en su red local. Para otro lugar hace falta otro agente. **[A]**

## 5. Reglas de uso

1. **Cada equipo tiene, como máximo, un cliente con el control.** **[P]**
2. **Cada cliente controla un equipo como máximo, contando todas las estaciones del agente.** Un operador puede controlar
   varios equipos, cada uno desde un cliente distinto. **[P]** El proceso central lo comprueba con la clave del cliente, en
   una sola operación. No usa `X-Client-Id` ni `cid`, porque los elige el cliente. **[A]**
3. Entre agentes distintos, la app también aplica el límite, pero los agentes no pueden comprobarlo. **[A]**
4. **Para cambiar de equipo,** el cliente deja el primero. El agente libera el PTT y confirma la recepción antes de dar el
   control del segundo. Si no puede, bloquea el primero, no concede el segundo y avisa al responsable. **[A]**
5. Un operador autorizado puede escuchar un equipo en uso, pero no controlarlo. **[P]** En cada cliente solo suena un
   equipo a la vez, aunque controle otro. **[A]** El agente también limita a uno el audio de cada cliente. **[N]**
6. **Si un equipo está libre,** un operador autorizado puede usarlo en el momento. **[P]** Puede hacerlo hasta que empiece
   la siguiente reserva confirmada o llegue al límite de tiempo del responsable. Recibe avisos 10 y 5 minutos antes. **[A]**
7. El responsable puede retirar el control en cualquier momento. La acción queda registrada. **[A]**
8. **El control se mantiene mientras el cliente siga conectado,** aunque solo escuche. Si el uso es sin reserva y no hace
   nada durante 10 minutos, recibe un aviso. Si no responde en 1 minuto, se retira el control. Después de agotar el
   límite de un uso inmediato, debe esperar 30 minutos para volver a usar ese equipo sin reserva. El límite de 30
   segundos solo cuenta el tiempo sin conexión. **[N]**
9. **Cada pulsación del PTT pertenece a una sola ventana.** Tiene su propio identificador. Solo esa ventana puede enviar
   la señal de control y el audio de esa pulsación. Las demás solo pueden liberar el PTT, no mantenerlo ni recuperarlo. Si
   se cierra o falla la ventana, se aplica el límite de 1 segundo. El servidor local de escritorio **nunca crea la señal
   de control**. Hoy se renueva con el identificador del cliente; si varias ventanas lo comparten, no es seguro. **[N]**
10. **«Recepción confirmada»** significa dos lecturas seguidas del estado real de la radio, hechas después de la orden de
    parada. Cada una debe tener menos de 1 segundo, y las dos deben llegar en un máximo de 5 segundos. Que se acepte la
    orden o que el programa indique «sin PTT» **no basta**. Si un equipo no ofrece una lectura fiable, **en este modo
    solo puede recibir**. Es el caso actual de SmartSDR: `getPtt()` devuelve el estado guardado por la sesión, no el de
    la radio. Antes de permitir la TX, se comprueba la lectura de cada modelo con la radio real. **[N]**
    Un equipo sin esa lectura no recibe nunca órdenes de TX del agente. Por eso, puede cambiar de operador o volver a
    usarse tras un reinicio sin confirmar la recepción. Si antes tuvo la TX permitida en este agente, el administrador
    debe comprobar primero la radio en persona. **Como su estado no se puede confirmar, bloquea la TX de su grupo**,
    igual que un equipo apagado, y con la misma excepción de la sección 7. **[N]**
11. Los equipos también pueden estar sin conexión, en mantenimiento o bloqueados. No se pueden controlar en esos estados.
    Solo un responsable o el administrador puede desbloquear un equipo, después de que el agente confirme la recepción. **[N]**

## 6. Turnos y reservas

1. **Cada turno reserva un equipo.** Dos reservas del mismo equipo no pueden coincidir. **[A]** Si varias personas piden el
   mismo turno a la vez, solo se guarda una reserva y las demás reciben un aviso claro. **[N]**
2. El calendario permite reservar hasta **4 meses** antes, como mínimo. No obliga a reservar con tanto tiempo. **[A]**
   (interpretación de «al menos 4 meses de antelación» **[P]**). El responsable puede ampliar este plazo hasta 12 meses,
   pero no reducirlo. **[N]**
3. **El operador debe iniciar su turno como tarde 5 minutos antes de la hora** o quedará libre para otro. **[P]** «Iniciar»
   es **confirmar que va a usarlo**, sin tomar el control. Puede hacerlo desde 30 minutos antes. **[A]**
4. Si no confirma, el turno queda libre justo cuando faltan 5 minutos. El operador que esté usando el equipo puede
   continuar. **[A]** Durante 2 minutos, solo él puede pulsar «Continuar». Después, el turno es para el primer operador
   autorizado que lo pida, incluido quien no confirmó. Solo en ese caso, quien usa el equipo puede recibir un aviso con
   menos de 5 minutos. **[N]**
5. Si el equipo está en uso, nadie más puede reservar un turno que empiece en menos de 15 minutos, salvo un turno que
   haya quedado libre. Si el equipo está libre, se usa «Usar ahora». Una reserva creada cuando falten 30 minutos o menos
   se confirma automáticamente. También se confirma sola si ese operador ya controla ese equipo cuando faltan 5 minutos.
   En los dos casos, debe haber un cliente que pueda tomar el control (punto 13). **[N]**
6. **Al empezar un turno confirmado,** el agente retira el control a quien lo use, libera el PTT, confirma la recepción y
   lo reserva para el operador del turno. El operador tiene que tomar el control desde uno de sus clientes. **[A]** Si ese
   operador ya lo controla, conserva el control. **[N]**
7. **Si confirma pero no toma el control en los 10 primeros minutos,** el resto del turno queda libre. Si pierde la
   conexión después, el turno se mantiene otros 10 minutos para que vuelva. Durante ese tiempo no hay control ni PTT. Si
   se usa sin reserva, se aplica el límite de 30 segundos sin conexión. Si deja el equipo o cambia a otro por decisión
   propia, el turno se mantiene otros 10 minutos y después queda libre. **[N]**
8. **Al acabar el turno,** se libera primero el PTT, se confirma la recepción y después se entrega el control. Si la
   recepción no se confirma, el equipo queda bloqueado. **[A]**
9. El operador puede cancelar una reserva en cualquier momento. Puede reservar varios equipos a la misma hora, pero
   necesitará un cliente distinto para controlar cada uno. La app avisa al reservar y al confirmar si no los tiene. **[A]**
10. **Valores iniciales:** bloques de 30 minutos, turnos de 2 horas como máximo, 10 reservas activas por operador y
    estación, y usos inmediatos de 2 horas como máximo. El responsable puede cambiarlos. **[N]** También puede bloquear
    equipos por mantenimiento. **[A]** Si coincide con reservas, elige si las cancela y avisa a esos operadores. **[N]**
11. Las horas se guardan en UTC y se muestran en la zona horaria de la estación. **[A]** Si el cliente está en otra, se
    muestran las dos. La hora que se repite al cambiar el reloj incluye su diferencia con UTC. La que no existe no se
    puede reservar. **[N]**
12. **Si el reloj del PC salta más de 60 segundos,** se libera el PTT, se retira todo el control y no se inician turnos ni
    usos hasta que el administrador confirme la hora en el PC. El tiempo de las autorizaciones internas se mide con un
    reloj monotónico, que no cambia con la hora del PC. Al arrancar o salir de la suspensión, se aplica lo mismo si el
    sistema no puede confirmar que la hora está sincronizada, o si es anterior a la última guardada. Los turnos que
    hayan pasado no se inician. Se permite escuchar. **[N]**
13. **Para confirmar un turno hace falta un cliente conectado que pueda controlar ese equipo.** Con Tor no se puede
    confirmar. Así, nadie quita el equipo a otro para luego no poder usarlo. **[N]**

### Cuadro de mandos

```
ESTACIÓN EA5XXX           Hoy, hora local

Equipo   Ahora                  Próximo turno
FTX-1    EN USO · EA5AAA        18:00 EA5BBB (confirma antes de 17:55)
IC-7300  LIBRE [Usar ahora]     20:00 EA5CCC
RT90     NO DISPONIBLE          —

[Reservar]   [Mis turnos]   [Escuchar FTX-1]
```

Cada operador ve solo las estaciones a las que tiene acceso. **[P]** El administrador ve todas. **[A]** El responsable
puede cambiar los indicativos de otros operadores por «Ocupado» o «Reservado». **[N]** El cuadro es accesible con teclado
y lector de pantalla, y no usa solo colores para indicar el estado. **[N]**

## 7. Arquitectura (opción A, elegida por el propietario)

```
Clientes ──► PROCESO CENTRAL ──► agente del equipo 1 ──► rigctld 1 / audio 1
             (identidades,   ──► agente del equipo 2 ──► rigctld 2 / audio 2
              turnos, control,
              recursos, registro)
```

- **El proceso central es el único que acepta conexiones de clientes.** Gestiona identidades, permisos, turnos, control y
  recursos. Cada equipo tiene un agente interno, que es un proceso hijo con su propio `rigctld` y audio. **[A]**
- **Comunicación interna:** el proceso central y los agentes usan IPC de Node, no puertos de red. Cada `rigctld` escucha solo
  en `127.0.0.1`, en un puerto libre elegido por el supervisor. Hoy el puerto es siempre 4532. **[N]** Otro programa del
  PC podría acceder a esos puertos. Para usar esta función, el PC debe ser de confianza y no compartirse con otros
  usuarios. **[N]**
- **Autorización del control:** el proceso central envía autorizaciones que caducan a los 2 segundos y las renueva cada
  500 ms. Sin una autorización válida, el agente interno libera el PTT y rechaza el control. El límite actual de 1 segundo
  sin señal del cliente **no cambia**. Se aplican los dos límites. **[N]**
- **Si falla el proceso central,** todos los agentes liberan el PTT y bloquean el control. Al volver, cada equipo empieza
  en **estado desconocido**. Nadie puede controlarlo hasta que se confirme la recepción. **[A]**
- **Si falla el agente de un equipo,** los demás pueden seguir funcionando. **[A]** El supervisor lo inicia otra vez en un
  modo que solo puede enviar la orden de parada y leer el estado. Si no confirma la recepción, el equipo queda bloqueado.
  **Ningún equipo que comparta recursos con él puede transmitir.** **[N]**
- El código nuevo se divide en módulos pequeños y reutiliza `remote-agent.cjs`, `remote-ops.cjs`, `remote-station.cjs` y
  `station-devices.cjs`. `createRadioRegistry` **no se usa tal cual**: solo aparece en pruebas y trata cada equipo por
  separado. **[N]**

### Permiso para transmitir

Para transmitir, el agente debe comprobar **todo** lo siguiente:

1. El administrador ha activado la TX en el PC. Sigue apagada por defecto, y nadie puede activarla a distancia. **[A]**
2. El cliente está activo, pertenece al operador, tiene el control del equipo y **no está conectado por Tor**. **[A]**
3. El operador tiene permiso para transmitir con ese equipo. Se respetan sus límites de banda y potencia. Un turno nunca
   amplía estos permisos. **[A]**
4. Ningún recurso del equipo está en uso para otra transmisión, y se ha confirmado que los demás equipos del grupo están
   en recepción. El proceso central reserva **todos los recursos a la vez**. **[A]** **Un equipo apagado, sin conexión o
   en mantenimiento no cuenta como equipo en recepción y bloquea la TX de todo el grupo.** Solo el administrador, en el
   PC, puede marcarlo como «desconectado físicamente del recurso» después de comprobarlo. Esa marca se borra si el
   equipo vuelve a aparecer, si cambia su configuración o al reiniciar el agente. **[N]**
5. Se superan todas las protecciones actuales: lectura de frecuencia, modo, VFO y split, ROE, sintonía, emergencia, CW y
   señal de control del cliente. No se elimina ni se suaviza ninguna. **[A]**

6. El administrador ha confirmado en el PC que se cumplen las protecciones físicas de la sección 16. **[A]** Sin esa
   confirmación, la TX de ese equipo sigue apagada. **[N]**

Los recursos quedan libres solo después de confirmar la recepción. **[A]** Estas mismas comprobaciones se aplican a todo
lo que pueda transmitir: PTT, sintonía, CW y modos digitales. **[N]**

### Recursos compartidos

- Los recursos se gestionan en todo el agente, aunque los equipos sean de estaciones distintas. **Por defecto, todos los
  equipos comparten un mismo recurso.** Solo el administrador puede indicar, en el propio PC, que no comparten nada. **[A]**
- **El administrador indica todos los recursos de cada equipo.** Se tienen en cuenta todas las posiciones posibles de los
  conmutadores, no solo la actual. Si falta algún dato, el equipo sigue en el grupo común. Si dos equipos comparten algún
  recurso, aunque sea a través de un tercero, están en el mismo grupo. `buildSignalPath` solo ordena dispositivos y **no
  sirve para crear los grupos**. Hace falta un modelo nuevo. **[N]**
- **Accesorios y ajustes:** todo está denegado por defecto. Cada acción necesita un permiso específico, además del control
  del equipo. Solo el administrador, en el PC, puede cambiar enchufes, encender o apagar equipos o amplificadores,
  activar un amplificador o cambiar un recurso compartido. El rotor sigue la regla siguiente. Los menús solo incluyen los
  ajustes autorizados, y ninguno que afecte a la TX. Mientras algún equipo transmite, no se puede cambiar ningún enchufe
  ni un recurso del grupo. Las órdenes de parada se permiten siempre. **[N]**
- Mientras un equipo del grupo transmite, nadie puede cambiar un conmutador ni mover un rotor compartido. Solo un cliente
  con el control de un equipo del grupo puede mover el rotor. **[A]**
- **Esto no sustituye a las protecciones físicas.** El programa no puede evitar que una transmisión dañe otro receptor
  conectado o cercano. La instalación debe protegerlos. **[N]**

## 8. Identidad, altas y permisos

1. **Cada cliente crea su propia clave para cada agente.** **[A]** Usa ECDSA P-256. Android la guarda en Android Keystore y
   no permite exportarla. En Windows, el servidor local la protege con DPAPI. En Linux, usa un archivo que solo puede leer su
   usuario. **La protección no es la misma en todos los sistemas, y la app lo explica.** **[N]**
2. Para iniciar sesión, el agente envía un desafío que solo sirve una vez. El cliente firma ese desafío, su identificador, el
   del agente y la clave pública TLS que ha comprobado. El agente comprueba que coincide con la suya. La sesión dura 10 minutos, solo se
   guarda en memoria y no puede usarse con otro cliente. **La huella pertenece a la clave pública del agente, no al
   certificado.** Al renovar el certificado, por ejemplo si cambia la dirección IPv4, se mantiene la clave. Hoy
   `remote-tls.cjs` crea otra y habrá que cambiarlo. Si hay que cambiar la clave, la anterior firma el cambio y se avisa al
   operador. Si no puede firmarlo, hay que volver a dar de alta todos los clientes. **Nunca se acepta una huella nueva
   automáticamente.** Al anular un cliente u operador, se cierran sus sesiones. Si
   tiene el control, primero se libera el PTT. **[N]**
3. **Un cliente de escritorio es el servidor local de RadiCodex.** Guarda la clave y se conecta a los agentes. El navegador
   solo se comunica con ese servidor en `127.0.0.1`, que comprueba `Host` y `Origin` y usa una clave local para cada
   inicio. La clave del cliente no llega nunca al navegador. **[N]**
4. **Permisos por operador y estación:** escuchar, reservar, controlar y transmitir, con límites de bandas y potencia. Se
   pueden limitar a determinados equipos. Todo está denegado por defecto. **[N]** Cada cliente se puede anular por
   separado, y anular a un operador anula todos sus clientes. **[A]**
5. **Solo el administrador, y solo en el propio PC,** puede activar la TX, cambiar los recursos compartidos, crear
   estaciones, nombrar responsables o restaurar copias. Usa un **PIN de administrador nuevo y permanente**, creado en el
   PC. Solo se guarda una versión protegida del PIN, y los intentos tienen un límite. El PIN actual no sirve, porque solo
   se usa durante la configuración. La página de administración solo escucha en `127.0.0.1`. En un equipo sin pantalla,
   se usa la consola o un túnel SSH. **Esta página no permite controlar equipos:** para eso hace falta un cliente dado de
   alta. Los responsables pueden gestionar a
   distancia los operadores, permisos, altas y turnos de sus estaciones. No pueden activar la TX del agente ni dar más
   permisos de los que el administrador haya fijado para esa estación. **[N]**

### Alta con QR

1. El administrador o un responsable elige el operador y las estaciones, dentro de sus permisos, y el agente muestra un
   QR. **[A]** Amplía el enlace `radicodex-remote://pair` con `v=2`. Los datos secretos van en el fragmento. **[N]**
2. El QR contiene la dirección, la huella de la clave pública TLS, el identificador de la invitación y un código aleatorio de 128 bits. Con Tor,
   también una clave de acceso a Tor para ese cliente, **distinta de la clave con la que el cliente se identifica**. No
   contiene la clave permanente de la estación. El código sirve **una vez**, caduca a los 5 minutos y se bloquea tras 5
   intentos fallidos. **[A]** El QR no decide los permisos: los aplica el agente según la invitación. **[N]**
3. La app crea su clave, se conecta y **comprueba la huella antes de enviar nada**. Después demuestra que tiene el código y
   la clave. Las dos pantallas muestran el mismo número de 6 cifras, calculado con los datos del alta. Quien ha creado el
   QR lo compara y confirma. El cliente queda activo **solo después de esa confirmación**. **[N]**
4. Si ya existe, el cliente recibe permisos nuevos sin crear otra clave ni registrarse otra vez. **[A]** Para hacerlo, usa
   el mismo QR y demuestra que tiene su clave. **[N]** El responsable debe evitar que un mismo aparato se registre dos
   veces. El agente no puede detectarlo siempre. **[A]**
5. También se puede pegar el enlace. El QR y el enlace son secretos: se advierte de no fotografiarlos ni compartirlos, y
   no se guardan en registros ni capturas. **[N]** Un fallo de la huella, el código o el número **cancela el alta**. **[A]**

## 9. Conexión integrada

- El resto del diseño no depende de una conexión concreta. La red local sigue usando TLS con huella. **[A]**
  La huella pasa a ser la de la clave pública del agente (sección 8). **[N]**
- **Tor es la opción prevista**, con un servicio onion v3 por agente. Cada cliente tiene su clave de acceso a Tor. Dentro de
  Tor **se mantiene nuestro TLS con huella**. El túnel solo llega al puerto del proceso central. **[A]** Tor solo
  escucha en el propio PC, con su control protegido por una clave. **[N]**
- **Con Tor no se puede transmitir.** **[A]** El agente rechaza toda TX que llegue por Tor, aunque la TX esté activada y
  el operador tenga permiso. Usa una entrada interna exclusiva para Tor y no se fía de lo que indique el cliente. **[N]**
  El límite de 1 segundo para liberar el PTT no se amplía. **[A]**
- **Conexiones permitidas en el modo nuevo [N]:** TLS por la red local elegida por el administrador y, más adelante, Tor.
  **Se desactivan** `remote-relay.cjs`, `--no-tls` y la escucha pública. El agente solo acepta la dirección de la interfaz
  elegida y equipos de su misma subred. No escucha en interfaces VPN, como la de Tailscale. **El agente no puede detectar
  si otro equipo de la red local reenvía una conexión**, por ejemplo con una VPN o un túnel. Esto debe impedirlo quien
  gestione la red. Para activar la TX, el administrador debe confirmar en el PC que no hay reenvíos ni accesos remotos
  a la red local.
- **Qué se puede hacer por Tor al principio [A]:** escuchar, ver el cuadro, reservar y cancelar turnos. **No se puede
  confirmar un turno, controlar el equipo ni tomar el control.** Cambiar la frecuencia o el modo por Tor requerirá pruebas y otra
  aprobación. Para transmitir desde fuera de la red local hará falta otra conexión más rápida, con otro diseño.
- **Antes de integrar Tor, hay que medirlo con un tono**, sin la radio, en una prueba temporal. **[A]** Primero hay que
  comprobar las licencias de Tor y `tor-android`, y pedir permiso para descargarlo y conectarlo. **[A]** **Criterios
  propuestos [N]:** tres sesiones de 15 minutos con wifi y tres con datos móviles; retraso medio de 3 segundos como
  máximo; después de los 10 primeros segundos, un corte por minuto como máximo, con una reserva de hasta 5 segundos; y
  recuperación sin ayuda al cambiar de red. El propietario decide con los resultados. Si no se cumplen, no se integra
  Tor. Se vuelve a comparar con iroh, **que usa servidores de n0 cuando no puede conectar directamente**.
- No se usa código de RustDesk. Su licencia es AGPL, y no se encontró ninguna licencia en `hbb_common`. No se usa «Tor» en
  el nombre del producto y se respetan sus normas de marca. Se informa de que el proveedor puede ver que se usa Tor y de
  que algunas redes lo bloquean. **[A]**

## 10. Datos, copias y privacidad

- Los datos están en el PC del agente, sin servidores de la Asociación. **[A]** Los cambios se guardan por completo o no se
  guardan, incluso si se corta la luz. Si los datos están dañados, el agente no permite el control ni la TX. No los
  sustituye por datos vacíos. **[N]**
- **Datos mínimos:** indicativo, nombre opcional, clientes, permisos, reservas y registro de acciones. El registro incluye
  altas, anulaciones, cambios de permisos o control, transmisiones y bloqueos, pero **nunca audio, claves ni códigos**. Se
  conserva durante 12 meses. El administrador puede cambiar ese plazo. Al borrar un operador, se anulan sus clientes y se
  cancelan sus reservas futuras. Sus datos se sustituyen en el registro por un identificador que no permite saber quién
  era. **[N]**
- **Copias de seguridad cifradas. [A]** Se protegen con una contraseña y cifrado autenticado. Por defecto, no incluyen las
  claves privadas del agente. Si se incluyen, se avisa de que restaurarlas en otro PC duplica su identidad. **[N]**
- **Restauración segura. [A]** Solo se puede hacer en el PC y con el agente parado. La TX queda apagada, se borran los
  controles activos y **todos los clientes quedan suspendidos** hasta que el administrador los confirme. Así, una copia
  antigua no devuelve el acceso a un cliente anulado. **[N]**
- Un equipo puede marcarse como **acceso restringido**. Para escucharlo hace falta un permiso específico. **[N]** No se
  graba ni se comparte el audio. Los datos de REMER no se incluyen en registros, copias de ejemplo, Git ni
  documentación. **[A]**

## 11. Compatibilidad y migración

- Las instalaciones actuales siguen igual hasta que el administrador active el modo nuevo en el PC. **[N]**
- Al activarlo, se hace una copia y se crea una estación con el equipo actual. Ese equipo, como todos los demás, se
  considera compartido. **La TX queda apagada.** Las claves actuales del propietario y de los invitados dejan de dar
  acceso remoto. El administrador usa el PC y todos los clientes se vuelven a dar de alta. Se puede volver al modo
  anterior restaurando la copia en el PC, con la TX apagada. **[N]**
- Android conserva la estación que tenga guardada y puede añadir otras. **[A]** Las estaciones antiguas no pasan al modo
  nuevo hasta que se dan de alta otra vez. La app no borra una al guardar otra. **[N]**
- Las pantallas y mensajes están disponibles en los idiomas actuales y mantienen la marca BricoHams. **[N]**
- El agente de Python queda fuera de la primera versión. Antes de anunciar el modo nuevo como compatible con él, habrá que
  revisarlo. **[N]**

## 12. Fases

Cada fase tiene su propio plan, revisión y prueba, y puede usarse por separado. **[N]** Las pruebas reales se hacen
primero con equipos simulados y después, con permiso, en recepción. **Ninguna fase autoriza transmitir.**

| Fase | Contenido | Para terminar, hay que comprobar |
|---|---|---|
| **1** | Identidades, clave estable del agente, varios clientes por operador y varios agentes y estaciones por cliente, con un equipo. Alta mediante enlace y código | Un cliente anulado pierde el acceso al momento. Dos ventanas cuentan como un cliente, pero **no pueden mantener el PTT de la otra**. Al cambiar la IP, los clientes siguen reconociendo el agente. Android no borra otras estaciones |
| **2a** | Proceso central, un agente por equipo, control y recursos compartidos, con equipos simulados | Con 3 equipos en 2 estaciones: un control por equipo y cliente, nunca dos TX en un grupo. Un equipo sin conexión bloquea la TX del grupo. Al detener cada proceso, se confirma la recepción o se bloquea |
| **2b** | Turnos, reservas y cuadro de mandos | Reservas simultáneas, 4 meses, confirmación a los 30 y 5 minutos, cambios de turno y de hora, y saltos de reloj |
| **3** | Crear y leer códigos QR | Un solo uso, caducidad, 5 fallos, huella distinta, comparación del número y sin secretos en los registros |
| **4** | Tor, si la medición se aprueba | Sin puertos de entrada abiertos. Sin la clave de acceso no se llega a la estación. **Se rechaza toda TX por Tor**, incluso si otros controles fallan |

La medición de Tor es una prueba temporal, independiente de las fases. No se conserva su código. **[A]**

**Pruebas en todas las fases [N]:** las actuales deben seguir pasando. Cada protección nueva se quita en una copia para
comprobar que las pruebas lo detectan. También se prueban la pérdida de conexión, el cierre forzado de cada proceso, el
apagado del PC y dos peticiones simultáneas. Las pruebas con varios equipos reales necesitan permiso y la lista de
seguridad para cada equipo. Las de TX necesitarán otro diseño y otro permiso.

## 13. Alternativas

**Arquitectura**
- **A. Proceso central y un agente por equipo (elegida).** Reutiliza el agente actual y permite que un equipo falle sin
  parar los demás. Necesita una comunicación interna segura.
- **B. Un proceso para todos los equipos.** Tiene menos comunicación interna, pero exige cambiar mucho código de seguridad.
  Un fallo puede afectar a todos los equipos.
- **C. Una aplicación de turnos aparte.** Es más independiente, pero no está en el agente y sus turnos podrían no coincidir
  con el control real.

**Conexión:** Tor cumple los requisitos, pero puede tener más retraso. iroh y HyperDHT podrían ser más rápidos, pero usan
servicios o nodos externos, y faltan comprobaciones en Android. `remote-relay.cjs` necesita un servidor y no cifra de
extremo a extremo. RustDesk se descartó por las licencias, el acceso al escritorio remoto y los casos en que continúa
sin cifrar.

## 14. Limitaciones

- El agente no puede saber siempre si dos clientes están en el mismo aparato ni qué ocurre en otro agente.
- Una persona autorizada puede grabar el audio por otros medios.
- El programa no puede confirmar la recepción si falla la comunicación con el equipo. En ese caso, lo bloquea, **pero
  bloquearlo no detiene una transmisión**. Si el PC se apaga o se bloquea, el programa no puede enviar la orden de parada.
- El programa tampoco puede impedir que alguien transmita con el panel, un pedal u otro programa. Lo detecta consultando
  la radio, así que puede tardar. **La garantía de que no transmitan dos equipos de un grupo a la vez solo incluye las
  transmisiones iniciadas por el agente.** Para las demás hacen falta protecciones físicas. En el código actual, el
  límite de tiempo de TX tampoco se aplica a las que no inicia el agente.
- Nadie ha medido cuántos equipos puede manejar un PC ni el audio por Tor.
- Los responsables deben decidir quién puede transmitir y cumplir las normas que correspondan. Este diseño no es
  asesoramiento legal.

## 15. Decisiones para quien lo implemente

Los nombres de los módulos y las rutas, los detalles del formato de los mensajes y las bibliotecas para crear y leer
códigos QR. Las bibliotecas deben tener una licencia compatible y su descarga necesita permiso. También puede elegir cómo
guardar los datos, siempre que cada cambio se guarde por completo o no se guarde. Debe preferir una función incluida en
las versiones de Node compatibles y no añadir una dependencia si no hace falta.

## 16. Decisiones del propietario (2026-11-30)

El propietario aceptó las tres recomendaciones. **Esto no aprueba el resto del diseño.**

1. **Uso desde fuera de la red local. [A]** En la primera versión, con Tor solo se puede escuchar, ver el cuadro y
   reservar o cancelar turnos. Los turnos para controlar equipos solo se pueden usar en la red local. Después se
   estudiará una conexión más rápida para controlar los equipos. Cambiar la frecuencia y el modo por Tor se podrá
   estudiar si la medición es buena. La TX por Tor sigue bloqueada.
2. **Protección física antes de activar la TX. [A]** Si el PC se apaga o se pierde la comunicación, el programa no puede
   parar la radio. No se permite la TX en un equipo hasta comprobar que tiene un límite de tiempo de transmisión propio
   o un corte físico independiente. Si comparte antena o amplificador, también debe tener un bloqueo físico que impida
   transmitir a dos equipos a la vez. Se añade a las condiciones del permiso para transmitir (sección 7).
3. **Uso en persona. [A]** Tiene prioridad quien transmite con el panel, un pedal u otro programa. El agente no corta su
   transmisión, pero bloquea la TX remota de todo el grupo. Si toca un cambio de turno, no entrega el control hasta
   confirmar la recepción. Si otro equipo del grupo transmite por orden del agente, el agente detiene **ese otro
   equipo**. Todo queda registrado y se avisa al responsable.
