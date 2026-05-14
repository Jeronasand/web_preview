# Web Preview

Web Preview is a static React + TypeScript app for opening already-built web packages from one local directory. It is designed for mixed frontend bundles: plain static sites, packages with external links, packages that call APIs directly, and DApp-style packages that need a browser wallet provider.

## Package Layout

Put built packages under `public/packages`. Nested folders are supported.

```text
public/packages/
  demo-app/
    index.html
    assets/
  experiments/
    wallet-demo/
      index.html
```

Run the manifest generator after adding or removing packages:

```bash
npm run manifest
```

The scanner recursively finds folders that contain `index.html`. If `index.html` is absent, it uses the first `.html` file in that folder. It writes `public/package-manifest.json`, which is loaded by the static app at runtime.

## Preview Modes

- `Isolated`: default sandboxed iframe for unknown packages.
- `Compatible`: iframe with `allow-same-origin` for packages that need stronger browser compatibility.
- `New tab`: direct browser open for packages that do not work inside iframe.
- `DApp`: opens a dedicated static route and attempts to bridge the parent page's `window.ethereum` provider into the package iframe.

This project does not proxy APIs. A package should call its configured API endpoint directly. Relative assets resolve from `/packages/<nested-path>/...`.

## Commands

```bash
npm install
npm run dev
npm run build
npm run preview
npm run manifest
```

`dev` and `build` regenerate the package manifest before starting Vite or producing a production build.
