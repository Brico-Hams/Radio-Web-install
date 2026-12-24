# Copias, recuperación y actualización de la estación remota

Todo se hace en el PC de la estación. Los datos están en `~/.radicodex` o en la carpeta indicada con `--config-dir`.

## Perdí un teléfono o un PC con acceso

En la administración, anula ese **cliente**: su sesión se corta en el momento. Anular al **operador** corta todos sus clientes. Una copia antigua no devuelve el acceso a un cliente anulado.

## Hacer una copia

En la administración, crea la copia y elige una contraseña. No contiene el PIN ni la clave de la estación, y sin la contraseña no se puede recuperar.

## Restaurar

1. Para el agente.
2. `node remote-agent.cjs --restore-access COPIA` (pide la contraseña).
3. Arranca el agente y confirma uno a uno los clientes, que quedan suspendidos.
4. Vuelve a activar la TX en cada radio: siempre queda apagada.

Si la restauración se interrumpe, el agente no arranca. Repite el paso 2.

En **otro PC** se crea una clave nueva y todos los clientes tienen que darse de alta otra vez.

## Renovar la clave de la estación

Hazlo si alguien ha podido copiar los archivos del PC:

1. Para el agente.
2. `node remote-agent.cjs --new-identity`
3. Arranca el agente, quita la estación en cada cliente y dalo de alta con una invitación nueva.

El archivo antiguo queda al lado, terminado en `.disabled`. Bórralo cuando todo funcione.

## Olvidé el PIN de administración

Para el agente, aparta `remote-admin.json` y arráncalo de nuevo: pedirá crear un PIN con el código de un solo uso que aparece en la consola. Operadores y clientes se conservan.

## Actualizar

Haz una copia, instala la versión nueva encima y arranca. Comprueba antes la descarga como indica [DEPLOYMENT.md](DEPLOYMENT.md#verificar-la-descarga). No abras una configuración ya actualizada con una versión anterior.

## Límite conocido

En Windows, un corte de luz justo al guardar puede perder el último cambio. El archivo anterior queda entero.
