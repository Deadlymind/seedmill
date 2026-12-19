"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Workspace, WorkspaceSkeleton } from "./workspace";

/** Reads `?template=` (set by the template links on the landing page) and hands it to the workspace. */
function WithTemplate() {
  const template = useSearchParams().get("template");
  return <Workspace templateId={template} />;
}

export function GeneratorLoader() {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <WithTemplate />
    </Suspense>
  );
}
