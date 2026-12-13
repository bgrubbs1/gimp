# Public photo command test

Photo: [Yellow duck toy](https://www.pexels.com/photo/yellow-duck-toy-590750/) by NEOSiAM18+, under the Pexels license.

In connected browser GIMP, ask personal Copilot to use `browser_gimp_import` with `name: public-duck.jpg`, then inspect and view the image. The browser copies the original JPEG bytes and verifies SHA256 before GIMP opens it. The model never transcribes binary data.

Next rename the active layer, save a new XCF, change the layer name again, reopen the saved XCF, and check its dimensions, layer name and fingerprint. Do not overwrite existing work.

The earlier base64-in-Python prompt failed because generated text dropped eight encoded characters. It was replaced by direct image transfer. This is a 2D image control test; Hunyuan inference and Blender handle the separate 3D workflow.
