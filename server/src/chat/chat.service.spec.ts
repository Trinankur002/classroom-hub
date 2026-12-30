import { ChatService } from './chat.service';

describe('ChatService (data-leak & edge-case regressions)', () => {
  const build = () => {
    const messageRepo = {
      create: jest.fn((x) => x),
      save: jest.fn(async (x) => ({ id: 'm1', ...x })),
      findOne: jest.fn(),
    };
    const roomRepo = { findBy: jest.fn() };
    const participantRepo = { find: jest.fn() };
    const classroomsService = {};

    const service = new ChatService(
      messageRepo as any,
      roomRepo as any,
      participantRepo as any,
      classroomsService as any,
    );
    return { service, messageRepo, roomRepo, participantRepo };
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
});
