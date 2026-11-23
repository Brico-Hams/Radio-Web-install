# Radios de RadioFoundry: fichas técnicas

Fichas radio a radio extraídas de la documentación de [RadioFoundry](https://github.com/RadioFoundry/RadioFoundry), commit `f28373b714a5c4d96f2c8c718edf10b18986afcb`. Datos en [radios.json](radios.json) y puntos abiertos en [GAPS.md](GAPS.md).

Nada de esto se ha probado en una radio de Brico-Hams salvo que se indique. Haz copia de seguridad antes de flashear y transmite solo en bandas autorizadas.

| Radio | Estado en RadioFoundry | SoC o MCU |
| --- | --- | --- |
| [Baofeng DM-32UV](dm32.md) | supported | Hongruan HR_C7000 (sold by Dahua as DH4570) |
| [Baofeng DM-1701](dm1701.md) | supported | STM32F405VGTx (LQFP100) |
| [Baofeng DM-1801 Pro](dm1801pro.md) | supported | HR_C7000 |
| [Radioddity DB25-D PRO](db25d.md) | supported | HR_C7000 |
| [TYT MD-380](md380.md) | supported | STM32F405VGT6 |
| [TYT MD-UV380](mduv380.md) | supported | STM32F405VG |
| [TYT MD-9600](md9600.md) | supported | STM32F405VGT6 |
| [Retevis RT10](rt10.md) | supported | HR_C7000 |
| [Anytone AT-D868UV / AT-D878UV / AT-D578UV](anytone.md) | in-development | GD32F303VET6 / GD32F303VGT6 (868, 878); GD32F303VKT6 then Artery AT32F435/437 after 2022-07-01 (578) |
| [Radioddity GD-88](gd88.md) | in-development | Two HR_C7000 (A and B), per hardware-gd88.md; radios.md: 'HR_C7000 class SoC (unverified)', no public source confirms two chips |

Estas fichas no incluyen datos para extraer el códec AMBE, procedimientos de la clave ALPU ni métodos para ampliar bandas.

Licencia de la fuente: MIT, Copyright (c) 2026 The RadioFoundry Authors ([licencia](LICENSE-RadioFoundry), [autores](AUTHORS-RadioFoundry), [colaboradores](CONTRIBUTORS-RadioFoundry)).
