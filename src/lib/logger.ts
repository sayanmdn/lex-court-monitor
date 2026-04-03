import pino from 'pino';

const isDev = process.env.NODE_ENV !== 'production';

export function createLogger(name: string) {
  return pino({
    name,
    ...(isDev && {
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          ignore: 'pid,hostname,name',
          messageFormat: '[{name}] {msg}',
        },
      },
    }),
  });
}
