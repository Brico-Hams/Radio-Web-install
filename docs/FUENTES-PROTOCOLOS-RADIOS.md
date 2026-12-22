# Fuentes técnicas: CAT, menús y firmware para RadiCodex
Revisión: 2026-12-20. Referencias de fabricante, código abierto y comunidad; una referencia disponible no equivale a compatibilidad física verificada.

## Ferrite / Radtel RT-950 Pro
- https://ferritefw.dev/
- https://github.com/FerriteFW
- https://ferritefw.dev/manual/
- https://ferritefw.dev/dev/
- https://ferritefw.dev/dev/link-protocol/
- https://ferritefw.dev/dev/codeplug/
- https://ferritefw.dev/dev/building/
- https://ferritefw.dev/dev/update-file/
- https://ferritefw.dev/dev/terminal-pages/
- https://ferritefw.dev/dev/flash-map.html
- https://ferritefw.dev/download/
Licencia publicada: PolyForm Noncommercial. Revisar antes de reutilizar código; no asumir MIT/GPL.

## RadioFoundry (DMR y multimodo)
- https://radiofoundry.org/
- https://radiofoundry.org/es/docs/
- https://radiofoundry.org/es/docs/spec/
- https://radiofoundry.org/es/docs/spec/debuglink
- https://radiofoundry.org/docs/dev/debug-link
- https://radiofoundry.org/docs/spec/cps-protocol
- https://radiofoundry.org/docs/spec/cps-fast
- https://radiofoundry.org/docs/dev/cps-and-codeplug
- https://radiofoundry.org/docs/dev/codeplug-editor
- https://radiofoundry.org/docs/spec/radios
- https://radiofoundry.org/docs/dev/testing
- https://github.com/RadioFoundry
- https://github.com/RadioFoundry/RadioFoundry

## Xiegu G90/G90S, G106/G106C, X5105, X6100, X6200
- https://xiegu.eu/downloads/
- https://www.radioddity.com/pages/xiegu-download
- https://xiegu.eu/wp-content/uploads/sites/4/2023/08/XIEGU-RADIO-CI-V-REFERENCE.pdf
- https://xiegu.eu/wp-content/uploads/sites/4/2024/01/The_Xiegu_G106_and_Fldigi_by_HA3MGA.pdf
- https://sourceforge.net/projects/fldigi/files/xmls/xiegu/
- https://github.com/Hamlib/Hamlib/blob/master/rigs/icom/xiegu.c
- https://github.com/cjlawson02/xiegu-g90-research/blob/main/docs/protocol/civ.md
- https://github.com/OpenHamradioFirmware/G90Tools
- https://github.com/DaleFarnsworth/g90updatefw
- https://github.com/Guru-RF/OpenX6X00 — firmware alternativo X6100/X6200, estudiar API y controles nativos; no asumir que funcionan con firmware OEM.
- https://github.com/TheMurusTeam/x6100_gui
- https://xiegu.eu/2026/10/30/x6100-link-a-new-chapter-for-your-xiegu-x6100/
No extrapolar un menú genérico CI-V de Icom. Las herramientas de flasheo no son drivers CAT.

## Kenwood TH-D7A/E, D7G, TH-D74A/E, TH-D75A/E
- https://hamlib.sourceforge.net/sup-info/4.6/rigmatrix.html
- https://github.com/Hamlib/Hamlib/wiki/Supported-Radios
- https://github.com/Hamlib/Hamlib
- https://www.kenwood.com/i/products/info/amateur/software_download.html
- https://www.kenwood.com/i/products/info/amateur/thd7a_7e_soft.html (MCP-D7)
- https://www.kenwood.com/i/products/info/amateur/thd7a_7e_g_soft.html (MCP-D7G)
- https://www.radio-active.net.au/web/ham/d7.html (protocolo comunitario TH-D7)
- https://sources.debian.org/src/hamlib/1.2.15.1-1/kenwood/thd7.c (implementación histórica; contrastar con versión instalada)
- https://www.kenwood.com/i/products/info/amateur/mcpd74_e.html (MCP-D74)
- https://kd8rtt.com/2020/03/15/remote-display-over-usb-for-kenwood-th-d74/
- https://github.com/cspencer49519/OpenD74 (firmware alternativo, no implica soporte de TH-D75)
- https://www.kenwood.com/i/products/info/amateur/mcpd75_e.html (MCP-D75)
- https://github.com/Hamlib/Hamlib/commit/07d6a7ff71837beebe31e73232ad9b6675889bdc (backend TH-D75)
- https://chirpmyradio.com/issues/11122
TH-D7A: Hamlib 2017, puerto PC serie, 9600 8N1, adaptador adecuado PG-4W. TH-D74: Hamlib 2042, USB virtual COM, 9600 8N1 según matriz. Perfiles beta en el catálogo, inicialmente RX con PTT/TX no ofrecidos en la matriz; no habilitar permisos de TX en el administrador hasta validación. D7G/E y variaciones regionales requieren prueba individual. Menús y codeplug: no confundir MCP con CAT documentado.

## Yaesu FT-817/818/857/897 (CAT legado)
- https://www.yaesu.com/Files/4CB893D7-1018-01AF-FA97E9E9AD48B50C/FT-817_Spanish.pdf#page=78
- https://www.yaesu.com/Files/4CB893D7-1018-01AF-FA97E9E9AD48B50C/FT-818ND_OM_ENG_E13772004_2003u-ES-1.pdf#page=67
- https://www.yaesu.com/Files/4CB893D7-1018-01AF-FA97E9E9AD48B50C/FT-857D_OM_ENG_EH007M108.pdf#page=118
- https://www.yaesu.com/Files/4CB893D7-1018-01AF-FA97E9E9AD48B50C/FT-897_OpMan.pdf#page=64
- https://support.hamradiodeluxe.com/support/solutions/articles/51000098886-yaesu-ft-8x7-cat-cmd-removal
- https://github.com/Hamlib/Hamlib/wiki/Radio-Specific-Notes
No habilitar escritura directa de EEPROM ni menús por esta vía.

## FlexRadio (API nativa)
- https://www.flexradio.com/api/developer-program/
- https://www.flexradio.com/software/smartsdr-v4-x-api-flexlib/
- https://github.com/flexradio/smartsdr-api-docs/wiki
- https://github.com/flexradio/waveform-sdk
- https://www.flexradio.com/category/software/api/

## Hermes-Lite 2 (protocolo SDR nativo)
- https://github.com/softerhardware/Hermes-Lite2
- https://github.com/softerhardware/Hermes-Lite2/wiki/Protocol
- https://github.com/softerhardware/Hermes-Lite2/blob/master/software/hermeslite/hermeslite.py
- https://github.com/g0orx/pihpsdr
- https://github.com/jancona/hpsdr
- https://github.com/f4exb/sdrangel/issues/2050

## Quansheng UV-K5 / UV-K1
- https://github.com/armel/uv-k5-firmware-custom
- https://github.com/armel/uv-k1-k5v3-firmware-custom
- https://github.com/armel/uv-k1-k5v3-firmware-custom/wiki
- https://github.com/armel/uv-k1-k5v3-firmware-custom/pull/263
- https://github.com/sugarfree90/uv-k1-k5v3-firmware-CAT
- https://github.com/mtrowbri/uv-k1-k5v3-firmware-CAT
Los forks CAT son referencias comunitarias, no firmware OEM ni garantía de compatibilidad. Comprobar MCU, versión y persistencia de ajustes antes de habilitar setters.
