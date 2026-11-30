export type NodeEnvironment = 'development' | 'test' | 'production';

export interface EnvironmentVariables extends Record<string, unknown> {
  NODE_ENV: NodeEnvironment;
  PORT: number;
}

export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const nodeEnvironment =
    config.NODE_ENV === undefined ? 'development' : config.NODE_ENV;

  if (
    nodeEnvironment !== 'development' &&
    nodeEnvironment !== 'test' &&
    nodeEnvironment !== 'production'
  ) {
    throw new Error('NODE_ENV must be development, test, or production.');
  }

  const rawPort = config.PORT === undefined ? 3000 : config.PORT;
  let port: number;

  if (typeof rawPort === 'number') {
    port = rawPort;
  } else if (typeof rawPort === 'string' && /^[0-9]+$/.test(rawPort)) {
    port = Number(rawPort);
  } else {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  return { ...config, NODE_ENV: nodeEnvironment, PORT: port };
}
