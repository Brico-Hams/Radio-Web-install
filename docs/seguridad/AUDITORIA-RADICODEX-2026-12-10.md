# Auditoría técnica de RadiCodex

Fecha de revisión 10 de diciembre de 2026. La revisión manual se centró en el panel del agente, el cliente, el emparejamiento, el acceso federado y los límites HTTP. Las comprobaciones automatizadas abarcan los archivos que verifica `npm run check` y los árboles de dependencias de los dos paquetes Node del proyecto.

| Área | Hallazgo | Corrección |
| --- | --- | --- |
| Origen del panel | Las escrituras desde `localhost` y `127.0.0.1` podían usar el otro origen local en la misma instancia. | El origen de cada escritura debe coincidir con su propio encabezado Host. Se conserva la comprobación de sesión y CSRF. |
| Confirmación de alta | La prueba criptográfica comparaba el tamaño de las cadenas antes de convertirlas a bytes. | La comparación usa la longitud real de los búferes y rechaza una prueba inválida con el tipo de error previsto. |
| Cliente local | La conversión a texto de cada fragmento HTTP podía alterar UTF-8 dividido entre fragmentos. Los cuerpos JSON escalares podían llegar a los manejadores. | Se limita el tamaño en bytes, se decodifica una sola vez y se exige un objeto JSON. |
| Inicio federado | El estado de una devolución dejaba de contar para el límite de flujos mientras todavía se canjeaba el código. | El estado se marca como consumido antes del primer acceso de red y sigue ocupando su plaza hasta que finaliza el canje. Antes de abrir sesión o vincular una cuenta, se comprueba que el flujo sigue registrado. |

El cliente TLS usa certificados autofirmados con una huella SPKI fijada durante el emparejamiento. La decisión de confianza se toma antes de enviar peticiones e incluye la vigencia del certificado. En una revisión estática, la conexión inicial con `rejectUnauthorized: false` se evalúa junto con esa verificación obligatoria.

## Dependencias

`npm audit` no encontró avisos en el paquete raíz. En la consola Vite encontró avisos en dependencias de desarrollo de `cross-spawn`, `minimatch` y `tar`. Se actualizaron el fichero de bloqueo y la resolución de `tar` bajo `@capacitor/cli` a 8.1.7. El escaneo posterior registró cero avisos. El cambio de versión mayor de `tar` requiere verificar las operaciones nativas de Capacitor en los SDK de destino.

## Resultados reproducidos

- La consola web compiló con TypeScript y Vite. Pasaron 180 pruebas en 26 archivos.
- Pasaron las 32 pruebas del panel administrativo. El reintento dirigido tras el ajuste final del contrato JSON y OpenID Connect pasó sus dos pruebas.
- `npm run check` y las 13 pruebas del detector de secretos pasaron durante la revisión inicial.

## Ejecutar SonarQube

1. Crea un proyecto con clave `radicodex` en la instancia SonarQube Server. Genera un token de análisis y configúralo como variable de entorno `SONAR_TOKEN` en el equipo o la CI.
2. Configura `SONAR_HOST_URL` con la URL de la instancia e instala SonarScanner CLI.
3. En la raíz del repositorio ejecuta `sonar-scanner`. El archivo `sonar-project.properties` separa fuentes y pruebas, y excluye código de terceros, dependencias instaladas y salidas de compilación.
4. Revisa el resultado y los puntos de seguridad en SonarQube. Para añadir cobertura JS/TS, genera primero un informe LCOV en el entorno de pruebas e indica su ruta con `sonar.javascript.lcov.reportPaths`.

El escáner y la instancia no estaban disponibles en el entorno de esta revisión. La configuración quedó preparada, con el análisis y el informe de SonarQube pendientes. La cobertura de Kotlin y C/C++ depende de los analizadores y del contexto de compilación disponibles en la instancia.

[SonarScanner CLI](https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/scanners/sonarscanner)
