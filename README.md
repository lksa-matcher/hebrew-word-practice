# Hebrew Word Practice (Hebräisch entdecken)

A small browser game for children learning Hebrew words: listen, tap the right
picture, and say the word out loud to advance. Speech recognition runs fully
on-device (ivrit.ai zipformer2-66m streaming model via sherpa-onnx WASM);
no audio or progress ever leaves the browser. Microphone needs HTTPS.

## Deploy (GitHub Pages)
1. Create a PUBLIC repo, e.g. `hebrew-word-practice`.
2. Push this directory to the default branch root (`index.html`, `CREDITS.txt`, `robots.txt`, `.nojekyll`).
3. Settings -> Pages -> deploy from branch (root). URL: `https://<account>.github.io/hebrew-word-practice/`

## Runtime dependency
On first use the page downloads the 72 MB speech model (4 files) from
huggingface.co (`ivrit-ai/zipformer2-66m-streaming-he`, CC BY 4.0) and caches
them in the browser. If permanence beyond Hugging Face availability is wanted,
vendor the 4 files into the repo and point the worker's `loadChecked` at
same-origin paths (one-line change; CSP then drops the huggingface.co exception).

## Credits / licenses
- Hebrew word recordings: Lingua Libre via Wikimedia Commons (see CREDITS.txt, CC BY-SA).
- Speech model: Yakov Kolani, mirrored by ivrit.ai, CC BY 4.0. sherpa-onnx, Apache-2.0.
