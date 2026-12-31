import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ChatService } from './chat.service';
import { ChatRoomType } from './chat.types';
import { Role } from '../users/entities/role.enum';
import { UserStatus } from '../users/entities/user.entity';

describe('ChatService (data-leak & edge-case regressions)', () => {
  const build = () => {
    const messageRepo = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'm1', ...x })),
      findOne: jest.fn(),
    };
    const roomRepo = {
      findBy: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'room-1', ...x })),
      createQueryBuilder: jest.fn(() => ({
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        having: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      })),
    };
    const participantRepo = {
      find: jest.fn(),
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => x),
    };
    const classroomsService = {};
    const userRepo = { find: jest.fn() };

    const service = new ChatService(
      messageRepo as any,
      roomRepo as any,
      participantRepo as any,
      classroomsService as any,
      userRepo as any,
    );
    return { service, messageRepo, roomRepo, participantRepo, userRepo };
  };

  it('returns empty array when user belongs to no rooms (no findByIds call)', async () => {
    const { service, participantRepo, roomRepo } = build();
    participantRepo.find.mockResolvedValue([]);

    await expect(service.getUserRooms('u1')).resolves.toEqual([]);
    expect(roomRepo.findBy).not.toHaveBeenCalled();
  });

  it('restricts mentionedUser select and retains files relation in saveMessage', async () => {
    const { service, messageRepo } = build();
    messageRepo.findOne.mockResolvedValue({ id: 'm1', files: [], mentionedUser: { id: 'u2', name: 'Sam' } });

    await service.saveMessage({ roomId: 'r1', senderId: 'u1', content: 'hi', mentionedUserId: 'u2' });

    expect(messageRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        relations: ['files', 'mentionedUser'],
        select: expect.objectContaining({
          files: true,
          mentionedUser: { id: true, name: true, avatarUrl: true },
        }),
      }),
    );
  });

  it('rejects createRoom with missing, inactive, cross-institution, or SuperAdmin targets (SEC-04)', async () => {
    const { service, userRepo } = build();
    const actor = { id: 'u1', role: Role.Teacher, institutionId: 'inst-a' } as any;

    // Missing participant
    userRepo.find.mockResolvedValueOnce([
      { id: 'u1', role: Role.Teacher, institutionId: 'inst-a', isActive: true, status: UserStatus.ACTIVE },
    ]);
    await expect(
      service.createRoom({ type: ChatRoomType.DIRECT, participantIds: ['u1', 'missing'] } as any, actor),
    ).rejects.toThrow(NotFoundException);

    // Inactive participant
    userRepo.find.mockResolvedValueOnce([
      { id: 'u1', role: Role.Teacher, institutionId: 'inst-a', isActive: true, status: UserStatus.ACTIVE },
      { id: 'u2', role: Role.Student, institutionId: 'inst-a', isActive: false, status: UserStatus.INACTIVE },
    ]);
    await expect(
      service.createRoom({ type: ChatRoomType.DIRECT, participantIds: ['u1', 'u2'] } as any, actor),
    ).rejects.toThrow(ForbiddenException);

    // Cross-institution participant
    userRepo.find.mockResolvedValueOnce([
      { id: 'u1', role: Role.Teacher, institutionId: 'inst-a', isActive: true, status: UserStatus.ACTIVE },
      { id: 'u2', role: Role.Student, institutionId: 'inst-b', isActive: true, status: UserStatus.ACTIVE },
    ]);
    await expect(
      service.createRoom({ type: ChatRoomType.DIRECT, participantIds: ['u1', 'u2'] } as any, actor),
    ).rejects.toThrow(ForbiddenException);

    // Non-SuperAdmin attempting to DM a SuperAdmin
    userRepo.find.mockResolvedValueOnce([
      { id: 'u1', role: Role.Teacher, institutionId: 'inst-a', isActive: true, status: UserStatus.ACTIVE },
      { id: 'sa', role: Role.SuperAdmin, institutionId: null, isActive: true, status: UserStatus.ACTIVE },
    ]);
    await expect(
      service.createRoom({ type: ChatRoomType.DIRECT, participantIds: ['u1', 'sa'] } as any, actor),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows createRoom between active participants in the same institution', async () => {
    const { service, userRepo, roomRepo } = build();
    const actor = { id: 'u1', role: Role.Teacher, institutionId: 'inst-a' } as any;
    userRepo.find.mockResolvedValueOnce([
      { id: 'u1', role: Role.Teacher, institutionId: 'inst-a', isActive: true, status: UserStatus.ACTIVE },
      { id: 'u2', role: Role.Student, institutionId: 'inst-a', isActive: true, status: UserStatus.ACTIVE },
    ]);

    const room = await service.createRoom(
      { type: ChatRoomType.DIRECT, participantIds: ['u1', 'u2'] } as any,
      actor,
    );
    expect(room.id).toBe('room-1');
    expect(roomRepo.save).toHaveBeenCalled();
  });
});
