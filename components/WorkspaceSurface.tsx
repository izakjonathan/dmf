"use client";

import { controlWorkspaceHref } from "@/lib/workspace-location";
import { createContext, useContext, type ReactNode } from "react";

type WorkspaceHref = (path: string) => string;
const WorkspaceSurface = createContext<WorkspaceHref>((path) => path);

export function ControlSurface({ children }: { children: ReactNode }) {
  return (
    <WorkspaceSurface.Provider value={controlWorkspaceHref}>
      {children}
    </WorkspaceSurface.Provider>
  );
}

export const useWorkspaceHref = () => useContext(WorkspaceSurface);
