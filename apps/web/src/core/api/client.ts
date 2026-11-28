/**
 * HTTP client for the desktop agent. Adds the secret link token to every call, so
 * features only say which endpoint they want. Endpoints: packages/protocol/openapi.yaml.
 */

export class ApiError extends Error {
  /**
   * @param code the agent's error code (PROTOCOL.md, e.g. "not_a_repo", "rejected"), "offline"
   *   when the PC couldn't be reached, "error" when the agent didn't say.
   */
  constructor(readonly status: number, message: string, readonly code: string = status === 0 ? "offline" : "error") {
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
  postJson<T>(path: string, body?: unknown): Promise<T>;
}

/** `{ code, message }`, what a failed /api request answers with (PROTOCOL.md, "HTTP"). */
async function agentError(response: Response): Promise<{ code: string; message: string } | null> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "code" in body && "message" in body) {
      const { code, message } = body as Record<string, unknown>;
      if (typeof code === "string" && typeof message === "string") return { code, message };
    }
  } catch {
    // Not JSON: a proxy, or an agent older than protocol 0.4.
  }
  return null;
}

export function createApiClient(getToken: () => string | null, fetcher: typeof fetch = (...a) => fetch(...a)): ApiClient {
  async function call<T>(path: string, init: RequestInit): Promise<T> {
    const separator = path.includes("?") ? "&" : "?";
    const url = `${path}${separator}t=${encodeURIComponent(getToken() ?? "")}`;
    let response: Response;
    try {
      response = await fetcher(url, { cache: "no-store", ...init });
    } catch {
      throw new ApiError(0, "Can't reach your PC");
    }
    if (!response.ok) {
      if (response.status === 403) throw new ApiError(403, "This link has expired");
      const error = await agentError(response);
      throw error
        ? new ApiError(response.status, error.message, error.code)
        : new ApiError(response.status, `PC refused (${response.status})`);
    }
    return (await response.json()) as T;
  }

  return {
    getJson: <T>(path: string) => call<T>(path, {}),
    postJson: <T>(path: string, body: unknown = {}) =>
      call<T>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  };
}
