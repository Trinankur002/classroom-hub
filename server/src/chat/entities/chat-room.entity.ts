import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { ChatRoomType } from '../chat.types';
import { Classroom } from 'src/classrooms/entities/classroom.entity';

@Entity('chat_rooms')
export class ChatRoom {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'enum',
    enum: ChatRoomType,
  })
  type: ChatRoomType;

  @Column({ nullable: true })
  name: string;

  @Column({ type: 'uuid', nullable: true, unique: true })
  classroomId: string | null;

  @ManyToOne(() => Classroom, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'classroomId' })
  classroom?: Classroom | null;

  @CreateDateColumn()
  createdAt: Date;
}
