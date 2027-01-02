# Guía paso a paso: montar la estación remota (Remote shack)

Esta guía explica cómo conectar la radio, el rotor y el audio al PC (o Raspberry Pi) de la estación, cómo arrancar la
estación remota de **RadiCodex by BricoHams** y cómo dar de alta a los operadores. Corresponde a **RadiCodex 0.13.0** y Android 1.8.1:

- **Modo clásico:** un propietario con su enlace de acceso (token) y, si quiere, invitados.
- **Modo multioperador v2:** varias radios y varios operadores con alta individual, turnos y reservas. Se puede transmitir si
  el titular lo activa, desde la red local o a través de un relé propio.

> Es la estación **«Remote shack (rigctld, desktop)»** (`remote-station.cjs`, `remote-agent.cjs`, página `remoto.html`).
> La estación con host HTTPS coordinador y agentes Python (`remote-station/`, página `station.html`) es otra
> implementación, con su propia documentación en [REMOTE_STATION.md](REMOTE_STATION.md). No comparten configuración ni
> puertos.

Las capturas se hicieron con la interfaz real funcionando en local contra una **radio y un rotor simulados**. Los
valores que se ven (puertos COM, indicativo `N0CALL`, IP `192.168.1.50`) son de ejemplo. Los tokens, enlaces de alta,
números de comprobación y huellas están tapados. En algunas consolas aparece «Hamlib Dummy», que es la radio simulada.

## Índice

