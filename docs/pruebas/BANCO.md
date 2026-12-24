# Pruebas de banco sin RF

Nada de esta lista transmite. Las pruebas con RF están en [RF.md](RF.md).

## Con simuladores, sin radio

```sh
npm test
npm run check
```

Cubre permisos, control único por radio, turnos y reservas, corte del PTT al perder latido o enlace, grupos de recursos, copias y restauración.

## Con la radio conectada, TX apagada en la administración

1. La radio aparece como `rx` y su frecuencia y modo coinciden con la pantalla.
2. Cambiar la frecuencia en la radio se ve en la consola, y al revés.
3. El audio se oye y el S-metro se mueve.
4. Pulsar el PTT de la consola se rechaza con un motivo.
5. Desconectar el USB lleva la radio a `offline`; al volver a conectarlo se recupera.
6. Con dos clientes: el segundo no puede tomar el control, pide turno y lo recibe cuando el primero lo suelta.
7. Cerrar el agente no deja procesos `rigctld` ni puertos abiertos.

## Android, en un teléfono real

1. Alta con el QR; la app pide la cámara solo al escanear.
2. Con la consola abierta aparece la notificación. Con la pantalla apagada se sigue oyendo.
3. **Desconectar** cierra la consola y suelta el control.
4. Quitar la Wi-Fi: llega el aviso de pérdida. Al volver la red, el PTT sigue suelto.

Anota radio, versión y resultado en [PRUEBAS-CAT-MULTIRADIO.md](../PRUEBAS-CAT-MULTIRADIO.md). Lo que no se ha probado se deja como no probado.
