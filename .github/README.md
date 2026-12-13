# GIMP browser editor

**Current startup blocker:** repeated fresh browser launches ended in a native GIMP segmentation fault before tools became ready. Earlier photo editing, XCF save/reopen and reload-persistence tests passed, but startup is not reliable. This remains experimental and is not ready for routine use.

Independent GIMP interface with official personal Copilot tools. The experimental client-side runtime candidate is published at https://bgrubbs1.github.io/gimp/native/. Its full interface, public JPEG import and native pointer controls were verified in a browser. Official personal Copilot photo import, window vision, layer editing and XCF save/change/reopen and full-browser-reload persistence passed, with matching file fingerprints. The main website opens this independent client-side runtime. [Verification receipt](../native/verification/browser-status.json).

```mermaid
flowchart LR
  U[Your prompt] --> C[Official personal Copilot]
  C -->|Approved tool| E[VS Code browser extension]
  E -->|Origin-checked messages| B[Connected GIMP browser panel]
  B --> K[Offline Linux guest on your device]
  K --> G[GIMP 3.0.4 and Python API]
  G -->|Actual pixels and image metadata| C
  G --> P[XCF projects in browser storage]
```

- `native/` — interface, isolated runtime bootstrap and explicit Copilot bridge.
- `native/verification/` — completed application tests, and official browser acceptance.
- `vscode-extension/` — official language-model tools, approvals and panel connection.
- `native/README.md` — architecture, upstream source, completed tests and limitations.

There is no embedded API key or bundled AI service. The app is independent from the Blender and Inkscape repositories. The GIMP guest has no external network and no access to your desktop files unless you choose a file to import.

Usage: install this repository's extension in a supported official VS Code browser client, run **GIMP: Open Browser Editor**, launch the app, then choose **Connect Copilot**. Use a new chat after connecting so Copilot discovers the current tools.
