import type { Block } from "@/lib/content";

const kindClass: Readonly<Record<Block["kind"], string>> = {
  text: "type-body",
  log: "type-log",
  reading: "type-reading",
};

/** A chapter's text blocks, each in its own voice and type class. */
export function Blocks({ blocks }: Readonly<{ blocks: readonly Block[] }>) {
  return blocks.map((block) => (
    <p key={block.text} className={`${kindClass[block.kind]} max-w-measure`}>
      {block.text}
    </p>
  ));
}
