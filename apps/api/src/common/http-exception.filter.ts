import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { type ErrorResponse } from "@umd/schemas";
import { type Response } from "express";
import { ZodSerializationException, ZodValidationException } from "nestjs-zod";
import { type ZodError } from "zod";

/** Turns every error into the `ErrorResponse` contract; an unexpected one is logged and answered with 500. */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(this.statusOf(exception)).json(this.bodyOf(exception));
  }

  private statusOf(exception: unknown): number {
    if (exception instanceof ZodSerializationException) return HttpStatus.INTERNAL_SERVER_ERROR;
    return exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private bodyOf(exception: unknown): ErrorResponse {
    if (exception instanceof ZodValidationException) {
      const zodError = exception.getZodError() as ZodError;
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: "The request is not valid.",
        errors: zodError.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      };
    }
    if (exception instanceof HttpException && !(exception instanceof ZodSerializationException)) {
      const body = exception.getResponse();
      const message =
        typeof body === "string"
          ? body
          : String((body as { message?: unknown }).message ?? exception.message);
      return { statusCode: exception.getStatus(), message };
    }
    this.logger.error(
      exception instanceof Error ? (exception.stack ?? exception.message) : exception,
    );
    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: "Internal server error." };
  }
}
