"use client";
// The page's side of the worker.
import type { Job, Reply, Request, Results } from "./mill.worker";

type Options = {
  /** Takes each piece of a file. The worker goes on once it is done with it. */
  onPiece?: (data: ArrayBuffer, rows: number) => void | Promise<void>;
  signal?: AbortSignal;
};

/** Runs one job in a worker of its own. Aborting it stops the worker at once. */
export function run<J extends Job>(job: J, { onPiece, signal }: Options = {}): Promise<Results[J["job"]]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const worker = new Worker(new URL("./mill.worker.ts", import.meta.url), { type: "module" });
    const end = () => {
      worker.terminate();
      signal?.removeEventListener("abort", abort);
    };
    const fail = (error: unknown) => {
      end();
      reject(error);
    };
    const abort = () => fail(signal?.reason);
    signal?.addEventListener("abort", abort);
    worker.onerror = () => fail(new Error("The generator stopped unexpectedly."));
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.type === "done") {
        end();
        resolve(data.result as Results[J["job"]]);
      } else if (data.type === "failed") fail(new Error(data.message));
      else {
        Promise.resolve(onPiece?.(data.data, data.rows)).then(() => {
          if (!signal?.aborted) worker.postMessage({ type: "ack" } satisfies Request);
        }, fail);
      }
    };
    worker.postMessage({ type: "start", job } satisfies Request);
  });
}
