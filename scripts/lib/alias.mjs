// Lets Node run TypeScript that imports this repository's `@/` modules, for scratch checks from anywhere:
//
//   node --import ./scripts/lib/alias.mjs <file.mts>
//
// `@/x` resolves as tsconfig.json maps it (trying .ts and .tsx), and bare package names that do not resolve from the
// file's own folder resolve from the repository's node_modules.
import { register } from "node:module";

register("./alias-hooks.mjs", import.meta.url);
