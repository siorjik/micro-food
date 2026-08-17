export enum UserRole {
  Customer = 'customer',
  Admin = 'admin',
  Kitchen = 'kitchen'
}

export const USER_ROLES = [UserRole.Customer, UserRole.Admin, UserRole.Kitchen] as const

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && USER_ROLES.some((role) => role === value)
}
