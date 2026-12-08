import { createServer, type Server } from "node:http";
import { healthHttpStatus, type HealthReport } from "./health.js";

export function startHealthServer(
  port: number,
  report: () => Promise<HealthReport>,
): Promise<Server> {
  const server = createServer((request, response) => {
    const path = request.url?.split("?")[0];
    if (request.method !== "GET" || path !== "/health") {
      response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ status: "not_found" }));
      return;
    }

    void report()
      .then((body) => {
        response.writeHead(healthHttpStatus(body), {
          "content-type": "application/json; charset=utf-8",
        });
        response.end(JSON.stringify(body));
      })
      .catch(() => {
        response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ status: "down" }));
      });
  });

  return new Promise((resolve) => {
    server.listen(port, () => resolve(server));
  });
}
