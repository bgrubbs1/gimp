# GIMP browser runtime candidate

**Current startup blocker:** repeated fresh browser launches ended in a native GIMP segmentation fault before tools became ready. Earlier photo editing, XCF save/reopen and reload-persistence tests passed, but startup is not reliable. This remains experimental and is not ready for routine use.

This is the complete GIMP 3.0.4 interface running inside an offline Linux guest on the client. The unkernel Linux kernel is WebAssembly; GIMP itself is an unmodified ARM64 program translated by that runtime. This is not a direct GIMP-to-WebAssembly build and is not desktop streaming.

The current candidate requires an updated desktop Chrome or Edge browser, isolated browser memory, approximately 2 GiB guest memory and persistent browser storage. Its compressed application image is approximately 363 MiB, fetched in verified 8 MiB shards as needed. Cold startup has taken several minutes in SDK tests; no smooth-performance claim is made.

## Personal Copilot

The independent extension in `vscode-extension/` registers official VS Code language-model tools for image inspection, an actual window PNG, approved Python, and XCF projects. It does not contain credentials or an AI provider. Copilot remains disconnected until the user selects Connect Copilot. Tool confirmations remain enabled. The socket is loopback inside the isolated offline guest; there is no host MCP listener and no external guest network.

## Verified so far

An isolated SDK guest running this application created an image and layer, filled it, saved an XCF, and reopened it. A public JPEG was opened at 1024 by 693 pixels, its layer was renamed through the command bridge, and the XCF reopened with that name retained. The published runtime also passed official personal Copilot photo import, actual-window vision, layer editing and XCF save/change/reopen. The saved and reopened XCF fingerprints matched; see [browser verification](verification/browser-status.json). A full browser reload followed by a fresh guest boot also retained the XCF, dimensions, layer name and file fingerprint. Cross-device synchronization is not provided.

## Upstream and source

- [unkernel](https://github.com/pithings/unkernel/tree/8c60aa603a3e57e385b2abc7217702faf9a6cf81), npm `0.3.0-261211-8c60aa6`, MIT and GPL-2.0-only. Its licenses and third-party notice accompany the SDK.
- [GIMP](https://www.gimp.org/), Debian `3.0.4-3+deb13u11`, GPL-3.0-or-later. Debian package copyright notices are retained inside the image under `/usr/share/doc/`; installed package versions are retained by dpkg. Obtain corresponding Debian sources from [Debian Sources](https://sources.debian.org/src/gimp/) and the matching Debian source/security archive package versions.
- [gimp-mcp plugin](https://github.com/gimp-mcp/gimp-mcp/tree/bd10fe3932dad2bdce738c6b68107e8a61ee9310), GPL-3.0, unmodified upstream command bridge in the guest.

Project data stays in the browser's GIMP-specific persistent disk. Clearing site data removes that copy; keep exported backups of important projects. This experimental runtime has not been verified on phones.
