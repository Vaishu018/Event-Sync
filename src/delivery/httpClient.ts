export interface HttpResponse {
  status: number;
  body: string;
}

/** Thin seam over outbound HTTP so channel adapters (Slack/Teams/WhatsApp) can be tested without real network calls. */
export interface HttpClient {
  postJson(url: string, body: unknown, headers?: Record<string, string>): Promise<HttpResponse>;
}

export class FetchHttpClient implements HttpClient {
  async postJson(url: string, body: unknown, headers: Record<string, string> = {}): Promise<HttpResponse> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text };
  }
}
