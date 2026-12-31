import { FileEntity } from 'src/fileServices/file.entity';
import { User } from 'src/users/entities/user.entity';
import { ChatRoom } from './chat-room.entity';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';

@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_messages_roomId')
  @Column({ type: 'uuid' })
  roomId: string;

  @ManyToOne(() => ChatRoom, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roomId' })
  room?: ChatRoom;

  @Index('IDX_messages_senderId')
  @Column({ type: 'uuid' })
  senderId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'senderId' })
  sender?: User;

  @Column('text')
  content: string;

  @Column({ type: 'uuid', nullable: true })
  mentionedUserId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'mentionedUserId', referencedColumnName: 'id' })
  mentionedUser: User | null;

  @OneToMany(() => FileEntity, (file) => file.message, { cascade: true, nullable: true })
  files: FileEntity[];

  @CreateDateColumn()
  createdAt: Date;
}
