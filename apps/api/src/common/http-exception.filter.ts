import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ApiError } from '@ajkerhisab/contracts';
import type { Response } from 'express';
import type { AppRequest } from './request.js';
import { safeError } from './safe-error.js';

/**
 * Every error leaves the API in one shape (apiErrorSchema). Unexpected errors are logged with
 * the request id and returned as a generic 500 — no stack traces, SQL or internals. The log
 * holds only what `safeError` keeps: never the message, which for a failed query is the SQL
 * and its parameters.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<AppRequest>();
    const res = ctx.getResponse<Response>();

    let body: ApiError;
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const r = (typeof response === 'object' && response !== null ? response : {}) as Record<
        string,
        unknown
      >;
      const message = Array.isArray(r.message)
        ? r.message.join('; ')
        : String(r.message ?? exception.message);
      body = {
        statusCode: status,
        error: typeof r.error === 'string' ? r.error : (HttpStatus[status] ?? 'Error'),
        message,
        ...(Array.isArray(r.issues) ? { issues: r.issues as ApiError['issues'] } : {}),
        ...(typeof r.code === 'string' ? { code: r.code } : {}),
        requestId: req.requestId,
      };
    } else {
      const { summary, frames } = safeError(exception);
      this.logger.error(
        `Unhandled error [${req.requestId}] ${req.method} ${req.path}: ${summary}`,
        frames,
      );
      body = {
        statusCode: 500,
        error: 'Internal Server Error',
        message: 'Something went wrong. Please try again.',
        requestId: req.requestId,
      };
    }
    res.status(body.statusCode).json(body);
  }
}
