# Cableado lógico Rev. A — contacto paralelo

Este esquema define solo el puente de control. El pinout de cada mando de rotor
queda pendiente de cotejar con su manual y revisión física.

```mermaid
flowchart LR
    A["Cliente RADICodex autenticado"] --> B["Agente local USB"]
    B --> C["Arduino Nano D2-D5"]
    C --> D["Drivers de bobina"]
    D --> E["Relés secos NO"]
    E --> F["Contactos de mando originales"]
    G["STOP físico NC"] --> H["Corte de alimentación de bobinas"]
    H --> D
    G --> C
    I["Llave local ENABLE"] --> C
    J["Mando original"] --> F
    F --> K["Etapa original de motor y freno"]
```

## Conexiones de la interfaz

| Conductor / señal | Desde | Hacia | Nota |
| --- | --- | --- | --- |
| USB D+/D− | Nano | agente RADICodex | Serie 115200; no conectar a los terminales del rotor |
| D2 / GND | Nano | entrada driver AZ CW | Nivel activo alto; salida permanece baja al reset |
| D3 / GND | Nano | entrada driver AZ CCW | Interbloqueo firmware con D2 |
| D4 / GND | Nano | entrada driver EL UP | Interbloqueo firmware con D5 |
| D5 / GND | Nano | entrada driver EL DOWN | Interbloqueo firmware con D4 |
| D6 / GND | Nano | llave local ENABLE | Cerrado a GND permite jog |
| D7 / GND | Nano | supervisión STOP NC | Cerrado = normal; abierto = parar/bloquear |
| +5 V bobinas | fuente lógica independiente | drivers de relé | La fuente del controlador original no entra en el Nano |
| COM/NO AZ CW | relé 1 | en paralelo con contacto CW del mando | Confirmar par de terminales con el esquema del mando |
| COM/NO AZ CCW | relé 2 | en paralelo con contacto CCW del mando | Cable individual etiquetado en ambos extremos |
| COM/NO EL UP | relé 3 | en paralelo con contacto UP del mando | Solo si ese mando controla elevación |
| COM/NO EL DOWN | relé 4 | en paralelo con contacto DOWN del mando | Solo si ese mando controla elevación |

Cada entrada de driver (D2–D5) necesita una resistencia a GND que la mantenga en
reposo: durante el reset y el arranque del Nano sus pines quedan en alta
impedancia. Algunos Nano con el cargador de arranque antiguo se quedan
reiniciando tras saltar el watchdog; comprobarlo en banco.

El STOP físico debe abrir el circuito de alimentación de las bobinas de relé
además de informar D7; no depender solo del firmware. El mando original debe
seguir operativo con la placa desconectada. El esquema mantiene la etapa de
motor/freno íntegra dentro del controlador original.

## Arnés de cada equipo

No hay un número de pin común para estas cuatro familias. No usar cables por
color ni trasladar el pinout de una variante a otra. Crear un arnés independiente
y con llave/etiqueta para cada conjunto, documentando:

- fabricante, modelo completo, sufijo, número de serie y revisión del mando;
- terminales de los pulsadores/switches AZ/EL que se conectan en paralelo;
- tensión y corriente máxima presentes en esos contactos;
- función y referencia de sensor de posición, si se integra en una revisión futura;
- función del STOP y finales de carrera originales;
- ensayo de continuidad sin tensión entre el arnés y los contactos, y ensayo de
  operación del mando original con la interfaz desconectada.

## Orden de puesta en servicio

1. Dejar los rotores desconectados y verificar cuatro salidas inactivas al
   alimentar, resetear, desconectar USB, abrir STOP y quitar ENABLE.
2. Con el controlador original desenchufado de red y siguiendo su manual,
   identificar los contactos de mando; comprobar que el contacto seco se coloca
   en paralelo al switch correcto, sin cortar sus pistas ni desconectar su
   etapa de freno.
3. Probar primero con ohmímetro el estado abierto/cerrado de cada contacto NO;
   después con controlador en banco sin rotor, supervisando alimentación y
   protecciones del fabricante.
4. Instalar el arnés de un eje cada vez. Probar jog corto y STOP, con observación
   local y los límites mecánicos originales operativos.
5. No habilitar goto/park/seguimiento hasta añadir y calibrar lectura de posición
   redundante o verificada para ese modelo.

## Datos requeridos para producir el arnés y Gerber por revisión

Para el prototipo AZ/EL se requiere foto legible de la etiqueta y parte trasera
del mando G-250 y KR-500A, y confirmar si se conserva el mando de cada unidad.
Después hacen falta el esquema de esos dos mandos y la revisión física de sus
conectores. Para el segundo lote se necesita la variante exacta de G-450 (A/C
AC o ADC/CDC DC) y la revisión del mando HAM IV. Hasta entonces, el pinout de
terminales y el diseño de la placa de relés no se declaran de fabricación.
