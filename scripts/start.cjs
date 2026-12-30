// Editors built on Electron can leave the terminal in Node-only mode.
delete process.env.ELECTRON_RUN_AS_NODE;
require("electron/cli.js");
