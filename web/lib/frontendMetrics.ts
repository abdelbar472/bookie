/**
 * In-memory Prometheus metrics for the Next.js frontend.
 * Tracks request count and duration by method, endpoint, and status code.
 */

const requestCount: Record<string, number> = {};
const requestDuration: Record<string, number[]> = {};

const SERVICE_NAME = "web";

export function recordRequest(
  method: string,
  endpoint: string,
  statusCode: number,
  duration: number
): void {
  const key = `${method} ${endpoint} ${statusCode}`;
  requestCount[key] = (requestCount[key] || 0) + 1;
  if (!requestDuration[key]) {
    requestDuration[key] = [];
  }
  requestDuration[key].push(duration);
}

export function generateMetrics(): string {
  const lines: string[] = [];
  const keys = Object.keys(requestCount).sort();
  for (const key of keys) {
    const [method, endpoint, ...rest] = key.split(" ");
    const statusCode = rest.join(" ");
    const count = requestCount[key];
    const durations = requestDuration[key] || [];
    const avgDuration =
      durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;

    lines.push(
      `http_requests_total{method="${method}",endpoint="${endpoint}",status_code="${statusCode}",service="${SERVICE_NAME}"} ${count}`
    );
    lines.push(
      `http_request_duration_seconds{method="${method}",endpoint="${endpoint}",service="${SERVICE_NAME}"} ${avgDuration}`
    );
  }
  return lines.join("\n") + "\n";
}
