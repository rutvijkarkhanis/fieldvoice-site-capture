import { createFileRoute, redirect } from "@tanstack/react-router";

// Old bookmarks: follow-ups are the home page now.
export const Route = createFileRoute("/followups")({ beforeLoad: () => { throw redirect({ to: "/" }); } });
