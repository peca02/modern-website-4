import "react";

declare module "react" {
  /** Custom properties, which app/globals.css reads, in a style prop. */
  interface CSSProperties {
    readonly [name: `--${string}`]: string | number | undefined;
  }
}
