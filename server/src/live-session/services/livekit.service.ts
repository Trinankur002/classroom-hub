import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { ParticipantRole } from '../live-session.types';

@Injectable()
export class LivekitService {
  private readonly logger = new Logger(LivekitService.name);

  private getRoomServiceClient(): RoomServiceClient | null {
    const apiKey = process.env.LIVEKIT_API_KEY?.trim();
    const apiSecret = process.env.LIVEKIT_SECRET?.trim();
    const rawUrl = process.env.LIVEKIT_URL?.trim();
    if (!apiKey || !apiSecret || !rawUrl) {
      return null;
    }
    const httpUrl = rawUrl
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://');
    return new RoomServiceClient(httpUrl, apiKey, apiSecret);
  }

  async generateToken(
    userId: string,
    userName: string | undefined,
    roomName: string,
    role: ParticipantRole,
    options?: {
      allowStudentMicrophone?: boolean;
      allowStudentCamera?: boolean;
      allowStudentScreenShare?: boolean;
    },
  ): Promise<string> {
    const apiKey = process.env.LIVEKIT_API_KEY?.trim();
    const apiSecret = process.env.LIVEKIT_SECRET?.trim();
    if (!apiKey || !apiSecret) {
      throw new ServiceUnavailableException('LiveKit credentials are not configured.');
    }

    const canPublishSources =
      role === ParticipantRole.TEACHER
        ? [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE]
        : [
            ...(options?.allowStudentMicrophone ? [TrackSource.MICROPHONE] : []),
            ...(options?.allowStudentCamera ? [TrackSource.CAMERA] : []),
            ...(options?.allowStudentScreenShare ? [TrackSource.SCREEN_SHARE] : []),
          ];
    const canPublish = canPublishSources.length > 0;

    const token = new AccessToken(apiKey, apiSecret, {
      identity: userId,
      name: userName || userId,
      ttl: '2h',
    });

    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish,
      canPublishData: canPublish,
      canPublishSources,
      canSubscribe: true,
    });

    return await token.toJwt();
  }

  async removeParticipant(roomName: string, userId: string): Promise<void> {
    const client = this.getRoomServiceClient();
    if (!client) {
      return;
    }
    try {
      await client.removeParticipant(roomName, userId);
    } catch (err) {
      this.logger.warn(
        `Best-effort LiveKit removeParticipant failed (room=${roomName}, user=${userId}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
}
