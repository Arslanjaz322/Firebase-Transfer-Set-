import { createFileRoute } from "@tanstack/react-router";

/** The tool's old built-in admin password is retired: the owner signs in through /admin instead. */
export const Route = createFileRoute("/pdt/api/password")({
  server: {
    handlers: {
      PUT: async () =>
        new Response(JSON.stringify({ error: "Change the owner password in the website settings." }), {
          status: 410,
          headers: { "content-type": "application/json" },
        }),
    },
  },
});
