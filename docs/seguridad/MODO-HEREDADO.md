# Modo heredado y su TX (SEG-06)

Estado: **propuesta, a decidir por el titular del proyecto**. No cambia el comportamiento actual.

## Situación

`accessMode` vale `legacy` mientras no se activa el modo v2. En ese modo hay un token único del propietario, enlaces de invitado, y:

- `--listen 0.0.0.0` escucha en todas las interfaces de red;
- `txEnabled` o `--allow-tx` abren la TX con una sola condición, sin permisos por operador, banda ni potencia;
- `--no-tls` manda el token sin cifrar y solo imprime un aviso.

El modo v2 cubre esos tres puntos: una sola interfaz, TLS con clave fijada, permisos por operador y TX que solo abre el titular en el PC.

## Propuesta

1. **Instalaciones nuevas:** v2 por defecto.
2. **Instalaciones existentes:** el modo heredado sigue, con un aviso al arrancar que enlaza a la activación de v2.
3. **TX:** `txEnabled` y `--allow-tx` solo valdrían escuchando en `127.0.0.1`. Fuera de ahí, transmitir exigiría v2.
4. **`--no-tls`:** solo en `127.0.0.1`.
5. Retirar el modo heredado cuando v2 lleve dos versiones publicadas sin fallos graves.

## Qué se rompe

Quien transmite hoy por la LAN con el modo heredado tendría que activar v2 y dar de alta otra vez sus clientes. Por eso no se aplica sin decisión expresa.
