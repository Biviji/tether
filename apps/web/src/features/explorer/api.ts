import type { ApiClient } from "@/core/api/client";

/** Explorer endpoints (packages/protocol/openapi.yaml). */
export interface FileListing {
  /** Project folder name. */
  root: string;
  /** Project-relative paths, "/" separated. */
  files: string[];
  /** Every folder, empty ones too, in the same form. Agents older than protocol 0.8 leave it out. */
  folders?: string[];
}

export const fetchFiles = (api: ApiClient) => api.getJson<FileListing>("/api/files");
