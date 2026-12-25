# Entrar en el panel con Google, Microsoft o SAML

Esta guía explica cómo registrar la estación en Google o Microsoft y entrar en el panel de administración con tu cuenta. Puedes activar varios proveedores a la vez. Los operadores de radio no la necesitan: siguen entrando con su dispositivo dado de alta.

## Direcciones que vas a necesitar

Los ejemplos usan el puerto `8789`, el habitual. Si tu panel usa otro, copia las direcciones que muestra en **Ajustes → Entrar con Google, Microsoft o SAML**.

| Para qué | Dirección |
| --- | --- |
| Abrir el panel | `http://localhost:8789/` |
| Registrar la aplicación en Google | <https://console.cloud.google.com/auth/overview> |
| Registrar la aplicación en Microsoft | <https://entra.microsoft.com/> |
| URI de retorno para Microsoft | `http://localhost:8789/api/admin/oidc/callback` |
| URL de respuesta (ACS) para SAML | `http://localhost:8789/api/admin/saml/acs` |
| ID de entidad para SAML | `http://localhost:8789/saml` |

Abre siempre el panel con `localhost` y en el mismo PC de la estación. Con `127.0.0.1` el acceso con cuentas externas no funciona.

## Antes de empezar

1. Abre `http://localhost:8789/` y entra con el PIN.

No hace falta crear antes el administrador: se crea al vincular la cuenta. Si ya tienes uno en **Ajustes → Usuarios**, puedes vincularla a ese mismo.

La cuenta de Google o Microsoft se vincula a ese administrador y tiene sus mismos permisos.

## Google

