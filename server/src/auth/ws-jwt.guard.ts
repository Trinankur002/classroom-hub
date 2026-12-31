import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class WsJwtGuard extends AuthGuard('jwt') {
  getRequest(context: ExecutionContext) {
    const client = context.switchToWs().getClient();
    const rawToken = client?.handshake?.auth?.token;
    const authorization =
      typeof rawToken === 'string' && rawToken.trim()
        ? rawToken.startsWith('Bearer ')
          ? rawToken
          : `Bearer ${rawToken}`
        : '';
    return {
      headers: {
        authorization,
      },
    };
  }
}
