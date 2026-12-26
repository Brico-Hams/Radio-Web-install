# Estación remota propia BricoHams / RADICodex

Estado: especificación inicial de producto y puesta en servicio. No declara
compatibilidad física ni habilita movimiento o transmisión.

## Objetivo

Desarrollar la estación remota BricoHams sobre RADICodex, reutilizando el
agente, coordinador, consola web y clientes existentes. La estación debe poder
operarse desde la LAN o mediante el enlace remoto autenticado ya documentado,
manteniendo los puertos USB/serie y las protecciones físicas en el emplazamiento.
RigPi/MFJ-1234, K3NG, Hamlib, EA4TX y los proyectos citados son referencias
técnicas; no son dependencias obligatorias ni definen la interfaz de usuario.

## Arquitectura objetivo

1. **Agente de estación local:** descubre únicamente dispositivos optativos;
   abre la radio, interfaz de audio o controlador de rotor que el operador
   configure de forma explícita. Los accesos USB/serie permanecen en el agente.
2. **Adaptadores de equipos:** CAT por Hamlib o protocolo específico; audio RX
   y TX por sus rutas separadas; rotor por `rotctld` local o controlador serie
   admitido. Cada adaptador declara modelo, transporte, capacidades y nivel de
   evidencia.
3. **Coordinador RADICodex:** autentica sesiones y aplica permisos por operador
   y equipo. El cliente no recibe acceso directo a puertos serie ni al puerto
   sin autenticación de `rotctld`.
4. **Clientes web, escritorio y móvil:** muestran equipos configurados, estado
   y controles que el agente declara disponibles. La UI no debe ofrecer una
   función que el adaptador no soporte.

La arquitectura actual contiene dos rutas de estación (agente Python/coordinador
y “Remote shack” Node). Son implementaciones distintas. La evolución debe
documentar qué ruta ofrece cada capacidad y evitar duplicar perfiles nuevos;
la convergencia de API se hará de forma gradual, conservando las instalaciones
que ya funcionan.

## Inventario objetivo de la instalación EA5KAO

Los nombres siguientes proceden del inventario indicado por el operador. Los
campos sin confirmar se dejan sin valor deliberadamente.

| Equipo declarado | Función prevista | Interfaz candidata | Estado de perfil |
| --- | --- | --- | --- |
| Yaesu G-250 | Azimut | Controlador/interfaz externa que exponga un protocolo documentado, por ejemplo GS-232A/B | Pendiente: identificar controlador, cable y protocolo |
| Yaesu G-450 antiguo | Azimut | GS-232A/B si el controlador instalado lo implementa; Hamlib directo si modelo/controlador coinciden | Pendiente: foto de placa, sufijo completo y consola/controlador |
| Hy-Gain HAM IV | Segundo eje de azimut o antena independiente | Interfaz de rotor compatible con el controlador concreto; salida de freno separada si corresponde | Pendiente: confirmar controlador, revisión, cableado y papel mecánico |
| Kenpro KR-500A | Eje de elevación o rotor independiente | Interfaz compatible con la variante concreta; no asumir que es un eje de elevación | Pendiente: confirmar placa, rango, controlador y función en el mástil |

El artículo de EA2J sobre una consola K3NG para un G-450 DC puede orientar una
integración GS-232B **solo** si la unidad instalada coincide en variante y
cableado. No se debe trasladar ese circuito al G-250, HAM IV o KR-500A.
Las referencias sobre GS-232 y EA4TX sirven para seleccionar una interfaz tras
contrastar el modelo, la revisión y el manual. Una salida de relé no equivale
a control CAT/GS-232 ni sustituye los enclavamientos.

## Perfil de rotor: contrato de configuración

Cada rotor debe ser una entrada independiente en el perfil de estación:

- `id`, nombre visible, fabricante/modelo y función (azimut/elevación);
- backend (`rotctld` loopback o controlador serie admitido), dispositivo y
  baudios explícitos;
- límites mecánicos comprobados, offsets calibrados y posición de aparcado
  dentro de límites;
- capacidades comprobadas: lectura AZ/EL, goto, stop, park, freno, finales de
  carrera y seguimiento;
- `motion_enabled: false` hasta la puesta en servicio presencial;
- estado de evidencia: `documented`, `bench-tested`, `hardware-verified`
  o `unknown`, con referencia y fecha.

No inferir límites, baudios, orden de giro, solape, freno ni capacidades desde
el nombre del rotor. El estado `unknown` solo permite inspección/configuración,
sin movimiento. La activación exige confirmar el STOP local, finales de carrera
y límites con el rotor desacoplado de riesgos de colisión, según el manual del
fabricante. La parada remota de software no reemplaza el corte físico ni el
mando local.

La capa común ya documentada en [control remoto de rotores](control-rotores.md)
implementa la API de sesión, validación de objetivos, STOP, aparcado opcional
y seguimiento mediante `rotctld` o protocolos serie enumerados. El soporte
descrito como parcial está probado en broker/simulador, no con estos cuatro
equipos. El siguiente paso de software es convertir esta matriz en perfiles
seleccionables, validar sus campos y mostrar la evidencia en la UI; no
autodetectar ni activar movimiento.

## Secuencia de desarrollo

1. **Inventario y perfilado:** identificar exactamente cada unidad y controlador;
   registrar conectores, esquema/manual, dispositivo/baud y si cada rotor gira
   en AZ, EL o en un mástil independiente.
2. **Configurador de estación:** permitir añadir varias radios, rotores y
   accesorios; seleccionar fabricante/modelo, transporte, interfaz y ubicación
   del agente. Mostrar advertencias y campos pendientes.
3. **Adaptadores de rotor:** mapear solo protocolos con especificación disponible;
   separar freno, sentido de giro y lectura de posición donde el controlador lo
   requiera. Mantener el modo sin movimiento como predeterminado.
4. **Consola RADICodex:** una vista por estación con selector de equipo, brújula/
   elevación, lectura observada, objetivo, park y STOP; un único lease de
   movimiento y permisos por usuario/equipo.
5. **Puesta en servicio:** primero simulador, después banco con controlador y
   rotor desacoplado según su manual, y finalmente movimiento limitado con
   supervisión local. Registrar el resultado físico por combinación rotor,
   interfaz, firmware y cableado.

## Fuera de alcance de esta especificación

Este documento no configura relés de red, no determina el esquema eléctrico,
no genera valores reales para límites/baudios, no concede permisos al operador
y no ordena movimiento. Los datos se completarán tras identificar las variantes
y controladores instalados. La instalación mecánica y el cableado de red/230 V
requieren documentación y revisión adecuadas.