1. Abre <https://console.cloud.google.com/auth/overview> con tu cuenta y elige o crea un proyecto.
2. La primera vez, pulsa **Get started**. Escribe un nombre para la aplicación, por ejemplo `RadiCodex`, y elige tu correo de asistencia.
3. En **Audience** elige **External**. Escribe tu correo de contacto, acepta la política de datos y pulsa **Create**.
4. Abre <https://console.cloud.google.com/auth/clients> y pulsa **Create client**.
5. En el tipo de aplicación elige **Desktop app**, ponle un nombre y pulsa **Create**. Google no pide ninguna URI de retorno para este tipo.
6. Copia el **Client ID** y el **Client secret** antes de cerrar la ventana. Google solo muestra el secreto completo en ese momento.
7. En el panel, abre **Ajustes → Entrar con Google, Microsoft o SAML → Google (OAuth 2.0)**. Pega los dos datos y pulsa **Guardar Google**.
8. Sigue con [Vincular la cuenta y probar](#vincular-la-cuenta-y-probar).

RadiCodex solo pide a Google los permisos `openid` y `email`. El correo sirve para mostrar en **Usuarios** qué cuenta está vinculada. Según Google, con esos permisos no hace falta añadir usuarios de prueba. Si aun así bloquea tu cuenta, añádela en <https://console.cloud.google.com/auth/audience>, en **Test users → Add users**.

Google borra los clientes que pasan seis meses sin usarse. Si te ocurre, crea otro y guárdalo en el panel: los vínculos se conservan.

Referencias: [Crear y gestionar clientes](https://support.google.com/cloud/answer/15549257) · [Configurar el consentimiento](https://developers.google.com/workspace/guides/configure-oauth-consent)

## Microsoft

Sirve para cuentas personales, como Outlook.com o Hotmail. Para cuentas de empresa o de club usa [SAML 2.0](#saml-20).

Microsoft exige que la aplicación esté dentro de un directorio de Entra. Si tu cuenta personal no tiene ninguno, antes hay que crear una cuenta gratuita de Azure en <https://azure.microsoft.com/free/>. Ese registro suele pedir un teléfono y una tarjeta. Si no quieres darlos, usa Google.

1. Abre <https://entra.microsoft.com/> y entra con tu cuenta.
2. Ve a **Entra ID → Registros de aplicaciones** y pulsa **Nuevo registro**.
3. Escribe un nombre, por ejemplo `RadiCodex`. En los tipos de cuenta elige **Solo cuentas personales**.
4. Deja vacía la URI de redirección y pulsa **Registrar**.
5. En la página **Información general**, copia el **Id. de aplicación (cliente)**.
6. Abre **Autenticación**, pulsa **Agregar URI de redirección** y elige **Aplicaciones móviles y de escritorio**.
7. En la URI personalizada pega `http://localhost:8789/api/admin/oidc/callback` y pulsa **Configurar**. No elijas **Web**: ese tipo exige un secreto que RadiCodex no usa.
8. En el panel, abre **Ajustes → Entrar con Google, Microsoft o SAML → Microsoft (OAuth 2.0)**. Pega el ID y pulsa **Guardar Microsoft**. No hace falta crear ningún secreto.
9. Sigue con [Vincular la cuenta y probar](#vincular-la-cuenta-y-probar).

Referencias: [Registrar una aplicación](https://learn.microsoft.com/entra/identity-platform/quickstart-register-app) · [Agregar una URI de redirección](https://learn.microsoft.com/entra/identity-platform/how-to-add-redirect-uri)

## Vincular la cuenta y probar

1. En el panel, con la sesión abierta con el PIN, baja a **2. Vincula la cuenta** y escribe un nombre para el administrador, por ejemplo tu indicativo en minúsculas (`ea5xyz`). Si dejas la casilla vacía, se llama `propietario`.
2. Pulsa **Vincular Google** o **Vincular Microsoft** y elige tu cuenta. Tienes cinco minutos.
3. Al volver, el panel muestra **Identidad federada vinculada.**
4. Pulsa **Salir** y después **Entrar con Google** o **Entrar con Microsoft**. Debes volver al panel con la sesión abierta.

El botón **Entrar con Google** o **Entrar con Microsoft** aparece en la entrada cuando ya hay una cuenta vinculada.

Repite estos pasos con cada proveedor. Una cuenta que no esté vinculada no puede entrar. Para retirar el acceso a una persona, entra con el PIN y revoca su administrador local.

## Ver y gestionar los usuarios

En **Ajustes → Usuarios** ves cada administrador, su estado, su último acceso y las cuentas de Google, Microsoft o SAML que tiene vinculadas.

- **Desvincular** impide entrar con esa cuenta externa. El administrador sigue existiendo.
- **Revocar** impide entrar de cualquier forma. **Reactivar** devuelve el acceso con las mismas cuentas y contraseña.
- **Vincular otra cuenta** añade una cuenta de otro proveedor al mismo administrador.

Desvincular o revocar cierra las sesiones abiertas de ese administrador. Solo el PIN permite hacer estos cambios: quien entra con su cuenta ve únicamente las suyas. Los operadores de radio se gestionan aparte, en **Operadores**.

## SAML 2.0

Para cuentas de empresa o de club, como Microsoft Entra, Okta o Keycloak. Google Workspace no acepta por SAML una dirección `http://localhost`: para esas cuentas usa Google.

1. En tu proveedor, crea una aplicación SAML con la URL de respuesta `http://localhost:8789/api/admin/saml/acs` y el ID de entidad `http://localhost:8789/saml`. El proveedor tiene que admitir una URL de respuesta `http://localhost`.
2. Haz que firme la aserción (no solo la respuesta) con RSA y SHA-256, sin cifrarla.
3. Como identificador de usuario (NameID) elige uno que no cambie ni se reutilice. Los identificadores temporales (`transient`) se rechazan.
4. En el panel, abre **SAML 2.0 (cuentas de empresa o club)**. Pega la **URL de inicio de sesión**, el **ID de entidad del proveedor** y el **certificado de firma**, y pulsa **Guardar SAML**. El panel muestra la huella SHA-256 y la caducidad del certificado para que las compares.
5. Vincula la cuenta como en el apartado anterior, con **Vincular SAML**.

Si cambias el ID de entidad del proveedor SAML o el ID de aplicación de Microsoft, o quitas un proveedor, se borran sus vínculos y hay que volver a crearlos. Al renovar el certificado se conservan.

## Si algo falla

| Qué ves | Qué hacer |
| --- | --- |
| Google muestra `redirect_uri_mismatch` | El cliente no es de tipo **Desktop app**. Crea otro de ese tipo y guárdalo en el panel. |
| Microsoft muestra `AADSTS50011` o avisa de que la URI de redirección no es válida | Compara la URI registrada con la del panel, letra por letra, y comprueba que está en **Aplicaciones móviles y de escritorio**. |
| Microsoft dice que la aplicación no admite cuentas personales | Regístrala de nuevo con **Solo cuentas personales**. |
| El panel dice **No se pudo completar el acceso federado.** | La página explica la causa debajo. Si dice que la cuenta no está vinculada, entra con el PIN y sigue [Vincular la cuenta y probar](#vincular-la-cuenta-y-probar). |
| El panel pide abrir `localhost` | Abre `http://localhost:8789/` en lugar de `127.0.0.1`. |
| No aparece **2. Vincula la cuenta** o falta un botón | Entra con el PIN y guarda antes ese proveedor. |
| Has perdido el secreto de Google | En el cliente, pulsa **Add Secret**, guarda el nuevo en el panel y borra el antiguo en Google. |

No envíes el secreto de Google por correo ni por chat. El panel lo guarda cifrado y no lo vuelve a mostrar.
