"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  createProject,
  deleteProject,
  fetchProjects,
  getActiveProjectStorage,
  setActiveProjectStorage,
  updateProject,
  type ProjectRecord,
} from "@/lib/api";

interface ProjectContextValue {
  projects: ProjectRecord[];
  activeProjectId: string;
  activeProject: ProjectRecord | null;
  loadingProjects: boolean;
  switchProject: (projectId: string) => void;
  refreshProjects: () => Promise<void>;
  createNewProject: (name: string, description?: string) => Promise<ProjectRecord>;
  renameProject: (projectId: string, name: string, description?: string) => Promise<ProjectRecord>;
  removeProject: (projectId: string) => Promise<void>;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [loadingProjects, setLoadingProjects] = useState(true);

  const refreshProjects = useCallback(async () => {
    setLoadingProjects(true);
    try {
      const res = await fetchProjects();
      const list = res.projects || [];
      setProjects(list);

      const stored = getActiveProjectStorage();
      const validStored = stored && list.some((p) => p.id === stored) ? stored : null;
      const nextId = validStored || list[0]?.id || "";
      if (nextId) {
        setActiveProjectStorage(nextId);
        setActiveProjectId(nextId);
      } else {
        setActiveProjectStorage(null);
        setActiveProjectId("");
      }
    } catch {
      // Keep graceful state when backend is offline
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    const stored = getActiveProjectStorage();
    if (stored) setActiveProjectId(stored);
    refreshProjects();
  }, [refreshProjects]);

  const switchProject = useCallback((projectId: string) => {
    setActiveProjectStorage(projectId);
    setActiveProjectId(projectId);
  }, []);

  const createNewProject = useCallback(async (name: string, description = "") => {
    const res = await createProject({ name, description });
    const created = res.project;
    setActiveProjectStorage(created.id);
    setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setActiveProjectId(created.id);
    return created;
  }, []);

  const renameProject = useCallback(
    async (projectId: string, name: string, description?: string) => {
      const res = await updateProject(projectId, { name, description });
      const updated = res.project;
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
      return updated;
    },
    []
  );

  const removeProject = useCallback(
    async (projectId: string) => {
      await deleteProject(projectId);
      const res = await fetchProjects();
      const list = res.projects || [];
      setProjects(list);
      const nextId = list[0]?.id || "";
      setActiveProjectStorage(nextId || null);
      setActiveProjectId(nextId);
    },
    []
  );

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  const value = useMemo(
    () => ({
      projects,
      activeProjectId,
      activeProject,
      loadingProjects,
      switchProject,
      refreshProjects,
      createNewProject,
      renameProject,
      removeProject,
    }),
    [
      projects,
      activeProjectId,
      activeProject,
      loadingProjects,
      switchProject,
      refreshProjects,
      createNewProject,
      renameProject,
      removeProject,
    ]
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) {
    throw new Error("useProject must be used inside a ProjectProvider");
  }
  return ctx;
}
