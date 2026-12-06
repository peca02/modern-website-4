// The resolve hook that scripts/lib/alias.mjs registers.
const root = new URL("../../", import.meta.url).href;

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const base = root + specifier.slice(2);
    let failure;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`]) {
      try {
        return await next(candidate, context);
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    if (!/^[a-z@]/i.test(specifier)) throw error;
    return next(specifier, { ...context, parentURL: `${root}package.json` });
  }
}
