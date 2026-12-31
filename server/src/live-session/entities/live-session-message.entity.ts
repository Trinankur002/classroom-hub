import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { LiveSession } from './live-session.entity';
import { User } from 'src/users/entities/user.entity';

@Entity('live_session_messages')
export class LiveSessionMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_live_session_messages_sessionId')
  @Column({ type: 'uuid' })
  liveSessionId: string;

  @ManyToOne(() => LiveSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'liveSessionId' })
  liveSession?: LiveSession;

  @Column({ type: 'uuid' })
  senderId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'senderId' })
  sender?: User;

  @Column()
  senderName: string;

  @Column('text')
  message: string;

  @CreateDateColumn()
  createdAt: Date;
}
