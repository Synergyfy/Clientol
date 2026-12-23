export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(
    status: number,
    message: string,
    code = "api_error",
    requestId?: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

const configuredBaseUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1"
).trim();

export const API_BASE_URL = configuredBaseUrl.replace(/\/+$/, "");

export type TokenGetter = () => Promise<string | null>;

export interface ApiResponse<T> {
  data: T;
  headers: Headers;
}

type ErrorEnvelope = {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
  request_id?: string;
};

export class ApiClient {
  constructor(private readonly getToken: TokenGetter) {}

  async get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "GET" });
  }

  async getWithMeta<T>(path: string): Promise<ApiResponse<T>> {
    return this.requestWithMeta<T>(path, { method: "GET" });
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async postRaw<T>(
    path: string,
    body: BodyInit,
    contentType = "application/octet-stream"
  ): Promise<T> {
    return this.request<T>(path, {
      method: "POST",
      body,
      headers: { "Content-Type": contentType },
    });
  }

  async put<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  async patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>(path, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  async delete<T = void>(path: string): Promise<T> {
    return this.request<T>(path, { method: "DELETE" });
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const response = await this.requestWithMeta<T>(path, init);
    return response.data;
  }

  private async requestWithMeta<T>(
    path: string,
    init: RequestInit
  ): Promise<ApiResponse<T>> {
    const token = await this.getToken();
    if (!token) {
      throw new ApiError(
        401,
        "Your session has expired. Please sign in again.",
        "unauthorized"
      );
    }

    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("Accept", "application/json");
    if (init.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
    const response = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
      credentials: "omit",
    });

    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }

    if (!response.ok) {
      const envelope = (data ?? {}) as ErrorEnvelope;
      throw new ApiError(
        response.status,
        envelope.error?.message ??
          (response.status === 401
            ? "Your session has expired. Please sign in again."
            : "The request could not be completed."),
        envelope.error?.code ?? "api_error",
        envelope.request_id,
        envelope.error?.details
      );
    }

    return {
      data: data as T,
      headers: response.headers,
    };
  }
}

export function createApiClient(getToken: TokenGetter): ApiClient {
  return new ApiClient(getToken);
}
