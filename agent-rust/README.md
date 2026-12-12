# Piloto CAT de RadiCodex en Rust

El binario traduce las consultas de la consola existente a un servidor rigctld. La estación Node conserva el emparejamiento, las sesiones y la selección de radio. El puente admite lectura de frecuencia, modo y ancho de banda, PTT, VFO, split y nivel de señal cuando el backend responde.

## Prueba local

1. Arranca un rigctld de prueba o el de Hamlib para el modelo y puerto serie correspondientes al QMX+. También puedes usar un rigctld ya configurado en la LAN privada.
2. Desde la raíz del repositorio ejecuta `cargo run --manifest-path agent-rust/Cargo.toml -- 4534 127.0.0.1:4532`. El primer puerto pertenece al puente. El destino del ejemplo pertenece a rigctld.
3. En **Administración → Radios**, configura **LAN / puente rigctld**, con dirección `127.0.0.1` y puerto `4534`. Guarda y reinicia el agente de pruebas. Abre esa radio en la consola.
4. Comprueba frecuencia y modo. Para volver a la configuración anterior, restaura la dirección y el puerto de la radio que usaba el agente Node.

El binario escucha solo en loopback y acepta un destino IPv4 privado o loopback. Las escrituras CAT, las órdenes de PTT y CAT sin procesar se rechazan. El audio, el espectro y la autenticación permanecen a cargo del sistema actual.

Prueba automatizada local con `cargo test --manifest-path agent-rust/Cargo.toml --offline --locked`. La prueba usa un rigctld emulado por TCP y comprueba qué comandos llegan al backend.