1. [Antes de empezar: avisos de seguridad](#1-antes-de-empezar-avisos-de-seguridad)
2. [Qué necesitas](#2-qué-necesitas)
3. [Conectar los equipos](#3-conectar-los-equipos)
4. [Abrir la página de la estación](#4-abrir-la-página-de-la-estación)
5. [Radio por USB o serie (rigctld)](#5-radio-por-usb-o-serie-rigctld)
6. [Icom por red con wfview (rigctld externo)](#6-icom-por-red-con-wfview-rigctld-externo)
7. [Otras radios por red](#7-otras-radios-por-red)
8. [Rotor (rotctld)](#8-rotor-rotctld)
9. [Audio de la radio](#9-audio-de-la-radio)
10. [Escucha, arranque y estado](#10-escucha-arranque-y-estado)
11. [Conectarse en modo clásico](#11-conectarse-en-modo-clásico)
12. [Modo multioperador v2: activar](#12-modo-multioperador-v2-activar)
13. [Modo multioperador v2: operadores, altas y turnos](#13-modo-multioperador-v2-operadores-altas-y-turnos)
14. [Transmitir a distancia (v2)](#14-transmitir-a-distancia-v2)
15. [Acceso desde la LAN y desde fuera](#15-acceso-desde-la-lan-y-desde-fuera)
16. [Receptores SDR, radios especiales y cuentas del panel](#16-receptores-sdr-radios-especiales-y-cuentas-del-panel)
17. [Raspberry Pi o PC sin pantalla](#17-raspberry-pi-o-pc-sin-pantalla)
18. [Solución de problemas](#18-solución-de-problemas)
19. [Archivos y puertos](#19-archivos-y-puertos)

## 1. Antes de empezar: avisos de seguridad

- **La TX está desactivada por defecto.** En modo clásico, el agente rechaza PTT, sintonía y CW (`tx-disabled`) hasta que el propietario la active en el propio PC de la estación (`"txEnabled": true` en `~/.radicodex/remote-agent.json` o la opción `--allow-tx`). Ningún cliente remoto puede activarla. Apagar el PTT siempre está permitido.
- **En el modo multioperador v2** la TX la activa el titular radio por radio, desde el panel del PC de la estación, y cada operador necesita además su permiso (apartado 14). Ningún archivo ni opción de arranque puede abrirla. Las paradas (PTT, rotor, accesorios) se aceptan siempre.
- **Nunca transmitas sin una carga adaptada o una antena conectada.** Las guardas por software (latido de 1 s, límite de TX, corte por ROE alta, bloqueo fuera de banda) no sustituyen a los enclavamientos físicos. Comprueba siempre en la radio que ha vuelto a RX.
- **No abras puertos en el router.** El modo v2 solo acepta conexiones de la subred de la LAN elegida, pero no detecta reenvíos desde otro equipo de esa LAN (un router o un PC que reenvíe puertos desde Internet). Para acceder desde fuera en v2, usa el relé propio (apartado 15). En modo clásico, usa una VPN (Tailscale o WireGuard) o el relé descrito en el [README](../README.md#remote-shack-control-remoto-por-cat); en ese modo el relé sí ve el tráfico, así que alójalo donde confíes.
- **Sin Tor.** Esta versión no ofrece acceso por Tor.
- **FlexRadio no entra en el modo multioperador.** El modo v2 no tiene una lectura fiable del estado de PTT de SmartSDR (el estado lo guarda la sesión, no la radio; ver el [diseño del modo multioperador](superpowers/specs/2026-11-30-estacion-remota-multioperador-design.md), punto 10). Usa las FlexRadio solo en el modo clásico.
- **Los secretos no se comparten:** el token del modo clásico, los enlaces de invitación v2 (caducan a los 5 minutos), el PIN de administrador y la contraseña de las copias. No los pegues en chats, capturas ni registros.

## 2. Qué necesitas

### Software en el PC de la estación

| Componente | Para qué | Dónde lo busca RadiCodex |
| --- | --- | --- |
| RadiCodex de escritorio (o `npm start` con Node 22) | Página de la estación, agente y cliente de escritorio | — |
| **Hamlib 4.x** (`rigctld`, `rotctld`) | CAT de la radio y control del rotor. El catálogo está alineado con Hamlib 4.7.2 | `PATH`; en Windows también `C:\Program Files\hamlib*\bin` (y `Program Files (x86)`); en Linux `/usr/bin` y `/usr/local/bin`. Si no lo encuentra en Windows, usa el `rigctld` de WSJT-X. Descarga: [Hamlib releases](https://github.com/Hamlib/Hamlib/releases) |
| **ffmpeg** | Audio RX/TX de la radio (Opus) | `PATH` o la variable `RADICODEX_FFMPEG` |
| wfview (solo Icom por red) | Servidor compatible con rigctld para Icom por LAN/Wi-Fi | Lo arrancas tú; la estación se conecta a su dirección |
| piHPSDR (solo Hermes Lite 2) | CAT OpenHPSDR del HL2 | Debe estar en marcha en la estación |

Sin Hamlib, la estación no arranca y muestra «No se encuentra rigctld. Instala Hamlib 4.x». La única excepción es un
Icom por red, que usa el servidor de wfview y no lanza `rigctld` (paso 6).

### Drivers y cables

- **Cable USB de la radio** al PC de la estación. Cada radio crea uno o varios puertos serie (`COMn` en Windows;
  `/dev/ttyUSBn`, `/dev/ttyACMn` o `/dev/serial/by-id/...` en Linux).
- **Driver del puente USB-serie** de la radio cuando Windows no lo trae. El catálogo cita el **CP210x** en Icom
  (IC-705, IC-7300) y el **CP2105** en el Yaesu FTX-1 (VID:PID `10C4:EA70`). En el FTX-1 se usa el puerto
  **«Enhanced»**; el dispositivo `26AA:0030` («YAESU HRI USB I/F») **no es CAT**.
- **Rotor:** el controlador va por **puerto serie** al PC de la estación. La lista tiene 76 perfiles agrupados por fabricante;
  por ejemplo, Hy-Gain DCU-1 / DCU-1X
  (Hamlib 403, 4800 baudios), Green Heron RT-21 (405, 4800) y Hy-Gain DCU2 / DCU3 / YRC-1 (406, 9600).
- **Audio:** el códec USB de la radio (en el FTX-1 aparece como «USB Audio Device», C-Media `0D8C:0016`).

### Qué radios admite

El catálogo (`data/remote-station-catalog.json`) tiene 71 radios. La página muestra, al elegir cada una, qué funciones
remotas tiene (disponible, parcial o «pendiente de fuente») y sus notas. Estado del catálogo:

- **Probada con hardware real:** Yaesu FTX-1 (marcada con ✔ en la lista).
- **Esperada** (modelo Hamlib citado, sin prueba física aquí): Icom IC-705, IC-7100, IC-7200, IC-7300, IC-7410,
  IC-7600, IC-7610, IC-7700, IC-7800, IC-7850/7851, IC-905, IC-9100, IC-9700, IC-R8600; Kenwood TS-590S, TS-590SG,
  TS-890S, TS-990S; Yaesu FT-710, FT-991A, FTDX10, FTDX101D, FTDX101MP, FTDX3000; Elecraft K3S, K4, KX2, KX3; QRP Labs QMX/QMX+,
  QCX/QDX; (tr)uSDX; FlexRadio (solo modo clásico).
- **Beta:** IC-7300MK2, IC-7760; Yaesu FT-891, FT-991, FT-450/450D, FT-950, FT-2000, FTDX1200, FTDX5000, FTDX9000,
  FT-817/818, FT-857, FT-897; Kenwood TH-D7A, TH-D74, TH-D75; Hermes Lite 2; Xiegu G90/G90S, X5105, X6100, X6200. La TH-D75
  necesita un `rigctld` que incluya el modelo 2059, como el de WSJT-X 3; Hamlib 4.7.2 no lo trae.
- **Sin modelo Hamlib citado:** Xiegu G106/G106C y Quansheng UV-K5/UV-K1. Por USB directo la estación responde «sin modelo
  Hamlib citado (...); CAT del shack pendiente de fuente». En modo multioperador se pueden usar con el
  [puente CAT](REMOTE_STATION.md#puente-cat-para-g106-y-quansheng), solo en recepción.

En modo multioperador, el panel ofrece además los modelos importados de Hamlib. Se muestran con las capacidades que declara
Hamlib, sin prueba física aquí.

La tabla completa de funciones por radio está en
[REMOTE_STATION.md](REMOTE_STATION.md#paridad-de-funciones-remotas-por-radio) y en
[MATRIZ-CONEXION-REMOTA.md](MATRIZ-CONEXION-REMOTA.md).

## 3. Conectar los equipos

```text
 Radio ──USB (CAT + audio)──┐
                            ├── PC / Raspberry Pi de la estación ──LAN── clientes (navegador, escritorio, Android)
 Rotor ──puerto serie───────┘        rigctld :4532, rotctld :4533 (solo 127.0.0.1)
                                     agente :8788, administración :8789 (solo 127.0.0.1)
```

1. Instala Hamlib 4.x y ffmpeg en el PC de la estación.
2. Instala el driver USB-serie de tu radio si Windows no lo reconoce.
3. Conecta la radio por USB y enciéndela. Ajusta en la radio lo que indiquen sus notas en el catálogo; por ejemplo, en
   Icom por USB, «CI-V USB Baud Rate» y «CI-V USB Echo Back» según la guía de Hamlib.
4. Conecta el controlador del rotor (si lo tienes) a su puerto serie.
5. No hace falta que arranques `rigctld` ni `rotctld` a mano: la estación los lanza y los vigila (paso 10).

## 4. Abrir la página de la estación

Abre RadiCodex en el PC de la estación y entra en **Estación → Remote shack** (`remoto.html`). Esta entrada solo aparece en la app de escritorio.

![Menú de RadiCodex con la entrada Estación → Remote shack](img/estacion-remota/00-menu-remote-shack.png)

La página se divide en tarjetas: radio, funciones remotas, radios USB detectadas, rotor, relé, audio, escucha y estado.

## 5. Radio por USB o serie (rigctld)

1. En **Radio**, elige tu modelo (puedes filtrar con **Buscar radio**).
2. En **Enlace**, deja **USB / serie**.
3. En **Puerto serie**, escribe el puerto (`COM3`, `/dev/ttyUSB0`...). También puedes pulsar **Usar** en la tarjeta de
   radios detectadas.
4. **Velocidad (baudios)** se rellena con la del catálogo (FTX-1: 38400; Icom: 19200; Kenwood TS: 115200). Cámbiala
   solo si has cambiado la de la radio.
5. Si la radio tiene sintonizador gestionado (FTX-1), elige **interno** o **ATAS** (con ATAS-120).
6. Lee las notas de debajo: te dicen qué puerto usar y qué ajustar en la radio.

![Tarjeta Radio de la estación con el Yaesu FTX-1 por USB en COM3 a 38400 baudios](img/estacion-remota/01-radio-usb-ftx1.png)

La tarjeta **Funciones remotas de esta radio** indica qué controles tendrá la consola. Lo que aparece como «pendiente de
fuente» queda deshabilitado, con el motivo.

![Funciones remotas del FTX-1: casi todas disponibles; sintonizador/amplificador y ajustes, parcial](img/estacion-remota/02-funciones-remotas-ftx1.png)

La tarjeta **Radios USB detectadas** lista los puertos serie USB **sin abrir ninguno**. La estrella ★ marca los puertos
cuyo VID:PID coincide con la radio elegida; los que no son CAT aparecen como «no CAT» y sin botón **Usar**. Pulsa
**Buscar de nuevo** tras enchufar la radio.

![Radios USB detectadas: CP2105 Enhanced y Standard con estrella, YAESU HRI marcado como no CAT](img/estacion-remota/03-radios-usb-detectadas.png)

> En el FTX-1 elige el puerto **Enhanced** del CP2105, no el Standard ni el «YAESU HRI USB I/F».

Con esta configuración, la estación lanza `rigctld` así (ejemplo FTX-1):

```text
rigctld -m 1051 -r COM3 -s 38400 --set-conf=dtr_state=OFF,rts_state=OFF -T 127.0.0.1 -t 4532
```

`rigctld` solo escucha en `127.0.0.1:4532`; el agente es el único que habla con él.

## 6. Icom por red con wfview (rigctld externo)

Hamlib no incluye el protocolo de red de Icom. Para un Icom por LAN o Wi-Fi (IC-705, IC-7610, IC-7760, IC-7850/7851,
IC-905, IC-9700, IC-R8600):

1. Arranca **wfview** en el PC de la estación, conectado a la radio, con su servidor compatible con rigctld activado.
2. En la página, elige el Icom y, en **Enlace**, selecciona **Red (LAN / WiFi)**.
3. En **Dirección de red (equipo:puerto)** escribe dónde escucha ese servidor, por ejemplo `127.0.0.1:4532` si wfview
   se ejecuta en el mismo PC. Usa el puerto que tengas configurado en wfview.

![Icom IC-7610 por red: dirección del servidor rigctld de wfview](img/estacion-remota/10-icom-lan-wfview.png)

En este caso la estación **no lanza `rigctld`**: el agente se conecta directamente a esa dirección. En la tarjeta de
estado, «rigctld» indica si el agente está conectado a ese servidor externo. Si cierras wfview, la radio aparece como
desconectada.

## 7. Otras radios por red

> Este apartado es para el **modo clásico**. En el modo multioperador, una radio por red solo entra mediante un servidor
> compatible con `rigctld` que arranques tú (**LAN / puente rigctld**), y FlexRadio no se admite.

Para las demás radios con enlace de red, la estación lanza `rigctld` con `-r equipo:puerto`:

- **Elecraft K4:** por red, en el puerto 9200 (`-r host:9200`).
- **FlexRadio:** Slice A de SmartSDR por red (modelo Hamlib 23005, host:puerto del CAT de SmartSDR). **Solo modo
  clásico.**
- **Hermes Lite 2:** piHPSDR debe estar en marcha; el agente se conecta a su puerto CAT.

## 8. Rotor (rotctld)

1. En **Rotor (opcional)**, elige tu controlador.
2. En **Puerto del rotor**, escribe su puerto serie.
3. **Hoy el rotor solo se puede leer a distancia.** Los 76 perfiles están «solo documentados», sin prueba en banco, y la
   página deja desactivada la casilla **Permitir mover el rotor**. Se habilitará perfil a perfil cuando haya pruebas.
4. **Aparcado** (azimut y elevación) y **Calibración** (desvío de -180 a 180°) son opcionales.
5. **Antena del rotor (recurso)**, para el modo multioperador: el mismo nombre de recurso que tienen en el panel las radios de
   esa antena. Déjalo vacío si la estación solo tiene uno.

![Rotor Hy-Gain DCU-1 en COM6, con el movimiento deshabilitado por falta de pruebas](img/estacion-remota/04-rotor-rotctld.png)

La estación lanza `rotctld -m <modelo> -r <puerto> -s <baudios> -T 127.0.0.1 -t 4533` (DCU-1: modelo 403, 4800). Los límites de elevación se dejan en 0/0 (solo azimut): el catálogo no tiene límites verificados. Velocidad y finales de carrera siguen «pendientes de fuente».

## 9. Audio de la radio

1. En **Audio de la radio**, elige la **Entrada de audio de la radio** (lo que la radio envía al PC) y la **Salida de
   audio hacia la radio** (lo que el PC envía a la radio). Son los dispositivos del códec USB de la radio.
2. Si no aparecen, comprueba que ffmpeg está instalado y pulsa **Buscar de nuevo**. Si no hay lista de dispositivos, puedes
   escribir el nombre a mano (máximo 128 caracteres, sin comillas).
3. Ajusta en la radio el origen de modulación USB según su manual, para voz o datos por USB.

![Audio de la radio con el códec USB Audio Device como entrada y salida](img/estacion-remota/05-audio-radio.png)

El audio TX en macOS todavía no está soportado, salvo en la (tr)uSDX, que lo lleva por su cable CAT. En modo multioperador,
el audio de cada radio se elige en el panel, en **Radios → Equipo y conexión**.

## 10. Escucha, arranque y estado

En **Escucha del agente**, elige:

- **Solo este equipo:** el agente escucha en `127.0.0.1` (HTTP). Útil para pruebas.
- **Red local (LAN):** el agente escucha en la red con **HTTPS** y un certificado autofirmado. Es obligatorio para el
  modo multioperador.

Después:

1. **Guardar configuración** guarda la configuración en `~/.radicodex/remote-station.json` (permisos 0600). Para cambiarla, detén antes la
   estación.
2. **Iniciar estación** guarda la configuración, lanza `rigctld` y `rotctld` y arranca el agente. Si uno de ellos se cierra, la estación
   lo vuelve a lanzar con esperas crecientes (de 1 s a 30 s).
3. **Detener estación** detiene todo. **Abrir la administración** abre la página local de administración (paso 12).

![Escucha del agente y botones Guardar, Iniciar, Detener y Abrir la administración](img/estacion-remota/06-escucha-y-botones.png)

La tarjeta **Estado** debe mostrar Estación, rigctld y Agente remoto «Activo» y Equipo «Conectado». En el modo clásico
muestra también los enlaces de la consola y de emparejamiento.

![Estado en marcha; los enlaces llevan el token, aquí sustituido por EJEMPLO-TOKEN](img/estacion-remota/07-estado-en-marcha.png)

> **Los enlaces del modo clásico llevan el token de acceso.** Trátalos como una contraseña. En la captura está
> sustituido por `EJEMPLO-TOKEN`.

## 11. Conectarse en modo clásico

Si vas a compartir la estación o a añadir varias radios, pasa al modo multioperador (apartado 12).

- **Navegador:** abre el enlace de **Consola web** (`http(s)://<ip>:8788/#token=...&fp=...`). La consola guarda el token en la sesión y lo quita de la barra de direcciones. Con escucha LAN, el navegador avisará una vez del certificado autofirmado: compara la huella SHA-256 (`fp`) con la que imprime el agente antes de aceptarlo.
- **Android (pantalla «Shack remoto»):** pega el enlace `radicodex-remote://pair...` (o la URL de la consola) y pulsa **Emparejar**; la app muestra el destino detectado y lo guarda con **Guardar y abrir**.

La consola muestra frecuencia, modo, medidores y controles. Con la TX desactivada, la barra inferior dice «Solo recepción: TX desactivada» y los controles de transmisión aparecen deshabilitados con su motivo.

![Consola: Yaesu FTX-1 en 7.074.000 USB, en RX y sin operador](img/estacion-remota/08-consola-radio.png)

![Consola: rotor en solo lectura, CW desactivado y barra «Solo recepción: TX desactivada»](img/estacion-remota/09-consola-rotor-y-tx-desactivada.png)

Solo un operador controla la radio a la vez (30 s sin actividad liberan el control). La transmisión se corta si faltan latidos durante 1 s, al llegar al límite de TX (180 s por defecto), al perder `rigctld` o al cerrar el agente.

## 12. Modo multioperador v2: activar

El modo v2 da de alta por separado a cada operador y a cada equipo. **Antes de activarlo, ten en cuenta:**

- El token del propietario y los enlaces de invitado del modo clásico **dejan de funcionar**. Cada cliente debe darse de alta
  de nuevo.
- La TX queda apagada en todas las radios. Se activa después, radio por radio (apartado 14).
- La estación debe escuchar en **Red local (LAN)** y la tarjeta **Relé** de esta página debe estar vacía. Si no, el arranque
  falla con un mensaje que lo indica. El relé del modo v2 se configura en el panel (apartado 15).
- FlexRadio no se usa en este modo.

Pasos (todo en el PC de la estación):

1. En la página de la estación, elige **Red local (LAN)**, quita el relé si lo tenías y **Guarda la configuración**.
2. Pulsa **Abrir la administración**. Se abre `http://127.0.0.1:8789/` (puerto del agente + 1). **Solo funciona en ese
   PC.**
3. Crea el **PIN de administrador** (de 8 a 64 caracteres). La página pide un **código de un solo uso**: aparece en la
   consola del agente y en el archivo `admin-setup-code.txt` de la carpeta de configuración. Cinco códigos incorrectos lo
   invalidan y se genera otro.

   ![Crear el PIN de administrador con el código de un solo uso](img/estacion-remota/11-admin-crear-pin.png)

   Cinco PIN incorrectos bloquean la entrada 15 minutos. La sesión caduca a los 10 minutos sin actividad y, en total, a los
   60 minutos.
4. Rellena **Activar el modo multioperador**: nombre del agente, indicativo, nombre de la estación, zona horaria, **red
   local** (la interfaz de la LAN por la que entrarán los clientes; no elijas la de una VPN ni una virtual) y la
   **contraseña de la copia** (12 caracteres como mínimo). Pulsa **Activar el modo multioperador**.

   ![Formulario de activación con valores de ejemplo](img/estacion-remota/12-admin-activar-multioperador.png)

   Se guarda una copia cifrada del modo anterior junto a la configuración (su nombre aparece en pantalla) y el agente se
   detiene.
5. Vuelve a la página de la estación y pulsa **Iniciar estación**. En v2 la consola se anuncia sin token ni huella;
   cada cliente se da de alta con una invitación.

   ![Estado en modo multioperador: la consola web aparece sin token](img/estacion-remota/13-estado-multioperador.png)

### El panel de administración

Con el modo activado, el panel tiene cinco secciones: **Estado** (frecuencia, modo, señal, potencia, ROE y quién usa cada
radio, en directo), **Radios**, **Operadores**, **Red y acceso** y **Ajustes**.

![Panel de administración: estado en directo de la radio](img/estacion-remota/22-admin-estado.png)

### Añadir más radios

Una estación v2 puede tener varias radios. En **Radios**, pulsa **Añadir radio**, elige fabricante y modelo, y la conexión:

- **USB / puerto serie:** **Detectar puertos** los lista sin abrirlos.
- **LAN / puente rigctld:** la dirección de un servidor compatible con `rigctld` (por ejemplo, el de wfview). La estación se
  conecta a él, pero no lo arranca. **Probar CAT local** comprueba que responde, solo con lecturas.

Elige también la entrada de audio y los accesorios, y pulsa **Guardar radio**. **Los cambios se aplican al reiniciar el
agente**, y una radio nueva no la ve ningún operador hasta que le das permiso y validas su prueba completa (apartado 14).
Si varias radios comparten antena o amplificador, indícalo en **Transmisión → Antena y amplificador compartidos**: en un
mismo grupo nunca transmiten dos a la vez.

## 13. Modo multioperador v2: operadores, altas y turnos

### Añadir operadores y permisos

En **Operadores**, escribe el indicativo (y un nombre opcional) y pulsa **Añadir operador**. Abre **Permisos en
\<estación\>** y elige por radio:

- **Sin acceso**, **Escucha** o **Control RX** (escuchar y manejar la radio, sin transmitir).
- **Transmitir**, aparte y apagado por defecto: pide una **potencia máxima permitida** y las **bandas permitidas**. Exige el rol
  **Control RX** en todas las radios a las que tenga acceso.
- **Transmitir desde fuera (relé)**: hace falta además del anterior para transmitir a través del relé.

Pulsa **Guardar permisos**. **Anular** quita el acceso al operador y corta todos sus clientes.

![Permisos del operador N0CALL: Control RX y transmitir con 50 W en 20 y 40 m](img/estacion-remota/14-admin-operadores-permisos.png)

### Dar de alta un cliente (invitación de un solo uso)

1. **Administrador:** en **Dar de alta un cliente**, elige el operador y pulsa **Crear invitación**. Aparecen un QR y un
   enlace `radicodex-remote://pair?v=2&...`. **Son secretos y sirven 5 minutos**; pásalos al operador por un canal privado y
   no los guardes. Solo funciona con el agente en marcha.

   ![Invitación creada; el QR y el enlace están tapados en la captura](img/estacion-remota/15-admin-invitacion.png)

2. **Operador:** usa el cliente que prefieras. Todos muestran un **número de 6 cifras**, que el operador le dice al
   administrador (en persona o por teléfono).

   **En un PC (cliente de escritorio):** abre **Estaciones remotas guardadas** (enlace en la cabecera de la página de la
   estación). Pega el enlace en **Enlace de invitación**, pon un nombre al equipo y pulsa **Añadir**.

   ![Añadir una estación: el enlace se escribe oculto](img/estacion-remota/16-cliente-pegar-invitacion.png)

   ![Número de comprobación del cliente (aquí sustituido por 000000) y estación esperando confirmación](img/estacion-remota/17-cliente-numero-comprobacion.png)

   **En Android (pantalla «Shack remoto»):** pulsa **Escanear QR** o pega el enlace, y después **Unirse a la estación**.
   Cuando el administrador lo apruebe, pulsa **Comprobar aprobación**.

   **En un navegador, solo en la red local:** abre `https://<ip>:8788/`, acepta el aviso del certificado autofirmado y baja
   hasta la tarjeta **Darme de alta en esta estación**. Pega el enlace, pon un nombre y pulsa **Dar de alta**. Compara con el
   administrador el número **y también la huella de la estación**: deben coincidir los dos.

   ![Alta desde el navegador](img/estacion-remota/27-navegador-alta.png)

3. **Administrador:** en **Altas pendientes** aparece el equipo. Escribe el número que te dicta el operador y pulsa
   **Confirmar** (o **Rechazar**). Si el número no coincide, el alta se cancela.

   ![Alta pendiente con el campo para el número del cliente](img/estacion-remota/18-admin-alta-pendiente.png)

4. El cliente pasa a **activo** en **Clientes**. Desde ahí puedes **Anular** cada equipo por separado.

   ![Lista de clientes con el PC del operador activo](img/estacion-remota/19-admin-clientes.png)

5. **Operador:** la estación aparece **activa**. En el PC, pulsa **Radios** y elige una: la consola se abre en la misma
   página, o en otra pestaña si lo prefieres. En las visitas siguientes el navegador entra solo; **Olvidar este navegador**
   borra su clave.

   ![Estación activa en el cliente de escritorio, con su radio desplegada](img/estacion-remota/20-cliente-estaciones.png)

   ![Consola en modo multioperador con la radio simulada, en RX y con la TX sin activar](img/estacion-remota/21-consola-multioperador.png)

### Turnos y reservas

Cada radio tiene como mucho un operador con el control. La tarjeta **Estación y turnos** de la consola muestra quién la usa
y permite pedir turno o reservar (de 10 minutos a 4 horas, con 14 días de antelación como máximo). Un turno o una reserva
nunca corta a quien ya tiene la radio ni da permiso de transmitir. Más detalle en [MULTIOPERADOR.md](MULTIOPERADOR.md).

![Tarjeta Estación y turnos con el formulario de reserva](img/estacion-remota/28-consola-turnos.png)

### Claves, direcciones, copias

- Cada cliente guarda **una clave por agente** que no sale del equipo: en Windows, protegida con DPAPI; en Linux y macOS,
  en un archivo legible solo por el usuario (0600); en Android, en Android Keystore. **Eliminar** una estación borra su
  clave.
- Si cambia la IP de la estación, corrígela con **Guardar dirección** (Android: «Cambiar dirección»). El alta se
  conserva: el cliente reconoce al agente por su clave, no por su IP.
- **Copia de seguridad:** en **Ajustes**, con una contraseña de 12 caracteres o más. Va cifrada y no incluye el PIN, las
  claves privadas, los administradores ni los proveedores de acceso.
- **Restaurar, renovar la clave o recuperar el PIN:** solo en el PC de la estación y con el agente parado. Al restaurar,
  todos los clientes quedan suspendidos hasta que el administrador los confirme, y la TX queda apagada. Sigue los pasos de
  [RECUPERACION.md](RECUPERACION.md).

## 14. Transmitir a distancia (v2)

> **Actívalo con el titular delante de la radio y con una carga ficticia o una antena adecuada.** Las guardas por software no
> sustituyen a un límite de tiempo ni a un corte físico en la propia radio.

### Activar la TX de una radio

En el panel, abre **Radios**, elige la radio y entra en la pestaña **Transmisión**:

1. Escribe la **Potencia máxima de la radio (W)**: la que puede dar el equipo, no el límite que quieres permitir. Los límites
   se fijan por operador.
2. Marca las confirmaciones. Son declaraciones tuyas que RadiCodex no puede comprobar, y hay que marcarlas en cada activación:
   - La radio tiene su propio **límite de tiempo de TX (TOT)** o un corte físico independiente del PC. Obligatoria.
   - Hay un **bloqueo físico** si comparte antena o amplificador con otra radio. Obligatoria solo en ese caso.
   - **No hay más accesos remotos** a esa red que el relé de RadiCodex. Obligatoria.
3. Si la radio lo admite, decide si marcas **Permitir CW remota**.
4. Pulsa **Activar TX**. **Desactivar TX** la apaga al instante.

![Pestaña Transmisión con la TX desactivada y las confirmaciones sin marcar](img/estacion-remota/23-admin-transmision.png)

La TX se apaga sola, y hay que volver a confirmarla, si cambias la conexión, los recursos compartidos o los accesorios de la
radio, si restauras una copia o si cambias el relé.

### Prueba completa (preflight)

La pestaña **Prueba completa** comprueba la recepción y cada modo de TX por el mismo camino que usan los operadores.
**Transmite de verdad.** Activa antes la TX y después:

1. Elige los modos (voz, CW, FT8, FT4), la frecuencia, el límite de potencia de la prueba y la ROE máxima. La potencia se
   ajusta en la propia radio: desde aquí solo se lee.
2. Marca que estás delante de la estación y que hay una carga o antena conectada, y pulsa **Iniciar preflight**. **Parar**
   corta la prueba.
3. Si el informe está completo y sin fallos, pulsa **Validar**. Solo los modos validados quedan disponibles a distancia.

![Prueba completa de una radio, antes de activar la TX](img/estacion-remota/24-admin-prueba-completa.png)

Una radio **nueva** no se ofrece a los operadores hasta validarla. Las que ya existían siguen disponibles con el aviso «Sin
preflight». Si cambia la conexión, el modelo o los recursos compartidos, hay que repetir la prueba.

### Transmitir desde la consola

- **Voz:** micrófono de la consola y el botón **Mantener para hablar**. Si deja de llegar audio durante 1 s, se suelta el PTT.
- **FT8 y FT4:** los tonos se generan en la estación, no en el cliente.
- Cuando no se puede transmitir, el motivo aparece en la barra inferior; por ejemplo, «TX no activada por el administrador para
  este equipo.».
- Si alguien transmite en persona desde la propia radio, el sistema no le corta: bloquea la TX remota de su grupo.
- Cada transmisión queda en el registro con operador, radio, banda, modo, inicio y fin.

Los límites, permisos y casos especiales están en [REMOTE_STATION.md](REMOTE_STATION.md#transmisión-remota-v2).

## 15. Acceso desde la LAN y desde fuera

### Comprobar la publicación en la LAN

En **Red y acceso → Publicación HTTPS** ves la dirección de la estación y la huella de su clave. **Verificar conexión HTTPS**
comprueba que el agente responde con esa huella. La prueba se hace desde el propio PC: para saber si llega otro equipo,
completa allí un alta.

![Publicación HTTPS con la dirección de ejemplo y la huella oculta](img/estacion-remota/25-admin-publicacion-https.png)

### Entrar desde fuera con un relé propio

El relé sirve para estaciones sin puertos abiertos o tras CG-NAT. Es un programa Node (`remote-relay.cjs`) que alojas tú, por
ejemplo en un VPS. En v2 solo mueve bytes cifrados: no ve el tráfico ni puede suplantar a la estación.

1. En el servidor, registra la estación con el identificador de su agente (el valor `agent=agt_…` de una invitación) y arranca
   el relé detrás de TLS. Los comandos están en
   [Desplegar el relé propio en un VPS](REMOTE_STATION.md#desplegar-el-relé-propio-en-un-vps). El secreto de la estación se
   muestra **una sola vez**.
2. En **Red y acceso → Relé**, escribe la dirección y el secreto, y pulsa **Guardar relé**. Esto **apaga la TX de todas las
   radios**: vuelve a activarla.
3. Crea las invitaciones después de configurarlo: el enlace y el QR ya incluyen el relé. El cliente prueba primero la LAN y, si
   no la ve, usa el relé.

![Configuración del relé en el panel](img/estacion-remota/26-admin-rele.png)

**Los navegadores no usan el relé en v2.** Desde fuera solo entran el cliente de escritorio y Android.

## 16. Receptores SDR, radios especiales y cuentas del panel

- **Receptor SDR (RTL-SDR, HackRF, Airspy):** en **Ajustes → SDRangel**, el agente instala y configura el programa, y muestra el
  espectro a los operadores. También puedes añadir el receptor como una radio más, solo de recepción. Requisitos por sistema en
  [SDRangel dentro de la estación](REMOTE_STATION.md#sdrangel-dentro-de-la-estación). SDRplay necesita antes su propia API.
- **FoxSDR:** en Windows también se instala desde **Ajustes → FoxSDR**. Es gratis solo para uso no comercial. No puede usar el
  mismo receptor que SDRangel a la vez. [Guía de FoxSDR](REMOTE_STATION.md#acceso-a-foxsdr).
- **(tr)uSDX:** el audio va por el mismo cable USB, a 115200 baudios; deja `cat:usb` como audio. No da la ROE por CAT, así que
  el agente no puede cortar por ROE alta. Lee antes
  [sus avisos](REMOTE_STATION.md#trusdx-audio-por-el-mismo-cable-usb).
- **QMX y QMX+:** tienen panel propio en la consola y generan los tonos de FT8 sin cable de audio. Hace falta el firmware
  1_02_006 o posterior para el corte de seguridad. [Detalles y límites](REMOTE_STATION.md#qmx-y-qmx-panel-propio-tonos-y-cw).
- **Entrar en el panel con otra cuenta:** en **Ajustes → Usuarios** puedes crear administradores con contraseña o vincular
  cuentas de Google, Microsoft o SAML. También entran solo en el PC de la estación. Pasos en
  [AYUDA-CUENTAS-PANEL.md](AYUDA-CUENTAS-PANEL.md).

## 17. Raspberry Pi o PC sin pantalla

```sh
node remote-station.cjs --headless [--config-dir <carpeta>] [--setup-port <puerto>] [--admin]
```

- **Primera vez (sin configuración):** imprime un **PIN de configuración** de 8 cifras y la dirección
  `https://<ip>:8073/` con la huella TLS SHA-256. Ábrela desde otro equipo de la LAN, verifica la huella, escribe el PIN
  y completa la misma página de los pasos 5 a 10. El PIN solo sirve una vez: el servidor de configuración se cierra al
  arrancar la estación. Cinco PIN erróneos bloquean el acceso durante un minuto.
- **Con configuración:** arranca la estación e imprime los enlaces. En v2, la administración arranca junto con la estación; en
  modo clásico, solo con `--admin`. La administración escucha solo en `127.0.0.1`: sin pantalla, usa un túnel SSH, por ejemplo
  `ssh -L 8789:127.0.0.1:8789 usuario@estacion`, y abre `http://127.0.0.1:8789/` en tu PC.

## 18. Solución de problemas

| Síntoma o mensaje | Causa probable | Qué hacer |
| --- | --- | --- |
| «No se encuentra rigctld. Instala Hamlib 4.x» | Hamlib no está instalado o está fuera de las rutas buscadas | Instala Hamlib 4.x y añade su carpeta `bin` al `PATH` |
| «sin modelo Hamlib citado (...); CAT del shack pendiente de fuente» | La radio no tiene modelo Hamlib en el catálogo | Usa el puente CAT en modo multioperador (ver lista del apartado 2) |
| «Puerto serie no valido (COMn o /dev/ttyUSBn...)» | El formato del puerto es incorrecto | Usa `COM3`, `/dev/ttyUSB0`, `/dev/ttyACM0` o `/dev/serial/by-id/...` |
| «Direccion de red no valida (equipo:puerto)» | Falta el puerto o hay caracteres no válidos | Escribe `equipo:puerto`, por ejemplo `127.0.0.1:4532` |
| rigctld «Activo» pero Equipo «Desconectado» | Puerto equivocado, radio apagada o velocidad distinta | FTX-1: puerto Enhanced, 38400. Icom USB: revisa CI-V USB Baud Rate y Echo Back. Mira el registro: «rigctld termino; reintento en N ms» indica que se cierra |
| No aparece ninguna radio USB | Falta el driver o el cable es solo de carga | Instala el driver del puente USB-serie y pulsa **Buscar de nuevo** |
| Icom por red: Equipo «Desconectado» | wfview cerrado o servidor rigctld de wfview apagado | Arranca wfview y comprueba su puerto |
| Sin audio | ffmpeg no está instalado o el dispositivo es equivocado | Instala ffmpeg (o define `RADICODEX_FFMPEG`) y elige el códec USB de la radio |
| «Deten la estacion antes de cambiar la configuracion» | La estación está en marcha | Pulsa **Detener estación**, cambia y guarda |
| «El modo multioperador no admite rele» / «...solo escucha en la red local: usa listen "lan"» | Configuración incompatible con v2 | Vacía la tarjeta **Relé** de la página y elige **Red local (LAN)**. El relé de v2 se configura en el panel |
| «Arranca el agente para consultar el estado o gestionar las altas.» | La estación está parada | Pulsa **Iniciar estación** |
| «El número no coincide. El alta se ha cancelado.» | Número mal dictado o de otro equipo | Crea una invitación nueva y repite el alta |
| «Demasiados PIN incorrectos: espera 15 minutos.» | Cinco PIN erróneos en la administración | Espera 15 minutos |
| «La sesión ha caducado. Vuelve a entrar.» | Diez minutos sin actividad o una hora en total | Vuelve a entrar con el PIN |
| Android: «Enlace no válido: comprueba host privado, puerto, token y huella.» | Enlace incompleto o con IP pública | Copia el enlace entero; el destino debe ser una IP privada o un nombre `.local` |
| Android: «El agente rechazó la invitación o caducó...» | Pasaron los 5 minutos o la invitación ya se usó | Pide una invitación nueva |
| Consola: «Motivo: la TX esta desactivada en la estacion.» | Comportamiento por defecto | Es lo esperado. En v2 el aviso es «TX no activada por el administrador para este equipo.» (apartado 14) |
| No deja transmitir en v2 | TX apagada, falta permiso, banda, potencia o prueba completa | Lee el motivo de la barra inferior y revisa el apartado 14 |
| Radio «Bloqueada» | No se pudo confirmar que el PTT se soltó | Comprueba en la radio que está en RX y pulsa **Desbloquear** en **Transmisión** |
| «Para transmitir, todas las radios con acceso deben tener el rol Control RX.» | El operador tiene alguna radio solo en Escucha | Ponla en **Control RX** o en **Sin acceso** |
| Funciona en casa pero no fuera | No hay relé o el cliente es un navegador | Configura el relé (apartado 15) y usa el escritorio o Android |
| No aparece el formulario de alta en el navegador | Está más abajo, bajo los controles de la consola | Baja hasta **Darme de alta en esta estación** |
| El navegador avisa del certificado | Certificado autofirmado de la LAN | Compara la huella SHA-256 con la que imprime el agente antes de aceptarlo |

## 19. Archivos y puertos

| Elemento | Valor |
| --- | --- |
| Configuración de la estación | `~/.radicodex/remote-station.json` (0600) |
| Configuración y token del agente | `~/.radicodex/remote-agent.json` (0600) |
| Certificado del agente (modo clásico) | `~/.radicodex/remote-agent-tls.pem` (0600) |
| PIN de administrador (v2) | `~/.radicodex/remote-admin.json` (solo el hash) |
| Código para crear el primer PIN | `~/.radicodex/admin-setup-code.txt` (se borra al crear el PIN) |
| Auditoría del panel | `~/.radicodex/audit/admin-AAAA-MM-DD.jsonl` |
| Informes de la prueba completa | `~/.radicodex/preflight/` (los 20 últimos por radio) |
| Claves del cliente de escritorio | `~/.radicodex/remote-client/keys/` (DPAPI en Windows) |
| rigctld / rotctld | `127.0.0.1:4532` / `127.0.0.1:4533`; en v2, un puerto local libre por radio |
| Agente | `8788` (local o LAN según la escucha) |
| Administración | puerto del agente + 1 (`8789`), solo `127.0.0.1` |
| Configuración sin pantalla | `8073` (HTTPS, con PIN de un solo uso) |
| App de escritorio | `127.0.0.1:8787` |

Más información: [README · Remote shack](../README.md#remote-shack-control-remoto-por-cat),
[REMOTE_STATION.md](REMOTE_STATION.md), [MULTIOPERADOR.md](MULTIOPERADOR.md),
[RECUPERACION.md](RECUPERACION.md), [TROUBLESHOOTING.md](TROUBLESHOOTING.md), [ROTOR.md](ROTOR.md) y [ARCHITECTURE.md](ARCHITECTURE.md).
