import { User } from 'src/users/entities/user.entity';
import { ChatRoom } from './chat-room.entity';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  JoinColumn,
  ManyToOne,
  Unique,
  Index,
} from 'typeorm';

@Entity('chat_participants')
@Unique('UQ_chat_participants_room_user', ['roomId', 'userId'])
export class ChatParticipant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_chat_participants_roomId')
  @Column({ type: 'uuid' })
  roomId: string;

  @ManyToOne(() => ChatRoom, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roomId' })
  room?: ChatRoom;

  @Index('IDX_chat_participants_userId')
  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId', referencedColumnName: 'id' })
  user: User;

  @CreateDateColumn()
  joinedAt: Date;
}
