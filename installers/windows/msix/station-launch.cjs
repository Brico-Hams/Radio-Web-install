"use strict";
// MSIX entry of RadiCodex Station (runtime\node.exe runs this file, also at sign-in through the startup task).
// Same as `remote-station.cjs --headless`: the console shows the setup PIN and address, then the station links.
require("./app/remote-station.cjs").runHeadless(["--headless"]).catch(error => { console.error(error.message); process.exit(1); });
