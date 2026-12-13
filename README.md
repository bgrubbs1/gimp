# GIMP browser editor

Independent GIMP interface with official personal Copilot tools. This branch contains an experimental client-side runtime candidate; the existing Pages launcher remains unchanged while browser acceptance is pending.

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
- `native/verification/` — completed application tests, separate from browser acceptance.
- `vscode-extension/` — official language-model tools, approvals and panel connection.
- `native/README.md` — architecture, upstream source, completed tests and limitations.

There is no embedded API key or bundled AI service. The app is independent from the Blender and Inkscape repositories. The GIMP guest has no external network and no access to your desktop files unless you choose a file to import.

Usage after the runtime is packaged: install this repository's extension in a supported official VS Code browser client, run **GIMP: Open Browser Editor**, launch the app, then choose **Connect Copilot**. Source alone is not a completed deployment; see the verification status above.
