# reference

The single-player prototype, kept as the behaviour spec under decision D8 in `docs/open-decisions.md`. The app is rebuilt from scratch in TypeScript and React three fiber; when a ticket needs to know how something used to behave, read it here.

Nothing in this folder is built, served or type-checked. `tsconfig` excludes it, and Vite only builds the root `index.html`. It imports `three` and expects r128, so it will not run against the current install as is.
