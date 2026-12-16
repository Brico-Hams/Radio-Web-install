# Preflight por radio antes de abrir la estación

Estado: aprobado por el titular el 16-12 (enfoque A, solo local, todos los modos; estaciones existentes con aviso, sin bloquear).

## Qué y por qué
- Cada titular comprueba **cada radio de su estación**, una a una, antes de ofrecerla a los operadores remotos.
- La comprobación la hace el agente central con la radio real: recepción y **todos los modos de TX** que se vayan a ofrecer (voz, CW, FT8/FT4).
- Hoy el catálogo solo se fía de Hamlib, y casi todas las radios figuran como «beta» o «sin prueba física». El preflight demuestra que *esta* radio, con *este* cableado, funciona por el mismo camino que usarán los operadores remotos.
- **Todo queda en la estación.** Nada se envía a ningún servidor ni repositorio. El titular puede descargar el informe (JSON y Markdown) y guardarlo donde quiera.

## Objetivos
1. Ejecutar un preflight por radio desde el panel de administración local (127.0.0.1).
2. Probar RX y, por cada modo de TX, una transmisión corta por el camino remoto real (permiso, puerta de TX, límites y registro `tx-start`/`tx-end`).
3. Guardar cada informe con su historial y mostrarlo por radio.
4. Que el titular **valide** la radio a partir de un informe; hasta entonces, la radio no se ofrece en remoto.
5. Exportar cada informe.

## No objetivos
- Subir informes a GitHub, a un relé o a un catálogo comunitario.
- Preflights programados o automáticos: siempre los lanza el titular a mano.
- El agente OTG de Android: este diseño es para el agente Node (central).
- Cambiar la potencia de la radio: se lee, nunca se escribe.

## Antiobjetivos (sería un fracaso aunque funcione)
- Que el preflight transmita sin el titular delante o sin carga ficticia declarada.
- Que el preflight tenga su propio camino de TX que se salte el permiso, la puerta de TX, la inhibición fuera de banda, el TOT o el corte del PTT.
- Que una actualización deje sin servicio a las estaciones que ya funcionan (ver «Estaciones que ya funcionan»).

## Enfoques considerados
- **A. Por el camino de los operadores remotos (elegido por el titular).** El preflight actúa como una sesión de operador local dentro del central y usa las mismas órdenes y rutas: `cmd ptt` con voz, `cw`, `/api/ftx/tx`. Si pasa, lo que usarán los operadores está probado. Es el más trabajoso.
- B. El agente prueba la radio directamente con sus propios generadores. Es más sencillo, pero no prueba el camino remoto.
- C. Guiado a mano: el titular pulsa el PTT y habla mientras el agente mide. Es lento y depende de cada paso manual.

## Cómo funciona

### Dónde vive
- **Lógica: `remote-preflight.cjs` (nuevo).**
  - Contiene el plan de pasos, los límites, la evaluación de cada paso y el formato del informe.
  - Es puro: recibe un objeto `io` con las operaciones del central (enviar una orden, leer el estado y los medidores, lanzar FT8, CW o voz, confirmar RX).
  - Se prueba con una radio falsa.
- **Central (`remote-central.cjs`).**
  - Crea una sesión interna `preflight:<radioId>`.
  - No es un cliente inscrito, no tiene claves y no se puede usar desde la red.
  - Toma el control de la radio con el mecanismo de reclamación normal. Si otro operador tiene el control, el preflight no arranca y lo dice.
  - Sus órdenes pasan por el mismo `txPermit`/`txGate`, la inhibición fuera de banda, el registro de TX y la confirmación de RX que las de cualquier operador.
  - El permiso de la sesión interna se construye por ejecución:
    - `transmit: true`;
    - `maxPowerW` igual al límite que declara el titular para la prueba;
    - las bandas de la frecuencia elegida;
    - `transmitRemote: false`, porque es local.
- **Administración (`remote-admin.cjs` y su interfaz).**
  - Rutas nuevas, solo en 127.0.0.1 con la sesión de administración:
    - `POST /api/admin/preflight/start` y `POST /api/admin/preflight/stop`;
    - `GET /api/admin/preflight` (estado e informes);
    - `POST /api/admin/preflight/validate`;
    - `GET /api/admin/preflight/export?...` (JSON o Markdown).
  - Hoy el administrador no tiene ninguna ruta que transmita. Esta es la excepción, y queda limitada al preflight.

### Condiciones para arrancar (si falta una, no arranca)
- La TX de esa radio está activada en el panel, con sus declaraciones.
- En el diálogo de arranque, el titular marca:
  - «Estoy delante de la estación»;
  - «Hay una carga ficticia o una antena adecuada conectada a esta radio».
  Las marcas valen solo para esa ejecución.
- El titular elige:
  - una frecuencia dentro de una banda permitida para la radio;
  - el límite de potencia de la prueba (ajusta la potencia en la propia radio);
  - el límite de ROE (por defecto 2,0; entre 1,5 y 3,0);
  - qué modos va a ofrecer en remoto (voz, CW, FT8, FT4).
  Los modos que la radio no admite aparecen deshabilitados, con el motivo.
- La radio está conectada, en RX y sin nadie más con el control.

