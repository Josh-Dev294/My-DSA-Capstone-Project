import { createServer } from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DomainError } from "../domain/errors.js";
import { createMemoryRepository } from "../repositories/memory.js";
import { createMockPaymentGateway } from "../lib/mockPaymentGateway.js";
import { createApiRouter } from "./apiRoutes.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { applySecurityHeaders } from "./securityHeaders.js";

const DEFAULT_PUBLIC_DIR = fileURLToPath(new URL("../../public/", import.meta.url));
const MIME_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".txt", "text/plain; charset=utf-8"]
]);

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(response, status, value) {
  applySecurityHeaders(response);
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function sendError(response, status, code, message, details) {
  const error = details === undefined ? { code, message } : { code, message, ...details };
  sendJson(response, status, { error });
}

function statusForDomainError(error) {
  if (error.code === "NOT_FOUND") return 404;
  if (error.code === "UNAUTHENTICATED") return 401;
  if (error.code === "FORBIDDEN") return 403;
  if (error.code === "EMAIL_TAKEN") return 409;
  if (error.code === "INVALID_CREDENTIALS") return 401;
  if (error.code === "PAYMENT_DECLINED") return 402;
  if (
    error.code === "BOOKING_EXPIRED" ||
    error.code === "OFFER_EXPIRED" ||
    error.code === "EVENT_STARTED" ||
    error.code === "NOT_SOLD_OUT" ||
    error.code === "ALREADY_ON_WAITLIST"
  ) return 409;
  if (error.code === "REFUND_FAILED") return 502;
  if (error.code === "DUPLICATE_SCAN") return 409;
  if (error.code === "RATE_LIMITED") return 429;
  if (error.code === "INVALID") return 400;
  if (error.code === "SOLD_OUT") return 409;
  if (error.code === "INVALID_STATE" || error.code === "INVALID_TRANSITION") return 409;
  if (error.code === "VALIDATION") return 400;
  return 400;
}

async function readJsonBody(request) {
  const contentType = request.headers["content-type"] ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return undefined;
  }

  const chunks = [];
  for await (const chunk of request) {
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must contain valid JSON.");
  }
}

function decodeStaticPath(pathname) {
  const decodedSegments = pathname.split("/").map((segment) => {
    let decoded;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      throw new HttpError(400, "INVALID_PATH", "Request path contains invalid encoding.");
    }
    if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) {
      throw new HttpError(400, "INVALID_PATH", "Request path contains an invalid segment.");
    }
    return decoded;
  });
  return decodedSegments.join("/");
}

function isWithinDirectory(directory, candidate) {
  const relative = path.relative(directory, candidate);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) &&
    relative !== ".." && !path.isAbsolute(relative));
}

async function serveStatic(request, response, pathname, publicDir) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendError(response, 404, "NOT_FOUND", "Resource was not found.");
    return;
  }

  const decodedPath = decodeStaticPath(pathname);
  const root = await realpath(publicDir);
  let candidate = path.resolve(root, `.${decodedPath}`);
  if (!isWithinDirectory(root, candidate)) {
    throw new HttpError(403, "FORBIDDEN", "Access to this path is not allowed.");
  }

  let actualPath;
  try {
    actualPath = await realpath(candidate);
    if (!isWithinDirectory(root, actualPath)) {
      throw new HttpError(403, "FORBIDDEN", "Access to this path is not allowed.");
    }

    let file = await stat(actualPath);
    if (file.isDirectory()) {
      candidate = path.join(actualPath, "index.html");
      actualPath = await realpath(candidate);
      if (!isWithinDirectory(root, actualPath)) {
        throw new HttpError(403, "FORBIDDEN", "Access to this path is not allowed.");
      }
      file = await stat(actualPath);
    }
    if (!file.isFile()) {
      sendError(response, 404, "NOT_FOUND", "Resource was not found.");
      return;
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      sendError(response, 404, "NOT_FOUND", "Resource was not found.");
      return;
    }
    throw error;
  }

  let contents;
  try {
    contents = await readFile(actualPath);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      sendError(response, 404, "NOT_FOUND", "Resource was not found.");
      return;
    }
    throw error;
  }

  applySecurityHeaders(response);
  response.writeHead(200, {
    "content-type": MIME_TYPES.get(path.extname(actualPath).toLowerCase()) ??
      "application/octet-stream",
    "content-length": contents.length
  });
  response.end(request.method === "HEAD" ? undefined : contents);
}

export function createApp({
  publicDir = DEFAULT_PUBLIC_DIR,
  repository = createMemoryRepository(),
  paymentGateway = createMockPaymentGateway(),
  authSecret = process.env.AUTH_SECRET ?? process.env.JWT_SECRET ?? "development-only-secret",
  ticketSecret = process.env.TICKET_SECRET,
  loginLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 }),
  checkInLimiter = createRateLimiter({ limit: 30, windowMs: 60_000 }),
  clock
} = {}) {
  const router = createApiRouter({
    repository,
    paymentGateway,
    authSecret,
    ticketSecret,
    loginLimiter,
    checkInLimiter,
    clock
  });

  return createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url, "http://localhost");
      const body = await readJsonBody(request);
      const route = router.match(request.method ?? "GET", requestUrl.pathname);

      if (route) {
        const routeResult = await route.handler({
          request,
          params: route.params,
          url: requestUrl,
          body
        });
        sendJson(response, routeResult.status, routeResult.body);
        return;
      }

      if (requestUrl.pathname === "/api" || requestUrl.pathname.startsWith("/api/")) {
        sendError(response, 404, "NOT_FOUND", "API route was not found.");
        return;
      }

      await serveStatic(request, response, requestUrl.pathname, publicDir);
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
        return;
      }

      if (error instanceof HttpError) {
        sendError(response, error.status, error.code, error.message);
        return;
      }
      if (error instanceof DomainError) {
        const details = error.firstUsedAt === undefined
          ? undefined
          : { firstUsedAt: new Date(error.firstUsedAt).toISOString() };
        sendError(response, statusForDomainError(error), error.code, error.message, details);
        return;
      }

      console.error("Unhandled HTTP server error:", error);
      sendError(response, 500, "INTERNAL_SERVER_ERROR", "An unexpected server error occurred.");
    }
  });
}
