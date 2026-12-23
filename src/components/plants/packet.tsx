import type { ReactNode } from "react";
import { Plant } from "./plant";
import { PLANTS } from "./shapes";

type Props = {
  type: string;
  /** What the packet is called. */
  name: ReactNode;
  /** One of its seeds. */
  sample?: ReactNode;
  children?: ReactNode;
};

/** The front of a seed packet. Whoever uses it makes it a button, or not. */
export function PacketFace({ type, name, sample, children }: Props) {
  return (
    <span className="packet-face">
      <span className="packet-picture" data-ground={PLANTS[type]?.ground ?? "mint"}>
        <Plant type={type} />
      </span>
      <span className="packet-words">
        <span className="packet-name">{name}</span>
        {sample === undefined ? null : (
          <span className="packet-sample" data-user-content="">
            {sample}
          </span>
        )}
      </span>
      {children}
    </span>
  );
}
