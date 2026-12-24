# Solución de problemas de la estación remota

| Qué ves | Causa probable | Qué hacer |
| --- | --- | --- |
| «Sin conexión» en todos los clientes | El agente está parado o cambió la IP del PC | Arranca el agente. En el cliente, usa **Cambiar dirección**; no hace falta otra alta |
| Funciona en casa pero no fuera | No hay relé, o el cliente es un navegador | Configura el [relé](REMOTE_STATION.md#desplegar-el-relé-propio-en-un-vps). Fuera de casa solo entran el escritorio y Android |
| «Este equipo ha sido retirado por el titular» | El cliente se anuló | Pide una invitación nueva |
| Radio `offline` | Puerto ocupado, cable suelto o radio apagada | Cierra otros programas que usen ese puerto (WSJT-X, software del fabricante) y revisa la velocidad |
| Radio `blocked` | No se pudo confirmar que el PTT se soltó | Mira la radio. Si está recibiendo, pulsa **Desbloquear** en la administración |
| No puedo tomar el control | Otro operador lo tiene, hay una reserva o no es tu turno | Mira **Estación y turnos** y pide turno |
| No deja transmitir | TX apagada, falta permiso, banda o potencia, o preflight pendiente | Lee el motivo que aparece junto al PTT |
| No se oye nada | Entrada de audio sin elegir o permiso de escucha ausente | Elige la entrada en la estación y pulsa **Audio** en la consola |
| Android no muestra la notificación | Permiso de notificaciones denegado | Actívalo en los ajustes de Android; sin él, la app deja de escuchar al salir |
| `radicodex.local` no responde | mDNS apagado o bloqueado por la red | Ver [MULTIOPERADOR.md](MULTIOPERADOR.md#encontrar-la-estación-sin-saber-su-ip) o usa la IP |
| El agente dice que hay otro en marcha | Quedó abierto otro proceso con la misma carpeta | Ciérralo. Si ya no existe, el bloqueo se retira solo al arrancar |

Para pedir ayuda, exporta el [diagnóstico](DIAGNOSTICS.md): no incluye claves, PIN ni enlaces de alta. No envíes capturas de una invitación.
