import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AppLogger } from './logger.service';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
    constructor(private readonly logger: AppLogger) { }

    catch(exception: unknown, host: ArgumentsHost) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        const isHttpException = exception instanceof HttpException;
        const status = isHttpException
            ? exception.getStatus()
            : HttpStatus.INTERNAL_SERVER_ERROR;

        const internalMessage = isHttpException
            ? exception.getResponse()
            : exception instanceof Error
                ? exception.stack || exception.message
                : String(exception ?? 'Unknown error');

        const normalizedInternal =
            typeof internalMessage === 'string'
                ? internalMessage
                : JSON.stringify(internalMessage);

        this.logger.error(
            `Error ${status} on ${request.method} ${request.url}: ${normalizedInternal}`,
        );

        const publicError = isHttpException
            ? exception.getResponse()
            : 'Internal server error';

        response.status(status).json(
            typeof publicError === 'object' && publicError !== null
                ? { ...publicError, path: request.url }
                : {
                    statusCode: status,
                    path: request.url,
                    message: publicError,
                },
        );
    }
}
