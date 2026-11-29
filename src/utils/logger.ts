import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { ENV } from '../config/env';

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal' | 'silent';

const LEVEL_WEIGHTS: Record<LogLevel, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
  silent: 100,
};

export interface LogEntry {
  level: Exclude<LogLevel, 'silent'>;
  time: string;
  pid: number;
  service: string;
  env: string;
  msg: string;
  [key: string]: unknown;
}

export class StructuredLogger {
  private minLevel: LogLevel;
  private serviceName: string;
  private sink?: (entry: LogEntry) => void;

  constructor(options?: {
    level?: LogLevel;
    serviceName?: string;
    sink?: (entry: LogEntry) => void;
  }) {
    const defaultLevel: LogLevel =
      (process.env.LOG_LEVEL as LogLevel) ||
      (ENV.NODE_ENV === 'test' ? 'silent' : 'info');
    this.minLevel = options?.level || defaultLevel;
    this.serviceName = options?.serviceName || 'jugador-libre-backend';
    this.sink = options?.sink;
  }

  setLevel(level: LogLevel): void {
    this.minLevel = level;
  }

  getLevel(): LogLevel {
    return this.minLevel;
  }

  private shouldLog(level: Exclude<LogLevel, 'silent'>): boolean {
    return LEVEL_WEIGHTS[level] >= LEVEL_WEIGHTS[this.minLevel];
  }

  private emit(
    level: Exclude<LogLevel, 'silent'>,
    msg: string,
    context?: Record<string, unknown>
  ): LogEntry | null {
    const entry: LogEntry = {
      level,
      time: new Date().toISOString(),
      pid: process.pid,
      service: this.serviceName,
      env: ENV.NODE_ENV,
      msg,
      ...(context || {}),
    };

    if (this.sink) {
      if (this.shouldLog(level)) {
        this.sink(entry);
      }
      return entry;
    }

    if (!this.shouldLog(level)) {
      return null;
    }

    const serialized = JSON.stringify(entry);
    if (level === 'error' || level === 'fatal' || level === 'warn') {
      process.stderr.write(`${serialized}\n`);
    } else {
      process.stdout.write(`${serialized}\n`);
    }

    return entry;
  }

  trace(msg: string, context?: Record<string, unknown>): LogEntry | null {
    return this.emit('trace', msg, context);
  }

  debug(msg: string, context?: Record<string, unknown>): LogEntry | null {
    return this.emit('debug', msg, context);
  }

  info(msg: string, context?: Record<string, unknown>): LogEntry | null {
    return this.emit('info', msg, context);
  }

  warn(msg: string, context?: Record<string, unknown>): LogEntry | null {
    return this.emit('warn', msg, context);
  }

  error(msg: string, errorOrContext?: unknown): LogEntry | null {
    if (errorOrContext instanceof Error) {
      return this.emit('error', msg, {
        err: {
          name: errorOrContext.name,
          message: errorOrContext.message,
          stack: errorOrContext.stack,
        },
      });
    }
    if (errorOrContext && typeof errorOrContext === 'object') {
      return this.emit('error', msg, errorOrContext as Record<string, unknown>);
    }
    if (errorOrContext !== undefined) {
      return this.emit('error', msg, { detail: String(errorOrContext) });
    }
    return this.emit('error', msg);
  }

  fatal(msg: string, errorOrContext?: unknown): LogEntry | null {
    if (errorOrContext instanceof Error) {
      return this.emit('fatal', msg, {
        err: {
          name: errorOrContext.name,
          message: errorOrContext.message,
          stack: errorOrContext.stack,
        },
      });
    }
    return this.emit(
      'fatal',
      msg,
      errorOrContext && typeof errorOrContext === 'object'
        ? (errorOrContext as Record<string, unknown>)
        : undefined
    );
  }
}

export const logger = new StructuredLogger();

export function requestLoggerMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startTime = Date.now();
  const requestId =
    (req.headers['x-request-id'] as string) || crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const durationMs = Date.now() - startTime;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level]('HTTP request completed', {
      requestId,
      method: req.method,
      path: req.originalUrl || req.url,
      statusCode: res.statusCode,
      durationMs,
    });
  });

  next();
}
