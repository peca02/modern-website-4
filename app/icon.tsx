import { iconPicture } from "@/components/iconPicture";

const contentType = "image/png";

/** For a browser's tab, and for what shows the icon large (search results, an Android home screen). */
export function generateImageMetadata() {
  return [32, 192].map((side) => ({ id: String(side), size: { width: side, height: side }, contentType }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  return iconPicture(Number(await id), 0.78);
}
