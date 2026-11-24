import type { ApiClient } from "@/core/api/client";

/** Explorer endpoints (packages/protocol/openapi.yaml). */
export interface FileListing {
  /** Project folder name. */
  root: string;
  /** Project-relative paths, "/" separated. */
  files: string[];
}

export const fetchFiles = (api: ApiClient) => api.getJson<FileListing>("/api/files");
