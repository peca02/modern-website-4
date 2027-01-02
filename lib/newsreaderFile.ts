/** Google serves static TTF files, one for each hundred of weight, to a browser this old. */
const oldBrowser = { "User-Agent": "Mozilla/4.0" };

async function answered(address: string, headers?: HeadersInit): Promise<Response> {
  const response = await fetch(address, { headers, cache: "force-cache" });
  if (!response.ok) throw new Error(`${address} answered ${response.status}`);
  return response;
}

/**
 * One cut of Newsreader as a file for next/og, which cannot read the WOFF2 that next/font serves: the one exception to
 * next/font (CLAUDE.md, Typography). It is fetched while the site is built, and a build that does not get it fails
 * instead of shipping a picture in another face.
 */
export async function newsreaderFile(cut: { readonly italic: boolean; readonly opticalSize: number; readonly weight: number }): Promise<ArrayBuffer> {
  const axes = `ital,opsz,wght@${cut.italic ? 1 : 0},${cut.opticalSize},${cut.weight}`;
  const sheet = await (await answered(`https://fonts.googleapis.com/css2?family=Newsreader:${axes}`, oldBrowser)).text();
  const file = /url\((https:[^)]+\.ttf)\)/.exec(sheet)?.[1];
  if (!file) throw new Error(`Google Fonts names no TTF file for Newsreader ${axes}`);
  return (await answered(file)).arrayBuffer();
}
