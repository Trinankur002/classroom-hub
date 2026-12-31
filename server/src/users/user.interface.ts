import { Role } from './entities/role.enum';
import { UserStatus } from './entities/user.entity';

export interface IClassroomUser {
  id: string;
  name: string;
  email: string;
  role: Role | `${Role}`;
  status?: UserStatus | `${UserStatus}`;
  isActive?: boolean;
  institutionId?: string | null;
  emailVerifiedAt?: Date | null;
  avatarUrl?: string | null;
  createdAt: Date;
}
