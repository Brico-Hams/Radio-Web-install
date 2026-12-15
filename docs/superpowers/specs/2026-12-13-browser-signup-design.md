# Alta y acceso desde el navegador a la estación v2

Fecha: 2026-12-13. Estado: borrador para revisión del propietario.

## Por qué

Hoy la estación v2 solo se puede manejar desde la app RadiCodex, ya sea la de escritorio o la de Android. Si se abre la dirección de la estación en un navegador normal, sale el aviso «Falta el token…», que remite a un enlace `#token=` que la v2 nunca da. El propietario quiere que un operador pueda manejar la estación desde cualquier navegador, en un PC, una tableta o un móvil, sin instalar nada y además de los clientes de escritorio.

## Objetivos

- Desde la página de la estación (`https://<estación>:8788/`), un operador sin sesión puede **darse de alta con su enlace de invitación** y después **entrar** con ese mismo navegador.
- Se usa **el mismo protocolo v2** que el resto de clientes: invitación, número de 6 dígitos que confirma el administrador y reto firmado con ECDSA P-256. La estación no necesita rutas nuevas: usa las cuatro rutas públicas que ya existen (`enroll/start`, `enroll/status`, `session/challenge` y `session`).
- El navegador queda como un cliente más: aparece en la lista de clientes del operador, el administrador puede revocarlo y tiene los mismos permisos (escuchar, controlar, transmitir) que el operador.
- La consola actual (`remote.html` y `remote-ui.js`) no cambia por dentro. Recibe la sesión por la misma vía que ya usa Android (`window.radicodexSession`).

## Fuera de alcance

- Volver a los enlaces con `#token=` en la v2. Se descarta: el token queda en el historial, se filtra al compartir el enlace y no se puede revocar por cliente.
- Abrir la TX remota. La puerta de producción sigue cerrada y esto no la toca.
- Iniciar sesión con Google o Microsoft (OIDC), que va por separado.
- Instalar la página como PWA o acceder sin conexión.

## Riesgos que no se pueden aceptar

- Que la clave privada pueda salir del navegador, por ejemplo exportada, en `localStorage` o en un registro.
- Que el código de la invitación se envíe a la estación. Solo sirve para calcular el HMAC, igual que en los otros clientes.
- Que un fallo de alta o de acceso revele si una invitación o un cliente existen. Se mantiene la respuesta única «Solicitud rechazada».
- Que la página dé por hecho que la estación es auténtica sin comprobar `serverProof`.

## Enfoques considerados

| Enfoque | Ventajas | Inconvenientes | Decisión |
|---|---|---|---|
| **A. Alta directa en el navegador con WebCrypto** | Funciona en cualquier dispositivo, usa el mismo protocolo y se revoca por cliente | Con el certificado autofirmado el navegador muestra un aviso, y la confianza es menor que en la app, que fija el certificado | **Elegido por el propietario** |
| B. Solo a través del cliente de escritorio | No cambia nada de la seguridad | Exige tener RadiCodex instalado en ese PC | Descartado |
| C. Enlaces `#token=` en la v2 | Es trivial | El token es reutilizable, se filtra y no se puede revocar | Descartado |

## Diseño

### Pantallas, en la propia página de la consola

1. **Sin sesión y sin clave guardada:** una pantalla «Darme de alta», con un campo para pegar el enlace de invitación y otro para el nombre del dispositivo, por ejemplo «Portátil de casa», de 1 a 40 caracteres. Sustituye al aviso «Falta el token».
2. **Confirmación:** muestra el número de 6 dígitos y el texto «Comprueba que el administrador ve el mismo número». La página consulta el estado hasta que el administrador confirme, lo rechace o la invitación caduque. Los tiempos son los de `remote-auth.cjs`.
3. **Con clave guardada:** al abrir la página entra sola (pide el reto, lo firma y abre la sesión) y muestra la consola. Hay un botón «Olvidar este navegador», que borra la clave local. No revoca el cliente en la estación: eso lo hace el administrador.
4. **Errores:** mensajes fijos, traducidos a los cuatro idiomas (es, en-US, fr, de), sin datos internos.

### Criptografía en el navegador

