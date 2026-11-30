export function readConfig(environment = process.env) {
  const rawPort = environment.PORT;
  const port = rawPort === undefined ? 3000 : Number(rawPort);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a whole number between 1 and 65535.");
  }

  return Object.freeze({ port });
}

export const config = readConfig();
