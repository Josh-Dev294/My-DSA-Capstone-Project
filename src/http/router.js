import { DomainError } from "../domain/errors.js";

function decodeSegment(segment) {
  let value;
  try {
    value = decodeURIComponent(segment);
  } catch {
    throw new DomainError("Request path contains invalid encoding.", "VALIDATION");
  }

  if (value.includes("/") || value.includes("\\") || value.includes("\0")) {
    throw new DomainError("Request path contains an invalid segment.", "VALIDATION");
  }
  return value;
}

export class Router {
  #routes = [];

  add(method, pattern, handler) {
    if (typeof method !== "string" || !/^[A-Za-z]+$/.test(method)) {
      throw new DomainError("Route method must contain only letters.", "VALIDATION");
    }
    if (typeof pattern !== "string" || !pattern.startsWith("/")) {
      throw new DomainError("Route path must start with a slash.", "VALIDATION");
    }
    if (typeof handler !== "function") {
      throw new DomainError("Route handler must be a function.", "VALIDATION");
    }

    const segments = pattern.split("/").slice(1);
    const parameterNames = segments.map((segment) => {
      if (!segment.startsWith(":")) {
        return undefined;
      }
      const name = segment.slice(1);
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        throw new DomainError("Route parameters must have a valid name.", "VALIDATION");
      }
      return name;
    });

    this.#routes.push({
      method: method.toUpperCase(),
      segments,
      parameterNames,
      handler
    });
    return this;
  }

  match(method, pathname) {
    if (typeof method !== "string" || typeof pathname !== "string") {
      throw new DomainError("Route matching requires a method and path.", "VALIDATION");
    }

    const pathSegments = pathname.split("/").slice(1);
    for (const route of this.#routes) {
      if (route.method !== method.toUpperCase() ||
          route.segments.length !== pathSegments.length) {
        continue;
      }

      const params = {};
      let matches = true;
      for (let index = 0; index < route.segments.length; index += 1) {
        const parameterName = route.parameterNames[index];
        let pathSegment;
        try {
          pathSegment = decodeSegment(pathSegments[index]);
        } catch {
          matches = false;
          break;
        }
        if (parameterName === undefined) {
          if (route.segments[index] !== pathSegment) {
            matches = false;
            break;
          }
        } else {
          params[parameterName] = pathSegment;
        }
      }

      if (matches) {
        return { handler: route.handler, params };
      }
    }
    return undefined;
  }
}
