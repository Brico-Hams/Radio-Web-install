# Fuentes para integrar controles remotos de rotores en RadiCodex

Documento del propietario (EA5KAO), 2026-12-15. Especificación de entrada para el catálogo de perfiles de rotor.
Lista de modelos de Hamlib 4.7.2 instalada: `docs/rotors/hamlib-4.7.2-rotctld-list.txt` (salida de `rotctld -l`).

## Principio
Las fuentes describen capas distintas: un programa de seguimiento no sustituye al controlador eléctrico, y un
protocolo compatible no acredita que un modelo concreto esté cableado o probado. Cada combinación
rotor/controlador/interfaz se marca como **documentada**, **probada en banco** o **validada en hardware**.

## 1. Protocolos y capa común
- Hamlib (rotores soportados): Easycomm I/II/III, Yaesu GS-232A/B, DCU-1/1X, RT-21, Rotor-EZ, ERC, SPID,
  Prosistel, M2/Orion, FODTRACK y otros; la lista distingue probado/no probado. Base del adaptador común del agente.
- rotctld: servicio TCP que expone un controlador Hamlib; puerto local y protegido.
- Yaesu GS-232: comandos serie que emulan muchas interfaces comerciales; verificar variante A/B y capacidades.
- Easycomm I/II/III: controladores DIY y seguimiento; alternativa cuando no hay GS-232.

## 2. Firmware y controladores físicos
- K3NG Rotator Controller (GPL-3): Arduino; emula GS-232A/B y Easycom; AZ/EL; potenciómetro, encoders, pulsos,
  I2C; límites, calibración, aparcado, seguimiento. Configurar placa, sensor, cableado y relés por modelo.
- EA4TX ARS-USB / ARS-CU: interfaces USB, conexión por modelo, AZ/EL; en paralelo al mando o sustituyéndolo. No es
  universal; potenciómetro no implica compatibilidad con pulsos.
- EA3CNO: controlador PIC + relés para Yaesu G-250 (diseño particular, no copiar a otros modelos).
- EA2J: consola auxiliar Yaesu G-450DC con Arduino Mega + K3NG (no trasladar a G-450A/C de CA ni a ADC/CDC sin
  confirmar variante).
- VE2ZAZ Rotator-Control-Software: software anfitrión para Rotor-EZ, RT-21, GS-232A, DCU-1.
- F4DIW ESP32 rotor: DIY paso a paso, EasyComm II/Bluetooth; perfil de satélite a medida.

## 3. Software de red y seguimiento (referencia, no drivers)
remoteRotator (GS-232A/B, K3NG, EA4TX ARS, ERC); arsctl (archivado, histórico); WX Ground Station EIT; PstRotator;
Gpredict. RadiCodex mantiene su propia autenticación: los clientes nunca acceden al serie ni a rotctld.

## 4. Enlaces que no son drivers generales
kmjonsson/rrotor (AlfaSpid en RemoteRig, perfil específico); lesha108/rotors (proyecto dedicado); mathertel/Radio,
ChristopheJacquet/PiFmRds (no controlan rotores); tema radio-reference de GitHub (índice); MFJ-1234/RigPi (plataforma,
no define pinout).

## 5. Familias y datos a guardar por perfil
| Eje / mecanismo | Ejemplos | Datos |
|---|---|---|
| Azimut | G-250, G-450, HAM IV, Kenpro KR-400/600, Prosistel AZ | rango mecánico, norte/calibración, sentido CW/CCW, solape, finales de carrera |
| Elevación | Kenpro KR-500, Prosistel EL | rango angular, UP/DOWN, aparcado, sensor |
| AZ/EL | Yaesu G-5400/5500/5600, ARS-USB-AE, dos rotores | dos ejes, límites y lectura por eje, coordinación de pases |
| Giro con solape | ≥450° | giro real, punto norte, camino de giro |
| Multivuelta / pulsos | AlfaSpid | sensor, escala, conteo absoluto o referencia de origen |
| Paso a paso / servo / DIY | F4DIW, SatNOGS | driver, corriente/par, reductor, sensor, límites hardware, firmware |
| Accionamiento AC/DC | motores AC con mando original, DC con inversión, frenos | tensión, corriente, relés/triacs, freno, esquema, aislamiento; nunca inferirlo del nombre |

## 6. Sensores de posición
Potenciómetro (calibrar extremos, escala, offset); encoder incremental/absoluto (resolución, referencia); pulsos
(conteo, pérdida de pulsos); brújula/IMU (interferencias); sin sensor (solo jog manual/temporizado, sin goto/park
fiables). El perfil indica sensor y evidencia de forma explícita.

## 7. Rotores del propietario
| Equipo | Punto de partida | Pendiente antes de habilitar movimiento remoto |
|---|---|---|
| Yaesu G-250 | EA4TX y diseño EA3CNO | mando, esquema, conector, señal de posición; arnés propio |
| Yaesu G-450 antiguo | manual Yaesu; EA2J solo si es variante DC | sufijo completo y controlador (A/C de CA o ADC/CDC de CC) |
| Hy-Gain HAM IV | EA4TX, K3NG, manual de la revisión instalada | mando, freno, controles, sensor, cable |
| Kenpro KR-500A | EA4TX lista KR-500; manual de la variante | que la "A" comparte esquema; elevación; conectores; realimentación |

## 8. Arquitectura
1. El agente local controla USB/serie y ejecuta el backend configurado (rotctld).
2. Capa de perfiles: fabricante, modelo completo, protocolo, sensor, límites, baud, cableado, capacidades, evidencia.
3. Clientes web/escritorio/móvil usan la API autenticada de RadiCodex, nunca el serie ni rotctld.
4. El firmware deja salidas inactivas al arrancar, impide direcciones opuestas y para si pierde comunicación; parada
   física y límites locales independientes del software.
5. Protocolo reconocido no basta para declarar un modelo validado.