- La clave se genera con `crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, false, ["sign", "verify"])`. Es **no exportable**.
- El `CryptoKeyPair` se guarda en **IndexedDB**, que conserva un `CryptoKey` no exportable, junto con `clientId`, `agentId` y `spki`. Nada de esto va a `localStorage` ni a la URL.
- La clave pública se exporta en formato `spki`. Para P-256 son 91 bytes sin comprimir, en base64url sin relleno, como exige el fixture `tests/fixtures/remote-auth-v2.json`.
- **Firmas:** WebCrypto devuelve `r||s` en 64 bytes (IEEE P1363), pero la estación espera DER de 8 a 72 bytes. La página convierte P1363 a DER con una función pequeña y probada.
- **HMAC:** `HMAC-SHA256` con WebCrypto. La clave son los 16 bytes del `code` de la invitación, que se descartan al terminar el alta.
- `serverProof` se comprueba **en tiempo constante**, comparando byte a byte sin salir antes de tiempo, **antes** de mostrar el número. Si no coincide, se cancela el alta.
- `proof`, el número, `enrollMessage`, `statusMessage` y `sessionMessage` se construyen exactamente como dice el fixture. Los tests vuelven a calcular los valores del fixture desde el código del navegador.

### Enlace de invitación

- Se acepta el formato actual: `radicodex-remote://pair?v=2&host=…&port=…#spki=…&agent=…&invite=…&code=…`. <!-- secrets-scan: allow format example, no real values -->
- `agent` y `spki` de la invitación entran en `enrollMessage`. Si el enlace es de otra estación, el HMAC no coincide y la estación responde «Solicitud rechazada». Ese mensaje cubre este caso y no hace falta ninguna ruta pública nueva que revele la identidad de la estación.
- `host` y `port` de la invitación no se usan para conectar: la página siempre habla con su propio origen.

### Sesión

- `POST /api/v2/session/challenge` y después `POST /api/v2/session` (`challenge`, `clientId`, `signature`), como los otros clientes. El token se pasa a la consola con `window.radicodexSession(token)`, solo en memoria.
- **Renovación:** antes de que caduque (`expiresInMs`), la página repite el reto y llama otra vez a `radicodexSession`, que ya sustituye el token en caliente.
- Si la estación responde «Solicitud rechazada» al entrar (cliente revocado u operador inactivo), la página lo explica y ofrece «Olvidar este navegador».

### Lado de la estación (cambios mínimos)

- Se sirve un nuevo archivo estático, `remote-signup.js`, con la misma CSP: `script-src 'self'`, sin código inline.
- La consola decide al arrancar:
  - con sesión de la app o del escritorio, sigue como hoy;
  - sin ella, carga el flujo de alta y acceso del navegador.
- El limitador de las rutas públicas (`publicLimiter`), los campos exactos (`V2_PUBLIC_FIELDS`) y las respuestas únicas se mantienen tal cual.

### Certificado

- En la LAN, el certificado autofirmado obliga a aceptar el aviso del navegador una vez.
- La página muestra la huella `spki` de la invitación para que el operador pueda compararla con la que ve el administrador.
- Para usarla fuera de casa, la documentación recomienda publicar la estación con un certificado real, mediante la publicación HTTPS del PR #40.
- **Limitación documentada:** a diferencia de la app, el navegador no puede fijar el certificado. Si el operador acepta el aviso en una red hostil, un intermediario podría ver la sesión. Aun así, no podría darse de alta sin el código de la invitación.

## Pruebas exigidas

- **Unidad, con Node y WebCrypto (`globalThis.crypto`):**
  - conversión P1363↔DER, incluidos `r` y `s` con el bit alto activo y con ceros a la izquierda;
  - reproducción de `proof`, `serverProof`, el número, `enrollMessage`, `statusMessage` y `sessionMessage` del fixture;
  - rechazo de un `serverProof` incorrecto;
  - una invitación de otra estación termina en «Solicitud rechazada» (prueba de integración).
- **Integración contra un central real de test:**
  - alta completa, con el administrador confirmando el número;
  - acceso;
  - renovación;
  - revocación, después de la cual el acceso da «Solicitud rechazada»;
  - un cliente revocado no puede reutilizar la clave.
- **DOM (`RADICODEX_DOM_BROWSER`, Edge):**
  - la página sin sesión muestra «Darme de alta», no «Falta el token»;
  - tras el alta, se ve la consola con el selector de radios.
- Seguridad:
  - la clave no es exportable: `exportKey("pkcs8")` falla;
  - el `code` no aparece en ninguna petición.

## Lo que queda a criterio de quien lo construya

- Cómo se organiza internamente `remote-signup.js`.
- El estilo visual, que debe seguir la consola actual.
- Cómo se espera la confirmación, siempre respetando los límites del limitador.

## Revisión

Toca autenticación, así que necesita una revisión de seguridad independiente antes de fusionar, como exige el plan del producto.
