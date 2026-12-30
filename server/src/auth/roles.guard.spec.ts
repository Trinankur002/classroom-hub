import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { Role } from '../users/entities/role.enum';

describe('RolesGuard', () => {
  const createContext = (user: any): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  it('allows access when no roles metadata is set', () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(undefined) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(createContext({ role: Role.Student }))).toBe(true);
  });

  it('allows access when user has a required role', () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue([Role.Teacher]) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(createContext({ role: Role.Teacher }))).toBe(true);
  });

  it('denies access when user role does not match', () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue([Role.Teacher]) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(createContext({ role: Role.Student }))).toThrow(ForbiddenException);
  });

  it('denies access when user is missing', () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue([Role.Teacher]) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(createContext(undefined))).toThrow(ForbiddenException);
  });
});
