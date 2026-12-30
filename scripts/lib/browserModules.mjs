// Lets a page in headless Chromium import this repository's TypeScript modules as they are, without a build: each file is
// served with its types stripped (node:module) and its imports pointing at files, `@/x` as tsconfig.json maps it.
//
//   const load = await serveModules(page);
//   const engine = await page.evaluate((url) => import(url), load("lib/sound/engine.ts"));
//
// Only modules without npm packages and without syntax beyond types (no enums, no JSX) can be served.
import { existsSync, readFileSync, statSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../../", import.meta.url));
/** Nothing listens there: every request of the page is answered here. */
const origin = "http://modules.localhost";

const isFile = (path) => existsSync(path) && statSync(path).isFile();

/** The file a specifier names, from the file that imports it. */
function resolve(specifier, from, root) {
  const base = specifier.startsWith("@/") ? join(root, specifier.slice(2)) : join(dirname(from), specifier);
  const found = [base, `${base}.ts`, `${base}.tsx`].find(isFile);
  if (!found) throw new Error(`${relative(root, from)} imports ${specifier}, which is no file`);
  return found;
}

/**
 * Opens an empty page that can import the repository's modules (or those of a copy of it under `root`), and returns what
 * turns a path in it into the address to import.
 */
export async function serveModules(page, root = repository) {
  const address = (file) => `${origin}/${relative(root, file)}`;
  await page.route(`${origin}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>modules</title><body></body>" });
    const file = join(root, decodeURIComponent(pathname));
    if (!isFile(file)) return route.fulfill({ status: 404, body: "" });
    const code = stripTypeScriptTypes(readFileSync(file, "utf8"));
    const body = code.replace(/(\bfrom\s*|\bimport\s*\(?\s*)"([.@][^"]*)"/g, (_, before, specifier) => `${before}"${address(resolve(specifier, file, root))}"`);
    return route.fulfill({ contentType: "text/javascript", body });
  });
  await page.goto(`${origin}/`);
  return (path) => address(join(root, path));
}
