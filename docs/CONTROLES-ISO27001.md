# Controles técnicos de ISO/IEC 27001

Revisión del 26 de diciembre de 2026 de RadiCodex 0.13.1 y Android 1.8.2 frente a los controles técnicos del Anexo A de ISO/IEC 27001:2022.

**Un programa no se certifica en ISO/IEC 27001.** Se certifica la organización, con su análisis de riesgos, sus políticas y sus auditorías. Aquí consta qué controles aporta el programa y cuáles faltan. Es una revisión interna del código, no una auditoría independiente.

| Control | Estado | Qué hace y qué falta | Evidencia |
| --- | --- | --- | --- |
| A.5.15, A.8.3 Control de acceso | Cumple | Se deniega por defecto; permisos por operador, estación y radio en cada petición. | `remote-access.cjs`, `remote-central.cjs` |
| A.5.16 Identidades | Parcial | Identificadores únicos. Los administradores del panel comparten el cliente de radio incluido; el registro indica quién abrió la consola. | `remote-admin.cjs` |
| A.5.17 Información de autenticación | Parcial | PIN y contraseñas con scrypt. Una contraseña de administrador local no se puede cambiar: hay que revocar la cuenta y crear otra. | `remote-admin.cjs` |
| A.5.18, A.8.2 Permisos y privilegios | Cumple | La revocación es inmediata y cierra las consolas. Cuentas, proveedores, programas y cluster DX solo los cambia el titular. | `tests/remote-central-admin.test.cjs` |
| A.5.21 Cadena de suministro | Parcial | Acciones de GitHub fijadas por hash y dependencias npm bloqueadas. Gradle y las herramientas de F-Droid no verifican el hash de cada dependencia. | `.github/workflows/` |
| A.5.34 Datos personales | Parcial | Sin telemetría y registros sin secretos. Revocar a un operador conserva su nombre e indicativo; el borrado es manual. | `remote-access.cjs` |
| A.8.5 Autenticación segura | Cumple | Retos firmados de un solo uso, sesiones cortas, bloqueo por fallos, OIDC con PKCE y SAML firmado. | `remote-auth.cjs`, `remote-federation.cjs` |
| A.8.8 Vulnerabilidades | Cumple | Dependabot y auditoría semanal. `npm audit` del 26-12-2026: 0 avisos en el programa y en la consola. | `.github/dependabot.yml`, `dependency-audit.yml` |
| A.8.9 Configuración | Cumple | Validación estricta. Cambiar la conexión de una radio apaga su TX. | `remote-central.cjs` |
| A.8.10 Borrado | Parcial | La auditoría de accesos caduca a los 12 meses. Los registros del panel se conservan hasta que el titular los borra. | `remote-access.cjs` |
| A.8.12 Fuga de datos | Cumple | Errores sin valores internos y búsqueda de credenciales en el repositorio. | `scripts/check-secrets.cjs` |
| A.8.13 Copias | Parcial | Copia cifrada con AES-256-GCM. No incluye los libros de contactos, y el panel lo avisa. | `remote-access-backup.cjs` |
| A.8.15 Registro | Cumple | Quién, qué, sobre quién y con qué resultado, en UTC. | `tests/remote-central-admin.test.cjs` |
| A.8.19 Instalación de programas | Parcial | Actualizaciones firmadas. En Linux y macOS, la actualización automática no renueva Node.js: hay que reinstalar el paquete. | `ota-updater.cjs` |
| A.8.20 a A.8.22 Redes | Cumple | El panel solo escucha en el propio equipo. TLS con huella fijada en modo multioperador. El modo antiguo sigue siendo el predeterminado. | `MODO-HEREDADO.md` |
| A.8.24 Criptografía | Cumple | TLS, P-256, AES-256-GCM y scrypt. En Android, tres credenciales de conexiones antiguas quedan en el almacén privado de la app sin cifrado añadido. | `remote-tls.cjs` |
| A.8.25 a A.8.29 Desarrollo | Cumple | Pruebas automáticas antes de publicar. Las claves de firma no están disponibles durante las pruebas. | `release-installers.yml`, `android.yml` |
| A.8.31, A.8.32 Entornos y cambios | Parcial | Todo cambio queda en Git. La publicación no exige la aprobación de una segunda persona. | GitHub |

## Corregido en esta revisión

- El cluster DX podía apuntar a este mismo equipo y escribir en el control de la radio. Ahora se rechaza, y solo el titular lo configura.
- El amplificador podía quedar en OPERATE con otra banda al usar SPLIT o SAT.
- Tras una reconexión podía juzgarse la emisión con el VFO A antes de leer el SPLIT.
- El registro no decía a quién afectaba un cambio de permisos.
- Las consolas abiertas seguían vivas tras revocar o salir.
- La clave que firma las actualizaciones estaba disponible en propuestas de cambio, y la de Android durante las pruebas.
- El navegador compartido conservaba el indicativo del operador anterior en los mensajes digitales.
- No había vigilancia automática de vulnerabilidades.

## Pendiente

| Riesgo | Nivel | Mientras tanto |
| --- | --- | --- |
| Los administradores comparten el cliente de radio incluido en el panel | Medio | Da a cada operador su propio acceso |
| Node.js no se renueva solo en Linux y macOS | Medio | Reinstala el paquete con cada versión |
| Gradle y las herramientas de F-Droid no verifican el hash de cada dependencia | Medio | Versiones principales fijadas y claves fuera de las pruebas |
| Las firmas se hacen en la misma máquina de GitHub que ejecutó las pruebas | Medio | Dependencias bloqueadas y claves entregadas solo al paso de firma |
| No se puede cambiar la contraseña de un administrador local | Bajo | Revoca la cuenta y crea otra |
| Borrado de datos de un operador | Bajo | Borra a mano su carpeta de `operator-logs` |
| Dos direcciones pueden agotar las conexiones del relé | Bajo | La LAN no se ve afectada |
| Credenciales antiguas de Android sin cifrado añadido | Bajo | Usa el acceso multioperador, que guarda su clave en el almacén seguro |
| El APK de depuración se publica junto a los instaladores | Bajo | Instala solo `RadiCodex-X.Y.Z.apk` |

## A cargo de la organización

Análisis de riesgos, declaración de aplicabilidad, políticas, formación, proveedores, copias fuera del equipo, revisión de registros, hora del sistema, respuesta a incidentes y auditorías.
