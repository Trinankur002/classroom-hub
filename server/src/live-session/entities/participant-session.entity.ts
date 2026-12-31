import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { ParticipantRole, ParticipantStatus } from '../live-session.types';
import { LiveSession } from './live-session.entity';
import { User } from 'src/users/entities/user.entity';

@Entity('participant_sessions')
@Index('IDX_participant_sessions_session_user', ['liveSessionId', 'userId'])
export class ParticipantSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  liveSessionId: string;

  @ManyToOne(() => LiveSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'liveSessionId' })
  liveSession?: LiveSession;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({
    type: 'enum',
    enum: ParticipantRole,
  })
  role: ParticipantRole;

  @Column({
    type: 'enum',
    enum: ParticipantStatus,
    default: ParticipantStatus.WAITING,
  })
  status: ParticipantStatus;

  @Column({ default: false })
  handRaised: boolean;

  @Column({ default: false })
  isConnected: boolean;

  @CreateDateColumn()
  joinedAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  leftAt: Date | null;
}
