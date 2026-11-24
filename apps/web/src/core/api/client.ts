/**
 * HTTP client for the desktop agent. Adds the secret link token to every call, so
 * features only say which endpoint they want. Endpoints: packages/protocol/openapi.yaml.
 */

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }

  /** The agent refused the token: the link was rotated or is wrong. */
  get unauthorized(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

export interface ApiClient {
  getJson<T>(path: string): Promise<T>;
}

export function createApiClient(getToken: () => string | null, fetcher: typeof fetch = (...a) => fetch(...a)): ApiClient {
  return {
    async getJson<T>(path: string): Promise<T> {
      const separator = path.includes("?") ? "&" : "?";
      const url = `${path}${separator}t=${encodeURIComponent(getToken() ?? "")}`;
      let response: Response;
      try {
        response = await fetcher(url, { cache: "no-store" });
      } catch {
        throw new ApiError(0, "Can't reach your PC");
      }
      if (!response.ok) {
        throw new ApiError(response.status, response.status === 403 ? "This link has expired" : `PC refused (${response.status})`);
      }
      return (await response.json()) as T;
    },
  };
}
