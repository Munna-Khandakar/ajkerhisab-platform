# @ajkerhisab/config

Shared engineering configuration. It contains no runtime code.

| Export                          | Use                                                |
| ------------------------------- | -------------------------------------------------- |
| `typescript/base.json`          | Strict defaults for every workspace                |
| `typescript/library.json`       | Compiled Node/isomorphic packages (`src` → `dist`) |
| `typescript/react-library.json` | Compiled React packages (`@ajkerhisab/ui`)         |
| `typescript/nextjs.json`        | `apps/web`                                         |
| `typescript/nestjs.json`        | `apps/api` (decorator metadata)                    |
| `eslint/base`                   | TypeScript flat config                             |
| `eslint/react`                  | Base plus React hooks rules                        |
