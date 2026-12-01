import "server-only";

type Send = (event: Record<string, unknown>) => void;

/** Streams one JSON object per line, ending with an error line if the work throws. */
export function streamEvents(work: (send: Send) => Promise<void>) {
  const encoder = new TextEncoder();
  let open = true;
  const body = new ReadableStream({
    async start(controller) {
      const send: Send = (event) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          open = false; // The reader left. The work still finishes so nothing is half saved.
        }
      };
      try {
        await work(send);
      } catch (error) {
        console.error(error);
        send({ t: "error", message: error instanceof Error ? error.message : "Something went wrong" });
      }
      if (open) controller.close();
    },
    cancel() {
      open = false;
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
