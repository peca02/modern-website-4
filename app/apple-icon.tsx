import { iconPicture } from "@/components/iconPicture";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** For an iPhone's home screen, which rounds the square's corners: more room round the mark. */
export default function AppleIcon() {
  return iconPicture(size.width, 0.62);
}