### Pasos
1. **Conexión e identidad.** Lee el modelo y, si la radio lo da, el firmware (`VN` en QRP Labs, `ID`/`FV` en otras).
2. **RX.**
   - Lee la frecuencia y el modo.
   - Pone la frecuencia de la prueba y la vuelve a leer: debe coincidir.
   - Lee el medidor S si existe.
   - Nivel de audio de RX: el RMS del puente de audio no está en silencio digital. Si la radio no tiene audio configurado, el paso se marca «no aplicable».
3. **Menú.** Lee los ajustes de la familia (EX, MM o QM) y cuenta los legibles. No escribe nada.
4. **TX, una prueba por cada modo marcado.**
   - **Voz.** Un PTT con voz y un tono de 1 kHz de 3 s generado en la estación, que entra por el mismo enlace de audio que el micrófono remoto.
   - **CW.** El mensaje `TEST` (o `VVV`) con el manipulador de la radio por `planCwSend`, a 20 ppm. Si la radio no tiene orden CW con fuente, el paso queda «no admitido» y CW no se ofrece.
   - **FT8 y FT4.** Una sola transmisión por modo con el texto libre `TEST`, en la siguiente ventana, por `/api/ftx/tx`.
   - En cada transmisión:
     - se confirma la entrada en TX;
     - se toman la potencia, la ROE y el ALC al menos dos veces, si la radio los da;
     - la potencia debe ser ≤ al límite de la prueba, y la ROE ≤ al límite elegido;
     - se confirma que el PTT se suelta;
     - `confirmRx` debe dar RX confirmada en menos de 2 s tras soltar.
   - Si algo falla en un modo, se suelta el PTT, se confirma RX y se **paran los pasos de TX que quedan**.
   - Topes por modo: voz 5 s, CW 10 s y FT8/FT4 lo que diga `maxKeyedMs`. Se aplican además del TOT normal.
5. **Restauración.** Vuelve a la frecuencia y el modo de antes, y suelta el control.

### Parada
- El botón **Parar** del panel, o cerrar la sesión de administración, cancela el preflight. Se suelta el PTT, se confirma RX y el informe queda «cancelado».
- Si se cae la conexión con la radio o se reinicia el agente, se hace lo mismo y el informe queda «interrumpido».

### Informe
- Se guarda como `<estado>/preflight/<radioId>/<fecha>.json`. Se conservan los 20 más recientes por radio.
- **Contenido:**
  - versión del software, perfil y modelo, firmware;
  - fecha, frecuencia, límites, modos elegidos y las dos marcas del titular;
  - por cada paso: `ok`, `fallo`, `no aplicable` o `no admitido`, con los valores medidos y el motivo.
- No incluye claves, PIN ni datos de operadores.
- **Exportar:** el mismo JSON, o un Markdown legible, como descarga desde el panel.

### Validación y bloqueo
- **Validar.**
  - El botón **Validar** solo se activa en un informe completo sin fallos.
  - Al validar se guardan el informe, la fecha y una huella de la configuración de esa radio: perfil, puerto, audio, relé, bandas, recursos y `ratedPowerW`.
  - Validar es una decisión del titular, distinta de «pasó».
- **Bloqueo.**
  - Una radio sin validar, o cuya huella ya no coincide, **no se ofrece a operadores remotos**: el central la lista con `txReason`/estado «pendiente de preflight».
  - Los modos que no se probaron, o que quedaron «no admitido», no se ofrecen en remoto aunque la radio esté validada.
  - Cambiar la configuración de la radio invalida la validación, igual que hoy desactiva la TX.
- Se puede volver a pasar el preflight en cualquier momento. La validación anterior sigue vigente hasta que se valide otro informe o cambie la huella.

## Qué decidió el titular
- **Quién:** cada titular, sobre sus propias radios.
- **Qué:** RX y todos los modos de TX que vaya a ofrecer.
- **Dónde:** solo en local, con exportación.
- **Cómo:** por el camino de los operadores remotos (A).

## Decisiones mías (revisables)
- Límite de ROE por defecto 2,0, ajustable entre 1,5 y 3,0.
- Tono de voz de 1 kHz durante 3 s; CW `TEST` a 20 ppm; FT8/FT4 con el texto `TEST`.
- Se guardan 20 informes por radio.
- Un fallo de TX detiene el resto de pruebas de TX.
- Los modos no probados quedan bloqueados en remoto.

### Estaciones que ya funcionan (decidido por el titular: «Aviso, sin bloquear»)
- Al primer arranque de la versión nueva, cada radio ya configurada se marca `legacy`.
- Una radio `legacy` sigue ofreciéndose en remoto como hoy, con todos sus modos. El panel muestra el aviso «Sin preflight: pásalo cuando puedas».
- Deja de ser `legacy` en cuanto:
  - el titular valida un preflight suyo; o
  - cambia su configuración (la misma huella que anula una validación).
  Desde ahí se aplican las reglas normales de bloqueo.
- Las radios añadidas después de la actualización nunca son `legacy`: no se ofrecen en remoto hasta validarlas.

## Para quien lo construya
- El preflight no añade ningún camino de TX nuevo: si una orden no pasaría para un operador remoto con ese permiso, tampoco pasa para el preflight.
- Las pruebas usan una radio y un audio falsos. La primera prueba física la hace el titular, presente, con carga ficticia, en la FTX-1 a ≤10 W.
