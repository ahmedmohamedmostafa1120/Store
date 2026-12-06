import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { AppError, ErrorCode } from '../errors.js';

export type ErrorBody = { code: string; message: string; details?: unknown; requestId?: string };

/** Centralized error handler: every error leaves the API as `{ code, message, details, requestId }`. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | AppError | Error, req, reply) => {
    const requestId = req.id;

    if (err instanceof AppError) {
      if (err.statusCode >= 500) req.log.error({ err }, err.message);
      return reply.status(err.statusCode).send({ code: err.code, message: err.message, details: err.details, requestId });
    }

    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(400).send({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request validation failed',
        details: err.validation.map((v) => ({
          location: err.validationContext,
          path: v.instancePath.replace(/^\//, '').replaceAll('/', '.'),
          message: v.message,
        })),
        requestId,
      });
    }

    if (err instanceof ZodError) {
      return reply.status(400).send({
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request validation failed',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        requestId,
      });
    }

    if (isResponseSerializationError(err)) {
      req.log.error({ err, issues: err.cause.issues }, 'response failed schema serialization');
      return reply.status(500).send({ code: ErrorCode.INTERNAL_ERROR, message: 'Internal server error', requestId });
    }

    const fe = err as FastifyError;
    const status = fe.statusCode ?? 500;
    if (status === 413) {
      return reply.status(413).send({ code: ErrorCode.PAYLOAD_TOO_LARGE, message: 'Request body too large', requestId });
    }
    if (status === 415) {
      return reply.status(415).send({ code: ErrorCode.UNSUPPORTED_MEDIA_TYPE, message: fe.message, requestId });
    }
    if (status >= 400 && status < 500) {
      // Malformed JSON, missing body, etc. from Fastify itself.
      return reply.status(status).send({ code: ErrorCode.BAD_REQUEST, message: fe.message, requestId });
    }

    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ code: ErrorCode.INTERNAL_ERROR, message: 'Internal server error', requestId });
  });

  app.setNotFoundHandler((req, reply) => {
    reply.status(404).send({
      code: ErrorCode.NOT_FOUND,
      message: `Route ${req.method} ${req.url.split('?')[0]} not found`,
      requestId: req.id,
    });
  });
}
