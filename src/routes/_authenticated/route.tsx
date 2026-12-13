import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { isUsable } from "@/lib/auth";
import { currentUser } from "@/lib/firebase";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const user = await currentUser();
    if (!isUsable(user)) {
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }
  },
  component: () => <Outlet />,
});
