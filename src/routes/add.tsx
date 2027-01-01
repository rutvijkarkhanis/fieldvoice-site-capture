import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old long form. Everything it had is now on the mic screen, folded. */
export const Route = createFileRoute("/add")({ beforeLoad: () => { throw redirect({ to: "/" }); } });
