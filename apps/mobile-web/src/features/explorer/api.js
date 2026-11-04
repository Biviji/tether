/** Explorer endpoints. See packages/protocol/openapi.yaml. */

/** @returns {Promise<{ root: string, files: string[] }>} */
export const fetchFiles = (api) => api.getJson("/api/files");
